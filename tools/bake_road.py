"""Turns a real road into game data. Needs numpy and pillow.

  python tools/bake_road.py fetch <work dir>     downloads what is missing (safe to run again)
  python tools/bake_road.py bake  <work dir>     writes src/tuna.js and assets/land/tuna.*
  python tools/bake_road.py scans <work dir>     writes the scanned road, rock and soil in assets/land

Sources: road line (c) OpenStreetMap contributors, ODbL. Heights: USGS 3D Elevation Program, with AWS Terrain Tiles
where that server gives none. Air photos: USGS The National Map. The US ones are public domain.
World axes are the game's: +Z north, +X west, +Y up, metres from the centre below.
"""
import sys, os, math, json, gzip, io, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

ROAD = dict(id='tuna', name='Tuna Canyon Road', lat=34.05, lon=-118.60, box=(34.030, -118.622, 34.080, -118.578), wide=(33.95, -118.71, 34.15, -118.48),
            ride=(5720, 8085, 8740))                          # metres along the road: start, finish, end of the run-out
NEAR = dict(x0=-1840, z0=-1560, w=660, h=760, step=4)         # grid of heights round the road
FAR = dict(x0=-8000, z0=-8400, w=401, h=401, step=40)         # and everything out to the horizon
SUN = (112, 36)                                               # compass direction and height of the sun, degrees
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); R = 6378137
C, WORK = sys.argv[1], sys.argv[2]; at = lambda *p: os.path.join(WORK, *p)

# ---------------------------------------------------------------- maps
merc = lambda la, lo: (math.radians(lo) * R, math.log(math.tan(math.pi / 4 + math.radians(la) / 2)) * R)
K = math.cos(math.radians(ROAD['lat'])); MX, MY = merc(ROAD['lat'], ROAD['lon'])
def tile(la, lo, z): n = 2 ** z; r = math.radians(la); return int((lo + 180) / 360 * n), int((1 - math.asinh(math.tan(r)) / math.pi) / 2 * n)
URL = {'p': ('https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', 'jpg'),
       'h': ('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', 'png')}
USGS = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage'

SCANS = {'road': 'asphalt_02', 'rock': 'rock_face_03', 'soil': 'dry_ground_rocks'}                # polyhaven.com, CC0
def scans():                                                  # the three scanned surfaces, small enough for a phone
    for name, src in SCANS.items():
        files = json.loads(urllib.request.urlopen(urllib.request.Request('https://api.polyhaven.com/files/' + src, headers={'User-Agent': 'road-shape-check/1.0'}), timeout=30).read())
        for part, key, q in (('', 'Diffuse', 68), ('-n', 'nor_gl', 72)):
            b = urllib.request.urlopen(urllib.request.Request(files[key]['1k']['jpg']['url'], headers={'User-Agent': 'road-shape-check/1.0'}), timeout=60).read()
            f = os.path.join(HERE, 'assets/land', f'{name}{part}.webp'); Image.open(io.BytesIO(b)).convert('RGB').resize((512, 512), Image.LANCZOS).save(f, quality=q, method=6); print(f, os.path.getsize(f) >> 10, 'KB')

def grab(job):
    url, f, secs = job
    if os.path.exists(f): return True
    for k in range(3):
        try:
            b = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'road-shape-check/1.0'}), timeout=secs).read()
            Image.open(io.BytesIO(b)).load(); open(f, 'wb').write(b); return True
        except Exception as e: err = e; time.sleep(1 + k)
    print('no', os.path.basename(f), err); return False

