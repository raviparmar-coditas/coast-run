"""Makes our riders out of characters from VRoid Studio: assets/<rider>.glb.

  python tools/bake_rider.py <folder with the .vrm files> assets [rider ...]        needs numpy, pillow, meshoptimizer

The characters are the CC0 samples in github.com/madjin/vrm-samples (vroid/beta); a file that does not say CC0 is refused.
For each rider: takes a face, hair and clothes, tailors them to one body (vrm.py), paints them (rider_paint.py), closes the fists,
lowers the arms to 45 degrees, folds the ~100 bones into the ones src/rider.js poses, and packs all textures into one picture.
In that picture alpha 100 marks what takes the player's colour, 0 is a hole (see src/anime.js). Two meshes come out:
<rider>_body, and <rider>_bits (eyes and brows, see-through, hidden far away). Bones called x1, x2, x3 are a chain that streams in the wind.
"""
import io, json, math, os, struct, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vrm import Vrm, Piece, spin
import rider_paint

FILES = {'M': 'HairSample_Male', 'Fu': 'Sakurada_Fumiriya', 'HF': 'HairSample_Female', 'Sh': 'Sendagaya_Shino', 'Vi': 'Vita'}
FINGERS = [s + f + p for s in ('left', 'right') for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Little') for p in ('Proximal', 'Intermediate', 'Distal')]
HUMAN = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', 'leftEye', 'rightEye'] + [s + b for s in ('left', 'right') for b in ('Shoulder', 'UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot', 'Toes')] + FINGERS

# ---------------------------------------------------------------- bones
OURS = {'hips': 'hips', 'spine': 'spine', 'chest': 'chest', 'upperChest': 'chest', 'neck': 'neck', 'head': 'head', 'Shoulder': 'chest', 'UpperArm': 'upperarm', 'LowerArm': 'forearm', 'Hand': 'hand', 'UpperLeg': 'thigh', 'LowerLeg': 'shin', 'Foot': 'foot', 'Toes': 'foot', 'Eye': 'head'}
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for k in 'LR': PARENT.update({'upperarm' + k: 'chest', 'forearm' + k: 'upperarm' + k, 'hand' + k: 'forearm' + k, 'thigh' + k: 'hips', 'shin' + k: 'thigh' + k, 'foot' + k: 'shin' + k})


def split(name): return ('left', name[4:]) if name.startswith('left') else ('right', name[5:]) if name.startswith('right') else ('', name)
def ours(name):
    side, bit = split(name)
    own = OURS.get(bit, 'hand')                       # what is not listed is a finger
    return own + ({'left': 'L', 'right': 'R'}[side] if side and own not in ('chest', 'head') else '')


def bend(name):                                       # from arms out to arms at 45 degrees, hands closed
    side, bit = split(name); s = 1 if side == 'left' else -1; Z, X = (0, 0, 1), (1, 0, 0)
    if bit == 'Shoulder': return spin(Z, -6 * s)
    if bit == 'UpperArm': return spin(Z, -39 * s)
    for finger, extra in (('Index', -6), ('Middle', 0), ('Ring', 2), ('Little', 4)):
        if bit.startswith(finger): return spin(Z, -s * ({'Proximal': 62, 'Intermediate': 84, 'Distal': 48}[bit[len(finger):]] + extra))
    return {'ThumbProximal': spin(Z, -s * 12) @ spin(X, 48), 'ThumbIntermediate': spin(X, 52), 'ThumbDistal': spin(X, 36)}.get(bit, np.eye(3))


def pose(body):                                       # how every human bone moves (3x4), and where our bones end up
    move, home = {}, {}

    def go(name):
        if name in move: return
        R0, t0 = np.eye(3), np.zeros(3)
        if body.up[name]: go(body.up[name]); R0, t0 = move[body.up[name]]
        p, R = body.home[name], bend(name)
        move[name] = (R0 @ R, t0 + R0 @ (p - R @ p))
        if split(name)[1] not in ('upperChest', 'Shoulder', 'Toes', 'Eye') and name not in FINGERS: home[ours(name)] = R0 @ p + t0
    for name in HUMAN: go(name)
    return move, home


# ---------------------------------------------------------------- one picture for everything: name -> x, y, width, height
SIZE = (1024, 2048)
LONG = {'top': (0, 0, 1024, 1024), 'face': (0, 1024, 512, 512), 'pants': (512, 1024, 512, 512), 'hair': (0, 1536, 256, 512), 'hair2': (256, 1536, 256, 512), 'skin': (512, 1536, 256, 256), 'shoes': (768, 1536, 256, 256),
        'iris': (512, 1792, 256, 128), 'white': (768, 1792, 256, 128), 'shine': (512, 1920, 256, 64), 'lash': (512, 1984, 256, 64), 'line': (768, 1920, 256, 64), 'brow': (768, 1984, 256, 64)}   # hair must stay where it is: src/anime.js knows
BARE = {**LONG, 'pants': (512, 1024, 512, 256), 'skin': (512, 1280, 512, 256)}                          # legs that show need more room
SUIT = {**LONG, 'skin': (512, 1024, 512, 512), 'pants': (512, 1536, 256, 256)}
PLAIN = (.03, .78)                                    # a spot in 'top' that is nothing but the player's colour
SEE_THROUGH = ('white', 'iris', 'line', 'lash', 'brow', 'shine')[1:]                                    # drawn in this order
FACE = {'face': 'Face_00_SKIN', 'white': 'EyeWhite', 'iris': 'EyeIris', 'shine': 'EyeHighlight', 'line': 'FaceEyeline', 'lash': 'FaceEyelash', 'brow': 'FaceBrow'}


# ---------------------------------------------------------------- extras made here: ribbons and scarves
class Ribbons:
    def __init__(self): self.V, self.N, self.J, self.F = [], [], [], []

    def add(self, a, b, normal, bones):               # a, b: the two edges of a ribbon
        o = len(self.V)
        for p, q, n, w in zip(a, b, normal, bones): self.V += [p, q]; self.N += [n, n]; self.J += [w, w]
        for i in range(len(a) - 1): self.F += [(o + 2 * i, o + 2 * i + 1, o + 2 * i + 2), (o + 2 * i + 2, o + 2 * i + 1, o + 2 * i + 3)]


def on_chain(chain, t):                               # weights at t bones along a chain of three
    lo = int(np.clip(math.floor(t - .5), 0, 2)); hi = min(2, lo + 1); f = float(np.clip(t - .5 - lo, 0, 1))
    return {f'{chain}{lo + 1}': 1 - f, f'{chain}{hi + 1}': f} if hi != lo and f > 0 else {f'{chain}{lo + 1}': 1.}


def tails(r, home, chain, knot, parent, each):        # each: (side, length, width, spread)
    step = max(e[1] for e in each) / 3
    for i in range(3): home[f'{chain}{i + 1}'] = knot - [0, 0, .001 + step * i]; PARENTS[f'{chain}{i + 1}'] = f'{chain}{i}' if i else parent
    for s, L, wide, spread in each:
        T = np.linspace(0, 1, 13)
        mid = knot + np.stack([s * (.008 + spread * T), -.012 * T + .010 * np.sin(T * 7 + s), -T * L], 1)
        lean, w = .55 * s, wide * (1 + .35 * T)
        across = np.array([math.sin(lean), math.cos(lean), 0])
        a, b = mid + across * w[:, None], mid - across * w[:, None]; b[-1] += [0, 0, wide * 2]              # cut at a slant
        r.add(a, b, np.repeat([[math.cos(lean), -math.sin(lean), 0]], 13, 0), [on_chain(chain, t * L / step) for t in T])


def headband(home, near):
    """A ring that lies on the hair, a knot, and two tails. near: points of head and hair."""
    r, c = Ribbons(), home['head'] + [0, .118, .012]
    tilt = lambda z: .10 * z                         # higher in front
    rel = near - c; rel = rel[np.abs(rel[:, 1] - tilt(rel[:, 2])) < .022]
    ang, rad = np.arctan2(rel[:, 0], rel[:, 2]), np.hypot(rel[:, 0], rel[:, 2])
    A = np.linspace(-math.pi, math.pi, 41)
    R = np.array([np.percentile(rad[np.abs((ang - a + math.pi) % (2 * math.pi) - math.pi) < .22], 88) for a in A[:-1]])
    for _ in range(3): R = (np.roll(R, 1) + 2 * R + np.roll(R, -1)) / 4
    R = np.append(R, R[0]) + .004
    ring, out = np.stack([np.sin(A) * R, tilt(np.cos(A) * R), np.cos(A) * R], 1) + c, np.stack([np.sin(A), 0 * A, np.cos(A)], 1)
    r.add(ring + [0, .017, 0] - out * .003, ring - [0, .017, 0], out, [{'head': 1.}] * 41)
    knot = ring[0] - [0, 0, .008]
    for s in (-1, 1):                                 # two loops of the knot
        T = np.linspace(0, 2 * math.pi, 9); mid = knot + np.stack([s * (.020 - .020 * np.cos(T)), .012 * np.sin(T), 0 * T - .006], 1)
        r.add(mid + [0, 0, .010], mid - [0, 0, .012], np.stack([-s * np.cos(T), np.sin(T), 0 * T], 1), [{'pony1': 1.}] * 9)
    tails(r, home, 'pony', knot, 'head', [(-1, .47, .017, .030), (1, .40, .017, .030)])
    return r


def scarf(home, near):
    """Wound twice round the neck, two long ends behind."""
    r, c = Ribbons(), home['neck'] + [0, .012, .012]
    A = np.linspace(-math.pi, math.pi, 33)
    for turn_, (up, wide, fat, tip) in enumerate(((0, .098, .034, .16), (.034, .088, .030, -.10))):
        B = np.linspace(0, 2 * math.pi, 9)
        ring = lambda b: np.stack([np.sin(A) * (wide + fat * math.cos(b) * (1 + .10 * np.sin(A * 5 + turn_))), up + fat * 1.15 * math.sin(b) * (1 + .12 * np.sin(A * 4 + 2 * turn_)) + tip * .12 * np.cos(A) + .006 * np.sin(A * 7), np.cos(A) * (wide * 1.02 + fat * math.cos(b))], 1) + c
        for b0, b1 in zip(B, B[1:]):
            m = (b0 + b1) / 2; r.add(ring(b0), ring(b1), np.stack([np.sin(A) * math.cos(m), 0 * A + math.sin(m), np.cos(A) * math.cos(m)], 1), [{'neck': .6, 'chest': .4}] * 33)
    tails(r, home, 'scarf', c + [0, .01, -.115], 'chest', [(-1, .86, .036, .05), (1, .68, .036, .06)])
    return r


# ---------------------------------------------------------------- hair that moves
def smooth(x):
    x = min(1., max(0., float(x))); return x * x * (3 - 2 * x)


def hang(piece, take, chain, parent, top, home, soft=.06):
    """Gives part of the hair a chain of three bones. take: which points. top: where it starts to hang free."""
    P = piece.P; low = P[take, 1].min(); step = (top - low) / 3
    near = take & (np.abs(P[:, 1] - top) < .035); pin = P[near].mean(0)
    if chain.startswith('tail'): pin[0] = np.sign(pin[0]) * np.abs(P[near, 0]).min(); soft = .02       # tied at the side of the head
    mid = P[take & (P[:, 1] < low + .06)].mean(0)
    for i in range(3): home[f'{chain}{i + 1}'] = pin + (mid - pin) * i / 3; PARENTS[f'{chain}{i + 1}'] = f'{chain}{i}' if i else parent
    return [(i, on_chain(chain, max(0, (top - P[i, 1]) / step)), smooth((top + soft / 2 - P[i, 1]) / soft)) for i in np.flatnonzero(take)]


def spikes(piece, home):
    """Adds big spikes to a head of hair, pointing up and back."""
    c = home['head'] + [0, .105, -.012]
    for t in np.unique(piece.tag):                    # drop the one loose strand on top
        k = piece.tag == t
        if piece.P[k, 1].max() > c[1] + .150 and np.ptp(piece.P[k, 0]) < .06: piece = piece.only(~k[piece.F].any(1)); break
    out, rnd = [piece], np.random.default_rng(4)
    rows = [(80, [0], .23, .058), (56, [-150, -100, -52, 52, 100, 150, 180], .21, .056), (54, [-14, 16], .15, .046), (28, [-172, -135, -100, -68, 68, 100, 135, 168], .185, .052), (0, [-160, -128, 128, 160, 180], .15, .046)]
    for up, around, long, fat in rows:
        for a in around:
            e, a = math.radians(up + rnd.uniform(-5, 5)), math.radians(a + rnd.uniform(-6, 6)); L = long * rnd.uniform(.88, 1.14)
            d = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])
            end = d * [1, 1, .9] + [0, .75, -.42]; end /= np.linalg.norm(end)
            side = np.cross(d, [0, 0, 1.]) if abs(d[1]) > .9 else np.cross(d, [0, 1., 0]); side /= np.linalg.norm(side)
            rings, n = 7, 8; P, N, UV, F = [], [], [], []
            for r in range(rings):
                q = r / (rings - 1); way = d * (1 - q) + end * q; way /= np.linalg.norm(way); mid = c + d * [.070, .072, .078] + (d * (q - q * q * .5) + end * q * q * .5) * L
                x = side - way * (side @ way); x /= np.linalg.norm(x); y = np.cross(way, x); w = fat * (1 - q) ** .72 * (1 + .25 * q)
                for k in range(n):
                    b = 2 * math.pi * k / n; o = x * math.cos(b) + y * math.sin(b) * .62; P.append(mid + o * max(w, .0005)); N.append(o * .9 + way * .35 * q); UV.append(((.15 + .7 * abs(1 - 2 * k / n)) * .8, .10 + .86 * q))
            for r in range(rings - 1):
                for k in range(n): p0, p1, p2, p3 = r * n + k, r * n + (k + 1) % n, r * n + n + k, r * n + n + (k + 1) % n; F += [(p0, p1, p2), (p2, p1, p3)]
            N = np.array(N); W = np.zeros((len(P), len(HUMAN))); W[:, HUMAN.index('head')] = 1
            out.append(Piece(np.array(P), N / np.linalg.norm(N, axis=1, keepdims=True), np.array(UV), W, np.array(F)))
    return Piece.join(out)


