"""The pines of the mountain road.

  blender -b --factory-startup --python blender/build_scenery.py -- pines assets

Same axes as build_assets.py. They stand on z = 0.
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


def build_pines():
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

    export('pines', out)


if __name__ == '__main__':
    build_pines()
