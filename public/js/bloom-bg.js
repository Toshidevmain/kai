// KAIII bloom — lilies, tulips & daisies as a WebGL point cloud.
// FULL mode (bloom.html sets window.BLOOM_FULL = true) adds drag / pinch / wheel
// controls with an unlimited 360° orbit on both axes (left-right AND up-down).
function initBloom() {
const TAU = Math.PI * 2;
const FULL = !!window.BLOOM_FULL;
const HERO = window.BLOOM_MODE === 'hero';   // homepage hero: drag sideways to turn, page still scrolls
const BG = window.BLOOM_BG || [0.031, 0.098, 0.110];
const LOW = (navigator.hardwareConcurrency || 8) <= 4 || Math.min(innerWidth, innerHeight) < 500;
const Q = LOW ? 0.75 : (FULL ? 1.35 : 1);   // point-density multiplier (HD)
const cv = document.getElementById('gl');
const gl = cv.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true });
if (!gl) { cv.style.display = 'none'; return; }   // no WebGL: the page still works without the 3D scene

let _s = 20261110;
function seedRng(v = 20261110) { _s = v >>> 0; }
function rand() { _s = (_s * 1664525 + 1013904223) >>> 0; return _s / 4294967296; }
const rnd = (a, b) => a + rand() * (b - a);
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const LIGHT = norm([-0.35, 0.55, 0.78]);

const PTS = [], HAIR = [], FIL = [], CONN = [], SPARK = [];
const surfSamples = [];
function put(arr, p, c, v, seed, flag) { arr.push(p[0], p[1], p[2], c[0], c[1], c[2], v[0], v[1], v[2], seed, flag); }

function frame(center, axis) {
  const Z = norm(axis);
  let X = cross([0, 1, 0], Z); if (Math.hypot(...X) < 1e-3) X = [1, 0, 0]; X = norm(X);
  const Y = cross(Z, X);
  return {
    pt: p => [center[0] + X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2], center[1] + X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2], center[2] + X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2]],
    dir: p => [X[0] * p[0] + Y[0] * p[1] + Z[0] * p[2], X[1] * p[0] + Y[1] * p[1] + Z[1] * p[2], X[2] * p[0] + Y[2] * p[1] + Z[2] * p[2]],
  };
}

function petalSurface(o) {
  const N = 140, R = new Float32Array(N + 1), Zt = new Float32Array(N + 1), PH = new Float32Array(N + 1);
  let r = 0.03 * o.L, z = 0;
  for (let i = 0; i <= N; i++) {
    const u = i / N, ph = o.phi0 + o.a1 * u + o.a2 * u * u * u;
    R[i] = r; Zt[i] = z; PH[i] = ph;
    r += Math.sin(ph) * o.L / N; z += Math.cos(ph) * o.L / N;
  }
  const ca = Math.cos(o.az), sa = Math.sin(o.az);
  const width = u => o.W * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, 0, 1), 0.78)), 0.72);
  function pos(u, v) {
    const uc = clamp(u, 0, 1), f = uc * N, i = Math.min(N - 1, f | 0), t = f - i;
    const rr = R[i] + (R[i + 1] - R[i]) * t, zz = Zt[i] + (Zt[i + 1] - Zt[i]) * t, ph = PH[i] + (PH[i + 1] - PH[i]) * t;
    const w = width(uc);
    const nr = -Math.cos(ph), nz = Math.sin(ph);
    const tw = o.tw * uc, ct = Math.cos(tw), st = Math.sin(tw);
    const off = w * (-o.k * v * v
      + o.ruf * Math.sin(uc * o.fr + o.ph + v * 1.3) * v * v * smooth(0.15, 0.6, uc)
      + o.ruf * 0.5 * Math.sin(uc * o.fr * 2.3 + o.ph * 2 - v * 2.0) * Math.abs(v) * v * v * uc
      - 0.10 * Math.exp(-(v * v) / 0.02));
    const sv = v * w;
    const sideAmt = sv * ct - off * st, nAmt = sv * st + off * ct;
    const rad = rr + nr * nAmt, zloc = zz + nz * nAmt, tang = sideAmt + o.bend * uc * uc * o.L;
    return [ca * rad - sa * tang, sa * rad + ca * tang, zloc];
  }
  function inner(u) { const i = Math.round(clamp(u, 0, 1) * N), ph = PH[i]; return [-Math.cos(ph) * ca, -Math.cos(ph) * sa, Math.sin(ph)]; }
  return { pos, width, inner };
}

const C = {
  crimson: [0.82, 0.07, 0.27], pink: [0.95, 0.33, 0.52], pale: [1.0, 0.86, 0.91], deep: [0.46, 0.01, 0.14],
  nectar: [0.90, 0.82, 0.22], backPink: [0.80, 0.42, 0.55], backGreen: [0.66, 0.70, 0.34],
  wiltY: [0.88, 0.76, 0.26], wiltP: [0.74, 0.40, 0.50], leafD: [0.10, 0.26, 0.08], leafL: [0.32, 0.52, 0.18],
};

