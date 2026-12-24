import test from 'node:test'; import assert from 'node:assert/strict'; import { writeFileSync } from 'node:fs';
import '../js/glm.js'; import '../js/geom.js'; import '../js/model.js'; import '../js/plan.js'; import '../js/view3d.js';
const { RM } = globalThis;
const near = (a, b, e = 0.001) => assert.ok(Math.abs(a - b) <= e, `${a} != ${b}`);
const demo = () => {
  const r = RM.SHAPES.rect(); r.walls[0].len = 12.43; r.walls[1].len = 9.1; r.height = 4;
  r.openings.push({ kind: 'door', wall: 2, off: 2, w: 1, h: 2.1, sill: null }, { kind: 'window', wall: 1, off: null, w: null, h: null, sill: null });
  const s = { ...RM.mkStage(), w: 8, d: 4, h: 0.8, stairs: [{ side: 'front', off: 1, w: 1, steps: null }, { side: 'left', off: null, w: null, steps: 3 }] };
  return RM.mkArea('Großer Saal', r, [s]);
};
test('Eingabe mit Komma und Einheiten', () => {
  near(RM.parseLen('4,25'), 4.25); near(RM.parseLen('425 cm'), 4.25); near(RM.parseLen('4250mm'), 4.25);
  for (const x of ['', 'abc', '-3', '1,2,3', '99999']) assert.equal(RM.parseLen(x), null);
});
test('Ablauf springt weiter und überspringt fertige Wände', () => {
  const a = RM.mkArea('x', RM.SHAPES.rect());
  a.room.walls[0].len = 5; assert.equal(RM.next(a, 'room.walls.0.len'), 'room.walls.1.len');
  a.room.walls[1].len = 4; assert.equal(RM.next(a, 'room.walls.1.len'), 'room.height');
  a.room.height = 3; assert.equal(RM.next(a, 'room.height'), null);
});
test('Kaputte und bösartige Projektdateien', () => {
  for (const x of [null, 5, {}, { areas: 'x' }]) assert.throws(() => RM.clean(x));
  const p = RM.clean({ name: 7, areas: [null, { name: 'A', room: { walls: [1], corners: [] }, stages: [{ w: '<b>', d: -1, rot: 33 }] }] });
  assert.equal(p.areas.length, 1); assert.equal(p.areas[0].room, null); assert.equal(p.areas[0].stages[0].w, null);
  const d = demo(), q = RM.clean(JSON.parse(JSON.stringify({ name: 'P', areas: [d] })));
  assert.deepEqual(q.areas[0].room, d.room);
});
test('Freie Form und Formänderungen bleiben geschlossen', () => {
  const f = RM.fromPoints([[0, 0], [0, 4], [3, 5], [6, 4], [6, 0]]);
  near(RM.area(RM.solve(f).pts), 27, 0.01);
  const r = RM.SHAPES.rect(); r.walls[0].len = 6; r.walls[1].len = 4; r.openings.push({ kind: 'door', wall: 2, off: null, w: null, h: null, sill: null });
  RM.editShape(r, 1, 'niche'); assert.equal(r.walls.length, 8); assert.equal(r.openings[0].wall, 6);
  const s = RM.solve(r); near(RM.area(s.pts), 6 * 4 + 0.6 * 4 / 3, 0.02);
  const v = RM.SHAPES.rect(); RM.editShape(v, 0, 'bump'); near(RM.area(RM.solve(v).pts), 20 - 0.6 * 5 / 3, 0.02);
  assert.equal(RM.editShape(RM.SHAPES.l(), 3, 'remove').walls.length, 5);
});
test('Kennwerte', () => {
  const f = Object.fromEntries(RM.facts(demo()));
  assert.equal(f['Fläche'], '113,11 m²'); assert.equal(f['Bühne Podeste'], '16 × (2 × 1 m)'); assert.equal(f['Bühne lichte Höhe'], '3,20 m (berechnet)');
});
test('DXF und PDF', () => {
  const d = RM.dxf(demo()); assert.ok(d.endsWith('EOF\r\n')); assert.equal(d.trimEnd().split('\r\n').length % 2, 0); assert.ok(!/NaN|undefined/.test(d)); assert.ok(/^[\x00-\x7f]*$/.test(d));
  const p = RM.pdf({ name: 'Prüfung (1)' }, [demo(), RM.mkArea('Nur Bühne', null, [{ ...RM.mkStage(), stairs: [{ side: 'left', off: null, w: null, steps: null }] }])]);
  assert.ok(!/NaN|undefined/.test(p));
  if (process.env.OUT) { writeFileSync(process.env.OUT + '/t.pdf', p, 'latin1'); writeFileSync(process.env.OUT + '/t.dxf', d); }
});
test('3D-Flächen für Raum und Bühne', () => assert.ok(RM.faces(demo()).length > 15));

test('Objekte, Fotos, Notiz und Messwerte überleben Sichern und Laden, Müll nicht', () => {
  const a = demo(); a.objects.push({ ...RM.mkObject('table'), rot: 45, x: 1, y: 6 }, RM.mkObject('column')); a.note = 'Strom links\n' + 'lang '.repeat(200);
  a.photos.push({ id: 'x', img: 'babcdefgh1', name: 'Rampe', w: 40, h: 30, marks: [{ a: [0.1, 0.2], b: [0.9, 0.2], len: 3.2 }] });
  a.sheet.push({ t: 1, kind: 'Länge', value: 3.2, unit: 'm', isLength: true, label: 'Wand 1' });
  const b = RM.clean(JSON.parse(JSON.stringify({ areas: [a] }))).areas[0];
  assert.equal(b.objects.length, 2); assert.equal(b.photos[0].marks[0].len, 3.2); assert.equal(b.sheet.length, 1); assert.equal(b.note, a.note);
  const c = RM.clean({ areas: [{ objects: [{ kind: 'constructor' }, { kind: '<x>' }], photos: [{ img: '"><img>' }], sheet: [{ value: 'x' }], note: 5 }] }).areas[0];
  assert.deepEqual([c.objects.length, c.photos.length, c.sheet.length, c.note], [0, 0, 0, '']);
  const old = demo(); for (const k of ['objects', 'photos', 'note', 'sheet']) delete old[k]; assert.deepEqual(RM.clean({ areas: [old] }).areas[0].objects, []);
  const g = RM.objGeo(a, a.objects[0], RM.solve(a.room).pts); near(g.box[2], (1.8 + 0.8) / Math.SQRT2); near(g.box[0], 1);
  assert.ok(RM.dxf(a).includes('OBJEKT'));
  const p = RM.pdf({ name: 'P' }, [a]); assert.ok(!/NaN|undefined/.test(p)); assert.ok(p.includes('(Notiz)'));
});
