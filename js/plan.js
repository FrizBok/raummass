/* Plan als Liste einfacher Zeichenelemente in Metern. Daraus entstehen Bildschirm, PNG, PDF und DXF. */
(() => {
const RM = globalThis.RM ??= {};
const { STD, fmt } = RM;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l]; };
const THICK = 0.12;

// Bühne in Weltkoordinaten
function stageGeo(area, s, pts) {
  const w = s.w ?? STD.stage.w, d = s.d ?? STD.stage.d, turned = s.rot % 180 !== 0;
  const bw = turned ? d : w, bd = turned ? w : d, b = pts ? RM.bbox(pts) : null;
  const k = area.stages.indexOf(s);
  const x = b ? b.x + (s.x ?? Math.max(0, (b.X - b.x - bw) / 2)) : area.stages.slice(0, k).reduce((t, q) => t + (q.w ?? STD.stage.w) + 2, 0);
  const y = b ? b.y + (s.y ?? 0) : 0;
  const c = [x + bw / 2, y + bd / 2], a = s.rot * Math.PI / 180, co = Math.round(Math.cos(a)), si = Math.round(Math.sin(a));
  const at = (u, v) => [c[0] + (u - w / 2) * co - (v - d / 2) * si, c[1] + (u - w / 2) * si + (v - d / 2) * co]; // v = d ist vorne
  return { w, d, h: s.h ?? STD.stage.h, at, box: [x, y, bw, bd], pts: [at(0, 0), at(w, 0), at(w, d), at(0, d)] };
}
// Objekt: x, y ist die linke obere Ecke des umschließenden Rechtecks
function objGeo(area, o, pts) {
  const [, W, D, H, round] = RM.OBJECTS[o.kind], w = o.w ?? W, d = o.d ?? (round ? w : D), h = o.h ?? H, b = pts ? RM.bbox(pts) : { x: 0, y: 0, X: 6, Y: 4 };
  const a = o.rot * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), bw = round ? w : Math.abs(w * co) + Math.abs(d * si), bd = round ? d : Math.abs(w * si) + Math.abs(d * co), k = area.objects.indexOf(o) * 0.3;
  const x = b.x + (o.x ?? (b.X - b.x - bw) / 2 + k), y = b.y + (o.y ?? (b.Y - b.y - bd) / 2 + k), c = [x + bw / 2, y + bd / 2];
  const at = (u, v) => [c[0] + u * co - v * si, c[1] + u * si + v * co];
  const p = round ? Array.from({ length: 24 }, (_, i) => at(w / 2 * Math.cos(i * Math.PI / 12), d / 2 * Math.sin(i * Math.PI / 12))) : [at(-w / 2, -d / 2), at(w / 2, -d / 2), at(w / 2, d / 2), at(-w / 2, d / 2)];
  return { w, d, h, c, box: [x, y, bw, bd], pts: p };
}
function stairGeo(s, g, t) {
  const L = t.side === 'front' || t.side === 'back' ? g.w : g.d, w = Math.min(t.w ?? STD.stair.w, L);
  const off = Math.min(t.off ?? (L - w) / 2, L - w), n = t.steps ?? Math.max(1, Math.ceil(g.h / 0.2 - 0.01) - 1), run = 0.28;
  // q(entlang der Kante, Abstand von der Bühne)
  const q = { front: (e, o) => g.at(e, g.d + o), back: (e, o) => g.at(e, -o), left: (e, o) => g.at(-o, e), right: (e, o) => g.at(g.w + o, e) }[t.side];
  return { w, off, n, run, q };
}
function openGeo(room, sol, o) {
  const std = STD[o.kind], L = sol.lens[o.wall], w = Math.min(o.w ?? std.w, L);
  const off = Math.max(0, Math.min(o.off ?? (L - w) / 2, L - w)), a = sol.pts[o.wall], b = sol.pts[(o.wall + 1) % sol.pts.length];
  const dir = unit(sub(b, a)), out = [dir[1], -dir[0]];
  return { w, off, h: o.h ?? std.h, sill: o.sill ?? std.sill, dir, out, p: add(a, dir, off), q: add(a, dir, off + w) };
}
function outer(p, t) { // Außenkante mit sauberen Ecken
  const n = p.length;
  return p.map((b, i) => {
    const u = unit(sub(b, p[(i + n - 1) % n])), v = unit(sub(p[(i + 1) % n], b)), k = 1 + u[0] * v[0] + u[1] * v[1];
    const m = [u[1] + v[1], -u[0] - v[0]];
    return k < 0.2 ? add(b, [u[1], -u[0]], t) : add(b, m, t / k);
  });
}
// mm = Meter je Papier-Millimeter; active = Pfad des aktiven Feldes
function plan(area, { mm = 0.05, active = '' } = {}) {
  const P = [], sol = area.room && RM.solve(area.room), r = area.room;
  const poly = (layer, pts, o = {}) => P.push({ k: 'poly', layer, pts, ...o }), line = (layer, a, b, o = {}) => P.push({ k: 'line', layer, a, b, ...o });
  const text = (layer, p, s, o = {}) => P.push({ k: 'text', layer, p, s, size: 3, rot: 0, ...o });
  const dim = (a, b, out, dist, s, o = {}) => {
    const A = add(a, out, dist * mm), B = add(b, out, dist * mm), d = unit(sub(b, a)), L = RM.dist(a, b);
    line('MASS', A, B, o);
    for (const [p, q] of [[a, A], [b, B]]) { line('MASS', add(p, out, mm), add(q, out, mm), o); line('MASS', add(add(q, d, -0.8 * mm), out, -0.8 * mm), add(add(q, d, 0.8 * mm), out, 0.8 * mm), o); }
    let rot = Math.atan2(d[1], d[0]); if (rot > Math.PI / 2 - 0.01 || rot < -Math.PI / 2 - 0.01) rot += Math.PI;
    const up = [Math.sin(rot), -Math.cos(rot)], small = L / mm < s.length * 1.9;
    text('MASS', add(add([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], up, 2.2 * mm), small ? out : [0, 0], 3 * mm), s, { rot, ...o });
  };
  if (r) {
    const n = sol.pts.length, out = outer(sol.pts, THICK);
    poly('BODEN', sol.pts, { fill: true });
    const roof = RM.ceiling(r, sol, true).filter(c => c.wall != null);
    for (const c of roof) poly('SCHRAEGE', c.poly, { fill: true, dash: true, thin: true, active: active.startsWith(`room.walls.${c.wall}.slope`) });
    for (const c of roof) {
      for (const [a, b] of RM.contour(c, 2)) { line('SCHRAEGE', a, b, { thin: true }); text('SCHRAEGE', add(a, sub(b, a), 0.12), '2 m', { size: 2.2, box: true }); }
      const a = sol.pts[c.wall], b = sol.pts[(c.wall + 1) % n], d = unit(sub(b, a)), s = r.walls[c.wall].slope, q = c.poly.map(p => (p[0] - a[0]) * -d[1] + (p[1] - a[1]) * d[0]);
      let rot = Math.atan2(d[1], d[0]); if (rot > Math.PI / 2 - 0.01 || rot < -Math.PI / 2 - 0.01) rot += Math.PI;
      if (Math.max(...q) - Math.min(...q) > 5 * mm) { const w = c.poly.map(p => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]), u = Math.min(...w) + (Math.max(...w) - Math.min(...w)) * 0.7, v = Math.min(...q) + 2.6 * mm; text('SCHRAEGE', add(add(a, d, u), [-d[1], d[0]], v), `Schräge ${s.knee == null || s.run == null || r.height == null ? 'ca. ' : ''}${Math.round(c.angle)}°`, { size: 2.3, rot, box: true }); }
    }
    r.roofs.forEach((o, i) => {
      const g = RM.roofGeo(r, sol, o), act = active.startsWith(`room.roofs.${i}.`); if (!g?.ok) return;
      const c = g.s.P(g.off + g.w / 2, 0), dn = unit(sub(g.s.P(0, 1), g.s.P(0, 0)));
      if (o.kind === 'dormer') {
        poly('GAUBE', g.pts, { fill: true, active: act });
        if (g.gable) line('GAUBE', g.s.P(g.off + g.w / 2, g.front), g.pts[3], { thin: true, active: act });
        if (o.winW != null && o.winH != null) { const w = Math.min(o.winW, g.w), t = g.off + (g.w - w) / 2; poly('FENSTER', [g.s.P(t, g.front), g.s.P(t + w, g.front), g.s.P(t + w, g.front + 0.08), g.s.P(t, g.front + 0.08)], { fill: true, active: act }); }
        text('GAUBE', add(c, dn, g.front + RM.dist(g.pts[1], g.pts[2]) / 2), RM.roofName(r, i), { size: 2.3, box: true, active: act });
      } else {
        poly('FENSTER', g.pts, { fill: true, active: act });
        line('FENSTER', g.pts[0], g.pts[2], { thin: true, active: act }); line('FENSTER', g.pts[1], g.pts[3], { thin: true, active: act });
      }
    });
    sol.pts.forEach((p, i) => {
      const j = (i + 1) % n;
      poly('WAND', [p, sol.pts[j], out[j], out[i]], { fill: true, wall: i, active: active === `room.walls.${i}.len` });
    });
    r.openings.forEach((o, i) => {
      const g = openGeo(r, sol, o), act = active.startsWith(`room.openings.${i}.`);
      const p2 = add(g.p, g.out, THICK), q2 = add(g.q, g.out, THICK);
      poly('OEFFNUNG', [g.p, g.q, q2, p2], { fill: true, active: act });
      if (o.kind === 'door') { // öffnet in den Raum
        line('OEFFNUNG', g.p, add(g.p, g.out, -g.w), { active: act });
        const a0 = Math.atan2(-g.out[1], -g.out[0]), pts = [];
        for (let k = 0; k <= 12; k++) { const a = a0 - (Math.PI / 2) * k / 12; pts.push(add(g.p, [Math.cos(a), Math.sin(a)], g.w)); }
        poly('OEFFNUNG', pts, { open: true, thin: true, active: act });
      } else line('OEFFNUNG', add(g.p, g.out, THICK / 2), add(g.q, g.out, THICK / 2), { active: act });
    });
    r.diags.forEach((d, i) => {
      const a = sol.pts[d.a], b = sol.pts[d.b], act = active === `room.diags.${i}.len`;
      line('DIAGONALE', a, b, { dash: true, active: act });
      text('DIAGONALE', add(a, sub(b, a), 0.4), d.len != null ? fmt(d.len) : '?', { active: act, box: true });
    });
    sol.pts.forEach((p, i) => {
      const j = (i + 1) % n, d = unit(sub(sol.pts[j], p)), w = r.walls[i];
      const known = w.len != null || !sol.missing;
      dim(out[i], out[j], [d[1], -d[0]], 5, (known ? '' : 'ca. ') + fmt(w.len ?? sol.lens[i]), { active: active === `room.walls.${i}.len`, guess: !known, wall: i });
    });
    if (r.corners.some(c => c.free)) sol.pts.forEach((p, i) => text('ECKE', add(p, sub(out[i], p), -1 - 2.5 * mm / THICK), RM.letter(i), { size: 2.6 }));
  }
  area.stages.forEach((s, i) => {
    const g = stageGeo(area, s, sol?.pts), act = active.startsWith(`stages.${i}.`);
    poly('BUEHNE', g.pts, { fill: true, active: act, stage: i });
    if (s.podeste) {
      const q = RM.podeste(g.w, g.d);
      for (let k = 1; k <= q.nx; k++) if (k * q.pw < g.w - 0.005) line('PODEST', g.at(k * q.pw, 0), g.at(k * q.pw, g.d), { thin: true });
      for (let k = 1; k <= q.ny; k++) if (k * q.pd < g.d - 0.005) line('PODEST', g.at(0, k * q.pd), g.at(g.w, k * q.pd), { thin: true });
    }
    s.stairs.forEach(t => {
      const z = stairGeo(s, g, t);
      for (let k = 0; k < z.n; k++) poly('TREPPE', [z.q(z.off, k * z.run), z.q(z.off + z.w, k * z.run), z.q(z.off + z.w, (k + 1) * z.run), z.q(z.off, (k + 1) * z.run)], { fill: true, thin: true });
    });
    const c = g.at(g.w / 2, g.d / 2), ca = v => v == null ? 'ca. ' : '';
    text('TEXT', add(c, [0, -2.2 * mm]), s.name, { size: 3.4, bold: true, box: true });
    text('TEXT', add(c, [0, 2.4 * mm]), `${ca(s.w)}${fmt(g.w)} × ${ca(s.d)}${fmt(g.d)} m, ${ca(s.h)}h ${fmt(g.h)}`, { size: 2.6, box: true });
    text('TEXT', g.at(g.w / 2, g.d - 2.4 * mm), 'vorne', { size: 2.2, box: true });
    if (!r) {
      dim(g.at(0, 0), g.at(g.w, 0), unit(sub(g.at(0, 0), g.at(0, g.d))), 5 + (s.stairs.some(t => t.side === 'back') ? 6 : 0), ca(s.w) + fmt(g.w), { active: active === `stages.${i}.w`, guess: s.w == null });
      const left = s.stairs.filter(t => t.side === 'left').reduce((m, t) => { const z = stairGeo(s, g, t); return Math.max(m, z.n * z.run / mm); }, 0);
      dim(g.at(0, g.d), g.at(0, 0), unit(sub(g.at(0, 0), g.at(g.w, 0))), 5 + left, ca(s.d) + fmt(g.d), { active: active === `stages.${i}.d`, guess: s.d == null });
    }
  });
  area.objects.forEach((o, i) => {
    const g = objGeo(area, o, sol?.pts), act = active.startsWith(`objects.${i}.`);
    poly('OBJEKT', g.pts, { fill: true, active: act });
    if (o.name.length * 1.3 * mm <= g.box[2] * 1.6) text('OBJEKT', g.c, o.name, { size: 2.3 }); // Name nur, wenn er passt
  });
  return P;
}
function facts(area) {
  const f = [], r = area.room;
  if (r) {
    const s = RM.solve(r), c = s.missing ? 'ca. ' : '', A = RM.area(s.pts);
    f.push(['Fläche', c + fmt(A) + ' m²'], ['Umfang', c + fmt(RM.perimeter(s.pts)) + ' m']);
    const sl = r.walls.map(w => w.slope).filter(Boolean), cells = RM.ceiling(r, s), g = c || (sl.some(x => x.knee == null || x.run == null) ? 'ca. ' : '');
    if (r.height != null) f.push([sl.length ? 'Raumhöhe (höchste Stelle)' : 'Raumhöhe', fmt(r.height) + ' m'], ['Volumen', g + fmt(RM.volume(cells)) + ' m³']);
    if (r.height != null && sl.length) f.push(['Wohnfläche mit Schrägen', g + fmt(RM.living(cells)) + ' m²']);
  }
  for (const s of area.stages) {
    const g = stageGeo(area, s, null), c = s.w == null || s.d == null ? 'ca. ' : '';
    f.push([s.name, `${c}${fmt(g.w * g.d)} m²`]);
    const cl = s.clear ?? (r?.height != null && s.h != null && !r.walls.some(w => w.slope) ? r.height - s.h : null);
    if (cl != null) f.push([s.name + ' lichte Höhe', fmt(cl) + ' m' + (s.clear == null ? ' (berechnet)' : '')]);
    if (s.podeste) { const q = RM.podeste(g.w, g.d), rest = [q.restW > 0.005 && fmt(q.restW) + ' m Breite', q.restD > 0.005 && fmt(q.restD) + ' m Tiefe'].filter(Boolean); f.push([s.name + ' Podeste', `${c}${q.count} × (2 × 1 m)` + (rest.length ? ', Rest ' + rest.join(' und ') : '')]); }
  }
  return f;
}
function bounds(P) {
  const pts = P.flatMap(e => e.k === 'poly' ? e.pts : e.k === 'line' ? [e.a, e.b] : [e.p]);
  return pts.length ? RM.bbox(pts) : { x: 0, y: 0, X: 1, Y: 1 };
}

