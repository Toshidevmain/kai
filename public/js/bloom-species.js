// KAIII bloom — extra species (Lily, Rose, Spider Lily, Sunflower, Lavender, Hydrangea, Mixed Bouquet).
// Loaded only on /bloom.html. The engine in bloom-bg.js passes its helpers and shared buffers in, and each
// scene is built on demand when the visitor picks it from the flower selector.
window.BloomSpecies = function (c) {
const { TAU, frame, rand, rnd, clamp, smooth, mix3, norm, cross, LIGHT, PTS, HAIR, FIL, CONN, surfSamples } = c;
const thin = c.thin || 1;
// optional point thinning for low-power devices (hair/filament pairs are never thinned)
const put = (arr, p, col, v, seed, flag) => {
  if (thin < 1 && arr === PTS && rand() > thin) return;
  arr.push(p[0], p[1], p[2], col[0], col[1], col[2], v[0], v[1], v[2], seed, flag);
};

// ---------- shared stem / foliage / gossamer helpers ----------
function addStem(a, ctrl, b, rad, nPts = 3600, darkCol = [0.14, 0.30, 0.11], liteCol = [0.28, 0.50, 0.18]) {
  for (let i = 0; i < nPts; i++) {
    const t = rand(), m = 1 - t, th = rnd(0, TAU);
    const cc = [0, 1, 2].map(q => m * m * a[q] + 2 * m * t * ctrl[q] + t * t * b[q]);
    const n = [Math.cos(th), 0, Math.sin(th)];
    const p = [cc[0] + n[0] * rad, cc[1], cc[2] + n[2] * rad];
    const diff = Math.max(0, n[0] * LIGHT[0] + Math.abs(n[2]) * LIGHT[2]);
    const col = mix3(darkCol, liteCol, 0.25 + 0.75 * diff);
    const sh = rnd(0.82, 1.15);
    put(PTS, p, col.map(x => Math.min(1, x * sh)), [0, 0, 0], rand(), 0);
    if (i % 45 === 0) surfSamples.push(p);
  }
}

function addConnections(count = 5600, tint = [1.0, 0.94, 0.92]) {
  const bins = new Map(), bh = 0.022;
  surfSamples.forEach((p, i) => { const k = Math.floor(p[1] / bh); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(i); });
  let made = 0, guard = 0;
  while (made < count && guard++ < 220000) {
    const a = surfSamples[(rand() * surfSamples.length) | 0];
    if (!a) break;
    const row = bins.get(Math.floor(a[1] / bh) + ((rand() * 3) | 0) - 1);
    if (!row) continue;
    const b = surfSamples[row[(rand() * row.length) | 0]];
    const dx = Math.abs(a[0] - b[0]);
    if (dx < 0.24 || dx > 1.48) continue;
    const z = Math.min(a[2], b[2]) - rnd(0.22, 0.54);
    const g = rnd(0.30, 0.88), col = [g * tint[0], g * tint[1], g * tint[2]];
    put(CONN, [a[0], a[1], z], col, [0, 0, 0], rand(), 0);
    put(CONN, [b[0], b[1], z], col, [0, 0, 0], rand(), 0);
    made++;
  }
}

function petalSurface(o) {
  const N = 130, R = new Float32Array(N + 1), Zt = new Float32Array(N + 1), PH = new Float32Array(N + 1);
  let r = (o.r0 ?? 0.03) * o.L, z = 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N, ph = o.phi0 + o.a1 * u + o.a2 * u * u * u;
    R[i] = r; Zt[i] = z; PH[i] = ph;
    r += Math.sin(ph) * o.L / N; z += Math.cos(ph) * o.L / N;
  }
  const ca = Math.cos(o.az), sa = Math.sin(o.az), p1 = o.wp1 ?? 0.78, p2 = o.wp2 ?? 0.72;
  const width = u => o.W * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), p1)), p2);
  function pos(u, v) {
    const uc = clamp(u, 0, 1), f = uc * N, i = Math.min(N - 1, f | 0), t = f - i;
    const rr = R[i] + (R[i + 1] - R[i]) * t, zz = Zt[i] + (Zt[i + 1] - Zt[i]) * t, ph = PH[i] + (PH[i + 1] - PH[i]) * t;
    const w = width(uc), nr = -Math.cos(ph), nz = Math.sin(ph);
    const tw = o.tw * uc, ct = Math.cos(tw), st = Math.sin(tw);
    const off = w * (-o.k * v * v
      + o.ruf * Math.sin(uc * o.fr + o.ph + v * 1.3) * v * v * smooth(0.15, 0.6, uc)
      + o.ruf * 0.45 * Math.sin(uc * o.fr * 2.2 + o.ph * 2 - v * 2.0) * Math.abs(v) * v * v * uc
      - (o.keel ?? 0.10) * Math.exp(-(v * v) / 0.02));
    const sv = v * w, sideAmt = sv * ct - off * st, nAmt = sv * st + off * ct;
    const rad = rr + nr * nAmt, zloc = zz + nz * nAmt, tang = sideAmt + o.bend * uc * uc * o.L;
    return [ca * rad - sa * tang, sa * rad + ca * tang, zloc];
  }
  function inner(u) { const i = Math.round(clamp(u, 0, 1) * N), ph = PH[i]; return [-Math.cos(ph) * ca, -Math.cos(ph) * sa, Math.sin(ph)]; }
  return { pos, width, inner };
}

// samples one petal/leaf surface point with a lit normal that always faces the viewer side
function surfPoint(S, fr, u, v, e) {
  const P = S.pos(u, v), Pu = S.pos(u + e, v), Pv = S.pos(u, v + e);
  let nl = norm(cross([Pu[0] - P[0], Pu[1] - P[1], Pu[2] - P[2]], [Pv[0] - P[0], Pv[1] - P[1], Pv[2] - P[2]]));
  const ni = S.inner(u);
  if (nl[0] * ni[0] + nl[1] * ni[1] + nl[2] * ni[2] < 0) nl = [-nl[0], -nl[1], -nl[2]];
  return { W: fr.pt(P), n: fr.dir(nl) };
}
const diffuse = n => Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
const clamp1 = (col, sh) => [Math.min(1, col[0] * sh), Math.min(1, col[1] * sh), Math.min(1, col[2] * sh)];
function addCilia(S, fr, L, count, u0, vFlip, rimCol, tipCol, lenA, lenB, spread, vExp = 1.3) {
  for (let i = 0; i < count; i++) {
    const u = u0 + (1 - u0) * Math.pow(rand(), 0.8), v = rand() < 0.5 ? -1 : 1;
    const P = S.pos(u, v), Q = S.pos(Math.min(1.02, u + 0.03 * rnd(-1, 2)), v * vExp);
    let d = norm([Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]]);
    d = norm([d[0] + rnd(-spread, spread), d[1] + rnd(-spread, spread), d[2] + rnd(-spread, spread)]);
    const W = fr.pt(P), V = fr.dir(d).map(x => x * L * rnd(lenA, lenB)), seed = rand();
    put(HAIR, W, rimCol, V, seed, 0);
    put(HAIR, W, tipCol, V, seed, 1);
  }
}

