/* Projektdaten: Vorlagen, Prüfung geladener Dateien, Reihenfolge der Messungen. */
(() => {
const RM = globalThis.RM ??= {};
const id = () => Math.random().toString(36).slice(2, 10);
const STD = { door: { w: 0.9, h: 2, sill: 0 }, window: { w: 1.2, h: 1.2, sill: 0.9 }, stage: { w: 6, d: 4, h: 0.6 }, height: 2.5, stair: { w: 1 } };
// Objekte für den Plan: Name, Breite, Tiefe, Höhe, rund?
const OBJECTS = { table: ['Tisch', 1.8, 0.8, 0.75], chair: ['Stuhl', 0.5, 0.5, 0.9], high: ['Stehtisch', 0.8, 0.8, 1.1, true], column: ['Säule', 0.4, 0.4, 3, true], speaker: ['Lautsprecher', 0.6, 0.6, 1.6], desk: ['Technikpult', 2, 0.8, 0.9], truss: ['Traverse', 6, 0.3, 0.3], cabinet: ['Schrank', 1, 0.6, 2], sofa: ['Sofa', 2, 0.9, 0.8], radiator: ['Heizkörper', 1.2, 0.15, 0.6], box: ['Objekt', 1, 1, 1] };
const SIDES = { front: 'vorne', left: 'links', right: 'rechts', back: 'hinten' };

const mkRoom = (defs, turns) => ({
  height: null, walls: defs.map(d => ({ len: null, def: d })),
  corners: turns.map(t => ({ turn: t, free: false })), diags: [], openings: [], roofs: [],
});
const SHAPES = {
  rect: () => mkRoom([5, 4, 5, 4], [90, 90, 90, 90]),
  roof: () => { const r = mkRoom([5, 4, 5, 4], [90, 90, 90, 90]); for (const i of [0, 2]) r.walls[i].slope = { knee: null, run: null }; return r; },
  l: () => mkRoom([6, 2.5, 3, 2, 3, 4.5], [90, 90, 90, -90, 90, 90]),
};
// Freie Form aus gezeichneten Punkten
function fromPoints(p) {
  let s = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; });
  if (s < 0) p = [...p].reverse();
  const n = p.length, dir = p.map((a, i) => { const b = p[(i + 1) % n]; return Math.atan2(b[1] - a[1], b[0] - a[0]); });
  const turns = dir.map((d, i) => { const t = d - dir[(i + n - 1) % n]; return Math.round(Math.atan2(Math.sin(t), Math.cos(t)) * 1800 / Math.PI) / 10; });
  const r = mkRoom(p.map((a, i) => RM.dist(a, p[(i + 1) % n])), turns);
  r.corners.forEach(c => c.free = Math.abs(c.turn) !== 90);
  return r;
}
const mkStage = (n = 1) => ({ id: id(), name: n > 1 ? 'Bühne ' + n : 'Bühne', w: null, d: null, h: null, clear: null, x: null, y: null, rot: 0, podeste: true, stairs: [] });
const mkArea = (name, room, stages = []) => ({ id: id(), name, room, stages, objects: [], photos: [], note: '', sheet: [] });
const mkObject = kind => ({ id: id(), kind, name: OBJECTS[kind][0], w: null, d: null, h: null, x: null, y: null, rot: 0 });
const mkProject = name => ({ id: id(), name, changed: Date.now(), areas: [] });

