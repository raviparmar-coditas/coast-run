"""The small things on the riders: fingers, seams, laces, straps, pads, buckles, armour. build_cast.py puts them on.

Everything here is laid onto a finished body part: each point is moved to the nearest spot on that part and takes its
bone weights from there, so a seam bends with its sleeve.
"""
from build_assets import *
from mathutils.bvhtree import BVHTree

m = lambda p, s: (p[0] * s, p[1], p[2])
mid = lambda a, b, t: tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
_trees = {}


def tree(o, side=0):                         # side: only the half with x of that sign, so that a strap on one leg never catches the other
    if (o.name, side) not in _trees:
        co = [v.co.copy() for v in o.data.vertices]
        keep = [p.index for p in o.data.polygons if not side or p.center.x * side > 0]
        _trees[o.name, side] = BVHTree.FromPolygons(co, [tuple(o.data.polygons[i].vertices) for i in keep]), keep
    return _trees[o.name, side]


def touch(on, p, side=0):                    # nearest spot on a part, and which way is out
    bvh, keep = tree(on, side)
    co, no, face, _ = bvh.find_nearest(Vector(p))
    vs = [on.data.vertices[i] for i in on.data.polygons[keep[face]].vertices]
    w = [1 / ((v.co - co).length + 1e-4) for v in vs]
    out = sum((v.normal * k for v, k in zip(vs, w)), Vector())
    return co, (out if out.length > 1e-6 else no).normalized()


def half(pts):                               # which side of the body these points are on, 0 for both
    x = sum(p[0] for p in pts) / len(pts)
    return 1 if x > .045 else -1 if x < -.045 else 0


def ahead(on, x, z):                         # the spot you see at (x, z) from straight ahead
    hit = tree(on)[0].ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))[0]
    return tuple(hit or (x, -.08, z))


def down(on, pts, step=.014):                # a straight line as seen from the front, however wrinkled the cloth
    out = []
    for (x, z), (u, w) in zip(pts, pts[1:]):
        n = max(1, round(math.hypot(u - x, w - z) / step))
        out += [ahead(on, x + (u - x) * i / n, z + (w - z) * i / n) for i in range(n)]
    return out + [ahead(on, *pts[-1])]


def follow(o, on, side=0):
    names = {g.index: g.name for g in on.vertex_groups}
    groups = {n: o.vertex_groups.new(name=n) for n in names.values()}
    for v in o.data.vertices:
        bvh, keep = tree(on, side)
        face = keep[bvh.find_nearest(v.co)[2]]
        sums, total = {}, 0
        for i in on.data.polygons[face].vertices:
            u = on.data.vertices[i]
            k = 1 / ((u.co - v.co).length + 1e-3)
            total += k
            for g in u.groups:
                sums[names[g.group]] = sums.get(names[g.group], 0) + k * g.weight
        for n, w in sums.items():
            if w / total > .02:
                groups[n].add([v.index], w / total, 'REPLACE')
    for n, g in groups.items():              # drop the empty ones
        if not any(e.group == g.index for v in o.data.vertices for e in v.groups):
            o.vertex_groups.remove(g)
    return o


def hug(on, path, width, high, material, closed=False, step=.014, wide=1):
    """A strip along a path on the surface: seam, strap, lace, piping. wide: how many pieces across, for broad straps."""
    which = half(path)
    pts = [Vector(p) for p in path] + ([Vector(path[0])] if closed else [])
    line = []
    for a, b in zip(pts, pts[1:]):
        n = max(1, round((b - a).length / step))
        line += [a.lerp(b, i / n) for i in range(n)]
    if not closed:
        line.append(pts[-1])
    spots = [touch(on, p, which) for p in line]
    n, v = len(spots), []
    across = [(-.5, -.0015)] + [(-.42 + .84 * i / wide, high) for i in range(wide + 1)] + [(.5, -.0015)]
    for i, (co, no) in enumerate(spots):
        a, b = spots[(i - 1) % n if closed else max(0, i - 1)][0], spots[(i + 1) % n if closed else min(n - 1, i + 1)][0]
        side = no.cross(b - a)
        side = side.normalized() if side.length > 1e-7 else Vector((1, 0, 0))
        for x, h in across:
            if wide > 1:
                c, u = touch(on, co + side * x * width, which)
            else:
                c, u = co + side * x * width, no
            v.append(c + u * h)
    k, f = len(across), []
    for i in range(n if closed else n - 1):
        for j in range(k - 1):
            a, b = i * k + j, (i + 1) % n * k + j
            f.append((a, b, b + 1, a + 1))
    if not closed:
        f += [tuple(range(k)), tuple(range((n - 1) * k + k - 1, (n - 1) * k - 1, -1))]
    return follow(outwards(obj_from('hug', v, f, [material]), on), on, which)


