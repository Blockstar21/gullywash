# Paints every surface in the game: road tiles and a stack of small material tiles. All of them repeat without a seam.
#   python3 tools/paint.py [names...]      writes assets/tex/*.webp   (needs numpy and Pillow)
import sys, os, numpy as np
from PIL import Image
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'tex'); os.makedirs(OUT, exist_ok=True)
F = np.float32
def rng(s): return np.random.default_rng(s)
_fc = {}
def freq(S):
    if S not in _fc:
        f = np.fft.fftfreq(S) * S; g = np.fft.rfftfreq(S) * S; _fc[S] = (f[:, None].astype(F), g[None, :].astype(F))
    return _fc[S]
def noise(S, seed, lo=1, hi=64, slope=1.0, ax=1.0, ay=1.0):
    "tiling noise, mean 0 and spread 1; ax, ay > 1 stretch it along x or y"
    fy, fx = freq(S); r = np.sqrt((fx * ax) ** 2 + (fy * ay) ** 2); w = np.where((r >= lo) & (r <= hi), 1 / np.maximum(r, 1e-3) ** slope, 0)
    n = np.fft.irfft2(np.fft.rfft2(rng(seed).standard_normal((S, S))) * w, s=(S, S)); n -= n.mean(); return (n / (n.std() + 1e-9)).astype(F)
def blur(a, s, sy=None):
    sy = s if sy is None else sy; S = a.shape[0]; fy, fx = freq(S); k = np.exp(-2 * (np.pi / S) ** 2 * ((fx * s) ** 2 + (fy * sy) ** 2)); return np.fft.irfft2(np.fft.rfft2(a) * k, s=a.shape).astype(F)
def grid(S): y, x = np.mgrid[0:S, 0:S].astype(F); return (x + .5) / S, (y + .5) / S
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t
def col(*c): return np.array(c, F)
def rgb(h): h = h.lstrip('#'); return (np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], F) / 255) ** 2.2
def tint(a, b, t): return a[None, None] * (1 - t[..., None]) + b[None, None] * t[..., None]
def cells(S, n, seed, jit=.9, my=None):
    "broken cells: nearest distance, edge distance, which cell, offset to its middle"
    my = my or n; R = rng(seed); px = (R.random((my, n)) - .5) * jit + .5; py = (R.random((my, n)) - .5) * jit + .5; u, v = grid(S); X, Y = u * n, v * my; ix, iy = np.floor(X).astype(int), np.floor(Y).astype(int); d1 = np.full((S, S), 9, F); d2 = d1.copy(); idn = np.zeros((S, S), int); ox = d1 * 0; oy = d1 * 0
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            cx, cy = ix + a, iy + b; k = (cy % my) * n + cx % n; dx = cx + px.ravel()[k] - X; dy = (cy + py.ravel()[k] - Y) * (n / my if False else 1); d = np.sqrt(dx * dx + dy * dy); m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); idn = np.where(m, k, idn); ox = np.where(m, dx, ox); oy = np.where(m, dy, oy); d1 = np.where(m, d, d1)
    return d1, d2 - d1, idn, ox, oy
def hsh(k, s=0): return rng(1000 + s).random(int(k.max()) + 1).astype(F)[k]
def warp(a, dx, dy):
    S = a.shape[0]; y, x = np.mgrid[0:S, 0:S]; fx = x + dx; fy = y + dy; x0 = np.floor(fx).astype(int); y0 = np.floor(fy).astype(int); tx = fx - x0; ty = fy - y0
    if a.ndim == 3: tx = tx[..., None]; ty = ty[..., None]
    g = lambda i, j: a[(y0 + j) % S, (x0 + i) % S]; return (g(0, 0) * (1 - tx) + g(1, 0) * tx) * (1 - ty) + (g(0, 1) * (1 - tx) + g(1, 1) * tx) * ty