function addLeaf(origin, axis, az, L, wRatio = 0.14, dCol = [0.10, 0.26, 0.08], lCol = [0.32, 0.52, 0.18], nPts = 5200) {
  const fr = frame(origin, axis);
  const o = { L, W: L * wRatio, az, phi0: rnd(0.85, 1.25), a1: rnd(0.25, 0.65), a2: rnd(0, 0.45), tw: rnd(-0.5, 0.5), bend: rnd(-0.12, 0.12), k: 0.45, ruf: 0.06, fr: 9, ph: rnd(0, TAU) };
  const S = petalSurface(o);
  for (let i = 0; i < nPts; i++) {
    const u = Math.pow(rand(), 0.85), v = rnd(-1, 1), av = Math.abs(v);
    const sp = surfPoint(S, fr, u, v, 0.004); let n = sp.n;
    if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
    let col = mix3(dCol, lCol, 0.25 + 0.55 * rand() * u);
    if (av < 0.07) col = mix3(col, lCol, 0.6);
    const sh = (0.36 + 0.78 * diffuse(n)) * (0.55 + 0.45 * smooth(0, 0.3, u)) * (0.85 + 0.30 * rand());
    put(PTS, sp.W, clamp1(col, sh), [0, 0, 0], rand(), 0);
    if (i % 18 === 0) surfSamples.push(sp.W);
  }
  addCilia(S, fr, o.L, 140, 0.08, 1, [0.45, 0.62, 0.32], [0.72, 0.84, 0.56], 0.02, 0.048, 0.4);
}

// ---------- 1. LILY ----------
function addLilyPetal(fr, o, mode, nPts, nHair) {
  const C = { crimson: [0.82, 0.07, 0.27], pink: [0.95, 0.33, 0.52], pale: [1.0, 0.86, 0.91], deep: [0.46, 0.01, 0.14], nectar: [0.90, 0.82, 0.22], backPink: [0.80, 0.42, 0.55], backGreen: [0.66, 0.70, 0.34], wiltY: [0.88, 0.76, 0.26], wiltP: [0.74, 0.40, 0.50] };
  const S = petalSurface(o), spots = [];
  for (let i = 0; i < (mode === 'lily' ? 105 : 40); i++) spots.push([0.07 + 0.62 * Math.pow(rand(), 1.25), rnd(-0.8, 0.8), rnd(0.004, 0.011) * o.L]);
  for (let i = 0; i < nPts; i++) {
    const u = Math.pow(rand(), 0.85), v = rnd(-1, 1), av = Math.abs(v);
    const sp = surfPoint(S, fr, u, v, 0.004), W = sp.W; let n = sp.n;
    const front = n[2] > 0; if (!front) n = [-n[0], -n[1], -n[2]];
    let col;
    if (mode === 'wilt') {
      col = mix3(C.wiltY, C.wiltP, smooth(0.25, 0.9, av) * 0.8 + 0.15 * Math.sin(u * 9 + v * 3));
      col = mix3(col, C.pale, smooth(0.86, 1, av) * 0.8);
    } else if (front) {
      col = mix3(C.crimson, C.pink, smooth(0.3, 0.85, av));
      if (av < 0.12 && u > 0.25) col = mix3(col, C.deep, 0.35 * (1 - av / 0.12));
      col = mix3(col, C.pale, Math.max(smooth(0.8, 1.0, av), smooth(0.86, 1, u) * 0.6));
      col = mix3(col, C.nectar, (1 - smooth(0.12, 0.5, u)) * (1 - smooth(0.08, 0.3 + 0.2 * (1 - u), av)));
    } else {
      col = mix3(C.backPink, C.backGreen, (1 - smooth(0.0, 0.35, av)) * 0.75);
      col = mix3(col, C.pale, smooth(0.8, 1, av) * 0.7);
    }
    if (front || mode === 'wilt') {
      const w = S.width(u);
      for (let s = 0; s < spots.length; s++) {
        const q = spots[s], du = (u - q[0]) * o.L, dv = (v - q[1]) * w;
        if (du * du * 0.5 + dv * dv < q[2] * q[2]) { col = mix3(col, C.deep, mode === 'lily' ? 0.9 : 0.5); break; }
      }
    }
    let sh = (0.36 + 0.8 * diffuse(n)) * (0.55 + 0.45 * smooth(0, 0.3, u)) * (0.84 + 0.3 * rand());
    if (rand() < 0.04) sh *= 1.5;
    put(PTS, W, clamp1(col, sh), [0, 0, 0], rand(), 0);
    if (i % 15 === 0) surfSamples.push(W);
  }
  const base = mode === 'wilt' ? [0.95, 0.88, 0.6] : [0.97, 0.8, 0.86];
  for (let i = 0; i < nHair; i++) {
    const u = 0.06 + 0.94 * Math.pow(rand(), 0.8), v = rand() < 0.5 ? -1 : 1;
    const P = S.pos(u, v), Q = S.pos(Math.min(1.02, u + 0.03 * rnd(-1, 2)), v * 1.3);
    let d = norm([Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]]);
    d = norm([d[0] + rnd(-0.45, 0.45), d[1] + rnd(-0.45, 0.45), d[2] + rnd(-0.45, 0.45)]);
    const len = o.L * rnd(0.025, 0.072) * (rand() < 0.08 ? 2.1 : 1), W = fr.pt(P), V = fr.dir(d).map(x => x * len), seed = rand();
    put(HAIR, W, base, V, seed, 0); put(HAIR, W, [1, 0.95, 0.96], V, seed, 1);
  }
}

function addLily(center, axis, L, opts = {}) {
  const fr = frame(center, axis), base = rnd(0, TAU), droop = !!opts.wilt, n = opts.n || 11500;
  for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) {
    const az = base + (i * TAU) / 3 + (k ? TAU / 6 : 0) + rnd(-0.12, 0.12);
    const o = { L: L * rnd(0.9, 1.06), W: L * (k ? rnd(0.2, 0.235) : rnd(0.15, 0.18)), az,
      phi0: droop ? rnd(0.05, 0.25) : rnd(0.7, 0.9), a1: droop ? rnd(0.3, 0.7) : rnd(0.9, 1.25), a2: droop ? rnd(0.2, 1.2) : rnd(1.2, 2.3),
      tw: rnd(-1.0, 1.0), bend: rnd(-0.18, 0.18), k: rnd(0.22, 0.4), ruf: rnd(0.16, 0.3), fr: rnd(16, 26), ph: rnd(0, TAU) };
    addLilyPetal(fr, o, droop ? 'wilt' : 'lily', k ? n : (n * 0.8) | 0, droop ? 320 : 540);
  }
  if (droop) return;
  const sb = rnd(0, TAU);
  for (let i = 0; i < 7; i++) {
    const pist = i === 6, a = pist ? rnd(0, TAU) : sb + (i * TAU) / 6 + rnd(-0.25, 0.25);
    const len = L * (pist ? 0.78 : rnd(0.55, 0.68)), spread = pist ? 0.12 : rnd(0.28, 0.42), ca = Math.cos(a), sa = Math.sin(a);
    const at = t => { const r = spread * len * t * t, z = len * t * (1 - 0.15 * t); return [ca * r, sa * r, z]; };
    for (let k = 0; k < 420; k++) {
      const t = rand(), p = at(t), j = 0.007 * L;
      const col = pist ? [0.72, 0.8, 0.42] : mix3([0.80, 0.86, 0.36], [0.97, 0.80, 0.2], t), sh = rnd(0.7, 1.15);
      put(PTS, fr.pt([p[0] + rnd(-j, j), p[1] + rnd(-j, j), p[2] + rnd(-j, j)]), clamp1(col, sh), [0, 0, 0], rand(), 0);
    }
    const tip = at(1), t0 = at(0.96), ax = norm([tip[0] - t0[0], tip[1] - t0[1], tip[2] - t0[2]]), side = norm(cross(ax, [ca, sa, 0.3]));
    for (let k = 0; k < (pist ? 140 : 340); k++) {
      const s = rnd(-1, 1), th = rnd(0, TAU), rr = (pist ? 0.022 : 0.02) * L * Math.sqrt(1 - s * s);
      const along = pist ? ax : side, o2 = cross(along, pist ? side : ax), hl = (pist ? 0.02 : 0.075) * L;
      const p = [0, 1, 2].map(q => tip[q] + along[q] * s * hl + (o2[q] * Math.cos(th) + (pist ? side[q] : ax[q]) * Math.sin(th)) * rr);
      put(PTS, fr.pt(p), pist ? [0.45, 0.5, 0.22] : mix3([0.55, 0.2, 0.05], [0.9, 0.5, 0.15], rand()), [0, 0, 0], rand(), 0);
    }
  }
}