// Geladene Dateien: nur bekannte Felder, nur plausible Zahlen
const num = (v, lo = 0, hi = 1000) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
const pos = v => num(v, 0.001);
const str = (v, f) => typeof v === 'string' && v.trim() ? v.slice(0, 120) : f;
const arr = v => Array.isArray(v) ? v.slice(0, 200) : [];
function cleanRoom(r) {
  if (!r || !Array.isArray(r.walls) || !Array.isArray(r.corners)) return null;
  const n = r.walls.length;
  if (n < 3 || n > 40 || r.corners.length !== n) return null;
  const idx = v => Number.isInteger(v) && v >= 0 && v < n;
  return {
    height: pos(r.height),
    walls: r.walls.map(w => ({ len: pos(w?.len), def: pos(w?.def) ?? 3, ...(w?.slope && typeof w.slope === 'object' ? { slope: { knee: num(w.slope.knee), run: pos(w.slope.run) } } : {}) })),
    corners: r.corners.map(c => ({ turn: num(c?.turn, -180, 180) ?? 90, free: !!c?.free })),
    diags: arr(r.diags).filter(d => idx(d?.a) && idx(d?.b) && d.a !== d.b).map(d => ({ a: d.a, b: d.b, len: pos(d.len) })),
    openings: arr(r.openings).filter(o => idx(o?.wall)).map(o => ({ kind: o.kind === 'window' ? 'window' : 'door', wall: o.wall, off: num(o.off), w: pos(o.w), h: pos(o.h), sill: num(o.sill) })),
    roofs: arr(r.roofs).filter(o => idx(o?.wall) && r.walls[o.wall]?.slope).map(o => ({ kind: o.kind === 'dormer' ? 'dormer' : 'skylight', wall: o.wall, off: num(o.off), w: pos(o.w), h: pos(o.h), sill: num(o.sill), front: num(o.front), roof: o.roof === 'gable' ? 'gable' : 'flat', ridge: pos(o.ridge), winW: pos(o.winW), winH: pos(o.winH), winSill: num(o.winSill) })),
  };
}
function clean(p) {
  if (!p || !Array.isArray(p.areas)) throw new Error('Das ist keine Raummaß-Projektdatei.');
  return {
    id: id(), name: str(p.name, 'Projekt'), changed: num(p.changed, 0, 1e14) ?? Date.now(),
    areas: arr(p.areas).filter(a => a && typeof a === 'object').map((a, i) => ({
      id: id(), name: str(a.name, 'Bereich ' + (i + 1)), room: cleanRoom(a.room),
      note: typeof a.note === 'string' ? a.note.slice(0, 5000) : '',
      objects: arr(a.objects).filter(o => typeof o?.kind === 'string' && Object.hasOwn(OBJECTS, o.kind)).map(o => ({ id: id(), kind: o.kind, name: str(o.name, OBJECTS[o.kind][0]), w: pos(o.w), d: pos(o.d), h: pos(o.h), x: num(o.x, -1000), y: num(o.y, -1000), rot: num(o.rot, 0, 359) ?? 0 })),
      photos: arr(a.photos).filter(f => /^b[a-z0-9]{8,30}$/.test(f?.img)).map(f => ({ id: id(), img: f.img, name: str(f.name, 'Foto'), w: num(f.w, 1, 10000) ?? 4, h: num(f.h, 1, 10000) ?? 3, marks: arr(f.marks).filter(m => [m?.a, m?.b].every(q => Array.isArray(q) && num(q[0], 0, 1) != null && num(q[1], 0, 1) != null)).map(m => ({ a: [m.a[0], m.a[1]], b: [m.b[0], m.b[1]], len: pos(m.len) })) })),
      sheet: (Array.isArray(a.sheet) ? a.sheet : []).slice(0, 500).filter(v => num(v?.value, -1e6, 1e6) != null).map(v => ({ t: num(v.t, 0, 1e14) ?? 0, kind: str(v.kind, 'Länge'), value: v.value, unit: ['m', 'm²', 'm³', '°'].includes(v.unit) ? v.unit : 'm', isLength: !!v.isLength, label: str(v.label, '') })),
      stages: arr(a.stages).filter(s => s && typeof s === 'object').map(s => ({
        id: id(), name: str(s.name, 'Bühne'), w: pos(s.w), d: pos(s.d), h: pos(s.h), clear: pos(s.clear),
        x: num(s.x, -1000), y: num(s.y, -1000), rot: [0, 90, 180, 270].includes(s.rot) ? s.rot : 0, podeste: s.podeste !== false,
        stairs: arr(s.stairs).filter(t => t && typeof t === 'object').map(t => ({ side: SIDES[t.side] ? t.side : 'front', off: num(t.off), w: pos(t.w), steps: Number.isInteger(t.steps) ? num(t.steps, 1, 30) : null })),
      })),
    })),
  };
}

