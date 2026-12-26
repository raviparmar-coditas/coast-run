"""Turns a character made in VRoid Studio (a .vrm file) into one of our riders: assets/<rider>.glb.

  python -I tools/bake_rider.py ren HairSample_Male.vrm assets        needs numpy and pillow

What it does: turns them to face +Z, lowers the arms to 45 degrees, closes the fists, folds the ~100 bones into the
ones src/rider.js poses, throws away skin nobody sees, repaints the clothes, adds a headband with tails for the wind, and packs
every texture into one picture. In that picture alpha 100 marks what takes the player's colour (see src/anime.js).
Two meshes come out: <who>_body, and <who>_bits (eyes and brows, see-through, hidden far away).
"""
import io, json, math, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

KIT = 100                                             # alpha of pixels that take the player's colour
TYPES = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


class Vrm:
    def __init__(self, path):
        b = open(path, 'rb').read()
        n = struct.unpack('<I', b[12:16])[0]
        self.j, self.b = json.loads(b[20:20 + n]), b[28 + n:]
        meta = self.j['extensions']['VRM']['meta']
        assert meta['licenseName'] == 'CC0', f"licence is {meta['licenseName']}, not CC0"

    def read(self, i):
        a = self.j['accessors'][i]
        v = self.j['bufferViews'][a['bufferView']]
        d, c = np.dtype(TYPES[a['componentType']]), WIDE[a['type']]
        at, step = v.get('byteOffset', 0) + a.get('byteOffset', 0), v.get('byteStride') or d.itemsize * c
        r = np.ndarray((a['count'], c), d, self.b, at, (step, d.itemsize)).astype(float)
        return r / np.iinfo(d).max if a.get('normalized') else r

    def picture(self, material):
        t = self.j['materials'][material]['pbrMetallicRoughness']['baseColorTexture']['index']
        v = self.j['bufferViews'][self.j['images'][self.j['textures'][t]['source']]['bufferView']]
        o = v.get('byteOffset', 0)
        return Image.open(io.BytesIO(self.b[o:o + v['byteLength']])).convert('RGBA')

    def material(self, part):
        return next(i for i, m in enumerate(self.j['materials']) if part in m['name'])


def spin(axis, degrees):
    a, (x, y, z) = math.radians(degrees), axis
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K


# ---------------------------------------------------------------- bones
OURS = {'hips': 'hips', 'spine': 'spine', 'chest': 'chest', 'upperChest': 'chest', 'neck': 'neck', 'head': 'head', 'Shoulder': 'chest',
        'UpperArm': 'upperarm', 'LowerArm': 'forearm', 'Hand': 'hand', 'UpperLeg': 'thigh', 'LowerLeg': 'shin', 'Foot': 'foot'}
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'pony1': 'head', 'pony2': 'pony1', 'pony3': 'pony2'}
for k in 'LR':
    PARENT.update({'upperarm' + k: 'chest', 'forearm' + k: 'upperarm' + k, 'hand' + k: 'forearm' + k, 'thigh' + k: 'hips', 'shin' + k: 'thigh' + k, 'foot' + k: 'shin' + k})
NAMES = list(PARENT)