function addLilyBud(center, axis, L) {
  const fr = frame(center, axis);
  for (let i = 0; i < 7200; i++) {
    const s = rand(), th = rnd(0, TAU), rib = Math.cos(3 * th);
    const rad = 0.17 * L * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.72)), 0.8) * (1 + 0.1 * rib);
    const p = fr.pt([rad * Math.cos(th), rad * Math.sin(th), s * L]);
    let n = fr.dir(norm([Math.cos(th), Math.sin(th), 0.25 - s * 0.5])); if (n[2] < 0) n = n.map(x => -x);
    let col = mix3([0.28, 0.46, 0.14], [0.88, 0.84, 0.3], smooth(0.05, 0.55, s));
    if (rib < -0.75) col = mix3(col, [0.3, 0.4, 0.1], 0.6);
    const sh = (0.3 + 0.8 * diffuse(n)) * rnd(0.85, 1.15);
    put(PTS, p, clamp1(col, sh), [0, 0, 0], rand(), 0);
    if (i % 15 === 0) surfSamples.push(p);
    if (i % 24 === 0) {
      const d = fr.dir(norm([Math.cos(th) + rnd(-0.4, 0.4), Math.sin(th) + rnd(-0.4, 0.4), rnd(-0.3, 0.5)])).map(x => x * L * rnd(0.02, 0.05)), seed = rand();
      put(HAIR, p, [0.9, 0.88, 0.5], d, seed, 0); put(HAIR, p, [1, 1, 0.85], d, seed, 1);
    }
  }
}

function buildLilyScene() {
  const root = [0.12, -2.5, -0.35];
  const F = [{ c: [-0.52, 0.80, 0.00], a: [-0.72, 0.28, 0.63], L: 1.15 }, { c: [0.52, 0.18, 0.28], a: [0.30, 0.02, 0.95], L: 1.2 }, { c: [-0.60, -0.85, 0.12], a: [-0.42, -0.5, 0.75], L: 1.18 }];
  const wilt = { c: [0.78, -0.8, -0.1], a: [0.22, -0.95, 0.2], L: 0.95 }, bud = { c: [0.34, 1.2, -0.3], a: [0.25, 0.95, 0.15], L: 0.72 };
  for (const f of [...F, wilt, bud]) {
    const ax = norm(f.a), back = [f.c[0] - ax[0] * 0.7, f.c[1] - ax[1] * 0.7 - 0.3, f.c[2] - ax[2] * 0.7];
    addStem(f.c, back, root, 0.032, 3600);
  }
  addLeaf([0.05, 0.75, -0.3], [0.2, 0.9, 0.3], 0.3, 0.9); addLeaf([0.1, -0.2, -0.3], [-0.1, 0.9, 0.3], 2.6, 0.85);
  addLeaf([0.2, -0.5, -0.35], [0.5, 0.7, 0.3], 0.0, 0.95); addLeaf([0.1, -1.4, -0.3], [-0.5, 0.6, 0.4], 3.3, 0.8);
  addLeaf([0.55, 0.9, -0.4], [0.6, 0.6, 0.2], 0.4, 0.7);
  addLilyBud(bud.c, bud.a, bud.L);
  addLily(wilt.c, wilt.a, wilt.L, { wilt: true, n: 7500 });
  for (const f of F) addLily(f.c, f.a, f.L, { n: 11500 });
  addConnections(5600, [1.0, 0.95, 0.93]);
}

// ---------- 2. GARDEN CABBAGE ROSE ----------
function addRose(center, axis, L, opts = {}) {
  const fr = frame(center, axis), nPetals = opts.petals || 22, variant = opts.variant || 'crimson', baseAz = rnd(0, TAU), golden = 2.3999632;
  const pal = variant === 'blush' ? { heart: [0.76, 0.16, 0.30], mid: [0.96, 0.56, 0.66], rim: [1.00, 0.88, 0.90], dark: [0.46, 0.06, 0.16] }
    : variant === 'coral' ? { heart: [0.72, 0.08, 0.14], mid: [0.95, 0.28, 0.32], rim: [1.00, 0.64, 0.58], dark: [0.38, 0.02, 0.06] }
    : { heart: [0.44, 0.01, 0.08], mid: [0.84, 0.05, 0.18], rim: [0.98, 0.36, 0.48], dark: [0.24, 0.00, 0.04] };
  for (let i = 0; i < 1100; i++) {
    const s = rand(), th = rnd(0, TAU), rad = (0.04 + 0.11 * Math.sin(Math.PI * Math.pow(s, 0.7))) * L;
    put(PTS, fr.pt([rad * Math.cos(th), rad * Math.sin(th), (s - 1.0) * 0.16 * L]), mix3([0.14, 0.30, 0.10], [0.32, 0.52, 0.18], rand()), [0, 0, 0], rand(), 0);
  }
  for (let s = 0; s < 5; s++) addLeaf(fr.pt([0, 0, -0.02 * L]), fr.dir([0, 0, -1]), baseAz + (s * TAU) / 5, L * 0.46, 0.22, [0.14, 0.32, 0.10], [0.34, 0.54, 0.20], 750);
  for (let k = 0; k < 520; k++) {
    const th = rnd(0, TAU), r = 0.085 * L * Math.sqrt(rand()), z = (0.06 + 0.14 * rand()) * L;
    put(PTS, fr.pt([r * Math.cos(th), r * Math.sin(th), z]), rand() < 0.6 ? [0.98, 0.82, 0.22] : [0.82, 0.44, 0.10], [0, 0, 0], rand(), 0);
  }
  for (let idx = 0; idx < nPetals; idx++) {
    const t = idx / (nPetals - 1), az = baseAz + idx * golden, pL = L * (0.48 + 0.54 * Math.pow(t, 0.72)), pW = pL * (0.64 + 0.28 * t);
    const o = { L: pL, W: pW, az, r0: 0.03 + 0.14 * t, wp1: 0.52, wp2: 0.48, phi0: 0.18 + 0.92 * Math.pow(t, 1.15), a1: 0.25 + 0.45 * t, a2: -0.15 + 1.05 * Math.pow(t, 1.5),
      tw: rnd(-0.22, 0.22), bend: rnd(-0.08, 0.08), k: 0.42 - 0.14 * t, ruf: 0.06 + 0.08 * t, fr: rnd(9, 14), ph: rnd(0, TAU), keel: 0.02 };
    const S = petalSurface(o), nPts = (2400 + 1800 * t) | 0;
    for (let i = 0; i < nPts; i++) {
      const u = Math.pow(rand(), 0.85), v = rnd(-1, 1), av = Math.abs(v);
      const sp = surfPoint(S, fr, u, v, 0.004); let n = sp.n; if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      let col = mix3(pal.heart, pal.mid, smooth(0.10, 0.72, u) * (0.45 + 0.55 * t));
      col = mix3(col, pal.dark, (1.0 - t) * (1.0 - smooth(0.35, 0.95, u)) * 0.65);
      const rimMask = Math.max(smooth(0.76, 1.0, u), smooth(0.78, 1.0, av) * 0.75);
      col = mix3(col, pal.rim, rimMask * (0.45 + 0.45 * t));
      let sh = (0.38 + 0.80 * diffuse(n)) * (0.52 + 0.48 * smooth(0.0, 0.40, u)) * (0.86 + 0.28 * rand());
      if (rimMask > 0.45 && rand() < 0.07) sh *= 1.45;
      put(PTS, sp.W, clamp1(col, sh), [0, 0, 0], rand(), 0);
      if (i % 18 === 0) surfSamples.push(sp.W);
    }
    const nHair = (95 + 85 * t) | 0;
    for (let i = 0; i < nHair; i++) {
      const u = 0.25 + 0.75 * Math.pow(rand(), 0.75), v = rnd(-1, 1);
      if (u < 0.82 && Math.abs(v) < 0.85) continue;
      const P = S.pos(u, v), Q = S.pos(Math.min(1.02, u + 0.03), v * 1.15);
      let d = norm([Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]]);
      d = norm([d[0] + rnd(-0.4, 0.4), d[1] + rnd(-0.4, 0.4), d[2] + rnd(-0.4, 0.4)]);
      const W = fr.pt(P), V = fr.dir(d).map(x => x * pL * rnd(0.025, 0.065)), seed = rand();
      put(HAIR, W, pal.rim, V, seed, 0); put(HAIR, W, [1.0, 0.92, 0.94], V, seed, 1);
    }
  }
}

