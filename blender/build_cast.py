"""Builds every rider: one skeleton, and all the body parts that src/cast.js picks from.

  blender -b --factory-startup --python blender/build_cast.py -- cast assets

Same axes as build_assets.py: Z up, facing -Y, their left is +X. All designs are our own.
A part named 'spark_hair' is used by Spark only. The material 'kit' takes the player's colour in a shared race.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_assets import *
import details

m = lambda p, s: (p[0] * s, p[1], p[2])
mid = lambda a, b, t: tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
both = lambda fn: [fn(1), fn(-1)]

# Extra bones, hanging off the old ones. Nothing in the old poses moves them; src/rider.js does.
SCARF = [(0, .085, 1.50), (0, .28, 1.50), (0, .50, 1.49), (0, .74, 1.47)]
PONY = [(0, .13, 1.795), (0, .30, 1.795), (0, .48, 1.77), (0, .72, 1.74)]
for i in range(3):
    BONES[f'pony{i + 1}'] = (PONY[i], PONY[i + 1], f'pony{i}' if i else 'head')
    BONES[f'scarf{i + 1}'] = (SCARF[i], SCARF[i + 1], f'scarf{i}' if i else 'neck')

ARMS = ['upperarmL', 'upperarmR', 'forearmL', 'forearmR', 'handL', 'handR']
LEGS = ['thighL', 'thighR', 'shinL', 'shinR']


def ball(c, r, material, seg=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2 + 2, radius=1)
    bm.transform(Matrix.Translation(c) @ Matrix.Diagonal((*r, 1)))
    me = bpy.data.meshes.new('ball')
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    o = bpy.data.objects.new('ball', me)
    scene.collection.objects.link(o)
    return o


def along(a, b):                             # turns "up" into the direction a -> b, and stands on a
    d = Vector(b) - Vector(a)
    return Matrix.Translation(a) @ d.to_track_quat('Z', 'X').to_matrix().to_4x4(), d.length


def shell(a, b, w0, w1, material, bevel=.012, sides=0):
    """A tapering bar from a to b. w0, w1: (width, depth) at each end. sides: 0 for a box, else a tube."""
    M, L = along(a, b)
    v, f = [], []
    n = sides or 4
    for z, (w, d) in ((0, w0), (L, w1)):
        for i in range(n):
            t = (i + .5) / n * math.tau
            k = 1 if sides else math.sqrt(2)
            v.append((math.cos(t) * w / 2 * k, math.sin(t) * d / 2 * k, z))
    f = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    o = obj_from('shell', v, f, [material], smooth=bool(sides))
    if bevel and not sides:
        do_bevel(o, bevel)
    o.data.transform(M)
    return o


def rigid(o, bone):                          # the whole piece moves with one bone
    o.vertex_groups.new(name=bone).add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
    return o


def part(name, objs):
    o = join(name, objs) if len(objs) > 1 else objs[0]
    o.name = name
    return o


def moulded(clay, name, material, faces, bones, sigma=.03):
    o = clay.mesh(name, material, faces)
    skin(o, bones, sigma)
    return o


def anime_head(c, ears=True):
    """Round skull, soft cheeks, small chin, hardly any nose. The eyes are drawn on later (details.face)."""
    c.ell((0, .008, 1.708), (.088, .097, .098))
    c.cap((0, -.022, 1.668), (0, -.058, 1.604), .064, .029, .035)
    both(lambda s: c.ell((s * .036, -.038, 1.650), (.040, .046, .040), .045))
    c.ell((0, -.0890, 1.648), (.006, .013, .008), .012)
    if ears:
        both(lambda s: c.ell((s * .088, .012, 1.668), (.011, .020, .028), .008))


def bangs(locks, z=1.808):
    """Strands from the crown over the forehead. locks: (x, length, sideways drift)."""
    out = []
    for x, l, k in locks:
        a, b = (x * .45, -.012, z + .004), (x * .95, -.080 + abs(x) * .28, z - .042)
        out += [(a, b, .026, .018), (b, (x * 1.22 + k, -.114 + abs(x) * .42, z - .042 - l), .021, .010)]
    return out


def head_only(name, material, arms=None):         # arms: how far down the forearm the skin begins, None for no arms
    c = Clay((-.12, -.14, 1.46), (.12, .13, 1.83), .0070)
    anime_head(c)
    c.cap((0, .01, 1.48), (0, 0, 1.62), .046, .044, .02)
    o = moulded(c, name, material, 2600, ['head', 'neck'], .018)
    if arms is None:
        return o
    c = Clay((-.60, -.09, .98), (.60, .09, 1.28), .0085)            # forearms and hands; the rest is under the clothes
    both(lambda s: c.cap(m(mid(EL, WR, arms), s), m(WR, s), .043 - .014 * arms, .029, .02))
    return part(name, [o, moulded(c, 'forearms', material, 500, ['forearmL', 'forearmR', 'handL', 'handR'], .018), *details.hands(material, .92)])


def hair(name, material, spikes, faces, bones=('head',), cap=(.101, .108, .100), line=1.690, extra=None, box=((-.34, -.30, 1.40), (.34, .40, 2.16))):
    """A cap of hair that is open over the face, with locks. spikes: (from, to, thickness[, blend])."""
    c = Clay(*box, .0080)
    c.ell((0, .018, 1.722), cap)
    c.cut(line + 1.05 * np.clip(-c.p[..., 1] - .025, 0, .2) - .75 * np.clip(c.p[..., 1], 0, .14) - c.p[..., 2])
    for a, b, r, *k in spikes:
        c.cap(a, b, r, .018 if k and k[0] == .018 else .0055, k[0] if k else .014)
    if extra:
        extra(c)
    o = c.mesh(name, material, faces)
    skin(o, list(bones), .05)
    return o


def shoes():
    c = Clay((-.2, -.26, -.01), (.2, .1, .16), .006)
    both(lambda s: c.cap(m((.112, .035, .042), s), m((.122, -.075, .045), s), .043, .046, .02))
    both(lambda s: c.cap(m((.122, -.075, .042), s), m((.128, -.175, .034), s), .046, .038, .02))
    both(lambda s: c.cap(m((.112, .02, .06), s), m((.112, .012, .115), s), .042, .046, .02))
    c.cut(.002 - c.p[..., 2])
    c.cut(c.p[..., 2] - .125)
    o = c.mesh('shoes', mat('shoe', (.035, .035, .04), .75), 2600)
    recolour(o, mat('sole', (.82, .80, .74), .8), lambda p: p.z < .026, [((0, 0, .026), (0, 0, 1))])
    skin(o, ['footL', 'footR'], .05)
    return [o]


# ---------------------------------------------------------------- Spark: spiky-haired fighter

def bare(name, material, big=1.0, faces=5600):
    """Head, neck, shoulders, arms and hands."""
    c = Clay((-.72, -.18, .85), (.72, .16, 1.82), .0085)
    anime_head(c)
    c.cap((0, .01, 1.42), (0, 0, 1.60), .060 * big, .047, .02)
    c.cap((-.13, .005, 1.405), (.13, .005, 1.405), .070 * big, .070 * big, .04)
    both(lambda s: c.ell(m((.190, .008, 1.392), s), (.064 * big, .064 * big, .068 * big), .03))
    both(lambda s: c.cap(m(SH, s), m(EL, s), .054 * big, .042 * big, .02))
    both(lambda s: c.ell(m(mid(SH, EL, .5), s), (.055 * big, .052 * big, .060 * big), .03))
    both(lambda s: c.cap(m(EL, s), m(WR, s), .045 * big, .029 * big, .02))
    return part(name, [moulded(c, name, material, faces, ['neck', 'head', 'chest'] + ARMS, .018), *details.hands(material, big)])


def spark():
    tint = mat('hair', (.03, .22, .75), .45)
    gi, pants, kit, boot = mat('gi', (.62, .035, .045), .85), mat('pants', (.80, .79, .74), .9), mat('kit', (.95, .72, .12), .7), mat('boot', (.05, .05, .07), .6)
    out = [bare('spark_skin', mat('skin', (.55, .30, .19), .55), 1.12)]
    c = Clay((-.34, -.30, 1.56), (.34, .40, 2.16), .0082)           # hair: a cap, then spikes every way but forwards
    c.ell((0, .018, 1.722), (.101, .108, .100))
    c.cut(1.690 + .95 * np.clip(-c.p[..., 1] - .025, 0, .2) - .55 * np.clip(c.p[..., 1], 0, .12) - c.p[..., 2])
    for x, y, z, r in ((0, .02, .36, .058), (.10, .03, .31, .054), (-.12, .00, .33, .054), (.05, .15, .34, .056), (-.06, .17, .30, .056),
                       (.20, .05, .20, .046), (-.21, .06, .21, .046), (.15, .20, .20, .050), (-.15, .22, .17, .050), (.02, .29, .18, .052),
                       (.21, .13, .06, .038), (-.21, .14, .06, .038), (.09, .28, .02, .042), (-.09, .28, .02, .042)):
        a = (x * .30, .02 + y * .32, 1.735 + z * .16)
        c.cap(a, (x * 1.02, .02 + y, 1.735 + z), r, .0055, .016)
    for a, b, r, k in bangs(((-.062, .050, -.012), (-.026, .072, -.004), (.014, .058, .010), (.052, .066, .012))):               # fringe
        c.cap(a, b, r, .018 if k == .018 else .0055, k)
    out.append(moulded(c, 'spark_hair', tint, 4200, ['head'], .05))

    c = Clay((-.34, -.2, .86), (.34, .2, 1.56), .008)               # sleeveless top, crossed at the front
    c.ell((0, .0, 1.33), (.176, .120, .185))
    c.ell((0, .0, 1.08), (.152, .116, .24), .05)
    c.cap((-.125, .005, 1.415), (.125, .005, 1.415), .074, .074, .04)
    c.cloth(.005, 2.2)
    c.cut(.885 + .014 * np.sin(c.p[..., 0] * 26) - c.p[..., 2])
    c.ell((0, 0, .87), (.140, .100, .10), sub=True)
    c.ell((0, -.10, 1.52), (.060, .085, .150), sub=True)
    c.ell((0, 0, 1.55), (.082, .080, .070), sub=True)
    both(lambda s: c.ell(m((.262, .005, 1.36), s), (.066, .11, .135), sub=True))
    out.append(moulded(c, 'spark_top', gi, 4200, ['hips', 'spine', 'chest'], .035))
    bolt = [(.045, 1.445), (-.040, 1.330), (.004, 1.330), (-.045, 1.190), (.052, 1.352), (.008, 1.352)]                 # on the back, where you see it
    curve = lambda x, z: .1255 * math.sqrt(max(.1, 1 - (x / .176) ** 2 - ((z - 1.33) / .24) ** 2)) + .004
    fan = []
    for a, b, d in ((0, 1, 5), (1, 2, 5), (2, 4, 5), (2, 3, 4)):    # cut fine, so that it hugs the back
        A, B, D = (Vector((*bolt[i], 0)) for i in (a, b, d))
        k = 6
        P = lambda i, j: A + (B - A) * i / k + (D - A) * j / k
        for i in range(k):
            for j in range(k - i):
                fan.append((P(i, j), P(i + 1, j), P(i, j + 1)))
                if j < k - i - 1:
                    fan.append((P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)))
    v = [(p.x, curve(p.x, p.y), p.y) for tri in fan for p in tri]
    o = obj_from('spark_bolt', v, [(i, i + 1, i + 2) for i in range(0, len(v), 3)], [kit], smooth=False)
    bm = bmesh.new(); bm.from_mesh(o.data)
    for f in bm.faces:
        if f.normal.y < 0:
            f.normal_flip()
    bm.to_mesh(o.data); bm.free()
    skin(o, ['spine', 'chest'], .035)
    out.append(o)

    c = Clay((-.23, -.2, .88), (.23, .2, 1.08), .0075)              # sash, knotted at the side
    c.ell((0, .004, .985), (.184, .142, .070))
    c.cut(np.abs(c.p[..., 2] - .985) - .034)
    c.cloth(.004, 3.0)
    c.ell((.10, -.128, .985), (.032, .026, .030), .012)
    c.cap((.105, -.128, .975), (.135, -.150, .900), .018, .024, .01, (1, .5, 1))
    c.cap((.095, -.128, .975), (.085, -.155, .905), .018, .022, .01, (1, .5, 1))
    bands = [moulded(c, 'sash', kit, 1500, ['hips', 'spine', 'thighL', 'thighR'], .03)]
    for s in (1, -1):
        bands.append(rigid(shell(m(mid(EL, WR, .55), s), m(mid(EL, WR, .98), s), (.096, .096), (.082, .082), kit, 0, 16), 'forearmL' if s > 0 else 'forearmR'))
    out.append(part('spark_bands', bands))

    c = Clay((-.29, -.2, .10), (.29, .2, 1.10), .0088)              # baggy trousers, gathered at the ankle
    c.ell((0, .005, .965), (.156, .114, .125))
    both(lambda s: c.cap(m(HIP, s), m(KN, s), .104, .098, .03))
    both(lambda s: c.cap(m(KN, s), m((.114, .012, .27), s), .098, .098, .03))
    both(lambda s: c.cap(m((.114, .012, .27), s), m((.112, .012, .17), s), .096, .052, .03))
    c.cloth(.008, 5.5)
    c.cut(.165 - c.p[..., 2])
    c.cut(np.where(c.p[..., 2] < .82, .008 - np.abs(c.p[..., 0]), -1))
    out.append(moulded(c, 'spark_pants', pants, 4400, ['hips', 'spine'] + LEGS, .035))

    c = Clay((-.2, -.26, -.01), (.2, .1, .22), .0065)               # soft boots
    both(lambda s: c.cap(m((.112, .035, .042), s), m((.122, -.075, .045), s), .044, .047, .02))
    both(lambda s: c.cap(m((.122, -.075, .042), s), m((.128, -.180, .036), s), .047, .036, .02))
    both(lambda s: c.cap(m((.112, .02, .06), s), m((.112, .012, .195), s), .044, .056, .02))
    c.cut(.002 - c.p[..., 2])
    c.cut(c.p[..., 2] - .200)
    o = c.mesh('spark_boots', boot, 2400)
    recolour(o, kit, lambda p: p.z > .172, [((0, 0, .172), (0, 0, 1))])
    skin(o, ['footL', 'footR', 'shinL', 'shinR'], .03)
    return out + [o]


# ---------------------------------------------------------------- Kage: ninja

def kage():
    suit, wrap, kit, steel = mat('suit', (.018, .022, .045), .85), mat('wrap', (.19, .19, .21), .9), mat('kit', (.72, .03, .07), .75), mat('steel', (.62, .64, .68), .25, .95)
    lac = mat('lacquer', (.03, .008, .010), .25)
    out = [head_only('kage_skin', mat('skin', (.55, .30, .19), .55), 0)]
    c = Clay((-.15, -.17, 1.50), (.15, .17, 1.88), .0062)           # hood and mask, open at the eyes
    c.ell((0, .008, 1.706), (.098, .108, .110))
    c.ell((0, -.030, 1.632), (.072, .080, .066), .03)
    c.cap((0, .010, 1.50), (0, .0, 1.60), .076, .066, .02)
    c.cloth(.0022, 2.0)
    slit = np.maximum(np.abs(c.p[..., 2] - 1.684 - .10 * np.abs(c.p[..., 0])) - .030, np.maximum(c.p[..., 1] + .030, np.abs(c.p[..., 0]) - .080))
    c.d = np.maximum(c.d, -slit)
    o = c.mesh('kage_hood', suit, 4000)
    skin(o, ['head', 'neck'], .03)
    out.append(o)
    face = []
    c = Clay((-.13, -.15, 1.72), (.13, .15, 1.82), .0060)           # headband with a steel plate
    c.ell((0, .008, 1.706), (.1035, .1140, .1160))
    c.cut(np.abs(c.p[..., 2] - 1.757) - .017)
    face.append(c.mesh('band', kit, 900))
    plate = box('plate', (0, -.103, 1.757), (.082, .010, .032), steel, .004)
    plate.data.transform(Matrix.Translation((0, -.103, 1.757)) @ Matrix.Rotation(-.30, 4, 'X') @ Matrix.Translation((0, .103, -1.757)))
    face.append(plate)
    out.append(rigid(part('kage_face', face), 'head'))
    night = mat('nighthair', (.045, .025, .10), .5)                 # wild hair out of the top of the hood
    c = Clay((-.26, -.20, 1.74), (.26, .36, 2.06), .0080)
    for x, y, z, r in ((0, .10, .20, .040), (.09, .06, .17, .036), (-.10, .08, .16, .036), (.05, .20, .14, .038), (-.06, .22, .12, .038), (.14, .14, .08, .030), (-.15, .15, .07, .030), (.0, .28, .05, .034), (.05, -.07, .12, .026), (-.045, -.05, .14, .028)):
        c.cap((x * .35, .02 + y * .25, 1.790), (x, .02 + y, 1.800 + z), r, .0055, .016)
    out.append(moulded(c, 'kage_hair', night, 1800, ['head'], .05))

    c = Clay((-.48, -.2, .84), (.48, .2, 1.56), .0085)              # jacket, wrapped across, short sleeves
    c.ell((0, .0, 1.32), (.168, .116, .19))
    c.ell((0, .0, 1.06), (.156, .118, .24), .05)
    c.cap((-.135, .005, 1.425), (.135, .005, 1.425), .064, .064, .04)
    both(lambda s: c.cap(m(SH, s), m(mid(SH, EL, .92), s), .062, .062, .035))
    c.cloth(.004, 6.1)
    c.cut(.835 + .02 * np.sin(c.p[..., 0] * 14) - c.p[..., 2])
    c.ell((0, 0, .83), (.146, .104, .10), sub=True)
    c.ell((0, -.095, 1.50), (.040, .070, .095), sub=True)
    out.append(moulded(c, 'kage_top', suit, 5200, ['hips', 'spine', 'chest', 'upperarmL', 'upperarmR'], .035))

    c = Clay((-.26, -.19, .09), (.26, .19, 1.06), .0088)            # trousers, wrapped below the knee
    c.ell((0, .005, .950), (.152, .110, .115))
    both(lambda s: c.cap(m(HIP, s), m(KN, s), .098, .080, .03))
    both(lambda s: c.cap(m(KN, s), m((.112, .012, .40), s), .080, .060, .03))
    both(lambda s: c.cap(m((.112, .012, .42), s), m((.112, .012, .10), s), .058, .044, .02))
    c.cloth(.005, 9.4)
    rings = .0035 * np.sin(c.p[..., 2] * 170 + c.p[..., 0] * 40)
    c.d = c.d + np.where(c.p[..., 2] < .39, rings, 0)
    c.cut(.092 - c.p[..., 2])
    c.cut(np.where(c.p[..., 2] < .84, .009 - np.abs(c.p[..., 0]), -1))
    o = c.mesh('kage_legs', suit, 5600)
    recolour(o, wrap, lambda p: p.z < .39, [((0, 0, .39), (0, 0, 1))])
    skin(o, ['hips', 'spine'] + LEGS, .035)
    out.append(o)

    bits = []
    for s, side in ((1, 'L'), (-1, 'R')):
        for i in range(6):                                          # forearm wraps
            a, b = mid(EL, WR, .16 + i * .135), mid(EL, WR, .16 + i * .135 + .125)
            r = .098 - i * .006
            bits.append(rigid(shell(m(a, s), m(b, s), (r, r), (r - .006, r - .006), wrap, 0, 14), f'forearm{side}'))
    c = Clay((-.20, -.17, .92), (.20, .17, 1.06), .0075)
    c.ell((0, .002, .99), (.164, .125, .060))
    c.cut(np.abs(c.p[..., 2] - .99) - .026)
    bits.append(rigid(c.mesh('belt', kit, 700), 'hips'))
    for s, y in ((1, .150), (-1, .176)):                            # two empty scabbards across the back; src/weapons.js puts the blades in the hands
        a, b = Vector((-.20 * s, y, 1.12)), Vector((.17 * s, y + .015, 1.50))
        d = (b - a).normalized()
        bits += [rigid(shell(a, b, (.036, .022), (.036, .022), lac, .006), 'chest'), rigid(shell(b - d * .045, b, (.042, .028), (.042, .028), steel, .004), 'chest'), rigid(shell(a + d * .05, a + d * .09, (.041, .027), (.041, .027), kit, .004), 'chest')]
    out.append(part('kage_bits', bits))

    c = Clay((-.17, -.17, 1.40), (.17, .17, 1.60), .0068)           # scarf: a roll round the neck, two long tails
    ring = np.sqrt((np.hypot(c.p[..., 0], (c.p[..., 1] - .004) * 1.04) - .088) ** 2 + ((c.p[..., 2] - 1.500 - .10 * np.clip(c.p[..., 1], -.1, .1)) * .72) ** 2) - .030
    c.add(ring)
    c.cloth(.004, 8.0)
    o = c.mesh('roll', kit, 1500)
    skin(o, ['neck', 'chest'], .03)
    scarf = [o]
    for k, (x0, w, z0) in enumerate(((.030, .075, .0), (-.035, .062, -.03))):
        n, v, f = 16, [], []
        for i in range(n + 1):
            t = i / n
            y, z = .07 + t * (.68 - k * .10), 1.505 + z0 - .03 * t + .012 * math.sin(t * 9 + k * 2)
            for j in range(3):
                v.append((x0 * (1 + t) + (j - 1) * w * (.75 + .35 * t) * .5, y, z + (.006 if j == 1 else 0) + (j - 1) * .02 * math.sin(t * 6)))
        for i in range(n):
            for j in range(2):
                q = i * 3 + j
                f.append((q, q + 1, q + 4, q + 3))
        o = obj_from('tailend', v, f, [kit])
        skin(o, ['scarf1', 'scarf2', 'scarf3'], .06)
        scarf.append(o)
    out.append(part('kage_scarf', scarf))
    return out


# ---------------------------------------------------------------- Volt: robot

def volt():
    body, dark, kit, glow, steel = mat('panel', (.74, .76, .78), .32, .25), mat('joint', (.045, .05, .06), .45, .6), mat('kit', (.95, .42, .02), .35, .1), mat('glow', (.02, .50, .95), .3), mat('steel', (.62, .64, .68), .25, .95)
    P = []
    R = lambda o, b: P.append(rigid(o, b))
    for s in (1, -1):                                               # headset with aerials
        R(cyl('ear', (s * .108, .012, 1.690), .040, .030, kit, 20, 'X', .007), 'head')
        R(cyl('earglow', (s * .124, .012, 1.690), .022, .006, glow, 16, 'X'), 'head')
        R(shell((s * .116, .030, 1.715), (s * .150, .090, 1.880), (.026, .012), (.008, .006), body, .003), 'head')
        R(ball((s * .150, .090, 1.884), (.010, .010, .010), glow, 8), 'head')
    arc = [(math.sin(t) * .116, .018, 1.712 + math.cos(t) * .116) for t in np.linspace(-1.75, 1.75, 15)]
    for p, q in zip(arc, arc[1:]):
        R(shell(p, q, (.030, .012), (.030, .012), dark, 0), 'head')
    R(box('chin', (0, -.010, 1.553), (.100, .110, .040), body, .014), 'neck')
    R(cyl('neck', (0, 0, 1.55), .045, .11, dark, 16, 'Z'), 'neck')
    for z in (1.525, 1.550, 1.575):
        R(cyl('ring', (0, 0, z), .052, .010, steel, 16, 'Z'), 'neck')
    R(box('chest', (0, .0, 1.365), (.300, .205, .225), body, .035, (1.12, .94)), 'chest')
    R(box('plate', (0, -.098, 1.395), (.225, .030, .110), kit, .014), 'chest')
    R(cyl('corerim', (0, -.112, 1.340), .043, .030, dark, 24, 'Y', .005), 'chest')
    R(cyl('core', (0, -.122, 1.340), .031, .024, glow, 24, 'Y', .005), 'chest')
    R(box('pack', (0, .125, 1.375), (.190, .070, .180), dark, .018), 'chest')
    for s in (1, -1):
        R(cyl('jet', (s * .060, .150, 1.300), .032, .090, steel, 16, 'Z', .006), 'chest')
        R(cyl('jetglow', (s * .060, .150, 1.253), .024, .010, glow, 16, 'Z'), 'chest')
        R(box('vent', (s * .062, .163, 1.410), (.060, .010, .050), kit, .004), 'chest')
    for i in range(5):
        z = 1.075 + i * .036
        R(cyl('rib', (0, 0, z), .098 + .004 * i, .026, dark if i % 2 else steel, 20, 'Z', .006), 'spine')
    R(box('pelvis', (0, .0, .985), (.235, .175, .105), body, .026), 'hips')
    R(box('buckle', (0, -.088, .990), (.080, .020, .050), kit, .008), 'hips')
    for s, side in ((1, 'L'), (-1, 'R')):
        a = lambda p: m(p, s)
        R(ball(a((.200, .008, 1.405)), (.078, .078, .080), kit, 20), f'upperarm{side}')
        R(shell(a(mid(SH, EL, .10)), a(EL), (.058, .058), (.050, .050), dark, 0, 14), f'upperarm{side}')
        R(shell(a(mid(SH, EL, .34)), a(mid(SH, EL, .84)), (.090, .088), (.078, .078), body, .016), f'upperarm{side}')
        R(ball(a(EL), (.040, .040, .040), steel, 14), f'forearm{side}')
        R(shell(a(mid(EL, WR, .12)), a(mid(EL, WR, .97)), (.080, .082), (.104, .104), body, .018), f'forearm{side}')
        R(shell(a(mid(EL, WR, .74)), a(mid(EL, WR, .84)), (.110, .110), (.112, .112), glow, 0), f'forearm{side}')
        R(shell(a(mid(EL, WR, .97)), a(WR), (.060, .060), (.056, .056), dark, 0, 12), f'forearm{side}')
        R(shell(a(WR), a(mid(HA, (.685, -.025, .895), .1)), (.066, .050), (.078, .056), dark, .010), f'hand{side}')
        for dy in (-.026, 0, .026):
            R(shell(a((HA[0] + .002, HA[1] + dy, HA[2] - .002)), a((.672, -.028 + dy * 1.1, .880)), (.020, .022), (.016, .018), body, .004), f'hand{side}')
        R(shell(a((.592, -.035, .995)), a((.612, -.085, .945)), (.022, .022), (.016, .016), body, .004), f'hand{side}')
        R(ball(a(HIP), (.066, .066, .066), dark, 16), f'thigh{side}')
        R(shell(a(mid(HIP, KN, .08)), a(KN), (.070, .070), (.060, .060), dark, 0, 14), f'thigh{side}')
        R(shell(a(mid(HIP, KN, .16)), a(mid(HIP, KN, .84)), (.138, .142), (.112, .116), body, .024), f'thigh{side}')
        R(shell(a((.170, -.004, .82)), a((.168, -.010, .62)), (.020, .066), (.016, .052), kit, .006), f'thigh{side}')
        R(ball(a(KN), (.052, .052, .052), steel, 16), f'shin{side}')
        R(cyl('knee', a((.106, -.062, .505)), .036, .030, kit, 18, 'Y', .007), f'shin{side}')
        R(shell(a(mid(KN, AN, .12)), a(mid(KN, AN, .90)), (.112, .118), (.134, .142), body, .026), f'shin{side}')
        R(shell(a((.112, -.064, .36)), a((.113, -.066, .19)), (.018, .014), (.018, .014), glow, 0), f'shin{side}')
        R(ball(a((.112, .012, .105)), (.042, .042, .040), dark, 14), f'foot{side}')
        R(box('foot', a((.120, -.060, .047)), (.108, .245, .070), body, .020, (.88, .80)), f'foot{side}')
        R(box('sole', a((.120, -.060, .012)), (.112, .255, .022), dark, .005), f'foot{side}')
        R(box('toe', a((.122, -.155, .052)), (.090, .050, .048), kit, .012, (.9, .7)), f'foot{side}')
    c = mat('cyanhair', (.03, .55, .62), .45)
    L = bangs(((-.074, .050, .012), (-.044, .074, .014), (-.010, .056, .016), (.024, .080, .012), (.056, .058, .014), (.080, .070, .004)))
    L += [((s * .080, -.040, 1.760), (s * .104, -.074, 1.610), .026) for s in (1, -1)]
    L += [((x * .5, .060, 1.790), (x, .150 + abs(x) * .3, z), .040) for x, z in ((0, 1.86), (.07, 1.83), (-.07, 1.82), (.10, 1.74), (-.10, 1.74), (.04, 1.70), (-.04, 1.69), (.09, 1.63), (-.09, 1.63), (0, 1.60))]
    L += [((.01, -.02, 1.800), (.075, -.060, 1.885), .030), ((-.01, .02, 1.800), (-.055, .060, 1.890), .030)]
    return [head_only('volt_face', mat('pale', (.72, .52, .44), .5)), hair('volt_hair', c, L, 3000), part('volt_body', P)]


# ---------------------------------------------------------------- Bones: skeleton in a hoodie

def bones():
    bone, kit, short, dark = mat('bone', (.80, .76, .64), .6), mat('kit', (.30, .10, .55), .95), mat('shorts', (.035, .035, .04), .92), mat('mask', (.020, .018, .026), .85)
    L = bangs(((-.074, .074, -.006), (-.046, .053, .014), (-.014, .083, -.004), (.018, .056, .012), (.046, .074, .0), (.074, .059, .010)))
    L += [((s * .080, -.040, 1.750), (s * .092, -.092, 1.590), .024) for s in (1, -1)]
    out = [head_only('bones_face', mat('pale', (.72, .52, .44), .5)), hair('bones_hair', mat('whitehair', (.80, .82, .88), .5), L, 2200, cap=(.095, .100, .096))]
    c = Clay((-.62, -.21, .82), (.62, .24, 1.86), .0098)            # hoodie, hood up
    c.ell((0, .0, 1.31), (.182, .128, .195))
    c.ell((0, .0, 1.05), (.172, .130, .24), .05)
    c.cap((-.14, .005, 1.42), (.14, .005, 1.42), .072, .072, .04)
    both(lambda s: c.cap(m(SH, s), m(EL, s), .068, .062, .035))
    both(lambda s: c.cap(m(EL, s), m(mid(EL, WR, .92), s), .062, .052, .02))
    c.ell((0, .034, 1.704), (.128, .134, .142), .05)                # hood...
    c.cap((0, .02, 1.42), (0, .02, 1.60), .115, .105, .05)
    c.ell((0, .125, 1.770), (.050, .070, .050), .05)
    c.cloth(.0045, 3.7)
    c.ell((0, -.008, 1.700), (.107, .124, .122), sub=True)          # ...hollow, and open at the front
    c.ell((0, -.130, 1.690), (.098, .130, .122), sub=True)
    c.ell((0, -.02, 1.55), (.060, .070, .070), sub=True)
    c.cut(.850 - c.p[..., 2])
    c.ell((0, 0, .835), (.158, .114, .10), sub=True)
    c.cap((-.070, -.128, 1.010), (.070, -.128, 1.010), .050, .050, .018, (1, .35, 1))     # pocket
    out.append(moulded(c, 'bones_hoodie', kit, 5400, ['hips', 'spine', 'chest', 'neck', 'head', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR'], .030))

    ribs = []                                                       # ribs printed front and back
    for way in (-1, 1):
        for i, (z, w) in enumerate(((1.400, .090), (1.355, .102), (1.310, .100), (1.265, .088), (1.222, .070))):
            for s in (1, -1):
                pts = [(s * (.016 + (w - .016) * k), z + .012 * math.sin(k * 2.4) - .020 * k) for k in (0, .33, .66, 1)]
                pts = [(x, way * (.131 * math.sqrt(max(.05, 1 - (x / .190) ** 2 - ((q - 1.31) / .30) ** 2)) + .004), q) for x, q in pts]
                for p, q in zip(pts, pts[1:]):
                    ribs.append(shell(p, q, (.017, .010), (.017, .010), bone, 0, 6))
        for k in range(6):                                          # breastbone, spine
            z = 1.425 - k * .040
            ribs.append(shell((0, way * (.133 + .003 * math.sin(k)), z), (0, way * .134, z - .034), (.022, .012), (.016, .012), bone, 0, 6))
    o = part('bones_print', ribs)
    skin(o, ['chest', 'spine'], .035)
    out.append(o)

    c = Clay((-.29, -.2, .38), (.29, .21, 1.06), .0090)             # long shorts
    c.ell((0, .005, .955), (.158, .116, .115))
    both(lambda s: c.cap(m(HIP, s), m((.112, -.010, .44), s), .104, .102, .03))
    c.cloth(.007, 1.9)
    c.cut(.455 + .008 * np.sin(c.p[..., 0] * 34) - c.p[..., 2])
    c.cut(np.where(c.p[..., 2] < .82, .008 - np.abs(c.p[..., 0]), -1))
    out.append(moulded(c, 'bones_shorts', short, 3600, ['hips', 'spine', 'thighL', 'thighR'], .035))

    c = Clay((-.20, -.10, .08), (.20, .10, .60), .0080)             # leggings
    both(lambda s: c.cap(m(KN, s), m((.112, .014, .36), s), .058, .058, .02))
    both(lambda s: c.cap(m((.112, .014, .36), s), m((.112, .012, .10), s), .058, .040, .02))
    c.cloth(.002, 3.0)
    out.append(moulded(c, 'bones_legs', dark, 2200, ['thighL', 'thighR', 'shinL', 'shinR'], .035))
    out.append(part('bones_hands', details.hands(dark, 1.0)))
    return out


# ---------------------------------------------------------------- Riko: kick fighter with a long ponytail

def riko():
    pink, white, kit, tight = mat('pinkhair', (.90, .16, .33), .45), mat('jacket', (.84, .83, .86), .8), mat('kit', (1, .20, .40), .7), mat('tights', (.030, .032, .050), .7)
    out = [head_only('riko_skin', mat('fair', (.68, .42, .31), .55), .5)]
    L = bangs(((-.076, .068, -.004), (-.050, .052, -.008), (-.020, .059, .010), (.014, .068, -.006), (.044, .053, .010), (.074, .070, .006)))
    L += [((s * .084, -.030, 1.750), (s * .100, -.070, 1.540), .026) for s in (1, -1)] + [((s * .086, .000, 1.740), (s * .106, -.030, 1.585), .022) for s in (1, -1)]
    L += [((0, .0, 1.810), (.030, -.030, 1.885), .012, .008), ((0, .0, 1.810), (-.045, .010, 1.875), .010, .008)]                # loose strands on top

    def tail(c):
        c.ell((0, .125, 1.790), (.040, .040, .040), .02)
        for x, z, r, k in ((0, 0, .046, 0), (.028, -.012, .036, 1), (-.028, -.010, .036, 2), (.010, .022, .034, 3)):
            pts = [(x * .4, .135, 1.795 + z * .3), (x * 1.3, .26, 1.800 + z), (x * 1.6 + .006 * k, .42, 1.780 + z), (x * 1.5, .56 - .02 * k, 1.752 + z), (x * 2.2, .72 - .035 * k, 1.735 + z * 2)]
            for i, (a, b) in enumerate(zip(pts, pts[1:])):
                w = (.55, 1.15, 1.10, .80, .16)
                c.cap(a, b, r * w[i], r * w[i + 1], .014)
    out.append(hair('riko_hair', pink, L, 5200, ['head', 'pony1', 'pony2', 'pony3'], extra=tail, box=((-.20, -.20, 1.50), (.20, .80, 1.92))))
    k = 14                                                          # the band that holds it
    v = [(math.cos(i / k * math.tau) * r, y, 1.795 + math.sin(i / k * math.tau) * r) for y, r in ((.132, .030), (.138, .042), (.165, .042), (.171, .030)) for i in range(k)]
    out.append(rigid(obj_from('riko_band', v, [(q * k + i, q * k + (i + 1) % k, (q + 1) * k + (i + 1) % k, (q + 1) * k + i) for q in range(3) for i in range(k)], [kit]), 'head'))

    c = Clay((-.62, -.2, .92), (.62, .2, 1.58), .0088)              # track jacket, short in the body, loose in the sleeve
    c.ell((0, .0, 1.33), (.160, .118, .180))
    c.ell((0, -.030, 1.315), (.135, .108, .085), .04)
    c.ell((0, .0, 1.12), (.142, .108, .17), .05)
    c.cap((-.130, .005, 1.418), (.130, .005, 1.418), .060, .060, .04)
    both(lambda s: c.cap(m(SH, s), m(EL, s), .060, .058, .035))
    both(lambda s: c.cap(m(EL, s), m(mid(EL, WR, .84), s), .058, .054, .02))
    c.cap((0, .004, 1.44), (0, .0, 1.520), .078, .076, .02)         # stand-up collar
    c.cloth(.0045, 2.7)
    c.cut(1.000 - c.p[..., 2])
    c.cut(c.p[..., 2] - 1.512 - .10 * c.p[..., 1])
    c.cap((0, .0, 1.49), (0, -.0, 1.60), .062, .070, sub=True)
    c.ell((0, 0, .985), (.128, .094, .08), sub=True)
    out.append(moulded(c, 'riko_top', white, 5000, ['hips', 'spine', 'chest', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR'], .032))

    c = Clay((-.24, -.18, .10), (.24, .18, 1.06), .0086)            # tights
    c.ell((0, .004, .965), (.140, .106, .11))
    both(lambda s: c.cap(m(HIP, s), m(KN, s), .088, .060, .03))
    both(lambda s: c.cap(m(KN, s), m((.112, .020, .36), s), .058, .058, .03))
    both(lambda s: c.cap(m((.112, .020, .36), s), m((.112, .012, .11), s), .056, .040, .03))
    c.cut(np.where(c.p[..., 2] < .82, .008 - np.abs(c.p[..., 0]), -1))
    out.append(moulded(c, 'riko_tights', tight, 3400, ['hips', 'spine'] + LEGS, .035))

    c = Clay((-.28, -.2, .70), (.28, .2, 1.07), .0085)              # shorts over them
    c.ell((0, .004, .955), (.162, .126, .115))
    both(lambda s: c.cap(m(HIP, s), m((.108, -.006, .74), s), .104, .104, .03))
    c.cloth(.005, 5.1)
    c.cut(.760 - c.p[..., 2])
    c.cut(np.where(c.p[..., 2] < .84, .007 - np.abs(c.p[..., 0]), -1))
    out.append(moulded(c, 'riko_shorts', kit, 2800, ['hips', 'spine', 'thighL', 'thighR'], .035))
    return out


# ---------------------------------------------------------------- Ren: swordsman in a long coat

def ren():
    silver, navy, robe, pants = mat('silverhair', (.52, .56, .66), .45), mat('haori', (.018, .035, .085), .85), mat('robe', (.62, .62, .64), .9), mat('hakama', (.060, .062, .075), .9)
    out = [head_only('ren_skin', mat('fair', (.68, .42, .31), .55), .3)]
    L = bangs(((-.078, .089, -.008), (-.050, .065, -.010), (-.016, .080, .006), (.030, .061, .014), (.070, .083, .010)))
    L += [((s * .086, -.026, 1.750), (s * .098, -.070, 1.500), .027) for s in (1, -1)]
    L += [((0, .02, 1.800), (.040, .060, 1.880), .022), ((-.02, .04, 1.800), (-.050, .110, 1.865), .022)]

    def mane(c):                                                    # long hair, tied low, streaming from the nape
        c.ell((0, .070, 1.620), (.074, .056, .110), .04)
        for x, z, k in ((0, .0, 0), (.040, -.006, 1), (-.040, -.006, 2), (.020, .016, 3), (-.022, .016, 4)):
            pts = [(x * .7, .085, 1.560), (x * .8, .16, 1.515 + z), (x * 1.3, .34, 1.505 + z), (x * 1.5, .54 - .018 * k, 1.490 + z), (x * 1.9, .74 - .030 * k, 1.472 + z * 2)]
            for i, (a, b) in enumerate(zip(pts, pts[1:])):
                w = (.040, .034, .036, .026, .0055)
                c.cap(a, b, w[i], w[i + 1], .014)
    out.append(hair('ren_hair', silver, L, 5200, ['head', 'neck', 'scarf1', 'scarf2', 'scarf3'], extra=mane, box=((-.20, -.20, 1.42), (.20, .82, 1.92))))

    c = Clay((-.30, -.2, .88), (.30, .2, 1.56), .0085)              # robe
    c.ell((0, .0, 1.32), (.164, .114, .19))
    c.ell((0, .0, 1.07), (.152, .114, .24), .05)
    c.cap((-.12, .005, 1.425), (.12, .005, 1.425), .062, .062, .04)
    c.cut(.895 - c.p[..., 2])
    c.ell((0, -.090, 1.50), (.042, .070, .095), sub=True)
    c.ell((0, 0, 1.55), (.066, .066, .060), sub=True)
    out.append(moulded(c, 'ren_robe', robe, 2600, ['hips', 'spine', 'chest'], .035))

    c = Clay((-.60, -.27, .72), (.60, .27, 1.58), .0100)            # coat, open at the front, wide sleeves
    c.ell((0, .0, 1.32), (.184, .134, .20))
    c.cap((0, .010, 1.16), (0, .020, .74), .150, .215, .05, (1, .82, 1))
    c.cap((-.14, .005, 1.425), (.14, .005, 1.425), .076, .076, .04)
    both(lambda s: c.cap(m(SH, s), m(EL, s), .074, .084, .035))
    both(lambda s: c.cap(m(EL, s), m(mid(EL, WR, .60), s), .084, .100, .02))
    c.cloth(.006, 4.4)
    solid = c.d.copy()
    c.cut(-(solid + .017))                                          # hollow: only a skin of cloth is left
    both(lambda s: c.cap(m(mid(EL, WR, .55), s), m(mid(EL, WR, .95), s), .082, .110, sub=True))
    both(lambda s: c.cut(np.where(np.abs(c.p[..., 0]) > .20, -((c.p[..., 0] * s - EL[0]) * .707 - (c.p[..., 2] - EL[2]) * .707 - .16) * -1, -1)))
    c.cut(np.where(c.p[..., 1] < .02, .078 + .035 * np.clip(1.40 - c.p[..., 2], 0, .7) - np.abs(c.p[..., 0]), -1))
    c.cut(.752 + .010 * np.sin(c.p[..., 0] * 30) - c.p[..., 2])
    c.cut(c.p[..., 2] - 1.505 - .25 * c.p[..., 1])
    out.append(moulded(c, 'ren_coat', navy, 6000, ['hips', 'spine', 'chest', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR', 'thighL', 'thighR'], .045))

    c = Clay((-.31, -.22, .14), (.31, .22, 1.08), .0092)            # wide pleated trousers, tied at the shin
    c.ell((0, .005, .965), (.156, .116, .120))
    both(lambda s: c.cap(m(HIP, s), m(KN, s), .106, .108, .03))
    both(lambda s: c.cap(m(KN, s), m((.114, .012, .28), s), .108, .104, .03))
    both(lambda s: c.cap(m((.114, .012, .28), s), m((.112, .012, .17), s), .102, .056, .03))
    c.cloth(.007, 7.5)
    c.cut(.160 - c.p[..., 2])
    c.cut(np.where(c.p[..., 2] < .82, .008 - np.abs(c.p[..., 0]), -1))
    out.append(moulded(c, 'ren_pants', pants, 4600, ['hips', 'spine'] + LEGS, .035))
    c = Clay((-.18, -.08, .08), (.18, .10, .22), .0075)             # wraps at the ankle
    both(lambda s: c.cap(m((.112, .012, .08), s), m((.112, .012, .22), s), .047, .053, .02))
    c.d = c.d + .003 * np.sin(c.p[..., 2] * 190)
    out.append(moulded(c, 'ren_wraps', mat('wrap', (.19, .19, .21), .9), 1100, ['shinL', 'shinR'], .05))
    return out


def squeeze(path):
    """Halves the file: normals and bone weights as bytes (KHR_mesh_quantization), and no texture coordinates."""
    import json, struct
    raw = open(path, 'rb').read()
    n = struct.unpack_from('<I', raw, 12)[0]
    g, data = json.loads(raw[20:20 + n]), raw[28 + n:]
    acc, views, out = g['accessors'], g['bufferViews'], bytearray()

    def read(i, dtype, width):
        a = acc[i]
        return np.frombuffer(data, dtype, a['count'] * width, views[a['bufferView']].get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, width)

    new, seen = {}, set()
    for mesh in g['meshes']:
        for p in mesh['primitives']:
            at = p['attributes']
            at.pop('TEXCOORD_0', None)
            i = at['NORMAL']
            new[i] = (np.pad(np.round(read(i, '<f4', 3) * 127), ((0, 0), (0, 1))).astype(np.int8), 5120, 34962, True)
            i = at['WEIGHTS_0']
            w = np.round(read(i, '<f4', 4) * 255).astype(int)
            w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
            new[i] = (w.astype(np.uint8), 5121, 34962, True)
            seen |= {*at.values(), p['indices']}
    for s in g['skins']:
        seen.add(s['inverseBindMatrices'])
    order, keep, views2 = sorted(seen), [], []
    for i in order:
        a = acc[i]
        while len(out) % 4:
            out.append(0)
        if i in new:
            arr, kind, target, norm = new[i]
            blob, view = arr.tobytes(), {'target': target, 'byteStride': arr.shape[1]}
            a.update(componentType=kind, normalized=norm)
        else:
            old = views[a['bufferView']]
            blob = data[old.get('byteOffset', 0):old.get('byteOffset', 0) + old['byteLength']]
            view = {k: v for k, v in old.items() if k in ('target', 'byteStride')}
        views2.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(blob), **view})
        a['bufferView'] = len(views2) - 1
        a.pop('byteOffset', None)
        out += blob
        keep.append(a)
    at = {i: k for k, i in enumerate(order)}
    for mesh in g['meshes']:
        for p in mesh['primitives']:
            p['attributes'] = {k: at[v] for k, v in p['attributes'].items()}
            p['indices'] = at[p['indices']]
    for s in g['skins']:
        s['inverseBindMatrices'] = at[s['inverseBindMatrices']]
    while len(out) % 4:
        out.append(0)
    g.update(accessors=keep, bufferViews=views2, buffers=[{'byteLength': len(out)}], extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'])
    head = json.dumps(g, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(out)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(out), b'BIN\0') + bytes(out))
    print(f'SQUEEZED to {os.path.getsize(path) // 1024} KB')


if __name__ == '__main__':
    parts = shoes() + riko() + spark() + kage() + volt() + bones() + ren()
    P = {o.name: o for o in parts}
    parts += [details.shoe_bits(P)] + details.riko_bits(P) + details.spark_bits(P) + details.kage_bits(P) + details.volt_bits(P) + details.bones_bits(P) + details.ren_bits(P)
    for o in parts:
        n = sum(len(p.vertices) - 2 for p in o.data.polygons)
        print(f'PART {o.name}: {n}')
    export('cast', [make_rig(parts), *parts])
    squeeze(os.path.join(out, 'cast.glb'))
