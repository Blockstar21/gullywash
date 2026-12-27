// The shape of a course: a ribbon through space that can climb walls and hang upside down.
// Everything that races lives in the ribbon's own coordinates: s along it, d across it (right is +), h off it.
// No graphics in here, so the racing can be tested without a screen.
import { clamp, lerp, smooth } from './util.js';

const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
};
export { V };

// One stretch of road, resampled so that array index = metres along it.
export class Path {
  constructor(id, knots, closed) {
    this.id = id; this.closed = closed;
    // smooth curve through the knots (centripetal), then even one-metre steps
    const n = knots.length, at = i => closed ? knots[(i + n) % n] : knots[clamp(i, 0, n - 1)], raw = [];
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const K = [at(i - 1), at(i), at(i + 1), at(i + 2)], P = K.map(k => k.p.slice());
      if (!closed && i === 0) P[0] = V.sub(V.mul(P[1], 2), P[2]); if (!closed && i === segs - 1) P[3] = V.sub(V.mul(P[2], 2), P[1]);
      const t = [0]; for (let q = 1; q < 4; q++) t[q] = t[q - 1] + Math.max(1e-3, Math.sqrt(V.len(V.sub(P[q], P[q - 1]))));
      const steps = Math.max(8, Math.ceil(V.len(V.sub(P[2], P[1])) * 3));
      for (let k = 0; k < steps; k++) {
        const u = lerp(t[1], t[2], k / steps), L = (a, b, ta, tb) => a.map((v, q) => (v * (tb - u) + b[q] * (u - ta)) / (tb - ta));
        const A1 = L(P[0], P[1], t[0], t[1]), A2 = L(P[1], P[2], t[1], t[2]), A3 = L(P[2], P[3], t[2], t[3]);
        const B1 = L(A1, A2, t[0], t[2]), B2 = L(A2, A3, t[1], t[3]), p = L(B1, B2, t[1], t[2]), f = k / steps, e = f * f * (3 - 2 * f);
        raw.push({ p, up: V.norm(K[1].up.map((v, q) => lerp(v, K[2].up[q], K[1].spin || K[2].spin ? f : e))), w: lerp(K[1].w, K[2].w, e), l: lerp(K[1].l, K[2].l, e), r: lerp(K[1].r, K[2].r, e), k: i });
      }
    }
    if (!closed) { const k = knots[n - 1]; raw.push({ p: k.p, up: k.up, w: k.w, l: k.l, r: k.r, k: n - 1 }); } else raw.push(raw[0]);
    const cum = [0]; for (let i = 1; i < raw.length; i++) cum[i] = cum[i - 1] + V.len(V.sub(raw[i].p, raw[i - 1].p));
    const total = cum[cum.length - 1], N = Math.round(total), step = total / N; this.len = total; this.n = N; this.step = step;
    const M = closed ? N : N + 1; this.m = M; const P = this.P = new Float32Array(M * 3), U = [], T = this.T = new Float32Array(M * 3), Nn = this.N = new Float32Array(M * 3), B = this.B = new Float32Array(M * 3);
    this.w = new Float32Array(M); this.l = new Float32Array(M); this.r = new Float32Array(M); this.knotS = new Float32Array(n);
    let j = 0, lastK = -1;
    for (let i = 0; i < M; i++) {
      const s = i * step; while (j < raw.length - 2 && cum[j + 1] < s) j++;
      const f = clamp((s - cum[j]) / (cum[j + 1] - cum[j] || 1), 0, 1), a = raw[j], b = raw[j + 1];
      for (let q = 0; q < 3; q++) P[i * 3 + q] = lerp(a.p[q], b.p[q], f);
      U.push(V.norm(a.up.map((v, q) => lerp(v, b.up[q], f)))); this.w[i] = lerp(a.w, b.w, f); this.l[i] = lerp(a.l, b.l, f); this.r[i] = lerp(a.r, b.r, f);
    }
    for (let i = 0; i < raw.length; i++) if (raw[i].k !== lastK) { lastK = raw[i].k; this.knotS[lastK] = cum[i]; }
    const g = (A, i) => { const k = (closed ? (i + M) % M : clamp(i, 0, M - 1)) * 3; return [A[k], A[k + 1], A[k + 2]]; }, put = (A, i, v) => { A[i * 3] = v[0]; A[i * 3 + 1] = v[1]; A[i * 3 + 2] = v[2]; };
    for (let i = 0; i < M; i++) { const t = V.norm(V.sub(g(P, i + 2), g(P, i - 2))); put(T, i, t); }
    for (let i = 0; i < M; i++) { const t = g(T, i); let u = U[i]; u = V.norm(V.sub(u, V.mul(t, V.dot(u, t)))); put(Nn, i, u); put(B, i, V.norm(V.cross(t, u))); }
    // how hard the road bends: kb to the right, kn upward off its own surface
    this.kb = new Float32Array(M); this.kn = new Float32Array(M);
    for (let i = 0; i < M; i++) { const dt = V.mul(V.sub(g(T, i + 3), g(T, i - 3)), 1 / (6 * step)); this.kb[i] = V.dot(dt, g(B, i)); this.kn[i] = V.dot(dt, g(Nn, i)); }
    for (const A of [this.kb, this.kn]) { const c = Float32Array.from(A); for (let i = 0; i < M; i++) { let v = 0; for (let q = -4; q <= 4; q++) v += c[closed ? (i + q + M) % M : clamp(i + q, 0, M - 1)]; A[i] = v / 9; } }
  }
  wrap(s) { return this.closed ? ((s % this.len) + this.len) % this.len : clamp(s, 0, this.len); }
  // everything about the road at s, written into o
  at(s, o = {}) {
    const x = this.wrap(s) / this.step, i = Math.min(this.m - 1, Math.floor(x)), j = this.closed ? (i + 1) % this.m : Math.min(this.m - 1, i + 1), f = x - i;
    const L = (A, k) => (o[k] ||= [0, 0, 0], o[k][0] = lerp(A[i * 3], A[j * 3], f), o[k][1] = lerp(A[i * 3 + 1], A[j * 3 + 1], f), o[k][2] = lerp(A[i * 3 + 2], A[j * 3 + 2], f));
    L(this.P, 'p'); L(this.T, 't'); L(this.N, 'n'); L(this.B, 'b');
    o.w = lerp(this.w[i], this.w[j], f); o.l = lerp(this.l[i], this.l[j], f); o.r = lerp(this.r[i], this.r[j], f); o.kb = lerp(this.kb[i], this.kb[j], f); o.kn = lerp(this.kn[i], this.kn[j], f); return o;
  }
  point(s, d, h, out = [0, 0, 0]) { const o = this.at(s, this._o ||= {}); for (let q = 0; q < 3; q++) out[q] = o.p[q] + o.b[q] * d + o.n[q] * h; return out; }
  // where a world point sits on this road, searching near a first guess
  project(p, guess, span = 40) {
    let best = 1e18, bs = guess; const o = this._o ||= {};
    for (let q = -span; q <= span; q += 2) { const s = guess + q; if (!this.closed && (s < 0 || s > this.len)) continue; this.at(s, o); const e = V.sub(p, o.p), dd = V.dot(e, e); if (dd < best) { best = dd; bs = s; } }
    for (let it = 0; it < 4; it++) { this.at(bs, o); bs += V.dot(V.sub(p, o.p), o.t); }
    bs = this.wrap(bs); this.at(bs, o); const e = V.sub(p, o.p); return { s: bs, d: V.dot(e, o.b), h: V.dot(e, o.n) };
  }
}