function addPetal(fr, o, mode, nPts, nHair) {
  nPts = nPts * Q | 0; nHair = nHair * Q | 0;
  const S = petalSurface(o);
  const spots = [];
  if (mode === 'lily' || mode === 'wilt') for (let i = 0; i < (mode === 'lily' ? 110 : 40); i++)
    spots.push([0.07 + 0.62 * Math.pow(rand(), 1.25), rnd(-0.8, 0.8), rnd(0.004, 0.011) * o.L]);
  for (let i = 0; i < nPts; i++) {
    const u = Math.pow(rand(), 0.85), v = rnd(-1, 1), av = Math.abs(v);
    const P = S.pos(u, v), e = 0.004;
    const Pu = S.pos(u + e, v), Pv = S.pos(u, v + e);
    let nl = norm(cross([Pu[0] - P[0], Pu[1] - P[1], Pu[2] - P[2]], [Pv[0] - P[0], Pv[1] - P[1], Pv[2] - P[2]]));
    const ni = S.inner(u); if (nl[0] * ni[0] + nl[1] * ni[1] + nl[2] * ni[2] < 0) nl = [-nl[0], -nl[1], -nl[2]];
    let n = fr.dir(nl);
    const W = fr.pt(P);
    let front = n[2] > 0; if (!front) n = [-n[0], -n[1], -n[2]];
    let c;
    if (mode === 'leaf') {
      c = mix3(C.leafD, C.leafL, 0.25 + 0.5 * rand() * u); if (av < 0.06) c = mix3(c, C.leafL, 0.6);
    } else if (mode === 'tulip') {
      const pl = o.pal;
      c = mix3(pl.base, pl.mid, smooth(0.0, 0.55, u));
      c = mix3(c, pl.deep, 0.35 * smooth(0.35, 0.0, av) * smooth(0.2, 0.7, u) * (front ? 1 : 0.4));
      c = mix3(c, pl.edge, Math.max(smooth(0.78, 1.0, av) * 0.8, smooth(0.9, 1.0, u) * 0.6));
      if (!front) c = mix3(c, pl.base, 0.25);
    } else if (mode === 'daisy') {
      const vein = 0.93 + 0.07 * Math.cos(v * 17.0);
      c = mix3([0.99, 0.93, 0.60], [1.0, 1.0, 0.99], smooth(0.02, 0.28, u));
      c = mix3(c, [1.0, 0.84, 0.90], smooth(0.8, 1.0, u) * 0.3 * (front ? 1 : 0.3) + smooth(0.85, 1, av) * 0.12);
      const bright = 1.22 * vein; c = [c[0] * bright, c[1] * bright, c[2] * bright];
      if (!front) c = mix3(c, [0.86, 0.80, 0.88], 0.4);
    } else if (mode === 'wilt') {
      c = mix3(C.wiltY, C.wiltP, smooth(0.25, 0.9, av) * 0.8 + 0.15 * Math.sin(u * 9 + v * 3));
      c = mix3(c, C.pale, smooth(0.86, 1, av) * 0.8);
    } else if (front) {
      c = mix3(C.crimson, C.pink, smooth(0.3, 0.85, av));
      if (av < 0.12 && u > 0.25) c = mix3(c, C.deep, 0.35 * (1 - av / 0.12));
      c = mix3(c, C.pale, Math.max(smooth(0.8, 1.0, av), smooth(0.86, 1, u) * 0.6));
      const nect = (1 - smooth(0.12, 0.5, u)) * (1 - smooth(0.08, 0.3 + 0.2 * (1 - u), av));
      c = mix3(c, C.nectar, nect);
    } else {
      c = mix3(C.backPink, C.backGreen, (1 - smooth(0.0, 0.35, av)) * 0.75);
      c = mix3(c, C.pale, smooth(0.8, 1, av) * 0.7);
    }
    if ((mode === 'lily' || mode === 'wilt') && (front || mode === 'wilt')) {
      const w = S.width(u);
      for (let s = 0; s < spots.length; s++) {
        const sp = spots[s], du = (u - sp[0]) * o.L, dv = (v - sp[1]) * w;
        if (du * du * 0.5 + dv * dv < sp[2] * sp[2]) { c = mix3(c, C.deep, mode === 'lily' ? 0.9 : 0.5); break; }
      }
    }
    const diff = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    let sh = (0.36 + 0.8 * diff) * (0.55 + 0.45 * smooth(0, 0.3, u)) * (0.84 + 0.3 * rand());
    if (rand() < 0.04) sh *= 1.5;
    c = [Math.min(1, c[0] * sh), Math.min(1, c[1] * sh), Math.min(1, c[2] * sh)];
    put(PTS, W, c, [0, 0, 0], rand(), 0);
    if (i % 14 === 0) surfSamples.push(W);
  }
  for (let i = 0; i < nHair; i++) {
    const u = 0.06 + 0.94 * Math.pow(rand(), 0.8), v = rand() < 0.5 ? -1 : 1;
    const P = S.pos(u, v), Q = S.pos(Math.min(1.02, u + 0.03 * rnd(-1, 2)), v * 1.3);
    let d = norm([Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]]);
    d = norm([d[0] + rnd(-.45, .45), d[1] + rnd(-.45, .45), d[2] + rnd(-.45, .45)]);
    const len = o.L * rnd(0.025, 0.075) * (rand() < 0.08 ? 2.2 : 1) * (mode === 'leaf' ? 0.6 : 1);
    const W = fr.pt(P), V = fr.dir(d).map(x => x * len);
    const base = mode === 'daisy' ? [1, 1, 0.94] : mode === 'tulip' ? [1, 0.9, 0.85] : mode === 'leaf' ? [0.45, 0.6, 0.3] : mode === 'wilt' ? [0.95, 0.88, 0.6] : [0.97, 0.8, 0.86];
    const tip = mode === 'leaf' ? [0.7, 0.8, 0.55] : [1, 0.95, 0.96];
    const seed = rand();
    put(HAIR, W, base, V, seed, 0); put(HAIR, W, tip, V, seed, 1);
  }
}

function petalOpts(L, az, inner, droop) {
  return {
    L: L * rnd(0.9, 1.06), W: L * (inner ? rnd(0.2, 0.235) : rnd(0.15, 0.18)), az,
    phi0: droop ? rnd(0.05, 0.25) : rnd(0.7, 0.9),
    a1: droop ? rnd(0.3, 0.7) : rnd(0.9, 1.25),
    a2: droop ? rnd(0.2, 1.2) : rnd(1.2, 2.3),
    tw: rnd(-1.0, 1.0), bend: rnd(-0.18, 0.18), k: rnd(0.22, 0.4),
    ruf: rnd(0.16, 0.3), fr: rnd(16, 26), ph: rnd(0, TAU),
  };
}