def outwards(o, on):                         # every face looks away from the part it lies on
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    s = sum(f.normal.dot(touch(on, f.calc_center_median())[1]) * f.calc_area() for f in bm.faces)
    if s < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def pad(on, c, up, wide, tall, thick, material, n=6, square=4.0, dome=0.0):
    """A patch on the surface, `wide` across and `tall` along up: pocket, plate, knee pad, vent. square: 2 round, 8 boxy."""
    co, no = touch(on, c)
    up = Vector(up)
    up = (up - no * up.dot(no)).normalized()
    side = up.cross(no)
    v, f = [], []
    for i in range(n + 1):
        for j in range(n + 1):
            x, y = i / n * 2 - 1, j / n * 2 - 1
            big = max(abs(x), abs(y))
            r = (abs(x) ** square + abs(y) ** square) ** (1 / square)
            k = big / r if r > 1e-6 else 0
            q, u = touch(on, co + side * (x * k * wide / 2) + up * (y * k * tall / 2))
            edge = big > .999
            v.append(q + (u * .4 + no * .6).normalized() * (-.002 if edge else thick + dome * (1 - big * big)))
    for i in range(1, n):                    # push the second ring out, so that the rim is short and steep
        for j in range(1, n):
            if i in (1, n - 1) or j in (1, n - 1):
                a = i * (n + 1) + j
                e = (0 if i == 1 else n if i == n - 1 else i) * (n + 1) + (0 if j == 1 else n if j == n - 1 else j)
                v[a] = v[a].lerp(v[e] + no * (thick + .002), .72)
    for i in range(n):
        for j in range(n):
            a = i * (n + 1) + j
            f.append((a, a + 1, a + n + 2, a + n + 1))
    return follow(outwards(obj_from('pad', v, f, [material]), on), on)


def stud(on, p, r, material, flat=.6, seg=8):
    co, no = touch(on, p)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(4, seg // 2), radius=1)
    bm.transform(Matrix.Translation(co + no * r * flat * .3) @ no.to_track_quat('Z', 'X').to_matrix().to_4x4() @ Matrix.Diagonal((r, r, r * flat, 1)))
    me = bpy.data.meshes.new('stud')
    for g in bm.faces:
        g.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    o = bpy.data.objects.new('stud', me)
    scene.collection.objects.link(o)
    return follow(o, on)


def ring(a, b, t, r, n=20):                  # a circle around a limb, to be pulled in onto it
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat('Z', 'Y')
    c = a.lerp(b, t)
    return [c + q @ Vector((math.cos(i / n * math.tau) * r, math.sin(i / n * math.tau) * r, 0)) for i in range(n)]


def waist(z, x=.20, y=.16, n=32):
    return [(math.cos(i / n * math.tau) * x, math.sin(i / n * math.tau) * y, z) for i in range(n)]


def hands(material, big=1.0, faces=1100):
    """A pair of loosely curled hands with real fingers."""
    out = []
    d, inward = Vector((.707, -.03, -.707)).normalized(), Vector((-.707, 0, -.707))
    for s, side in ((1, 'L'), (-1, 'R')):
        lo, hi = (.515, -.115, .835), (.735, .055, 1.085)
        c = Clay(lo if s > 0 else (-hi[0], lo[1], lo[2]), hi if s > 0 else (-lo[0], hi[1], hi[2]), .0040)
        q = lambda p: m(tuple(p), s)
        w, h = Vector(WR), Vector(HA)
        c.cap(q(w - d * .035), q(w + d * .012), .031 * big, .030 * big, .012)
        for dy, long in ((-.031, .94), (-.0105, 1.06), (.0105, 1.0), (.031, .80)):
            k = h + Vector((0, dy, 0)) - d * (.006 + abs(dy) * .25)
            c.cap(q(w + Vector((0, dy * .55, 0)) + d * .012), q(k), .021, .0165, .014)
            p, turn, r = k, .10, .0118
            for size, bend in ((.036, .34), (.026, .42), (.021, .30)):
                e = p + (d * math.cos(turn) + inward * math.sin(turn)).normalized() * size * long + Vector((0, dy * .10, 0))
                c.cap(q(p), q(e), r, r * .90, .0045)
                p, turn, r = e, turn + bend, r * .90
        a, b, e = w + d * .020 + Vector((0, -.020, 0)), w + d * .050 + Vector((0, -.062, 0)) + inward * .012, w + d * .080 + Vector((0, -.076, 0)) + inward * .024
        c.cap(q(a), q(b), .019, .0140, .012)
        c.cap(q(b), q(e), .0135, .0105, .005)
        o = c.mesh('hand', material, faces)
        skin(o, [f'forearm{side}', f'hand{side}'], .010)
        out.append(o)
    return out


# ---------------------------------------------------------------- what each rider gets. P: all finished parts by name

def legs(s):                                 # the outside line of a leg
    return [m(p, s) for p in ((.24, .0, .86), (.24, -.004, .70), (.235, -.010, .52), (.225, .004, .34), (.215, .010, .16))]


def knee_pads(on, soft, hard, strap, r=.135):
    out = []
    for s in (1, -1):
        a, b = m(HIP, s), m(KN, s)
        out += [hug(on, ring(a, b, .885, r), .020, .003, strap, True, .022), hug(on, ring(m(KN, s), m(AN, s), .125, r), .020, .003, strap, True, .022),
                pad(on, m((.108, -.13, .512), s), (0, 0, 1), .118, .150, .016, soft, 6, 3.2, .008), pad(on, m((.108, -.15, .515), s), (0, 0, 1), .080, .098, .027, hard, 6, 2.8, .012)]
    return out


def shoe_bits(P):
    on, sole = P['shoes'], mat('sole', (.82, .80, .74), .8)
    out = []
    for s in (1, -1):
        for i in range(4):
            y = -.052 - i * .021
            out.append(hug(on, [m((.094 - (.004 if i % 2 else -.004), y, .14), s), m((.121, y - .006, .16), s), m((.150, y + (.004 if i % 2 else -.004), .14), s)], .0075, .0045, sole, step=.010))
        for x in (-1, 1):                    # a stripe down each side, and a bow
            c = .120 + x * .07
            out.append(hug(on, [m((c, .030, .070), s), m((c, -.040, .040), s), m((c, -.085, .062), s)], .011, .002, sole, step=.016))
            out.append(hug(on, [m((.120, -.046, .15), s), m((.120 + x * .022, -.036, .15), s), m((.120 + x * .030, -.054, .13), s)], .0065, .006, sole, step=.010))
        out.append(hug(on, [m((.082, -.165, .040), s), m((.098, -.160, .075), s), m((.127, -.155, .11), s), m((.155, -.160, .075), s), m((.172, -.165, .040), s)], .008, .0025, sole, step=.014))
        out.append(hug(on, ring(m((.112, .012, .20), s), m((.112, .014, .0), s), .42, .08, 14), .012, .003, sole, True, .022))
    return join('shoe_bits', out)


def decal(on, shape, at, size, material, high=.003, back=True, cuts=2):
    """A flat shape (points in a unit square) laid onto the back or the front."""
    from mathutils.geometry import tessellate_polygon
    way = -1 if back else 1
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, 0)) for x, y in shape]
    for f in tessellate_polygon([[Vector((x, y, 0)) for x, y in shape]]):
        bm.faces.new([vs[i] for i in f])
    for _ in range(cuts):
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for v in bm.verts:
        co, no = touch(on, (at[0] + way * v.co.x * size, .5 if back else -.5, at[1] + v.co.y * size))
        co, no = touch(on, (at[0] + way * v.co.x * size, co.y, at[1] + v.co.y * size))
        v.co = co + no * high
    me = bpy.data.meshes.new('decal')
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    o = bpy.data.objects.new('decal', me)
    scene.collection.objects.link(o)
    return follow(outwards(o, on), on)


