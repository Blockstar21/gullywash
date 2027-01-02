// The headset's own way of drawing. A Quest has two eyes to fill 72 times a second with a phone's chip, so here the light is
// worked out at the corners of every shape, surfaces come from ready-painted tiles (assets/tex, painted by tools/paint.py),
// and everything that stands still shares one sun shadow, drawn once.
//   LITE.on 0: the full picture (phones, computers)   1: the first Quest   2: later headsets
export const LITE = { on: 0 };
// road tiles: w and l are the metres one picture covers (tools/paint.py prints them)
export const ROAD = { brick: { w: 2.4, l: 2.4 }, stone: { w: 2.8, l: 2.8 }, walk: { w: 2.6, l: 2.6 }, shell: { w: 3.2, l: 3.2 }, planks: { w: 3.4, l: 3.4 }, sand: { w: 4, l: 4 }, seabed: { w: 4, l: 4 }, copper: { w: 4.2, l: 4 } };
// the stack of small material tiles, in the order tools/paint.py lays them; su, sv: repeats per metre (or per uv unit)
export const LAYERS = { soft: { su: .3, sv: .3 }, board: { su: .85, sv: .85 }, timber: { su: .8, sv: .8 }, rock: { su: .27, sv: .27 }, brick: { su: .57, sv: .55 }, shingle: { su: .30, sv: .30 }, leaf: { su: 1, sv: 1 }, moss: { su: 1, sv: 1 }, frond: { su: 1, sv: 1 }, bark: { su: .7, sv: .55 }, coral: { su: .5, sv: .5 }, grass: { su: .5, sv: .5 }, dirt: { su: .5, sv: .5 }, wood: { su: 1, sv: 1 }, leather: { su: 1, sv: 1 }, cloth: { su: 1, sv: 1 }, tread: { su: 1, sv: 1 }, scuff: { su: 1, sv: 1 }, stucco: { su: .45, sv: .45 }, glove: { su: 1, sv: 1 }, dial: { su: 1, sv: 1 }, num: { su: 1, sv: 1 }, scale: { su: 1, sv: 1 }, fur: { su: 1, sv: 1 }, feather: { su: 1, sv: 1 } };
export const LN = Object.keys(LAYERS), ly = n => LN.indexOf(n) + '.', LAY = Object.fromEntries(LN.map((n, i) => [n, i + '.']));
import * as T from '../lib/three.module.min.js';
const V3 = T.Vector3, BASE = new URL('../assets/tex/', import.meta.url).href, f3 = (a, k = 1) => 'vec3(' + a.map(v => (v * k).toFixed(5)).join(',') + ')', SUNV = new V3(-.52, .50, .69).normalize(), SUN3 = f3(SUNV.toArray());
// shared by every light material: the sun's shadow picture, the painted tiles, and the clock
export const L = { tSun: { value: null }, uSM: { value: new T.Matrix4() }, tAt: { value: null }, tSky: { value: null }, gTime: null, gWet: null, gNoise: null, gCaus: null, gSea: null };
const SKYC = f3([.62, .70, .80]), GLOW = f3([1.15, .74, .42]);
export const GV = `#define LITE 1
uniform float gTime,gWet; const float gSea=0.; const vec3 gSun=${SUN3}; const vec3 gSunCol=vec3(1.,.80,.56); uniform sampler2D gNoise,gCaus;`;
// haze and deep water, split into what is left of a color and what is added to it
export const AIRV = `
vec3 airAt(vec3 dir){ float s=max(dot(dir,gSun),0.); float up=clamp(dir.y*1.6+.12,0.,1.); float s2=s*s; return mix(${SKYC},vec3(.30,.47,.74),up*.55)+${GLOW}*(s2*s2*s2*.36); }
void airV(vec3 wp, out vec3 tr, out vec3 ad){ vec3 v=wp-cameraPosition; float d=length(v); vec3 dir=v/max(d,1e-3); float ya=cameraPosition.y, yb=wp.y; float wet=0.; if(ya<0.&&yb<0.) wet=d; else if(ya<0.||yb<0.) wet=d*min(ya,yb)/(min(ya,yb)-max(ya,yb)); float dry=d-wet; tr=vec3(1.); ad=vec3(0.);
  if(wet>0.){ tr=exp(-vec3(.052,.0175,.0135)*wet); float dep=clamp(-min(ya,yb)/20.,0.,1.); float s=max(dot(dir,gSun),0.); vec3 body=mix(vec3(.05,.33,.37),vec3(.024,.1725,.2175),dep*.85)*(.75+.5*clamp(dir.y+.35,0.,1.))+vec3(.32,.42,.30)*pow(s,5.)*.35*(1.-dep*.6); ad=body*(1.-exp(-wet*.021)); }
  float y0=max(min(ya,yb),0.), y1=max(ya,yb), h=max(y1-y0,.01); float k=.028; float dens=.00105*(exp(-k*y0)-exp(-k*y1))/(k*h); float f=clamp(1.-exp(-dry*dens*(1.+gWet*2.)),0.,1.); tr*=1.-f; ad=ad*(1.-f)+airAt(dir)*f; }`;