function addStamens(fr, L) {
  const base = rnd(0, TAU);
  for (let i = 0; i < 7; i++) {
    const pist = i === 6, a = pist ? rnd(0, TAU) : base + i * TAU / 6 + rnd(-.25, .25);
    const len = L * (pist ? 0.78 : rnd(0.55, 0.68)), spread = pist ? 0.12 : rnd(0.28, 0.42);
    const ca = Math.cos(a), sa = Math.sin(a);
    const at = t => { const r = spread * len * t * t, z = len * t * (1 - 0.15 * t); return [ca * r, sa * r, z]; };
    for (let k = 0; k < (520 * Q | 0); k++) {
      const t = rand(), p = at(t), j = 0.007 * L;
      const c = pist ? [0.72, 0.8, 0.42] : mix3([0.80, 0.86, 0.36], [0.97, 0.80, 0.2], t);
      const sh = rnd(0.7, 1.15);
      put(PTS, fr.pt([p[0] + rnd(-j, j), p[1] + rnd(-j, j), p[2] + rnd(-j, j)]), c.map(x => Math.min(1, x * sh)), [0, 0, 0], rand(), 0);
    }
    const tip = at(1), t0 = at(0.96), ax = norm([tip[0] - t0[0], tip[1] - t0[1], tip[2] - t0[2]]);
    const side = norm(cross(ax, [ca, sa, 0.3]));
    for (let k = 0; k < ((pist ? 160 : 420) * Q | 0); k++) {
      const s = rnd(-1, 1), th = rnd(0, TAU), rr = (pist ? 0.022 : 0.02) * L * Math.sqrt(1 - s * s);
      const along = pist ? ax : side, o2 = cross(along, pist ? side : ax), hl = (pist ? 0.02 : 0.075) * L;
      const p = [0, 1, 2].map(q => tip[q] + along[q] * s * hl + (o2[q] * Math.cos(th) + (pist ? side[q] : ax[q]) * Math.sin(th)) * rr);
      const c = pist ? [0.45, 0.5, 0.22] : mix3([0.55, 0.2, 0.05], [0.9, 0.5, 0.15], rand());
      put(PTS, fr.pt(p), c, [0, 0, 0], rand(), 0);
    }
  }
}

function addLily(center, axis, L, opts = {}) {
  const fr = frame(center, axis), base = rnd(0, TAU), droop = !!opts.wilt;
  const n = opts.n || 15000;
  for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) {
    const az = base + i * TAU / 3 + (k ? TAU / 6 : 0) + rnd(-.12, .12);
    addPetal(fr, petalOpts(L, az, k === 1, droop), droop ? 'wilt' : 'lily', k ? n : n * 0.8 | 0, droop ? 400 : 700);
  }
  if (!droop) addStamens(fr, L);
}

function addLeaf(origin, axis, az, L) {
  const fr = frame(origin, axis);
  addPetal(fr, { L, W: L * 0.13, az, phi0: rnd(0.9, 1.3), a1: rnd(0.2, 0.6), a2: rnd(0, 0.5), tw: rnd(-.5, .5), bend: rnd(-.1, .1), k: 0.5, ruf: 0.05, fr: 9, ph: rnd(0, TAU) }, 'leaf', 6500, 160);
}

function addBud(center, axis, L) {
  const fr = frame(center, axis);
  for (let i = 0, NB = 9000 * Q | 0; i < NB; i++) {
    const s = rand(), th = rnd(0, TAU), rib = Math.cos(3 * th);
    const rad = 0.17 * L * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.72)), 0.8) * (1 + 0.1 * rib);
    const p = fr.pt([rad * Math.cos(th), rad * Math.sin(th), s * L]);
    let n = fr.dir(norm([Math.cos(th), Math.sin(th), 0.25 - s * 0.5])); if (n[2] < 0) n = n.map(x => -x);
    let c = mix3([0.28, 0.46, 0.14], [0.88, 0.84, 0.3], smooth(0.05, 0.55, s));
    if (rib < -0.75) c = mix3(c, [0.3, 0.4, 0.1], 0.6);
    const sh = (0.3 + 0.8 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2])) * rnd(0.85, 1.15);
    put(PTS, p, c.map(x => Math.min(1, x * sh)), [0, 0, 0], rand(), 0);
    if (i % 14 === 0) surfSamples.push(p);
    if (i % 22 === 0) {
      const d = fr.dir(norm([Math.cos(th) + rnd(-.4, .4), Math.sin(th) + rnd(-.4, .4), rnd(-.3, .5)])).map(x => x * L * rnd(0.02, 0.05));
      const seed = rand(); put(HAIR, p, [0.9, 0.88, 0.5], d, seed, 0); put(HAIR, p, [1, 1, 0.85], d, seed, 1);
    }
  }
}

function addStem(a, ctrl, b, rad) {
  for (let i = 0, NS = 4200 * Q | 0; i < NS; i++) {
    const t = rand(), m = 1 - t, th = rnd(0, TAU);
    const c = [0, 1, 2].map(q => m * m * a[q] + 2 * m * t * ctrl[q] + t * t * b[q]);
    const n = [Math.cos(th), 0, Math.sin(th)];
    const p = [c[0] + n[0] * rad, c[1], c[2] + n[2] * rad];
    const sh = (0.25 + 0.75 * Math.max(0, n[0] * LIGHT[0] + Math.abs(n[2]) * LIGHT[2])) * rnd(0.8, 1.15);
    put(PTS, p, [0.22 * sh, 0.42 * sh, 0.13 * sh], [0, 0, 0], rand(), 0);
    if (i % 40 === 0) surfSamples.push(p);
  }
}


