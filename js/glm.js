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

const VERSION = 5;
// Volle Kennungen und bekannte Kanäle: Bluefy (iPhone) unterstützt weder Kurzschreibweise noch das Auflisten aller Dienste verlässlich.
const PROFILES = [
  ['02a6c0d0-0451-4000-b000-fb3210111989', ['02a6c0d1-0451-4000-b000-fb3210111989']],
  ['00005301-0000-0041-5253-534f46540000', ['00004301-0000-0041-5253-534f46540000', '00004302-0000-0041-5253-534f46540000']],
  ['0000fde8-0000-1000-8000-00805f9b34fb', ['02a6c0d1-0451-4000-b000-fb3210111989']],
];
const SERVICES = PROFILES.map(p => p[0]);
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join(' ');
const wait = ms => new Promise(r => setTimeout(r, ms));
// Bluefy meldet Fehler teils als Text, Zahl oder ganz ohne Inhalt
function errText(e) {
  if (e == null || e === '') return 'ohne Angabe';
  if (typeof e !== 'object') return String(e);
  const t = [e.name, e.message].filter(Boolean).join(': '); if (t) return t;
  try { const j = JSON.stringify(e); return j && j !== '{}' ? j : 'ohne Angabe'; } catch { return 'ohne Angabe'; }
}
const limit = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('keine Antwort')), ms); })]).finally(() => clearTimeout(t)); };

class Laser {
  constructor(on) { this.on = on; this.log = []; this.state = 'off'; this.name = ''; this.pause = 800; }
  note(s) {
    this.log.push(new Date().toLocaleTimeString('de-DE') + '  ' + s);
    if (this.log.length > 300) this.log.shift();
    this.on('log');
  }
  set(state) { this.state = state; this.on('state', state); }
  // Führt einen Schritt aus. Fehler tragen immer lesbaren Text und den Namen des Schritts.
  async step(name, fn, ms = 20000) {
    try { return await (ms ? limit(fn(), ms) : fn()); }
    catch (e) { const x = new Error(errText(e)); x.step = name; x.kind = e?.name || ''; this.note(`✗ ${name}: ${x.message}`); throw x; }
  }
  async connect(all) {
    if (!navigator.bluetooth) throw new Error('nobluetooth');
    this.dev?.gatt?.connected && this.disconnect();
    this.note(`Raummaß Version ${VERSION} · ${navigator.userAgent}`);
    const dev = await this.step('Auswahl', () => navigator.bluetooth.requestDevice(all
      ? { acceptAllDevices: true, optionalServices: SERVICES }
      : { filters: [{ namePrefix: 'Bosch' }, { namePrefix: 'GLM' }, { namePrefix: 'BOSCH' }, { services: [SERVICES[0]] }, { services: [SERVICES[1]] }], optionalServices: SERVICES }), 0);
    if (!dev) { const x = new Error('kein Gerät'); x.step = 'Auswahl'; throw x; }
    this.dev = dev; this.name = dev.name || 'Lasermessgerät'; this.wanted = true;
    this.note('Gerät: ' + this.name);
    if (!dev.rmBound) {
      dev.rmBound = true;
      dev.addEventListener?.('gattserverdisconnected', () => dev === this.dev && this.lost());
    }
    this.set('busy');
    try { await this.open(); }
    catch (e) {
      if (e.step === 'Dienste' || !this.wanted) { this.disconnect(); throw e; }
      this.note('Zweiter Versuch …'); // die erste Verbindung nach dem Einschalten bricht gern ab
      try { dev.gatt.disconnect(); } catch {}
      await wait(this.pause);
      try { await this.open(); } catch (e2) { this.disconnect(); throw e2; }
    }
  }
  async open() {
    const dev = this.dev, parser = new Parser();
    this.writer = null;
    const server = await this.step('Verbinden', () => dev.gatt.connect()) || dev.gatt;
    this.note('✓ verbunden');
    const found = []; // [Dienst, bekannte Kanäle]
    for (const [uuid, known] of PROFILES) {
      try { const s = await limit(server.getPrimaryService(uuid), 10000); if (s) { found.push([s, known, uuid]); this.note('✓ Dienst ' + uuid); } }
      catch (e) { this.note(`– Dienst ${uuid.slice(0, 8)}: ${errText(e)}`); }
    }
    if (!found.length && server.getPrimaryServices) {
      try { for (const s of await limit(server.getPrimaryServices(), 10000)) { found.push([s, [], s.uuid]); this.note('? Dienst ' + s.uuid); } } catch (e) { this.note('– Dienstliste: ' + errText(e)); }
    }
    let listening = 0; const used = new Set();
    for (const [s, known] of found) {
      const chars = [];
      try { chars.push(...await limit(s.getCharacteristics(), 10000)); } catch (e) { this.note('– Kanalliste: ' + errText(e)); }
      if (!chars.length) for (const k of known) { try { const c = await limit(s.getCharacteristic(k), 10000); if (c) chars.push(c); } catch (e) { this.note(`– Kanal ${k.slice(0, 8)}: ${errText(e)}`); } }
      for (const c of chars) {
        if (used.has(c.uuid)) continue; used.add(c.uuid);
        const p = c.properties || {}, names = ['read', 'write', 'writeWithoutResponse', 'notify', 'indicate'].filter(k => p[k]);
        const mine = PROFILES.some(q => q[1].includes(String(c.uuid).toLowerCase())); // bekannter Kanal: auch ohne Angaben versuchen
        this.note(`  Kanal ${c.uuid} · ${names.join(', ') || 'keine Angaben'}`);
        let hears = false;
        if (p.notify || p.indicate || (mine && !names.length)) {
          c.addEventListener('characteristicvaluechanged', ev => {
            const v = ev?.target?.value || c.value; if (!v) return;
            const b = v.buffer ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : new Uint8Array(v);
            this.note('← ' + hex(b));
            for (const e of parser.push(b)) this.on('data', e);
          });
          try { await limit(c.startNotifications(), 10000); hears = true; listening++; this.note('  ✓ hört zu'); } catch (e) { this.note('  – Zuhören: ' + errText(e)); }
        }
        if ((p.write || p.writeWithoutResponse || (mine && !names.length)) && (!this.writer || hears)) this.writer = c;
      }
    }
    if (!listening || !this.writer) { const x = new Error('unknown'); x.step = 'Dienste'; throw x; }
    await this.step('Messwerte einschalten', () => this.send(CMD.sync));
    this.set('on');
  }
  async send(b) {
    // Mit Bestätigung schreiben: ohne sie melden manche Geräte keine Messwerte.
    const c = this.writer, p = c.properties || {}, ways = p.writeWithoutResponse && !p.write ? ['writeValueWithoutResponse', 'writeValue'] : ['writeValueWithResponse', 'writeValue', 'writeValueWithoutResponse'];
    let last = new Error('Schreiben nicht möglich');
    for (const w of ways) if (typeof c[w] === 'function') { try { await limit(c[w](b), 8000); return this.note(`→ ${hex(b)} (${w})`); } catch (e) { last = e; this.note(`– ${w}: ${errText(e)}`); } }
    throw last;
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
      try { await this.open(); this.retrying = false; return; } catch (e) { this.note('Neuversuch: ' + errText(e)); }
    }
    this.retrying = false;
    if (dev === this.dev) this.disconnect();
  }
  disconnect() { this.wanted = false; try { this.dev?.gatt.disconnect(); } catch {} this.set('off'); }
}
Object.assign(RM, { crc8, frame, Parser, Laser, CMD, VERSION, errText });
})();
