// One race: karts, drifting, items, computer drivers, laps and places. No graphics here.
import { clamp, lerp, damp, smooth, rng, wrapPi } from './util.js';
import { V } from './track.js';

export const SPEEDS = { breeze: { top: 28.5, ai: .93, name: 'Breeze', note: 'Slower, good for learning' }, gust: { top: 33, ai: .97, name: 'Gust', note: 'Quick, with room for mistakes' }, gale: { top: 38, ai: 1.0, name: 'Gale', note: 'Fast and crowded' } };
export const ITEMS = {
  sauce: { name: 'Hot Sauce', say: 'A burst of speed' }, sauce3: { name: 'Three Hot Sauces', say: 'Three bursts of speed' }, stone: { name: 'Skipping Stone', say: 'Skips down the road and off the rails' },
  pelican: { name: 'Pelican', say: 'Goes after the kart ahead' }, pot: { name: 'Crab Pot', say: 'Drop it behind, or lob it ahead' }, ring: { name: 'Life Ring', say: 'Takes one hit for you' },
  squall: { name: 'Squall', say: 'Rains on everyone ahead' }, spout: { name: 'Waterspout', say: 'Ride it up through the pack' }
};
// chances by place: [front, middle, back]
const ODDS = { pot: [34, 14, 0], ring: [34, 14, 4], stone: [26, 24, 8], sauce: [6, 24, 18], pelican: [0, 18, 18], sauce3: [0, 5, 26], squall: [0, 1, 8], spout: [0, 0, 18] };
export const TIER = [0, .85, 1.75, 2.9], PUSH = [0, .75, 1.35, 2.1];
const G = 27;

export class Kart {
  constructor(i, who, stats) { this.i = i; this.who = who; this.stats = stats; this.in = { steer: 0, gas: 0, brake: 0, drift: false, item: false, back: false, pitch: 0, aim: null }; this.reset(); }
  reset() { Object.assign(this, { path: null, s: 0, d: 0, h: 0, vh: 0, v: 0, psi: 0, yaw: 0, slip: 0, dir: 0, charge: 0, tier: 0, hop: 0, boost: 0, boostK: 0, air: false, airT: 0, glide: false, trick: 0, tricked: false, spin: 0, spinT: 0, spinDir: 1, safe: 0, coins: 0, item: null, itemN: 0, roll: 0, rollTo: null, ring: 0, wet: 0, spout: 0, lap: -1, lapS: 0, prog: 0, place: 1, done: false, time: 0, laps: [], lapT: 0, stuck: 0, off: false, wall: 0, zone: null, steer: 0, gate: 0, squash: 0, look: 0, wrong: 0, face: 'calm', faceT: 0, launch: 0, tumble: 0, hitBy: null, sub: false, warn: 0, skill: 1, brain: null, rescue: 0 }); }
}

export class Race {
  constructor(course, drivers, opt = {}) {
    this.c = course; this.opt = opt; this.cls = SPEEDS[opt.speed || 'gust']; this.top = this.cls.top; this.R = rng(opt.seed || 7); this.t = -4; this.phase = 'grid'; this.ev = []; this.ents = []; this.laps = opt.laps || course.laps; this.nid = 1; this.order = []; this.over = false;
    this.karts = drivers.map((w, i) => new Kart(i, w.id, w.stats)); this.floats = course.floats.map(f => ({ ...f, gone: 0 })); this.coins = course.coins.map(f => ({ ...f, gone: 0 }));
    const n = this.karts.length, slot = opt.grid || this.karts.map((_, i) => i);
    this.karts.forEach((k, i) => { const g = slot[i]; k.path = course.main; k.s = course.len - 7 - g * 3.6; k.d = g % 2 ? 2.9 : -2.9; k.place = g + 1; k.lapS = k.s; k.prog = k.s - course.len; k.zone = course.zone(k.s); k.brain = i === opt.me ? null : this.mind(i, n, g); });
    this.me = opt.me ?? -1; this.o = {}; this.o2 = {}; this.rank();
  }
  emit(type, k, x = {}) { this.ev.push({ type, k, ...x }); }
  mind(i, n, g) { const r = this.R; return { skill: lerp(.945, 1.012, r()) * this.cls.ai, wander: r() * 9, lane: (r() - .5) * 3.4, nerve: r(), think: 1 + r() * 2, low: r() < .2, cut: r() < .4, go: r() * .35, tx: 0, hold: 0 }; }
  world(k, up = 0, out) { return k.path.point(k.s, k.d, k.h + up, out); }