STAR = [(math.sin(i * math.pi / 5) * (.5 if i % 2 == 0 else .21), math.cos(i * math.pi / 5) * (.5 if i % 2 == 0 else .21)) for i in range(10)]
MOON = [(math.cos(t) * .5, math.sin(t) * .5) for t in np.linspace(.75, 5.53, 16)] + [(.17 + math.cos(t) * .36, math.sin(t) * .36) for t in np.linspace(5.25, 1.03, 14)]


def face(on, iris, light, brow, mood=0.0, mouth='smile', size=1.0, glow=None, blush=False):
    """Big drawn eyes, brows and a mouth. iris, light: two shades of one colour. mood: + is fierce, - is gentle."""
    white, black, shine, lip = mat('eyewhite', (.93, .93, .95), .35), mat('ink', (.012, .010, .018), .5), mat('shine', (1, 1, 1), .2), mat('lip', (.36, .13, .10), .5)
    out = []
    for s in (1, -1):
        x, z = .0370, 1.678
        at = lambda dx, dz: ahead(on, s * (x + dx * size), z + dz * size)
        up = (0, 0, 1)
        out.append(pad(on, at(0, 0), up, .042 * size, .050 * size, .0008, white, 6, 2.6))
        out.append(pad(on, at(-.001, -.001), up, .031 * size, .044 * size, .0016, glow or iris, 6, 2.1))
        out.append(pad(on, at(-.001, -.012), up, .022 * size, .017 * size, .0022, light, 5, 2))
        out.append(pad(on, at(-.001, .002), up, .013 * size, .022 * size, .0026, black, 5, 2))
        k = 1 if s > 0 else -1               # the light comes from one side, so both shine on the same side
        out.append(pad(on, ahead(on, s * (x - .001 * size) + .0075 * size, z + .012 * size), up, .010 * size, .012 * size, .0032, shine, 4, 2))
        out.append(pad(on, ahead(on, s * (x - .001 * size) - .0065 * size, z - .011 * size), up, .005 * size, .006 * size, .0032, shine, 4, 2))
        out.append(hug(on, [at(-.022, .013 - mood * .008), at(-.012, .024 - mood * .004), at(.004, .029), at(.018, .022 + mood * .002), at(.027, .012 + mood * .004), at(.034, .017 + mood * .004)], .0085 * size, .0034, black, step=.006))
        out.append(hug(on, [at(-.010, -.0255), at(.006, -.0260), at(.018, -.0180)], .0026, .0020, black, step=.006))
        out.append(hug(on, [at(-.024, .037 - mood * .014), at(-.002, .046 - mood * .002), at(.026, .040 + mood * .006)], .0075, .0030, brow, step=.007))
        if blush:
            out.append(pad(on, at(.014, -.034), up, .028, .012, .0004, mat('blush', (.80, .30, .26), .7), 5, 2))
    if mouth:
        curve = {'smile': (.0030, 0, 0, .0045), 'grin': (.002, 0, .001, .008), 'calm': (0, .0005, .0005, 0)}[mouth]
        out.append(hug(on, [ahead(on, dx, 1.619 + dz) for dx, dz in zip((-.017, -.006, .006, .017), curve)], .0045, .0016, lip, step=.005))
    return out


