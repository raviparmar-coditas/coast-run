"""Builds the game's 3D models from code and exports them as .glb.

  blender -b --factory-startup --python build_assets.py -- <board|wagon|oaks|rocks> <out dir>

Blender axes: Z up, models face -Y, their left is +X. The exporter turns that into
Three.js axes: Y up, facing +Z, left still +X.
"""
import bpy, bmesh, sys, math, os, random
import numpy as np
from mathutils import Vector, Matrix

what, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def mat(name, rgb, rough=.8, metal=0.0):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def obj_from(name, verts, faces, mats, idx=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(map(int, f)) for f in faces])
    for m in mats:
        me.materials.append(m)
    if idx is not None:
        me.polygons.foreach_set('material_index', np.asarray(idx, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    me.update()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


def export(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    path = os.path.join(out, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                              export_yup=True, export_apply=False, export_animations=False)
    tris = sum(len(o.data.loop_triangles) or sum(len(p.vertices) - 2 for p in o.data.polygons)
               for o in objs if o.type == 'MESH')
    print(f'ASSET {name}: {tris} triangles, {os.path.getsize(path) // 1024} KB')


# ---------------------------------------------------------------- rider

class Clay:
    """A block of space you push rounded shapes into; smooth-blended, then meshed."""

    def __init__(self, lo, hi, h):
        self.lo, self.h = np.array(lo, float), h
        n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1
        ax = [lo[i] + np.arange(n[i]) * h for i in range(3)]
        self.p = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
        self.d = np.full(tuple(n), 1.0)

    def add(self, d, k=.02, sub=False):
        if sub:
            self.d = np.maximum(self.d, -d)
            return
        h = np.clip(.5 + .5 * (self.d - d) / k, 0, 1)
        self.d = self.d * (1 - h) + d * h - k * h * (1 - h)

    def cap(self, a, b, ra, rb, k=.02, squash=(1, 1, 1)):
        q = np.array(squash, float)
        a, b, p = np.array(a) / q, np.array(b) / q, self.p / q
        ba = b - a
        t = np.clip(((p - a) @ ba) / (ba @ ba), 0, 1)
        self.add((np.linalg.norm(p - a - t[..., None] * ba, axis=-1) - (ra + (rb - ra) * t)) * q.min(), k)

    def ell(self, c, r, k=.02, sub=False):
        p, r = self.p - np.array(c), np.array(r)
        k0 = np.linalg.norm(p / r, axis=-1)
        k1 = np.linalg.norm(p / r ** 2, axis=-1) + 1e-9
        self.add(k0 * (k0 - 1) / k1, k, sub)

    def cut(self, d):
        self.d = np.maximum(self.d, d)

    def cloth(self, amp, seed):
        x, y, z = self.p[..., 0], self.p[..., 1], self.p[..., 2]
        w = (np.sin(z * 46 + 5 * np.sin(x * 11 + seed) + 3 * np.sin(y * 17)) * .5
             + np.sin(z * 27 - x * 31 + seed * 2 + 2 * np.sin(y * 23)) * .35
             + np.sin(x * 60 + y * 38 + z * 14 + seed) * .15)
        self.d = self.d + w * amp

    def mesh(self, name, material, faces):
        import openvdb
        g = openvdb.FloatGrid(1.0)
        g.copyFromArray(self.d.astype(np.float32))
        pts, quads = g.convertToQuads(isovalue=0.0)
        o = obj_from(name, pts * self.h + self.lo, quads, [material])
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        n = sum(len(p.vertices) - 2 for p in o.data.polygons)
        if n > faces:
            m = o.modifiers.new('d', 'DECIMATE')
            m.ratio = faces / n
            bpy.ops.object.modifier_apply(modifier='d')
        o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
        o.select_set(False)
        return o


SH, EL, WR = (.175, .01, 1.415), (.375, .01, 1.21), (.555, -.01, 1.03)
HA = (.625, -.015, .96)
HIP, KN, AN = (.095, 0, .93), (.108, -.012, .505), (.112, .012, .09)
TOE = (.125, -.17, .035)
BONES = {
    'hips': ((0, 0, .95), (0, 0, 1.10), None),
    'spine': ((0, 0, 1.10), (0, 0, 1.26), 'hips'),
    'chest': ((0, 0, 1.26), (0, 0, 1.47), 'spine'),
    'neck': ((0, 0, 1.47), (0, -.005, 1.56), 'chest'),
    'head': ((0, -.005, 1.56), (0, -.005, 1.80), 'neck'),
}
for side, sx in (('L', 1), ('R', -1)):
    f = lambda p: (p[0] * sx, p[1], p[2])
    BONES[f'upperarm{side}'] = (f(SH), f(EL), 'chest')
    BONES[f'forearm{side}'] = (f(EL), f(WR), f'upperarm{side}')
    BONES[f'hand{side}'] = (f(WR), f(HA), f'forearm{side}')
    BONES[f'thigh{side}'] = (f(HIP), f(KN), 'hips')
    BONES[f'shin{side}'] = (f(KN), f(AN), f'thigh{side}')
    BONES[f'foot{side}'] = (f(AN), f(TOE), f'shin{side}')


def skin(o, names, sigma):
    co = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    ds = []
    for n in names:
        a, b = np.array(BONES[n][0]), np.array(BONES[n][1])
        ba = b - a
        t = np.clip(((co - a) @ ba) / (ba @ ba), 0, 1)
        ds.append(np.linalg.norm(co - a - t[:, None] * ba, axis=1))
    ds = np.stack(ds, 1)
    w = np.exp(-((ds - ds.min(1, keepdims=True)) / sigma))
    for j, n in enumerate(names):            # a left limb never tugs on the right one
        if n[-1] in 'LR' and n not in ('L', 'R'):
            wrong = co[:, 0] < -.004 if n[-1] == 'L' else co[:, 0] > .004
            w[wrong, j] = 0
    w[w < .03] = 0
    w /= w.sum(1, keepdims=True)
    for j, n in enumerate(names):
        vg = o.vertex_groups.new(name=n)
        for i in np.nonzero(w[:, j])[0]:
            vg.add([int(i)], float(w[i, j]), 'REPLACE')


def recolour(o, extra, test, cuts=()):
    bm = bmesh.new()                         # slice along the colour edge so it comes out clean
    bm.from_mesh(o.data)
    for co, no in cuts:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    bm.to_mesh(o.data)
    bm.free()
    o.data.materials.append(extra)
    k = len(o.data.materials) - 1
    for p in o.data.polygons:
        if test(p.center):
            p.material_index = k


def rider_parts():
    both = lambda fn: [fn(1), fn(-1)]
    m = lambda p, s: (p[0] * s, p[1], p[2])
    mid = lambda a, b, t: tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
    parts = []

    c = Clay((-.62, -.18, .98), (.62, .16, 1.82), .0085)            # head and arms
    c.ell((0, .005, 1.685), (.077, .096, .105))
    c.ell((0, -.035, 1.615), (.055, .062, .062), .03)
    c.ell((0, -.105, 1.655), (.013, .02, .022), .015)
    c.cap((0, .01, 1.44), (0, 0, 1.60), .058, .05, .02)
    both(lambda s: c.ell((s * .079, .01, 1.665), (.012, .02, .03), .008))
    both(lambda s: c.cap(m(mid(SH, EL, .6), s), m(EL, s), .044, .041))
    both(lambda s: c.cap(m(EL, s), m(WR, s), .042, .028))
    o = c.mesh('skin', mat('skin', (.55, .30, .19), .55), 4200)
    skin(o, ['neck', 'head', 'chest', 'upperarmL', 'upperarmR', 'forearmL', 'forearmR'], .018)
    parts.append(o)

    c = Clay((-.42, -.2, .86), (.42, .2, 1.56), .008)               # tee
    c.ell((0, .0, 1.32), (.168, .112, .19))
    c.ell((0, .0, 1.08), (.158, .115, .24), .05)
    c.cap((-.135, .005, 1.425), (.135, .005, 1.425), .062, .062, .04)
    both(lambda s: c.cap(m(SH, s), m(mid(SH, EL, .74), s), .061, .068, .035))
    c.cloth(.0045, 1.3)
    c.cut(.905 + .012 * np.sin(c.p[..., 0] * 22) - c.p[..., 2])
    c.ell((0, 0, .89), (.142, .099, .10), sub=True)
    c.ell((0, -.01, 1.53), (.074, .07, .06), sub=True)
    o = c.mesh('shirt', mat('shirt', (.86, .85, .81), .9), 6500)
    skin(o, ['hips', 'spine', 'chest', 'upperarmL', 'upperarmR'], .035)
    uv = o.data.uv_layers.new(name='UVMap')                         # left half front, right half back
    for p in o.data.polygons:
        for li in p.loop_indices:
            v = o.data.vertices[o.data.loops[li].vertex_index].co
            back = p.center.y > 0
            u = .25 + v.x * .6 if not back else .75 - v.x * .6
            uv.data[li].uv = (u, (v.z - .85) / .7)
    parts.append(o)

    c = Clay((-.26, -.19, .06), (.26, .19, 1.10), .0088)            # jeans
    c.ell((0, .005, .965), (.150, .108, .125))
    both(lambda s: c.cap(m(HIP, s), m(KN, s), .094, .072, .03))
    both(lambda s: c.cap(m(KN, s), m((.112, .012, .11), s), .071, .069, .03))
    both(lambda s: c.ell((s * .07, .06, .92), (.085, .075, .095), .03))
    c.cloth(.006, 4.1)
    c.cut(.085 - c.p[..., 2])
    c.cut(np.where(c.p[..., 2] < .84, .009 - np.abs(c.p[..., 0]), -1))
    o = c.mesh('jeans', mat('jeans', (.045, .085, .17), .92), 6500)
    skin(o, ['hips', 'spine', 'thighL', 'thighR', 'shinL', 'shinR'], .035)
    parts.append(o)

    c = Clay((-.2, -.26, -.01), (.2, .1, .16), .006)                # shoes
    both(lambda s: c.cap(m((.112, .035, .042), s), m((.122, -.075, .045), s), .043, .046, .02))
    both(lambda s: c.cap(m((.122, -.075, .042), s), m((.128, -.175, .034), s), .046, .038, .02))
    both(lambda s: c.cap(m((.112, .02, .06), s), m((.112, .012, .115), s), .042, .046, .02))
    c.cut(.002 - c.p[..., 2])
    c.cut(c.p[..., 2] - .125)
    o = c.mesh('shoes', mat('shoe', (.035, .035, .04), .75), 2600)
    recolour(o, mat('sole', (.82, .80, .74), .8), lambda p: p.z < .026, [((0, 0, .026), (0, 0, 1))])
    skin(o, ['footL', 'footR'], .05)
    parts.append(o)

    c = Clay((-.16, -.2, 1.58), (.16, .2, 1.88), .0065)             # helmet
    c.ell((0, .012, 1.715), (.112, .138, .122))
    c.cut(1.672 + .16 * np.clip(-c.p[..., 1] - .02, 0, .2) - c.p[..., 2] - .22 * np.clip(c.p[..., 1], 0, .06))
    c.ell((0, .008, 1.68), (.094, .118, .105), sub=True)
    o = c.mesh('helmet', mat('helmet', (.42, .012, .015), .28), 2800)
    recolour(o, mat('stripe', (.85, .83, .78), .35), lambda p: abs(p.x) < .022, [((.022, 0, 0), (1, 0, 0)), ((-.022, 0, 0), (1, 0, 0))])
    skin(o, ['head'], .05)
    parts.append(o)

    c = Clay((-.76, -.12, .82), (.76, .1, 1.10), .0075)             # slide gloves
    both(lambda s: c.cap(m(mid(EL, WR, .86), s), m(WR, s), .037, .034, .015))
    both(lambda s: c.cap(m(WR, s), m(HA, s), .034, .037, .02))
    both(lambda s: c.cap(m(HA, s), m((.685, -.025, .895), s), .034, .02, .02))
    both(lambda s: c.cap(m((.585, -.03, 1.0), s), m((.612, -.085, .955), s), .017, .013, .012))
    o = c.mesh('gloves', mat('glove', (.02, .02, .022), .7), 2200)
    skin(o, ['forearmL', 'handL', 'forearmR', 'handR'], .012)
    parts.append(o)

    return parts


def make_rig(parts):
    arm = bpy.data.objects.new('rig', bpy.data.armatures.new('rig'))
    scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for n, (a, b, parent) in BONES.items():
        e = arm.data.edit_bones.new(n)
        e.head, e.tail = a, b
        if parent:
            e.parent = arm.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in parts:
        o.parent = arm
        o.modifiers.new('arm', 'ARMATURE').object = arm
    return arm


# ---------------------------------------------------------------- hard-surface helpers

def box(name, c, size, m, bevel=0.0, taper=(1, 1)):
    v = []
    for z in (-.5, .5):
        tx, ty = taper if z > 0 else (1, 1)
        for x, y in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)):
            v.append((c[0] + x * size[0] * tx, c[1] + y * size[1] * ty, c[2] + z * size[2]))
    f = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    o = obj_from(name, v, f, [m], smooth=False)
    if bevel:
        do_bevel(o, bevel)
    return o


def do_bevel(o, w, seg=2):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=w, segments=seg, affect='EDGES', profile=.6)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(o.data)
    bm.free()


