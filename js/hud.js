// What you see while racing: place, lap, time, item porthole, sand dollars, and the tide gauge that shows everyone's order.
import { ordinal, clock, clamp, damp } from './util.js'; import { byId } from './cast.js'; import { ITEMS } from './race.js';
const $ = i => document.getElementById(i), RND = ['sauce', 'stone', 'pelican', 'pot', 'ring', 'sauce3', 'squall', 'spout'];
export const PIC = id => new URL('../assets/ui/' + id + '.webp', import.meta.url).href;
export class Hud {
  constructor(app) { this.app = app; this.el = $('hud'); this.pl = $('place'); this.sf = $('suffix'); this.lp = $('lap'); this.tm = $('time'); this.it = $('item'); this.ic = $('itempic'); this.nm = $('itemname'); this.cn = $('coins'); this.ms = $('msg'); this.cd = $('count'); this.tip = $('tip'); this.wa = $('warn'); this.td = $('tide'); this.c = {}; this.msgT = 0; this.y = new Map(); for (const id of RND) { const i = new Image(); i.src = PIC(id); } }
  set(k, el, v) { if (this.c[k] !== v) { this.c[k] = v; el.textContent = v; return true; } }
  cls(k, el, n, on) { on = !!on; if (this.c[k] !== on) { this.c[k] = on; el.classList.toggle(n, on); } }
  show(on) { this.el.hidden = !on; }
  kind(k) { document.body.dataset.in = k; }
  begin(race, solo) { this.c = {}; this.td.textContent = ''; this.y.clear(); this.solo = solo; this.el.classList.toggle('solo', !!solo); for (const k of race.karts) { const e = document.createElement('i'), C = byId[k.who]; e.style.setProperty('--a', C.kart[0]); e.style.setProperty('--b', C.kart[2]); if (k.i === race.me) e.className = 'me'; this.td.append(e); this.y.set(k, { e, y: 1 }); } this.say(''); this.cd.textContent = ''; this.tip.textContent = ''; }
  say(t, sub = '', len = 2.2) { this.ms.innerHTML = ''; if (t) { const b = document.createElement('b'); b.textContent = t; this.ms.append(b); if (sub) { const s = document.createElement('span'); s.textContent = sub; this.ms.append(s); } } this.ms.classList.toggle('on', !!t); this.msgT = len; this.text = t ? [t, sub] : null; }
  hint(t) { if (this.c.hint !== t) { this.c.hint = t; this.tip.textContent = t; this.tip.classList.toggle('on', !!t); } }
  count(n) { if (this.c.cnt === n) return; this.c.cnt = n; this.cd.textContent = n; this.cd.classList.remove('pop'); void this.cd.offsetWidth; if (n) this.cd.classList.add('pop'); }
  step(race, k, dt) {
    if (this.set('p', this.pl, k.place)) { this.sf.textContent = ordinal(k.place).replace(/\d+/, ''); this.pl.parentElement.classList.remove('bump'); void this.pl.offsetWidth; this.pl.parentElement.classList.add('bump'); }
    this.set('l', this.lp, 'Lap ' + clamp(k.lap + 1, 1, race.laps) + ' of ' + race.laps); this.set('t', this.tm, clock(Math.max(0, k.done ? k.time : race.t)).slice(0, -1)); this.set('c', this.cn, k.coins); this.cls('cf', this.cn.parentElement, 'full', k.coins >= 10);
    let id = k.item; if (k.roll > 0) id = RND[Math.floor(race.t * 11) % RND.length]; if (this.c.i !== id) { this.c.i = id; if (id) this.ic.src = PIC(id); this.it.classList.toggle('has', !!id); } this.cls('r', this.it, 'roll', k.roll > 0); this.set('in', this.nm, k.roll > 0 || !k.item ? '' : ITEMS[k.item].name + (k.itemN > 1 ? ' ×' + k.itemN : '')); this.cls('w', this.wa, 'on', k.warn > 0);
    if (!this.solo) { const lead = race.order[0].prog, span = Math.max(180, lead - race.order[race.order.length - 1].prog); for (const [q, o] of this.y) { const y = clamp((lead - q.prog) / span, 0, 1); o.y = damp(o.y, y, 3, dt); const t = (o.y * 100).toFixed(1); if (o.t !== t) { o.t = t; o.e.style.top = t + '%'; o.e.style.left = t + '%'; } } }
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.say(''); } }
}