def skeleton(v):
    """For every node: how it moves (3x4), which of our bones it belongs to. And where our bones end up."""
    nodes = v.j['nodes']
    up = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
    human = {b['node']: b['bone'] for b in v.j['extensions']['VRM']['humanoid']['humanBones']}
    turn = np.diag([-1., 1., -1.])                    # VRM 0 looks along -Z, we look along +Z
    where, move, mine, home = {}, {}, {}, {}

    def at(i):                                        # these files carry no rotations, only offsets
        if i not in where:
            where[i] = (at(up[i]) if i in up else np.zeros(3)) + np.array(nodes[i].get('translation', [0, 0, 0]), float)
        return where[i]

    def bend(name):
        s = 1 if name.startswith('left') else -1      # their left is our +X, too
        bit = name[4 if s > 0 else 5:]
        Z, X = (0, 0, 1), (1, 0, 0)
        if bit == 'Shoulder': return spin(Z, -6 * s)
        if bit == 'UpperArm': return spin(Z, -39 * s)
        for finger, extra in (('Index', -6), ('Middle', 0), ('Ring', 2), ('Little', 4)):
            if bit.startswith(finger): return spin(Z, -s * ({'Proximal': 62, 'Intermediate': 84, 'Distal': 48}[bit[len(finger):]] + extra))
        if bit == 'ThumbProximal': return spin(Z, -s * 12) @ spin(X, 48)
        if bit == 'ThumbIntermediate': return spin(X, 52)
        if bit == 'ThumbDistal': return spin(X, 36)
        return np.eye(3)

    def go(i):
        if i in move: return
        p = turn @ at(i)
        R0, t0, b0 = np.eye(3), np.zeros(3), 'hips'
        if i in up:
            go(up[i])
            (R0, t0), b0 = move[up[i]], mine[up[i]]
        name = human.get(i, '')
        R = bend(name) if name else np.eye(3)
        move[i] = (R0 @ R, t0 + R0 @ (p - R @ p))
        side = 'L' if name.startswith('left') else 'R' if name.startswith('right') else ''
        bit = name[4 if side == 'L' else 5:] if side else name
        mine[i] = OURS[bit] + (side if OURS[bit] != 'chest' else '') if bit in OURS else b0
        if bit in OURS and bit not in ('upperChest', 'Shoulder'): home[mine[i]] = R0 @ p + t0
    for i in range(len(nodes)): go(i)
    return turn, move, mine, home


# ---------------------------------------------------------------- one picture for everything: name -> x, y, width, height
SIZE = (1024, 2048)
PLACE = {'top': (0, 0, 1024, 1024), 'face': (0, 1024, 512, 512), 'pants': (512, 1024, 512, 512), 'hair': (0, 1536, 512, 512), 'skin': (512, 1536, 256, 256), 'shoes': (768, 1536, 256, 256),
         'iris': (512, 1792, 256, 128), 'white': (768, 1792, 256, 128), 'shine': (512, 1920, 256, 128), 'line': (768, 1920, 256, 64), 'brow': (768, 1984, 256, 64)}
PLAIN = (.03, .78)                                    # a spot in 'top' that is nothing but the player's colour


def light(im, low=2, high=98):                        # how bright each pixel is, stretched to 0..1
    a = np.asarray(im.convert('RGB'), float) @ [.3, .59, .11]
    lo, hi = np.percentile(a, [low, high])
    return np.clip((a - lo) / max(hi - lo, 1), 0, 1)


def shade(L, stops):                                  # brightness -> colour
    at, col = zip(*[(p, [int(h[i:i + 2], 16) for i in (0, 2, 4)]) for p, h in stops])
    return np.stack([np.interp(L, at, [c[k] for c in col]) for k in range(3)], -1)


def picture(rgb, alpha=255):
    a = np.full(rgb.shape[:2], alpha, float) if np.isscalar(alpha) else alpha
    return Image.fromarray(np.dstack([rgb, a]).clip(0, 255).astype('u1'), 'RGBA')


