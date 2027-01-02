// Light, air and surfaces shared by everything on screen: sun, haze, deep water, caustics, noise, film color.
import * as T from '../lib/three.module.min.js';
import { vnoise, fbm, clamp, smooth } from './util.js'; import { LITE, L, dressLite } from './lite.js';
export { T };
const tex = (S, f, o = {}) => { const d = new Uint8Array(S * S * 4); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const c = f(i / S, j / S), k = (j * S + i) * 4; for (let q = 0; q < 4; q++) d[k + q] = clamp(Math.round((c[q] ?? 1) * 255), 0, 255); } const t = new T.DataTexture(d, S, S); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = o.aniso || 4; if (o.srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t; };
// noise that tiles: four copies blended across the edges
const tile = (f, u, v, n) => { const a = f(u * n, v * n), b = f(u * n - n, v * n), c = f(u * n, v * n - n), d = f(u * n - n, v * n - n), s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + d * s) * t; };
let N = null;
export function noiseTex() { // r: broad, g: fine, b: broken cells, a: streaks
  if (N) return N; const S = 256, C = 14, pts = []; for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) pts.push([(i + .5 + vnoise(i * 7.3 + 1, j * 5.1) * .5) / C, (j + .5 + vnoise(i * 3.1, j * 9.7 + 4) * .5) / C]);
  N = tex(S, (u, v) => { let m = 9, m2 = 9; const ci = Math.floor(u * C), cj = Math.floor(v * C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const p = pts[((cj + b + C) % C) * C + (ci + a + C) % C]; let dx = Math.abs(u - p[0]), dy = Math.abs(v - p[1]); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const d = Math.hypot(dx, dy) * C; if (d < m) { m2 = m; m = d; } else if (d < m2) m2 = d; } return [.5 + tile((x, y) => fbm(x, y, 5), u, v, 5) * .9, .5 + tile((x, y) => fbm(x, y, 4), u, v, 26) * .9, clamp((m2 - m) * 1.1, 0, 1), .5 + tile((x, y) => fbm(x * 6, y * .5, 4), u, v, 8) * .9]; }, { aniso: 8 }); return N;
}
let CA = null;
function causticTex() { if (CA) return CA; const S = 256; return CA = tex(S, (u, v) => { let x = u * 6.2831 - 25, y = v * 6.2831 - 25, a = x, b = y, c = 1; const inten = .0052; for (let n = 0; n < 5; n++) { const t = 3.5 / (n + 1) * .9 + n; const a2 = x + Math.cos(t - a) + Math.sin(t + b), b2 = y + Math.sin(t - b) + Math.cos(t + a); a = a2; b = b2; c += 1 / Math.hypot(x / (Math.sin(a + t) / inten), y / (Math.cos(b + t) / inten)); } c /= 5; c = 1.17 - Math.pow(c, 1.4); const k = clamp(Math.pow(Math.abs(c), 8), 0, 1); return [k, k, k, 1]; }); }
export const SUN = new T.Vector3(-.52, .50, .69).normalize();
export const U = {
  gTime: { value: 0 }, gSun: { value: SUN }, gSunCol: { value: new T.Color(1, .80, .56) }, gNoise: { value: null }, gCaus: { value: null }, gSea: { value: 0 }, gHaze: { value: new T.Color(.62, .70, .80) }, gGlow: { value: new T.Color(1.15, .74, .42) },
  gDeep: { value: new T.Color(.016, .115, .145) }, gDens: { value: .00105 }, gWet: { value: 0 }, gRim: { value: 1 }, gLow: { value: 0 }
};
export function prepare() { U.gNoise.value = noiseTex(); U.gCaus.value = causticTex(); if (LITE.on) for (const k of ['gTime', 'gWet', 'gNoise', 'gCaus', 'gSea']) L[k] = U[k]; }
const GLOB = `uniform float gTime,gSea,gDens,gWet,gRim,gLow; uniform vec3 gSun,gSunCol,gHaze,gGlow,gDeep; uniform sampler2D gNoise,gCaus;`;
export const FOG = `
vec3 airAt(vec3 dir){ float s=max(dot(dir,gSun),0.); float up=clamp(dir.y*1.6+.12,0.,1.); vec3 c=mix(gHaze,vec3(.30,.47,.74),up*.55); return c+gGlow*(pow(s,6.)*.34+pow(s,60.)*.5); }
vec3 air(vec3 col, vec3 wp){
  vec3 v=wp-cameraPosition; float d=length(v); vec3 dir=v/max(d,1e-3); float ya=cameraPosition.y-gSea, yb=wp.y-gSea;
  float wet=0.; if(ya<0.&&yb<0.) wet=d; else if(ya<0.||yb<0.) wet=d*min(ya,yb)/(min(ya,yb)-max(ya,yb)); float dry=d-wet;
  if(wet>0.){ vec3 ext=vec3(.052,.0175,.0135); vec3 tr=exp(-ext*wet); float dep=clamp(-min(ya,yb)/20.,0.,1.); float s=max(dot(dir,gSun),0.); vec3 body=mix(vec3(.05,.33,.37),gDeep*1.5,dep*.85)*(.75+.5*clamp(dir.y+.35,0.,1.))+vec3(.32,.42,.30)*pow(s,5.)*.35*(1.-dep*.6); col=col*tr+body*(1.-exp(-wet*.021)); }
  float y0=max(min(ya,yb),0.), y1=max(ya,yb), h=max(y1-y0,.01); float k=.028; float dens=gDens*(exp(-k*y0)-exp(-k*y1))/(k*h); float f=1.-exp(-dry*dens*(1.+gWet*2.)); 
  return mix(col, airAt(dir), clamp(f,0.,1.));
}`;
T.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
varying vec3 vAir;
#endif`;
T.ShaderChunk.fog_vertex = `#ifdef USE_FOG
vAir = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
T.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
varying vec3 vAir;
${GLOB}
${FOG}
#endif`;
T.ShaderChunk.fog_fragment = `#ifdef USE_FOG
gl_FragColor.rgb = air(gl_FragColor.rgb, vAir);
#endif`;
// tone and color of the finished picture: a soft shoulder, warm lights, slightly cool shade
export const FILM = `vec3 film(vec3 c){ c*=1.02; mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c=a*(c/.72); c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); c=clamp(b*c,0.,1.); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.13); c+=vec3(.012,.004,-.012)*smoothstep(.35,.9,l)+vec3(-.006,.0,.012)*(1.-smoothstep(0.,.35,l)); return clamp(c,0.,1.); }`;
T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', FILM + '\nvec3 CustomToneMapping( vec3 color ) { return film(color*toneMappingExposure); }');
export const FN = `
float hsh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
uniform highp sampler2DArray tAt;
// one of the painted material tiles: lightness, mask, slope x, slope y
vec4 tl(float l, vec2 q){ return texture(tAt,vec3(q,l)); }
// lean the surface by a painted slope: smooth, because only the map's own directions are measured on screen
vec3 tilt(vec3 N, vec3 p, vec2 q, vec2 m){ vec3 a=dFdx(p), b=dFdy(p); vec2 s=dFdx(q), t=dFdy(q); vec3 r1=cross(b,N), r0=cross(N,a), X=r1*s.x+r0*t.x, Y=r1*s.y+r0*t.y; float d=max(dot(X,X),dot(Y,Y)); float k=d<=0.?0.:inversesqrt(d); return normalize(X*(m.x*k)+Y*(m.y*k)+N); }
// keeps leaves from thinning out with distance
float cover(float a, vec2 q){ float l=log2(max(length(dFdx(q)),length(dFdy(q)))*512.+1e-5); return a*(1.+max(0.,l)*.24); }
`;
// sunlight that reaches a spot: cloud shade above, moving caustics and fading color below the sea
const LIT = `{ float dp=gSea-vAir.y; if(dp>0.){ vec2 q=vAir.xz+gSun.xz/gSun.y*dp; vec2 a=q*.105+vec2(gTime*.035,gTime*.021), b=q*.083-vec2(gTime*.027,-gTime*.03); float c=min(texture2D(gCaus,a).r,texture2D(gCaus,b).r); reflectedLight.directDiffuse*=(.42+c*4.6*exp(-dp*.045))*exp(-dp*vec3(.075,.022,.018)); reflectedLight.directSpecular*=exp(-dp*vec3(.12,.05,.045)); reflectedLight.indirectDiffuse*=exp(-dp*vec3(.05,.012,.010))*vec3(.8,1.05,1.05); } else { float cl=smoothstep(.36,.66,texture2D(gNoise,(vAir.xz+gSun.xz/gSun.y*(70.-vAir.y))*.0011+gTime*.0006).r); reflectedLight.directDiffuse*=mix(1.,.60,cl*.7); } }`;
const PI = 1;
let keyN = 0;
// Wrap a three material with the shared light and any extra shader pieces.
// o: {vh,vb,vn,fh,color,rough,normal,emit,light,uniforms}
export function dress(m, o = {}) {
  if (LITE.on) { const q = dressLite({ side: m.side, transparent: m.transparent, depthWrite: m.depthWrite, ...o, key: o.key || 'x' + (++keyN) }); m.dispose(); return q; }
  const key = 'k' + (o.key || ++keyN); m.fog = true;
  const pre = s => {
    Object.assign(s.uniforms, U, { tAt: L.tAt }, o.uniforms || {}); let v = s.vertexShader, f = s.fragmentShader; const std = f.includes('#include <lights_fragment_end>');
    if (o.vh) v = v.replace('#include <common>', '#include <common>\n' + GLOB + '\n' + o.vh); if (o.vn) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + o.vn); if (o.vb) v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + o.vb); if (o.ve) v = v.replace('#include <fog_vertex>', '#include <fog_vertex>\n' + o.ve);
    f = f.replace('#include <fog_pars_fragment>', '').replace('#include <common>', '#include <common>\n#include <fog_pars_fragment>\n' + FN + (o.fh || ''));
    if (o.color) f = f.replace('#include <color_fragment>', '#include <color_fragment>\n' + o.color); if (o.rough) f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + o.rough); if (o.normal) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + o.normal); if (o.emit) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + o.emit);
    if (std) f = f.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + LIT + (o.light || '')); s.vertexShader = v; s.fragmentShader = f; if (o.after) o.after(s);
  };
  m.onBeforeCompile = pre; m.customProgramCacheKey = () => key; void PI; return m;
}
export const std = (p, o) => dress(new T.MeshStandardMaterial(p), o);
// ---------------------------------------------------------------- sky
export function sky() {
  const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: U, vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: `varying vec3 vD; ${GLOB} vec3 dome(vec3 d){ float y=max(d.y,0.), s=max(dot(d,gSun),0.); vec3 zen=vec3(.095,.25,.56), mid=vec3(.33,.53,.80), hor=vec3(.86,.80,.74); vec3 c=mix(mid,zen,smoothstep(.12,.75,y)); c=mix(hor,c,smoothstep(-.02,.26,y)); c=mix(c,vec3(1.25,.80,.46),pow(s,5.)*.42*(1.-y*.6)); c+=vec3(1.5,1.0,.55)*pow(s,90.)*.8+vec3(60.,46.,30.)*smoothstep(.99955,.9998,s); return c; }
    float cl(vec2 p){ vec2 w=(texture2D(gNoise,p*1.7+.2).rg-.5)*.055; p+=w; return texture2D(gNoise,p).r*.50+texture2D(gNoise,p*2.9+.31).r*.27+texture2D(gNoise,p*8.3+.77).r*.15+texture2D(gNoise,p*23.+.13).r*.08; }
    ${FOG}
    void main(){ vec3 d=normalize(vD); vec3 c=dome(d); if(cameraPosition.y<gSea){ c=air(vec3(0.),cameraPosition+d*vec3(1.,min(1.,0.),1.)*260.); } else if(d.y>.012){ vec2 p=d.xz/(d.y+.14)*.072+gTime*.00022; float a=cl(p); float n=smoothstep(.535,.64,a); float th=smoothstep(.55,.80,a); float a2=cl(p+gSun.xz*.016); float lit=clamp((a-a2)*9.+.74-th*.42,0.,1.); vec3 cc=mix(vec3(.50,.55,.68),vec3(1.36,1.17,.98),lit)+vec3(1.3,.8,.45)*pow(max(dot(d,gSun),0.),14.)*(1.-th)*.9; cc=mix(vec3(.98,.90,.84),cc,smoothstep(.03,.34,d.y)); float k=n*smoothstep(.012,.10,d.y)*(1.-.35*smoothstep(.55,1.,d.y)); c=mix(c,cc,k*.95); vec2 w=d.xz/(d.y+.35)*.11; float ci=smoothstep(.50,.80,texture2D(gNoise,w*1.3+.4).r)*texture2D(gNoise,vec2(w.x*4.+w.y*2.,w.y*6.)).r*smoothstep(.25,.6,d.y); c=mix(c,vec3(1.05,1.02,1.02),ci*.22*(1.-k)); } if(gWet>0.) c=mix(c,vec3(.30,.35,.40),gWet*.7); gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
  const d = new T.Mesh(new T.SphereGeometry(10, 48, 32), m); d.frustumCulled = false; d.renderOrder = -10; d.name = 'sky'; return d;
}
export function envFrom(renderer) { // the light image every shiny thing reflects
  const s = new T.Scene(), g = new T.PMREMGenerator(renderer), k = sky(); k.material = k.material.clone(); k.material.uniforms = U; k.material.vertexShader = 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }'; k.material.depthWrite = false; s.add(k);
  const gr = new T.Mesh(new T.CylinderGeometry(9, 9, .1, 40), new T.MeshBasicMaterial({ color: new T.Color(.30, .27, .21) })); gr.position.y = -2.2; s.add(gr); const was = renderer.toneMapping; renderer.toneMapping = T.NoToneMapping; const r = g.fromScene(s, .02, .1, 40); renderer.toneMapping = was; g.dispose(); return r.texture;
}
export { tex, tile, smooth };
