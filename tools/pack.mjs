// shared by the bakers: soft self-shade, triangle thinning, and packing into small typed arrays
import { MeshoptSimplifier as SIM } from 'meshoptimizer';
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
await SIM.ready;
export function shade(M, G = .025, reach = .4, floor = null, dirs = 44) { // M: {p,n} arrays; returns 0..1 per corner
  const n = M.p.length / 3, occ = new Set(), key = (x, y, z) => (Math.floor(x / G) + 2000) * 16777216 + (Math.floor(y / G) + 2000) * 4096 + Math.floor(z / G) + 2000;
  // fill triangles, not only corners, so big smooth panels still block the sky
  const p = M.p, ix = M.ix; for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, L = Math.max(Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]), Math.hypot(p[a] - p[c], p[a + 1] - p[c + 1], p[a + 2] - p[c + 2]), Math.hypot(p[c] - p[b], p[c + 1] - p[b + 1], p[c + 2] - p[b + 2])), N = Math.min(60, Math.ceil(L / G)); for (let u = 0; u <= N; u++) for (let v = 0; v <= N - u; v++) { const s = u / N, t = v / N, w = 1 - s - t; occ.add(key(p[a] * w + p[b] * s + p[c] * t, p[a + 1] * w + p[b + 1] * s + p[c + 1] * t, p[a + 2] * w + p[b + 2] * s + p[c + 2] * t)); } }
  const D = []; for (let i = 0; i < dirs; i++) { const y = 1 - (i + .5) / (dirs / 2), r = Math.sqrt(1 - y * y), a = i * 2.39996; D.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  const out = new Float32Array(n); for (let i = 0; i < n; i++) { let hit = 0, tot = 0; const q = [M.n[i * 3], M.n[i * 3 + 1], M.n[i * 3 + 2]], o = [p[i * 3] + q[0] * G * 1.1, p[i * 3 + 1] + q[1] * G * 1.1, p[i * 3 + 2] + q[2] * G * 1.1]; for (const d of D) { const c = d[0] * q[0] + d[1] * q[1] + d[2] * q[2]; if (c < .12) continue; tot += c; for (let t = G * 1.8; t < reach; t += G * .9) { const y = o[1] + d[1] * t; if ((floor !== null && y < floor) || occ.has(key(o[0] + d[0] * t, y, o[2] + d[2] * t))) { hit += c * (1 - t / reach * .75); break; } } } out[i] = clamp(1 - hit / Math.max(tot, .01), .06, 1); } return out;
}
// thin a list of triangles, grouped so different surfaces never run into each other
export function thin(M, groupOf, budget, sloppy = false) {
  const P = new Float32Array(M.p), N = M.p.length / 3, by = new Map(); for (let i = 0; i < M.ix.length; i += 3) { const g = groupOf(M.ix[i]); if (!by.has(g)) by.set(g, []); by.get(g).push(M.ix[i], M.ix[i + 1], M.ix[i + 2]); }
  const total = M.ix.length / 3, k = Math.min(1, budget / total), out = [], at = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) at[i] = M.n[i];
  for (const l of by.values()) { const src = new Uint32Array(l), want = Math.max(4, Math.floor(l.length / 3 * k)) * 3; if (want >= src.length) { out.push(...src); continue; } let [r] = SIM.simplifyWithAttributes(src, P, 3, at, 3, [.35, .35, .35], null, want, sloppy ? .6 : .05, []); if (sloppy && r.length > want * 1.4 && src.length > 60) { const q = SIM.simplifySloppy(src, P, 3, null, want, 1)[0]; if (q.length) r = q; } for (const x of r) out.push(x); } return out;
}
// arrays described as {name: [source, itemSize, type, scale]}
export function pack(lods, spec) {
  const T = { i16: Int16Array, i8: Int8Array, u8: Uint8Array, u16: Uint16Array, u32: Uint32Array }, chunks = []; let off = 0; const put = a => { off = (off + 3) & ~3; const at = off; chunks.push([at, a]); off += a.byteLength; return at; };
  const L = lods.map(ix => { const map = new Map(), ord = [], I = []; for (const i of ix) { let j = map.get(i); if (j === undefined) { j = ord.length; map.set(i, j); ord.push(i); } I.push(j); } const a = {}; for (const [n, [src, sz, ty, sc]] of Object.entries(spec)) { const pad = ty === 'i16' && sz === 3 ? 4 : ty.endsWith('8') ? Math.ceil(sz / 4) * 4 : sz, A = new T[ty](ord.length * pad), hi = ty === 'i16' ? 32767 : ty === 'i8' ? 127 : 255; ord.forEach((i, j) => { for (let q = 0; q < sz; q++) A[j * pad + q] = Math.round(clamp(src[i * sz + q] / sc, ty[0] === 'u' ? 0 : -1, 1) * hi); }); a[n] = [put(A), A.length, ty, pad, sc]; } const X = ord.length > 65535 ? new Uint32Array(I) : new Uint16Array(I); a.I = [put(X), X.length, ord.length > 65535 ? 'u32' : 'u16']; return { n: ord.length, tris: I.length / 3, a }; });
  const buf = Buffer.alloc(off); for (const [o, a] of chunks) Buffer.from(a.buffer, a.byteOffset, a.byteLength).copy(buf, o); return { lods: L, b64: buf.toString('base64') };
}
