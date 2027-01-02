// A leather driving glove closed round the wheel, grown as one smooth shape from rounded fingers, palm, thumb and cuff.
// Hand space: x out from the wheel's middle, y toward the driver, z along the rim toward the thumb; 0 is the middle of the rim. Metres.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), mix = (a, b, t) => a + (b - a) * t, cl = (x, a, b) => Math.min(b, Math.max(a, x));
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
// a tapering round stick
const stick = (p, a, b, r0, r1) => { const ab = sub(b, a), ap = sub(p, a), t = cl(dot(ap, ab) / dot(ab, ab), 0, 1); return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t) - mix(r0, r1, t); };
export const RIM = .155, TUBE = .0145;
// s: size of the hand, arm: direction from the wrist to the elbow in hand space
export function glove(s, arm) {
  const ring = (deg, r, z) => { const a = deg * Math.PI / 180; return [Math.cos(a) * r, -Math.sin(a) * r, z]; }; // 0 outside the rim, 90 its far side, 180 inside
  const W = [.040 * s, .084 * s, -.012 * s], F = [[.0345, .0117, 1.0], [.0118, .0122, 1.06], [-.0113, .0118, 1.0], [-.0335, .0106, .90]].map(([z, r, l], i) => { const q = r * s, R = TUBE + q + .0008, zz = z * s; return { r: q, k: [[(.0335 + (i === 1 ? .002 : 0)) * s, (.018 - (i === 3 ? -.006 : 0)) * s, zz], ring(52, R + .0085 * s, zz * .99), ring(118, R + .0035 * s, zz * .98), ring(180, R + .0012 * s, zz * .97 + .0005), ring(mix(226, 242, l - .2), R + .0006 * s, zz * .955 + .0015)] }; });
  const T = [[.027 * s, .066 * s, .008 * s], [.021 * s, .0385 * s + .004, .030 * s], [.006 * s, TUBE + .0150 * s, .0500 * s], [-.0110 * s, TUBE + .0098 * s, .0640 * s]];
  const A = arm.map(v => v / len(arm)), at = d => [W[0] + A[0] * d, W[1] + A[1] * d, W[2] + A[2] * d];
  const C0 = at(.006 * s), C1 = at(.062 * s);
  const sdf = p0 => { const p = [p0[0] + p0[2] * p0[2] / (2 * RIM), p0[1], p0[2]]; // the rim is a circle, so the hand bends with it
    let palm = 9; F.forEach((f, i) => { const wr = [W[0] + .001 * s, W[1] - .010 * s, W[2] + (F[i].k[0][2] - W[2]) * .42]; palm = smin(palm, stick(p, wr, f.k[0], .0155 * s, .0140 * s), .014 * s); }); palm = smin(palm, stick(p, [.030 * s, .070 * s, .004 * s], [.021 * s, .040 * s, .018 * s], .0165 * s, .0135 * s), .014 * s); palm = smin(palm, stick(p, [.033 * s, .072 * s, -.026 * s], [.026 * s, .034 * s, -.029 * s], .0150 * s, .0115 * s), .014 * s); palm = smin(palm, stick(p, W, at(.03 * s), .0245 * s, .0255 * s), .016 * s);
    let fin = 9; for (const f of F) { let d = stick(p, f.k[0], f.k[1], f.r * 1.10, f.r * 1.03); d = smin(d, stick(p, f.k[1], f.k[2], f.r * 1.03, f.r), .004 * s); d = smin(d, stick(p, f.k[2], f.k[3], f.r, f.r * .96), .004 * s); d = smin(d, stick(p, f.k[3], f.k[4], f.r * .97, f.r * .88), .004 * s); fin = smin(fin, d, .0016 * s); }
    let th = stick(p, T[0], T[1], .0160 * s, .0142 * s); th = smin(th, stick(p, T[1], T[2], .0142 * s, .0130 * s), .006 * s); th = smin(th, stick(p, T[2], T[3], .0130 * s, .0112 * s), .005 * s);
    let d = smin(palm, fin, .0055 * s); d = smin(d, th, .0060 * s);
    // the cuff flares over the end of the sleeve and ends in a rolled hem
    const ab = sub(C1, C0), ap = sub(p, C0), L = len(ab), t = dot(ap, ab) / L, rr = Math.sqrt(Math.max(0, dot(ap, ap) - t * t)), r = mix(.0295, .0435, Math.pow(cl(t / L, 0, 1), 1.25)) * s, body = Math.max(rr - r, -t, t - L), hem = Math.hypot(rr - .0432 * s, t - L) - .0036 * s, strap = Math.max(Math.abs(rr - .0300 * s) - .0022 * s, Math.abs(t - .004 * s) - .0085 * s); d = smin(d, body, .010 * s); d = smin(d, hem, .002 * s); d = smin(d, strap, .0015 * s);
    return Math.max(d, TUBE + .0002 - Math.hypot(p[0], p[1])); };
  // ---- skin the shape with small squares
  const H = .0024 * s, lo = [-.050 * s, -.050 * s, -.085 * s], hi = [.13 * s, .175 * s, .085 * s]; for (let e = 0; e < 3; e++) { const q = at(.085 * s)[e]; lo[e] = Math.min(lo[e], q - .055 * s); hi[e] = Math.max(.05 * s, q + .055 * s, e === 1 ? .1 * s : e === 2 ? .07 * s : .06 * s); }
  const n = lo.map((v, e) => Math.ceil((hi[e] - v) / H) + 1), id = (i, j, k) => (k * n[1] + j) * n[0] + i, V = new Float32Array(n[0] * n[1] * n[2]); for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) V[id(i, j, k)] = sdf([lo[0] + i * H, lo[1] + j * H, lo[2] + k * H]);
  const P = [], I = [], cell = new Int32Array(V.length).fill(-1), E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) { const v = []; let m = 0; for (let q = 0; q < 8; q++) { v[q] = V[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (v[q] < 0) m |= 1 << q; } if (!m || m === 255) continue; let c = 0, x = 0, y = 0, z = 0; for (const [a, b] of E) { if ((v[a] < 0) === (v[b] < 0)) continue; const t = v[a] / (v[a] - v[b]); x += mix(a & 1, b & 1, t); y += mix(a >> 1 & 1, b >> 1 & 1, t); z += mix(a >> 2, b >> 2, t); c++; } cell[id(i, j, k)] = P.length; P.push([lo[0] + (i + x / c) * H, lo[1] + (j + y / c) * H, lo[2] + (k + z / c) * H]); }
  const quad = (a, b, c, d, f) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; f ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) { const a = V[id(i, j, k)] < 0; if (a !== V[id(i + 1, j, k)] < 0) quad(cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)], cell[id(i, j, k)], cell[id(i, j - 1, k)], a); if (a !== V[id(i, j + 1, k)] < 0) quad(cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)], cell[id(i, j, k)], cell[id(i, j, k - 1)], a); if (a !== V[id(i, j, k + 1)] < 0) quad(cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)], cell[id(i, j, k)], cell[id(i - 1, j, k)], a); }
  const grad = p => { const e = .0006, g = [0, 1, 2].map(q => { const a = [...p], b = [...p]; a[q] += e; b[q] -= e; return sdf(a) - sdf(b); }), l = len(g) || 1; return g.map(v => v / l); };
  const N = P.map(p => { for (let q = 0; q < 2; q++) { const g = grad(p), d = sdf(p); for (let e = 0; e < 3; e++) p[e] -= g[e] * d * .8; } return grad(p); });
  // where each bit belongs: how far up the cuff (0 hand, 1 hem)
  const ab = sub(C1, C0), L2 = dot(ab, ab), cuff = P.map(p => dot(sub(p, C0), ab) / L2);
  return { P, N, I, cuff, W, knuckles: F.map(f => f.k[0]) };
}