const LIGHT = { bg: '#ffffff', BODEN: '#f4f4f1', SCHRAEGE: '#e3e6f2', GAUBE: '#fbfbfa', FENSTER: '#a9d0ea', WAND: '#23262b', OEFFNUNG: '#ffffff', ink: '#23262b', MASS: '#5b626c', BUEHNE: '#ffd9a0', BUEHNE_S: '#a85b00', TREPPE: '#fff0d6', OBJEKT: '#dbe5ee', guess: '#7d8590', active: '#e0062e' };
// f: Welt -> Pixel, pxmm: Pixel je Papier-mm
function drawCanvas(ctx, P, f, pxmm, C = LIGHT) {
  ctx.lineJoin = 'round';
  const path = pts => { ctx.beginPath(); pts.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](...f(p))); };
  for (const e of P.filter(e => e.k !== 'text')) {
    ctx.setLineDash(e.dash ? [2 * pxmm, 1.4 * pxmm] : e.guess ? [pxmm, pxmm] : []);
    ctx.lineWidth = (e.active ? 0.6 : e.thin || e.layer === 'MASS' ? 0.2 : 0.35) * pxmm;
    ctx.strokeStyle = e.active ? C.active : e.layer === 'MASS' ? (e.guess ? C.guess : C.MASS) : ['BUEHNE', 'PODEST', 'TREPPE'].includes(e.layer) ? C.BUEHNE_S : ['DIAGONALE', 'SCHRAEGE'].includes(e.layer) ? C.MASS : C.ink;
    if (e.k === 'line') { path([e.a, e.b]); ctx.stroke(); continue; }
    path(e.pts); if (!e.open) ctx.closePath();
    if (e.fill) { ctx.fillStyle = e.layer === 'WAND' && e.active ? C.active : C[e.layer] || C.bg; ctx.fill(); }
    if (e.layer !== 'BODEN') ctx.stroke();
  }
  ctx.setLineDash([]); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const e of P.filter(e => e.k === 'text')) {
    ctx.save(); ctx.translate(...f(e.p)); ctx.rotate(e.rot);
    ctx.font = `${e.bold || e.active ? 600 : 400} ${e.size * pxmm}px system-ui, Arial, sans-serif`;
    if (e.box) { const w = ctx.measureText(e.s).width; ctx.fillStyle = e.layer === 'DIAGONALE' ? C.BODEN : C[e.layer] || C.BUEHNE; ctx.fillRect(-w / 2 - pxmm * 0.6, -e.size * pxmm * 0.6, w + pxmm * 1.2, e.size * pxmm * 1.2); }
    ctx.fillStyle = e.active ? C.active : e.guess ? C.guess : C.ink; ctx.fillText(e.s, 0, 0); ctx.restore();
  }
}

