/* Raumform aus Maßen. Punkte im Uhrzeigersinn, y zeigt nach unten, Wand i läuft von Ecke i zu Ecke i+1. */
(() => {
const RM = globalThis.RM ??= {};
const rad = d => d * Math.PI / 180, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const W = { len: 1, angle: 5, weak: 0.0002 };

// Startform: Wände mit den Soll-Winkeln aneinanderhängen. turn = Drehung an Ecke i (90 = normale Raumecke).
function chain(room) {
  const pts = []; let x = 0, y = 0, a = 0;
  room.walls.forEach((w, i) => {
    if (i) a += rad(room.corners[i].turn);
    pts.push([x, y]);
    const l = w.len ?? w.def; x += l * Math.cos(a); y += l * Math.sin(a);
  });
  return pts;
}
function rows(room, p) { // [Residuum, Gewicht, fest?]
  const n = p.length, r = [];
  room.walls.forEach((w, i) => {
    const l = dist(p[i], p[(i + 1) % n]);
    r.push(w.len != null ? [l - w.len, W.len, true] : [l - w.def, W.weak, false]);
  });
  for (const d of room.diags) if (d.len != null) r.push([dist(p[d.a], p[d.b]) - d.len, W.len, true]);
  room.corners.forEach((c, i) => {
    const a = p[(i + n - 1) % n], b = p[i], d = p[(i + 1) % n];
    const t = Math.atan2(d[1] - b[1], d[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    r.push([wrap(t - rad(c.turn)), c.free ? W.weak : W.angle, !c.free]);
  });
  return r;
}
function linsolve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let m = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k;
    [A[i], A[m]] = [A[m], A[i]]; [b[i], b[m]] = [b[m], b[i]];
    if (Math.abs(A[i][i]) < 1e-18) return null;
    for (let k = i + 1; k < n; k++) {
      const f = A[k][i] / A[i][i]; if (!f) continue;
      for (let j = i; j < n; j++) A[k][j] -= f * A[i][j];
      b[k] -= f * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) { for (let j = i + 1; j < n; j++) b[i] -= A[i][j] * b[j]; b[i] /= A[i][i]; }
  return b;
}
function rank(M) {
  M = M.map(r => [...r]); let r = 0; const cols = M[0]?.length || 0;
  for (let c = 0; c < cols && r < M.length; c++) {
    let m = r; for (let k = r + 1; k < M.length; k++) if (Math.abs(M[k][c]) > Math.abs(M[m][c])) m = k;
    if (Math.abs(M[m][c]) < 1e-4) continue;
    [M[r], M[m]] = [M[m], M[r]];
    for (let k = r + 1; k < M.length; k++) { const f = M[k][c] / M[r][c]; for (let j = c; j < cols; j++) M[k][j] -= f * M[r][j]; }
    r++;
  }
  return r;
}
function jac(room, vars, toPts) {
  const h = 1e-6, base = rows(room, toPts(vars)), J = base.map(() => []);
  vars.forEach((v, j) => {
    const a = [...vars], b = [...vars]; a[j] += h; b[j] -= h;
    const ra = rows(room, toPts(a)), rb = rows(room, toPts(b));
    ra.forEach((x, i) => J[i][j] = (x[0] - rb[i][0]) / (2 * h));
  });
  return [base, J];
}
const toPts = v => { const p = [[0, 0], [v[0], 0]]; for (let i = 1; i < v.length; i += 2) p.push([v[i], v[i + 1]]); return p; };
const fromPts = p => [p[1][0], ...p.slice(2).flat()];
const cost = r => r.reduce((s, [x, w]) => s + (x * w) ** 2, 0);

function solve(room) {
  const n = room.walls.length;
  let v = fromPts(chain(room)), mu = 1e-6, c = cost(rows(room, toPts(v)));
  for (let it = 0; it < 80; it++) {
    const [r, J] = jac(room, v, toPts), m = v.length;
    const A = Array.from({ length: m }, () => Array(m).fill(0)), g = Array(m).fill(0);
    r.forEach(([x, w], i) => {
      for (let a = 0; a < m; a++) {
        g[a] -= w * w * J[i][a] * x;
        for (let b = 0; b < m; b++) A[a][b] += w * w * J[i][a] * J[i][b];
      }
    });
    let done = true;
    for (let t = 0; t < 14; t++) {
      const s = linsolve(A.map((row, i) => row.map((x, j) => i === j ? x + mu * (1 + x) : x)), [...g]);
      if (s) {
        const nv = v.map((x, i) => x + s[i]), nc = cost(rows(room, toPts(nv)));
        if (nc < c) { done = Math.max(...s.map(Math.abs)) < 1e-9; v = nv; c = nc; mu = Math.max(mu / 10, 1e-12); break; }
      }
      mu *= 10;
    }
    if (done) break;
  }
  const pts = toPts(v), [r, J] = jac(room, v, toPts);
  const missing = Math.max(0, 2 * n - 3 - rank(J.filter((_, i) => r[i][2])));
  const lens = pts.map((p, i) => dist(p, pts[(i + 1) % n]));
  let dev = 0;
  room.walls.forEach((w, i) => { if (w.len != null) dev = Math.max(dev, Math.abs(lens[i] - w.len)); });
  for (const d of room.diags) if (d.len != null) dev = Math.max(dev, Math.abs(dist(pts[d.a], pts[d.b]) - d.len));
  return { pts, lens, missing, dev };
}
// Startwerte auf die aktuelle Form setzen, damit ein Umbau nichts verschiebt
function settle(room) { const l = solve(room).lens; room.walls.forEach((w, i) => w.def = l[i]); }
function area(p) {
  let s = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; });
  return Math.abs(s) / 2;
}
const perimeter = p => p.reduce((s, a, i) => s + dist(a, p[(i + 1) % p.length]), 0);
function bbox(p) {
  const x = p.map(q => q[0]), y = p.map(q => q[1]);
  return { x: Math.min(...x), y: Math.min(...y), X: Math.max(...x), Y: Math.max(...y) };
}
// Diagonale vorschlagen, die eine noch offene Form wirklich festlegt
function suggestDiag(room) {
  const n = room.walls.length, sol = solve(room), p = sol.pts;
  if (!sol.missing) return null;
  const full = { ...room, walls: room.walls.map((w, i) => ({ ...w, len: sol.lens[i] })), diags: room.diags.map(d => ({ ...d, len: dist(p[d.a], p[d.b]) })) };
  const before = solve(full).missing;
  if (!before) return null;
  for (let k = 2; k <= n / 2; k++) for (let a = 0; a < n; a++) {
    const b = (a + k) % n;
    if (room.diags.some(d => (d.a === a && d.b === b) || (d.a === b && d.b === a))) continue;
    if (solve({ ...full, diags: [...full.diags, { a, b, len: dist(p[a], p[b]) }] }).missing < before) return { a, b, len: null };
  }
  return null;
}
// Aufteilung in Podeste 2 x 1 m, in der Richtung mit weniger Rest
function podeste(w, d) {
  const fl = x => Math.floor(x + 0.005);
  const mk = (pw, pd) => { const nx = fl(w / pw), ny = fl(d / pd); return { pw, pd, nx, ny, count: nx * ny, restW: Math.max(0, w - nx * pw), restD: Math.max(0, d - ny * pd) }; };
  const a = mk(2, 1), b = mk(1, 2);
  return b.count > a.count ? b : a;
}
const inside = (p, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > p[1]) !== (q[j][1] > p[1]) && p[0] < (q[j][0] - q[i][0]) * (p[1] - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; };
Object.assign(RM, { inside, solve, settle, area, perimeter, bbox, suggestDiag, podeste, dist });
})();