// ---------- TULIPS ----------
const TP = {
  sunset: { base: [0.98, 0.80, 0.22], mid: [0.96, 0.38, 0.12], edge: [1.0, 0.55, 0.25], deep: [0.72, 0.10, 0.08] },
  blush:  { base: [0.98, 0.93, 0.80], mid: [0.98, 0.62, 0.72], edge: [1.0, 0.90, 0.93], deep: [0.80, 0.30, 0.48] },
  violet: { base: [0.90, 0.80, 0.95], mid: [0.55, 0.22, 0.75], edge: [0.80, 0.55, 0.92], deep: [0.30, 0.06, 0.45] },
};
function tulipPetalOpts(L, az, inner, pal) {
  return {
    L: L * rnd(0.95, 1.05), W: L * (inner ? rnd(0.36, 0.40) : rnd(0.32, 0.36)), az,
    phi0: rnd(0.42, 0.55), a1: rnd(-1.0, -0.8), a2: rnd(0.0, 0.2),
    tw: rnd(-0.25, 0.25), bend: rnd(-0.05, 0.05), k: rnd(0.28, 0.4),
    ruf: 0.02, fr: 10, ph: rnd(0, TAU), pal,
  };
}
function addTulip(center, axis, L, palName, n) {
  const fr = frame(center, axis), pal = TP[palName], base = rnd(0, TAU);
  for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) {
    const az = base + i * TAU / 3 + (k ? TAU / 6 : 0) + rnd(-.06, .06);
    addPetal(fr, tulipPetalOpts(L, az, k === 1, pal), 'tulip', k ? n : n * 0.85 | 0, 60);
  }
  // tiny dark centre peeking out of the cup
  for (let i = 0; i < 260; i++) {
    const a = rnd(0, TAU), r = rnd(0, 0.07) * L, z = rnd(0.35, 0.6) * L;
    put(PTS, fr.pt([Math.cos(a) * r, Math.sin(a) * r, z]), mix3(pal.deep, [0.95, 0.8, 0.3], rand() * 0.5), [0, 0, 0], rand(), 0);
  }
}
function addTulipLeaf(origin, axis, az, L) {
  const fr = frame(origin, axis);
  addPetal(fr, { L, W: L * 0.085, az, phi0: rnd(0.25, 0.4), a1: rnd(0.5, 0.9), a2: rnd(0.2, 0.7), tw: rnd(-.4, .4), bend: rnd(-.06, .06), k: 0.45, ruf: 0.03, fr: 8, ph: rnd(0, TAU) }, 'leaf', 4200, 50);
}
function addTulips() {
  const root = [0.12, -2.5, -0.35];
  const T = [
    { c: [-1.18, -0.15, 0.42], a: [-0.18, 0.96, 0.2], L: 0.62, p: 'sunset' },
    { c: [1.22, -0.35, 0.45], a: [0.20, 0.96, 0.18], L: 0.6, p: 'violet' },
    { c: [0.02, -1.45, 0.55], a: [0.0, 1.0, 0.25], L: 0.56, p: 'blush' },
  ];
  for (const t of T) {
    const ax = norm(t.a), back = [t.c[0] - ax[0] * 0.5 + (root[0] - t.c[0]) * 0.1, t.c[1] - 0.9, t.c[2] - ax[2] * 0.4];
    addStem(t.c, back, root, 0.024);
    addTulipLeaf([t.c[0] * 0.55, t.c[1] - 1.0, t.c[2] - 0.25], [t.c[0] * 0.3, 0.9, 0.25], t.c[0] < 0 ? 2.9 : 0.25, 1.15);
    addTulipLeaf([t.c[0] * 0.7, t.c[1] - 1.2, t.c[2] - 0.2], [-t.c[0] * 0.2, 0.9, 0.3], t.c[0] < 0 ? 0.3 : 2.9, 0.95);
    addTulip(t.c, t.a, t.L, t.p, 9000);
  }
}
// ---------- DAISIES ----------
function daisyPetalOpts(L, az, ring) {
  return {
    L: L * rnd(0.93, 1.05), W: L * rnd(0.12, 0.15), az,
    phi0: ring ? rnd(1.05, 1.25) : rnd(1.25, 1.42),
    a1: rnd(0.0, 0.35) * (ring ? 0.6 : 1), a2: rnd(-0.1, 0.5),
    tw: rnd(-0.3, 0.3), bend: rnd(-0.05, 0.05), k: rnd(0.15, 0.3),
    ruf: 0.025, fr: 12, ph: rnd(0, TAU),
  };
}
function addDaisy(center, axis, L, n) {
  const fr = frame(center, axis), base = rnd(0, TAU), NP = 13;
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < NP; i++) {
    const az = base + (i + ring * 0.5) * TAU / NP + rnd(-0.06, 0.06);
    addPetal(fr, daisyPetalOpts(L, az, ring), 'daisy', n, 10);
  }
  // golden disc: sunflower-style spiral of tiny florets on a gentle dome
  const R = 0.2 * L, NF = 420, GA = 2.39996323, PER = 14 * Q | 0;
  for (let i = 0; i < NF; i++) {
    const rr = R * Math.sqrt((i + 0.5) / NF), th = i * GA, k = rr / R;
    const cx0 = Math.cos(th) * rr, cy0 = Math.sin(th) * rr, cz0 = L * (0.05 + 0.11 * Math.pow(1 - k * k, 0.7));
    const mid = mix3([0.76, 0.66, 0.10], [0.98, 0.80, 0.10], smooth(0.0, 0.55, k));
    const col = mix3(mid, [0.90, 0.52, 0.07], smooth(0.78, 1.0, k) * 0.8);
    for (let j = 0; j < PER; j++) {
      const a = rnd(0, TAU), d = Math.sqrt(rand()), o = 0.012 * L * d;
      const lit = (0.55 + 0.65 * (1 - d * d)) * (0.75 + 0.35 * (1 - k * k)) * rnd(0.9, 1.1);
      put(PTS, fr.pt([cx0 + Math.cos(a) * o, cy0 + Math.sin(a) * o, cz0 + 0.006 * L * (1 - d)]),
        [Math.min(1, col[0] * lit), Math.min(1, col[1] * lit), Math.min(1, col[2] * lit)], [0, 0, 0], rand(), 0);
    }
  }
}
function addDaisies() {
  const root = [0.12, -2.5, -0.35];
  const D = [
    { c: [1.02, 0.62, 0.55], a: [0.30, 0.35, 0.90], L: 0.36 },
    { c: [-1.42, -1.05, 0.55], a: [-0.35, 0.15, 0.92], L: 0.34 },
    { c: [1.08, -1.38, 0.60], a: [0.30, 0.20, 0.93], L: 0.35 },
    { c: [-1.15, 1.08, 0.35], a: [-0.40, 0.40, 0.80], L: 0.33 },
  ];
  for (const d of D) {
    const ax = norm(d.a), back = [d.c[0] - ax[0] * 0.6, d.c[1] - 0.9, d.c[2] - ax[2] * 0.4];
    addStem(d.c, back, root, 0.02);
    addLeaf([d.c[0] * 0.6, d.c[1] - 0.85, d.c[2] - 0.3], [d.c[0] * 0.25, 0.9, 0.3], d.c[0] < 0 ? 2.9 : 0.3, 0.55);
    addDaisy(d.c, d.a, d.L, 2300);
  }
}
function addSparks(count) {
  for (let i = 0; i < count; i++) {
    const p = [rnd(-2.6, 2.6), rnd(-2.5, 2.5), rnd(-0.9, 1.1)], g = rnd(0.7, 1.0);
    put(SPARK, p, [g, g * 0.84, g * 0.72], [0, 0, 0], rand(), 0);
  }
}