# ---------------------------------------------------------------- the riders
def no(piece, *tests): bad = np.any(tests, 0); return piece.only(~bad[piece.F].any(1))

def plain_hoodie(v, body, girth, hood=True, cords=True):
    p = v['M'].piece('Tops_01', HUMAN); u, w = p.UV.T; near = lambda x: (u > x - .02) & (u < x + .02)
    drop = [np.zeros(len(u), bool)]
    if not hood: drop.append((w < .43) & (u > .22) & (u < .78))
    if not cords: drop.append((w > .42) & (w < .632) & (near(.347) | near(.653)) & (np.abs(p.P[:, 0]) < .08) & (p.P[:, 2] > .04))
    return v['M'].fit(no(p, *drop), body, HUMAN, girth)

def trousers(v, body, girth, cut=None, flare=0):
    p = v['M'].piece('Bottoms_01', HUMAN)
    if cut:
        p = p.clip(cut - p.UV[:, 1])
        for s in (-1, 1):                             # wider towards the hem
            leg = p.P[:, 0] * s > 0; c = p.P[leg][:, [0, 2]].mean(0); t = np.clip((p.UV[leg, 1] - .28) / (cut - .28), 0, 1)[:, None]
            q = p.P[leg]; q[:, [0, 2]] = c + (q[:, [0, 2]] - c) * (1 + flare * t); p.P[leg] = q
    return v['M'].fit(p, body, HUMAN, girth, girth)