function buildRoseScene() {
  const root = [0.04, -2.55, -0.25];
  const blooms = [
    { c: [-0.04, 0.26, 0.36], a: [-0.04, 0.34, 0.94], L: 1.02, petals: 24, variant: 'crimson' },
    { c: [-0.66, 0.72, 0.05], a: [-0.46, 0.48, 0.75], L: 0.86, petals: 21, variant: 'blush' },
    { c: [0.68, 0.56, 0.12], a: [0.46, 0.42, 0.78], L: 0.88, petals: 22, variant: 'coral' },
    { c: [-0.56, -0.68, 0.18], a: [-0.42, -0.18, 0.89], L: 0.84, petals: 20, variant: 'crimson' },
    { c: [0.60, -0.62, 0.14], a: [0.44, -0.16, 0.88], L: 0.82, petals: 20, variant: 'blush' },
  ];
  for (const b of blooms) {
    const ax = norm(b.a), ctrl = [b.c[0] - ax[0] * 0.75, b.c[1] - ax[1] * 0.75 - 0.35, b.c[2] - ax[2] * 0.75 - 0.12];
    addStem(b.c, ctrl, root, 0.030, 3400, [0.12, 0.26, 0.09], [0.26, 0.46, 0.15]);
    addRose(b.c, b.a, b.L, b);
  }
  addLeaf([-0.12, -1.25, -0.22], [-0.55, 0.72, 0.42], 3.1, 0.82, 0.26); addLeaf([0.14, -1.18, -0.20], [0.55, 0.72, 0.42], 0.1, 0.82, 0.26);
  addLeaf([-0.08, -0.45, -0.28], [-0.62, 0.65, 0.44], 2.8, 0.76, 0.25); addLeaf([0.12, -0.38, -0.26], [0.62, 0.65, 0.44], 0.3, 0.76, 0.25);
  addLeaf([0.00, -1.65, -0.16], [0.02, 0.82, 0.56], 1.5, 0.74, 0.25);
  addConnections(5400, [1.0, 0.92, 0.93]);
}