  step(dt) { // fixed small steps keep fast karts honest
    this.t += dt; if (this.phase === 'grid') { for (const k of this.karts) { if (k.brain && this.t > -k.brain.go - .55) k.in.gas = 1; if (k.in.gas > .5) k.launch += dt; else k.launch = 0; } if (this.t >= 0) { this.phase = 'run'; this.emit('go'); for (const k of this.karts) { if (k.launch > .12 && k.launch < 1.05) { this.push(k, (k.launch < .75 ? 1.1 : .6) * (k.who === 'juniper' ? 1.6 : 1), .3); this.emit('launch', k); } else if (k.launch >= 1.6) { k.spin = .7; k.spinT = .7; this.emit('stall', k); } } } }
    else if (this.phase === 'run') { for (const k of this.karts) if (!k.done) { k.time = this.t; k.lapT += dt; } }
    for (const k of this.karts) { if (k.brain || k.done || k.spout > 0) this.drive(k, dt); this.move(k, dt); }
    this.touch(dt); this.things(dt); this.rank();
  }
  // ------------------------------------------------ the feel of the kart
  push(k, t, extra = .3) { t *= 1 + k.stats.accel * .045; k.boost = Math.max(k.boost, t); k.boostK = Math.max(k.boostK, extra); this.emit('boost', k, { t }); }
  ground(path, s, d) { let g = 0; for (const r of this.c.ramps) { if (r.path !== path) continue; let x = s - r.s; if (path.closed) x = x < -path.len / 2 ? x + path.len : x > path.len / 2 ? x - path.len : x; if (x >= 0 && x <= r.l && Math.abs(d - r.d) < r.w / 2 + .5) g = Math.max(g, r.up * Math.pow(x / r.l, 1.35)); } return g; }
  move(k, dt) {
    const I = k.in, P = k.path, o = P.at(k.s, this.o), Z = k.zone, run = this.phase === 'run', st = k.stats, grip = Z.grip && P === this.c.main, sea = k.sub;
    k.steer = damp(k.steer, clamp(I.steer, -1, 1), 11, dt); const spun = k.spin > 0;
    for (const q of ['boost', 'safe', 'ring', 'wet', 'spout', 'hop', 'squash', 'tumble', 'warn', 'wall', 'trick', 'faceT']) if (k[q] > 0) k[q] = Math.max(0, k[q] - dt);
    if (!k.boost) k.boostK = 0; if (!k.faceT) k.face = 'calm'; if (k.spin > 0) { k.spin = Math.max(0, k.spin - dt); if (!k.spin) k.safe = 1.4; }
    // speed
    k.off = !k.air && !k.glide && Math.abs(k.d) > o.w + .25; if (P === this.c.cut && !k.boost) k.off = !k.air && k.who !== 'tansy';
    let top = this.top * (1 + st.speed * .0055 + Math.min(10, k.coins) * .0065) * (sea ? .97 : 1); if (k.brain && !k.done) top *= k.brain.skill * (k.brain.pull || 1); if (P === this.c.low) top *= .97; if (k.wet > 0 && k.who !== 'dex') top *= .74; if (sea && k.who === 'tendai') top *= 1.035; if (k.glide && k.who === 'suki') top *= 1.06; if (k.off && !k.boost && !k.spout) top *= (k.who === 'mabel' ? .74 : .52) + st.grip * .012;
    if (k.done) top *= .72; if (k.boost > 0) top *= 1 + k.boostK; if (k.spout > 0) top *= 1.42; if (Math.abs(k.steer) > .3 && !k.dir && !k.glide) top *= 1 - .05 * (Math.abs(k.steer) - .3);
    const acc = 17 + st.accel * 1.5; let gas = run || k.done ? I.gas : 0; if (k.glide || k.spout > 0) gas = 1;
    if (spun) { k.v = damp(k.v, 0, 2.6, dt); } else if (k.v > top) k.v = damp(k.v, top, k.boost ? 1 : 2.3, dt); else if (k.boost > 0 || k.spout > 0) k.v = Math.min(top, k.v + 42 * dt); else if (gas > .05) k.v = Math.min(top, k.v + acc * gas * Math.pow(1 - clamp(k.v / top, 0, .995), .55) * dt * (k.v < 0 ? 2.4 : 1));
    else k.v = damp(k.v, 0, .55, dt);
    if (I.brake > .1 && run && !spun && !k.glide && !(gas > .1 && k.dir)) k.v = k.v > .5 ? Math.max(0, k.v - 34 * I.brake * dt) : Math.max(-8, k.v - 9 * I.brake * dt); if (!run && !k.done) k.v = damp(k.v, 0, 6, dt);
    // hop, drift, and the push that comes out of it
    const press = I.drift && !k._dr; k._dr = I.drift;
    if (press && run && !spun) { if (k.air || k.glide) { if (!k.tricked && k.airT < .55) { k.tricked = true; k.trick = .7; this.emit('trick', k); } } else { k.hop = .3; if (k.h <= .02) { k.vh = 4.1; k.air = true; k.airT = 0; k.hopped = true; } this.emit('hop', k); } }
    if (I.drift && !k.dir && !k.glide && !spun && k.v > this.top * .42 && Math.abs(I.steer) > .28 && (k.hop > 0 || k.hopHold > 0) && !(k.air && !k.hopped)) { k.dir = Math.sign(I.steer); k.charge = 0; k.tier = 0; this.emit('drift', k); }
    k.hopHold = I.drift ? Math.max(0, press ? .8 : (k.hopHold || 0) - dt) : 0;
    if (k.dir && (!I.drift || k.v < this.top * .34 || spun || k.glide)) { if (!I.drift && k.tier && !spun) { this.push(k, PUSH[k.tier] * (k.who === 'hollis' && k.tier === 3 ? 1.35 : 1), .26 + k.tier * .025); this.emit('slide', k, { tier: k.tier }); } k.dir = 0; k.charge = 0; k.tier = 0; }
    let turn;
    if (k.dir) { const lean = clamp(k.steer * k.dir, -1, 1); turn = k.dir * lerp(.42, 1.62, (lean + 1) / 2) * (1 + st.grip * .012); if (!k.air) k.charge += dt * lerp(.7, 1.25, (lean + 1) / 2) * (k.off ? .3 : 1); const T = k.charge > TIER[3] ? 3 : k.charge > TIER[2] ? 2 : k.charge > TIER[1] ? 1 : 0; if (T > k.tier) { k.tier = T; this.emit('tier', k, { tier: T }); } }
    else { const f = clamp(Math.abs(k.v) / 9, 0, 1) * Math.sign(k.v || 1); turn = k.steer * f * (k.glide ? .62 : lerp(1.72, 1.06, smooth(8, 34, k.v))) * (1 + st.grip * .02) * (k.air && !k.glide ? .45 : 1); }
    if (spun) turn = 0; const f0 = clamp(this.top / 33, .8, 1.2); turn *= f0;
    // where the nose points against where the kart is going
    const want = k.dir ? k.dir * (.3 + .1 * k.steer * k.dir) : k.steer * .05; k.slip = damp(k.slip, want, k.dir ? 5 : 7, dt); k.yaw = damp(k.yaw, k.dir ? k.dir * (.26 + .12 * (k.steer * k.dir)) : 0, 7, dt);
    const go = k.psi - (k.dir ? k.slip * .32 : 0), ds = k.v * Math.cos(go) / Math.max(.35, 1 - o.kb * k.d), dd = k.v * Math.sin(go); k.vs = ds; k.vd = dd;
    k.psi += (turn - o.kb * ds) * dt; k.s += ds * dt; k.d += dd * dt; if (k.psi > 2.2 || k.psi < -2.2) k.psi = wrapPi(k.psi);
    // off the ground and back
    const gr = this.ground(P, k.s, k.d);
    if (k.glide) { k.airT += dt; const p = clamp(I.pitch || 0, -1, 1), tv = p * 8 - (k.h - 3.2) * (p ? .5 : 1.1); k.vh = damp(k.vh, tv, 3, dt); k.h = clamp(k.h + k.vh * dt, .5, 13); k.v += (-p * 5) * dt; }
    else if (k.air) { k.airT += dt; const g = (grip ? G : G * Math.max(.35, o.n[1])) * (sea ? .5 : 1); k.vh -= (g + ds * ds * o.kn * .5) * dt; k.h += k.vh * dt; if (k.h <= gr) { k.h = gr; const hard = -k.vh; k.vh = 0; k.air = false; k.squash = clamp(hard * .03, .05, .3); if (!k.hopped) this.emit('land', k, { hard }); if (k.tricked && !spun) { this.push(k, .8, .28); this.emit('trickland', k); } k.tricked = false; k.hopped = false; k.airT = 0; } }
    else { const rise = gr - k.h; if (gr > 0 || k.h > 0) { if (gr < k.h - .12) { k.air = true; k.airT = 0; k.hopped = false; k.vh = Math.max(k.vh, k.rampV || 0); this.emit('jump', k); } else { k.rampV = clamp(rise / dt, 0, 11) * .72; k.h = gr; } } else { k.h = 0; k.rampV = 0; if (-ds * ds * o.kn > G * 1.05) { k.air = true; k.airT = 0; k.vh = .5; } } }
    // the sides
    const L = o.l - .95, R = o.r - .95; if (k.d < -L || k.d > R) { const sgn = k.d > 0 ? 1 : -1; if (P === this.c.main || true) { const hit = Math.abs(dd); k.d = sgn > 0 ? R : -L; if (sgn * Math.sin(k.psi) > 0) { if (hit > 5 && k.wall <= 0) { this.emit('wall', k, { hit, side: sgn }); k.v *= clamp(1 - hit * .022, .45, .95); if (k.i === this.me) k.stun = .1; } k.wall = .15; k.psi = damp(k.psi, -sgn * .06, 9, dt); k.v *= 1 - .55 * dt; } } }
    // moving between roads, zones, laps
    if (P === this.c.main) {
      if (k.level) { const f = this.c.forks[0], x = f.from - k.s; if (x > 0 && x < 70) k.d = damp(k.d, f.d0, x < 25 ? 3 : 1.2, dt); } // someone who asked to stay the right way up is eased toward the low road
      if (k.s >= this.c.len) { k.s -= this.c.len; } else if (k.s < 0) k.s += this.c.len;
      for (const f of this.c.forks) { const x = k.s - f.from; if (x > -1.5 && x < 9 && ds > 0 && (k.d * f.side > f.edge || k.level && f.note === 'low') && !k.spout && !(f.note === 'low' && k.h > 1)) { this.swap(k, f.path, 2); break; } }
    } else if (k.s >= P.len - .5) this.swap(k, this.c.main, P.fork.to); else if (k.s < .2 && ds < 0) this.swap(k, this.c.main, P.fork.from);
    const ls = this.c.lapS(k.path, k.s); let dl = ls - k.lapS; if (dl < -this.c.len / 2) { dl += this.c.len; this.cross(k); } else if (dl > this.c.len / 2) { dl -= this.c.len; k.lap--; } k.lapS = ls; k.prog = k.lap * this.c.len + ls;
    const z = k.path === this.c.main ? this.c.zone(k.s) : k.path === this.c.low ? this.LOW : this.CUT; if (z !== k.zone) { const was = k.zone; k.zone = z; if (z.glide && !k.glide) { k.glide = true; k.air = false; k.airT = 0; k.vh = 5; this.emit('glide', k); } else if (was.glide && !z.glide) { k.glide = false; k.air = true; k.hopped = false; k.airT = 1; k.vh = Math.min(k.vh, -3); } this.emit('zone', k, { zone: z }); }
    const y = this.world(k, .5, this._y ||= [0, 0, 0])[1], sub = y < this.c.sea - .1 && (k.zone.kind === 'seabed' || k.zone.kind === 'sand'); if (sub !== k.sub) { k.sub = sub; this.emit(sub ? 'dive' : 'surface', k); }
    // facing backwards, or going nowhere
    k.wrong = Math.cos(k.psi) < -.2 && k.v > 3 ? k.wrong + dt : 0; if (run && !k.done && (k.brain || k.in.gas > .5) && Math.abs(k.vs) < 2.2 && !spun && this.t > 3) { k.stuck += dt; if (k.stuck > (k.brain ? 1.6 : 2.6)) { k.stuck = 0; this.save(k); } } else k.stuck = 0;
    // the item wheel
    if (k.roll > 0) { k.roll -= dt; if (k.roll <= 0) { k.item = k.rollTo; k.itemN = k.item === 'sauce3' ? 3 : 1; this.emit('got', k, { item: k.item }); } }
    const use = I.item && !k._it; k._it = I.item; if (use && k.item && run && !spun && !k.done && k.spout <= 0) this.use(k);
  }
  LOW = { kind: 'stone', name: 'Hollow Rock, low road' }; CUT = { kind: 'boards', name: 'The Marsh Boards' };
  swap(k, to, guess) { const p = this.world(k, 0, [0, 0, 0]), a = k.path.at(k.s, {}), q = to.project(p, guess, 14), b = to.at(q.s, {}); const dir = V.add(V.mul(a.t, Math.cos(k.psi)), V.mul(a.b, Math.sin(k.psi))); k.psi = Math.atan2(V.dot(dir, b.b), V.dot(dir, b.t)); k.path = to; k.s = to.closed ? q.s : clamp(q.s, .3, to.len - .6); k.d = clamp(q.d, -b.l + .95, b.r - .95); k.h = Math.max(0, k.h); this.emit('road', k); }
  save(k) { k.v = 0; k.psi = 0; k.d = clamp(k.d, -2, 2); k.h = 1.6; k.vh = 0; k.air = true; k.hopped = false; k.dir = 0; k.spin = 0; k.safe = 2; k.rescue = .8; this.emit('rescue', k); }
  cross(k) { k.lap++; if (k.lap > 0) { k.laps.push(k.lapT); this.emit('lap', k, { time: k.lapT, lap: k.lap }); } k.lapT = 0; if (k.lap >= this.laps && !k.done) { k.done = true; k.time = this.t; k.place = this.karts.filter(q => q.done).length; k.item = null; k.roll = 0; k.face = k.place <= 3 ? 'joy' : 'calm'; k.faceT = 8; this.emit('finish', k, { place: k.place }); if (!k.brain) k.brain = this.mind(k.i, 1, 0); if (this.karts.every(q => q.done)) this.over = true; } }
  rank() { this.order = this.karts.slice().sort((a, b) => a.done && b.done ? a.time - b.time : a.done ? -1 : b.done ? 1 : b.prog - a.prog); this.order.forEach((k, i) => { const was = k.place; if (!k.done) k.place = i + 1; if (was !== k.place && this.phase === 'run') this.emit('place', k, { was }); }); }
  // karts leaning on each other
  touch(dt) {
    const K = this.karts; for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) {
      const a = K[i], b = K[j]; if (a.path !== b.path) continue; let ds = b.s - a.s; if (a.path.closed) { if (ds > a.path.len / 2) ds -= a.path.len; else if (ds < -a.path.len / 2) ds += a.path.len; } if (Math.abs(ds) > 3 || Math.abs(b.h - a.h) > 1.5) continue;
      const dd = b.d - a.d, r = Math.hypot(ds * .72, dd), min = 1.72; if (r >= min || r < 1e-4) continue;
      if (a.spout > 0 !== b.spout > 0) { const v = a.spout > 0 ? b : a; if (!v.safe && !v.spin) this.hit(v, 'spout', a.spout > 0 ? a : b); continue; }
      const ma = (a.who === 'tolly' ? 1.35 : 1) + a.stats.weight * .16 + (a.boost > 0 ? .8 : 0), mb = (b.who === 'tolly' ? 1.35 : 1) + b.stats.weight * .16 + (b.boost > 0 ? .8 : 0), nx = ds * .72 / r, ny = dd / r, over = (min - r) * .5, sa = mb / (ma + mb), sb = ma / (ma + mb);
      a.d -= ny * over * 2 * sa; b.d += ny * over * 2 * sb; a.s -= nx * over * sa; b.s += nx * over * sb; const rel = ((a.vd || 0) - (b.vd || 0)) * ny + (a.v - b.v) * nx;
      if (rel > .4) { a.psi -= ny * clamp(rel * .035, 0, .22) * sa * 2; b.psi += ny * clamp(rel * .035, 0, .22) * sb * 2; a.v -= nx * rel * .45 * sa; b.v += nx * rel * .45 * sb; if (rel > 2.2 && !(a.bumpT > this.t)) { a.bumpT = b.bumpT = this.t + .35; this.emit('bump', a, { o: b, hit: rel }); } }
      if (a.ring > 0 !== b.ring > 0) { const v = a.ring > 0 ? b : a; if (!v.safe && !v.spin && rel > 1) { v.psi += (v === b ? ny : -ny) * .3; } }
    }
  }
  hit(k, by, from) { if (k.safe > 0 || k.spin > 0 || k.spout > 0) return false; if (k.ring > 0) { k.ring = 0; k.safe = .8; this.emit('shield', k); return false; } k.spin = k.spinT = (by === 'pelican' ? 1.25 : 1.05) * (k.who === 'delphine' ? .5 : 1); k.spinDir = this.R() < .5 ? -1 : 1; k.dir = 0; k.tier = 0; k.charge = 0; k.boost = 0; const lost = Math.min(3, k.coins); k.coins -= lost; k.face = 'shock'; k.faceT = 1.6; if (by !== 'pot') { k.tumble = .7; if (!k.glide) { k.air = true; k.hopped = true; k.airT = 1; k.vh = 5.5; } } this.emit('hit', k, { by, from, lost }); if (from && from !== k) { from.face = 'joy'; from.faceT = 1.8; } return true; }
  // ------------------------------------------------ items
  pick(k) { const n = this.karts.length, f = n < 2 ? 0 : (k.place - 1) / (n - 1), w = Object.entries(ODDS).map(([id, o]) => [id, f < .5 ? lerp(o[0], o[1], f * 2) : lerp(o[1], o[2], f * 2 - 1)]).filter(([id]) => !(id === 'squall' && this.lastSquall > this.t - 25) && !(id === 'spout' && this.karts.some(q => q.spout > 0 || q.item === 'spout'))); let x = this.R() * w.reduce((a, b) => a + b[1], 0); for (const [id, v] of w) if ((x -= v) <= 0) return id; return 'sauce'; }
  use(k) {
    const id = k.item, back = k.in.back, aim = k.in.aim; let left = 0; if (id === 'sauce3') left = k.itemN - 1;
    const add = e => { const x = { id: this.nid++, path: k.path, s: k.s, d: k.d, h: k.h + .3, psi: k.psi, v: 0, t: 0, by: k, arm: .35, ...e }; this.ents.push(x); return x; };
    if (id === 'sauce' || id === 'sauce3') this.push(k, k.who === 'nacho' ? 2.0 : 1.5, .42);
    else if (id === 'stone') { const a = aim ? clamp(aim.yaw, -.9, .9) : 0; back ? add({ type: 'stone', psi: k.psi + Math.PI + a, v: 40, s: k.s - 2.4, n: k.who === 'tansy' ? 10 : 6 }) : add({ type: 'stone', psi: k.psi + a, v: Math.max(k.v, 0) + 24, s: k.s + 2.2, n: k.who === 'tansy' ? 10 : 6 }); }
    else if (id === 'pelican') { const t = this.order[this.order.indexOf(k) - 1] || null; add({ type: 'pelican', bored: t?.who === 'phineas' && this.R() < .55, target: back ? null : t, v: k.v + 16, h: k.h + 2.2, s: k.s + 1.5, flyT: 0 }); if (t) t.warn = 3; }
    else if (id === 'pot') { if (back || !k.in.fore) add({ type: 'pot', s: k.s - 2.6, h: k.h + .1, vh: 0, v: 0, rest: true, arm: .15 }); else add({ type: 'pot', s: k.s + 2, h: k.h + 1.4, vh: 9, v: k.v + 15, psi: k.psi + (aim ? clamp(aim.yaw, -.7, .7) : 0), rest: false }); }
    else if (id === 'ring') { k.ring = 14; }
    else if (id === 'squall') { this.lastSquall = this.t; for (const q of this.karts) if (q.prog > k.prog && !q.done && q !== k) { if (q.ring > 0) { q.ring = 0; this.emit('shield', q); } else if (!q.spout) { q.wet = 3.6; q.face = 'shock'; q.faceT = 1.2; } } this.emit('squall', k); }
    else if (id === 'spout') { k.spout = 4.6; k.safe = 0; k.dir = 0; if (k.path !== this.c.main) this.swap(k, this.c.main, this.c.lapS(k.path, k.s)); }
    this.emit('use', k, { item: id, back }); if (left > 0) k.itemN = left; else { k.item = null; k.itemN = 0; }
  }
  near(a, b, path) { let ds = b - a; if (path.closed) { if (ds > path.len / 2) ds -= path.len; else if (ds < -path.len / 2) ds += path.len; } return ds; }
  things(dt) {
    for (const f of this.floats) { if (f.gone > 0) { f.gone -= dt; if (f.gone <= 0) this.emit('floatback', null, { f }); continue; } for (const k of this.karts) if (k.path === f.path && k.h < 2.4 && Math.abs(k.d - f.d) < 1.55 && Math.abs(this.near(k.s, f.s, f.path)) < 1.5) { f.gone = 2.4; if (!k.item && k.roll <= 0 && !k.done) { k.roll = 1.9; k.rollTo = this.pick(k); } this.emit('float', k, { f }); break; } }
    for (const f of this.coins) { if (f.gone > 0) { f.gone -= dt; continue; } for (const k of this.karts) if (k.path === f.path && Math.abs(k.d - f.d) < 1.35 && Math.abs(k.h - f.h) < 2.3 && Math.abs(this.near(k.s, f.s, f.path)) < 1.4) { f.gone = 12; k.coins = Math.min(10, k.coins + 1); this.emit('coin', k, { f }); break; } }
    for (const p of this.c.pads) for (const k of this.karts) if (k.path === p.path && !k.air && !k.glide && Math.abs(k.d - p.d) < p.w && Math.abs(this.near(k.s, p.s, p.path)) < p.l / 2 && k.boost < .8 && !k.spin) { this.push(k, k.who === 'amos' ? 1.45 : 1.0, .34); this.emit('pad', k); }
    for (const e of this.ents) {
      e.t += dt; if (e.arm > 0) e.arm -= dt; const P = e.path, o = P.at(e.s, this.o2);
      if (e.type === 'stone') { const ds = e.v * Math.cos(e.psi) / Math.max(.35, 1 - o.kb * e.d), dd = e.v * Math.sin(e.psi); e.psi -= o.kb * ds * dt; e.s += ds * dt; e.d += dd * dt; e.h = .28 + Math.abs(Math.sin(e.t * 9)) * .3 + (o.p[1] > this.c.sea && this.c.zone(e.s).glide && P === this.c.main ? 2 : 0);
        if (e.d > o.r - .5 || e.d < -o.l + .5) { e.d = clamp(e.d, -o.l + .5, o.r - .5); e.psi = Math.abs(Math.cos(e.psi)) > .05 ? (Math.cos(e.psi) > 0 ? -e.psi : wrapPi(Math.PI * 2 - e.psi)) : e.psi; e.n--; this.emit('skip', null, { e }); if (e.n <= 0) e.dead = true; } if (e.t > 9) e.dead = true; }
      else if (e.type === 'pelican') { const T = e.target, goal = T && !T.done ? T : null; e.flyT += dt; let dive = 0; if (e.bored && T && e.path === T.path && Math.abs(this.near(e.s, T.s, e.path)) < 16) e.target = null; if (goal) { goal.warn = Math.max(goal.warn, .3); if (goal.path !== e.path) { const gs = this.c.lapS(goal.path, goal.s), es = this.c.lapS(e.path, e.s); if (e.path !== this.c.main) { const p = e.path.point(e.s, e.d, e.h, []), q = this.c.main.project(p, es, 14); e.path = this.c.main; e.s = q.s; e.d = q.d; e.h = Math.max(2, q.h); } else if (Math.abs(this.near(es, gs, this.c.main)) < 14) { e.path = goal.path; e.s = clamp(goal.s - 8, 0, goal.path.len); e.d = goal.d; } } const gap = this.near(e.s, goal.s, e.path); e.d = damp(e.d, goal.path === e.path && gap < 60 ? goal.d : this.c.lineAt(e.s) * .4, 2.4, dt); if (goal.path === e.path && gap < 13 && gap > -4) dive = 1; } else e.d = damp(e.d, 0, 1, dt); e.dive = damp(e.dive || 0, dive, 6, dt); e.h = lerp(3.4 + Math.sin(e.t * 2) * .25, goal ? goal.h + .5 : 1, e.dive); e.v = damp(e.v, this.top * 1.62, 2, dt); e.s += e.v * dt / Math.max(.35, 1 - o.kb * e.d); if (e.t > (goal ? 11 : 4)) e.dead = true; }
      else if (e.type === 'pot' && !e.rest) { const ds = e.v * Math.cos(e.psi), dd = e.v * Math.sin(e.psi); e.vh -= 24 * dt; e.s += ds * dt; e.d = clamp(e.d + dd * dt, -o.l + .7, o.r - .7); e.psi -= o.kb * ds * dt; e.h += e.vh * dt; if (e.h <= 0) { e.h = 0; e.rest = true; e.v = 0; this.emit('drop', null, { e }); } }
      else if (e.type === 'pot') { e.h = damp(e.h, 0, 9, dt); if (e.t > 70 || this.c.zone(e.s).glide && P === this.c.main) e.dead = true; }
      if (P.closed) e.s = P.wrap(e.s); else if (e.s > P.len || e.s < 0) { if (e.type === 'stone') { const p = P.point(clamp(e.s, 0, P.len), e.d, .3, []), q = this.c.main.project(p, e.s > 0 ? P.fork.to : P.fork.from, 14); e.path = this.c.main; e.s = q.s; e.d = q.d; } else if (e.type === 'pelican') { e.path = this.c.main; e.s = e.s > 0 ? P.fork.to : P.fork.from; } else e.s = clamp(e.s, 0, P.len); }
      if (e.dead) continue; const rad = e.type === 'pelican' ? 1.6 : 1.45;
      for (const k of this.karts) { if (k.path !== e.path || k.done && e.type !== 'pot' || (k === e.by && e.arm > 0)) continue; if (e.type === 'pelican' && k !== e.target && e.dive < .5) continue; if (Math.abs(k.d - e.d) < rad && Math.abs(this.near(k.s, e.s, e.path)) < rad + .3 && Math.abs(k.h - e.h) < 1.7) { if (k.safe > 0 && e.type === 'pot') continue; e.dead = true; const ok = this.hit(k, e.type, e.by); this.emit('burst', k, { e, ok }); break; } }
      if (!e.dead && e.type === 'stone') for (const q of this.ents) if (q !== e && !q.dead && q.path === e.path && (q.type === 'pot' || q.type === 'stone') && Math.abs(q.d - e.d) < .9 && Math.abs(this.near(q.s, e.s, e.path)) < 1.2) { q.dead = e.dead = true; this.emit('burst', null, { e }); break; }
    }
    if (this.ents.some(e => e.dead)) this.ents = this.ents.filter(e => !e.dead);
  }
  // ------------------------------------------------ computer drivers
  drive(k, dt) {
    const B = k.brain || (k.auto ||= { skill: 1, wander: 0, lane: 0, nerve: .5, think: 9, low: false, cut: false, tx: 0, hold: 0 }), I = k.in, P = k.path, main = P === this.c.main, look = 7 + k.v * .42, o = P.at(k.s, this._d1 ||= {}), f = P.at(k.s + look, this._d2 ||= {}), run = this.phase === 'run'; if (!run && !k.done) return;
    const me = this.karts[this.me]; if (me && !k.done && k.brain && k !== me) { const gap = k.prog - me.prog; B.pull = damp(B.pull || 1, 1 + clamp(-gap / 260, -.075, .07), .6, dt); }
    let x = main ? this.c.lineAt(k.s + look) * .8 + B.lane * .55 + Math.sin(this.t * .35 + B.wander) * .8 : Math.sin(this.t * .5 + B.wander) * .7;
    if (main) for (const F of this.c.forks) { const g = this.near(k.s, F.from, P); if (g > -8 && g < 60) { const take = k.spout > 0 ? false : F.note === 'low' ? B.low : B.cut && (k.boost > .3 || ['sauce', 'sauce3'].includes(k.item)); x = take ? F.d0 : F.side > 0 ? Math.min(x, F.edge - 1.4) : Math.max(x, -F.edge + 1.4); if (take && F.note === 'cut' && g < 6 && g > 0 && k.boost < .2) I.item = !I.item; } }
    if (k.item == null && k.roll <= 0 && !k.done) for (const q of this.floats) if (q.path === P && q.gone <= 0) { const g = this.near(k.s, q.s, P); if (g > 6 && g < 46 && Math.abs(q.d - x) < 4.2) { x = lerp(x, q.d, .8); break; } }
    for (const e of this.ents) if (e.path === P && e.type === 'pot') { const g = this.near(k.s, e.s, P); if (g > 0 && g < 22 && Math.abs(e.d - k.d) < 1.9 && B.nerve > .25) x += e.d > k.d ? -2.8 : 2.8; }
    for (const q of this.karts) if (q !== k && q.path === P && !k.spout) { const g = this.near(k.s, q.s, P); if (g > .5 && g < 9 && Math.abs(q.d - k.d) < 1.8 && q.v < k.v + 1) x += q.d > k.d ? -2.1 : 2.1; }
    x = clamp(x, -f.w + 1.1, f.w - 1.1); if (k.glide) x = clamp(x, -5, 5); B.tx = damp(B.tx, x, 3.4, dt);
    // aim the nose at the target ahead, allowing for the bend
    const aim = Math.atan2(B.tx - k.d, look), feed = o.kb * k.v * .5 + f.kb * k.v * .5, need = feed + (aim - k.psi) * 3.4, can = k.dir ? 1.3 : lerp(1.72, 1.06, smooth(8, 34, k.v));
    if (k.dir) { const lean = (need * k.dir - .42) / (1.62 - .42) * 2 - 1; I.steer = clamp(lean, -1, 1) * k.dir; if (B.hold > 0) B.hold -= dt; const straight = Math.abs(f.kb) < .006 && Math.abs(o.kb) < .009; if (straight || need * k.dir < -.1 || (k.tier >= 2 && B.nerve < .5 && B.hold <= 0)) I.drift = false; }
    else { I.steer = clamp(need / can, -1, 1); I.drift = false; const ahead = P.at(k.s + k.v * .5, this._d3 ||= {}); if (!k.air && !k.glide && k.v > this.top * .7 && Math.abs(ahead.kb) > .0095 && Math.sign(ahead.kb) === Math.sign(need) && B.hold <= 0 && !k.spout && !k.done) { I.drift = true; I.steer = Math.sign(ahead.kb); B.hold = 1.2; } if (B.hold > 0) B.hold -= dt; if ((k.air || k.glide) && !k.hopped && !k.tricked && k.airT > .1 && B.nerve > .35) I.drift = true; }
    I.gas = 1; I.brake = 0; I.pitch = k.glide ? clamp((2.4 - k.h) * .4, -1, 1) * .6 : 0; if (Math.cos(k.psi) < .3) { I.steer = -Math.sign(k.psi); I.drift = false; }
    // when to use what they hold
    I.fore = false; I.back = false; if (k.done || !k.brain) { if (!(k.brain == null)) I.item = false; return; } B.think -= dt; if (k.item && B.think <= 0) { const id = k.item; let use = false; const ahead = this.karts.find(q => q !== k && q.path === P && Math.abs(q.d - k.d) < 1.6 && (g => g > 5 && g < 34)(this.near(k.s, q.s, P))), behind = this.karts.find(q => q !== k && q.path === P && (g => g < -3 && g > -16)(this.near(k.s, q.s, P)));
      if (id === 'stone') { if (ahead && Math.abs(k.psi) < .12) use = true; else if (behind && Math.abs(behind.d - k.d) < 1.2) { use = true; I.back = true; } } else if (id === 'pot') { if (behind) use = I.back = true; } else if (id === 'pelican') use = k.place > 1; else if (id === 'ring') use = k.warn > 0 || behind != null || this.R() < .02; else if (id.startsWith('sauce')) use = Math.abs(o.kb) < .008 && Math.abs(f.kb) < .01 && !k.glide && k.boost < .1; else use = true;
      if (use) { I.item = true; B.think = 1.2 + this.R() * 2.5; } else { I.item = false; B.think = .12; } } else I.item = false;
  }
}