def body_skin(b, keep):
    p = b.piece('Body_00_SKIN', HUMAN); x, y, z = np.abs(p.P[:, 0]), p.P[:, 1], p.P[:, 2]
    return p.only(keep(p, x, y, z)[p.F].any(1))
HANDS = lambda b: lambda p, x, y, z: x > np.abs(b.home['leftHand'][0]) - .05
NECK = lambda b, low=.08, wide=.105: lambda p, x, y, z: (y > b.home['neck'][1] - low) & (x < wide)
LEGS = lambda b, top=.75: lambda p, x, y, z: y < b.home['leftUpperLeg'][1] * top
either = lambda *f: lambda *a: np.any([g(*a) for g in f], 0)


def riko(v):
    b = v['HF']; H = b.piece('HAIR', HUMAN)
    ear = np.zeros(len(H.P), bool)
    for t in np.unique(H.tag):                        # the sample wears cat ears; Riko does not
        i = H.tag == t; lo, hi = H.P[i].min(0), H.P[i].max(0)
        if hi[1] > 1.64 and lo[1] > 1.50 and abs(lo[0] + hi[0]) > .1: ear |= i
    H = no(H, ear).fewer(8600)
    return b, {'hair': H, 'top': plain_hoodie(v, b, .86), 'pants': trousers(v, b, .97, .47, .16), 'shoes': b.piece('Shoes_01', HUMAN), 'skin': body_skin(b, either(HANDS(b), NECK(b), LEGS(b, .72)))}, b