// ---------- 3. RED SPIDER LILY ----------
function addSpiderFloret(center, axis, L, umbelUp, nPtsPerTepal = 1850) {
  const fr = frame(center, axis), baseAz = rnd(0, TAU);
  const C = { scarlet: [0.88, 0.06, 0.18], crimson: [0.68, 0.02, 0.12], maroon: [0.42, 0.01, 0.08], coralRim: [1.00, 0.34, 0.42], rubyGlow: [1.00, 0.20, 0.28], throatGrn: [0.46, 0.58, 0.20], filament: [0.92, 0.07, 0.17], filTip: [1.00, 0.28, 0.32], anther: [0.98, 0.78, 0.22], pollen: [1.00, 0.94, 0.54] };
  for (let i = 0; i < 260; i++) {
    const t = rand(), th = rnd(0, TAU), rad = (0.022 + 0.015 * t) * L;
    put(PTS, fr.pt([rad * Math.cos(th), rad * Math.sin(th), -0.05 * L * (1 - t)]), mix3([0.28, 0.52, 0.20], C.crimson, smooth(0.32, 1.0, t)), [0, 0, 0], rand(), 0);
  }
  for (let i = 0; i < 6; i++) {
    const az = baseAz + (i * TAU) / 6 + rnd(-0.10, 0.10);
    const o = { L: L * rnd(0.92, 1.08), W: L * rnd(0.064, 0.076), az, r0: 0.014, wp1: 0.72, wp2: 0.62, phi0: rnd(0.76, 0.98), a1: rnd(1.30, 1.65), a2: rnd(0.75, 1.25),
      tw: rnd(-0.55, 0.55), bend: rnd(-0.15, 0.15), k: -rnd(0.28, 0.42), ruf: rnd(0.28, 0.42), fr: rnd(28, 42), ph: rnd(0, TAU), keel: 0.15 };
    const S = petalSurface(o);
    for (let j = 0; j < nPtsPerTepal; j++) {
      const u = Math.pow(rand(), 0.88), v = rnd(-1, 1), av = Math.abs(v);
      const sp = surfPoint(S, fr, u, v, 0.0032); let n = sp.n; if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      const crest = 0.5 + 0.5 * Math.sin(u * o.fr + o.ph + v * 1.55);
      let col = mix3(C.crimson, C.scarlet, 0.30 + 0.62 * smooth(0.10, 0.85, u));
      if (av < 0.24) col = mix3(col, C.rubyGlow, 0.56 * (1.0 - av / 0.24));
      col = mix3(col, C.maroon, (1.0 - crest) * smooth(0.28, 0.96, av) * 0.68);
      const crestMask = smooth(0.58, 1.0, av) * (0.42 + 0.58 * crest);
      col = mix3(col, C.coralRim, Math.max(crestMask, smooth(0.84, 1.0, u) * 0.52) * 0.74);
      col = mix3(col, C.throatGrn, (1.0 - smooth(0.0, 0.14, u)) * 0.72);
      let sh = (0.42 + 0.78 * diffuse(n)) * (0.64 + 0.36 * smooth(0.0, 0.20, u)) * (0.86 + 0.28 * rand());
      if (crestMask > 0.45 && rand() < 0.11) sh *= 1.58;
      put(PTS, sp.W, clamp1(col, sh), [0, 0, 0], rand(), 0);
      if (j % 18 === 0) surfSamples.push(sp.W);
    }
    addCilia(S, fr, o.L, 150, 0.06, 1, [1.0, 0.38, 0.44], [1.0, 0.86, 0.88], 0.03, 0.08, 0.46, 1.35);
  }
  const sb = rnd(0, TAU), worldSky = norm([umbelUp[0] * 0.25, 0.96, umbelUp[2] * 0.25 + 0.12]);
  const eX = fr.dir([1, 0, 0]), eY = fr.dir([0, 1, 0]), eZ = fr.dir([0, 0, 1]);
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const upLocal = norm([dot3(worldSky, eX), dot3(worldSky, eY), dot3(worldSky, eZ)]);
  for (let i = 0; i < 7; i++) {
    const isStyle = i === 6, a = isStyle ? rnd(0, TAU) : sb + (i * TAU) / 6 + rnd(-0.14, 0.14);
    const len = L * (isStyle ? rnd(2.5, 2.8) : rnd(2.1, 2.6)), spread = isStyle ? rnd(0.24, 0.34) : rnd(0.38, 0.54), upLift = isStyle ? rnd(0.56, 0.70) : rnd(0.42, 0.62);
    const ca = Math.cos(a), sa = Math.sin(a);
    const at = t => { const r = spread * len * Math.pow(t, 1.08), z = len * (0.68 * t - 0.28 * t * t), lift = upLift * len * Math.pow(t, 1.95); return [ca * r + upLocal[0] * lift, sa * r + upLocal[1] * lift, z + upLocal[2] * lift]; };
    const filSeed = rand();
    for (let s = 0; s < 22; s++) {
      const t0 = s / 22, t1 = (s + 1) / 22, c0 = mix3(C.crimson, C.filament, smooth(0.0, 0.45, t0)), c1 = mix3(c0, C.filTip, smooth(0.55, 1.0, t1));
      put(FIL, fr.pt(at(t0)), t0 > 0.92 ? mix3(c0, C.anther, (t0 - 0.92) / 0.08) : c0, [0, 0, 0], filSeed, t0 * 0.25);
      put(FIL, fr.pt(at(t1)), t1 > 0.92 ? mix3(c1, C.anther, (t1 - 0.92) / 0.08) : c1, [0, 0, 0], filSeed, t1 * 0.25);
    }
    for (let k = 0; k < 340; k++) {
      const t = Math.pow(rand(), 0.94), p = at(t), j = 0.0034 * L * (1 - 0.3 * t);
      const col = mix3(mix3(C.crimson, C.filament, smooth(0, 0.45, t)), C.filTip, smooth(0.65, 1, t));
      put(PTS, fr.pt([p[0] + rnd(-j, j), p[1] + rnd(-j, j), p[2] + rnd(-j, j)]), col, [0, 0, 0], rand(), 0);
    }
    const tip = at(1), tPrev = at(0.95), tangent = norm([tip[0] - tPrev[0], tip[1] - tPrev[1], tip[2] - tPrev[2]]);
    const side = norm(cross(tangent, [ca, sa, 0.25])), ortho = cross(tangent, side);
    if (!isStyle) {
      const halfArc = 0.056 * L;
      for (let k = 0; k < 260; k++) {
        const s = rnd(-1, 1), th = rnd(0, TAU), rad = 0.014 * L * Math.sqrt(Math.max(0.05, 1 - 0.78 * s * s)), curveBack = -0.020 * L * s * s;
        const ap = [0, 1, 2].map(q => tip[q] + side[q] * s * halfArc + tangent[q] * curveBack + (ortho[q] * Math.cos(th) + tangent[q] * Math.sin(th)) * rad);
        put(PTS, fr.pt(ap), rand() < 0.48 ? C.pollen : C.anther, [0, 0, 0], rand(), 0);
      }
    }
  }
}

function addSpiderUmbel(center, normalAxis, opts = {}) {
  const nFlorets = opts.count || 7, L = opts.L || 0.64, pedLen = opts.pedicel || 0.17, tiltForward = opts.forward || 0.22;
  const fr = frame(center, normalAxis), startAz = rnd(0, TAU);
  for (let i = 0; i < 900; i++) {
    const s = rand(), th = rnd(0, TAU), rad = 0.054 * Math.sin(Math.PI * Math.pow(s, 0.75)) + 0.012;
    put(PTS, fr.pt([rad * Math.cos(th), rad * Math.sin(th), (s - 0.4) * 0.09]), mix3([0.11, 0.28, 0.11], [0.28, 0.52, 0.20], rand()), [0, 0, 0], rand(), 0);
  }
  for (let i = 0; i < nFlorets; i++) {
    const az = startAz + (i * TAU) / nFlorets + rnd(-0.12, 0.12), ca = Math.cos(az), sa = Math.sin(az);
    const pd = norm([ca * rnd(0.84, 0.98), sa * rnd(0.84, 0.98), tiltForward + rnd(-0.12, 0.14)]);
    const fcLocal = [pd[0] * pedLen, pd[1] * pedLen, pd[2] * pedLen], fcWorld = fr.pt(fcLocal);
    const faWorld = fr.dir(norm([pd[0] * 0.95, pd[1] * 0.95, pd[2] + 0.18]));
    addStem(center, fr.pt([fcLocal[0] * 0.5, fcLocal[1] * 0.5, fcLocal[2] * 0.5 - 0.015]), fcWorld, 0.012, 420);
    addSpiderFloret(fcWorld, faWorld, L * rnd(0.92, 1.08), norm(normalAxis), opts.ptsPerTepal || 1750);
  }
}

function buildSpiderLilyScene() {
  const root = [0.04, -2.62, -0.18];
  const umbels = [
    { c: [0.06, 0.95, 0.08], a: [0.05, 0.88, 0.47], count: 7, L: 0.65, ptsPerTepal: 1850 },
    { c: [-0.04, 0.14, 0.44], a: [-0.04, 0.62, 0.78], count: 7, L: 0.67, ptsPerTepal: 1950 },
    { c: [-0.74, 0.54, 0.15], a: [-0.46, 0.74, 0.49], count: 6, L: 0.62, ptsPerTepal: 1700 },
    { c: [0.76, 0.46, 0.12], a: [0.48, 0.72, 0.50], count: 6, L: 0.61, ptsPerTepal: 1700 },
    { c: [-0.60, -0.44, 0.25], a: [-0.42, 0.58, 0.69], count: 6, L: 0.59, ptsPerTepal: 1650 },
    { c: [0.62, -0.48, 0.22], a: [0.44, 0.56, 0.70], count: 6, L: 0.59, ptsPerTepal: 1650 },
  ];
  for (const u of umbels) {
    const ctrl = [u.c[0] * 0.56, (u.c[1] + root[1]) * 0.52 - 0.15, u.c[2] * 0.55 - 0.08];
    addStem(u.c, ctrl, root, 0.025, 3400); addSpiderUmbel(u.c, u.a, u);
  }
  addLeaf([0.00, -2.50, -0.16], [-0.46, 0.85, 0.26], 2.8, 0.98, 0.06, [0.07, 0.20, 0.09], [0.20, 0.40, 0.18], 2200);
  addLeaf([0.08, -2.53, -0.14], [0.48, 0.84, 0.24], 0.3, 0.92, 0.06, [0.07, 0.20, 0.09], [0.20, 0.40, 0.18], 2200);
  addConnections(5600, [1.0, 0.90, 0.91]);
}