def riko_bits(P):
    kit, dark, jacket, zipc, steel = mat('kit', (1, .20, .40), .7), mat('strap', (.05, .05, .055), .9), mat('jacket', (.84, .83, .86), .8), mat('thread', (.72, .46, .20), .8), mat('steel', (.62, .64, .68), .25, .95)
    top, tights, shorts, body = P['riko_top'], P['riko_tights'], P['riko_shorts'], P['riko_skin']
    out = face(body, mat('iris_riko', (.42, .03, .16), .25), mat('iris2_riko', (1, .35, .55), .25), mat('pinkhair', (.90, .16, .33), .45), .2, 'smile', 1.06, blush=True)
    out += [hug(top, waist(1.015, .19, .15), .036, .006, kit, True, .024, 2), hug(top, down(top, [(0, 1.475), (0, 1.035)]), .010, .003, steel), decal(top, STAR, (0, 1.29), .19, kit)]
    out += [hug(top, [(math.cos(t) * .080, .002 + math.sin(t) * .076, 1.500) for t in np.linspace(0, math.tau, 24, endpoint=False)], .012, .005, kit, True)]
    out.append(decal(top, STAR, (.075, 1.36), .045, kit, back=False, cuts=1))
    for s in (1, -1):
        for d in (0, .022):                  # two stripes down each sleeve
            out.append(hug(top, [m((q[0] + .06, q[1] - .012 + d, q[2] + .06), s) for q in (mid(SH, EL, t) for t in (.0, .3, .6, .9))] + [m((q[0] + .05, q[1] - .012 + d, q[2] + .05), s) for q in (mid(EL, WR, t) for t in (.2, .5, .8))], .012, .002, kit, step=.024))
        out.append(hug(top, ring(m(EL, s), m(WR, s), .86, .10, 16), .034, .006, kit, True, .018, 2))
        out.append(hug(top, [m(p, s) for p in ((.060, -.15, 1.13), (.120, -.12, 1.08))], .006, .003, dark))
        out.append(hug(shorts, [m(p, s) for p in ((.22, -.005, .95), (.23, -.006, .86), (.23, -.008, .765))], .022, .002, jacket, step=.03, wide=2))
        out.append(hug(shorts, ring(m(HIP, s), m(KN, s), .385, .16), .012, .004, jacket, True, .024))
        out += [hug(tights, ring(m(HIP, s), m(KN, s), .80, .11), .010, .003, kit, True, .022), hug(tights, ring(m(HIP, s), m(KN, s), .845, .11), .006, .002, jacket, True, .022)]
        out += [pad(tights, m((.108, -.13, .505), s), (0, 0, 1), .098, .135, .015, dark, 6, 3, .008), pad(tights, m((.108, -.15, .508), s), (0, 0, 1), .064, .085, .026, kit, 6, 2.6, .010)]
        out.append(hug(tights, ring(m(KN, s), m(AN, s), .10, .11), .014, .003, dark, True, .022))
        out.append(hug(body, ring(m(WR, s), m(HA, s), .55, .08, 14), .040, .003, dark, True, .012, 3))           # fingerless gloves
        out.append(pad(body, m((.636, -.015, 1.000), s), (.7 * s, 0, -.7), .058, .026, .008, kit, 5, 4, .002))
        n = 18                               # slouched leg warmers
        prof = ((.100, .050), (.112, .060), (.140, .056), (.158, .064), (.190, .058), (.212, .066), (.245, .058), (.262, .062), (.272, .052))
        v = [m((.112 + math.cos(i / n * math.tau) * r, .010 + math.sin(i / n * math.tau) * r, z), s) for z, r in prof for i in range(n)]
        o = obj_from('warmer', v, [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(prof) - 1) for i in range(n)], [kit])
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
        o.vertex_groups.new(name='shinL' if s > 0 else 'shinR').add(list(range(len(v))), 1.0, 'REPLACE')
        out.append(o)
    return [join('riko_bits', out)]


