"""Builds every rider: one skeleton, and all the body parts that src/cast.js picks from.

  blender -b --factory-startup --python blender/build_cast.py -- cast assets

Same axes as build_assets.py: Z up, facing -Y, their left is +X. All designs are our own.
A part named 'spark_hair' is used by Spark only. The material 'kit' takes the player's colour in a shared race.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_assets import *

m = lambda p, s: (p[0] * s, p[1], p[2])
mid = lambda a, b, t: tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
both = lambda fn: [fn(1), fn(-1)]

# Extra bones, hanging off the old ones. Nothing in the old poses moves them; src/rider.js does.
TAIL = [(0, .10, .93), (0, .27, .80), (0, .47, .70), (0, .69, .68), (0, .92, .77)]
SCARF = [(0, .085, 1.50), (0, .28, 1.50), (0, .50, 1.49), (0, .74, 1.47)]
WING = [(.055, .115, 1.37), (.40, .25, 1.72), (1.00, .33, 1.62)]
for i in range(4):
    BONES[f'tail{i + 1}'] = (TAIL[i], TAIL[i + 1], f'tail{i}' if i else 'hips')
for i in range(3):
    BONES[f'scarf{i + 1}'] = (SCARF[i], SCARF[i + 1], f'scarf{i}' if i else 'neck')
for side, sx in (('L', 1), ('R', -1)):
    BONES[f'wing{side}'] = (m(WING[0], sx), m(WING[1], sx), 'chest')
    BONES[f'tip{side}'] = (m(WING[1], sx), m(WING[2], sx), f'wing{side}')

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


def eyes(z, y, gap, white, iris, size=1.0, tilt=0.0):
    out = []
    for s in (1, -1):
        out += [ball((s * gap, y, z), (.021 * size, .010, .024 * size), white),
                ball((s * gap * .97, y - .0065, z - .002), (.012 * size, .006, .017 * size), iris),
                ball((s * gap * .97 + .004, y - .0115, z + .006), (.004 * size, .003, .005 * size), white, 8)]
    return out


# ---------------------------------------------------------------- the classic rider gets something over the eyes

def classic():
    lens, frame = mat('lens', (.02, .03, .045), .12, .3), mat('frame', (.02, .02, .022), .5)
    o = [ball((s * .034, -.086, 1.692), (.030, .014, .021), lens) for s in (1, -1)]
    o += [shell((-.012, -.094, 1.698), (.012, -.094, 1.698), (.008, .008), (.008, .008), frame, 0)]
    o += [shell((s * .060, -.078, 1.698), (s * .080, .012, 1.694), (.008, .006), (.008, .006), frame, 0) for s in (1, -1)]
    return [rigid(part('classic_shades', o), 'head')]


# ---------------------------------------------------------------- Spark: spiky-haired fighter

def bare(name, material, big=1.0, face=True, faces=5200):
    """Head, neck, shoulders, arms and hands."""
    c = Clay((-.72, -.18, .85), (.72, .16, 1.82), .0085)
    c.ell((0, .005, 1.690), (.076, .092, .100))
    c.ell((0, -.030, 1.622), (.050, .058, .056), .03)
    if face:
        c.ell((0, -.098, 1.655), (.009, .014, .015), .014)
        both(lambda s: c.ell((s * .079, .012, 1.665), (.011, .020, .029), .008))
    c.cap((0, .01, 1.42), (0, 0, 1.60), .062 * big, .050, .02)
    c.cap((-.13, .005, 1.405), (.13, .005, 1.405), .070 * big, .070 * big, .04)
    both(lambda s: c.ell(m((.190, .008, 1.392), s), (.064 * big, .064 * big, .068 * big), .03))
    both(lambda s: c.cap(m(SH, s), m(EL, s), .054 * big, .042 * big, .02))
    both(lambda s: c.ell(m(mid(SH, EL, .5), s), (.055 * big, .052 * big, .060 * big), .03))
    both(lambda s: c.cap(m(EL, s), m(WR, s), .045 * big, .029 * big, .02))
    both(lambda s: c.cap(m(WR, s), m(HA, s), .030, .037, .02))
    both(lambda s: c.cap(m(HA, s), m((.685, -.025, .895), s), .034, .019, .02))
    both(lambda s: c.cap(m((.585, -.03, 1.0), s), m((.612, -.085, .955), s), .015, .012, .012))
    return moulded(c, name, material, faces, ['neck', 'head', 'chest'] + ARMS, .018)


def spark():
    hair, white, dark = mat('hair', (.03, .22, .75), .45), mat('eyewhite', (.95, .95, .95), .3), mat('iris', (.01, .05, .16), .2)
    gi, pants, kit, boot = mat('gi', (.62, .035, .045), .85), mat('pants', (.80, .79, .74), .9), mat('kit', (.95, .72, .12), .7), mat('boot', (.05, .05, .07), .6)
    out = [bare('spark_skin', mat('skin', (.55, .30, .19), .55), 1.12)]
    face = eyes(1.684, -.0785, .033, white, dark, .98)
    for s in (1, -1):
        face.append(shell((s * .010, -.0935, 1.700), (s * .062, -.078, 1.722), (.013, .016), (.010, .007), hair, 0))
    face.append(shell((-.016, -.0845, 1.628), (.020, -.0835, 1.632), (.004, .006), (.003, .003), dark, 0))
    out.append(rigid(part('spark_face', face), 'head'))

    c = Clay((-.34, -.30, 1.56), (.34, .40, 2.16), .0082)           # hair: a cap, then spikes every way but forwards
    c.ell((0, .018, 1.725), (.092, .102, .094))
    c.cut(1.672 + .95 * np.clip(-c.p[..., 1] - .025, 0, .2) - .55 * np.clip(c.p[..., 1], 0, .12) - c.p[..., 2])
    for x, y, z, r in ((0, .02, .36, .058), (.10, .03, .31, .054), (-.12, .00, .33, .054), (.05, .15, .34, .056), (-.06, .17, .30, .056),
                       (.20, .05, .20, .046), (-.21, .06, .21, .046), (.15, .20, .20, .050), (-.15, .22, .17, .050), (.02, .29, .18, .052),
                       (.21, .13, .06, .038), (-.21, .14, .06, .038), (.09, .28, .02, .042), (-.09, .28, .02, .042)):
        a = (x * .30, .02 + y * .32, 1.735 + z * .16)
        c.cap(a, (x * 1.02, .02 + y, 1.735 + z), r, .003, .016)
    for x, l in ((-.055, .075), (-.018, .105), (.030, .085), (.066, .06)):                                       # fringe
        c.cap((x * .8, -.070, 1.790), (x * 1.25, -.112, 1.790 - l), .026, .002, .012)
    out.append(moulded(c, 'spark_hair', hair, 4200, ['head'], .05))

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
    c.ell((0, .002, .985), (.168, .128, .060))
    c.cut(np.abs(c.p[..., 2] - .985) - .034)
    c.cloth(.004, 3.0)
    c.ell((.10, -.115, .985), (.032, .026, .030), .012)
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
    out.append(moulded(c, 'spark_pants', pants, 5200, ['hips', 'spine'] + LEGS, .035))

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


# ---------------------------------------------------------------- Drako: a dragon in board shorts

def drako():
    scale, belly, horn, kit = mat('scale', (.035, .30, .16), .5), mat('belly', (.72, .60, .30), .6), mat('horn', (.80, .73, .55), .4), mat('kit', (.85, .20, .03), .6)
    eye, dark = mat('eyeglow', (1, .38, .02), .3), mat('dark', (.015, .015, .015), .6)
    out = []
    c = Clay((-.74, -.34, .82), (.74, .20, 1.86), .0092)            # body, arms and head in one skin
    c.ell((0, .0, 1.33), (.180, .125, .185))
    c.ell((0, .0, 1.08), (.150, .115, .23), .05)
    c.cap((-.13, .005, 1.41), (.13, .005, 1.41), .078, .078, .04)
    c.cap((0, .02, 1.42), (0, -.005, 1.62), .078, .066, .03)
    c.ell((0, .000, 1.700), (.088, .100, .086), .03)                # skull
    c.ell((0, -.115, 1.672), (.062, .100, .044), .035)              # snout
    c.ell((0, -.175, 1.680), (.044, .040, .032), .02)
    both(lambda s: c.ell((s * .026, -.205, 1.704), (.014, .016, .012), .012))
    c.ell((0, -.095, 1.618), (.050, .088, .026), .016)              # jaw
    both(lambda s: c.ell((s * .050, -.055, 1.742), (.030, .042, .020), .015))      # brows
    both(lambda s: c.ell((s * .086, .010, 1.665), (.022, .044, .034), .02))
    both(lambda s: c.ell(m((.195, .008, 1.39), s), (.070, .066, .070), .03))
    both(lambda s: c.cap(m(SH, s), m(EL, s), .058, .046, .02))
    both(lambda s: c.cap(m(EL, s), m(WR, s), .052, .034, .02))
    both(lambda s: c.cap(m(WR, s), m(HA, s), .036, .042, .02))
    for dx, dy, dz in ((.050, -.050, -.055), (.066, -.010, -.070), (.060, .030, -.062)):
        both(lambda s: c.cap(m(HA, s), m((HA[0] + dx, HA[1] + dy, HA[2] + dz), s), .024, .015, .012))
    o = c.mesh('drako_body', scale, 9000)
    recolour(o, belly, lambda p: p.y < -.045 and abs(p.x) < .088 and p.z < 1.50, [((.088, 0, 0), (1, 0, 0)), ((-.088, 0, 0), (1, 0, 0))])
    skin(o, ['hips', 'spine', 'chest', 'neck', 'head'] + ARMS, .024)
    out.append(o)

    c = Clay((-.26, -.2, .06), (.26, .19, .80), .0088)              # legs
    both(lambda s: c.cap(m((HIP[0], HIP[1], .80), s), m(KN, s), .092, .070, .03))
    both(lambda s: c.cap(m(KN, s), m(AN, s), .070, .042, .03))
    both(lambda s: c.ell(m((.110, .040, .36), s), (.058, .062, .12), .03))
    c.cut(np.where(c.p[..., 2] < .80, .009 - np.abs(c.p[..., 0]), -1))
    out.append(moulded(c, 'drako_legs', scale, 3400, LEGS, .035))
    c = Clay((-.22, -.27, -.01), (.22, .11, .16), .0065)            # feet: three toes
    both(lambda s: c.cap(m((.112, .045, .045), s), m((.120, -.075, .042), s), .042, .050, .02))
    both(lambda s: c.cap(m((.112, .02, .06), s), m((.112, .012, .125), s), .046, .046, .02))
    for dx, dy in ((-.034, -.180), (.006, -.205), (.046, -.180)):
        both(lambda s: c.cap(m((.120 + dx * .6, -.09, .036), s), m((.122 + dx, dy, .024), s), .028, .020, .012))
    c.cut(.002 - c.p[..., 2])
    out.append(moulded(c, 'drako_feet', scale, 2200, ['footL', 'footR'], .05))

    c = Clay((-.29, -.2, .40), (.29, .21, 1.08), .0088)             # board shorts
    c.ell((0, .005, .955), (.164, .120, .115))
    both(lambda s: c.cap(m(HIP, s), m((.112, -.008, .47), s), .108, .104, .03))
    c.cloth(.007, 7.7)
    c.cut(.50 + .01 * np.sin(c.p[..., 0] * 30) - c.p[..., 2])
    c.cut(c.p[..., 2] - 1.025)
    c.cut(np.where(c.p[..., 2] < .82, .008 - np.abs(c.p[..., 0]), -1))
    out.append(moulded(c, 'drako_shorts', kit, 3400, ['hips', 'spine', 'thighL', 'thighR'], .035))

    pts = [Vector(p) for p in TAIL]                                 # tail, with a blade at the end
    c = Clay((-.16, .02, .54), (.16, 1.12, 1.06), .0095)
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        c.cap(a, b, (.088, .068, .050, .034)[i], (.068, .050, .034, .018)[i], .02)
    o = c.mesh('tail', scale, 2600)
    skin(o, ['tail1', 'tail2', 'tail3', 'tail4'], .05)
    tail = [o]
    blade = obj_from('blade', [(0, .87, .75), (.085, .97, .80), (0, 1.13, .87), (-.085, .97, .80), (0, .98, .84), (0, .98, .775)],
                     [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)], [kit], smooth=False)
    tail.append(rigid(blade, 'tail4'))
    out.append(part('drako_tail', tail))

    bits = []
    def spike(p, d, r, h, material, bone, bend=None):
        a, b = Vector(p), Vector(p) + Vector(d).normalized() * h
        if bend:
            k = a.lerp(b, .55) + Vector(bend)
            bits.append(rigid(shell(a, k, (r * 2, r * 2), (r * 1.25, r * 1.25), material, 0, 9), bone))
            bits.append(rigid(shell(k, b, (r * 1.25, r * 1.25), (.002, .002), material, 0, 9), bone))
        else:
            bits.append(rigid(shell(a, b, (r * 2, r * 2), (.002, .002), material, 0, 7), bone))
    for s in (1, -1):
        spike((s * .052, .030, 1.765), (s * .35, .75, .75), .021, .25, horn, 'head', (0, .035, -.015))
        spike((s * .088, .020, 1.700), (s * .85, .55, .10), .014, .11, horn, 'head')
        spike((s * .080, .010, 1.650), (s * .8, .6, -.25), .011, .08, horn, 'head')
        for y in (-.150, -.105):
            spike((s * (.036 if y < -.12 else .044), y - .02, 1.648), (0, 0, -1), .006, .022, horn, 'head')
        bits.append(rigid(ball((s * .052, -.078, 1.716), (.018, .014, .015), eye), 'head'))
        bits.append(rigid(ball((s * .055, -.0905, 1.716), (.0035, .004, .013), dark, 8), 'head'))
        for dx, dy, dz in ((.050, -.050, -.055), (.066, -.010, -.070), (.060, .030, -.062)):
            e = (HA[0] + dx, HA[1] + dy, HA[2] + dz)
            spike(m(e, s), (s * dx, dy, dz), .012, .036, horn, 'handL' if s > 0 else 'handR')
        for dx, dy in ((-.034, -.190), (.006, -.215), (.046, -.190)):
            spike(m((.122 + dx, dy, .026), s), (s * dx * .3, -1, -.25), .012, .036, horn, 'footL' if s > 0 else 'footR')
    for y, z, h, bone in ((-.02, 1.785, .05, 'head'), (.055, 1.775, .065, 'head'), (.105, 1.70, .065, 'head'), (.095, 1.58, .06, 'neck'), (.115, 1.47, .06, 'chest'),
                          (.130, 1.36, .06, 'chest'), (.125, 1.24, .055, 'spine'), (.115, 1.12, .05, 'spine')):
        spike((0, y - .012, z), (0, .75, .6), .016, h, kit, bone)
    for i in range(1, 4):
        p = pts[i]
        spike((0, p.y, p.z + (.06, .045, .03)[i - 1]), (0, .4, 1), .014, .05, kit, f'tail{i + 1}')
    out.append(part('drako_bits', bits))

    wings = []
    for s, side in ((1, 'L'), (-1, 'R')):
        A, W = Vector(m(WING[0], s)), Vector(m(WING[1], s))
        tips = [Vector(m(p, s)) for p in ((1.02, .33, 1.63), (.98, .40, 1.24), (.70, .37, 1.00), (.34, .24, .97))]
        low = Vector(m((.05, .12, 1.14), s))
        v, f = [], []
        def web(o0, a, b, sag, n=7):                                # membrane between two ribs from o0, with a scalloped edge
            start = len(v)
            for i in range(n + 1):
                for j in range(n + 1):
                    r, t = i / n, j / n
                    e = a.lerp(b, t)
                    e = e.lerp(o0, sag * 4 * t * (1 - t))
                    p = o0.lerp(e, r)
                    p.y += .030 * math.sin(math.pi * t) * r
                    v.append(p)
            for i in range(n):
                for j in range(n):
                    q = start + i * (n + 1) + j
                    f.append((q, q + 1, q + n + 2, q + n + 1))
        web(W, tips[0], tips[1], .13); web(W, tips[1], tips[2], .14); web(W, tips[2], tips[3], .14); web(W, tips[3], low, .06); web(W, low, A, 0)
        o = obj_from('web', v, f, [kit])
        skin(o, [f'wing{side}', f'tip{side}'], .16)
        wings.append(o)
        arm = shell(A, W, (.050, .050), (.034, .034), scale, 0, 9)
        wings.append(rigid(arm, f'wing{side}'))
        wings.append(rigid(ball(W, (.024, .024, .024), scale, 10), f'wing{side}'))
        for t in tips:
            o = shell(W, t, (.026, .026), (.005, .005), scale, 0, 7)
            skin(o, [f'wing{side}', f'tip{side}'], .16)
            wings.append(o)
        o = shell(W, W + Vector((s * .02, -.03, .09)), (.022, .022), (.002, .002), horn, 0, 7)
        wings.append(rigid(o, f'wing{side}'))
    out.append(part('drako_wings', wings))
    return out


# ---------------------------------------------------------------- Kage: ninja

def kage():
    suit, wrap, kit, steel = mat('suit', (.018, .022, .045), .85), mat('wrap', (.19, .19, .21), .9), mat('kit', (.72, .03, .07), .75), mat('steel', (.62, .64, .68), .25, .95)
    white, iris, lac = mat('eyewhite', (.95, .95, .95), .3), mat('iris', (.01, .05, .16), .2), mat('lacquer', (.03, .008, .010), .25)
    out = [bare('kage_skin', mat('skin', (.55, .30, .19), .55), .80, faces=2600)]
    c = Clay((-.15, -.17, 1.50), (.15, .17, 1.86), .0062)           # hood and mask, open at the eyes
    c.ell((0, .008, 1.697), (.090, .108, .114))
    c.ell((0, -.030, 1.625), (.066, .076, .070), .03)
    c.cap((0, .010, 1.50), (0, .0, 1.60), .076, .066, .02)
    c.cloth(.0022, 2.0)
    slit = np.maximum(np.abs(c.p[..., 2] - 1.690 - .08 * np.abs(c.p[..., 0])) - .021, np.maximum(c.p[..., 1] + .030, np.abs(c.p[..., 0]) - .074))
    c.d = np.maximum(c.d, -slit)
    o = c.mesh('kage_hood', suit, 4000)
    skin(o, ['head', 'neck'], .03)
    out.append(o)
    face = eyes(1.690, -.082, .033, white, iris, .82)
    for s in (1, -1):
        face.append(shell((s * .010, -.098, 1.706), (s * .062, -.080, 1.724), (.010, .013), (.007, .005), suit, 0))
    c = Clay((-.13, -.15, 1.71), (.13, .15, 1.80), .0060)           # headband with a steel plate
    c.ell((0, .008, 1.697), (.0955, .1135, .1195))
    c.cut(np.abs(c.p[..., 2] - 1.752) - .019)
    face.append(c.mesh('band', kit, 900))
    plate = box('plate', (0, -.106, 1.752), (.082, .010, .032), steel, .004)
    plate.data.transform(Matrix.Translation((0, -.106, 1.752)) @ Matrix.Rotation(-.30, 4, 'X') @ Matrix.Translation((0, .106, -1.752)))
    face.append(plate)
    out.append(rigid(part('kage_face', face), 'head'))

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
    a, b = Vector((-.20, .150, 1.12)), Vector((.17, .165, 1.50))    # sword across the back
    d = (b - a).normalized()
    bits += [rigid(shell(a, b, (.036, .022), (.036, .022), lac, .006), 'chest'),
             rigid(shell(b, b + d * .012, (.078, .070), (.078, .070), steel, .004), 'chest'),
             rigid(shell(b + d * .012, b + d * .19, (.030, .022), (.028, .022), kit, .005), 'chest'),
             rigid(ball(b + d * .195, (.017, .017, .017), steel, 8), 'chest')]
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
    R(box('head', (0, .0, 1.705), (.185, .195, .165), body, .038, (.90, .92)), 'head')
    R(box('jaw', (0, -.012, 1.615), (.130, .150, .045), dark, .014), 'head')
    R(box('visor', (0, -.093, 1.712), (.150, .022, .052), glow, .010), 'head')
    R(box('brow', (0, -.091, 1.752), (.165, .030, .022), kit, .007), 'head')
    R(box('crest', (0, .010, 1.795), (.034, .150, .026), kit, .010), 'head')
    for s in (1, -1):
        R(cyl('ear', (s * .098, .005, 1.700), .038, .026, kit, 18, 'X', .006), 'head')
        R(shell((s * .112, .012, 1.710), (s * .125, .045, 1.870), (.012, .012), (.006, .006), steel, 0, 8), 'head')
        R(ball((s * .125, .045, 1.875), (.011, .011, .011), glow, 10), 'head')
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
    return [part('volt_body', P)]


# ---------------------------------------------------------------- Bones: skeleton in a hoodie

def bones():
    bone, socket, glow, kit, short = mat('bone', (.80, .76, .64), .6), mat('socket', (.012, .010, .012), .9), mat('ghost', (.06, .90, .16), .3), mat('kit', (.30, .10, .55), .95), mat('shorts', (.035, .035, .04), .92)
    out = []
    c = Clay((-.12, -.14, 1.50), (.12, .15, 1.84), .0050)           # skull
    c.ell((0, .016, 1.725), (.084, .102, .088))
    c.ell((0, -.045, 1.672), (.064, .054, .050), .03)
    both(lambda s: c.ell((s * .052, -.052, 1.672), (.022, .034, .018), .015))
    c.ell((0, -.058, 1.634), (.044, .038, .026), .015)
    both(lambda s: c.ell((s * .034, -.098, 1.700), (.024, .032, .026), .008, True))
    c.ell((0, -.110, 1.662), (.011, .030, .017), .006, True)
    for x in np.linspace(-.032, .032, 7):                           # gaps between the teeth
        c.cap((float(x), -.105, 1.622), (float(x), -.105, 1.646), .0022, .0022) if False else c.ell((float(x), -.098, 1.634), (.0022, .020, .014), sub=True)
    c.d = np.maximum(c.d, -(np.maximum(np.abs(c.p[..., 2] - 1.633) - .0022, c.p[..., 1] + .062)))
    c.cap((0, .02, 1.48), (0, .012, 1.64), .026, .026, .012)
    out.append(moulded(c, 'bones_skull', bone, 4200, ['head', 'neck'], .02))
    dark = [ball((s * .034, -.066, 1.700), (.026, .020, .027), socket) for s in (1, -1)] + [ball((0, -.078, 1.660), (.012, .012, .016), socket, 10)]
    dark += [ball((s * .034, -.0845, 1.700), (.0085, .006, .0085), glow, 10) for s in (1, -1)]
    out.append(rigid(part('bones_eyes', dark), 'head'))

    c = Clay((-.62, -.21, .82), (.62, .24, 1.86), .0098)            # hoodie, hood up
    c.ell((0, .0, 1.31), (.182, .128, .195))
    c.ell((0, .0, 1.05), (.172, .130, .24), .05)
    c.cap((-.14, .005, 1.42), (.14, .005, 1.42), .072, .072, .04)
    both(lambda s: c.cap(m(SH, s), m(EL, s), .068, .062, .035))
    both(lambda s: c.cap(m(EL, s), m(mid(EL, WR, .92), s), .062, .052, .02))
    c.ell((0, .034, 1.700), (.124, .132, .140), .05)                # hood...
    c.cap((0, .02, 1.42), (0, .02, 1.60), .115, .105, .05)
    c.ell((0, .125, 1.770), (.050, .070, .050), .05)
    c.cloth(.0045, 3.7)
    c.ell((0, -.010, 1.695), (.101, .125, .118), sub=True)          # ...hollow, and open at the front
    c.ell((0, -.130, 1.690), (.088, .120, .112), sub=True)
    c.ell((0, -.02, 1.55), (.060, .070, .070), sub=True)
    c.cut(.850 - c.p[..., 2])
    c.ell((0, 0, .835), (.158, .114, .10), sub=True)
    c.cap((-.070, -.128, 1.010), (.070, -.128, 1.010), .050, .050, .018, (1, .35, 1))     # pocket
    out.append(moulded(c, 'bones_hoodie', kit, 6400, ['hips', 'spine', 'chest', 'neck', 'head', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR'], .030))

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

    c = Clay((-.19, -.09, .08), (.19, .09, .56), .0060)             # shin bones
    both(lambda s: c.ell(m((.108, -.004, .500), s), (.040, .040, .034), .02))
    both(lambda s: c.cap(m((.102, -.004, .49), s), m((.106, .006, .11), s), .021, .018, .015))
    both(lambda s: c.cap(m((.134, .014, .47), s), m((.128, .018, .12), s), .011, .010, .012))
    both(lambda s: c.ell(m((.112, .012, .115), s), (.034, .032, .024), .015))
    out.append(moulded(c, 'bones_shins', bone, 2200, ['shinL', 'shinR'], .05))

    hands = []
    for s, side in ((1, 'L'), (-1, 'R')):
        hands.append(rigid(shell(m(mid(EL, WR, .85), s), m(WR, s), (.036, .030), (.044, .032), bone, 0, 10), f'forearm{side}'))
        hands.append(rigid(ball(m(mid(WR, HA, .35), s), (.030, .032, .030), bone, 12), f'hand{side}'))
        for dy in (-.036, -.012, .012, .036):
            a, k, e = mid(WR, HA, .3), (HA[0] + .012, HA[1] + dy, HA[2] - .008), (.676, -.030 + dy * .9, .884)
            for p, q in ((a, k), (k, e)):
                hands.append(rigid(shell(m(p, s), m(q, s), (.018, .018), (.012, .012), bone, 0, 7), f'hand{side}'))
            hands.append(rigid(ball(m(k, s), (.012, .012, .012), bone, 8), f'hand{side}'))
        hands.append(rigid(shell(m((.575, -.025, 1.005), s), m((.612, -.088, .950), s), (.018, .018), (.012, .012), bone, 0, 7), f'hand{side}'))
    out.append(part('bones_hands', hands))
    return out


def squeeze(path):
    """Halves the file: normals and bone weights as bytes (KHR_mesh_quantization), and no texture coordinates where there is no texture."""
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
            if g['materials'][p['material']]['name'] != 'shirt':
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
    parts = rider_parts() + classic() + spark() + drako() + kage() + volt() + bones()
    for o in parts:
        n = sum(len(p.vertices) - 2 for p in o.data.polygons)
        print(f'PART {o.name}: {n}')
    export('cast', [make_rig(parts), *parts])
    squeeze(os.path.join(out, 'cast.glb'))
