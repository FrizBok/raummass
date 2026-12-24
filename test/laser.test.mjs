// Verbindung gegen nachgebaute, auch eigenwillige Browser (Fehler ohne Inhalt, fehlende Funktionen)
import { readFileSync } from 'node:fs'; import test from 'node:test'; import assert from 'node:assert/strict'; import '../js/glm.js';
const { RM } = globalThis, A = '02a6c0d0-0451-4000-b000-fb3210111989', K = '02a6c0d1-0451-4000-b000-fb3210111989';
function setup(o = {}) {
  const t = { sent: [], events: [], conns: 0 };
  const ch = { uuid: K, properties: 'props' in o ? o.props : { write: true, indicate: true }, addEventListener: (_, f) => t.f = f, startNotifications: async () => {}, writeValue: async b => { t.sent.push([...b]); }, ...o.ch };
  const svc = { uuid: A, getCharacteristics: async () => [ch], getCharacteristic: async u => { if (u !== K) throw undefined; return ch; }, ...o.svc };
  const server = { getPrimaryService: async u => { if (u !== A) throw undefined; return svc; }, ...o.server };
  const dev = { name: 'Bosch GLM100-25C', addEventListener() {}, gatt: { connect: async () => { t.conns++; if (t.conns <= (o.failConnect || 0)) throw undefined; return server; }, disconnect() {} } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Test', bluetooth: { requestDevice: async q => { t.req = q; if (o.cancel) throw undefined; return dev; } } } });
  t.laser = new RM.Laser((k, e) => k === 'data' && t.events.push(e)); t.laser.pause = 1; return t;
}
const works = async t => {
  await t.laser.connect(); assert.equal(t.laser.state, 'on'); assert.deepEqual(t.sent.at(-1), [0xc0, 0x55, 2, 1, 0, 0x1a]);
  const d = new Uint8Array(16); d[0] = 6; new DataView(d.buffer).setFloat32(4, 2.5, true);
  t.f({ target: { value: new DataView(RM.frame(0x55, [...d]).buffer) } }); assert.equal(t.events[0].value, 2.5);
};
test('ohne Dienstliste und ohne writeValueWithResponse', () => works(setup()));
test('Kanalliste scheitert ohne Fehlertext', () => works(setup({ svc: { getCharacteristics: async () => { throw undefined; } } })));
test('Kanal ohne Angaben zu Eigenschaften', () => works(setup({ props: undefined })));
test('writeValueWithResponse scheitert, writeValue geht', () => works(setup({ ch: { writeValueWithResponse: async () => { throw 'nein'; } } })));
test('erste Verbindung bricht ab, zweite klappt', async () => { const t = setup({ failConnect: 1 }); await works(t); assert.equal(t.conns, 2); });
test('Fehler nennen den Schritt, nie undefined', async () => {
  const msg = async o => { const t = setup(o); let e; try { await t.laser.connect(); } catch (x) { e = x; } assert.equal(t.laser.state, 'off'); assert.ok(!/undefined/.test(e.message + t.laser.log.join())); return e; };
  assert.equal((await msg({ cancel: true })).step, 'Auswahl'); assert.equal((await msg({ failConnect: 9 })).step, 'Verbinden');
  assert.equal((await msg({ server: { getPrimaryService: async () => { throw undefined; } } })).message, 'unknown');
  assert.equal((await msg({ ch: { writeValue: async () => { throw undefined; } } })).step, 'Messwerte einschalten');
});
test('nur volle Kennungen in der Geräteauswahl', async () => { const t = setup(); await t.laser.connect(); assert.ok(t.req.optionalServices.every(x => /^[0-9a-f-]{36}$/.test(x))); });
test('Versionsnummer überall gleich, damit kein Browser alte Dateien mischt', () => {
  const r = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), v = String(RM.VERSION), h = r('index.html');
  assert.equal(r('sw.js').match(/raummass-(\d+)/)[1], v);
  const q = [...h.matchAll(/(?:src|href)="(?:js\/\w+\.js|style\.css)(?:\?v=(\d+))?"/g)]; assert.equal(q.length, 9); for (const m of q) assert.equal(m[1], v);
});