def spark_bits(P):
    kit, strap, thread, lip, bead = mat('kit', (.95, .72, .12), .7), mat('strap', (.05, .05, .055), .9), mat('thread', (.72, .46, .20), .8), mat('lip', (.36, .13, .10), .5), mat('bead', (.16, .06, .025), .35)
    top, pants, boots, body = P['spark_top'], P['spark_pants'], P['spark_boots'], P['spark_skin']
    out = face(body, mat('iris_spark', (.02, .10, .42), .25), mat('iris2_spark', (.20, .60, 1), .25), mat('hair', (.03, .22, .75), .45), .9, 'grin')
    out.append(hug(top, waist(.905), .014, .003, kit, True, .03))
    out.append(hug(top, [(.070, .03, 1.485), (.058, -.05, 1.480), (.040, -.10, 1.420), (0, -.13, 1.355), (-.040, -.10, 1.420), (-.058, -.05, 1.480), (-.070, .03, 1.485), (0, .085, 1.490)], .015, .005, kit, True, .012))
    out.append(hug(top, down(top, [(0, 1.345), (.024, 1.22), (.075, 1.03)]), .008, .003, kit))
    for s in (1, -1):
        out.append(hug(top, [m((.205, .005 + math.cos(t) * .10, 1.365 + math.sin(t) * .118), s) for t in np.linspace(0, math.tau, 24, endpoint=False)], .013, .004, kit, True, .014))
        out.append(hug(pants, legs(s)[:-1] + [m((.20, .012, .20), s)], .020, .002, kit, step=.03, wide=2))
        out.append(hug(pants, [m(p, s) for p in ((.070, -.14, .93), (.110, -.14, .89), (.17, -.10, .87))], .004, .003, thread))
        for k, t in enumerate((.10, .055)):  # boots: two straps with a stud, and a sole line
            z = .145 - k * .045
            out.append(hug(boots, [m((.112 + math.cos(a) * .08, .014 + math.sin(a) * .08, z), s) for a in np.linspace(0, math.tau, 16, endpoint=False)], .016, .004, strap, True, .020))
            out.append(stud(boots, m((.185, -.010, z), s), .010, kit))
        out.append(hug(boots, [m((.112 + x, y, .012), s) for x, y in ((-.05, .06), (.05, .06), (.068, -.06), (.066, -.16), (.018, -.225), (-.030, -.16), (-.045, -.06))], .014, .004, kit, True, .024))
        out.append(hug(body, ring(m(WR, s), m(HA, s), .42, .08, 14), .026, .003, mat('wrap', (.19, .19, .21), .9), True, .016))   # tape round the palms
    out.append(hug(body, ring(SH, EL, .52, .11, 18), .020, .004, strap, True, .018))
    out.append(stud(body, m(mid(SH, EL, .52), 1.25), .012, kit))
    for t in np.linspace(math.pi * 1.0, math.tau, 17):               # a string of wooden beads
        out.append(stud(body, (math.cos(t) * .085, .0 + math.sin(t) * .10, 1.485 + .035 * math.sin(t)), .0095, kit if abs(t - 1.5 * math.pi) < .05 else bead, 1.0, 7))
    out.append(hug(body, [ahead(body, .046, 1.640), ahead(body, .060, 1.620)], .0045, .0010, lip, step=.006))
    return [join('spark_bits', out)]


