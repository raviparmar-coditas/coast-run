"""Roadside things for Neon City and Dragon Pass.

  blender -b --factory-startup --python blender/build_scenery.py -- <neon|pass> assets

Same axes as build_assets.py. Things stand on z = 0 and face the road along -Y. src/world.js looks up materials by name.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_assets import *


def tube(a, b, r0, r1, m, n=10):
    a, b = Vector(a), Vector(b)
    M = Matrix.Translation(a) @ (b - a).to_track_quat('Z', 'X').to_matrix().to_4x4()
    L = (b - a).length
    v = [M @ Vector((math.cos(i / n * math.tau) * r, math.sin(i / n * math.tau) * r, z)) for z, r in ((0, r0), (L, r1)) for i in range(n)]
    f = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)] + [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    return obj_from('tube', v, f, [m])


def lathe(profile, m, n=12, c=(0, 0)):
    v = [(c[0] + math.cos(i / n * math.tau) * r, c[1] + math.sin(i / n * math.tau) * r, z) for r, z in profile for i in range(n)]
    f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(profile) - 1) for i in range(n)]
    f += [tuple(range(n - 1, -1, -1)), tuple(range((len(profile) - 1) * n, len(profile) * n))]
    return obj_from('lathe', v, f, [m], smooth=False)


def build_pass():
    out = []
    bark, needle = mat('bark', (.13, .09, .065), .95), mat('needle', (.045, .115, .060), .9)
    for kind, (seed, tiers, tall, wide) in enumerate(((5, 9, 9.5, 2.3), (9, 7, 7.2, 2.6))):
        r = random.Random(seed)
        v, f = [], []
        for t in range(tiers):                                      # drooping, ragged skirts of needles
            k = t / (tiers - 1)
            z, R, n = tall * (.16 + .78 * k), wide * (1 - k) ** .85 + .22, 15 - t
            top = len(v)
            v.append((r.uniform(-.05, .05), r.uniform(-.05, .05), z + .95 - .35 * k))
            turn = r.random() * 6.3
            for ring, (q, drop) in enumerate(((.55, .18), (1, .62))):
                for i in range(2 * n):
                    a = turn + i / (2 * n) * math.tau
                    e = R * q * ((1.12 if i % 2 else .62) if ring else 1) * r.uniform(.84, 1.12)
                    v.append((math.cos(a) * e, math.sin(a) * e, z + .5 - drop * (1.25 if i % 2 else .8) * (1 + .5 * (1 - k)) * r.uniform(.8, 1.2)))
            m2 = 2 * n
            f += [(top, top + 1 + i, top + 1 + (i + 1) % m2) for i in range(m2)]
            f += [(top + 1 + i, top + 1 + m2 + i, top + 1 + m2 + (i + 1) % m2, top + 1 + (i + 1) % m2) for i in range(m2)]
        o = obj_from('needles', v, f, [needle])
        out.append(join(f'pine{kind}', [o, tube((0, 0, -.8), (0, 0, tall * .93), .24, .04, bark, 8)]))

    red, black, stone = mat('red', (.60, .055, .030), .55), mat('black', (.025, .022, .022), .5), mat('stone', (.33, .33, .31), .95)
    W, H, g = 6.95, 5.6, []                                         # the gate stands across the whole road
    for s in (1, -1):
        g += [tube((s * (W + .28), 0, -1.6), (s * W, 0, H), .30, .25, red, 18), lathe([(.46, -1.6), (.46, .42), (.40, .55), (.32, .56)], black, 18, (s * (W + .19), 0))]
        g.append(box('wedge', (s * (W + .02), 0, H * .80), (.86, .30, .34), black, .03))
    g.append(box('nuki', (0, 0, H * .80), (2 * W + 2.4, .22, .42), red, .03))
    n = 24
    for z0, h, d, m, over, lift in ((H - .02, .40, .46, red, 1.35, .42), (H + .36, .22, .72, black, 1.75, .56)):      # curved lintel and roof
        v, f = [], []
        for i in range(n + 1):
            u = i / n * 2 - 1
            x, up = u * (W + over), lift * abs(u) ** 3
            v += [(x, -d / 2, z0 + up), (x, d / 2, z0 + up), (x, d / 2 * .92, z0 + up + h), (x, -d / 2 * .92, z0 + up + h)]
        for i in range(n):
            f += [(i * 4 + j, i * 4 + (j + 1) % 4, i * 4 + 4 + (j + 1) % 4, i * 4 + 4 + j) for j in range(4)]
        f += [(3, 2, 1, 0), (n * 4, n * 4 + 1, n * 4 + 2, n * 4 + 3)]
        o = obj_from('beam', v, f, [m], smooth=False)
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
        g.append(o)
    g.append(box('tablet', (0, 0, H * .905), (.72, .20, .78), black, .03))
    g.append(box('tablet2', (0, -.09, H * .905), (.54, .06, .60), mat('gold', (.75, .50, .12), .35, .8), .02))
    rope = [(-W + .4 + i / 20 * (2 * W - .8), -.02, H * .74 - .42 * (1 - (i / 10 - 1) ** 2)) for i in range(21)]
    straw = mat('straw', (.62, .52, .30), .95)
    g += [tube(a, b, .075, .075, straw, 7) for a, b in zip(rope, rope[1:])]
    for i in (4, 8, 12, 16):                                        # paper streamers on the rope
        x, _, z = rope[i]
        for k in range(3):
            g.append(box('paper', (x + (.07 if k % 2 else -.07), -.03, z - .20 - k * .20), (.17, .012, .20), mat('paper', (.85, .84, .78), .9)))
    out.append(join('gate', g))

    glow = mat('lampglow', (1, .55, .18), .5)
    L = [lathe([(.30, -.4), (.30, .12), (.24, .18), (.13, .24), (.115, .85), (.22, .95), (.27, 1.02), (.27, 1.08)], stone, 6),
         box('light', (0, 0, 1.24), (.27, .27, .30), glow), lathe([(.50, 1.38), (.44, 1.46), (.17, 1.64), (.09, 1.66), (.10, 1.76), (.02, 1.86)], stone, 6)]
    for x in (-.15, .15):
        for y in (-.15, .15):
            L.append(box('post', (x, y, 1.23), (.07, .07, .32), stone))
    out.append(join('lantern', L))
    export('pass', out)


def build_neon():
    out = []
    metal, dark, warm = mat('metal', (.10, .11, .13), .45, .7), mat('dark', (.03, .03, .035), .6), mat('lampglow', (1, .72, .42), .4)
    lamp = [tube((0, 0, -.5), (0, 0, 6.2), .10, .065, metal, 10), lathe([(.17, -.4), (.17, .55), (.11, .7)], dark, 10)]
    arc = [(0, -2.3 * math.sin(t), 6.2 + .75 * (1 - math.cos(t)) * 1.0) for t in np.linspace(0, math.pi / 2, 7)]
    lamp += [tube(a, b, .055, .05, metal, 8) for a, b in zip(arc, arc[1:])]
    lamp += [box('head', (0, -2.55, 6.94), (.30, .82, .12), metal, .03), box('bulb', (0, -2.55, 6.865), (.22, .68, .04), warm)]
    for k, z in ((0, 3.0),):                                        # a small banner
        lamp.append(box('banner', (0, -.42, z), (.03, .55, 1.25), mat('kit0', (.9, .05, .30), .6)))
    out.append(join('lamp', lamp))

    wood, cloth, paper, cream = mat('wood', (.22, .10, .045), .7), mat('cloth', (.65, .05, .06), .85), mat('lantern', (1, .25, .08), .6), mat('cream', (.75, .68, .52), .8)
    st = [box('counter', (0, -.45, .52), (2.6, .55, 1.05), wood, .03), box('top', (0, -.55, 1.08), (2.8, .80, .07), cream, .02),
          box('back', (0, .80, 1.2), (2.7, .12, 2.4), wood, .02), box('floor', (0, .2, .03), (2.7, 1.5, .10), dark)]
    for x in (-1.3, 1.3):
        for y in (-.70, .80):
            st.append(box('leg', (x, y, 1.25), (.09, .09, 2.5), wood))
    roof = obj_from('roof', [(-1.65, -1.15, 2.32), (1.65, -1.15, 2.32), (1.65, 1.0, 2.75), (-1.65, 1.0, 2.75), (-1.65, -1.15, 2.40), (1.65, -1.15, 2.40), (1.65, 1.0, 2.83), (-1.65, 1.0, 2.83)],
                    [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], [cloth], smooth=False)
    st.append(roof)
    for i in range(5):
        st.append(box('flap', (-1.10 + i * .55, -1.10, 2.12), (.50, .02, .42), cloth if i % 2 else cream))
    for x in (-1.45, -.5, .5, 1.45):
        st.append(lathe([(.07, 1.52), (.17, 1.60), (.20, 1.74), (.17, 1.88), (.07, 1.96)], paper, 12, (x, -1.22)))
    st.append(box('menu', (0, .72, 1.85), (2.2, .04, .60), mat('menuglow', (1, .80, .50), .5)))
    for x in (-.8, 0, .8):
        st += [tube((x, -1.15, 0), (x, -1.15, .62), .03, .03, metal, 6), lathe([(.17, .62), (.18, .70)], cloth, 12, (x, -1.15))]
    for x in (-.6, .35):
        st.append(lathe([(.05, 1.12), (.13, 1.22), (.12, 1.225)], paper if x < 0 else cream, 12, (x, -.6)))
    out.append(join('stall', st))

    for k, rgb in enumerate(((.75, .04, .06), (.04, .22, .75), (.80, .80, .82))):
        o = [box('case', (0, 0, .95), (1.02, .72, 1.90), mat(f'case{k}', rgb, .4), .03), box('window', (0, -.365, 1.28), (.86, .03, 1.00), mat('window', (.75, .92, 1), .3), .01), box('slot', (0, -.365, .42), (.60, .03, .22), dark, .01)]
        for row in range(3):
            for i in range(6):
                o.append(box('can', (-.35 + i * .14, -.39, .97 + row * .31), (.07, .02, .16), mat(('red', 'blue', 'green')[(i + row + k) % 3], ((.8, .05, .05), (.05, .2, .8), (.05, .6, .2))[(i + row + k) % 3], .4)))
        out.append(join(f'vending{k}', o))

    steel, tw = mat('steel', (.30, .32, .35), .4, .8), []           # frame over the whole road; the sign is drawn by the game
    W = 7.5
    for s in (1, -1):
        for y in (-.22, .22):
            tw.append(tube((s * W, y, -1), (s * W, y, 8.0), .09, .09, steel, 8))
        for i in range(8):
            tw.append(tube((s * W, -.22 if i % 2 else .22, i), (s * W, .22 if i % 2 else -.22, i + 1), .035, .035, steel, 5))
    for y in (-.22, .22):
        for z in (6.2, 8.0):
            tw.append(tube((-W, y, z), (W, y, z), .07, .07, steel, 8))
    for i in range(15):
        a, b = -W + i, -W + i + 1
        tw.append(tube((a, .22, 6.2 if i % 2 else 8.0), (b, .22, 8.0 if i % 2 else 6.2), .035, .035, steel, 5))
    out.append(join('frame', tw))

    tank = [lathe([(1.2, 1.5), (1.2, 3.4), (.2, 4.1)], wood, 14)] + [tube((x, y, -.2), (x * .9, y * .9, 1.55), .07, .07, metal, 6) for x in (-.85, .85) for y in (-.85, .85)]
    out.append(join('tank', tank))
    export('neon', out)


if __name__ == '__main__':
    {'pass': build_pass, 'neon': build_neon}[what]()