def paint_ren(v):
    get = lambda part, size: v.picture(v.material(part)).resize(size, Image.LANCZOS)
    out = {}
    # hoodie: the painted folds stay, the cloth turns ink blue; hood, cuffs, hem, cords, stripes and the sign on the back are the player's
    raw = get('Tops_01', (1024, 1024))
    rgb = np.asarray(raw.convert('RGB'), float)
    L = np.clip(rgb[..., 0] / 245, 0, 1)              # red: the folds were painted in blue, so they are darkest here
    mask = Image.new('L', (4096, 4096), 0)
    d = ImageDraw.Draw(mask)
    box = lambda x0, y0, x1, y1: d.rectangle([x0 * 4096, y0 * 4096, x1 * 4096, y1 * 4096], fill=255)
    box(.235, 0, .765, .30); box(.325, .30, .675, .425)                                     # the hood, outside and lining
    box(.333, .425, .3585, .635); box(.6415, .425, .667, .635)                                  # cords
    for x in (0, .695): box(x, .392, x + .305, .484); box(x, .272, x + .305, .289); box(x, .299, x + .305, .329)   # cuffs, two stripes round the arm
    box(.09, .905, .91, 1)                                                                  # hem
    box(0, .55, .085, 1)                                                                    # PLAIN
    sign = Image.new('L', (900, 900), 0)                                                    # 'wind', across the seam in the back
    s = ImageDraw.Draw(sign)
    s.ellipse([10, 10, 890, 890], outline=255, width=44)
    s.text((450, 440), '風', font=ImageFont.truetype('/System/Library/Fonts/ヒラギノ角ゴシック W8.ttc', 560), fill=255, anchor='mm')
    left, right = sign.crop((0, 0, 450, 900)), sign.crop((450, 0, 900, 900))
    y = int(.60 * 4096)
    mask.paste(right, (int(.1005 * 4096), y)); mask.paste(left, (int(.8995 * 4096) - 450, y))
    M = np.asarray(mask.resize((1024, 1024), Image.LANCZOS), float) / 255
    ink, white = shade(L, [(0, '0b0f1a'), (.45, '141b2c'), (.8, '26314a'), (1, '35435f')]), shade(L, [(0, '5a5f6c'), (.5, 'a3a9b6'), (.85, 'eef0f4'), (1, 'ffffff')])
    out['top'] = picture(ink * (1 - M[..., None]) + white * M[..., None], 255 - (255 - KIT) * M)
    top = np.asarray(out['top']).copy(); top[570:, :86] = (255, 255, 255, KIT); out['top'] = Image.fromarray(top, 'RGBA')

    f = np.asarray(get('Face_00_SKIN', (512, 512)).convert('RGB'), float)
    warm = np.array([1., .90, .82])                   # full sunlight washes the painted skin out
    out['face'] = picture(f * warm)
    out['skin'] = picture(np.asarray(get('Body_00_SKIN', (256, 256)).convert('RGB'), float) * warm)
    out['pants'] = picture(shade(light(get('Bottoms_01', (512, 512)), 6, 99.5), [(0, '474c58'), (.25, '767c89'), (.6, 'a9aeb9'), (1, 'd9dce3')]))
    out['shoes'] = picture(shade(light(get('Shoes_01', (256, 256)), 1, 99.5), [(0, '6d7480'), (.3, 'c9cdd5'), (1, 'ffffff')]))
    hair = get('Hair_00_HAIR', (256, 512))
    H = np.asarray(picture(shade(light(hair, 1, 99.6), [(0, '7f8ca6'), (.25, 'b3bed1'), (.55, 'dde4ef'), (1, 'ffffff')])))
    out['hair'] = Image.fromarray(np.concatenate([H, H], 1), 'RGBA')                        # twice, because strands run over its edge
    e = np.asarray(get('EyeIris', (256, 128)), float)
    r, g, b = e[..., 0], e[..., 1], e[..., 2]
    out['iris'] = picture(np.dstack([.45 * r + .10 * b, .35 * r + .92 * b, .35 * r + .84 * b]), e[..., 3])
    out['white'] = picture(np.asarray(get('EyeWhite', (256, 128)).convert('RGB'), float) * .6 + 98)
    shine = np.asarray(get('EyeHighlight', (256, 128)), float)
    out['shine'] = picture(np.full(shine.shape[:2] + (3,), 255.), shine[..., 3])
    for name, part, tint in (('line', 'FaceEyeline', (52, 44, 58)), ('brow', 'FaceBrow', (118, 128, 150))):
        a = np.asarray(get(part, (256, 64)), float)
        out[name] = picture(a[..., :3] / 255 * .5 * tint + np.array(tint) * .5, a[..., 3])
    return out


RIDERS = {'ren': paint_ren}