def kage_bits(P):
    kit, strap, steel, lac, wrap = mat('kit', (.72, .03, .07), .75), mat('strap', (.05, .05, .055), .9), mat('steel', (.62, .64, .68), .25, .95), mat('lacquer', (.03, .008, .010), .25), mat('wrap', (.19, .19, .21), .9)
    top, legs_, body, hood = P['kage_top'], P['kage_legs'], P['kage_skin'], P['kage_hood']
    out = face(body, mat('iris_kage', (.30, .02, .10), .25), mat('iris2_kage', (.85, .22, .30), .25), mat('nighthair', (.045, .025, .10), .5), 1.0, None, .92)
    out += [hug(top, [(-.060, -.10, 1.470), (-.020, -.14, 1.36), (.040, -.14, 1.22), (.100, -.13, 1.03)], .032, .004, wrap, wide=2), hug(top, [(.060, -.10, 1.470), (.026, -.14, 1.385), (.004, -.14, 1.33)], .032, .004, wrap, wide=2)]
    out.append(hug(top, [(.150, -.12, 1.43), (.060, -.15, 1.36), (-.060, -.15, 1.24), (-.165, -.10, 1.13)], .030, .008, strap, wide=2))
    out.append(pad(top, (-.010, -.15, 1.29), (.7, 0, .7), .046, .040, .011, steel, 5, 6))
    for s, side in ((1, 'L'), (-1, 'R')):
        for i in range(3):                   # layered shoulder guards, edged in the accent colour
            t = .02 + i * .165
            c, u = m(tuple(Vector(mid(SH, EL, t)) + Vector((.075, 0, .080))), s), (-.7 * s, 0, .7)
            out.append(pad(top, c, u, .150 - i * .012, .082, .016 - i * .003, lac, 6, 5, .004))
            q = Vector(mid(SH, EL, t + .135)) + Vector((.075, 0, .080))
            out.append(hug(top, [m((q.x, q.y + y, q.z - abs(y) * .55), s) for y in (-.066, -.03, 0, .03, .066)], .009, .019 - i * .003, kit, step=.018))
        c = m((.505, -.010, 1.135), s)       # forearm guard: three steel bars on leather
        out.append(pad(body, c, (-.7 * s, 0, .7), .066, .130, .020, lac, 6, 5))
        for y in (-.018, 0, .018):
            out.append(hug(body, [m((.462, -.004 + y, 1.180), s), m((.548, -.010 + y, 1.095), s)], .010, .026, steel, step=.03))
        out.append(pad(body, m((.640, -.015, 1.000), s), (.7 * s, 0, -.7), .066, .048, .006, lac, 5, 4))
        for y in (-.022, 0, .022):
            out.append(stud(body, m((.652, -.015 + y, .985), s), .0075, steel, 1))
    out += knee_pads(legs_, lac, lac, strap, .12)
    out += [hug(legs_, ring(m(HIP, -1), m(KN, -1), .47, .15), .020, .004, strap, True, .022), pad(legs_, (-.24, 0, .735), (0, 0, 1), .076, .110, .026, lac, 6, 6), pad(legs_, (-.24, 0, .770), (0, 0, 1), .082, .042, .032, strap, 5, 6), stud(legs_, (-.26, 0, .755), .040, steel, .18)]
    out.append(stud(P['kage_bits'], (.055, -.15, .99), .026, kit, .8, 12))
    for x, l in ((.045, .15), (.075, .12)):
        out.append(hug(legs_, [(x, -.16, .97), (x + .010, -.16, .97 - l * .5), (x + .006, -.15, .97 - l)], .026, .007, kit, wide=2))
    out.append(hug(hood, [(0, -.12, 1.64), (0, -.11, 1.60), (0, -.09, 1.57)], .003, .002, strap, step=.01))
    for z in (1.640, 1.618, 1.596):
        out.append(hug(hood, [(-.085, -.05, z + .012), (-.05, -.11, z), (0, -.13, z - .004), (.05, -.11, z), (.085, -.05, z + .012)], .0035, .002, strap, step=.014))
    return [join('kage_kit', out)]


def volt_bits(P):
    dark, kit, glow, steel = mat('joint', (.045, .05, .06), .45, .6), mat('kit', (.95, .42, .02), .35, .1), mat('glow', (.02, .50, .95), .3), mat('steel', (.62, .64, .68), .25, .95)
    on, body = P['volt_body'], P['volt_face']
    out = face(body, mat('iris_volt', (.02, .25, .40), .25), mat('glow', (.02, .50, .95), .3), mat('cyanhair', (.03, .55, .62), .45), .3, 'smile')
    for s in (1, -1):                        # seams on the cheeks
        out.append(hug(body, [ahead(body, s * x, z) for x, z in ((.052, 1.640), (.046, 1.616), (.030, 1.598))], .0028, .0006, dark, step=.008))
        out.append(hug(body, [m(p, s) for p in ((.074, -.07, 1.640), (.066, -.07, 1.628))], .0075, .0010, glow, step=.008))
    line = lambda pts, w=.0045, h=.0008, c=dark: out.append(hug(on, pts, w, h, c, step=.03))
    for s in (1, -1):
        line([m(p, s) for p in ((.115, -.12, 1.46), (.115, -.12, 1.32), (.090, -.12, 1.27))])
        line([m((.04, -.10, 1.03), s), m((.055, -.10, .98), s), (0, -.10, .945)])
        for z in (.80, .63):                 # panel joints round the legs
            out.append(hug(on, ring(m((.100, -.003, z + .1), s), m((.100, -.003, z - .1), s), .5, .13, 16), .0045, .0008, dark, True, .03))
        for z in (.40, .22):
            out.append(hug(on, ring(m((.111, .006, z + .1), s), m((.111, .006, z - .1), s), .5, .13, 16), .0045, .0008, dark, True, .03))
        out.append(hug(on, ring(m(EL, s), m(WR, s), .55, .10, 14), .0045, .0008, dark, True, .03))
        for p in ((.128, -.13, 1.455), (.128, -.13, 1.275), (.095, -.12, 1.02), (.095, -.12, .955), (.125, .13, 1.455), (.125, .13, 1.275),
                  (.14, -.10, .825), (.06, -.10, .825), (.15, -.09, .43), (.07, -.09, .43), (.16, -.10, .15), (.07, -.10, .15), (.15, .10, .43), (.07, .10, .43)):
            out.append(stud(on, m(p, s), .0072, steel, .5, 7))
        a, b = m((.112, .092, .42), s), m((.112, .092, .17), s)
        for r, u, v, c in ((.013, 0, .62, dark), (.008, .5, 1, steel)):
            o = obj_from('rod', *rod(mid(a, b, u), mid(a, b, v), r), [c])
            o.vertex_groups.new(name='shinL' if s > 0 else 'shinR').add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
            out.append(o)                    # (a piston behind each shin)
        pts = [Vector(m(p, s)) for p in ((.075, .150, 1.30), (.120, .165, 1.24), (.135, .10, 1.19), (.085, .03, 1.14))]            # hoses from the pack to the waist
        for i in range(len(pts) - 1):
            o = obj_from('hose', *rod(pts[i], pts[i + 1], .011), [dark])
            o.vertex_groups.new(name='chest').add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
            out.append(o)
    z0 = 1.425                               # 07 on the chest plate
    for path in ([(-.050, 0), (-.018, 0), (-.018, -.052), (-.050, -.052), (-.050, 0)], [(.012, 0), (.046, 0), (.026, -.052)]):
        line([(x, -.13, z0 + z) for x, z in path], .009, .0016, dark)
    for i in range(3):
        line([(-.080 + i * .012, -.13, 1.36), (-.068 + i * .012, -.13, 1.385)], .005, .0016, dark)
    return [join('volt_bits', out)]