// ---------- 4. GOLDEN SUNFLOWER ----------
function addSunflower(center, axis, L, opts = {}) {
  const fr = frame(center, axis), discR = L * 0.46, nRay = opts.rays || 28, baseAz = rnd(0, TAU), golden = 2.3999632;
  for (let b = 0; b < 18; b++) {
    const baz = baseAz + (b * TAU) / 18 + rnd(-0.08, 0.08);
    addLeaf(fr.pt([Math.cos(baz) * discR * 0.85, Math.sin(baz) * discR * 0.85, -0.04 * L]), fr.dir([0, 0, -0.25]), baz, L * 0.48, 0.24, [0.12, 0.28, 0.08], [0.30, 0.50, 0.16], 520);
  }
  for (let i = 0; i < 14500; i++) {
    const idx = rand() * 900, t = Math.sqrt(idx / 900), th = idx * golden + rnd(-0.18, 0.18), r = discR * t;
    const domeZ = (0.14 * (1 - 0.72 * t * t) + 0.025 * Math.sin(t * 58.0)) * L, p = fr.pt([r * Math.cos(th), r * Math.sin(th), domeZ]);
    let col;
    if (t < 0.56) col = mix3([0.11, 0.05, 0.02], [0.32, 0.16, 0.05], (0.5 + 0.5 * Math.cos(t * 72.0)) * 0.75 + 0.25 * rand());
    else if (t < 0.84) col = mix3([0.52, 0.26, 0.04], [0.98, 0.72, 0.12], smooth(0.56, 0.80, t));
    else col = mix3([0.96, 0.62, 0.08], [1.00, 0.86, 0.22], rand());
    put(PTS, p, clamp1(col, rnd(0.82, 1.22)), [0, 0, 0], rand(), 0);
    if (i % 24 === 0) surfSamples.push(p);
  }
  for (let k = 0; k < nRay; k++) {
    const layer = k % 2, az = baseAz + (k * TAU) / nRay + rnd(-0.04, 0.04), pL = L * (layer ? rnd(0.68, 0.78) : rnd(0.74, 0.84));
    const o = { L: pL, W: pL * rnd(0.17, 0.21), az, r0: (discR * 0.92) / pL, wp1: 0.74, wp2: 0.68, phi0: (layer ? 1.38 : 1.52) + rnd(-0.06, 0.06), a1: rnd(0.12, 0.32), a2: rnd(-0.18, 0.25),
      tw: rnd(-0.24, 0.24), bend: rnd(-0.08, 0.08), k: rnd(0.14, 0.26), ruf: rnd(0.06, 0.12), fr: rnd(14, 22), ph: rnd(0, TAU), keel: 0.08 };
    const S = petalSurface(o);
    for (let i = 0; i < 1450; i++) {
      const u = Math.pow(rand(), 0.86), v = rnd(-1, 1), av = Math.abs(v);
      const sp = surfPoint(S, fr, u, v, 0.004); let n = sp.n; if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      let col = mix3([0.88, 0.42, 0.04], [1.00, 0.82, 0.12], smooth(0.06, 0.72, u));
      col = mix3(col, [1.00, 0.94, 0.42], Math.max(smooth(0.75, 1.0, u), smooth(0.82, 1.0, av) * 0.5) * 0.65);
      col = mix3(col, [0.85, 0.54, 0.06], (1.0 - (0.5 + 0.5 * Math.cos(v * 18.0))) * 0.22);
      let sh = (0.44 + 0.76 * diffuse(n)) * (0.68 + 0.32 * smooth(0, 0.25, u)) * (0.86 + 0.28 * rand());
      if (rand() < 0.05) sh *= 1.42;
      put(PTS, sp.W, clamp1(col, sh), [0, 0, 0], rand(), 0);
      if (i % 20 === 0) surfSamples.push(sp.W);
    }
    addCilia(S, fr, pL, 75, 0.10, 1, [1.0, 0.86, 0.28], [1.0, 0.98, 0.74], 0.025, 0.065, 0.4, 1.25);
  }
}

function buildSunflowerScene() {
  const root = [0.04, -2.58, -0.25];
  const blooms = [{ c: [-0.14, 0.54, 0.28], a: [-0.16, 0.24, 0.96], L: 1.08, rays: 30 }, { c: [0.64, -0.10, 0.22], a: [0.42, 0.10, 0.90], L: 0.92, rays: 26 }, { c: [-0.62, -0.58, 0.16], a: [-0.46, -0.16, 0.87], L: 0.86, rays: 24 }];
  for (const b of blooms) {
    const ax = norm(b.a), ctrl = [b.c[0] - ax[0] * 0.65, b.c[1] - ax[1] * 0.65 - 0.35, b.c[2] - ax[2] * 0.65 - 0.15];
    addStem(b.c, ctrl, root, 0.038, 3800, [0.16, 0.30, 0.09], [0.34, 0.52, 0.16]); addSunflower(b.c, b.a, b.L, b);
  }
  const d = [0.12, 0.26, 0.08], l = [0.28, 0.48, 0.15];
  addLeaf([-0.10, -1.25, -0.22], [-0.55, 0.68, 0.48], 3.0, 1.05, 0.34, d, l, 4600);
  addLeaf([0.14, -1.15, -0.20], [0.55, 0.68, 0.48], 0.1, 1.02, 0.34, d, l, 4600);
  addLeaf([0.02, -1.72, -0.16], [0.05, 0.78, 0.62], 1.6, 0.92, 0.32, d, l, 4000);
  addConnections(5400, [1.0, 0.96, 0.86]);
}