// DXF R12, Meter, y nach oben
function dxf(area) {
  const P = plan(area, { mm: 0.05 }), o = [], w = (...a) => { for (let i = 0; i < a.length; i += 2) o.push(a[i], a[i + 1]); };
  const n = v => v.toFixed(4), esc = s => s.replace(/[\r\n]/g, ' ').replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
  const COL = { WAND: 7, SCHRAEGE: 5, GAUBE: 3, FENSTER: 4, OEFFNUNG: 4, BUEHNE: 30, PODEST: 32, TREPPE: 40, OBJEKT: 5, MASS: 8, DIAGONALE: 9, TEXT: 7, ECKE: 9 };
  w(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC', 0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, Object.keys(COL).length);
  for (const [k, c] of Object.entries(COL)) w(0, 'LAYER', 2, k, 70, 0, 62, c, 6, 'CONTINUOUS');
  w(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  for (const e of P) {
    if (e.layer === 'BODEN') continue;
    if (e.k === 'line') w(0, 'LINE', 8, e.layer, 10, n(e.a[0]), 20, n(-e.a[1]), 30, 0, 11, n(e.b[0]), 21, n(-e.b[1]), 31, 0);
    else if (e.k === 'poly') {
      w(0, 'POLYLINE', 8, e.layer, 66, 1, 10, 0, 20, 0, 30, 0, 70, e.open ? 0 : 1);
      for (const p of e.pts) w(0, 'VERTEX', 8, e.layer, 10, n(p[0]), 20, n(-p[1]), 30, 0);
      w(0, 'SEQEND', 8, e.layer);
    } else w(0, 'TEXT', 8, e.layer, 10, n(e.p[0]), 20, n(-e.p[1]), 30, 0, 40, n(e.size * 0.05 * 0.7), 1, esc(e.s), 50, n(-e.rot * 180 / Math.PI), 72, 1, 11, n(e.p[0]), 21, n(-e.p[1]), 31, 0, 73, 2);
  }
  w(0, 'ENDSEC', 0, 'EOF');
  return o.join('\r\n') + '\r\n';
}

// PDF als Vektorgrafik, A4, eine Seite je Bereich, im größten passenden Norm-Maßstab
let ruler; // Helvetica-Breite: im Browser gemessen, sonst geschätzt
const width = (s, size, bold) => {
  ruler ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!ruler) return s.length * size * 0.52;
  ruler.font = `${bold ? 'bold ' : ''}100px Helvetica, Arial, sans-serif`; return ruler.measureText(s).width * size / 100;
};
const SCALES = [20, 25, 50, 75, 100, 150, 200, 250, 500, 1000, 2000];
// images: { schlüssel: { data (JPEG-Data-URL), w, h } }, logo: ebenso ein Bild
function pdf(project, areas, { images = {}, logo = null } = {}) {
  const pt = 72 / 25.4, objs = [], pages = [], pics = [], N = v => (+v.toFixed(3)).toString();
  const rgb = h => [1, 3, 5].map(i => N(parseInt(h.slice(i, i + 2), 16) / 255)).join(' ');
  const WIN = { '–': 0x96, '—': 0x97, '€': 0x80, '„': 0x84, '“': 0x93, '”': 0x94, '’': 0x92, '…': 0x85 };
  const str = s => '(' + [...s].map(c => { const k = WIN[c] ?? c.codePointAt(0); return k > 255 || k < 32 ? '?' : k > 126 || '()\\'.includes(c) ? '\\' + k.toString(8).padStart(3, '0') : c; }).join('') + ')';
  const page = (pw, ph, area, sub) => { // Seite mit Kopf und Logo
    const c = [];
    const T = (x, y, size, t, o = {}) => { // x, y in Punkten
      const w = o.center ? width(t, size, o.bold) / 2 : 0, co = Math.cos(-(o.rot || 0)), si = Math.sin(-(o.rot || 0)), dy = o.center ? -size * 0.35 : 0;
      c.push(`BT /${o.bold ? 'B' : 'R'} ${N(size)} Tf ${rgb(o.col || LIGHT.ink)} rg ${N(co)} ${N(si)} ${N(-si)} ${N(co)} ${N(x - w * co - dy * si)} ${N(y - w * si + dy * co)} Tm ${str(t)} Tj ET`);
    };
    const I = (im, x, y, w, h) => { let k = pics.indexOf(im); if (k < 0) k = pics.push(im) - 1; c.push(`q ${N(w)} 0 0 ${N(h)} ${N(x)} ${N(y)} cm /I${k} Do Q`); };
    if (logo) { const k = Math.min(45 / logo.w, 15 / logo.h), w = logo.w * k, h = logo.h * k; I(logo, (pw - 12 - w) * pt, (ph - 8 - h) * pt, w * pt, h * pt); }
    let name = area.name; const max = (pw - 24 - (logo ? 50 : 0)) * pt; while (name.length > 4 && width(name, 16, true) > max) name = name.slice(0, -2) + '…';
    T(12 * pt, (ph - 16) * pt, 16, name, { bold: true });
    T(12 * pt, (ph - 22) * pt, 9, `${project.name.slice(0, 50)}  ·  ${new Date().toLocaleDateString('de-DE')}  ·  ${sub}`, { col: LIGHT.MASS });
    const p = { pw, ph, c, T, I }; pages.push(p); return p;
  };
  for (const area of areas) {
    if (area.room || area.stages.length || area.objects.length) planPage(area);
    extraPages(area);
  }
  function planPage(area) {
    let best;
    for (const [pw, ph] of [[297, 210], [210, 297]]) for (const s of SCALES) {
      const f = facts(area), foot = 14 + Math.ceil(f.length / 3) * 9, P = plan(area, { mm: s / 1000 }), b = bounds(P);
      const fit = (b.X - b.x) * 1000 / s <= pw - 24 && (b.Y - b.y) * 1000 / s <= ph - 40 - foot;
      if (fit || s === SCALES.at(-1)) { if (!best || s < best.s) best = { pw, ph, s, P, b, f, foot }; break; }
    }
    const { pw, ph, s, P, b, f, foot } = best, k = 1000 / s, { c, T } = page(pw, ph, area, `Maßstab 1:${s} (A4, Druck ohne Anpassung)`);
    const ox = (pw - (b.X - b.x) * k) / 2, oy = 28 + (ph - 40 - foot - (b.Y - b.y) * k) / 2;
    const F = p => [(ox + (p[0] - b.x) * k) * pt, (ph - oy - (p[1] - b.y) * k) * pt];
    for (const e of [...P.filter(e => e.k !== 'text'), ...P.filter(e => e.k === 'text')]) {
      if (e.k === 'text') {
        const [x, y] = F(e.p), z = e.size * pt;
        if (e.box) { const w = width(e.s, z, e.bold); c.push(`${rgb(e.layer === 'DIAGONALE' ? LIGHT.BODEN : LIGHT[e.layer] || LIGHT.BUEHNE)} rg ${N(x - w / 2 - 1.5)} ${N(y - z * 0.6)} ${N(w + 3)} ${N(z * 1.2)} re f`); }
        T(x, y, z, e.s, { center: true, rot: e.rot, bold: e.bold, col: e.guess ? LIGHT.guess : LIGHT.ink }); continue;
      }
      const pts = (e.k === 'line' ? [e.a, e.b] : e.pts).map(F), st = ['MASS', 'DIAGONALE', 'SCHRAEGE'].includes(e.layer) ? LIGHT.MASS : ['BUEHNE', 'PODEST', 'TREPPE'].includes(e.layer) ? LIGHT.BUEHNE_S : LIGHT.ink;
      c.push(`${rgb(st)} RG ${N((e.thin || e.layer === 'MASS' ? 0.15 : 0.3) * pt)} w [${e.dash || e.guess ? '4 3' : ''}] 0 d`);
      if (e.fill) c.push(`${rgb(LIGHT[e.layer] || LIGHT.bg)} rg`);
      c.push(pts.map((p, i) => `${N(p[0])} ${N(p[1])} ${i ? 'l' : 'm'}`).join(' ') + (e.k === 'line' || e.open ? ' S' : e.layer === 'BODEN' ? ' h f' : e.fill ? ' h B' : ' h S'));
    }
    f.forEach(([a, v], i) => { const x = (12 + (i % 3) * (pw - 24) / 3) * pt, y = (foot - 8 - Math.floor(i / 3) * 9) * pt; T(x, y + 10, 7.5, a, { col: LIGHT.MASS }); T(x, y, pw < 250 ? 8 : 9.5, v, { bold: true }); });
  }
  // Notiz, Aufmaßblatt und Fotos auf A4 hoch, laufend umbrochen
  function extraPages(area) {
    let p, y; const L = 12 * pt, R = 198 * pt, fresh = () => { p = page(210, 297, area, 'Aufmaß'); y = 262 * pt; };
    const need = h => { if (!p || y - h < 14 * pt) fresh(); };
    const head = (t, h = 0) => { need(26 + h); y -= 14; p.T(L, y, 12, t, { bold: true }); y -= 8; };
    if (area.note.trim()) {
      head('Notiz');
      for (const para of area.note.split('\n')) {
        let row = ''; const out = () => { need(14); y -= 13; if (row) p.T(L, y, 10, row); row = ''; };
        for (let w of para.split(/\s+/)) {
          while (width(w, 10) > R - L) { if (row) out(); let n = w.length; while (width(w.slice(0, n), 10) > R - L) n = Math.floor(n * 0.9); row = w.slice(0, n); w = w.slice(n); out(); }
          if (row && width(row + ' ' + w, 10) > R - L) out();
          row = row ? row + ' ' + w : w;
        }
        out();
      }
      y -= 10;
    }
    const m = RM.targets(area).map(t => [t.label, RM.get(area, t.path)]).filter(([, v]) => v != null);
    if (m.length) {
      head('Maße');
      for (const [a, v] of m) { need(15); y -= 14; p.T(L, y, 9.5, a); const s = fmt(v, 3) + ' m'; p.T(L + 380 - width(s, 9.5, true), y, 9.5, s, { bold: true }); p.c.push(`${rgb('#d5d8dc')} RG 0.4 w [] 0 d ${N(L)} ${N(y - 4)} m ${N(L + 380)} ${N(y - 4)} l S`); }
      y -= 14;
    }
    for (const f of area.photos) {
      const im = images[f.img]; if (!im) continue;
      const k = Math.min((R - L) / f.w, 118 * pt / f.h), w = f.w * k, h = f.h * k; head(f.name, h);
      y -= h; p.I(im, L, y, w, h);
      for (const q of f.marks) {
        const [a, b] = [q.a, q.b].map(z => [L + z[0] * w, y + h - z[1] * h]), t = q.len == null ? '?' : fmt(q.len) + ' m', tw = width(t, 10, true), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        for (const [col, lw] of [['#ffffff', 3.4], [LIGHT.active, 1.6]]) p.c.push(`${rgb(col)} RG ${lw} w [] 0 d ${N(a[0])} ${N(a[1])} m ${N(b[0])} ${N(b[1])} l S`);
        p.c.push(`1 1 1 rg ${N(c[0] - tw / 2 - 3)} ${N(c[1] - 7)} ${N(tw + 6)} 14 re f`); p.T(c[0], c[1], 10, t, { center: true, bold: true });
      }
      y -= 8;
    }
  }
  if (!pages.length) page(210, 297, areas[0] || { name: project.name }, 'Aufmaß');
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  const first = 5 + 2 * pages.length, xo = pics.map((_, i) => `/I${i} ${first + i} 0 R`).join(' ');
  const kids = pages.map((p, i) => {
    const a = 5 + 2 * i, body = p.c.join('\n');
    objs[a] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${N(p.pw * pt)} ${N(p.ph * pt)}] /Resources << /Font << /R 3 0 R /B 4 0 R >> /XObject << ${xo} >> >> /Contents ${a + 1} 0 R >>`;
    objs[a + 1] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`; return a + ' 0 R';
  });
  pics.forEach((im, i) => { const d = atob(im.data.split(',')[1]); objs[first + i] = `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${d.length} >>\nstream\n${d}\nendstream`; });
  objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n'; const off = [];
  for (let i = 1; i < objs.length; i++) { off[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const x = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return out;
}
Object.assign(RM, { plan, facts, bounds, drawCanvas, dxf, pdf, stageGeo, objGeo, stairGeo, openGeo, LIGHT });
})();