def fetch():
    os.makedirs(at('tiles'), exist_ok=True); os.makedirs(at('data'), exist_ok=True); jobs = []
    for kind, z, box in [('p', 16, ROAD['box']), ('h', 15, ROAD['box']), ('p', 13, ROAD['wide']), ('h', 12, ROAD['wide'])]:
        u, ext = URL[kind]; x0, y1 = tile(box[0], box[1], z); x1, y0 = tile(box[2], box[3], z)
        jobs += [(u.format(z=z, x=x, y=y), at('tiles', f'{kind}_{z}_{x}_{y}.{ext}'), 15) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    (x0, y0), (x1, y1) = merc(*ROAD['box'][:2]), merc(*ROAD['box'][2:])
    for i in range(4):
        for j in range(4):
            q = dict(bbox=f'{x0+(x1-x0)*i/4:.2f},{y0+(y1-y0)*j/4:.2f},{x0+(x1-x0)*(i+1)/4:.2f},{y0+(y1-y0)*(j+1)/4:.2f}', bboxSR=3857, imageSR=3857, size=f'{int((x1-x0)/9.6)},{int((y1-y0)/9.6)}', format='tiff', pixelType='F32', interpolation='RSP_BilinearInterpolation', f='image')
            jobs.append((USGS + '?' + urllib.parse.urlencode(q), at('data', f'h_{i}_{j}.tif'), 60))
    with ThreadPoolExecutor(6) as ex: ok = list(ex.map(grab, jobs))
    print(sum(ok), 'of', len(ok), 'pieces are here')

def bilinear(A, u, v):
    i = np.clip(np.floor(v).astype(int), 0, A.shape[0] - 2); j = np.clip(np.floor(u).astype(int), 0, A.shape[1] - 2); a = np.clip(v - i, 0, 1); b = np.clip(u - j, 0, 1)
    if A.ndim == 3: a = a[..., None]; b = b[..., None]
    return A[i, j] * (1 - a) * (1 - b) + A[i + 1, j] * a * (1 - b) + A[i, j + 1] * (1 - a) * b + A[i + 1, j + 1] * a * b

class Tiles:
    def __init__(s, kind, z):
        k = {tuple(map(int, f.split('.')[0].split('_')[2:])): f for f in os.listdir(at('tiles')) if f.startswith(f'{kind}_{z}_')}
        s.z, s.x0, s.y0 = z, min(a for a, b in k), min(b for a, b in k); W, H = max(a for a, b in k) - s.x0 + 1, max(b for a, b in k) - s.y0 + 1; s.A = None
        for (a, b), f in k.items():
            t = np.asarray(Image.open(at('tiles', f)).convert('RGB')).astype(np.float32)
            if kind == 'h': t = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
            if s.A is None: s.A = np.zeros((H * 256, W * 256) + t.shape[2:], np.float32)
            s.A[(b - s.y0) * 256:(b - s.y0 + 1) * 256, (a - s.x0) * 256:(a - s.x0 + 1) * 256] = t
    def at(s, x, z):
        mx, my, N, c = -np.asarray(x, float) / K + MX, np.asarray(z, float) / K + MY, 256 * 2 ** s.z, 2 * math.pi * R
        return bilinear(s.A, (mx / c + .5) * N - s.x0 * 256 - .5, (.5 - my / c) * N - s.y0 * 256 - .5)

class Heights:                                                # the fine survey, eased into the coarser one where a piece is missing
    def __init__(s):
        s.back = Tiles('h', 15); (s.x0, s.y0), (s.x1, s.y1) = merc(*ROAD['box'][:2]), merc(*ROAD['box'][2:]); s.T = {}
        for i in range(4):
            for j in range(4):
                if os.path.exists(at('data', f'h_{i}_{j}.tif')):
                    a = np.asarray(Image.open(at('data', f'h_{i}_{j}.tif'))).astype(np.float32); s.T[i, j] = np.where((a < -100) | (a > 3000) | ~np.isfinite(a), 0, a)
    def at(s, x, z):
        x, z = np.asarray(x, float), np.asarray(z, float); u = (-x / K + MX - s.x0) / (s.x1 - s.x0) * 4; v = (z / K + MY - s.y0) / (s.y1 - s.y0) * 4; o = s.back.at(x, z).astype(float)
        for (i, j), a in s.T.items():
            m = (np.floor(u) == i) & (np.floor(v) == j)
            if not m.any(): continue
            h, w = a.shape; U, V = u[m] - i, v[m] - j; keep = np.ones(U.shape)
            for near, there in [(U, (i - 1, j)), (1 - U, (i + 1, j)), (V, (i, j - 1)), (1 - V, (i, j + 1))]:
                if there not in s.T: keep = np.minimum(keep, np.clip(near * 12, 0, 1))
            o[m] += (bilinear(a, U * w - .5, (1 - V) * h - .5) - o[m]) * keep
        return o

blur = lambda a, r: np.convolve(np.pad(a, r, mode='edge'), np.ones(2 * r + 1) / (2 * r + 1), 'valid')
def blur2(A, r):
    for _ in range(2): A = np.apply_along_axis(blur, 0, A, r); A = np.apply_along_axis(blur, 1, A, r)
    return A

# ---------------------------------------------------------------- the road line
def stitch(ways):
    size = lambda c: sum(math.hypot(a[0] - b[0], (a[1] - b[1]) * K) for a, b in zip(c, c[1:])); best = []
    while ways:
        c = ways.pop(0); go = True
        while go:
            go = False
            for i, w in enumerate(ways):
                if w[0] == c[-1]: c = c + w[1:]
                elif w[-1] == c[-1]: c = c + w[::-1][1:]
                elif w[-1] == c[0]: c = w[:-1] + c
                elif w[0] == c[0]: c = w[::-1][:-1] + c
                else: continue
                ways.pop(i); go = True; break
        if len(c) > 1 and size(c) > size(best): best = c
    return best

def even(P, step):                                            # the same line with a point every step metres
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; S = np.arange(0, s[-1], step); return np.stack([np.interp(S, s, P[:, 0]), np.interp(S, s, P[:, 1])], 1)

def line(H):
    ways = [w['geometry'] for w in json.load(open(at('data', 'tuna.json')))['elements'] if w['tags'].get('name') == ROAD['name']]
    P = np.array([(-(merc(la, lo)[0] - MX) * K, (merc(la, lo)[1] - MY) * K) for la, lo in stitch([[(p['lat'], p['lon']) for p in w] for w in ways])]); P = even(P, 2)
    if H.at(P[:1, 0], P[:1, 1])[0] < 200: P = P[::-1]    # downhill to the sea
    first, fin, last = [int(v / 2) for v in ROAD['ride']]
    for _ in range(3): P = even(np.stack([blur(P[:, 0], 5), blur(P[:, 1], 5)], 1), 2)
    P = P[first:last]; h = np.unwrap(np.arctan2(np.gradient(P[:, 0]), np.gradient(P[:, 1]))); k = blur(-np.gradient(h) / 2, 2); k = np.clip(k, -1 / 21, 1 / 21)
    # rebuild the line exactly as the game will, heading and place by adding up small whole numbers, steering back to the real one all the way
    n, h0, best = len(P), round(float(h[0]), 6), None
    for pull in (.004, .006, .009, .013):
        for turn in (.10, .14, .19):
            Q, kk, x, z, a, at_ = np.empty((n, 2)), np.empty(n, int), *P[0], h0, 0
            for i in range(n):
                Q[i] = x, z; w = slice(max(0, at_ - 5), at_ + 12); at_ = w.start + int(np.argmin((P[w, 0] - x) ** 2 + (P[w, 1] - z) ** 2)); t = min(n - 1, at_ + 3)
                off = -(x - P[at_, 0]) * math.cos(h[at_]) + (z - P[at_, 1]) * math.sin(h[at_]); want = 1e5 * np.clip(k[t] - pull * off + turn * (a - h[t]), -1 / 21, 1 / 21); was = kk[i - 1] if i else 0; kk[i] = round(np.clip(want, was - 550, was + 550)); a1 = a - kk[i] / 1e5 * 2; x += math.sin((a + a1) / 2) * 2; z += math.cos((a + a1) / 2) * 2; a = a1
            err = max(np.min(np.hypot(*(P - q).T)) for q in Q[::5]); jerk = np.abs(np.diff(kk)).max() / 1e5
            if best is None or err + jerk * 60 < best[0]: best = err + jerk * 60, err, Q, kk, jerk
    _, err, Q, kk, jerk = best; print('sharpest change of bend', round(jerk, 4))
    y = blur(blur(H.at(Q[:, 0], Q[:, 1]), 14), 14); g = np.clip(-np.gradient(y) / 2, .02, .19); g = blur(blur(g, 8), 8); gg = np.round(g * 1e4).astype(int)
    Y = y[0] - np.r_[0, np.cumsum(gg[:-1] / 1e4 * 2)]; off = np.median(H.at(Q[:, 0], Q[:, 1]) - Y); Y += off
    print(f'line: {2*n} m, strays {err:.1f} m from the map at most; tightest bend {1e5/abs(kk).max():.0f} m; grade {gg.min()/100:.1f} to {gg.max()/100:.1f}%, mean {gg.mean()/100:.1f}%; road against land {np.abs(H.at(*Q.T)-Y).mean():.1f} m on average, {np.abs(H.at(*Q.T)-Y).max():.1f} at most')
    return dict(k=kk, g=gg, h0=h0, x0=round(P[0, 0], 3), z0=round(P[0, 1], 3), y0=round(Y[0], 3), Q=Q, Y=Y, fin=(fin - first) * 2, n=n)

# ---------------------------------------------------------------- what stands beside it: a rail where the land drops, a bank where it does not
def edges(H, L):
    a = np.arctan2(np.gradient(L['Q'][:, 0]), np.gradient(L['Q'][:, 1])); out = {}
    for side, sg in (('left', -1), ('right', 1)):
        d = np.min([H.at(L['Q'][:, 0] - np.cos(a) * sg * e, L['Q'][:, 1] + np.sin(a) * sg * e) for e in (11, 14, 18)], 0) - L['Y']; rail = blur((d < -1.2).astype(float), 8) > .5; runs = []
        for i in range(L['n']):
            if rail[i] and (not i or not rail[i - 1]): runs.append([i * 2, 0])
            if rail[i]: runs[-1][1] = i * 2 + 2
        out[side] = [r for r in runs if r[1] - r[0] >= 24]; print(side, 'rail', out[side])
    return out

# ---------------------------------------------------------------- pictures of the ground
def grid(g): return np.meshgrid(g['x0'] + np.arange(g['w']) * g['step'], g['z0'] + np.arange(g['h']) * g['step'])
def normal(h, step): gz, gx = np.gradient(h, step); m = np.sqrt(1 + gx * gx + gz * gz); return np.stack([-gx / m, 1 / m, -gz / m], -1)
def sunvec(az, el): a, e = math.radians(az), math.radians(el); return np.array([-math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])

def shade(h, step, sun, reach):                               # how much sun (soft edge) and open sky each spot gets
    z, x = np.mgrid[0:h.shape[0], 0:h.shape[1]].astype(float); pad = 0; lit = np.full(h.shape, 9.); flat = math.hypot(sun[0], sun[2]); d = 1.0
    while d * step < reach:
        q = bilinear(h, np.clip(x + sun[0] / flat * d, 0, h.shape[1] - 1.01), np.clip(z + sun[2] / flat * d, 0, h.shape[0] - 1.01)); lit = np.minimum(lit, sun[1] / flat - (q - h) / (d * step)); d = d * 1.06 + .5
    sky = np.zeros(h.shape)
    for a in np.arange(12) * math.pi / 6:
        top = np.zeros(h.shape); d = 1.5
        while d * step < 420: q = bilinear(h, np.clip(x + math.sin(a) * d, 0, h.shape[1] - 1.01), np.clip(z + math.cos(a) * d, 0, h.shape[0] - 1.01)); top = np.maximum(top, (q - h) / (d * step)); d *= 1.5
        sky += 1 / (1 + top * top) / 12
    return np.clip(lit / .06 + .5, 0, 1), sky

def tint(photo, h, step, sun_fit=None):                       # the air photo with its own light and shadow taken out as well as we can
    sea = h < .6; lum = photo.mean(-1); n = normal(blur2(h, 1), step); m = ~sea
    if sun_fit is None:
        A = np.stack([n[..., 0], n[..., 1], n[..., 2], np.ones(h.shape)], -1)[m]; sun_fit = np.linalg.lstsq(A, lum[m], rcond=None)[0]; print('light in the photo comes from', round(math.degrees(math.atan2(-sun_fit[0], sun_fit[2])) % 360), 'degrees')
    fit = n @ sun_fit[:3] + sun_fit[3]; broad = blur2(lum, 5); mean = lum[m].mean(); guess = np.clip(.6 * fit + .4 * broad, mean * .35, mean * 2.2); out = photo * (mean / guess)[..., None] ** .85
    return np.clip(out, 0, 255), sun_fit

def pack(h, scale):                                           # whole numbers, each less the one before: squeezes well
    q = np.round(h * scale).astype(np.int32); d = np.diff(q, axis=1, prepend=0); d[1:, 0] = np.diff(q[:, 0]); assert np.abs(d).max() < 32767; b = d.astype('<i2').tobytes(); a = np.frombuffer(b, 'u1'); return a[0::2].tobytes() + a[1::2].tobytes()

def bake():
    H = Heights(); L = line(H); E = edges(H, L); sun = sunvec(*SUN)
    X, Z = grid(NEAR); hn = H.at(X, Z); XF, ZF = grid(FAR); hf = Tiles('h', 12).at(XF, ZF); hf[hf < .5] = -25; hn[hn < .5] = -12
    sn, on = shade(hn, NEAR['step'], sun, 1500); sf, of = shade(np.maximum(hf, 0), FAR['step'], sun, 5000)
    i, j = ((L['Q'][:, 1] - NEAR['z0']) / 4).astype(int), ((L['Q'][:, 0] - NEAR['x0']) / 4).astype(int); print(f'sun on {100*sn[i,j].mean():.0f}% of the road; heights {hn.min():.0f} to {hn.max():.0f} m')
    up = lambda g, k: (g['x0'] + (np.arange(g['w'] * k) + .5) * g['step'] / k - g['step'] / 2, g['z0'] + (np.arange(g['h'] * k) + .5) * g['step'] / k - g['step'] / 2)
    PX, PZ = np.meshgrid(*up(NEAR, 2)); big = lambda A, k: np.asarray(Image.fromarray(A.astype(np.float32)).resize((A.shape[1] * k, A.shape[0] * k), Image.BICUBIC))
    near, fit = tint(Tiles('p', 16).at(PX, PZ), big(hn, 2), 2); far, _ = tint(Tiles('p', 13).at(XF, ZF), hf, FAR['step'], fit)
    # where bushes grow: green and dark in the photo means bush, bright and brown means bare. As a rank, 0 to 255, one number every 8 m
    c = near.reshape(NEAR['h'], 2, NEAR['w'], 2, 3).mean((1, 3)); lum = c.mean(-1); score = (c[..., 1] - c[..., 0]) / lum * 3 - lum / lum.mean(); score = score.reshape(NEAR['h'] // 2, 2, NEAR['w'] // 2, 2).mean((1, 3))
    dry = hn[::2, ::2] > 2; cover = np.where(dry, np.searchsorted(np.sort(score[dry]), score) / dry.sum() * 255, 0).astype(np.uint8)
    raw = gzip.compress(pack(hn, 10) + pack(hf, 2) + np.diff(cover, axis=1, prepend=np.uint8(0)).tobytes(), 9); open(os.path.join(HERE, 'assets/land/tuna.bin'), 'wb').write(raw)
    save = lambda A, name, q: Image.fromarray(np.clip(A, 0, 255).astype('u1')).save(os.path.join(HERE, 'assets/land', name), quality=q, method=6)
    save(near, 'tuna-near.webp', 62); save(np.asarray(Image.fromarray(far.astype('u1'))), 'tuna-far.webp', 70)
    light = lambda s, o: np.stack([s * 255, o * 255, np.zeros(s.shape)], -1); save(light(sn, on), 'tuna-light.webp', 60); save(light(sf, of), 'tuna-light-far.webp', 60)
    nums = lambda a, per=40: '\n'.join('    ' + ', '.join(map(str, a[i:i + per])) + ',' for i in range(0, len(a), per))
    os.makedirs(os.path.join(HERE, 'src'), exist_ok=True)
    open(os.path.join(HERE, 'src/tuna.js'), 'w').write(f"""// Tuna Canyon Road, California. Made by tools/bake_road.py: change that, not this.
// Road line (c) OpenStreetMap contributors (ODbL). Heights: USGS 3D Elevation Program (public domain).
//
// One number every 2 m. k: bend in 1/100 km (+ right). g: how steep, in 1/100 %. rails: where the land drops away, [from, to] m.
// near, far: the grids of heights in assets/land/tuna.bin. sun: compass direction and height, degrees.
export const TUNA = {{
  x: {L['x0']}, y: {L['y0']}, z: {L['z0']}, heading: {L['h0']}, finish: {L['fin']},
  rails: {json.dumps(E).replace('"', '')},
  near: {json.dumps(NEAR).replace('"', '')}, far: {json.dumps(FAR).replace('"', '')}, sun: {list(SUN)},
  k: [
{nums(L['k'])}
  ],
  g: [
{nums(L['g'])}
  ],
}};
""")
    for f in sorted(os.listdir(os.path.join(HERE, 'assets/land'))): print(f, os.path.getsize(os.path.join(HERE, 'assets/land', f)) >> 10, 'KB')

{'fetch': fetch, 'bake': bake, 'scans': scans}[C]()