function buildScene() {
  const root = [0.12, -2.5, -0.35];
  const F = [
    { c: [-0.52, 0.80, 0.00], a: [-0.72, 0.28, 0.63], L: 1.15 },
    { c: [0.52, 0.18, 0.28], a: [0.30, 0.02, 0.95], L: 1.2 },
    { c: [-0.60, -0.85, 0.12], a: [-0.42, -0.5, 0.75], L: 1.18 },
  ];
  const wilt = { c: [0.78, -0.8, -0.1], a: [0.22, -0.95, 0.2], L: 0.95 };
  const bud = { c: [0.34, 1.2, -0.3], a: [0.25, 0.95, 0.15], L: 0.72 };
  for (const f of [...F, wilt, bud]) {
    const ax = norm(f.a), back = [f.c[0] - ax[0] * 0.7, f.c[1] - ax[1] * 0.7 - 0.3, f.c[2] - ax[2] * 0.7];
    addStem(f.c, back, root, 0.032);
  }
  addLeaf([0.05, 0.75, -0.3], [0.2, 0.9, 0.3], 0.3, 0.9);
  addLeaf([0.1, -0.2, -0.3], [-0.1, 0.9, 0.3], 2.6, 0.85);
  addLeaf([0.2, -0.5, -0.35], [0.5, 0.7, 0.3], 0.0, 0.95);
  addLeaf([0.1, -1.4, -0.3], [-0.5, 0.6, 0.4], 3.3, 0.8);
  addLeaf([0.55, 0.9, -0.4], [0.6, 0.6, 0.2], 0.4, 0.7);
  addBud(bud.c, bud.a, bud.L);
  addLily(wilt.c, wilt.a, wilt.L, { wilt: true, n: 9000 });
  for (const f of F) addLily(f.c, f.a, f.L);

  addTulips();
  addDaisies();

  const bins = new Map(), bh = 0.022;
  surfSamples.forEach((p, i) => { const k = Math.floor(p[1] / bh); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(i); });
  let made = 0, guard = 0;
  while (made < (6000 * Q | 0) && guard++ < 200000) {
    const a = surfSamples[rand() * surfSamples.length | 0];
    const row = bins.get(Math.floor(a[1] / bh) + (rand() * 3 | 0) - 1); if (!row) continue;
    const b = surfSamples[row[rand() * row.length | 0]], dx = Math.abs(a[0] - b[0]);
    if (dx < 0.25 || dx > 1.3) continue;
    const z = Math.min(a[2], b[2]) - rnd(0.2, 0.5), g = rnd(0.3, 0.9);
    const col = [g, g * 0.95, g * 0.93];
    put(CONN, [a[0], a[1], z], col, [0, 0, 0], rand(), 0);
    put(CONN, [b[0], b[1], z], col, [0, 0, 0], rand(), 0);
    made++;
  }
}

