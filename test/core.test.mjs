import test from 'node:test'; import assert from 'node:assert/strict';
import '../js/glm.js'; import '../js/geom.js';
const { RM } = globalThis;
const hex = s => Uint8Array.from(s.replace(/ /g, '').match(/../g).map(x => parseInt(x, 16)));
const near = (a, b, e = 0.001) => assert.ok(Math.abs(a - b) <= e, `${a} != ${b}`);
export const packet = (mode, v, id = 1, flags = 0) => {
  const d = new Uint8Array(16), dv = new DataView(d.buffer);
  d[0] = mode << 2 | 2; d[1] = flags; dv.setUint16(2, id, true); dv.setFloat32(4, v, true);
  return RM.frame(0x55, [...d]);
};
test('Befehle entsprechen den Bosch-Beispielen', () => {
  assert.deepEqual(RM.CMD.sync, hex('c0 55 02 01 00 1a'));
  assert.deepEqual(RM.CMD.measure, hex('c0 56 01 00 1e'));
  assert.equal(RM.frame(0x3e, [0x77, 0x88]).at(-1), 0xfe);
  assert.equal(RM.frame(0x11).at(-1), 0x3a);
});
test('Länge wird gelesen, auch geteilt, doppelt nur einmal', () => {
  const p = new RM.Parser(), f = packet(1, 4.25);
  assert.deepEqual(p.push(f.slice(0, 9)), []);
  const [e] = p.push(f.slice(9));
  near(e.value, 4.25); assert.equal(e.isLength, true);
  assert.deepEqual(p.push(f), []);
  assert.equal(p.push(packet(1, 4.25, 2)).length, 1);
});
test('Quittung und Lebenszeichen stören nicht', () => {
  const p = new RM.Parser();
  assert.deepEqual(p.push(hex('00 10 02 09 b8 01 00 c0 11 00 3a')), []);
  assert.equal(p.push(packet(1, 2)).length, 1);
});
test('Fehlmessung, Dauermessung und Fläche sind keine Längen', () => {
  const p = new RM.Parser();
  assert.equal(p.push(packet(63, 1))[0].type, 'error');
  assert.equal(p.push(packet(2, 3))[0].isLength, false);
  assert.equal(p.push(packet(4, 12))[0].unit, 'm²');
  assert.equal(p.push(packet(1, NaN))[0].type, 'error');
});
const room = (lens, turns, o = {}) => ({
  walls: lens.map((l, i) => ({ len: l, def: (o.def || [])[i] ?? 4 })), corners: turns.map((t, i) => ({ turn: t, free: !!o.free })), diags: o.diags || [],
});
const R = [90, 90, 90, 90];
test('Rechteck aus zwei Maßen', () => {
  const s = RM.solve(room([5, 3, null, null], R));
  assert.equal(s.missing, 0); near(RM.area(s.pts), 15); near(s.lens[2], 5); near(s.dev, 0);
  assert.equal(RM.solve(room([5, null, null, null], R)).missing, 1);
});
test('Widerspruch im Rechteck wird gemeldet', () => {
  const s = RM.solve(room([5, 3, 5.2, 3], R)); assert.ok(s.dev > 0.05, s.dev);
});
test('L-Form aus vier Maßen', () => {
  const s = RM.solve(room([6, 2, 3, 3, null, null], [90, 90, 90, -90, 90, 90], { def: [6, 2, 3, 2, 3, 4] }));
  assert.equal(s.missing, 0); near(RM.area(s.pts), 6 * 2 + 3 * 3); near(s.lens[5], 5);
});
test('Schiefer Raum mit Diagonale', () => {
  const p = [[0, 0], [5, 0], [5.4, 3.1], [-0.2, 3.5]];
  const l = p.map((a, i) => RM.dist(a, p[(i + 1) % 4]));
  const r = room(l, R, { free: true });
  assert.equal(RM.solve(r).missing, 1);
  const g = RM.suggestDiag(r); assert.ok(g);
  r.diags = [{ ...g, len: RM.dist(p[g.a], p[g.b]) }];
  const s = RM.solve(r); assert.equal(s.missing, 0); near(RM.area(s.pts), RM.area(p), 0.003); near(s.dev, 0);
  r.diags[0].len = 20; assert.ok(RM.solve(r).dev > 1);
});
test('Podeste', () => {
  const p = RM.podeste(8, 4); assert.equal(p.count, 16); near(p.restW, 0);
  const q = RM.podeste(5, 4); assert.equal(q.count, 10); near(q.restW, 0);
  near(RM.podeste(8.3, 4).restW, 0.3);
});
test('Prüfsumme passt auf echte Mitschnitte eines GLM 50 C', () => {
  for (const s of ['c0 55 10 06 08 ba 01 b4 59 11 40 00 00 00 00 00 00 00 00 12', 'c0 55 10 0a 08 bc 01 b7 d1 e8 3f 4a 0c 82 3f b7 d1 e8 3f 8a', 'c0 55 10 f2 08 b9 01 00 00 80 3f 00 00 00 00 00 00 00 00 6a'])
    assert.equal(RM.crc8(hex(s).slice(0, -1)), hex(s).at(-1));
  near(new RM.Parser().push(hex('c0 55 10 06 08 ba 01 b4 59 11 40 00 00 00 00 00 00 00 00 12'))[0].value, 2.271);
});
test('Zufallsräume: L-Formen und schiefe Fünfecke ergeben die wahre Fläche', () => {
  let seed = 7; const rnd = (a, b) => a + (seed = seed * 16807 % 2147483647) / 2147483647 * (b - a);
  for (let k = 0; k < 150; k++) {
    const W = rnd(2, 40), H = rnd(2, 40), x = rnd(0.15, 0.85) * W, y = rnd(0.15, 0.85) * H;
    const l = [W, y, W - x, H - y, x, H], use = [0, 1, 2, 3], r = room([null, null, null, null, null, null], [90, 90, 90, -90, 90, 90], { def: [6, 2.5, 3, 2, 3, 4.5] });
    for (const i of use) { r.walls[i].len = l[i]; RM.solve(r); }
    const s = RM.solve(r); assert.equal(s.missing, 0); near(RM.area(s.pts), W * y + x * (H - y), 0.02);
  }
  for (let k = 0; k < 80; k++) {
    const p = [0, 1, 2, 3, 4].map(i => { const a = (i * 72 + rnd(-14, 14)) * Math.PI / 180, q = rnd(5, 9); return [q * Math.cos(a), q * Math.sin(a)]; });
    const r = room(p.map((a, i) => RM.dist(a, p[(i + 1) % 5])), [72, 72, 72, 72, 72], { free: true });
    for (let g; (g = RM.suggestDiag(r));) r.diags.push({ ...g, len: RM.dist(p[g.a], p[g.b]) });
    assert.equal(r.diags.length, 2); const s = RM.solve(r); near(s.dev, 0, 0.002); near(RM.area(s.pts), RM.area(p), 0.03);
  }
});