def ren(v):
    b = v['M']
    return b, {'hair': b.piece('HAIR', HUMAN), 'top': plain_hoodie(v, b, 1), 'pants': trousers(v, b, 1), 'shoes': b.piece('Shoes_01', HUMAN), 'skin': body_skin(b, either(HANDS(b), NECK(b)))}, b

def spark(v):
    b = v['M']; p = v['Fu'].piece('Tops_01', HUMAN); vest = p.only((p.islands() == 0)[p.F].all(1))
    arms = lambda p, x, y, z: x > .135
    chest = lambda p, x, y, z: (y > 1.22) & (x < .10) & (z > .02)
    return b, {'hair': spikes(b.piece('HAIR', HUMAN).fewer(7000), b.home), 'top': v['Fu'].fit(vest, b, HUMAN, 1.05), 'pants': trousers(v, b, 1.06), 'shoes': b.piece('Shoes_01', HUMAN), 'skin': body_skin(b, either(arms, NECK(b), chest))}, v['Fu']

def kage(v):
    b, f = v['M'], v['Fu']
    H = f.fit(f.piece('HAIR_01', HUMAN).fewer(6200), b, HUMAN); H2 = f.fit(f.piece('HAIR_02', HUMAN).fewer(1700), b, HUMAN)
    return b, {'hair': H, 'hair2': H2, 'top': plain_hoodie(v, b, .97, hood=False, cords=False), 'pants': trousers(v, b, 1), 'shoes': b.piece('Shoes_01', HUMAN), 'skin': body_skin(b, either(HANDS(b), NECK(b, .055, .10)))}, f