// ---------------------------------------------------------------- Hollow Rock Harbor
const UP = [0, 1, 0];
// a road knot: place, lean (positive leans into a right-hander), half width, room to the left and right wall
const K = (x, y, z, o = {}) => ({ p: [x, y, z], bank: o.bank || 0, w: o.w ?? 6.6, l: o.l ?? 9.5, r: o.r ?? 9.5, tag: o.tag, up: UP, wide: o });
export const CAVE = { x0: 64, x1: -156, z: -292, floor: 18, R: 14, get y() { return this.floor + this.R; } };
function caveKnots() { // once round the inside of the rock: right wall, roof, left wall, floor
  const a = [], N = 30; for (let i = 0; i <= N; i++) {
    const t = i / N, f = t * t * t * (t * (t * 6 - 15) + 10), phi = Math.PI * 2 * lerp(f, t, .35), x = lerp(CAVE.x0, CAVE.x1, t), c = Math.cos(phi), s = Math.sin(phi);
    // travelling toward -x, right is -z
    a.push({ p: [x, CAVE.y - c * CAVE.R, CAVE.z - s * CAVE.R], up: [0, c, s], w: 5.6, l: 6.2, r: 6.2, spin: true, tag: i === 0 ? 'caveIn' : i === N ? 'caveOut' : undefined });
  } return a;
}
export function harbor() {
  const kn = [
    K(-70, 3.2, 0, { w: 7, l: 8.6, r: 8.6 }), K(-20, 3.2, 0, { w: 7.4, l: 8.6, r: 8.6 }), K(40, 3.2, 0, { w: 7.4, l: 8.6, r: 8.6 }), K(100, 3.2, 0, { w: 7.2, l: 8.6, r: 8.6 }),
    K(146, 3.3, -8, { w: 7, l: 8.8, r: 9.5, bank: -.08, tag: 'square' }), K(178, 3.8, -40, { w: 7, bank: -.12 }), K(186, 4.8, -86, { w: 6.8, l: 11, r: 11, tag: 'oaks' }), K(168, 6.4, -130, { l: 11, r: 11, bank: -.08 }), K(150, 8.4, -168, { l: 11, r: 11, bank: .06 }),
    K(160, 10.4, -208, { l: 11, r: 11, bank: .1 }), K(172, 12.6, -246, { l: 11, r: 11, bank: -.1 }), K(148, 15.4, -284, { l: 10, r: 10, bank: -.13 }), K(104, 17.4, -293, { w: 6.4, l: 8, r: 8, tag: 'mouth' }),
    ...caveKnots(),
    K(-192, 18.8, -288, { w: 6.4, l: 8.5, r: 8.5 }), K(-232, 21.5, -262, { l: 10, r: 9, bank: -.14, tag: 'light' }), K(-250, 25.5, -218, { l: 10, r: 9, bank: -.08 }), K(-250, 29.5, -176, { w: 6.6, l: 8, r: 8 }), K(-247, 31.5, -148, { w: 6.6, l: 7.4, r: 7.4 }), K(-245, 35.8, -128, { w: 6.6, l: 7.4, r: 7.4, tag: 'lip' }),
    K(-241, 38.6, -96, { w: 14, l: 22, r: 22 }), K(-236, 33, -44, { w: 16, l: 24, r: 24 }), K(-231, 21, 8, { w: 16, l: 24, r: 24 }), K(-226, 7.6, 58, { w: 12, l: 17, r: 17 }), K(-222, .9, 90, { w: 8, l: 11, r: 11, tag: 'touch' }),
    K(-216, -2.6, 118, { w: 7, l: 11, r: 11 }), K(-198, -8.2, 152, { w: 6.8, l: 11, r: 11, bank: -.08 }), K(-160, -13, 182, { l: 11, r: 11, bank: -.1 }), K(-104, -15.4, 192, { l: 11, r: 11, tag: 'wreck' }), K(-44, -15.8, 186, { l: 11, r: 11 }), K(12, -15, 190, { l: 11, r: 11 }),
    K(62, -13.4, 172, { l: 11, r: 11, bank: -.12 }), K(82, -11.4, 132, { l: 11, r: 11, bank: -.14 }), K(56, -9.2, 96, { l: 11, r: 11, bank: -.14 }), K(6, -7, 82, { l: 11, r: 11 }), K(-54, -3.4, 78, { l: 11, r: 11 }), K(-100, .2, 74, { l: 11, r: 11, tag: 'shore' }),
    K(-146, 2.6, 62, { l: 12, r: 11, bank: .12 }), K(-160, 3.2, 30, { l: 12, r: 10, bank: .16 }), K(-138, 3.4, 4, { l: 11, r: 9.5, bank: .1 }), K(-104, 3.2, 0, { w: 6.8, l: 9, r: 9 })
  ];
  // lean each knot about its own direction of travel
  const lean = (kn, closed) => kn.forEach((k, i) => { if (k.spin || !k.bank) return; const a = kn[(i - 1 + kn.length) % kn.length].p, b = kn[(i + 1) % kn.length].p, t = V.norm(V.sub(b, a)), r = V.norm(V.cross(t, UP)); k.up = V.norm(V.add(V.mul(UP, Math.cos(k.bank)), V.mul(r, Math.sin(k.bank)))); });
  lean(kn);
  const main = new Path('main', kn, true), tag = {}; kn.forEach((k, i) => { if (k.tag) tag[k.tag] = main.knotS[i]; });
  // the low road straight through the rock, for anyone who would rather stay the right way up
  const lk = []; { const N = 12; for (let i = 0; i <= N; i++) { const t = i / N, x = lerp(CAVE.x0 + 18, CAVE.x1 - 14, t), side = 4.2 * smooth(.02, .16, t) * (1 - smooth(.3, .7, t)) - 4.2 * smooth(.3, .7, t) * (1 - smooth(.84, .98, t)), wob = Math.sin(t * Math.PI * 3) * 1.1 * smooth(.2, .35, t) * (1 - smooth(.65, .8, t));
    const near = main.project([x, CAVE.floor, CAVE.z], x > -40 ? tag.caveIn : tag.caveOut, 40), o = main.at(near.s); const ends = i === 0 || i === N; lk.push({ p: ends ? main.point(near.s, i === 0 ? -3.4 : 3.4, 0).slice() : [x, CAVE.floor - .12 + Math.abs(Math.sin(t * 9)) * .12, CAVE.z + side + wob + (i === 1 ? .6 : 0)], up: UP, w: 3.9, l: 5, r: 5 }); void o; } }
  const low = new Path('low', lk, false);
  // the marsh boards: a narrow cut through the trees, slow unless you bring a boost
  const cut = new Path('cut', (() => { const a = main.project([184, 4.6, -78], tag.oaks, 60), b = main.project([172, 14, -262], tag.oaks + 190, 90), A = main.point(a.s, 4.8, 0).slice(), Bp = main.point(b.s, 4.6, 0).slice();
    const mid = [[181, 5.3, -112], [187, 6.4, -146], [193, 8, -182], [194, 10.2, -218], [187, 12.4, -246]]; return [{ p: A }, ...mid.map(p => ({ p })), { p: Bp }].map((k, i, all) => ({ p: k.p, up: UP, w: 2.7, l: 3.1, r: 3.1 })); })(), false);
  const forks = [
    { path: low, from: tag.caveIn - 16, side: -1, edge: 2, note: 'low' },
    { path: cut, from: 0, side: 1, edge: 3.4, note: 'cut' }
  ];
  for (const f of forks) { const a = f.path.at(0).p.slice(), b = f.path.at(f.path.len).p.slice(); f.from = main.project(a, f === forks[0] ? tag.caveIn : tag.oaks, 80).s; f.to = main.project(b, f === forks[0] ? tag.caveOut : tag.oaks + 190, 90).s; f.d0 = main.project(a, f.from, 6).d; f.path.fork = f; }
  // which kind of ground is underfoot, by distance along the lap
  const S = tag, L = main.len;
  const zones = [
    { from: S.shore + 40, to: L, kind: 'planks', name: 'Fishhook Beach' }, { from: 0, to: S.square + 20, kind: 'brick', name: 'Front Street' }, { from: S.square + 20, to: S.mouth - 6, kind: 'shell', name: 'The Oaks' }, { from: S.mouth - 6, to: S.caveIn, kind: 'stone', name: 'Hollow Rock' },
    { from: S.caveIn, to: S.caveOut, kind: 'copper', name: 'Hollow Rock', grip: true }, { from: S.caveOut, to: S.lip - 34, kind: 'stone', name: 'Lamp Hill' }, { from: S.lip - 34, to: S.lip, kind: 'planks', name: 'The Leap' },
    { from: S.lip, to: S.touch - 14, kind: 'air', name: 'The Leap', glide: true }, { from: S.touch - 14, to: S.touch + 22, kind: 'sand', name: 'The Bar' }, { from: S.touch + 22, to: S.shore + 40, kind: 'seabed', name: 'Below the Boats' }
  ];
  const zone = s => { s = main.wrap(s); for (const z of zones) if (s >= z.from && s < z.to) return z; return zones[1]; };
  // pads that push, floats that hold an item, sand dollars, and the marks a racer is put back on
  const pads = [], floats = [], coins = [], pad = (s, d, path = main) => pads.push({ path, s: path.wrap(s), d, w: 1.9, l: 4.4 });
  pad(S.square - 62, 3.4); pad(S.square - 62, -3.4);
  const cl = S.caveOut - S.caveIn; for (const f of [.2, .42, .62, .82]) pad(S.caveIn + cl * f, f === .42 ? -2.6 : f === .62 ? 2.6 : 0);
  pad(S.lip - 26, -2.6); pad(S.lip - 26, 2.6); pad(S.wreck + 26, 0); pad(S.shore + 8, 0); pad(cut.len * .5, 0, cut); pad(low.len * .55, 0, low);
  const row = (s, ds, path = main) => ds.forEach((d, i) => floats.push({ path, s: path.wrap(s), d, id: floats.length }));
  row(96, [-5, -1.7, 1.7, 5]); row(S.oaks + 62, [-4.6, -1.5, 1.5, 4.6]); row(S.caveIn + cl * .5, [-3.8, 0, 3.8]); row(S.light + 20, [-4.6, -1.5, 1.5, 4.6]); row(S.wreck - 20, [-4.6, -1.5, 1.5, 4.6]); row(S.shore - 60, [-4.6, -1.5, 1.5, 4.6]); row(low.len * .36, [-1.6, 1.6], low); row(104, [-3.3, 0, 3.3]); row(S.oaks + 70, [-3, 0, 3]); row(S.wreck - 12, [-3, 0, 3]); row(S.shore - 52, [-3, 0, 3]);
  // little wedges to jump off
  const ramps = [], ramp = (s, d, w = 3, l = 5, up = 1.05, path = main) => ramps.push({ path, s: path.wrap(s), d, w, l, up });
  ramp(S.oaks + 128, -1, 5.2, 5, 1.0); ramp(S.wreck + 96, 0, 4, 5, 1.2); ramp(S.wreck + 250, 2.6, 3, 5, 1.1); ramp(S.shore + 92, 3.4, 3, 5, 1.0); ramp(cut.len * .72, 0, 2.6, 4, .8, cut);
  const trail = (s, n, d0, d1, gap = 5, path = main, h = 0) => { for (let i = 0; i < n; i++) coins.push({ path, s: path.wrap(s + i * gap), d: lerp(d0, d1, n > 1 ? i / (n - 1) : 0), h, id: coins.length }); };
  trail(22, 5, -4, -4); trail(S.square + 4, 6, -4.6, -4.2); trail(S.oaks + 20, 5, -4.4, -4.8); trail(S.oaks + 100, 5, 4.6, 4.2); trail(S.caveIn + cl * .26, 6, 3.4, -3.4); trail(S.caveIn + cl * .68, 5, -3, 3); trail(S.light - 6, 5, -4, -4.4);
  trail(S.lip + 34, 4, -9, -5, 9, main, 2.4); trail(S.lip + 34, 4, 9, 5, 9, main, 2.4); trail(S.lip + 100, 5, 0, 0, 8, main, 1.5); trail(S.wreck - 60, 5, -4, -4.6); trail(S.wreck + 50, 6, 3, -3); trail(S.wreck + 190, 6, -4.4, -4.6); trail(S.shore + 50, 5, 4.4, 4.8); trail(low.len * .16, 5, 0, 0, 5, low); trail(low.len * .7, 5, 0, 0, 5, low); trail(12, 5, 0, 0, 6, cut);
  return new Course({ id: 'harbor', name: 'Hollow Rock Harbor', main, low, cut, forks, zones, zone, tag: S, pads, ramps, floats, coins, sea: 0, laps: 3 });
}

export class Course {
  constructor(o) { Object.assign(this, o); this.len = this.main.len; this.line(); }
  // progress along the lap for a spot on any road
  lapS(path, s) { return path === this.main ? s : (() => { const f = path.fork; let span = f.to - f.from; if (span < 0) span += this.len; return this.main.wrap(f.from + span * (s / path.len)); })(); }
  // a quick line round the lap: hug the inside of each bend, swing wide before and after
  line() { const M = this.main.m, m = this.main, a = new Float32Array(M); for (let i = 0; i < M; i++) a[i] = clamp(m.kb[i] * 260, -1, 1) * Math.max(0, m.w[i] - 1.8);
    let b = a; for (let pass = 0; pass < 3; pass++) { const c = new Float32Array(M); let sum = 0, R = 14; for (let q = -R; q <= R; q++) sum += b[(q + M) % M]; for (let i = 0; i < M; i++) { c[i] = sum / (2 * R + 1); sum += b[(i + R + 1) % M] - b[(i - R + M) % M]; } b = c; } this.best = b; }
  lineAt(s) { return this.best[Math.floor(this.main.wrap(s) / this.main.step) % this.main.m]; }
}
export const COURSES = { harbor };