const VS = `
attribute vec3 aPos, aCol, aVec; attribute vec2 aSF;
uniform mat3 uR; uniform vec3 uC; uniform vec3 uShift; uniform float uT, uF, uAsp, uPs, uAlpha, uBias, uHair, uSpark, uBloom, uDir, uCamW;
varying vec4 vC;
vec3 flow(vec3 p, float t){
  return vec3(
    sin(p.y*1.9 + t*0.55) + 0.6*sin(p.z*3.1 + p.x*1.3 + t*0.37),
    sin(p.x*2.2 + t*0.47 + 1.7) + 0.6*sin(p.z*2.7 - t*0.41 + p.y*0.9),
    sin(p.x*2.9 + p.y*1.1 + t*0.43) + 0.6*sin(p.y*2.5 - t*0.52));
}
void main(){
  float s = aSF.x, tip = aSF.y;
  vec3 p = aPos;
  if (uSpark > 0.5) p.y = mod(p.y + 2.6 + uT * 0.07 * (0.4 + s), 5.2) - 2.6;
  float unfurl = 1.0, fade = 1.0;
  if (uSpark < 0.5) {   // staggered unfurl: stems rise first, petals and filaments spiral open
    float radial = length(p.xz), heightNorm = clamp((p.y + 2.65) / 4.2, 0.0, 1.0);
    float stagger = clamp(heightNorm * 0.34 + radial * 0.20 + s * 0.16, 0.0, 0.68);
    float b = clamp((uBloom - stagger) / max(0.001, 1.0 - stagger), 0.0, 1.0);
    float inv = 1.0 - b;
    unfurl = 1.0 - inv * inv * inv * (1.0 - 0.38 * sin(b * 3.14159265));
    fade = smoothstep(0.0, 0.35, b);
    vec3 anchor = vec3(0.0, -2.55, -0.20), rel = p - anchor;
    float tw0 = (1.0 - unfurl) * 1.35 * uDir, ct = cos(tw0), st = sin(tw0);
    rel.xz = mat2(ct, -st, st, ct) * rel.xz;
    rel.xz *= mix(0.06, 1.0, unfurl);
    rel.y *= mix(0.14, 1.0, smoothstep(0.0, 0.85, unfurl));
    p = anchor + rel;
  }
  p += 0.045 * flow(p, uT);
  p += 0.012 * flow(p*3.7 + 4.0, uT*1.9);
  p += 0.0035 * vec3(sin(uT*2.3 + s*90.0), cos(uT*2.9 + s*70.0), sin(uT*1.7 + s*50.0));
  vec3 hv = aVec * uHair * (0.7 + 0.5*sin(uT*1.4 + s*40.0));
  hv += length(aVec) * 0.4 * vec3(sin(uT*2.1 + s*61.0), cos(uT*1.7 + s*47.0), sin(uT*1.3 + s*29.0));
  p += tip * hv * unfurl;
  vec3 q = uR * (p - uC);
  float w = uCamW - q.z;
  gl_Position = vec4(q.x*uF/uAsp + uShift.x*w, q.y*uF*uShift.z + uShift.y*w, (-q.z*0.15 - uBias)*w, w);
  gl_PointSize = uPs * (0.35 + 0.65 * unfurl) * uCamW / w;
  float tw = uSpark > 0.5 ? 0.15 + 0.85 * pow(0.5 + 0.5 * sin(uT * 1.7 + s * 60.0), 2.0) : 0.9 + 0.1 * sin(uT * 1.3 + s * 80.0);
  vC = vec4(aCol * (0.45 + 0.55 * fade), uAlpha * tw * fade * (1.0 - 0.45*tip));
}`;
const FS = `precision mediump float; varying vec4 vC; uniform float uRound;
void main(){
  if (uRound > 0.5) {
    vec2 d = gl_PointCoord - 0.5; float r = dot(d, d);
    if (r > 0.25) discard;
    if (uRound > 1.5) { gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(0.25, 0.02, r)); return; }
  }
  gl_FragColor = vC;
}`;
function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
const prog = gl.createProgram();
gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
gl.linkProgram(prog); gl.useProgram(prog);
const loc = {}; for (const n of ['aPos', 'aCol', 'aVec', 'aSF']) loc[n] = gl.getAttribLocation(prog, n);
const U = {}; for (const n of ['uR', 'uC', 'uShift', 'uRound', 'uT', 'uF', 'uAsp', 'uPs', 'uAlpha', 'uBias', 'uHair', 'uSpark', 'uBloom', 'uDir', 'uCamW']) U[n] = gl.getUniformLocation(prog, n);

function up(o, arr) { gl.bindBuffer(gl.ARRAY_BUFFER, o.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); o.n = arr.length / 11; }
const B = { pts: { b: gl.createBuffer(), n: 0 }, hair: { b: gl.createBuffer(), n: 0 }, fil: { b: gl.createBuffer(), n: 0 }, conn: { b: gl.createBuffer(), n: 0 }, spark: { b: gl.createBuffer(), n: 0 } };

// ---------- scene registry ----------
// 'main' (Lilies · Daisies · Tulips) is the signature bouquet; the rest come from bloom-species.js (FULL page only).
const SCENES = {
  main:      { label: 'Lilies \u00b7 Daisies \u00b7 Tulips', camW: 6.0, camY: 0.22, spanY: 2.0,  spanX: 1.8,  build: buildScene },
  lily:      { label: 'Lily',            camW: 6.2, camY: 0.24, spanY: 2.15, spanX: 1.95 },
  rose:      { label: 'Garden Rose',     camW: 7.2, camY: 0.26, spanY: 2.65, spanX: 2.45 },
  spider:    { label: 'Red Spider Lily', camW: 7.6, camY: 0.28, spanY: 2.85, spanX: 2.65 },
  sunflower: { label: 'Sunflower',       camW: 7.4, camY: 0.26, spanY: 2.75, spanX: 2.55 },
  lavender:  { label: 'Lavender',        camW: 7.4, camY: 0.26, spanY: 2.75, spanX: 2.45 },
  hydrangea: { label: 'Hydrangea',       camW: 7.2, camY: 0.26, spanY: 2.65, spanX: 2.45 },
  bouquet:   { label: 'Mixed Bouquet',   camW: 7.8, camY: 0.28, spanY: 2.95, spanX: 2.75 },
};
const SCENE_KEYS = Object.keys(SCENES);
let curKey = 'main';
function applySceneGeometry(key) {
  if (!SCENES[key]) return false;
  if (!SCENES[key].build) {
    const SP = window.BloomSpecies && window.BloomSpecies({ TAU, put, frame, rand, rnd, clamp, smooth, mix3, norm, cross, LIGHT, PTS, HAIR, FIL, CONN, surfSamples, thin: LOW ? 0.7 : 1 });
    if (!SP) return false;
    for (const k in SP) SCENES[k].build = SP[k];
  }
  curKey = key;
  seedRng(); [PTS, HAIR, FIL, CONN, SPARK, surfSamples].forEach(a => { a.length = 0; });
  SCENES[key].build();
  addSparks(1100 * Q | 0);
  up(B.pts, PTS); up(B.hair, HAIR); up(B.fil, FIL); up(B.conn, CONN); up(B.spark, SPARK);
  document.dispatchEvent(new CustomEvent('bloom:scene', { detail: { key, label: SCENES[key].label } }));
  return true;
}
applySceneGeometry('main');