def slope(h): return (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2   # h in pixels
def normal(h, k=1): gx, gy = slope(h); n = np.stack([-gx * k, gy * k, np.ones_like(h)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)
def cavity(h, r=6, k=.25): return np.clip(1 + (h - blur(h, r)) * k, .35, 1.25)
def relit(h, k=.35): gx, gy = slope(h); return np.clip(1 + (gx * .75 + gy * .66) * k, .45, 1.6)   # light from the upper left, painted in for headsets
def enc(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
def save(name, a, q=88): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name + '.webp'), quality=q, method=6)
def half(a): return (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4

# ---------------------------------------------------------------- roads: c color (linear), h height in pixels, r roughness
def bonded(S, nx, ny, off=.5, gap=.045, seed=1, wob=.0, jx=0.):
    "rows of blocks: returns distance to the edge in blocks' own px, id, and place inside"
    u, v = grid(S); u = u + noise(S, seed + 5, 1, 12, 1.2) * wob; v = v + noise(S, seed + 6, 1, 12, 1.2) * wob; Y = v * ny; r = np.floor(Y).astype(int) % ny; X = u * nx + (r % 2) * off
    if jx: # blocks of uneven length
        R = rng(seed); cuts = np.sort(((np.arange(nx)[None] + (R.random((ny, nx)) - .5) * jx) / nx) % 1, 1); U = (u + R.random(ny)[r]) % 1; k = np.zeros((S, S), int); lo = np.zeros((S, S), F) - 1; hi = np.zeros((S, S), F) + 2
        for i in range(nx): c = cuts[r, i]; lo = np.where((c <= U) & (c > lo), c, lo); hi = np.where((c > U) & (c < hi), c, hi)
        lo2 = np.where(lo < 0, cuts[r, nx - 1] - 1, lo); hi2 = np.where(hi > 1, cuts[r, 0] + 1, hi); for_id = np.sum(cuts[r] <= U[..., None], -1) % nx; fx = (U - lo2) / (hi2 - lo2); wpx = (hi2 - lo2) * S; idn = r * nx + for_id
    else: fx = X % 1; wpx = np.full((S, S), S / nx, F); idn = r * nx + np.floor(X).astype(int) % nx
    fy = Y % 1; hpx = S / ny; ex = np.minimum(fx, 1 - fx) * wpx; ey = np.minimum(fy, 1 - fy) * hpx; return ex, ey, idn, fx - .5, fy - .5, wpx, hpx
def rounded(ex, ey, rad):
    a = np.maximum(rad - ex, 0); b = np.maximum(rad - ey, 0); return rad - np.sqrt(a * a + b * b)   # 0 at the edge, rad inside
def brick(S=1024):
    ex, ey, i, fx, fy, w, hh = bonded(S, 11, 22, seed=3, wob=.0011); n = noise(S, 1, 4, 200, .9); f = noise(S, 2, 40, 500, .4); big = noise(S, 3, 1, 9, 1); e = rounded(ex + n * .9, ey + n * .9, 9); inn = sm(1.6, 4.2, e); dome = sm(0, 9, e); t = hsh(i, 1); t2 = hsh(i, 2)
    c = tint(rgb('#84503f'), rgb('#9d6a55'), t); c = mix(c, tint(rgb('#654038'), rgb('#745044'), t2), (t2 > .78)[..., None] * .8); c = mix(c, rgb('#b98468')[None, None], ((t > .86) * .55)[..., None]); c = c * (1 + .13 * n + .10 * f)[..., None]; pit = sm(1.5, 2.6, noise(S, 7, 20, 120, .5)); c *= (1 - .45 * pit)[..., None]
    c = mix(c, c * .35 + rgb('#b7a58c')[None, None] * .45, (sm(.9, 2.4, noise(S, 8, 2, 30, .9)) * .35)[..., None]); mort = tint(rgb('#6b5f50'), rgb('#8f806a'), sm(-1, 1, noise(S, 9, 10, 300, .5))); c = mix(mort, c, inn[..., None]); c = mix(c, rgb('#4c5232')[None, None], ((1 - inn) * sm(.5, 1.6, big) * .6)[..., None])
    h = inn * 3.5 + dome * 2.2 + (hsh(i, 3) - .5) * 1.4 * inn + fx * (hsh(i, 4) - .5) * 3 * inn + fy * (hsh(i, 5) - .5) * 2 * inn + n * .35 + f * .22 - pit * 1.6 * inn; r = mix(.92, .74, inn) + n * .03; return c, h, r, 2.4, 2.4
def setts(S=1024):
    ex, ey, i, fx, fy, w, hh = bonded(S, 11, 15, seed=12, wob=.0022, jx=.5); n = noise(S, 21, 3, 160, .9); f = noise(S, 22, 40, 500, .35); e = rounded(ex + n * 1.6, ey + n * 1.6, 17); inn = sm(2.0, 6, e); dome = np.sqrt(np.clip(e / 17, 0, 1)); t = hsh(i, 1); t2 = hsh(i, 2)
    c = tint(rgb('#75706a'), rgb('#a59a8a'), t); c = mix(c, rgb('#8d7a68')[None, None], ((t2 > .7) * .6)[..., None]); c = mix(c, rgb('#5d6066')[None, None], ((t2 < .2) * .6)[..., None]); sp = noise(S, 23, 120, 512, 0); c *= (1 + .11 * n + .10 * f + .10 * np.clip(sp, -1.4, 1.8))[..., None]
    soil = tint(rgb('#4a4032'), rgb('#6e6049'), sm(-1, 1, noise(S, 24, 20, 400, .5))); moss = sm(-.3, 1.1, noise(S, 25, 1, 10, 1) + .35 * n); soil = mix(soil, tint(rgb('#3c4520'), rgb('#69713a'), sm(-1, 1, f)), (moss * .85)[..., None]); c = mix(soil, c, inn[..., None]); c *= (.72 + .28 * sm(0, .8, dome))[..., None]
    h = dome * 9 + (hsh(i, 3) - .5) * 2.2 * inn + fx * (hsh(i, 4) - .5) * 6 * inn + fy * (hsh(i, 5) - .5) * 4 * inn + n * .8 * inn + f * .35; r = mix(.95, .66, inn) + n * .04; return c, h, r, 2.8, 2.8
def walk(S=1024):
    ex, ey, i, fx, fy, w, hh = bonded(S, 4, 5, seed=37, wob=.0009, jx=.45); n = noise(S, 31, 2, 200, 1); f = noise(S, 32, 40, 512, .3); e = rounded(ex + n * .8, ey + n * .8, 7); inn = sm(1.5, 4, e); t = hsh(i, 1); c = tint(rgb('#a39a8b'), rgb('#beb4a2'), t); c = mix(c, rgb('#a98f78')[None, None], ((hsh(i, 2) > .74) * .5)[..., None]); stain = sm(.3, 1.8, noise(S, 33, 1, 14, 1)); c *= (1 + .09 * n + .07 * f - .16 * stain)[..., None]; cr = np.abs(noise(S, 34, 2, 40, 1.1)); crack = (1 - sm(0, .035, cr)) * (hsh(i, 6) > .7); c = mix(tint(rgb('#5a5143'), rgb('#6a6a46'), stain), c, inn[..., None]); c *= (1 - .5 * crack)[..., None]
    h = inn * 4 + sm(0, 7, e) * 2 + (hsh(i, 3) - .5) * 1.5 * inn + n * .35 + f * .3 - crack * 2; r = mix(.95, .8, inn); return c, h, r, 2.6, 2.6
def shell(S=1024):
    n = noise(S, 41, 1, 24, 1); f = noise(S, 42, 30, 400, .6); dirt = tint(rgb('#7a6650'), rgb('#9c866a'), sm(-1.4, 1.4, n + .5 * f)); c = dirt * (1 + .12 * f)[..., None]; h = n * 2.2 + f * .6; r = np.full((S, S), .95, F)
    for q, (m, sd, sz, den) in enumerate([(150, 43, .36, .62), (78, 44, .36, .5), (40, 45, .30, .30), (24, 46, .25, .16)]): # bits of shell and stone, small to large
        d1, _, i, ox, oy = cells(S, m, sd, .8); a = hsh(i, 1) * 6.283; x = ox * np.cos(a) + oy * np.sin(a); y = -ox * np.sin(a) + oy * np.cos(a); asp = .55 + .5 * hsh(i, 2); rr = np.sqrt((x / asp) ** 2 + (y * 1.15) ** 2) + .05 * noise(S, 50 + q, 20, 200, .5); on = (hsh(i, 3) < den) * sm(sz, sz - .07, rr); t = hsh(i, 4); cc = tint(rgb('#a8987f'), rgb('#e9e0cd'), t); cc = mix(cc, rgb('#8a7a68')[None, None], ((hsh(i, 5) > .72) * .7)[..., None]); cc = mix(cc, rgb('#c9a48c')[None, None], ((hsh(i, 5) < .1) * .6)[..., None]); rib = np.sin(np.arctan2(y, x + sz * .9) * 26) * (hsh(i, 6) > .5); cc *= (1 + .10 * rib + .08 * f - .25 * sm(sz * .55, sz, rr))[..., None]; sh = sm(sz + .16, sz - .02, rr) * (hsh(i, 3) < den); c *= (1 - .38 * sh * (1 - on))[..., None]; c = mix(c, cc, on[..., None]); h = h + on * (1 - rr / sz * .6) * (S / m) * .32 + on * rib * .3
    return c, h, r - .12 * sm(0, 1, c[..., 0]), 3.2, 3.2
def planks(S=1024, warm=1.):
    u, v = grid(S); N = 12; Y = v * N; r = np.floor(Y).astype(int); fy = Y % 1; R = rng(61); sh = R.random(N)[r]; g = noise(S, 61, 2, 300, .8, ax=7.); g2 = noise(S, 62, 12, 512, .5, ax=12.); off = (R.random(N) * S).astype(int); g = np.stack([np.roll(g[y], off[int(y / S * N)]) for y in range(S)]); g2 = np.stack([np.roll(g2[y], off[int(y / S * N)] * 2) for y in range(S)]); px = S / N; ey = np.minimum(fy, 1 - fy) * px
    joint = ((u * 1 + R.random(N)[r]) % 1); ex = np.minimum(joint, 1 - joint) * S; e = rounded(ex + 2 + g * .5, ey + g2 * .5, 6); inn = sm(2.2, 4.4, e); c = tint(rgb('#7d6f60'), rgb('#a8947a'), sh); c = mix(c, rgb('#8c6f52')[None, None], ((R.random(N)[r] > .6) * .55 * warm)[..., None]); c *= (1 + .17 * g + .13 * g2)[..., None]; crack = sm(1.5, 2.3, noise(S, 64, 6, 200, .6, ax=18.)); knot = np.zeros((S, S), F); kr = np.zeros((S, S), F)
    for k in range(16): cx, cy = R.random(), (R.integers(N) + .3 + .4 * R.random()) / N; dx = np.abs(u - cx); dx = np.minimum(dx, 1 - dx) * S; dy = (v - cy) * S; d = np.sqrt((dx * .55) ** 2 + dy ** 2); s0 = 5 + 6 * R.random(); knot = np.maximum(knot, sm(s0, s0 * .5, d)); kr += np.sin(d * .75) * np.exp(-d / (s0 * 2.4))
    c *= (1 - .5 * knot + .13 * kr - .5 * crack)[..., None]; nail = np.zeros((S, S), F)
    for a in (.125, .375, .625, .875):
        for b in (.24, .76): d = np.sqrt(((u - a) * S) ** 2 + ((fy - b) * px) ** 2); nail = np.maximum(nail, sm(4.6, 3.2, d)); c *= (1 - .35 * sm(22, 3, np.abs((u - a) * S) * 2.6 + np.maximum((b - fy) * px, 0) * 40 + np.abs(fy - b) * px * .5) * (fy >= b))[..., None]
    c = mix(c, rgb('#4b4038')[None, None], (nail * .85)[..., None]); c *= (.16 + .84 * inn)[..., None]; h = inn * 7 + sm(0, 6, e) * 2 + (sh - .5) * 2.5 * inn + g * .55 + g2 * .5 - crack * 2.4 - nail * 1.2; return c, h, .84 + .06 * g2 * .3, 3.4, 3.4
def sand(S=1024, sea=False):
    u, v = grid(S); n = noise(S, 71, 1, 10, 1.3); f = noise(S, 72, 100, 512, 0); m = noise(S, 73, 6, 60, .8); ph = (v * (9 if sea else 14) + u * 2) * 6.2832 + n * 2.3; rip = (np.sin(ph) + .28 * np.sin(2 * ph + .9)); k = sm(-.9, .9, noise(S, 74, 1, 5, 1)) * (1 if sea else .55); a, b = ('#8f8360', '#b5a67c') if sea else ('#b59c74', '#d6c199'); c = tint(rgb(a), rgb(b), sm(-1.9, 1.9, rip * k * 1.25 + m * .22)); c *= (1 + .07 * f + .02 * m)[..., None]; h = rip * k * (7 if sea else 4.2) + m * .35 + f * .4; r = np.full((S, S), .94, F)
    for m2, sd, sz, den, pal in ([(26, 75, .2, .22, ('#d9cfbb', '#8f8674')), (11, 76, .34, .45, ('#6f6c60', '#a49a84'))] if sea else [(34, 75, .17, .16, ('#eadfc9', '#9c8f7c')), (18, 77, .13, .12, ('#c98f74', '#f0e6d6'))]):
        d1, _, i, ox, oy = cells(S, m2, sd, .8); a2 = hsh(i, 1) * 6.283; x = ox * np.cos(a2) + oy * np.sin(a2); y = -ox * np.sin(a2) + oy * np.cos(a2); q = .6 + .5 * hsh(i, 2); rr = np.sqrt((x / q) ** 2 + y * y) + .035 * noise(S, sd + 9, 8, 90, .8); on = (hsh(i, 3) < den) * sm(sz, sz - .05, rr); cc = tint(rgb(pal[0]), rgb(pal[1]), hsh(i, 4)) * (1 + .1 * f + .12 * m - .25 * sm(sz * .5, sz, rr))[..., None]; sh = sm(sz + .1, sz, rr) * (hsh(i, 3) < den); c *= (1 - .35 * sh * (1 - on))[..., None]; c = mix(c, cc, on[..., None]); h += on * np.sqrt(np.clip(1 - (rr / sz) ** 2, 0, 1)) * S / m2 * .16
    return c, h, r, 4, 4
def copper(S=1024):
    u, v = grid(S); X, Y = u * 3, v * 2; ix, iy = np.floor(X).astype(int), np.floor(Y).astype(int); fx, fy = X % 1, Y % 1; i = iy * 3 + ix; ex = np.minimum(fx, 1 - fx) * S / 3; ey = np.minimum(fy, 1 - fy) * S / 2; e = rounded(ex, ey, 5); inn = sm(1.5, 3, e); n = noise(S, 81, 2, 60, 1); f = noise(S, 82, 30, 512, .3); br = noise(S, 83, 20, 512, .2, ay=14.); st = noise(S, 84, 2, 80, .8, ay=5.); riv = np.zeros((S, S), F); ro = riv.copy()
    for k in range(7):
        for ax in (0, 1):
            t = (k + .5) / 7; dx = np.minimum(np.abs(fx - t) * S / 3, 9e9) if ax else np.abs(ex - 15); dy = np.abs(ey - 15) if ax else np.abs(fy - t) * S / 2; d = np.sqrt(dx * dx + dy * dy); riv = np.maximum(riv, np.sqrt(np.clip(1 - (d / 7.5) ** 2, 0, 1))); ro = np.maximum(ro, sm(15, 7, d))
    t = hsh(i, 1); c = tint(rgb('#9c5636'), rgb('#c27c52'), t) * (1 + .14 * n + .10 * br + .05 * f)[..., None]; c = mix(c, rgb('#5c3626')[None, None], (sm(.5, 1.7, n + .4 * st) * .6)[..., None]); ver = np.clip(sm(.65, 2.1, st * .8 + .5 * noise(S, 85, 3, 40, 1)) * .75 + ro * .5 * (1 - riv) * sm(-.6, .8, n) + (1 - sm(3, 20, e)) * .5 * sm(-.8, .8, st), 0, 1); c = mix(c, tint(rgb('#4a7f70'), rgb('#86ab98'), sm(-1.2, 1.2, f + n * .5)), (ver * .86)[..., None]); c *= (.2 + .8 * inn)[..., None]; c *= (1 + .25 * riv - .25 * ro * (1 - sm(0, .2, riv)))[..., None]
    h = inn * 3 + riv * 6 + n * 1.1 + br * .25 + (hsh(i, 3) - .5) * 2; return c, h, np.clip(.34 + .5 * ver + .08 * n, .2, .95), 4.2, 4.0
ROADS = dict(brick=brick, stone=setts, walk=walk, shell=shell, planks=planks, sand=sand, seabed=lambda: sand(sea=True), copper=copper)

# ---------------------------------------------------------------- small material tiles. Each gives: lightness (1 leaves the paint alone), mask, height in px, roughness shift
D = 1024
def L_soft():  n = noise(D, 101, 2, 40, 1); f = noise(D, 102, 30, 500, .4); return 1 + .09 * n + .05 * f, n * 0 + 1, n * 1.2 + f * .6, f * .03
def L_board():  # lapped boards under old paint
    u, v = grid(D); N = 7; Y = v * N; r = np.floor(Y).astype(int); fy = Y % 1; R = rng(111); g = noise(D, 111, 4, 400, .7, ax=10.); g = np.stack([np.roll(g[y], int(R.integers(D)) * 0 + int(y / D * N) * 377) for y in range(D)]); lap = sm(0, .05, fy) ; sh = .42 + .58 * sm(0, .10, fy); chip = sm(1.55, 1.9, noise(D, 112, 5, 90, .7, ax=2.2) + .6 * (1 - sm(0, .12, fy))); m = (.97 + .08 * (R.random(N)[r] - .5) + .05 * g + .05 * noise(D, 113, 2, 20, 1)) * sh; m = m * (1 - .28 * chip); return m, 1 - chip, (1 - fy) * 9 * lap + g * .5 - chip * 1.1, .04 * g + .12 * chip
def L_timber(): g = noise(D, 121, 3, 300, .85, ax=8.); g2 = noise(D, 122, 20, 512, .4, ax=14.); cr = sm(1.3, 2.3, noise(D, 123, 5, 180, .7, ax=16.)); return (1 + .2 * g + .13 * g2) * (1 - .55 * cr), 1 - cr, g * 1.6 + g2 * .9 - cr * 5, .05 * g2
def L_rock():  # broken stone: big tilted faces, smaller ones on them, beds running level, deep cracks where blocks part
    def faces(n, my, seed, wob):
        d, e, k, ox, oy = cells(D, n, seed, .95, my); y, x = np.mgrid[0:D, 0:D]; wx, wy = noise(D, seed + 1, 2, 40, 1.1) * wob, noise(D, seed + 2, 2, 40, 1.1) * wob; yi, xi = (y + wy).astype(int) % D, (x + wx).astype(int) % D; e, k, ox, oy = e[yi, xi], k[yi, xi], ox[yi, xi], oy[yi, xi]; a = hsh(k, seed) * 6.283; q = .35 + .65 * hsh(k, seed + 3); return (np.cos(a) * ox + np.sin(a) * oy * 1.3) * q + (hsh(k, seed + 4) - .5) * .7, e, k, np.cos(a + 2.4) * q
    f1, e1, k1, s1 = faces(4, 7, 131, 9); f2, e2, k2, s2 = faces(10, 16, 141, 6); f3, e3, k3, s3 = faces(25, 36, 151, 3); n = noise(D, 135, 8, 400, .9); bed = noise(D, 134, 2, 60, .9, ax=5.); h = f1 * 46 + f2 * 17 + f3 * 5 + n * 1.3 + bed * 2.2; c1 = 1 - sm(.0, .075, e1 + n * .008); c2 = (1 - sm(0, .07, e2 + n * .01)) * sm(.35, .7, hsh(k2, 5)); h = h - c1 * 16 - c2 * 6
    m = (1.0 + .30 * s1 + .24 * s2 + .10 * s3 + .14 * (hsh(k1, 7) - .5) + .12 * (hsh(k2, 8) - .5) + .07 * n + .09 * bed + .05 * noise(D, 136, 60, 512, .2)) * (1 - .55 * c1) * (1 - .26 * c2) * np.clip(1 + (h - blur(h, 16)) * .022, .55, 1.28); return np.clip(m, .18, 1.7), 1 - np.maximum(c1, c2), h, .05 * n
def L_brick():
    ex, ey, i, fx, fy, w, hh = bonded(D, 8, 24, seed=141, wob=.001); n = noise(D, 141, 4, 200, .8); e = rounded(ex + n, ey + n, 6); inn = sm(1.5, 4, e); t = hsh(i, 1); return mix(1.5 + .1 * n, (.72 + .5 * t) * (1 + .13 * n), inn), inn, inn * 5 + (hsh(i, 2) - .5) * 2 * inn + n * .6, n * .04
def L_shingle():
    u, v = grid(D); N = 12; Y = v * N; r = np.floor(Y).astype(int); fy = Y % 1; R = rng(151); M = 11; cuts = np.sort(((np.arange(M)[None] + (R.random((N, M)) - .5) * .5) / M) % 1, 1); k = np.sum(cuts[r] <= u[..., None], -1) % M; d = np.min(np.minimum(np.abs(cuts[r] - u[..., None]), 1 - np.abs(cuts[r] - u[..., None])), -1) * D; i = r * M + k; g = noise(D, 152, 6, 400, .6, ay=9.); edge = sm(.5, 3, d); rag = fy + (hsh(i, 3) - .5) * .12 + g * .01; lip = sm(.02, .11, rag); t = hsh(i, 1); m = (.68 + .55 * t) * (1 + .14 * g) * (.35 + .65 * edge) * (.38 + .62 * lip); return m, t, (1 - fy) * 12 * lip * edge + g * .8 + t * 2, .04 * g
def leaves(S, n, seed, ln, wd, curl=.25, twig=14, fill=1.0):
    "a spray of leaves seen close: lightness, cover, height"
    R = rng(seed); m = np.ones((S, S), F) * .8; al = np.zeros((S, S), F); h = al.copy(); Y, X = np.mgrid[0:S, 0:S].astype(F); c = S / 2
    def stroke(x0, y0, x1, y1, w, z):
        n2 = int(max(abs(x1 - x0), abs(y1 - y0)) / 2) + 2
        for q in np.linspace(0, 1, n2): x = x0 + (x1 - x0) * q; y = y0 + (y1 - y0) * q; i0, i1, j0, j1 = [int(np.clip(t, 0, S)) for t in (y - w - 1, y + w + 2, x - w - 1, x + w + 2)]; d = np.hypot(X[i0:i1, j0:j1] - x, Y[i0:i1, j0:j1] - y); on = d < w; al[i0:i1, j0:j1][on] = 1; m[i0:i1, j0:j1][on] = .42; h[i0:i1, j0:j1][on] = z
    tips = []
    for t in range(twig):
        a = t / twig * 6.283 + R.random() * .5; r = S * (.16 + .29 * R.random()); x, y = c + np.cos(a) * S * .03, c + np.sin(a) * S * .03
        for q in range(5): a2 = a + (R.random() - .5) * .7; x1, y1 = x + np.cos(a2) * r / 5, y + np.sin(a2) * r / 5; stroke(x, y, x1, y1, 3.2 - q * .45, 1); tips.append((x1, y1, a2)); x, y = x1, y1
    order = sorted(range(n), key=lambda _: R.random())
    for q in order:
        tx, ty, ta = tips[R.integers(len(tips))]; a = ta + (R.random() - .5) * 2.6; L = S * ln * (.7 + .6 * R.random()); W = L * wd * (.8 + .4 * R.random()); x0, y0 = tx + np.cos(a) * L * .5 + (R.random() - .5) * S * .05, ty + np.sin(a) * L * .5 + (R.random() - .5) * S * .05
        if np.hypot(x0 - c, y0 - c) > S * .5 - L * .5: continue
        b = int(L * .6) + 2; i0, i1, j0, j1 = [int(np.clip(t, 0, S)) for t in (y0 - b, y0 + b, x0 - b, x0 + b)]; dx = X[i0:i1, j0:j1] - x0; dy = Y[i0:i1, j0:j1] - y0; u = dx * np.cos(a) + dy * np.sin(a); v = -dx * np.sin(a) + dy * np.cos(a); v = v - curl * u * u / L * (1 if R.random() < .5 else -1); t = u / L + .5; prof = W * .5 * np.sin(np.clip(t, 0, 1) ** .85 * np.pi) ** .8; on = (t > 0) & (t < 1) & (np.abs(v) < prof); z = R.random(); s = v / np.maximum(prof, 1); lite = (.62 + .62 * z) * (1 + .16 * s * (1 if R.random() < .5 else -1)) * (1 - .22 * np.exp(-np.abs(v) / 1.3)) * (1 + .05 * np.sin(u * .9 + np.abs(v) * 1.2)) * (.82 + .25 * t)
        # a soft shadow on what lies under it
        sd = (t > -.1) & (t < 1.1) & (np.abs(v) < prof + 5) & ~on; m[i0:i1, j0:j1][sd] *= .80; m[i0:i1, j0:j1][on] = lite[on]; al[i0:i1, j0:j1][on] = 1; h[i0:i1, j0:j1][on] = (z * 6 + (1 - s * s) * 2.5)[on]
    return m, al, h
def L_leaf():  # fine twigs with leaves set along them and daylight between: one whole cluster, so a crown has no big flat leaves
    R = rng(161); S = D; m = np.ones((S, S), F) * .8; al = np.zeros((S, S), F); h = al.copy(); Y, X = np.mgrid[0:S, 0:S].astype(F); c = S / 2; todo = []
    def dot(x, y, w, z): i0, i1, j0, j1 = [int(np.clip(t, 0, S)) for t in (y - w - 1, y + w + 2, x - w - 1, x + w + 2)]; on = np.hypot(X[i0:i1, j0:j1] - x, Y[i0:i1, j0:j1] - y) < w; al[i0:i1, j0:j1][on] = 1; m[i0:i1, j0:j1][on] = .5; h[i0:i1, j0:j1][on] = z
    def twig(x, y, a, L, w, lev, z):
        n = int(L / 6); bend = (R.random() - .5) * 1.6 / max(n, 1)
        for q in range(n):
            t = q / n; a += bend + (R.random() - .5) * .07; x += np.cos(a) * 6; y += np.sin(a) * 6; dot(x, y, w * (1 - .6 * t), z); dot(x - np.cos(a) * 3, y - np.sin(a) * 3, w * (1 - .6 * t), z)
            if lev == 0 and q % 11 == 7 and t < .85: twig(x, y, a + (.75 + .5 * R.random()) * (1 if R.random() < .5 else -1), L * (.30 + .25 * R.random()), w * .6, 1, z + .1)
            if q % 3 == 2 and (lev or t > .04): sd = 1 if (q // 3) % 2 else -1; todo.append((x, y, a + sd * (.55 + .5 * R.random()), S * (.030 + .016 * R.random()), z + R.random() * .5))
        todo.append((x, y, a, S * .04, z + .5))
    N = 24
    for t in range(N):
        a = (t + R.random() * .8) / N * 6.283; r0 = S * (.02 + .10 * R.random()); twig(c + np.cos(a) * r0, c + np.sin(a) * r0, a + (R.random() - .5) * .5, S * (.17 + .23 * R.random() ** .8), 3.0, 0, R.random())
    todo.sort(key=lambda q: q[4])
    for x, y, a, L, z in todo:
        x0, y0 = x + np.cos(a) * L * .55, y + np.sin(a) * L * .55; W = L * (.34 + .10 * R.random()); b = int(L * .7) + 3; i0, i1, j0, j1 = [int(np.clip(t, 0, S)) for t in (y0 - b, y0 + b, x0 - b, x0 + b)]
        if i1 <= i0 or j1 <= j0 or min(x0, y0) < L * .6 or max(x0, y0) > S - L * .6: continue
        cu = (R.random() - .5) * .6; dx = X[i0:i1, j0:j1] - x0; dy = Y[i0:i1, j0:j1] - y0; u = dx * np.cos(a) + dy * np.sin(a); v = -dx * np.sin(a) + dy * np.cos(a) - cu * u * u / L; t = u / L + .5; prof = W * .5 * np.sin(np.clip(t, 0, 1) ** .8 * np.pi) ** .75; on = (t > 0) & (t < 1) & (np.abs(v) < prof); sv = v / np.maximum(prof, 1); side = 1 if R.random() < .5 else -1
        lite = (.66 + .40 * min(z / 1.5, 1) + .26 * R.random()) * (1 + .15 * sv * side) * (1 - .16 * np.exp(-np.abs(v) / 1.6)) * (.90 + .14 * t); sh = (t > -.08) & (t < 1.1) & (np.abs(v) < prof + 4) & ~on; m[i0:i1, j0:j1][sh] *= .80; m[i0:i1, j0:j1][on] = lite[on]; al[i0:i1, j0:j1][on] = 1; h[i0:i1, j0:j1][on] = (z * 4 + (1 - sv * sv) * 2.5)[on]
    print('leaf cover', al.mean()); return m, al, h, h * 0
def L_moss():
    u, v = grid(D); R = rng(171); a = np.zeros((D, D), F); m = a + .7; h = a.copy(); Y, X = np.mgrid[0:D, 0:D].astype(F); ys = np.arange(D)
    for q in range(150): x = D * (.5 + (R.random() + R.random() - 1) * .46); L = D * (.35 + .62 * R.random() * (1 - abs(x / D - .5) * 1.2)); ph = R.random() * 6.3; amp = 6 + 12 * R.random(); z = R.random(); w0 = 3.5 + 5 * R.random(); px = x + np.sin(ys / D * 9 + ph) * amp + np.sin(ys / D * 31 + ph * 3) * amp * .3 + (x - D / 2) * .12 * np.sin(ys / D * 3.1); W = w0 * (1 - np.clip(ys / L, 0, 1) ** 2); W = np.where(ys < L, W, 0) * (1 + .2 * np.sin(ys * .06 + ph)); on = np.abs(X - px[:, None]) < W[:, None]; m = np.where(on, (.55 + .75 * z) * (1 - .25 * np.abs(X - px[:, None]) / np.maximum(W[:, None], .1)), m); h = np.where(on, z * 4, h); a = np.where(on, 1, a)
    return m, a, h, h * 0   # strands hang from the top
def L_frond():  # one leaf of a fan palm: folded ribs that part toward the tip
    u, v = grid(D); N = 26; f = np.abs((u * N) % 1 - .5); v1 = 1 - v; gap = sm(.36, 1, v1) * .40 + .03; a = ((f < .5 - gap * .97) | (v1 < .34)).astype(F); i = np.floor(u * N).astype(int); g = noise(D, 181, 10, 400, .5, ay=14.); tip = 1 - .5 * rng(182).random(N)[i] * .25; a *= (v1 < tip); m = (.68 + .62 * (.5 - f) * 1.4) * (1 + .09 * g) * (.9 + .25 * rng(183).random(N)[i]); return m, a, (.5 - f) * 22 + g * .5, .03 * g
def L_bark():
    w = noise(D, 191, 2, 12, 1) * 9; a = np.abs(warp(noise(D, 192, 4, 120, .85, ay=3.2), w, w * .3)); b = noise(D, 193, 10, 400, .6, ay=2.); pl = sm(.05, .55, a); return (.42 + .68 * pl) * (1 + .13 * b), pl, pl * 15 + b * 1.5, .03 * b
def L_coral(): d1, e, i, ox, oy = cells(D, 26, 201, .9); n = noise(D, 202, 4, 200, .8); p = sm(.02, .25, e); return (.6 + .5 * p + .25 * hsh(i)) * (1 + .1 * n), p, p * 7 + n, n * .02
def L_grass():  # turf from above
    R = rng(211); m = np.full((D, D), .5, F) + .07 * noise(D, 211, 4, 200, .6); h = np.zeros((D, D), F); a = h.copy()
    for q in range(15000):
        x, y = R.random(2) * D; th = R.random() * 6.283; L = 22 + 40 * R.random(); z = R.random() ** .8 * (.4 + .6 * q / 15000); c = (R.random() - .5) * 1.2; dry = R.random() < .14
        t = np.linspace(0, 1, int(L * 1.5)); X = x + np.cos(th + c * t) * L * t; Y = y + np.sin(th + c * t) * L * t; w = 2.3 * (1 - t * .8)
        for o in (-1, 0, 1): ix = np.round(X + o * np.sin(th) * (w > 1)).astype(int) % D; iy = np.round(Y - o * np.cos(th) * (w > 1)).astype(int) % D; m[iy, ix] = (.60 + .62 * z) * (.7 + .5 * t) * (1 - .12 * (o != 0)); h[iy, ix] = z * 7 + t * 2; a[iy, ix] = dry
    m = blur(m, .6); return m * (1 + .10 * noise(D, 212, 1, 8, 1)), a, blur(h, .8), h * 0
def L_dirt(): n = noise(D, 221, 2, 200, 1); d1, e, i, ox, oy = cells(D, 60, 222, .9); st = (hsh(i, 1) > .72) * sm(.36, .22, d1); f = noise(D, 223, 60, 512, .2); return (1 + .16 * n + .08 * f) * (1 - .25 * st) + st * (.35 + .5 * hsh(i, 2)), st, n * 3 + st * 5 + f * .6, f * .02
def L_wood():  # varnished mahogany planks: runs along v, eight boards across
    u, v = grid(D); N = 8; X = u * N; r = np.floor(X).astype(int); fx = X % 1; R = rng(231); off = R.integers(0, D, N); w = noise(D, 231, 1, 6, 1.4, ay=3.) * 22; g = warp(noise(D, 232, 5, 200, .75, ay=16.), w, 0); g2 = noise(D, 233, 30, 512, .3, ay=22.); cath = np.sin((noise(D, 234, 1, 5, 1.5, ay=3.4) * 9 + fx * 9 + R.random(N)[r] * 9)); cath = np.sign(cath) * np.abs(cath) ** 1.6
    for a in (g, g2, cath):
        for k in range(N): s = slice(k * D // N, (k + 1) * D // N); a[:, s] = np.roll(a[:, s], off[k], 0)
    d = np.minimum(fx, 1 - fx) * D / N; seam = sm(3.2, 1.8, d); m = (.90 + .30 * (R.random(N)[r] - .5) * 1.3 + .12 * g + .10 * g2 + .13 * cath); return m * (1 - .15 * sm(7, 3, d)), seam, -seam * 1.6 + g2 * .25, .05 * g2
def L_leather():
    d1, e, i, ox, oy = cells(D, 64, 241, 1.0); p = sm(.0, .5, e); n = noise(D, 242, 2, 30, 1); cr = np.abs(noise(D, 243, 3, 60, 1.1, ay=1.8)); cre = 1 - sm(0, .09, cr); return (.88 + .15 * p + .05 * (hsh(i) - .5)) * (1 + .07 * n) * (1 - .25 * cre), p, p * 2.2 - cre * 2.5 + n * 1.5, -.06 * p + .05 * n
def L_cloth():  # twill, with the soft creases a suit gets from sitting
    u, v = grid(D); tw = np.sin((u * 96 + v * 96) * 6.2832); th = np.sin(u * 192 * 6.2832) * np.sin(v * 192 * 6.2832); w = noise(D, 251, 1, 5, 1.2) * 34; c = warp(noise(D, 252, 2, 14, 1.35, ay=1.0, ax=2.6), w, w * .6); ridge = np.tanh(c * 1.1); fine = warp(noise(D, 253, 6, 40, 1.2, ax=2.), w, w); h = ridge * 13 + fine * 2.2 + tw * .5; return np.clip(1 + .05 * tw + .025 * th + .07 * np.clip((h - blur(h, 30)) * .14, -2, 2) + .03 * noise(D, 254, 2, 12, 1), .6, 1.4), sm(-1, 1, ridge), h, .03 * tw
def L_tread():  # u across the tyre's outside (0 inner bead, 1 outer bead), v round it; the middle half is the running face
    u, v = grid(D); x = (u - .5) * 2; ax = np.abs(x); n = noise(D, 261, 8, 300, .6); f = noise(D, 262, 80, 512, .1); h = np.zeros((D, D), F); g = np.ones((D, D), F)
    face = sm(.60, .57, ax); V = v * 16
    for c, w in ((0, .020), (.21, .030), (.42, .030)): g *= 1 - sm(w, w * .6, np.abs(ax - c))  # grooves that run round
    zig = V + .55 * np.abs(((ax * 4.7) % 1) - .5) + (x > 0) * .5; cut = np.abs((zig % 1) - .5) * 2; g *= np.where((ax > .03) & (ax < .60), sm(.05, .11, cut), 1); sip = np.abs(((zig * 3 + .5) % 1) - .5) * 2; sipe = np.where(ax < .56, sm(.03, .10, sip), 1)
    sh = (ax > .57) & (ax < .69); lug = np.abs(((v * 32) % 1) - .5) * 2; g2 = np.where(sh, sm(.24, .36, lug), 1); side = ax > .69; rings = np.zeros((D, D), F)
    for c, w in ((.715, .006), (.93, .010), (.965, .006)): rings = np.maximum(rings, sm(w, w * .5, np.abs(ax - c)))
    im = Image.new('L', (D * 2, 160), 0); from PIL import ImageDraw, ImageFont; import glob; fn = [q for q in glob.glob('/usr/share/fonts/**/*.ttf', recursive=True) if 'Bold' in q and 'Italic' not in q and 'Oblique' not in q and 'Mono' not in q][0]; ft = ImageFont.truetype(fn, 112); dr = ImageDraw.Draw(im); txt = 'GULLYWASH'; wd = dr.textlength(txt, font=ft); dr.text((D * .5 - wd / 2, 6), txt, font=ft, fill=255); t2 = 'HOLLOW ROCK 1'; wd = dr.textlength(t2, font=ft); dr.text((D * 1.5 - wd / 2, 6), t2, font=ft, fill=255); T = np.asarray(im.resize((D, int(D * .5 * .17))), F) / 255; lt = np.zeros((D, D), F); hT = T.shape[0]
    for s in (-1, 1): c0 = int(D * (.5 + s * .41)); A = T.T; A = A[:, ::-1] if s > 0 else A[::-1, ::-1]; lt[:, c0 - hT // 2:c0 - hT // 2 + hT] = np.maximum(lt[:, c0 - hT // 2:c0 - hT // 2 + hT], A)
    block = g * np.where(sh, g2, 1); h = np.where(side, rings * 4 + lt * 3, block * 11 + sipe * 1.2) + f * .35 + n * .4; m = np.where(side, .86 + .25 * rings + .10 * lt, (.38 + .62 * block) * (.86 + .14 * sipe) * 1.12) * (1 + .08 * n + .05 * f); return m, np.where(side, lt, 1 - block), h, np.where(side, -.12, 0) + n * .03
def L_scuff():  # paint: almost nothing, a few hair scratches and dust
    R = rng(271); s = np.zeros((D, D), F)
    for q in range(110): x, y = R.random(2) * D; a = R.normal(0, .5); L = 20 + 150 * R.random() ** 2; t = np.arange(0, L); s[(y + np.sin(a) * t + .0009 * t * t * R.normal()).astype(int) % D, (x + np.cos(a) * t).astype(int) % D] = .3 + .7 * R.random()
    s = np.maximum(s, blur(s, .7) * 1.4); n = noise(D, 272, 2, 30, 1); f = noise(D, 273, 60, 512, .1); return 1 + .025 * n + .035 * s, s, n * .35 + f * .12, .06 * n + .2 * s
def L_stucco(): n = noise(D, 281, 3, 60, 1); f = noise(D, 282, 30, 512, .5); st = sm(.4, 2, noise(D, 283, 2, 60, .9, ay=6.)); return (1 + .05 * n + .07 * f) * (1 - .16 * st), 1 - st, n * 1.4 + f * 1.6, .03 * f
def L_glove():  # u round a finger or across the hand (0 to .5 the back, .5 to 1 the palm), v from the wrist (0, at the bottom) to the fingertip
    u, vd = grid(D); v = 1 - vd; lm, lp, lh, lr = L_leather(); lm = np.roll(np.tile(half(lm), (2, 2)), 7, 0); lh = np.tile(half(lh), (2, 2)) * .6; R = rng(291); back = (u < .5); uu = (u * 2) % 1; m = lm.copy(); h = lh.copy(); a = np.zeros((D, D), F)
    sd = np.minimum(uu, 1 - uu); seam = sm(.030, .012, sd); m *= 1 - .30 * seam; h -= seam * 5; st = (np.abs(sd - .055) < .012) & (np.abs(((v * 64) % 1) - .5) < .30); m = np.where(st, 1.55, m); h += st * 2
    for c in (.25, .5, .75): ridge = sm(.030, .008, np.abs(uu - c)) * sm(.13, .17, v) * sm(.43, .38, v) * back; h += ridge * 8; m *= 1 - .28 * sm(.06, .03, np.abs(uu - c)) * (1 - sm(.018, .004, np.abs(uu - c))) * sm(.13, .17, v) * sm(.43, .38, v) * back
    for c, k in ((.60, .8), (.78, 1.), (.90, .5)):  # bends of the finger
        for o in (-.018, 0, .018): w = np.exp(-((v - c - o - .006 * np.sin(uu * 6.28)) / .0055) ** 2); m *= 1 - (.24 if back is None else .20) * k * w; h -= 4 * k * w
    hole = np.sqrt(((uu - .5) / .23) ** 2 + ((v - .485) / .026) ** 2); ho = sm(1, .82, hole) * back; m = mix(m, .22, ho); h -= ho * 8; hem = (np.abs(hole - 1.28) < .10) * back; m = np.where(hem, m * .74, m)
    pad = (~back) & (v < .95) & (sd > .09); m = np.where(pad, m * .80 * (1 + .10 * noise(D, 292, 60, 500, .2)), m); a = np.where(pad, .5, 0.)  # suede grip on the palm
    cuff = sm(.125, .115, v); strap = (v > .035) & (v < .10) & back; a = np.where(strap, 1., a); m *= 1 - .35 * (np.abs(v - .12) < .006) - .25 * (np.abs(v - .10) < .004) * back - .25 * (np.abs(v - .035) < .004) * back; stud = np.sqrt(((uu - .7) * 2.2) ** 2 + ((v - .0675) * 2.4) ** 2); m = np.where((stud < .05) & back, 1.7 - stud * 14, m); h += strap * 4 + (stud < .05) * back * 5; m = np.where((v < .012), m * .6, m); return np.clip(m, .1, 1.9), a.astype(F), h, lr * .5
FONT = '/usr/share/fonts/opentype/inter/Inter-ExtraBold.otf'
def L_dial():  # four gauge faces: speed, revs, water, oil. Lightness is ink on cream, the mask is red
    from PIL import ImageDraw, ImageFont; K = 4; Z = D * K // 2; A = Image.new('L', (D * K, D * K), 235); B = Image.new('L', (D * K, D * K), 0); a = ImageDraw.Draw(A); b = ImageDraw.Draw(B)
    for i, (n, mx, lab, step, red, na) in enumerate((('SPEED', 90, 'mph', 10, 80, .62), ('REVS', 8, 'x1000', 1, 7, .5), ('WATER', 4, 'C  -  H', 1, 4, .55), ('OIL', 4, 'psi', 1, 0, .6))):
        cx, cy = Z * (i % 2) + Z / 2, Z * (i // 2) + Z / 2; P = lambda t, r: (cx + np.sin(t) * r * Z / 2, cy - np.cos(t) * r * Z / 2); ang = lambda f: (-.72 + 1.44 * f) * np.pi; big = mx // step
        a.ellipse([*(cx - Z * .49, cy - Z * .49), *(cx + Z * .49, cy + Z * .49)], outline=70, width=int(Z * .012))
        for j in range(big * 5 + 1):
            f = j / (big * 5); M = j % 5 == 0; a.line([P(ang(f), .90), P(ang(f), .74 if M else .82)], fill=18, width=int(Z * (.022 if M else .009)))
            if M and (i < 2): ft = ImageFont.truetype(FONT, int(Z * (.085 if i == 0 else .105))); a.text(P(ang(f), .60), str(j // 5 * step), font=ft, fill=18, anchor='mm')
        f0, f1 = (red / mx, 1) if red else (0, .18); b.arc([cx - Z * .46, cy - Z * .46, cx + Z * .46, cy + Z * .46], np.degrees(ang(f0)) - 90, np.degrees(ang(f1)) - 90, fill=255, width=int(Z * .035))
        a.text((cx, cy - Z * .13), n, font=ImageFont.truetype(FONT, int(Z * .07)), fill=30, anchor='mm'); a.text((cx, cy + Z * .30), lab, font=ImageFont.truetype(FONT, int(Z * .06)), fill=60, anchor='mm')
    m = np.asarray(A.resize((D, D), Image.LANCZOS), F) / 255; g = np.asarray(B.resize((D, D), Image.LANCZOS), F) / 255; n = noise(D, 301, 2, 20, 1); return m * 1.15 * (1 + .03 * n), g, n * 0, n * 0
def L_num():  # racing numbers, one to a driver in the order of cast.js; then three spare emblems
    from PIL import ImageDraw, ImageFont; import re as _r; K = 4; Z = D; B = Image.new('L', (D * K, D * K), 0); b = ImageDraw.Draw(B); nos = _r.findall(r" no: (\d+)", open('js/cast.js').read())
    for i, t in enumerate(nos[:16]): cx, cy = Z * (i % 4) + Z / 2, Z * (i // 4) + Z / 2; ft = ImageFont.truetype(FONT, int(Z * (.72 if len(t) > 1 else .86))); b.text((cx, cy), t, font=ft, fill=255, anchor='mm')
    g = np.asarray(B.resize((D, D), Image.LANCZOS), F) / 255; n = noise(D, 302, 2, 20, 1); return 1 + n * 0, g, n * 0, n * 0
def L_scale():  # reptile hide: rows of plump scales, small ones between, dark creases
    wx = noise(D, 304, 2, 14, 1.2) * 4; d1, e, i, ox, oy = [warp(np.asarray(q, F), wx, np.roll(wx, 99, 0)) if k != 2 else warp(np.asarray(q, F), np.round(wx), np.round(np.roll(wx, 99, 0))).round().astype(int) for k, q in enumerate(cells(D, 13, 301, .8, 17))]; rd = sm(.62, .30, d1); d2, e2, j, _, _ = cells(D, 46, 302, .9); n = noise(D, 303, 6, 200, .8); p = np.sqrt(sm(.0, .42, e)) * (.45 + .55 * rd); q = sm(.0, .3, e2); kl = sm(.10, .0, np.abs(ox) * .8) * sm(.5, .1, d1); m = (.52 + .52 * p + .20 * (hsh(i) - .5) + .07 * q * p) * (1 + .07 * n); return m, p, p * 13 + q * 1.8 + kl * 3 + n * .8, -.16 * p + .06
def L_fur():  # short thick coat lying down along v, in clumps
    w = noise(D, 311, 2, 9, 1.2) * 9; c = warp(noise(D, 312, 5, 46, .7, ay=4.5), w, w * 0); a = warp(noise(D, 313, 30, 260, .5, ay=9.), w, w * 0); b = warp(noise(D, 314, 60, 500, .3, ay=11.), w, w * 0); u, v = grid(D); h = c * 1.0 + a * .75 + b * .35; m = .98 + .17 * c + .15 * a + .08 * b; return m, sm(-1.5, 1.5, h), h * 2.6, .10 + 0 * m
def L_feather():  # small overlapping feathers, tips toward +v: each with a shaft and fine barbs
    N, M = 9, 12; u, v = grid(D); Y = v * M; h = np.zeros((D, D), F) - 9; m = np.zeros((D, D), F)
    for k in range(0, 3):
        r = np.floor(Y).astype(int) - k; fy = (Y - r) / 2.1; X = u * N + (r % 2) * .5; c = np.floor(X).astype(int) % N; fx = X % 1 - .5; idn = (r % M) * N + c; fx = fx + (hsh(idn, 3) - .5) * .12; wd = .56 * np.sqrt(np.clip(1 - np.clip((fy - .42) / .58, 0, 1) ** 2.0, 0, 1)); on = (np.abs(fx) < wd) & (fy < 1) & (fy >= 0); tt = np.clip(np.abs(fx) / np.maximum(wd, .05), 0, 1); barb = np.sin((fy * 1.0 - np.abs(fx) * .9) * 150 + hsh(idn, 4) * 6); sh = sm(.035, .012, np.abs(fx)); hh = fy * 7 + (1 - tt ** 2) * 3.2 + sh * 1.6 + barb * .28; mm = .80 + .24 * sm(.35, 1, fy) - .10 * tt ** 3 + .07 * sh + .035 * barb + .10 * (hsh(idn, 5) - .5); mm = mm * (1 - .28 * sm(.90, 1.0, tt) * sm(.3, .6, fy)); h = np.where(on, hh, h); m = np.where(on, mm, m)
    wx, wy = noise(D, 322, 2, 12, 1.1) * 5, noise(D, 323, 2, 12, 1.1) * 5; m = warp(m, wx, wy); h = warp(h, wx, wy); n = noise(D, 321, 4, 120, .9); return np.maximum(m, .5) * (1 + .03 * n), sm(0, 8, h), h * 1.1, .08 + 0 * m
LAYERS = ['soft', 'board', 'timber', 'rock', 'brick', 'shingle', 'leaf', 'moss', 'frond', 'bark', 'coral', 'grass', 'dirt', 'wood', 'leather', 'cloth', 'tread', 'scuff', 'stucco', 'glove', 'dial', 'num', 'scale', 'fur', 'feather']
RELIEF = dict(scale=.07, fur=.10, feather=.10, leaf=.05, grass=.05, moss=.04, rock=.11, bark=.10, board=.12, shingle=.10, tread=.16, leather=.16, cloth=.17, scuff=0, wood=.1)
def main(want):
    for n, f in ROADS.items():
        if want and n not in want: continue
        c, h, r, w, l = f(); c = c * np.clip(1 + (h - blur(h, 8)) * .035, .55, 1.25)[..., None]; save('road-' + n, enc(c)); N = normal(h, .55); save('road-' + n + '-n', np.stack([N[..., 0] * .5 + .5, N[..., 1] * .5 + .5, np.clip(r, 0, 1)], -1), 78); save('road-' + n + '-l', enc(c * relit(h, .16)[..., None])); print(n, w, l)
    todo = [l for l in LAYERS if not want or l in want or 'layers' in want]
    for n in todo:
        m, a, h, r = globals()['L_' + n](); k = RELIEF.get(n, .14); lit = m * relit(h, k); N = normal(h, .55); half4 = lambda q: half(q); al = half4(a.astype(F)); aw = al if n in ('leaf', 'moss', 'frond') else 1
        pm = lambda q: half4(q * (a if n in ('leaf', 'moss', 'frond') else 1)) / np.maximum(aw, .02); A = np.stack([np.sqrt(np.clip(pm(m) * .5, 0, 1)), al, np.sqrt(np.clip(pm(lit) * .5, 0, 1))], -1)
        if n in ('leaf', 'moss', 'frond'): # carry color out past the edges so nothing outlines in dark
            for ch in (0, 2):
                q = A[..., ch] * (al > .1); w8 = (al > .1).astype(F); q2 = blur(q, 6) / np.maximum(blur(w8, 6), 1e-3); A[..., ch] = np.where(al > .1, A[..., ch], np.clip(q2, .35, 1))
        nn = np.stack([half4(N[..., 0]) * .5 + .5, half4(N[..., 1]) * .5 + .5, np.clip(.5 + half4(r.astype(F)), 0, 1)], -1); save('m-' + n, A, 90); save('m-' + n + '-n', nn, 90)
    if 'nostack' in want: return
    # the stack the game loads: one tall picture of colors, one of slopes
    A = [Image.open(os.path.join(OUT, 'm-%s.webp' % n)) for n in LAYERS]; B = [Image.open(os.path.join(OUT, 'm-%s-n.webp' % n)) for n in LAYERS]
    for name, L in (('stack', A), ('stack-n', B)):
        im = Image.new('RGB', (512 * 4, 512 * ((len(L) + 3) // 4)))
        for i, q in enumerate(L): im.paste(q, (512 * (i % 4), 512 * (i // 4)))
        im.save(os.path.join(OUT, name + '.webp'), quality=90, method=6)
    print('layers', len(LAYERS))
if __name__ == '__main__': main(sys.argv[1:])