def cyl(name, c, r, w, m, n=24, axis='X', bevel=0.0):
    rot = {'X': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'Y': Matrix.Rotation(math.pi / 2, 4, 'X'), 'Z': Matrix()}[axis]
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r, depth=w)
    if bevel:
        rim = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
        bmesh.ops.bevel(bm, geom=rim, offset=bevel, segments=2, affect='EDGES', profile=.6)
    bm.transform(Matrix.Translation(c) @ rot)
    me = bpy.data.meshes.new(name)
    for f in bm.faces:
        f.smooth = len(f.verts) == 4
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


def join(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def build_board():
    L, W, n, m = 1.02, .235, 40, 8
    v, f, idx = [], [], []
    for top in (1, 0):
        for i in range(n + 1):
            t = i / n * 2 - 1
            w = W / 2 * (1 - abs(t) ** 5) ** .5 * (1 - .10 * math.exp(-((abs(t) - .62) / .12) ** 2)) + .002
            for j in range(m + 1):
                u = j / m * 2 - 1
                z = .112 + .010 * u * u - .012 * (1 - t * t) + .03 * max(0, abs(t) - .8) + (.006 if top else -.006)
                v.append((u * w, t * L / 2, z))
    row = m + 1
    base = (n + 1) * row
    for i in range(n):
        for j in range(m):
            a = i * row + j
            f.append((a, a + 1, a + row + 1, a + row)); idx.append(0)
            b = base + a
            f.append((b, b + row, b + row + 1, b + 1)); idx.append(1)
        for j in (0, m):
            a, b = i * row + j, base + i * row + j
            f.append((a, a + row, b + row, b) if j == 0 else (a, b, b + row, a + row)); idx.append(1)
    for i in (0, n):
        for j in range(m):
            a, b = i * row + j, base + i * row + j
            f.append((a, b, b + 1, a + 1) if i == 0 else (a, a + 1, b + 1, b)); idx.append(1)
    deck = obj_from('deck', v, f, [mat('grip', (.022, .022, .024), .95), mat('ply', (.42, .20, .08), .5)], idx)
    objs = [deck]
    metal, wheel = mat('truck', (.55, .56, .58), .35, .9), mat('wheel', (.01, .42, .25), .4)
    for y in (-.36, .36):
        objs += [box('base', (0, y, .092), (.055, .09, .018), metal, .004),
                 box('hanger', (0, y, .058), (.15, .03, .03), metal, .008, (.5, 1)),
                 cyl('axle', (0, y, .036), .005, .25, metal, 8)]
        for x in (-.105, .105):
            objs.append(cyl('wheel', (x, y, .036), .036, .05, wheel, 20, bevel=.008))
    export('board', [join('board', objs)])


def build_wagon():
    paint, wood = mat('paint', (.62, .54, .36), .35, .1), mat('wood', (.20, .085, .03), .55)
    glass, chrome = mat('glass', (.015, .02, .025), .08, .2), mat('chrome', (.75, .75, .74), .2, 1)
    tyre, dark = mat('tyre', (.018, .018, .019), .9), mat('dark', (.03, .03, .032), .7)
    objs = []
    # side outline, front at -Y, extruded across the car
    prof = [(-2.42, .42), (-2.48, .62), (-2.44, .88), (-2.30, .95), (-1.05, 1.02), (2.34, 1.02), (2.44, .92), (2.46, .45), (2.3, .34), (-2.3, .34)]
    v = [(sx * .93, y, z) for sx in (-1, 1) for y, z in prof]
    k = len(prof)
    f = [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [(i, i + k, (i + 1) % k + k, (i + 1) % k) for i in range(k)]
    body = obj_from('body', v, f, [paint], smooth=False)
    bm = bmesh.new(); bm.from_mesh(body.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(body.data); bm.free()
    do_bevel(body, .045)
    objs.append(body)
    cab = [(-1.02, 1.0), (-.52, 1.47), (2.12, 1.47), (2.36, 1.0)]
    v = [(sx * (.86 if z < 1.2 else .70), y, z) for sx in (-1, 1) for y, z in cab]
    f = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    g = obj_from('cabin', v, f, [glass], smooth=False)
    bm = bmesh.new(); bm.from_mesh(g.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(g.data); bm.free()
    objs.append(g)
    objs.append(box('roof', (0, .8, 1.49), (1.46, 2.76, .07), paint, .03, (.95, .97)))
    for sx in (-1, 1):
        for y0, y1 in ((-1.0, -.5), (.28, .28), (1.22, 1.22), (2.33, 2.10)):      # pillars
            v = []
            for y, z, x in ((y0, 1.0, .872), (y1, 1.47, .712)):
                for dy, dx in ((-.045, 0), (.045, 0), (.045, -.03), (-.045, -.03)):
                    v.append((sx * (x + dx), y + dy, z))
            o = obj_from('pillar', v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], [paint], smooth=False)
            bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
            objs.append(o)
        objs += [box('panel', (sx * .934, .1, .74), (.012, 4.1, .30), wood, .003),
                 box('trimT', (sx * .938, .1, .90), (.018, 4.16, .022), chrome),
                 box('trimB', (sx * .938, .1, .585), (.018, 4.16, .022), chrome),
                 box('mirror', (sx * .99, -.82, 1.08), (.14, .07, .09), chrome, .02),
                 box('rail', (sx * .56, .95, 1.60), (.03, 2.1, .03), chrome),
                 box('tail', (sx * .76, 2.465, .74), (.22, .03, .24), mat('taillight', (.5, .01, .01), .3), .008)]
        for y in (-1.5, 1.45):
            objs += [cyl('arch', (sx * .86, y, .40), .40, .16, dark, 28),
                     cyl('tyre', (sx * .84, y, .335), .335, .22, tyre, 28, bevel=.03),
                     cyl('hub', (sx * .945, y, .335), .19, .03, chrome, 20, bevel=.01)]
        for x in (.56, .76):
            objs.append(cyl('lamp', (sx * x, -2.475, .74), .085, .04, mat('headlight', (.95, .92, .8), .15), 18, 'Y', .01))
    for i in range(6):
        objs.append(box('slat', (0, .05 + i * .36, 1.585), (1.12, .035, .02), chrome))
    objs += [box('grille', (0, -2.47, .74), (.8, .04, .2), dark, .006),
             box('bumperF', (0, -2.53, .47), (1.86, .12, .14), chrome, .03),
             box('bumperR', (0, 2.52, .47), (1.86, .12, .14), chrome, .03),
             box('plate', (0, 2.485, .70), (.32, .02, .16), mat('plate', (.8, .8, .75), .6))]
    for y in (-2.0, -1.2):
        objs.append(box('hoodline', (0, y, 1.0), (.02, .5, .02), chrome))
    export('wagon', [join('wagon', objs)])


def build_oaks():
    bark, leaf = mat('bark', (.16, .125, .095), .95), mat('leaf', (.13, .16, .035), .8)
    objs = []
    for kind, seed in enumerate((11, 29)):
        rnd = random.Random(seed)
        v, f, idx, tips = [], [], [], []

        def tube(path, radii, sides):
            start = len(v)
            for i, (p, r) in enumerate(zip(path, radii)):
                t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
                a = t.cross(Vector((.31, .95, .07))).normalized()
                b = t.cross(a)
                for j in range(sides):
                    an = j / sides * math.tau
                    v.append(p + (a * math.cos(an) + b * math.sin(an)) * r * (1 + .12 * math.sin(3 * an + i)))
            for i in range(len(path) - 1):
                for j in range(sides):
                    q = start + i * sides
                    f.append((q + j, q + (j + 1) % sides, q + sides + (j + 1) % sides, q + sides + j)); idx.append(0)

        def limb(p, d, r, length, depth):
            path, radii, steps = [p.copy()], [r], 5 if depth < 2 else 3
            for i in range(steps):
                d = (d + Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-.55, .75))) * .26).normalized()
                p = p + d * length / steps
                path.append(p.copy())
                radii.append(r * (1 - .42 * (i + 1) / steps))
            tube(path, radii, [9, 7, 5, 4][min(depth, 3)])
            if depth >= 2:
                tips.extend(path[1:])
            if depth == 3:
                return
            for i in range([4, 3, 3][depth]):
                an = i / [4, 3, 3][depth] * math.tau + rnd.uniform(-.5, .5)
                side = Vector((math.cos(an), math.sin(an), rnd.uniform(.05, .5)))
                limb(path[-1] if i else path[-2], (d * .45 + side).normalized(), radii[-1] * .74, length * rnd.uniform(.66, .86), depth + 1)

        limb(Vector((0, 0, -.5)), Vector((.1, .05, 1)).normalized(), .36, 2.3, 0)
        centre = sum(tips, Vector()) / len(tips)
        nor = {}
        uvs = {}
        for _ in range(1150):                                      # leaf cards round the twigs
            p = rnd.choice(tips) + Vector((rnd.gauss(0, .38), rnd.gauss(0, .38), rnd.gauss(.16, .28)))
            a = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, .55))).normalized()
            b = a.cross(Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1)))).normalized()
            s = rnd.uniform(.30, .52)
            out_n = ((p - centre) * Vector((1, 1, 1.5)) + Vector((0, 0, .8))).normalized()
            q = len(v)
            for (x, y) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                v.append(p + a * x * s + b * y * s)
                nor[len(v) - 1] = out_n
                uvs[len(v) - 1] = ((x + 1) / 2, (y + 1) / 2)
            f.append((q, q + 1, q + 2, q + 3)); idx.append(1)
        o = obj_from(f'oak{kind}', v, f, [bark, leaf], idx)
        uv = o.data.uv_layers.new(name='UVMap')
        for l in o.data.loops:
            uv.data[l.index].uv = uvs.get(l.vertex_index, (0, 0))
        base = [tuple(x.vector) for x in o.data.vertex_normals]
        o.data.normals_split_custom_set_from_vertices([tuple(nor.get(i, base[i])) for i in range(len(v))])
        objs.append(o)
    export('oaks', objs)


def build_rocks():
    from mathutils import noise as mn
    m, objs = mat('rock', (.30, .235, .165), .95), []
    for kind in range(2):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=4, radius=.5)
        off = Vector((kind * 9.1, 3, 1))
        for vert in bm.verts:
            p = vert.co.copy()
            cell = mn.voronoi(p * 2.3 + off)[0]
            vert.co = p * (1.05 + .55 * (cell[1] - cell[0]) - .25 * cell[0] + .22 * mn.noise(p * 5 + off))
            vert.co.z *= .78
        me = bpy.data.meshes.new(f'rock{kind}')
        bm.to_mesh(me); bm.free()
        me.materials.append(m)
        o = bpy.data.objects.new(f'rock{kind}', me)
        scene.collection.objects.link(o)
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = .16
        bpy.ops.object.modifier_apply(modifier='d')
        o.select_set(False)
        objs.append(o)
    export('rocks', objs)


if __name__ == '__main__':                   # build_cast.py and build_scenery.py borrow the tools above
    {'board': build_board, 'wagon': build_wagon, 'oaks': build_oaks, 'rocks': build_rocks}[what]()
