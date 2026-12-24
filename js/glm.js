/* Bosch-GLM-Protokoll ("MT protocol", Befehl 85: Exchange data container) und Web Bluetooth. */
(() => {
const RM = globalThis.RM ??= {};

// CRC-8, Polynom 0xA6, Startwert 0xAA (laut Bosch-Protokollbeschreibung)
function crc8(bytes) {
  let c = 0xAA;
  for (const b of bytes) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c & 0x80 ? (c << 1) ^ 0xA6 : c << 1) & 0xFF;
  }
  return c;
}
const frame = (cmd, data = []) => {
  const b = [0xC0, cmd, data.length, ...data];
  return Uint8Array.from([...b, crc8(b)]);
};
const CMD = { sync: frame(0x55, [1, 0]), measure: frame(0x56, [0]) };

// Modus -> [Art, wird als Länge übernommen?]
const MODES = {
  1: ['Länge', true], 2: ['Dauermessung', false], 4: ['Fläche', false], 7: ['Volumen', false],
  8: ['Winkel', false], 9: ['Winkel', false], 10: ['Indirekte Höhe', true], 11: ['Indirekte Länge', true],
  13: ['Doppelte indirekte Höhe', true], 15: ['Wandfläche', false], 16: ['Summe', true], 17: ['Differenz', true],
  18: ['Fläche', false], 19: ['Fläche', false], 20: ['Volumen', false], 21: ['Volumen', false],
};
const UNIT = { 4: 'm²', 15: 'm²', 18: 'm²', 19: 'm²', 7: 'm³', 20: 'm³', 21: 'm³', 8: '°', 9: '°' };

function decode(d) { // d: 16 Datenbytes
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const mode = d[0] >> 2, value = v.getFloat32(4, true);
  if (mode === 63) return { type: 'error' };
  if (!MODES[mode]) return { type: 'status', laser: !!(d[1] & 1), battery: !!(d[1] & 4) };
  const [kind, isLength] = MODES[mode];
  if (!Number.isFinite(value) || (isLength && (value <= 0 || value > 1000))) return { type: 'error' };
  return { type: 'value', kind, value, unit: UNIT[mode] || 'm', isLength, battery: !!(d[1] & 4) };
}

// Setzt geteilte Funkpakete zusammen und verwirft Wiederholungen.
class Parser {
  constructor() { this.buf = []; this.last = ''; }
  push(bytes) {
    const out = [];
    this.buf.push(...bytes);
    while (this.buf.length) {
      const b = this.buf;
      if (b[0] !== 0xC0) { b.shift(); continue; }
      if (b.length < 3) break;
      if (b[2] > 32) { b.shift(); continue; }
      const n = b[2] + 4;
      if (b.length < n) break;
      const f = b.slice(0, n);
      // Ein ganzes Paket "C0 55 10" gilt auch mit abweichender Prüfsumme: Bluetooth sichert selbst ab.
      const whole = f[1] === 0x55 && f[2] === 16 && bytes.length === 20 && b.length === 20;
      if (crc8(f.slice(0, -1)) !== f[n - 1] && !whole) { b.shift(); continue; }
      b.splice(0, n);
      if (f[1] !== 0x55 || f[2] !== 16) continue;
      const key = f.join();
      const e = decode(Uint8Array.from(f.slice(3, 19)));
      if (e.type !== 'status' && key === this.last) continue;
      this.last = key;
      out.push(e);
    }
    return out;
  }
}

const SERVICES = ['02a6c0d0-0451-4000-b000-fb3210111989', '00005301-0000-0041-5253-534f46540000', 0xFDE8];
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join(' ');
const wait = ms => new Promise(r => setTimeout(r, ms));

class Laser {
  constructor(on) { this.on = on; this.log = []; this.state = 'off'; this.name = ''; }
  note(s) {
    this.log.push(new Date().toLocaleTimeString('de-DE') + '  ' + s);
    if (this.log.length > 300) this.log.shift();
    this.on('log');
  }
  set(state) { this.state = state; this.on('state', state); }
  async connect(all) {
    if (!navigator.bluetooth) throw new Error('nobluetooth');
    this.dev?.gatt.connected && this.disconnect();
    const dev = await navigator.bluetooth.requestDevice(all
      ? { acceptAllDevices: true, optionalServices: SERVICES }
      : { filters: [{ namePrefix: 'Bosch' }, { namePrefix: 'GLM' }, { namePrefix: 'BOSCH' }, ...SERVICES.map(s => ({ services: [s] }))], optionalServices: SERVICES });
    this.dev = dev; this.name = dev.name || 'Lasermessgerät'; this.wanted = true;
    this.note('Gerät: ' + this.name);
    if (!dev.rmBound) {
      dev.rmBound = true;
      dev.addEventListener('gattserverdisconnected', () => dev === this.dev && this.lost());
    }
    this.set('busy');
    try { await this.open(); }
    catch (e) { this.note('Fehler: ' + e.message); this.disconnect(); throw e; }
  }
  async open() {
    const dev = this.dev, parser = new Parser();
    this.writer = null;
    const server = await dev.gatt.connect();
    const services = await server.getPrimaryServices().catch(e => { this.note('Dienste: ' + e.message); return []; });
    let listening = 0;
    for (const s of services) for (const c of await s.getCharacteristics()) {
      const p = c.properties;
      this.note(`Dienst ${s.uuid} · ${c.uuid} · ${['read', 'write', 'writeWithoutResponse', 'notify', 'indicate'].filter(k => p[k]).join(', ')}`);
      if (p.notify || p.indicate) {
        c.addEventListener('characteristicvaluechanged', ev => {
          const v = ev.target.value, b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
          this.note('← ' + hex(b));
          for (const e of parser.push(b)) this.on('data', e);
        });
        try { await c.startNotifications(); listening++; } catch (e) { this.note('Abo: ' + e.message); }
      }
      if ((p.write || p.writeWithoutResponse) && (!this.writer || p.notify || p.indicate)) this.writer = c;
    }
    if (!listening || !this.writer) throw new Error('unknown');
    await this.send(CMD.sync);
    this.set('on');
  }
  async send(b) {
    this.note('→ ' + hex(b));
    // Mit Bestätigung schreiben: ohne sie melden manche Geräte keine Messwerte.
    const c = this.writer;
    if (c.properties.write) await (c.writeValueWithResponse ? c.writeValueWithResponse(b) : c.writeValue(b));
    else await c.writeValueWithoutResponse(b);
  }
  measure() { return this.send(CMD.measure); }
  async lost() {
    this.note('Verbindung getrennt');
    if (!this.wanted || this.retrying || this.state === 'busy') return;
    this.retrying = true; this.set('busy');
    const dev = this.dev;
    for (let i = 0; i < 6 && this.wanted && dev === this.dev; i++) {
      await wait(Math.min(1000 * (i + 1), 5000));
      if (!this.wanted) break;
      try { await this.open(); this.retrying = false; return; } catch (e) { this.note('Neuversuch: ' + e.message); }
    }
    this.retrying = false;
    if (dev === this.dev) this.disconnect();
  }
  disconnect() { this.wanted = false; try { this.dev?.gatt.disconnect(); } catch {} this.set('off'); }
}
Object.assign(RM, { crc8, frame, Parser, Laser, CMD });
})();