// ---------- 5. ENGLISH LAVENDER ----------
function addLavenderSpike(basePt, tipPt, ctrlPt, L = 1.15) {
  const C = { deepViolet: [0.26, 0.10, 0.48], royalLav: [0.50, 0.32, 0.84], periwinkle: [0.68, 0.56, 0.98], lilacMist: [0.88, 0.82, 1.00], calyxSage: [0.34, 0.38, 0.42] };
  const nWhorls = 8;
  for (let w = 0; w < nWhorls; w++) {
    const wt = 0.12 + 0.86 * (w / (nWhorls - 1)), m = 1 - wt;
    const center = [0, 1, 2].map(q => m * m * basePt[q] + 2 * m * wt * ctrlPt[q] + wt * wt * tipPt[q]);
    const tang = norm([0, 1, 2].map(q => 2 * m * (ctrlPt[q] - basePt[q]) + 2 * wt * (tipPt[q] - ctrlPt[q])));
    const fr = frame(center, tang), taper = 1.0 - 0.48 * Math.pow(wt, 1.3), nFlorets = w === nWhorls - 1 ? 4 : 6, whorlAz = w * 0.55 + rnd(-0.15, 0.15);
    for (let f = 0; f < nFlorets; f++) {
      const az = whorlAz + (f * TAU) / nFlorets + rnd(-0.16, 0.16), ca = Math.cos(az), sa = Math.sin(az);
      const fLen = L * 0.165 * taper * rnd(0.88, 1.14), fRad = L * 0.056 * taper;
      const fDir = fr.dir(norm([ca * 0.86, sa * 0.86, 0.48 + 0.25 * wt])), fCenter = fr.pt([ca * 0.025, sa * 0.025, 0]), fF = frame(fCenter, fDir);
      const nPts = (1350 * taper) | 0;
      for (let i = 0; i < nPts; i++) {
        const u = Math.pow(rand(), 0.85), th = rnd(0, TAU);
        const lobeFlare = u > 0.45 ? (1.0 + 0.65 * smooth(0.45, 1.0, u) * (0.6 + 0.4 * Math.cos(2 * th))) : 0.72;
        const r = fRad * (0.45 + 0.55 * Math.sin(Math.PI * Math.pow(u, 0.65))) * lobeFlare, p = fF.pt([r * Math.cos(th), r * Math.sin(th), u * fLen]);
        let col;
        if (u < 0.42) col = mix3(C.calyxSage, C.deepViolet, smooth(0.15, 0.42, u));
        else {
          col = mix3(C.deepViolet, C.royalLav, smooth(0.42, 0.78, u));
          col = mix3(col, C.periwinkle, smooth(0.72, 0.96, u) * 0.75);
          if (u > 0.86) col = mix3(col, C.lilacMist, smooth(0.86, 1.0, u) * 0.65);
        }
        put(PTS, p, clamp1(col, rnd(0.82, 1.24)), [0, 0, 0], rand(), 0);
        if (i % 16 === 0) surfSamples.push(p);
      }
      for (let h = 0; h < 22; h++) {
        const u = 0.25 + 0.75 * rand(), th = rnd(0, TAU), r = fRad * 0.85, p = fF.pt([r * Math.cos(th), r * Math.sin(th), u * fLen]);
        const d = fF.dir(norm([Math.cos(th) + rnd(-0.4, 0.4), Math.sin(th) + rnd(-0.4, 0.4), rnd(0.1, 0.7)])).map(x => x * fLen * rnd(0.18, 0.42)), seed = rand();
        put(HAIR, p, C.periwinkle, d, seed, 0); put(HAIR, p, C.lilacMist, d, seed, 1);
      }
    }
  }
}

function buildLavenderScene() {
  const root = [0.02, -2.55, -0.18];
  const stalks = [
    { top: [-0.04, 1.48, 0.14], mid: [-0.02, 0.22, 0.22], spkBase: [-0.03, 0.25, 0.20] }, { top: [-0.58, 1.26, 0.04], mid: [-0.34, 0.08, 0.12], spkBase: [-0.36, 0.10, 0.10] },
    { top: [0.56, 1.30, 0.08], mid: [0.32, 0.10, 0.14], spkBase: [0.34, 0.12, 0.12] }, { top: [-0.96, 0.88, -0.06], mid: [-0.58, -0.18, 0.02], spkBase: [-0.60, -0.15, 0.00] },
    { top: [0.94, 0.92, -0.04], mid: [0.56, -0.15, 0.04], spkBase: [0.58, -0.12, 0.02] }, { top: [-0.28, 1.12, 0.34], mid: [-0.16, -0.06, 0.28], spkBase: [-0.18, -0.04, 0.28] },
    { top: [0.28, 1.06, 0.32], mid: [0.16, -0.08, 0.26], spkBase: [0.18, -0.06, 0.26] },
  ];
  for (const s of stalks) {
    const stemCtrl = [s.mid[0] * 0.55, (s.spkBase[1] + root[1]) * 0.5, s.mid[2] * 0.55 - 0.05];
    addStem(s.spkBase, stemCtrl, root, 0.020, 2600, [0.20, 0.32, 0.22], [0.42, 0.56, 0.42]);
    addStem(s.top, s.mid, s.spkBase, 0.016, 1400, [0.24, 0.34, 0.28], [0.46, 0.58, 0.48]);
    addLavenderSpike(s.spkBase, s.top, s.mid, 1.18);
  }
  const leafSpecs = [[-0.52, 0.82, 0.24, 2.9, 1.15], [0.52, 0.82, 0.24, 0.2, 1.15], [-0.36, 0.88, 0.32, 2.4, 1.05], [0.36, 0.88, 0.32, 0.7, 1.05], [-0.14, 0.92, 0.36, 1.8, 0.95], [0.16, 0.92, 0.36, 1.2, 0.95]];
  for (const [ax, ay, az, rot, len] of leafSpecs) addLeaf([0.02, -2.35, -0.14], [ax, ay, az], rot, len, 0.075, [0.20, 0.34, 0.24], [0.48, 0.64, 0.50], 2100);
  addConnections(5400, [0.92, 0.88, 1.0]);
}

// ---------- 6. MOPHEAD HYDRANGEA ----------
function addHydrangeaFloret(center, axis, L, pal) {
  const fr = frame(center, axis), baseAz = rnd(0, TAU), tilt = rnd(-0.18, 0.18);
  for (let i = 0; i < 120; i++) {
    const th = rnd(0, TAU), r = 0.06 * L * Math.sqrt(rand()), z = 0.04 * L * rand();
    put(PTS, fr.pt([r * Math.cos(th), r * Math.sin(th), z]), pal.eye, [0, 0, 0], rand(), 0);
  }
  for (let s = 0; s < 4; s++) {
    const az = baseAz + (s * TAU) / 4 + rnd(-0.08, 0.08), sL = L * (s % 2 === 0 ? rnd(0.94, 1.06) : rnd(0.84, 0.96));
    const o = { L: sL, W: sL * rnd(0.68, 0.82), az, r0: 0.04, wp1: 0.56, wp2: 0.52, phi0: 1.32 + tilt + rnd(-0.08, 0.08), a1: rnd(0.18, 0.36), a2: rnd(-0.12, 0.18),
      tw: rnd(-0.18, 0.18), bend: rnd(-0.06, 0.06), k: rnd(0.18, 0.30), ruf: rnd(0.04, 0.08), fr: rnd(10, 15), ph: rnd(0, TAU), keel: 0.04 };
    const S = petalSurface(o);
    for (let i = 0; i < 620; i++) {
      const u = Math.pow(rand(), 0.85), v = rnd(-1, 1), av = Math.abs(v);
      const sp = surfPoint(S, fr, u, v, 0.004); let n = sp.n; if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      const vein = 0.5 + 0.5 * Math.cos(v * 14.0 + u * 4.0);
      let col = mix3(pal.eye, pal.base, smooth(0.05, 0.55, u));
      col = mix3(col, pal.rim, Math.max(smooth(0.68, 1.0, u), smooth(0.75, 1.0, av) * 0.65) * 0.75);
      col = mix3(col, pal.vein, (1.0 - vein) * 0.22);
      let sh = (0.44 + 0.76 * diffuse(n)) * (0.66 + 0.34 * smooth(0, 0.25, u)) * (0.86 + 0.28 * rand());
      if (rand() < 0.05) sh *= 1.40;
      put(PTS, sp.W, clamp1(col, sh), [0, 0, 0], rand(), 0);
      if (i % 16 === 0) surfSamples.push(sp.W);
    }
    addCilia(S, fr, sL, 28, 0.15, 1, pal.rim, [0.96, 0.98, 1.00], 0.04, 0.09, 0.4, 1.2);
  }
}