// the film look of the full picture, near enough, in a dozen sums
export const FILMV = `vec3 lt(vec3 c){ c*=1.3; c=clamp((c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081),0.,1.); float l=dot(c,vec3(.3,.59,.11)); c=max(mix(vec3(l),c,1.06),0.); c=sqrt(c); return c*(1.11-.11*c); }`;
const hash = `float hsh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }`;
const LIGHTV = `vec3 refl(vec3 R){ float y=R.y; vec3 c=mix(vec3(.95,.86,.76),vec3(.20,.38,.68),smoothstep(0.,.6,y)); c=mix(vec3(.26,.22,.17),c,smoothstep(-.14,.05,y)); float s=max(dot(R,gSun),0.); s*=s; s*=s; s*=s; return c+vec3(1.2,.8,.45)*s*.6; }`;
const VARY = `varying vec3 vAir; varying vec3 lAm; varying vec3 lSu; varying vec4 lAd; varying vec3 lSh;`;
// o.lite may replace: vh vb fh color emit; and give  ao (0..1), rough, metal (written in the vertex shader), through, skin
export function dressLite(o) {
  const q = { ...o, ...(o.lite || {}) }, U = { gTime: L.gTime, gWet: L.gWet, gNoise: L.gNoise, gCaus: L.gCaus, tSun: L.tSun, uSM: L.uSM, ...(q.at ? { tAt: L.tAt } : {}), ...(o.uniforms || {}) };
  const m = new T.ShaderMaterial({
    side: q.side ?? T.DoubleSide, uniforms: U, transparent: !!q.transparent, depthWrite: q.depthWrite ?? true, toneMapped: false, fog: false, polygonOffset: !!q.offset, polygonOffsetFactor: -2, polygonOffsetUnits: -2, defines: q.defines || {},
    vertexShader: `${GV}\n${VARY}\nuniform mat4 uSM;\n${hash}\n${AIRV}\n${LIGHTV}\n#include <common>\n#include <skinning_pars_vertex>\n#include <morphtarget_pars_vertex>\n${q.vh || ''}
void main(){ float ao=1., rough=.8, metal=0., through=0., skin=0.;
  #include <beginnormal_vertex>\n${q.vn || ''}\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <defaultnormal_vertex>\n#include <begin_vertex>\n${q.vb || ''}\n#include <morphtarget_vertex>\n#include <skinning_vertex>\n#include <project_vertex>
  mat3 iv=transpose(mat3(viewMatrix)); vAir=cameraPosition+iv*mvPosition.xyz; vec3 lN=normalize(iv*transformedNormal), lV=normalize(cameraPosition-vAir); ${q.flip === false ? '' : 'if(dot(lN,lV)<-.25) lN=-lN;'}\n{ ${q.ve || ''} }
  float nl=dot(lN,gSun); if(through>0.) nl=mix(nl,.45+.55*nl,.6); nl=max(nl,0.); vec3 sun=vec3(1.27,1.02,.71)*nl*(.4+.6*ao), am=mix(vec3(.30,.25,.19),mix(vec3(.50,.50,.52),vec3(.44,.52,.66),lN.y*.5+.5),smoothstep(-.9,.35,lN.y))*.86*ao, ad=vec3(0.);
  vec3 R=reflect(-lV,lN); float nv=clamp(dot(lN,lV),0.,1.), fr=1.-nv; fr*=fr*fr; float g=1.-rough; vec3 rf=refl(R)*ao; float sp=pow(max(dot(R,gSun),0.),mix(6.,160.,g*g))*mix(.12,3.2,g*g);
  am=mix(am,(mix(vec3(dot(rf,vec3(.34))),rf,.3)*.95+.04)*vec3(1.1,1.,.88),metal); sun=mix(sun,vec3(1.,.8,.56)*sp*1.3,metal); ad+=rf*(1.-metal)*(.04+.5*fr)*g*g; float spa=sp*(1.-metal)*(.05+.3*g); am+=fr*vec3(.12,.15,.19)*ao;
  if(through>0.){ float b=dot(lV,-gSun)*.5+.5; am+=vec3(1.25,.96,.31)*b*b*b*through*1.1*ao; } if(skin>0.) am+=vec3(.24,.17,.15)*ao+vec3(1.,.5,.3)*clamp((dot(lN,gSun)+.45)/1.45,0.,1.)*.2*ao;
  float dp=-vAir.y; if(dp>0.){ sun*=exp(-dp*vec3(.075,.022,.018)); am*=exp(-dp*vec3(.05,.012,.010))*vec3(.8,1.05,1.05); spa*=exp(-dp*.1); }
  vec3 tr,ad2; airV(vAir,tr,ad2); lAm=am*tr; lSu=sun*tr; lAd=vec4(ad*tr+ad2,spa*tr.g); lSh=(uSM*vec4(vAir+lN*.22,1.)).xyz; }`,
    fragmentShader: `${GV}\n${VARY}\nuniform highp sampler2DShadow tSun; ${q.at ? 'uniform highp sampler2DArray tAt; vec2 tl(float l, vec2 q){ return texture(tAt,vec3(q,l)).rg; } float cover(float a, vec2 q){ float l=log2(max(length(dFdx(q)),length(dFdy(q)))*512.+1e-5); return a*(1.+max(0.,l)*.24); }' : ''}\n${hash}\n${FILMV}\n${q.fh || ''}
float sunAt(){ vec3 s=lSh; if(s.x<0.||s.x>1.||s.y<0.||s.y>1.) return 1.; return texture(tSun,vec3(s.xy,s.z-.0011)); }
void main(){ vec4 diffuseColor=vec4(1.); float roughnessFactor=.8, metalnessFactor=0.; vec3 totalEmissiveRadiance=vec3(0.); ${q.color || ''}\n${q.emit || ''}
  float sh=sunAt(); ${q.caustic ? 'if(vAir.y<0.){ vec2 cq=vAir.xz+gSun.xz/gSun.y*-vAir.y; float ca=textureLod(gCaus,cq*.095+vec2(gTime*.03,gTime*.02),1.).r*textureLod(gCaus,cq*.083-vec2(gTime*.027,-gTime*.03),1.).r; sh*=.5+ca*11.*exp(vAir.y*.045); }' : ''}
  vec3 outC=diffuseColor.rgb*(lAm+lSu*sh)+totalEmissiveRadiance+lAd.rgb+vec3(1.,.8,.56)*lAd.a*sh; gl_FragColor=vec4(lt(outC),diffuseColor.a); }` });
  const key = 'L' + (q.lkey || o.key) + LITE.on; m.customProgramCacheKey = () => key; m.name = key; if (q.a2c) m.alphaToCoverage = true; return m;
}
// ---------------------------------------------------------------- painted tiles
const img = u => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('missing ' + u)); i.src = u; });
export const tiles = {}; let asked = null, stacked = null; const aniso = () => LITE.on === 1 ? 4 : 8;
// color pictures of the road, and for the full picture the slopes of each surface too
export const loadTiles = () => asked ||= (async () => {
  const lite = LITE.on, ks = Object.keys(ROAD), [ims, nms] = await Promise.all([Promise.all(ks.map(k => img(BASE + 'road-' + k + (lite ? '-l' : '') + '.webp'))), Promise.all(lite ? [] : ks.map(k => img(BASE + 'road-' + k + '-n.webp'))), loadStack()]);
  const tx = (im, srgb) => { const t = new T.Texture(im); if (srgb) t.colorSpace = T.SRGBColorSpace; t.wrapT = t.wrapS = T.RepeatWrapping; t.anisotropy = aniso(); t.needsUpdate = true; return t; }; ims.forEach((im, i) => { tiles[ks[i]] = { c: tx(im, 1), n: nms[i] ? tx(nms[i]) : null }; });
})();
// the stack of small material tiles everything else wears
export const loadStack = () => stacked ||= (async () => {
  const lite = LITE.on, [A, B] = await Promise.all([img(BASE + 'stack.webp'), lite ? null : img(BASE + 'stack-n.webp')]);
  const S = 512, n = LN.length, ch = lite ? 2 : 4, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }), d = new Uint8Array(S * S * ch * n), px = (im, l) => { x.drawImage(im, -(l % 4) * S, -Math.floor(l / 4) * S); return x.getImageData(0, 0, S, S).data; };
  for (let l = 0; l < n; l++) { const a = px(A, l).slice(), b = B && px(B, l); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const o = (l * S * S + (S - 1 - j) * S + i) * ch, q = (j * S + i) * 4; if (lite) { d[o] = a[q + 2]; d[o + 1] = a[q + 1]; } else { d[o] = a[q]; d[o + 1] = a[q + 1]; d[o + 2] = b[q]; d[o + 3] = b[q + 1]; } } if (l % 4 === 3) await new Promise(r => setTimeout(r, 0)); }
  const t = new T.DataArrayTexture(d, S, S, n); t.format = lite ? T.RGFormat : T.RGBAFormat; t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = lite === 1 ? 2 : lite ? 4 : 8; t.needsUpdate = true; L.tAt.value = t;
})();
// ---------------------------------------------------------------- one sun shadow for everything that stands still
export function sunShadow(r, scene, pts, casters) {
  const S = LITE.on > 1 ? 4096 : 2048, cam = new T.OrthographicCamera(), up = new V3(0, 1, 0), rot = new T.Matrix4().lookAt(SUNV, new V3(), up), inv = rot.clone().invert(), lo = new V3(1e9, 1e9, 1e9), hi = new V3(-1e9, -1e9, -1e9), v = new V3(); for (const p of pts) { v.set(...p).applyMatrix4(inv); lo.min(v); hi.max(v); }
  lo.x -= 26; lo.y -= 26; hi.x += 26; hi.y += 26; const mid = new V3((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, hi.z + 90).applyMatrix4(rot); cam.left = -(hi.x - lo.x) / 2; cam.right = -cam.left; cam.bottom = -(hi.y - lo.y) / 2; cam.top = -cam.bottom; cam.near = 1; cam.far = hi.z - lo.z + 150; cam.position.copy(mid); cam.quaternion.setFromRotationMatrix(rot); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const rt = new T.WebGLRenderTarget(S, S, { depthBuffer: true, generateMipmaps: false }); rt.depthTexture = new T.DepthTexture(S, S, T.UnsignedIntType); rt.depthTexture.compareFunction = T.LessEqualCompare; rt.depthTexture.minFilter = rt.depthTexture.magFilter = T.LinearFilter;
  const s = new T.Scene(), back = []; for (const [m, mat] of casters) { back.push([m, m.parent, m.material, m.visible, m.frustumCulled]); m.material = mat; m.visible = true; m.frustumCulled = false; s.add(m); } const was = r.getRenderTarget(), sh = r.shadowMap.enabled, tm = r.toneMapping; r.shadowMap.enabled = false; r.toneMapping = T.NoToneMapping; r.setRenderTarget(rt); r.clear(); r.render(s, cam); r.setRenderTarget(was); r.shadowMap.enabled = sh; r.toneMapping = tm; for (const [m, p, mat, vis, fc] of back) { m.material = mat; m.visible = vis; m.frustumCulled = fc; p ? p.add(m) : s.remove(m); }
  L.tSun.value = rt.depthTexture; L.uSM.value.makeTranslation(.5, .5, .5).multiply(new T.Matrix4().makeScale(.5, .5, .5)).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); return rt;
}
// ---------------------------------------------------------------- the sky, painted once onto the inside of a box
export function skyBox(r, dome, FILM) {
  const S = 1024, rt = new T.WebGLCubeRenderTarget(S, { generateMipmaps: false, minFilter: T.LinearFilter }), cc = new T.CubeCamera(.1, 100, rt), s = new T.Scene(), k = dome.clone(), m = k.material = dome.material.clone(); m.uniforms = dome.material.uniforms; m.fragmentShader = m.fragmentShader.replace('varying vec3 vD;', 'varying vec3 vD;\n' + FILM).replace('#include <tonemapping_fragment>', 'vec3 fq=film(gl_FragColor.rgb); gl_FragColor=vec4(mix(fq*12.92,1.055*pow(fq,vec3(.41666))-.055,step(.0031308,fq)),1.);').replace('#include <colorspace_fragment>', ''); s.add(k); cc.position.set(0, 12, 0); const tm = r.toneMapping; r.toneMapping = T.NoToneMapping; cc.update(r, s); r.toneMapping = tm; m.dispose(); L.tSky.value = rt.texture;
  dome.geometry = new T.BoxGeometry(20, 20, 20, 6, 6, 6); dome.material = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { gTime: L.gTime, gWet: L.gWet, gNoise: L.gNoise, gCaus: L.gCaus, tSky: L.tSky }, vertexShader: `${GV} varying vec3 vD; varying vec3 vU; ${AIRV} void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; vU=vec3(0.); if(cameraPosition.y<0.){ vec3 d=normalize(position),t; airV(cameraPosition+d*vec3(1.,min(1.,0.),1.)*260.,t,vU); } }`, fragmentShader: `${GV} varying vec3 vD; varying vec3 vU; uniform samplerCube tSky; ${FILMV} void main(){ vec3 c=cameraPosition.y<0.?lt(vU):textureCube(tSky,vD).rgb; if(cameraPosition.y>=0.) c=mix(c,vec3(.60,.64,.68),gWet*.7); gl_FragColor=vec4(c,1.); }` }); dome.renderOrder = 2; /* after the solid things, so it is only painted where it shows */ return rt;
}
// ---------------------------------------------------------------- still things, gathered by place
// Every post, oak and house that never moves is joined into a few large pieces: near ones shaped in full, far ones simpler.
export class Cells {
  constructor(size, far) { this.size = size; this.far = far; this.c = new Map(); }
  cell(x, z) { const i = Math.floor(x / this.size), j = Math.floor(z / this.size), k = i + ',' + j; let c = this.c.get(k); if (!c) this.c.set(k, c = { near: [], far: [], fk: Math.floor(x / this.size / 2) + ',' + Math.floor(z / this.size / 2) }); return c; }
  add(g0, g1, m, id = 0) { const e = m.elements, c = this.cell(e[12], e[14]); c.near.push([g0, m, id]); if (g1) c.far.push([g1, m, id]); }
  // a long thing is cut where it leaves one place for the next
  cut(g, farToo = true) { const P = g.attributes.position.array, I = g.index.array, by = new Map(); for (let i = 0; i < I.length; i += 3) { const x = (P[I[i] * 3] + P[I[i + 1] * 3] + P[I[i + 2] * 3]) / 3, z = (P[I[i] * 3 + 2] + P[I[i + 1] * 3 + 2] + P[I[i + 2] * 3 + 2]) / 3, c = this.cell(x, z); let l = by.get(c); if (!l) by.set(c, l = []); l.push(I[i], I[i + 1], I[i + 2]); } for (const [c, l] of by) { const part = { g, idx: l }; if (farToo !== 'only') c.near.push([part, null, 0]); if (farToo) c.far.push([part, null, 0]); } }
  static join(list) {
    let nv = 0, ni = 0; const parts = list.map(([g, m, id]) => { if (!m) { const map = new Map(), idx = new Uint32Array(g.idx.length); g.idx.forEach((v, i) => { let k = map.get(v); if (k === undefined) map.set(v, k = map.size); idx[i] = k; }); nv += map.size; ni += idx.length; return { g: g.g, from: [...map.keys()], idx }; } const n = g.attributes.position.count; nv += n; ni += g.index.count; return { g, m, id, n, idx: g.index.array }; });
    const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), C = new Uint8Array(nv * 4), M = new Uint8Array(nv * 4), W = new Float32Array(nv * 2), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), v = new V3(), nm = new T.Matrix3(); let o = 0, q = 0;
    for (const p of parts) { const A = p.g.attributes, n = p.from ? p.from.length : p.n; if (p.m) nm.getNormalMatrix(p.m); for (let i = 0; i < n; i++) { const s = p.from ? p.from[i] : i, d = o + i; v.fromBufferAttribute(A.position, s); if (p.m) v.applyMatrix4(p.m); P[d * 3] = v.x; P[d * 3 + 1] = v.y; P[d * 3 + 2] = v.z; v.set(A.normal.getX(s), A.normal.getY(s), A.normal.getZ(s)); if (p.m) v.applyMatrix3(nm); v.normalize(); N[d * 4] = v.x * 127; N[d * 4 + 1] = v.y * 127; N[d * 4 + 2] = v.z * 127; const c = A.aC.array, m = A.aM.array; for (let e = 0; e < 4; e++) { C[d * 4 + e] = c[s * 4 + e]; M[d * 4 + e] = m[s * 4 + e]; } if (p.m && M[d * 4 + 2] !== 1) M[d * 4 + 3] = (p.id || 0) * 127; W[d * 2] = A.uv.getX(s); W[d * 2 + 1] = A.uv.getY(s); } for (let i = 0; i < p.idx.length; i++) I[q++] = p.idx[i] + o; o += n; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 4, true)); g.setAttribute('aC', new T.BufferAttribute(C, 4, true)); g.setAttribute('aM', new T.BufferAttribute(M, 4, true)); g.setAttribute('uv', new T.BufferAttribute(W, 2)); g.setIndex(new T.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g; }
  // far pieces are four times the ground of near ones, laid out so that any quarter can be left out while its near shape shows
  build(mat, parent, near) { this.near = near; this.list = []; this.wide = new Map(); const mesh = (g, n) => { const m = new T.Mesh(g, mat); m.name = n; m.matrixAutoUpdate = false; m.visible = false; parent.add(m); return m; };
    for (const [k, c] of this.c) { const a = c.near.length ? mesh(Cells.join(c.near), 'near ' + k) : null; let w = this.wide.get(c.fk); if (!w) this.wide.set(c.fk, w = { l: [], parts: [], k: -1 }); const e = { a, s: 0, n: 0, on: 0, bit: 1 << w.parts.length }; for (const q of c.far) e.n += q[1] ? q[0].index.count : q[0].idx.length; if (a) { const s = a.geometry.boundingSphere; Object.assign(e, { x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius }); } e.w = w; w.l.push(...c.far); w.parts.push(e); this.list.push(e); }
    for (const [k, w] of this.wide) { let o = 0; for (const e of w.parts) { e.s = o; o += e.n; } if (!o) continue; w.m = mesh(Cells.join(w.l), 'far ' + k); w.m.material = [mat]; const s = w.m.geometry.boundingSphere; Object.assign(w, { x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius, l: null }); } for (const c of this.c.values()) c.near = c.far = null; }
  // near shape inside the line, far shape outside it, with a little give so nothing flickers between the two
  pick(cp, lim = 0) { const far = lim || this.far; for (const c of this.list) { if (!c.a) continue; const d = Math.hypot(c.x - cp.x, c.y - cp.y, c.z - cp.z) - c.r; c.on = d < this.near + (c.on ? 8 : 0) ? 1 : 0; c.a.visible = !!c.on; }
    for (const w of this.wide.values()) { if (!w.m) continue; const d = Math.hypot(w.x - cp.x, w.y - cp.y, w.z - cp.z) - w.r; w.m.visible = d < far; if (!w.m.visible) continue; let k = 0; for (const e of w.parts) if (e.on) k |= e.bit; if (k === w.k) continue; w.k = k; const g = w.m.geometry; g.clearGroups(); let s = -1, n = 0; for (const e of w.parts) { if (e.on || !e.n) { if (n) g.addGroup(s, n, 0); s = -1; n = 0; continue; } if (s < 0) s = e.s; n += e.n; } if (n) g.addGroup(s, n, 0); } }
}
// which headset is this? The first Quest calls itself just "Quest"; its graphics chip is an Adreno 540.
export function headset() { const ua = navigator.userAgent; let gpu = ''; try { const g = document.createElement('canvas').getContext('webgl'), e = g?.getExtension('WEBGL_debug_renderer_info'); gpu = String((e && g.getParameter(e.UNMASKED_RENDERER_WEBGL)) || g?.getParameter(g.RENDERER) || ''); g?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { } const xr = /OculusBrowser|Quest|Pico|Wolvic/i.test(ua); if (!xr) return 0; if (/Adreno[^\d]*5\d\d/i.test(gpu) || /Quest(?!\s*(\d|Pro))/i.test(ua) && !/Adreno[^\d]*[67]\d\d/i.test(gpu) || /Pacific/i.test(ua)) return 1; return 2; }