// bloom transition: closing -> swap geometry -> opening -> idle (FULL page unfurls on load)
const bloom = { phase: (FULL || HERO) ? 'opening' : 'idle', progress: (FULL || HERO) ? 0 : 1, pending: null, dir: 1 };
function selectScene(key) {
  if (!SCENES[key] || (key === curKey && !bloom.pending)) return;
  bloom.dir = SCENE_KEYS.indexOf(key) >= SCENE_KEYS.indexOf(curKey) ? 1 : -1;
  bloom.pending = key; bloom.phase = 'closing'; view.tz = 1;
}
function bind(o) {
  gl.bindBuffer(gl.ARRAY_BUFFER, o.b); const S = 44;
  gl.enableVertexAttribArray(loc.aPos); gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, S, 0);
  gl.enableVertexAttribArray(loc.aCol); gl.vertexAttribPointer(loc.aCol, 3, gl.FLOAT, false, S, 12);
  gl.enableVertexAttribArray(loc.aVec); gl.vertexAttribPointer(loc.aVec, 3, gl.FLOAT, false, S, 24);
  gl.enableVertexAttribArray(loc.aSF); gl.vertexAttribPointer(loc.aSF, 2, gl.FLOAT, false, S, 36);
}

let W, H, DPR;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, FULL ? 3 : 2);
  W = cv.clientWidth || innerWidth; H = cv.clientHeight || innerHeight; cv.width = Math.max(2, W * DPR | 0); cv.height = Math.max(2, H * DPR | 0);
  gl.viewport(0, 0, cv.width, cv.height);
}
addEventListener('resize', resize); resize();
if ('ResizeObserver' in window) new ResizeObserver(() => { if (cv.clientWidth) resize(); }).observe(cv);
let onscreen = true;   // pause drawing while the canvas is scrolled away or hidden
if ('IntersectionObserver' in window) new IntersectionObserver(es => { onscreen = es[0].isIntersecting; if (onscreen && pendingResume) { pendingResume = false; last = performance.now(); requestAnimationFrame(frameLoop); } }).observe(cv);

const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('pointermove', e => { mouse.tx = e.clientX / W * 2 - 1; mouse.ty = e.clientY / H * 2 - 1; });
let paused = false, t = 0, last = performance.now();

// Orbit state (FULL mode): yaw/pitch are unbounded, so the bouquet can be turned a
// full 360° sideways AND over the top / underneath, with momentum and zoom.
const view = { yaw: 0, pitch: 0, vy: 0, vp: 0, zoom: 1, tz: 1, drag: false, idle: 0, spin: true, reset: false };
const clampZ = z => Math.max(0.55, Math.min(2.4, z));
if (FULL || HERO) {
  const ptrs = new Map();
  const pinchDist = () => { const a = [...ptrs.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1; };
  let pinch0 = 1;
  cv.style.cursor = 'grab'; cv.style.touchAction = FULL ? 'none' : 'pan-y';
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    view.drag = true; view.idle = 0; view.vy = view.vp = 0; view.reset = false;
    if (ptrs.size === 2) pinch0 = pinchDist();
    cv.style.cursor = 'grabbing'; document.dispatchEvent(new Event('bloom:interact'));
  });
  cv.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (ptrs.size === 1) { const k = 0.0065; view.yaw += dx * k; view.vy = dx * k; if (FULL) { view.pitch += dy * k; view.vp = dy * k; } }
    else if (ptrs.size === 2) { const d = pinchDist(); view.tz = clampZ(view.tz * d / pinch0); pinch0 = d; }
  });
  const end = e => { ptrs.delete(e.pointerId); if (!ptrs.size) { view.drag = false; view.idle = 0; cv.style.cursor = 'grab'; } };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  if (FULL) cv.addEventListener('wheel', e => { e.preventDefault(); view.tz = clampZ(view.tz * Math.exp(-e.deltaY * 0.0012)); view.idle = 0; document.dispatchEvent(new Event('bloom:interact')); }, { passive: false });
  const resetView = () => { view.yaw -= Math.round(view.yaw / TAU) * TAU; view.pitch -= Math.round(view.pitch / TAU) * TAU; view.vy = view.vp = 0; view.tz = 1; view.reset = true; };
  if (FULL) cv.addEventListener('dblclick', resetView);
  if (FULL) addEventListener('keydown', e => {
    const k = 0.035;
    if (e.key === 'ArrowLeft') { view.vy -= k; view.idle = 0; } else if (e.key === 'ArrowRight') { view.vy += k; view.idle = 0; }
    else if (e.key === 'ArrowUp') { view.vp -= k; view.idle = 0; } else if (e.key === 'ArrowDown') { view.vp += k; view.idle = 0; }
    else if (e.key === '+' || e.key === '=') view.tz = clampZ(view.tz * 1.12);
    else if (e.key === '-') view.tz = clampZ(view.tz / 1.12);
    else if (e.key === '0' || e.key === 'Home') resetView();
    else if (e.key >= '1' && e.key <= '8') selectScene(SCENE_KEYS[+e.key - 1]);
    else if (e.key === 'PageDown' || e.key === ']') selectScene(SCENE_KEYS[(SCENE_KEYS.indexOf(bloom.pending || curKey) + 1) % SCENE_KEYS.length]);
    else if (e.key === 'PageUp' || e.key === '[') selectScene(SCENE_KEYS[(SCENE_KEYS.indexOf(bloom.pending || curKey) + SCENE_KEYS.length - 1) % SCENE_KEYS.length]);
  });
  if (FULL) window.bloomView = { select: selectScene, keys: SCENE_KEYS, scenes: SCENES, get current() { return curKey; }, reset: resetView, toggleSpin() { view.spin = !view.spin; return view.spin; }, get spin() { return view.spin; } };
}
addEventListener('keydown', e => { if (e.key === ' ') { paused = !paused; e.preventDefault(); } });

