// races the computer drivers with no picture: node tools/sim.mjs [speed] [races]
import { harbor } from '../js/track.js'; import { Race } from '../js/race.js'; import { CAST } from '../js/cast.js'; import { rng } from '../js/util.js'; const place = {};
const H = 1 / (+process.env.HZ || 120), c = harbor(), n = 12, sp = process.argv[2] || 'gust', N = +process.argv[3] || 3;
const mix = q => { const R = rng(q + 3), a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
for (let r = 0; r < N; r++) {
  const R = new Race(c, CAST, { speed: sp, seed: 11 + r * 7 + (+process.argv[4] || 0), grid: mix(r + 100 * (+process.argv[4] || 0)) }); const cnt = {}, zt = {};
  let t = 0; while (!R.over && t < 420) { R.step(H); t += H; for (const e of R.ev) { cnt[e.type + (e.by ? ':' + e.by : e.item && e.type === 'use' ? ':' + e.item : '')] = (cnt[e.type + (e.by ? ':' + e.by : e.item && e.type === 'use' ? ':' + e.item : '')] || 0) + 1; if (e.type === 'rescue') console.log('rescue', e.k.i, e.k.path.id, e.k.s.toFixed(0), e.k.d.toFixed(1)); if (e.type === 'wall') zt[e.k.zone.name] = (zt[e.k.zone.name] || 0) + 1; } R.ev.length = 0; for (const k of R.karts) if (![k.s, k.d, k.h, k.v, k.psi].every(isFinite)) { console.log('NaN', k); process.exit(1); } }
  console.log(sp, 'time', t.toFixed(0), R.order.map(k => k.time.toFixed(1)).join(' ')); console.log('laps', R.order[0].laps.map(x => x.toFixed(1)).join()); console.log(JSON.stringify(cnt)); console.log('walls', JSON.stringify(zt)); R.order.forEach((k, i) => { (place[k.who] ||= []).push(i + 1); });
}
console.log('PLACES', JSON.stringify(place));