def rod(a, b, r, n=9):
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat('Z', 'X')
    v = [e + q @ Vector((math.cos(i / n * math.tau) * r, math.sin(i / n * math.tau) * r, 0)) for e in (a, b) for i in range(n)]
    return v, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)] + [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]


def bones_bits(P):
    bone, kit, dark, strap, steel = mat('bone', (.80, .76, .64), .6), mat('kit', (.30, .10, .55), .95), mat('socket', (.012, .010, .012), .9), mat('strap', (.05, .05, .055), .9), mat('steel', (.62, .64, .68), .25, .95)
    hoodie, shorts, body, hand, leg = P['bones_hoodie'], P['bones_shorts'], P['bones_face'], P['bones_hands'], P['bones_legs']
    cloth = mat('mask', (.020, .018, .026), .85)
    out = face(body, mat('iris_bones', (.02, .30, .08), .25), mat('ghost', (.06, .90, .16), .3), mat('whitehair', (.80, .82, .88), .5), -.2, None, 1.05)
    out.append(pad(body, ahead(body, 0, 1.613), (0, 0, 1), .150, .064, .0045, cloth, 9, 3.4))                              # mask with a jawbone printed on it
    for i in range(7):
        x = (i - 3) * .0135
        for z in (1.6205, 1.6045):
            out.append(pad(body, ahead(body, x, z + abs(i - 3) * .0012), (0, 0, 1), .0115, .0140, .0072, bone, 3, 4))
    for s in (1, -1):
        out.append(hug(body, [ahead(body, s * .056, 1.618), m((.074, -.05, 1.632), s), m((.086, -.01, 1.660), s)], .010, .0068, bone, step=.010))
    out.append(hug(hoodie, waist(.872, .21, .17), .034, .005, kit, True, .03, 2))
    out.append(hug(hoodie, [(.075, -.17, .985), (.105, -.17, 1.045), (.062, -.17, 1.085), (-.062, -.17, 1.085), (-.105, -.17, 1.045), (-.075, -.17, .985)], .005, .003, strap, True))
    for s in (1, -1):
        out.append(hug(hoodie, ring(m(EL, s), m(WR, s), .84, .10, 16), .030, .005, kit, True, .020, 2))
        out.append(hug(hoodie, ring(m(SH, s), m(EL, s), .02, .13, 18), .004, .002, strap, True))
        x = .034                             # hood strings
        out.append(hug(hoodie, [m((x, -.16, 1.485), s), m((x + .006, -.17, 1.43), s), m((x - .002, -.17, 1.375 if s > 0 else 1.35), s)], .0085, .008, bone, step=.012))
        out.append(stud(hoodie, m((x - .002, -.17, 1.370 if s > 0 else 1.345), s), .0085, steel, 1.6))
        for dx in (0, .020):
            out.append(hug(shorts, [m((.24, dx - .012, .90), s), m((.25, dx - .014, .68), s), m((.24, dx - .016, .47), s)], .011, .002, bone, step=.03))
        out.append(hug(shorts, ring(m(HIP, s), m((.112, -.010, .44), s), .945, .16), .012, .003, strap, True, .024))
        out.append(pad(shorts, m((.22, .035, .66), s), (0, 0, 1), .090, .115, .012, mat('shorts', (.035, .035, .04), .92), 6, 6))
        out.append(hug(shorts, [m((.22, y, .700), s) for y in (-.012, .035, .082)], .022, .017, mat('shorts', (.035, .035, .04), .92), step=.02))
        for z0, z1, r0, r1, c in ((.095, .150, .052, .056, bone), (.150, .162, .058, .058, kit), (.162, .176, .057, .058, bone), (.176, .188, .059, .059, kit), (.188, .240, .058, .064, bone)):   # crew socks
            n = 16
            v = [m((.112 + math.cos(i / n * math.tau) * r, .012 + math.sin(i / n * math.tau) * r, z), s) for z, r in ((z0, r0), (z1, r1)) for i in range(n)]
            o = obj_from('sock', v, [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)] + [tuple(range(n, 2 * n))], [mat('sock', (.78, .77, .74), .95) if c is bone else c])
            bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
            o.vertex_groups.new(name='shinL' if s > 0 else 'shinR').add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
            out.append(o)
    for i in range(15):                      # a chain at the hip
        t = i / 14
        out.append(stud(shorts, (-.135 - .075 * math.sin(t * 3.14), -.135 + .20 * t, .905 - .085 * math.sin(t * 3.14)), .0090, steel, .9, 6))
    d, inward = Vector((.707, -.03, -.707)).normalized(), Vector((-.707, 0, -.707))
    for s in (1, -1):                        # bones printed on the gloves and the leggings
        for dy in (-.031, -.0105, .0105, .031):
            k = Vector(HA) + Vector((0, dy, 0)) - inward * .03
            for a, b in ((-.045, -.012), (-.002, .028), (.036, .058)):
                bend = inward * (.0 if b < .03 else .012)
                out.append(hug(hand, [m(tuple(k + Vector((0, dy * (-.25 if a < -.03 else 0), 0)) + d * a), s), m(tuple(k + d * b + bend), s)], .0085, .0022, bone, step=.012))
        out.append(hug(leg, [m((.110, -.10, .43), s), m((.112, -.09, .27), s)], .026, .003, bone, step=.03, wide=2))
        out.append(pad(leg, m((.108, -.13, .475), s), (0, 0, 1), .050, .046, .005, bone, 5, 2.2, .003))
    return [join('bones_bits', out)]