function frameLoop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!paused) t += dt;
  const bdt = Math.min(0.25, (now - (frameLoop.prev || now)) / 1000); frameLoop.prev = now;   // real-time clock so the unfurl finishes even at low fps
  if (bloom.phase === 'closing') {
    bloom.progress = Math.max(0, bloom.progress - bdt / 0.42);
    if (bloom.progress <= 0) { if (bloom.pending) { applySceneGeometry(bloom.pending); bloom.pending = null; } bloom.phase = 'opening'; }
  } else if (bloom.phase === 'opening') {
    bloom.progress = Math.min(1, bloom.progress + bdt / 1.15);
    if (bloom.progress >= 1) bloom.phase = 'idle';
  }
  const meta = SCENES[curKey];
  let ay, ax;
  if (FULL || HERO) {
    if (!view.drag) {
      view.yaw += view.vy; view.pitch += view.vp; view.vy *= 0.94; view.vp *= 0.94;
      view.idle += dt;
      if (view.reset) {
        view.yaw += (0 - view.yaw) * 0.08; view.pitch += (0 - view.pitch) * 0.08;
        if (Math.abs(view.yaw) + Math.abs(view.pitch) < 0.003) { view.yaw = view.pitch = 0; view.reset = false; }
      } else if (view.spin && view.idle > 2.5 && Math.abs(view.vy) < 0.001) {
        view.yaw += dt * (HERO ? 0.12 : 0.22) * Math.min(1, (view.idle - 2.5) / 2);
      }
    }
    view.zoom += (view.tz - view.zoom) * 0.12;
    if (HERO) { mouse.x += (mouse.tx - mouse.x) * 0.05; mouse.y += (mouse.ty - mouse.y) * 0.05; ay = view.yaw + mouse.x * 0.14; ax = Math.sin(t * 0.17 + 1) * 0.04 + mouse.y * 0.12; }
    else { ay = view.yaw; ax = view.pitch; }
  } else {
    mouse.x += (mouse.tx - mouse.x) * 0.05; mouse.y += (mouse.ty - mouse.y) * 0.05;
    ay = Math.sin(t * 0.23) * 0.10 + mouse.x * 0.28; ax = Math.sin(t * 0.17 + 1) * 0.04 + mouse.y * 0.16;
  }
  const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
  const R = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy];
  const asp = cv.width / cv.height;
  gl.depthMask(true);
  gl.clearColor(BG[0], BG[1], BG[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.uniformMatrix3fv(U.uR, false, R);
  gl.uniform3f(U.uC, 0, -meta.camY, 0);
  gl.uniform1f(U.uCamW, meta.camW); gl.uniform1f(U.uBloom, bloom.progress); gl.uniform1f(U.uDir, bloom.dir);
  gl.uniform1f(U.uT, t); gl.uniform1f(U.uAsp, asp);
  // hero: bouquet sits right of the headline on wide screens, above it on tall ones
  let shx = 0, shy = 0, sc = 1;
  if (HERO) { if (asp > 1.15) { shx = 0.36 * Math.min(1, asp / 1.6); sc = 0.9; } else { shy = 0.5; sc = 0.7; } }
  gl.uniform3f(U.uShift, shx, shy, 1);
  gl.uniform1f(U.uF, Math.min(meta.camW / meta.spanY, meta.camW * asp / meta.spanX) * sc * (FULL ? view.zoom : 1));
  gl.uniform1f(U.uPs, Math.max(1.6, Math.min(cv.height, cv.width * 1.2) / 900 * (FULL ? 2.3 : 2.5)));
  gl.uniform1f(U.uHair, 1.0 + 0.45 * Math.sin(t * 0.55));

  gl.disable(gl.BLEND); gl.depthMask(true);
  gl.uniform1f(U.uAlpha, 1); gl.uniform1f(U.uBias, 0); gl.uniform1f(U.uRound, 1);
  bind(B.pts); gl.drawArrays(gl.POINTS, 0, B.pts.n);

  gl.uniform1f(U.uRound, 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  // the thin stem-web is a front-view effect; fade it out as the bouquet turns away
  const facing = FULL ? smooth(0.6, 0.97, cx * cy) : 1;
  gl.uniform1f(U.uAlpha, 0.2 * facing);
  bind(B.conn); gl.drawArrays(gl.LINES, 0, B.conn.n);
  if (B.fil.n > 0) { gl.uniform1f(U.uAlpha, 0.88); gl.uniform1f(U.uBias, 0.002); bind(B.fil); gl.drawArrays(gl.LINES, 0, B.fil.n); }
  gl.uniform1f(U.uAlpha, 0.7); gl.uniform1f(U.uBias, 0.004);
  bind(B.hair); gl.drawArrays(gl.LINES, 0, B.hair.n);
  gl.uniform1f(U.uSpark, 1.0); gl.uniform1f(U.uAlpha, 0.9); gl.uniform1f(U.uBias, 0); gl.uniform1f(U.uRound, 2);
  gl.uniform1f(U.uPs, Math.max(2.4, Math.min(cv.height, cv.width * 1.2) / 900 * 4.2));
  bind(B.spark); gl.drawArrays(gl.POINTS, 0, B.spark.n);
  gl.uniform1f(U.uSpark, 0.0);
  if (!document.hidden && onscreen) requestAnimationFrame(frameLoop); else pendingResume = true;
}
let pendingResume = false;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && pendingResume) { pendingResume = false; last = performance.now(); requestAnimationFrame(frameLoop); }
});
requestAnimationFrame(frameLoop);
} // end initBloom()

// Build the point cloud only once the browser has painted the page, so the heavy
// generation never delays first paint.
if ('requestIdleCallback' in window) requestIdleCallback(initBloom, { timeout: 800 });
else requestAnimationFrame(() => requestAnimationFrame(initBloom));
