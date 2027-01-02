// node tools/bake-karts.mjs   writes assets/karts/<style>.json
import fs from 'fs'; import { sculpt, META, DIM, PART } from './kartgeo.mjs'; import { shade, thin, pack } from './pack.mjs';
fs.mkdirSync('assets/karts', { recursive: true });
for (const st of process.argv.slice(2).length ? process.argv.slice(2) : ['skiff', 'dart', 'tug']) {
  const M = sculpt(st), part = i => Math.round(M.m[i * 4 + 3] * 255), kind = i => Math.round(M.m[i * 4 + 2] * 255);
  // the wing is folded away most of the time, so it does not shade the kart
  const body = { p: M.p, n: M.n, ix: M.ix.filter((_, q) => part(M.ix[q - q % 3]) !== PART.wing) }, ao = shade(body, .022, .45, 0); for (let i = 0; i < ao.length; i++) M.c[i * 4 + 3] = part(i) === PART.wing ? 1 : ao[i];
  const full = thin(M, i => M.g[i], 26000), mid = thin(M, i => part(i) * 100 + kind(i), 5200, true), far = thin(M, i => (part(i) > 4 ? 9 : part(i)) * 100 + kind(i), 1500, true);
  const r = pack([full, mid, far], { p: [M.p, 3, 'i16', 2.4], n: [M.n, 3, 'i8', 1], c: [M.c, 4, 'u8', 1], m: [M.m, 4, 'u8', 1], uv: [M.uv, 2, 'i16', 24] }); r.meta = { ...META[st], dim: DIM };
  fs.writeFileSync(`assets/karts/${st}.json`, JSON.stringify(r)); console.log(st, M.ix.length / 3, r.lods.map(l => l.n + '/' + l.tris).join(' '), (r.b64.length / 1e6).toFixed(2) + 'MB');
}
