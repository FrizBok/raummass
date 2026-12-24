/* Einfache 3D-Ansicht auf einer Canvas: Wände zur Kamera hin werden ausgeblendet. */
(() => {
const RM = globalThis.RM ??= {};
const { STD } = RM;
function faces(area) {
  const F = [], r = area.room, sol = r && RM.solve(r), H = r?.height ?? STD.height;
  const up = (p, z) => [p[0], p[1], z];
  if (r) {
    const cells = RM.ceiling(r, sol);
    F.push({ v: sol.pts.map(p => up(p, 0)), c: 'floor', o: 0 });
    sol.pts.forEach((a, i) => { const b = sol.pts[(i + 1) % sol.pts.length]; const L = RM.dist(a, b) || 1, top = RM.wallTop(cells, a, b).reverse().map(([t, z]) => up([a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L], z)); F.push({ v: [up(a, 0), up(b, 0), ...(top.length ? top : [up(b, H), up(a, H)])], c: 'wall', o: 1, cull: true }); });
    for (const c of cells) if (c.wall != null) F.push({ v: c.poly.map(p => up(p, c.z[0] * p[0] + c.z[1] * p[1] + c.z[2])), c: 'roof', o: 5, alpha: 0.35 });
    const Z = (f, p) => f[0] * p[0] + f[1] * p[1] + f[2];
    for (const c of cells) if (c.dormer != null) { // Wangen und Front der Gaube
      const g = RM.roofGeo(r, sol, r.roofs[c.dormer]);
      c.poly.forEach((a, i) => {
        const b = c.poly[(i + 1) % c.poly.length], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], t = Z(g.s.along, m) - g.off, u = Z(g.s.dist, m);
        const side = Math.abs(t) < 1e-6 || Math.abs(t - g.w) < 1e-6, front = g.front > 1e-6 && Math.abs(u - g.front) < 1e-6;
        if ((side || front) && RM.dist(a, b) > 1e-6) F.push({ v: [up(a, Z(c.base, a)), up(b, Z(c.base, b)), up(b, Z(c.z, b)), up(a, Z(c.z, a))], c: 'wall', o: 5, alpha: 0.7 });
      });
    }
    for (const o of r.roofs) {
      const g = RM.roofGeo(r, sol, o); if (!g?.ok) continue;
      if (o.kind !== 'dormer') { F.push({ v: g.v, c: 'window', o: 6 }); continue; }
      if (o.winW == null || o.winH == null) continue;
      const w = Math.min(o.winW, g.w), t = g.off + (g.w - w) / 2, z = Math.max(o.winSill ?? 0.9, g.front > 1e-6 ? g.rise(g.front) : 0), y = Math.min(z + o.winH, g.h); if (y - z < 0.01) continue;
      const p = g.s.P(t, g.front), q = g.s.P(t + w, g.front); F.push({ v: [up(p, z), up(q, z), up(q, y), up(p, y)], c: 'window', o: 6, cull: true });
    }
    for (const o of r.openings) {
      const g = RM.openGeo(r, sol, o), top = RM.wallTop(cells, sol.pts[o.wall], sol.pts[(o.wall + 1) % sol.pts.length]), M = Math.min(H, RM.topAt(top, g.off), RM.topAt(top, g.off + g.w)), z = g.sill, Z = Math.min(z + g.h, M);
      if (Z - z < 0.01) continue;
      F.push({ v: [up(g.p, z), up(g.q, z), up(g.q, Z), up(g.p, Z)], c: o.kind, o: 2, cull: true });
    }
  }
  const box = (p, h, c, o, lines, z = 0) => {
    p.forEach((a, i) => { const b = p[(i + 1) % p.length]; F.push({ v: [up(b, z), up(a, z), up(a, z + h), up(b, z + h)], c: c + 'side', o, cull: true }); });
    F.push({ v: p.map(q => up(q, z + h)), c, o, lines });
  };
  for (const s of area.stages) {
    const g = RM.stageGeo(area, s, sol?.pts), lines = [];
    if (s.podeste) {
      const q = RM.podeste(g.w, g.d);
      for (let k = 1; k <= q.nx; k++) if (k * q.pw < g.w - 0.005) lines.push([up(g.at(k * q.pw, 0), g.h), up(g.at(k * q.pw, g.d), g.h)]);
      for (let k = 1; k <= q.ny; k++) if (k * q.pd < g.d - 0.005) lines.push([up(g.at(0, k * q.pd), g.h), up(g.at(g.w, k * q.pd), g.h)]);
    }
    for (const t of s.stairs) {
      const z = RM.stairGeo(s, g, t);
      for (let k = 0; k < z.n; k++) {
        let p = [z.q(z.off, k * z.run), z.q(z.off + z.w, k * z.run), z.q(z.off + z.w, (k + 1) * z.run), z.q(z.off, (k + 1) * z.run)];
        if ((p[1][0] - p[0][0]) * (p[2][1] - p[1][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[1][0]) < 0) p = p.reverse();
        box(p, g.h * (z.n - k) / (z.n + 1), 'stair', 3);
      }
    }
    box(g.pts, g.h, 'stage', 3, lines);
  }
  for (const o of area.objects) { // Objekte auf einer Bühne stehen auf deren Höhe
    const g = RM.objGeo(area, o, sol?.pts), on = area.stages.map(s => RM.stageGeo(area, s, sol?.pts)).find(q => RM.inside(g.c, q.pts));
    box(g.pts, g.h, 'object', on ? 4 : 3, null, on ? on.h : 0);
  }
  return F;
}
function draw3d(ctx, W, H, area, cam, C) {
  const F = faces(area); if (!F.length) return;
  const all = F.flatMap(f => f.v), b = RM.bbox(all), hz = Math.max(...all.map(p => p[2]));
  const c = [(b.x + b.X) / 2, (b.y + b.Y) / 2, hz / 2], R = Math.hypot(b.X - b.x, b.Y - b.y, hz) / 2 || 1;
  const ca = Math.cos(cam.yaw), sa = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), D = R * 4, k = Math.min(W, H) / 2 / R * 3.6 * cam.zoom;
  const T = p => { // -> [rechts, unten, Tiefe]
    const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2], u = x * ca + y * sa, v = -x * sa + y * ca;
    return [u, v * sp - z * cp, D - (v * cp + z * sp)];
  };
  const S = q => [W / 2 + q[0] * k / q[2] * R, H / 2 + q[1] * k / q[2] * R];
  const list = F.map(f => {
    const t = f.v.map(T), s = t.map(S); let a = 0; s.forEach((p, i) => { const q = s[(i + 1) % s.length]; a += p[0] * q[1] - q[0] * p[1]; });
    return { ...f, s, a, z: t.reduce((m, q) => m + q[2], 0) / t.length };
  }).filter(f => !f.cull || f.a < 0).sort((p, q) => p.o - q.o || q.z - p.z);
  ctx.lineJoin = 'round';
  const path = p => { ctx.beginPath(); p.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](...q)); };
  for (const f of list) {
    path(f.s); ctx.closePath(); ctx.fillStyle = C[f.c]; ctx.globalAlpha = f.alpha ?? 1; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.stroke();
    for (const l of f.lines || []) { path(l.map(p => S(T(p)))); ctx.globalAlpha = 0.5; ctx.stroke(); ctx.globalAlpha = 1; }
  }
}
Object.assign(RM, { draw3d, faces });
})();