const mkRoof = (kind, wall) => ({ kind, wall, off: null, w: null, h: null, sill: null, front: null, roof: 'flat', ridge: null, winW: null, winH: null, winSill: null });
const roofName = (r, i) => (r.roofs[i].kind === 'dormer' ? 'Gaube ' : 'Dachfenster ') + r.roofs.slice(0, i + 1).filter(x => x.kind === r.roofs[i].kind).length;
// Alle messbaren Felder in sinnvoller Reihenfolge
const letter = i => i < 26 ? String.fromCharCode(65 + i) : 'A' + (i - 25);
function targets(a) {
  const t = [], r = a.room;
  if (r) {
    r.walls.forEach((w, i) => t.push({ path: `room.walls.${i}.len`, label: `Wand ${i + 1}`, group: 'wall' }));
    r.diags.forEach((d, i) => t.push({ path: `room.diags.${i}.len`, label: `Diagonale ${letter(d.a)}–${letter(d.b)}`, group: 'diag' }));
    t.push({ path: 'room.height', label: 'Raumhöhe', group: 'room' });
    r.walls.forEach((w, i) => { if (w.slope) t.push({ path: `room.walls.${i}.slope.knee`, label: `Schräge Wand ${i + 1} Kniestock`, group: 'room' }, { path: `room.walls.${i}.slope.run`, label: `Schräge Wand ${i + 1} Tiefe`, group: 'room' }); });
    r.openings.forEach((o, i) => {
      const n = (o.kind === 'door' ? 'Tür ' : 'Fenster ') + (r.openings.slice(0, i + 1).filter(x => x.kind === o.kind).length);
      t.push({ path: `room.openings.${i}.w`, label: n + ' Breite', group: 'open' }, { path: `room.openings.${i}.h`, label: n + ' Höhe', group: 'open' }, { path: `room.openings.${i}.off`, label: n + ' Abstand links', group: 'open' });
      if (o.kind === 'window') t.push({ path: `room.openings.${i}.sill`, label: n + ' Brüstung', group: 'open' });
    });
    r.roofs.forEach((o, i) => {
      const n = roofName(r, i), p = `room.roofs.${i}.`, add = (k, l, group = 'open') => t.push({ path: p + k, label: n + ' ' + l, group });
      add('w', 'Breite');
      if (o.kind === 'dormer') { add('h', 'Innenhöhe vorne'); if (o.roof === 'gable') add('ridge', 'Firsthöhe'); add('off', 'Abstand links'); add('front', 'Abstand zur Wand', 'place'); add('winW', 'Fenster Breite', 'place'); add('winH', 'Fenster Höhe', 'place'); add('winSill', 'Fenster Brüstung', 'place'); }
      else { add('h', 'Länge'); add('sill', 'Unterkante'); add('off', 'Abstand links'); }
    });
  }
  a.stages.forEach((s, i) => {
    for (const [k, l] of [['w', 'Breite'], ['d', 'Tiefe'], ['h', 'Höhe'], ['clear', 'lichte Höhe']]) t.push({ path: `stages.${i}.${k}`, label: `${s.name} ${l}`, group: 'stage' });
    if (r) t.push({ path: `stages.${i}.x`, label: `${s.name} Abstand links`, group: 'place' }, { path: `stages.${i}.y`, label: `${s.name} Abstand oben`, group: 'place' });
    s.stairs.forEach((_, j) => t.push({ path: `stages.${i}.stairs.${j}.w`, label: `${s.name} Treppe ${j + 1} Breite`, group: 'stage' }, { path: `stages.${i}.stairs.${j}.off`, label: `${s.name} Treppe ${j + 1} Abstand`, group: 'place' }));
  });
  a.objects.forEach((o, i) => { for (const [k, l] of [['w', 'Breite'], ['d', 'Tiefe'], ['h', 'Höhe'], ['x', 'Abstand links'], ['y', 'Abstand oben']]) t.push({ path: `objects.${i}.${k}`, label: `${o.name} ${l}`, group: 'place' }); });
  a.photos.forEach((f, i) => f.marks.forEach((_, j) => t.push({ path: `photos.${i}.marks.${j}.len`, label: `${f.name}, Maß ${j + 1}`, group: 'photo' })));
  return t;
}
const get = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);
function set(o, path, v) { const k = path.split('.'), l = k.pop(); const t = k.reduce((x, y) => x?.[y], o); if (t) t[l] = v; }
// Nächstes leeres Feld. Steht die Raumform fest, werden restliche Wände übersprungen.
function next(a, path) {
  const own = path.match(/^(objects|photos)\.\d+\./)?.[0]; // Objekte und Fotos: im selben Element bleiben
  if (own) { const l = targets(a).filter(x => x.path.startsWith(own) && !/\.[xy]$/.test(x.path)); return l.slice(l.findIndex(x => x.path === path) + 1).find(x => get(a, x.path) == null)?.path ?? null; }
  const t = targets(a), i = t.findIndex(x => x.path === path), done = a.room && !RM.solve(a.room).missing;
  const open = x => get(a, x.path) == null && x.group !== 'place' && !(done && (x.group === 'wall' || x.group === 'diag'));
  return ([...t.slice(i + 1), ...t.slice(0, Math.max(i, 0))].find(open))?.path ?? null;
}
function parseLen(s) { // "4,25", "4.25 m", "425 cm", "4250mm"
  const m = String(s).trim().toLowerCase().match(/^(\d+(?:[.,]\d+)?|[.,]\d+)\s*(mm|cm|m)?$/);
  if (!m) return null;
  const v = parseFloat(m[1].replace(',', '.')) / ({ mm: 1000, cm: 100 }[m[2]] || 1);
  return v <= 1000 ? v : null;
}
const fmt = (v, d = 2) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