function addHydrangeaHead(center, normalAxis, radius = 0.74, hueMode = 'blue') {
  const fr = frame(center, normalAxis), nFlorets = 34, golden = 2.3999632;
  const palettes = hueMode === 'pink'
    ? [{ eye: [0.86, 0.92, 0.64], base: [0.94, 0.44, 0.66], rim: [1.00, 0.82, 0.90], vein: [0.76, 0.26, 0.48] }, { eye: [0.80, 0.88, 0.72], base: [0.82, 0.48, 0.86], rim: [0.96, 0.84, 1.00], vein: [0.62, 0.30, 0.70] }]
    : [{ eye: [0.82, 0.94, 0.72], base: [0.34, 0.64, 0.98], rim: [0.82, 0.93, 1.00], vein: [0.22, 0.46, 0.84] }, { eye: [0.86, 0.92, 0.78], base: [0.56, 0.52, 0.96], rim: [0.90, 0.88, 1.00], vein: [0.38, 0.34, 0.82] }, { eye: [0.84, 0.94, 0.76], base: [0.44, 0.76, 0.96], rim: [0.88, 0.96, 1.00], vein: [0.26, 0.56, 0.80] }];
  for (let i = 0; i < nFlorets; i++) {
    const t = (i + 0.5) / nFlorets, phi = Math.acos(1 - 0.78 * t), theta = i * golden + rnd(-0.14, 0.14), rShell = radius * rnd(0.92, 1.08);
    const ld = [Math.sin(phi) * Math.cos(theta), Math.sin(phi) * Math.sin(theta), Math.cos(phi)];
    const fCenter = fr.pt([ld[0] * rShell, ld[1] * rShell, ld[2] * rShell * 0.85]);
    const fAxis = fr.dir(norm([ld[0] + rnd(-0.15, 0.15), ld[1] + rnd(-0.15, 0.15), ld[2] + 0.15]));
    addHydrangeaFloret(fCenter, fAxis, radius * rnd(0.28, 0.34), palettes[(rand() * palettes.length) | 0]);
  }
}

function buildHydrangeaScene() {
  const root = [0.02, -2.55, -0.22];
  const heads = [{ c: [-0.18, 0.48, 0.24], a: [-0.14, 0.34, 0.93], r: 0.76, hue: 'blue' }, { c: [0.58, 0.14, 0.18], a: [0.38, 0.24, 0.89], r: 0.68, hue: 'pink' }, { c: [-0.46, -0.46, 0.20], a: [-0.34, 0.08, 0.94], r: 0.64, hue: 'blue' }];
  for (const h of heads) {
    const ax = norm(h.a), ctrl = [h.c[0] - ax[0] * 0.55, h.c[1] - ax[1] * 0.55 - 0.38, h.c[2] - ax[2] * 0.55 - 0.15];
    addStem(h.c, ctrl, root, 0.036, 3600, [0.14, 0.30, 0.10], [0.32, 0.54, 0.18]); addHydrangeaHead(h.c, h.a, h.r, h.hue);
  }
  const d = [0.10, 0.28, 0.08], l = [0.28, 0.52, 0.16];
  addLeaf([-0.14, -1.15, -0.20], [-0.56, 0.66, 0.50], 3.0, 1.05, 0.36, d, l, 4800);
  addLeaf([0.16, -1.08, -0.18], [0.56, 0.66, 0.50], 0.1, 1.02, 0.36, d, l, 4800);
  addLeaf([0.02, -1.62, -0.14], [0.04, 0.78, 0.62], 1.5, 0.92, 0.34, d, l, 4200);
  addConnections(5400, [0.90, 0.95, 1.0]);
}

// ---------- 7. MIXED BOUQUET (all six species together) ----------
function buildBouquetScene() {
  const root = [0.02, -2.62, -0.22];
  const lilyPos = [-0.06, 0.16, 0.44]; addStem(lilyPos, [-0.04, -1.15, 0.18], root, 0.030, 3200); addLily(lilyPos, [-0.05, 0.22, 0.97], 1.02, { n: 8500 });
  const sunPos = [0.06, 1.02, 0.06]; addStem(sunPos, [0.05, -0.75, -0.05], root, 0.034, 3400); addSunflower(sunPos, [0.04, 0.34, 0.94], 0.88, { rays: 26 });
  const spidPos = [-0.74, 0.64, 0.14]; addStem(spidPos, [-0.42, -0.95, -0.04], root, 0.024, 3000);
  addSpiderUmbel(spidPos, [-0.44, 0.66, 0.61], { count: 6, L: 0.56, pedicel: 0.15, forward: 0.22, ptsPerTepal: 1450 });
  const hydPos = [0.74, 0.56, 0.14]; addStem(hydPos, [0.44, -0.95, -0.04], root, 0.032, 3200); addHydrangeaHead(hydPos, [0.44, 0.32, 0.84], 0.62, 'blue');
  const r1 = [-0.62, -0.54, 0.22]; addStem(r1, [-0.34, -1.55, 0.02], root, 0.028, 3000); addRose(r1, [-0.44, -0.10, 0.89], 0.82, { petals: 20, variant: 'crimson' });
  const r2 = [0.60, -0.52, 0.20]; addStem(r2, [0.34, -1.55, 0.02], root, 0.028, 3000); addRose(r2, [0.44, -0.10, 0.89], 0.80, { petals: 20, variant: 'blush' });
  const lav = [
    { top: [-0.44, 1.38, -0.12], mid: [-0.26, 0.18, -0.04], base: [-0.28, 0.20, -0.06] }, { top: [0.46, 1.34, -0.10], mid: [0.28, 0.16, -0.02], base: [0.30, 0.18, -0.04] },
    { top: [-0.94, 0.12, -0.04], mid: [-0.56, -0.78, -0.08], base: [-0.58, -0.75, -0.10] }, { top: [0.94, 0.08, -0.04], mid: [0.56, -0.80, -0.08], base: [0.58, -0.78, -0.10] },
  ];
  for (const s of lav) {
    addStem(s.base, [s.mid[0] * 0.55, (s.base[1] + root[1]) * 0.5, -0.14], root, 0.018, 2200, [0.20, 0.32, 0.22], [0.42, 0.56, 0.42]);
    addStem(s.top, s.mid, s.base, 0.015, 1100, [0.24, 0.34, 0.28], [0.46, 0.58, 0.48]);
    addLavenderSpike(s.base, s.top, s.mid, 1.02);
  }
  addLeaf([-0.14, -1.25, -0.22], [-0.55, 0.70, 0.45], 3.0, 0.96, 0.24); addLeaf([0.16, -1.18, -0.20], [0.55, 0.70, 0.45], 0.1, 0.94, 0.24); addLeaf([0.00, -1.68, -0.15], [0.02, 0.80, 0.58], 1.5, 0.88, 0.22);
  addConnections(5800, [1.0, 0.95, 0.95]);
}

return { lily: buildLilyScene, rose: buildRoseScene, spider: buildSpiderLilyScene, sunflower: buildSunflowerScene, lavender: buildLavenderScene, hydrangea: buildHydrangeaScene, bouquet: buildBouquetScene };
};