def volt(v):
    b = v['Vi']
    cloth = b.piece('Tops_01', HUMAN); a = np.asarray(b.picture('Tops_01', (512, 512)))[..., 3]
    seen = np.zeros(len(cloth.F), bool)                                                                    # throw away what is only hole
    for w in np.random.default_rng(1).dirichlet([1, 1, 1], 24): uv = np.einsum('k,nkc->nc', w, cloth.UV[cloth.F]); seen |= a[(uv[:, 1] * 511).astype(int).clip(0, 511), (uv[:, 0] * 511).astype(int).clip(0, 511)] > 100
    return b, {'hair': Piece.join([b.piece(m, HUMAN) for m in ('HAIR_01', 'HAIR_02')]).fewer(7000), 'hair2': b.piece('HAIR_03', HUMAN), 'top': cloth.only(seen), 'shoes': b.piece('Shoes_01', HUMAN), 'skin': b.piece('Body_00_SKIN', HUMAN).fewer(5200)}, b

def bones(v):
    b = v['Sh']
    return b, {'hair': b.piece('HAIR_01', HUMAN).fewer(8600), 'hair2': b.piece('HAIR_02', HUMAN), 'top': plain_hoodie(v, b, .88, hood=False, cords=False), 'pants': trousers(v, b, .97, .47, .16), 'shoes': b.piece('Shoes_01', HUMAN), 'skin': body_skin(b, either(HANDS(b), NECK(b, .055, .09), LEGS(b, .72)))}, b


MOVING = {                                            # rider: hair that hangs free -> [(which points, chain, bone it hangs from, height above the head bone)]
    'riko': [(lambda p, h: (p.tag < 0) & (p.P[:, 0] > 0), 'tailL', .155), (lambda p, h: (p.tag < 0) & (p.P[:, 0] < 0), 'tailR', .155)],
    'bones': [(lambda p, h: (p.P[:, 1] < h[1] - .02) & (p.P[:, 2] < h[2] + .035), 'mane', -.02)],
}
RIDERS = {'riko': (riko, BARE, None, 1.04), 'spark': (spark, LONG, None, 1.), 'kage': (kage, LONG, scarf, 1.), 'volt': (volt, SUIT, None, 1.02), 'bones': (bones, BARE, None, 1.05), 'ren': (ren, LONG, headband, 1.)}
PARENTS = {}