# ---------------------------------------------------------------- the headband
def headband(P, home):
    """A ring that lies on the hair, a knot, and two tails on pony1-3. P: points of head and hair."""
    c = home['head'] + [0, .118, .012]
    tilt = lambda z: .10 * z                         # higher in front
    V, N, J, F = [], [], [], []

    def quad_strip(a, b, normal, bones):              # a, b: the two edges of a ribbon
        o = len(V)
        for p, q, n, w in zip(a, b, normal, bones): V.extend([p, q]); N.extend([n, n]); J.extend([w, w])
        for i in range(len(a) - 1): F.extend([(o + 2 * i, o + 2 * i + 1, o + 2 * i + 2), (o + 2 * i + 2, o + 2 * i + 1, o + 2 * i + 3)])
    rel = P - c
    near = rel[np.abs(rel[:, 1] - tilt(rel[:, 2])) < .022]
    ang, rad = np.arctan2(near[:, 0], near[:, 2]), np.hypot(near[:, 0], near[:, 2])
    n = 40
    A = np.linspace(-math.pi, math.pi, n + 1)
    R = np.array([np.percentile(rad[np.abs((ang - a + math.pi) % (2 * math.pi) - math.pi) < .22], 88) for a in A])
    R[-1] = R[0]
    for _ in range(3): R[:-1] = (np.roll(R[:-1], 1) + 2 * R[:-1] + np.roll(R[:-1], -1)) / 4; R[-1] = R[0]
    R += .004
    ring = np.stack([np.sin(A) * R, tilt(np.cos(A) * R), np.cos(A) * R], 1) + c
    out = np.stack([np.sin(A), 0 * A, np.cos(A)], 1)
    head = [{'head': 1.}] * (n + 1)
    quad_strip(ring + [0, .017, 0] - out * .003, ring - [0, .017, 0], out, head)
    knot = ring[0] - [0, 0, .008]
    for s in (-1, 1):                                 # two loops of the knot
        T = np.linspace(0, 2 * math.pi, 9)
        mid = knot + np.stack([s * (.020 - .020 * np.cos(T)), .010 * np.sin(T) * 1.2, 0 * T - .006], 1)
        quad_strip(mid + [0, 0, .010], mid - [0, 0, .012], np.stack([-s * np.cos(T), np.sin(T), 0 * T], 1), [{'pony1': 1.}] * 9)
    for i, long in ((0, .15), (1, .29), (2, .43)): home[f'pony{i + 1}'] = knot + [0, 0, -(long - .15)]
    for s, L in ((-1, .47), (1, .40)):
        T = np.linspace(0, 1, 12)
        z = -T * L
        mid = knot + np.stack([s * (.008 + .030 * T), -.012 * T + .010 * np.sin(T * 7 + s), z], 1)
        w = .017 + .006 * T
        lean = .55 * s
        across = np.array([math.sin(lean), math.cos(lean), 0])
        bones = []
        for q in -z / .14: bones.append({'pony1': 1.} if q <= .5 else {'pony1': 1.5 - q, 'pony2': q - .5} if q <= 1.5 else {'pony2': 2.5 - q, 'pony3': q - 1.5} if q <= 2.5 else {'pony3': 1.})
        a, b = mid + across * w[:, None], mid - across * w[:, None]
        b[-1] += [0, 0, .035]                         # cut at a slant
        quad_strip(a, b, np.repeat([[math.cos(lean), -math.sin(lean), 0]], 12, 0), bones)
    return np.array(V), np.array(N, float), J, np.array(F)


