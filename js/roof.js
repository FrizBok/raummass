/* Dachschrägen: Die Decke steigt an einer Wand vom Kniestock (knee) über die waagerechte Tiefe (run) bis zur Raumhöhe. */
(() => {
const RM = globalThis.RM ??= {};
RM.STD.knee = 1; RM.STD.run = 1.5;
const at = (f, p) => f[0] * p[0] + f[1] * p[1] + f[2];
// Polygon an der Geraden f = 0 teilen, behält f >= 0
function clip(poly, f) {
  const out = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], u = at(f, a), v = at(f, b);
    if (u >= -1e-9) out.push(a);
    if ((u > 1e-9 && v < -1e-9) || (u < -1e-9 && v > 1e-9)) { const t = u / (u - v); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
  });
  return out;
}
const neg = f => f.map(x => -x), minus = (f, g) => f.map((x, i) => x - g[i]);
const signed = p => { let s = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }); return s / 2; };
const real = p => p.length > 2 && Math.abs(signed(p)) > 1e-7;
function integral(p, f) { // Volumen unter der Ebene f über dem Polygon p
  let s = 0; for (let i = 1; i < p.length - 1; i++) { const t = [p[0], p[i], p[i + 1]]; s += signed(t) * (at(f, t[0]) + at(f, t[1]) + at(f, t[2])) / 3; }
  return Math.abs(s);
}
// Maße einer Schräge an Wand i. f-Werte sind Geraden [a, b, c] mit a*x + b*y + c.
function slope(room, sol, i) {
  const w = room.walls[i]; if (!w?.slope) return null;
  const H = room.height ?? RM.STD.height, knee = w.slope.knee ?? Math.min(RM.STD.knee, H * 0.4), run = w.slope.run ?? RM.STD.run; if (knee >= H) return null;
  const a = sol.pts[i], b = sol.pts[(i + 1) % sol.pts.length], L = RM.dist(a, b) || 1, d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], k = (H - knee) / run;
  const along = [d[0], d[1], -d[0] * a[0] - d[1] * a[1]], dist = [-d[1], d[0], d[1] * a[0] - d[0] * a[1]];
  // P(t, u): t entlang der Wand von links, u waagerecht in den Raum hinein
  return { H, knee, run, k, L, a, b, along, dist, z: [dist[0] * k, dist[1] * k, dist[2] * k + knee], P: (t, u) => [a[0] + d[0] * t - d[1] * u, a[1] + d[1] * t + d[0] * u] };
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Dachfenster (liegt in der Schräge) oder Gaube (senkrechte Front, flaches Dach oder Giebel)
function roofGeo(room, sol, o) {
  const s = slope(room, sol, o.wall); if (!s) return null;
  const w = Math.min(o.w ?? (o.kind === 'dormer' ? 1.8 : 0.78), s.L), off = clamp(o.off ?? (s.L - w) / 2, 0, s.L - w), rise = u => s.knee + u * s.k;
  if (o.kind !== 'dormer') {
    const h = o.h ?? 1.18, sill = o.sill ?? Math.min(Math.max(s.knee + 0.2, 0.9), s.H), u0 = clamp((sill - s.knee) / s.k, 0, s.run), u1 = Math.min(u0 + h / Math.hypot(1, s.k), s.run);
    const uv = [[off, u0], [off + w, u0], [off + w, u1], [off, u1]];
    return { s, w, off, h, sill, ok: sill >= s.knee - 0.001 && u1 - u0 > 0.01, pts: uv.map(q => s.P(...q)), v: uv.map(([t, u]) => [...s.P(t, u), rise(u)]) };
  }
  const front = clamp(o.front ?? 0, 0, s.run), h = Math.min(o.h ?? Math.max(2.1, s.knee + 0.5), s.H), gable = o.roof === 'gable', ridge = gable ? clamp(o.ridge ?? h + 0.4, h, s.H) : h;
  const end = z => Math.min((z - s.knee) / s.k, s.run), ue = end(h), ur = end(ridge), ok = ue > front + 0.01;
  const uv = [[off, front], [off + w, front], [off + w, ue], ...(gable ? [[off + w / 2, ur]] : []), [off, ue]];
  return { s, w, off, h, ridge, front, gable, ok, rise, pts: uv.map(q => s.P(...q)) };
}
// Zerlegt den Grundriss in Deckenflächen: { poly, z, wall (null = gerade Decke), dormer (Nummer der Gaube) }
function ceiling(room, sol, bare = false) {
  const H = room.height ?? RM.STD.height, n = sol.pts.length;
  let cells = [{ poly: sol.pts, z: [0, 0, H], wall: null }];
  // Teilt alle passenden Flächen: innerhalb aller Grenzen gilt make(c), der Rest bleibt
  const carve = (fits, bounds, make) => {
    const next = [];
    for (const c of cells) {
      if (!fits(c)) { next.push(c); continue; }
      let rest = c.poly;
      for (const f of bounds(c)) { const o = clip(rest, neg(f)); if (real(o)) next.push({ ...c, poly: o }); rest = clip(rest, f); if (!real(rest)) break; }
      if (real(rest)) next.push({ ...make(c), poly: rest });
    }
    cells = next;
  };
  room.walls.forEach((_, i) => {
    const s = slope(room, sol, i); if (!s) return;
    // An einspringenden Ecken endet die Schräge, sonst liefe sie in den anderen Raumteil
    const dom = [s.dist]; if (room.corners[i].turn < 0) dom.push(s.along);
    if (room.corners[(i + 1) % n].turn < 0) dom.push([-s.along[0], -s.along[1], s.L - s.along[2]]);
    carve(() => true, c => [...dom, minus(c.z, s.z)], () => ({ z: s.z, wall: i, angle: Math.atan(s.k) * 180 / Math.PI }));
  });
  if (!bare) room.roofs.forEach((o, j) => {
    const g = o.kind === 'dormer' && roofGeo(room, sol, o); if (!g || !g.ok) return;
    const { s, w, off } = g, A = s.along, ge = (m, c) => [A[0] * m, A[1] * m, A[2] * m + c], fr = [s.dist[0], s.dist[1], s.dist[2] - g.front], q = (g.ridge - g.h) / (w / 2);
    const parts = g.gable ? [[ge(1, -off), ge(-1, off + w / 2), ge(q, g.h - off * q)], [ge(1, -off - w / 2), ge(-1, off + w), ge(-q, g.h + (off + w) * q)]] : [[ge(1, -off), ge(-1, off + w), [0, 0, g.h]]];
    for (const [l, r, z] of parts) carve(c => c.wall === o.wall && c.dormer == null, c => [l, r, fr, minus(z, c.z)], c => ({ ...c, z, base: c.z, dormer: j }));
  });
  return cells;
}
const volume = cells => cells.reduce((s, c) => s + integral(c.poly, c.z), 0);
const above = (cells, h) => cells.reduce((s, c) => s + Math.abs(signed(clip(c.poly, [c.z[0], c.z[1], c.z[2] - h]))), 0);
const living = cells => (above(cells, 2) + above(cells, 1)) / 2; // ab 2 m voll, 1 bis 2 m halb
function contour(c, h) { // Linie gleicher Höhe innerhalb einer schrägen Fläche
  const f = [c.z[0], c.z[1], c.z[2] - h], x = [];
  c.poly.forEach((a, i) => { const b = c.poly[(i + 1) % c.poly.length], u = at(f, a), v = at(f, b); if ((u < 0) !== (v < 0)) { const t = u / (u - v); x.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); } });
  const g = [-f[1], f[0]]; x.sort((p, q) => (p[0] - q[0]) * g[0] + (p[1] - q[1]) * g[1]);
  const s = []; for (let i = 0; i + 1 < x.length; i += 2) if (RM.dist(x[i], x[i + 1]) > 0.01) s.push([x[i], x[i + 1]]);
  return s;
}
// Oberkante einer Wand als Punkte [t in Metern, Höhe]
function wallTop(cells, a, b) {
  const L = RM.dist(a, b) || 1, d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], out = [];
  for (const c of cells) {
    const t = c.poly.filter(p => Math.abs((p[0] - a[0]) * d[1] - (p[1] - a[1]) * d[0]) < 1e-6).map(p => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]).filter(x => x > -1e-6 && x < L + 1e-6);
    if (t.length < 2) continue; const lo = Math.min(...t), hi = Math.max(...t); if (hi - lo < 1e-6) continue;
    out.push([lo, hi].map(x => [x, at(c.z, [a[0] + d[0] * x, a[1] + d[1] * x])]));
  }
  return out.sort((p, q) => p[0][0] - q[0][0]).flat();
}
const topAt = (top, t) => { for (let i = 0; i + 1 < top.length; i++) { const [a, b] = [top[i], top[i + 1]]; if (t >= a[0] - 1e-6 && t <= b[0] + 1e-6 && b[0] - a[0] > 1e-9) return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); } return Infinity; };
Object.assign(RM, { slope, roofGeo, ceiling, volume, living, contour, wallTop, topAt });
})();
