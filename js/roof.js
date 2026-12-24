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
// Zerlegt den Grundriss in Deckenflächen: { poly, z: [a, b, c] mit Höhe = a*x + b*y + c, wall (oder null = gerade Decke) }
function ceiling(room, sol) {
  const H = room.height ?? RM.STD.height, n = sol.pts.length;
  let cells = [{ poly: sol.pts, z: [0, 0, H], wall: null }];
  room.walls.forEach((w, i) => {
    if (!w.slope) return;
    const knee = w.slope.knee ?? Math.min(RM.STD.knee, H * 0.4), run = w.slope.run ?? RM.STD.run; if (knee >= H) return;
    const a = sol.pts[i], b = sol.pts[(i + 1) % n], L = RM.dist(a, b) || 1, d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const dist = [-d[1], d[0], d[1] * a[0] - d[0] * a[1]], k = (H - knee) / run, z = [dist[0] * k, dist[1] * k, dist[2] * k + knee];
    // An einspringenden Ecken endet die Schräge, sonst liefe sie in den anderen Raumteil
    const dom = [dist];
    if (room.corners[i].turn < 0) dom.push([d[0], d[1], -d[0] * a[0] - d[1] * a[1]]);
    if (room.corners[(i + 1) % n].turn < 0) dom.push([-d[0], -d[1], d[0] * b[0] + d[1] * b[1]]);
    const next = [];
    for (const c of cells) {
      let rest = c.poly;
      for (const f of [...dom, minus(c.z, z)]) { const o = clip(rest, neg(f)); if (real(o)) next.push({ ...c, poly: o }); rest = clip(rest, f); if (!real(rest)) break; }
      if (real(rest)) next.push({ poly: rest, z, wall: i, angle: Math.atan(k) * 180 / Math.PI });
    }
    cells = next;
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
const heightAt = (cells, p) => { const c = cells.find(q => RM.inside(p, q.poly)); return c ? at(c.z, p) : null; };
Object.assign(RM, { ceiling, volume, living, contour, wallTop, topAt, heightAt });
})();