# ---------------------------------------------------------------- put together
def bake(who, v, out):
    make, place, extra, tall = RIDERS[who]
    body, parts, head = make(v)
    for slot, name in FACE.items():
        try: parts[slot] = head.fit(head.piece(name, HUMAN), body, HUMAN)
        except ValueError: pass                       # this face has none
    PARENTS.clear(); PARENTS.update(PARENT)
    move, home = pose(body)
    weights = {}
    for take, chain, up in MOVING.get(who, []):
        p = parts['hair']; weights[chain] = hang(p, take(p, body.home['head']), chain, 'head', body.home['head'][1] + up, home, .16)
    near = np.concatenate([parts['hair'].P, parts['face'].P])
    r = extra(home, near) if extra else None
    names = list(PARENTS)
    M = np.array([np.column_stack(move[n]) for n in HUMAN]); to = np.array([names.index(ours(n)) for n in HUMAN])
    groups = {'body': [], 'bits': []}
    for slot, p in parts.items():
        Mv = np.einsum('nk,kij->nij', p.W, M)
        P = np.einsum('nij,nj->ni', Mv[:, :, :3], p.P) + Mv[:, :, 3]
        N = np.einsum('nij,nj->ni', Mv[:, :, :3], p.N); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        full = np.zeros((len(P), len(names))); np.add.at(full.T, to, p.W.T)
        if slot == 'hair':
            for list_ in weights.values():
                for i, w, k in list_:
                    full[i] *= 1 - k
                    for n, x in w.items(): full[i, names.index(n)] += x * k
        UV = p.UV.copy()
        x, y, w, h = place[slot]
        if slot in ('hair', 'hair2'):                 # strands run over the side of their picture: fold them back
            u = UV[:, 0] % 2; UV[:, 0] = np.where(u > 1, 2 - u, u); UV[:, 1] = UV[:, 1].clip(0, 1)
        UV = (UV.clip(0, 1) * [w - 1, h - 1] + [x + .5, y + .5]) / SIZE
        see = slot in SEE_THROUGH
        groups['bits' if see else 'body'].append((SEE_THROUGH.index(slot) if see else 0, slot, P, N, UV, full, p.F))
    if r:
        full = np.zeros((len(r.V), len(names)))
        for i, w in enumerate(r.J):
            for b, x in w.items(): full[i, names.index(b)] = x
        groups['body'].append((0, 'cloth', np.array(r.V), np.array(r.N, float), np.tile((np.array(PLAIN) * 1023 + .5) / SIZE, (len(r.V), 1)), full, np.array(r.F)))

    atlas = Image.new('RGBA', SIZE, (128, 128, 128, 255))
    for name, im in getattr(rider_paint, who)(v, {k: p[2:] for k, p in place.items()}).items(): atlas.paste(im, place[name][:2])
    webp = io.BytesIO(); atlas.save(webp, 'WEBP', quality=88, method=6, exact=True)

    blob, views, access = bytearray(), [], []

    def add(a, kind, target=None, **more):
        while len(blob) % 4: blob.append(0)
        view = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes}
        if target: view['target'] = target
        blob.extend(a.tobytes()); views.append(view)
        access.append({'bufferView': len(views) - 1, 'componentType': {'f4': 5126, 'u2': 5123, 'u1': 5121, 'i1': 5120}[a.dtype.str[1:]], 'count': len(a), 'type': kind, **more})
        return len(access) - 1
    meshes, total = [], 0
    for name, list_ in groups.items():
        list_.sort(key=lambda g: g[0])
        at = np.cumsum([0] + [len(g[2]) for g in list_])
        P, N, UV, W = (np.concatenate([g[k] for g in list_]) for k in (2, 3, 4, 5)); F = np.concatenate([g[6] + o for g, o in zip(list_, at)])
        P = P * tall
        order = np.argsort(-W, 1)[:, :4]; top = np.take_along_axis(W, order, 1); top /= top.sum(1, keepdims=True)
        w8 = np.round(top * 255).astype(int); w8[:, 0] += 255 - w8.sum(1); order[w8 == 0] = 0
        n8 = np.zeros((len(N), 4), 'i1'); n8[:, :3] = np.round(N * 127)
        prim = {'attributes': {'POSITION': add(P.astype('<f4'), 'VEC3', 34962, min=P.astype('f4').min(0).tolist(), max=P.astype('f4').max(0).tolist()), 'TEXCOORD_0': add(np.round(UV * 65535).astype('<u2'), 'VEC2', 34962, normalized=True),
                'JOINTS_0': add(order.astype('u1'), 'VEC4', 34962), 'WEIGHTS_0': add(w8.astype('u1'), 'VEC4', 34962, normalized=True)}, 'indices': add(F.astype('<u2').reshape(-1), 'SCALAR', 34963), 'material': len(meshes)}
        prim['attributes']['NORMAL'] = add(n8, 'VEC3', 34962, normalized=True); views[-1]['byteStride'] = 4
        meshes.append({'name': f'{who}_{name}', 'primitives': [prim]}); total += len(F)
        print(' ', name, len(P), 'points', {g[1]: len(g[6]) for g in list_})
    home = {n: p * tall for n, p in home.items()}
    ibm = add(np.stack([np.concatenate([np.eye(4)[:3], [[*-home[n], 1]]]).reshape(-1) for n in names]).astype('<f4'), 'MAT4')
    while len(blob) % 4: blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(webp.getvalue())}); blob.extend(webp.getvalue())
    while len(blob) % 4: blob.append(0)

    nodes = [{'name': n, 'translation': (home[n] - (home[PARENTS[n]] if PARENTS[n] else 0)).round(5).tolist()} for n in names]
    for i, n in enumerate(names):
        kids = [k for k, m in enumerate(names) if PARENTS[m] == n]
        for s, k in ((1, 'L'), (-1, 'R')):            # where a handle lies in the closed fist
            if n == 'hand' + k: kids.append(len(nodes)); nodes.append({'name': 'grip' + k, 'translation': (spin((0, 0, 1), -45 * s) @ np.array([s * .083, -.030, -.004]) * tall).round(5).tolist()})
        if kids: nodes[i]['children'] = kids
    first = len(nodes)
    nodes += [{'name': m['name'], 'mesh': i, 'skin': 0} for i, m in enumerate(meshes)]
    nodes.append({'name': who, 'children': [0, first, first + 1]})
    tex = {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 1}
    doc = {'asset': {'version': '2.0', 'generator': 'tools/bake_rider.py'}, 'scene': 0, 'scenes': [{'nodes': [len(nodes) - 1]}], 'nodes': nodes, 'meshes': meshes,
           'skins': [{'joints': list(range(len(names))), 'inverseBindMatrices': ibm, 'skeleton': 0}], 'accessors': access, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
           'materials': [{'name': 'anime', 'doubleSided': True, 'pbrMetallicRoughness': tex}, {'name': 'animeface', 'doubleSided': True, 'alphaMode': 'BLEND', 'pbrMetallicRoughness': tex}],
           'images': [{'mimeType': 'image/webp', 'bufferView': len(views) - 1}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
           'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': 0}}}], 'extensionsUsed': ['EXT_texture_webp', 'KHR_mesh_quantization'], 'extensionsRequired': ['EXT_texture_webp', 'KHR_mesh_quantization']}
    text = json.dumps(doc, separators=(',', ':')).encode(); text += b' ' * (-len(text) % 4)
    data = struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(blob)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob)
    open(f'{out}/{who}.glb', 'wb').write(data)
    leg = sum(np.linalg.norm(home[a] - home[b]) for a, b in (('thighL', 'shinL'), ('shinL', 'footL')))
    print(f'{who}.glb', len(data) >> 10, 'KB,', len(webp.getvalue()) >> 10, 'KB of it the picture,', total, f'triangles, legs {leg:.2f} m, {max(g[2][:, 1].max() for g in groups["body"]) * tall:.2f} m tall')
    return atlas


if __name__ == '__main__':
    folder, out, *who = sys.argv[1:]
    find = {f[:-4]: os.path.join(d, f) for d, _, fs in os.walk(folder) for f in fs if f.endswith('.vrm')}
    v = {k: Vrm(find[n]) for k, n in FILES.items()}
    for w in who or RIDERS:
        atlas = bake(w, v, out)
        if os.environ.get('LOOK'): atlas.convert('RGB').save(os.path.join(os.environ['LOOK'], f'atlas-{w}.jpg'))