# ---------------------------------------------------------------- put together
def bake(who, path, out):
    v = Vrm(path)
    turn, move, mine, home = skeleton(v)
    parts = {'Face_00_SKIN': 'face', 'EyeWhite': 'white', 'Body_00_SKIN': 'skin', 'Tops_01': 'top', 'Bottoms_01': 'pants', 'Shoes_01': 'shoes', 'HAIR': 'hair',
             'EyeIris': 'iris', 'EyeHighlight': 'shine', 'FaceEyeline': 'line', 'FaceBrow': 'brow'}
    see_through = ('iris', 'line', 'brow', 'shine')   # drawn in this order
    groups = {'body': [], 'bits': []}
    skin_of = {}
    for n in v.j['nodes']:
        if 'mesh' in n and 'skin' in n: skin_of[n['mesh']] = v.j['skins'][n['skin']]['joints']
    for mi, me in enumerate(v.j['meshes']):
        joints = skin_of[mi]
        M = np.array([np.column_stack(move[j]) for j in joints])
        to = np.array([NAMES.index(mine[j]) for j in joints])
        cache = {}
        for p in me['primitives']:
            part = next((x for k, x in parts.items() if k in v.j['materials'][p['material']]['name']), None)
            if part is None: continue
            A = p['attributes']
            key = tuple(A[k] for k in ('POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'))
            if key not in cache: cache[key] = [v.read(k) for k in key]
            P, N, UV, J, W = cache[key]
            F = v.read(p['indices'])[:, 0].astype(int).reshape(-1, 3)
            if part == 'skin':                        # only hands, neck and scalp show
                T = P[F]
                hand, neck = (np.abs(T[..., 0]) > .575).any(1), ((T[..., 1] > 1.375) & (np.abs(T[..., 0]) < .115)).any(1)
                F = F[hand | neck]
            used, F = np.unique(F, return_inverse=True); F = F.reshape(-1, 3)
            P, N, UV, J, W = P[used], N[used], UV[used], J[used].astype(int), W[used]
            W = W / W.sum(1, keepdims=True)
            P, N = P @ turn, N @ turn
            Mv = np.einsum('nk,nkij->nij', W, M[J])
            P2 = np.einsum('nij,nj->ni', Mv[:, :, :3], P) + Mv[:, :, 3]
            N2 = np.einsum('nij,nj->ni', Mv[:, :, :3], N); N2 /= np.linalg.norm(N2, axis=1, keepdims=True)
            full = np.zeros((len(P), len(NAMES)))
            for k in range(4): np.add.at(full, (np.arange(len(P)), to[J[:, k]]), W[:, k])
            if part == 'hair':
                U = UV[F][:, :, 0]; base = np.floor(U.min() + 1e-4); UV = np.column_stack([(UV[:, 0] - base) / 2, UV[:, 1]])
            x, y, w, h = PLACE[part]
            UV = (np.clip(UV, 0, 1) * [w - 1, h - 1] + [x + .5, y + .5]) / SIZE
            groups['bits' if part in see_through else 'body'].append((see_through.index(part) if part in see_through else 0, part, P2, N2, UV, full, F))
    head = np.concatenate([g[2] for g in groups['body'] if g[1] in ('hair', 'face')])
    P, N, J, F = headband(head, home)
    full = np.zeros((len(P), len(NAMES)))
    for i, w in enumerate(J):
        for b, x in w.items(): full[i, NAMES.index(b)] = x
    groups['body'].append((0, 'band', P, N, np.tile((np.array(PLAIN) * 1023 + .5) / SIZE, (len(P), 1)), full, F))

    atlas = Image.new('RGBA', SIZE, (128, 128, 128, 255))
    for name, im in RIDERS[who](v).items(): atlas.paste(im, PLACE[name][:2])
    webp = io.BytesIO(); atlas.save(webp, 'WEBP', quality=90, method=6, exact=True)

    blob, views, access = bytearray(), [], []

    def add(a, kind, target=None, **more):
        while len(blob) % 4: blob.append(0)
        view = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes}
        if target: view['target'] = target
        blob.extend(a.tobytes()); views.append(view)
        code = {'f4': 5126, 'u2': 5123, 'u1': 5121, 'i1': 5120}[a.dtype.str[1:]]
        access.append({'bufferView': len(views) - 1, 'componentType': code, 'count': len(a), 'type': kind, **more})
        return len(access) - 1
    meshes, total = [], 0
    for name, list_ in groups.items():
        list_.sort(key=lambda g: g[0])
        off, FF = 0, []
        for g in list_: FF.append(g[6] + off); off += len(g[2])
        P, N, UV, W = (np.concatenate([g[k] for g in list_]) for k in (2, 3, 4, 5)); F = np.concatenate(FF)
        order = np.argsort(-W, 1)[:, :4]; top = np.take_along_axis(W, order, 1); top /= top.sum(1, keepdims=True)
        w8 = np.round(top * 255).astype(int); w8[:, 0] += 255 - w8.sum(1)
        order[w8 == 0] = 0
        n8 = np.zeros((len(N), 4), 'i1'); n8[:, :3] = np.round(N * 127)
        prim = {'attributes': {'POSITION': add(P.astype('<f4'), 'VEC3', 34962, min=P.min(0).tolist(), max=P.max(0).tolist()), 'NORMAL': None, 'TEXCOORD_0': add(np.round(UV * 65535).astype('<u2'), 'VEC2', 34962, normalized=True),
                'JOINTS_0': add(order.astype('u1'), 'VEC4', 34962), 'WEIGHTS_0': add(w8.astype('u1'), 'VEC4', 34962, normalized=True)}, 'indices': add(F.astype('<u2').reshape(-1), 'SCALAR', 34963), 'material': len(meshes)}
        prim['attributes']['NORMAL'] = add(n8, 'VEC3', 34962, normalized=True); views[-1]['byteStride'] = 4
        meshes.append({'name': f'{who}_{name}', 'primitives': [prim]}); total += len(F)
        print(name, len(P), 'points', len(F), 'triangles', {g[1]: sum(len(x[6]) for x in list_ if x[1] == g[1]) for g in list_})
    inverse = np.stack([np.concatenate([np.eye(4)[:3], [[*-home[n], 1]]]).reshape(-1) for n in NAMES]).astype('<f4')
    ibm = add(inverse, 'MAT4')
    while len(blob) % 4: blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(webp.getvalue())}); blob.extend(webp.getvalue())
    while len(blob) % 4: blob.append(0)

    nodes = [{'name': n, 'translation': (home[n] - (home[PARENT[n]] if PARENT[n] else 0)).round(5).tolist()} for n in NAMES]
    for i, n in enumerate(NAMES):
        kids = [k for k, m in enumerate(NAMES) if PARENT[m] == n]
        for s, k in ((1, 'L'), (-1, 'R')):            # where a handle lies in the closed fist
            if n == 'hand' + k: kids.append(len(nodes)); nodes.append({'name': 'grip' + k, 'translation': (spin((0, 0, 1), -45 * s) @ np.array([s * .083, -.030, -.004])).round(5).tolist()})
        if kids: nodes[i]['children'] = kids
    first = len(nodes)
    nodes += [{'name': m['name'], 'mesh': i, 'skin': 0} for i, m in enumerate(meshes)]
    nodes.append({'name': who, 'children': [0, first, first + 1]})
    tex = {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 1}
    doc = {'asset': {'version': '2.0', 'generator': 'tools/bake_rider.py'}, 'scene': 0, 'scenes': [{'nodes': [len(nodes) - 1]}], 'nodes': nodes, 'meshes': meshes,
           'skins': [{'joints': list(range(len(NAMES))), 'inverseBindMatrices': ibm, 'skeleton': 0}], 'accessors': access, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
           'materials': [{'name': 'anime', 'doubleSided': True, 'pbrMetallicRoughness': tex}, {'name': 'animeface', 'doubleSided': True, 'alphaMode': 'BLEND', 'pbrMetallicRoughness': tex}],
           'images': [{'mimeType': 'image/webp', 'bufferView': len(views) - 1}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
           'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': 0}}}], 'extensionsUsed': ['EXT_texture_webp', 'KHR_mesh_quantization'], 'extensionsRequired': ['EXT_texture_webp', 'KHR_mesh_quantization']}
    text = json.dumps(doc, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
    data = struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(blob)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob)
    open(f'{out}/{who}.glb', 'wb').write(data)
    print(f'{who}.glb', len(data) >> 10, 'KB,', len(webp.getvalue()) >> 10, 'KB of it the picture,', total, 'triangles')
    return atlas


if __name__ == '__main__':
    who, path, out = sys.argv[1:4]
    atlas = bake(who, path, out)
    if len(sys.argv) > 4: atlas.convert('RGB').save(sys.argv[4])