// Wand teilen / Nische einfügen / Ecke entfernen. Bereits gemessene Nachbarn bleiben.
function editShape(room, i, op) {
  RM.settle(room);
  const n = room.walls.length, w = room.walls[i], len = w.len ?? w.def, sl = w.slope ? { slope: { ...w.slope } } : {}, W = l => ({ len: null, def: l }), S = l => ({ ...W(l), ...structuredClone(sl) }), C = t => ({ turn: t, free: false });
  let add = 0;
  if (op === 'niche' || op === 'bump') {
    const s = op === 'niche' ? 1 : -1; // Nische nach außen, Vorsprung nach innen
    room.walls.splice(i, 1, S(len / 3), W(0.6), W(len / 3), W(0.6), S(len / 3));
    room.corners.splice(i + 1, 0, C(-90 * s), C(90 * s), C(90 * s), C(-90 * s)); add = 4;
  } else if (op === 'split') {
    room.walls.splice(i, 1, S(len / 2), S(len / 2)); room.corners.splice(i + 1, 0, { turn: 0, free: true }); add = 1;
  } else if (op === 'remove' && n > 3) { // Ecke am Anfang der Wand i entfernen
    const p = RM.solve(room).pts; p.splice(i, 1); const f = fromPoints(p);
    f.height = room.height; f.openings = [];
    return f;
  }
  room.openings = room.openings.filter(o => o.wall !== i).map(o => ({ ...o, wall: o.wall > i ? o.wall + add : o.wall }));
  room.roofs = room.roofs.filter(o => o.wall !== i).map(o => ({ ...o, wall: o.wall > i ? o.wall + add : o.wall }));
  room.diags.forEach(d => { if (d.a > i) d.a += add; if (d.b > i) d.b += add; });
  if (add && w.len != null) room.diags.push({ a: i, b: (i + add + 1) % (n + add), len: w.len }); // altes Gesamtmaß behalten
  return room;
}
Object.assign(RM, { STD, SIDES, SHAPES, fromPoints, mkStage, mkArea, mkObject, mkRoof, roofName, OBJECTS, mkProject, clean, targets, next, get, set, parseLen, fmt, editShape, letter });
})();