def ren_bits(P):
    kit, white, dark, steel, lac = mat('kit', (.05, .50, .45), .7), mat('eyewhite', (.93, .93, .95), .35), mat('strap', (.05, .05, .055), .9), mat('steel', (.62, .64, .68), .25, .95), mat('lacquer', (.03, .008, .010), .25)
    coat, robe, pants, body = P['ren_coat'], P['ren_robe'], P['ren_pants'], P['ren_skin']
    out = face(body, mat('iris_ren', (.03, .22, .24), .25), mat('iris2_ren', (.30, .80, .78), .25), mat('silverhair', (.52, .56, .66), .45), .7, 'calm', .96)
    out.append(decal(coat, MOON, (-.010, 1.27), .20, white))
    out.append(hug(coat, [(math.cos(t) * .30, math.sin(t) * .26, .770) for t in np.linspace(-.25, math.pi + .25, 28)], .030, .003, kit, wide=2, step=.03))
    out += [hug(robe, down(robe, [(-.060, 1.465), (-.022, 1.37), (.026, 1.24), (.046, 1.05)]), .024, .005, kit, wide=2), hug(robe, down(robe, [(.060, 1.465), (.024, 1.385), (.002, 1.325)]), .024, .005, kit, wide=2)]
    out.append(hug(robe, waist(1.005, .20, .16), .050, .008, kit, True, .024, 3))
    out.append(hug(robe, waist(1.005, .20, .16), .010, .013, white, True, .024))
    for s in (1, -1):
        out.append(hug(coat, [m(p, s) for p in ((.075, -.02, 1.50), (.074, -.12, 1.42), (.080, -.16, 1.25), (.088, -.17, 1.05), (.100, -.18, .90), (.110, -.18, .79))], .026, .005, kit, wide=2, step=.02))
        out.append(hug(coat, ring(m(EL, s), m(WR, s), .62, .15, 18), .030, .004, kit, True, .024, 2))
        for x in (.060, .105, .150):         # pleats
            out.append(hug(pants, [m(p, s) for p in ((x, -.20, .90), (x + .010, -.20, .66), (x + .006, -.20, .42), (x, -.18, .24))], .007, .004, dark, step=.04))
        out.append(hug(body, ring(m(WR, s), m(HA, s), .40, .08, 14), .050, .003, dark, True, .012, 3))
    a, b = Vector((.150, -.215, 1.045)), Vector((.235, .42, .845))   # sword at the left hip
    d = (b - a).normalized()
    def bar(p, q, r, c):
        o = obj_from('bar', *rod(p, q, r, 10), [c])
        o.vertex_groups.new(name='hips').add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
        out.append(o)
    bar(a, b, .0165, lac); bar(b - d * .05, b, .0185, steel); bar(a - d * .010, a, .038, steel); bar(a - d * .19, a - d * .010, .0145, kit); bar(a - d * .205, a - d * .19, .0165, steel)
    for i in range(5):
        bar(a - d * (.045 + i * .030), a - d * (.034 + i * .030), .0160, white)
    bar(a + d * .10, a + d * .13, .0195, white)
    return [join('ren_bits', out)]
