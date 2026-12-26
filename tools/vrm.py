"""Reads characters made in VRoid Studio (.vrm files), and tailors pieces of one to the body of another."""
import io, json, math, struct
import numpy as np
from PIL import Image

TYPES = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
TURN = np.array([-1., 1., -1.])                       # VRM 0 looks along -Z, we look along +Z
NEXT = {'UpperArm': 'LowerArm', 'LowerArm': 'Hand', 'UpperLeg': 'LowerLeg', 'LowerLeg': 'Foot'}


def spin(axis, degrees):
    a, (x, y, z) = math.radians(degrees), axis
    K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + math.sin(a) * K + (1 - math.cos(a)) * K @ K


class Piece:
    """Some triangles of a character, standing with arms out. W: how much each point follows each human bone."""
    def __init__(self, P, N, UV, W, F, tag=None):
        self.P, self.N, self.UV, self.W, self.F = P, N, UV, W, F
        self.tag = np.zeros(len(P), int) if tag is None else tag          # which strand or group a point came from

    def tidy(self):
        used, F = np.unique(self.F, return_inverse=True)
        return Piece(self.P[used], self.N[used], self.UV[used], self.W[used], F.reshape(-1, 3), self.tag[used])

    def only(self, triangles):
        return Piece(self.P, self.N, self.UV, self.W, self.F[triangles], self.tag).tidy()

    def islands(self):                                # number of the island each point is in, biggest first
        own = np.arange(len(self.P))
        while True:
            low = own[self.F].min(1)
            new = own.copy()
            for k in range(3): np.minimum.at(new, self.F[:, k], low)
            new = new[new]
            if (new == own).all(): break
            own = new
        names, count = np.unique(own, return_counts=True)
        rank = {n: i for i, n in enumerate(names[np.argsort(-count)])}
        return np.array([rank[x] for x in own])

    def clip(self, height):                           # keeps what is above zero, cutting triangles in two
        P, N, UV, W, tag = (list(x) for x in (self.P, self.N, self.UV, self.W, self.tag))
        h, F, cuts = height, [], {}

        def cut(a, b):
            if (b, a) in cuts: return cuts[b, a]
            if (a, b) not in cuts:
                t = h[a] / (h[a] - h[b])
                for L in (P, N, UV, W): L.append(L[a] * (1 - t) + L[b] * t)
                tag.append(tag[a]); cuts[a, b] = len(P) - 1
            return cuts[a, b]
        for tri in self.F:
            loop = []
            for a, b in zip(tri, np.roll(tri, -1)):
                if h[a] >= 0: loop.append(a)
                if (h[a] >= 0) != (h[b] >= 0): loop.append(cut(a, b))
            for i in range(1, len(loop) - 1): F.append([loop[0], loop[i], loop[i + 1]])
        return Piece(np.array(P), np.array(N), np.array(UV), np.array(W), np.array(F, int), np.array(tag)).tidy()

    def fewer(self, triangles):                       # simplifies; keeps the outline and the picture in place
        import ctypes as c
        from meshoptimizer import simplifier as mo
        z, p = c.c_size_t, c.c_void_p                 # the package forgets to say what the function takes
        mo.lib.meshopt_simplifyWithAttributes.argtypes = [p, p, z, p, z, z, p, z, p, z, p, z, c.c_float, c.c_uint, p]; mo.lib.meshopt_simplifyWithAttributes.restype = z
        if len(self.F) <= triangles: return self
        out = np.zeros(self.F.size, 'u4')
        look = np.column_stack([self.UV * .4, self.N * .35]).astype('f4')
        n = mo.simplify_with_attributes(out, self.F.astype('u4').reshape(-1), self.P.astype('f4'), look, np.ones(5, 'f4'), target_index_count=triangles * 3, target_error=1.)
        return Piece(self.P, self.N, self.UV, self.W, out[:n].reshape(-1, 3).astype(int), self.tag).tidy()

    @staticmethod
    def join(list_):
        at = np.cumsum([0] + [len(p.P) for p in list_])
        return Piece(*(np.concatenate([getattr(p, k) for p in list_]) for k in ('P', 'N', 'UV', 'W')), np.concatenate([p.F + o for p, o in zip(list_, at)]), np.concatenate([p.tag for p in list_]))


class Vrm:
    def __init__(self, path):
        b = open(path, 'rb').read()
        n = struct.unpack('<I', b[12:16])[0]
        self.j, self.b = json.loads(b[20:20 + n]), b[28 + n:]
        vrm = self.j['extensions']['VRM']
        assert vrm['meta']['licenseName'] == 'CC0', f"{path}: licence is {vrm['meta']['licenseName']}, not CC0"
        nodes = self.j['nodes']
        up = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
        human = {h['node']: h['bone'] for h in vrm['humanoid']['humanBones']}
        where = {}

        def at(i):                                    # these files carry no rotations, only offsets
            if i not in where: where[i] = (at(up[i]) if i in up else np.zeros(3)) + np.array(nodes[i].get('translation', [0, 0, 0]), float)
            return where[i]

        def bone(i): return human[i] if i in human else bone(up[i]) if i in up else 'hips'
        self.home = {name: at(i) * TURN for i, name in human.items()}
        self.names = [bone(i) for i in range(len(nodes))]
        self.up = {name: bone(up[i]) if i in up else None for i, name in human.items()}; self.up['hips'] = None

    def read(self, i):
        a = self.j['accessors'][i]
        v = self.j['bufferViews'][a['bufferView']]
        d, c = np.dtype(TYPES[a['componentType']]), WIDE[a['type']]
        at, step = v.get('byteOffset', 0) + a.get('byteOffset', 0), v.get('byteStride') or d.itemsize * c
        r = np.ndarray((a['count'], c), d, self.b, at, (step, d.itemsize)).astype(float)
        return r / np.iinfo(d).max if a.get('normalized') else r

    def picture(self, part, size=None):
        m = next(m for m in self.j['materials'] if part in m['name'])
        v = self.j['bufferViews'][self.j['images'][self.j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]['bufferView']]
        o = v.get('byteOffset', 0)
        im = Image.open(io.BytesIO(self.b[o:o + v['byteLength']])).convert('RGBA')
        return im.resize(size, Image.LANCZOS) if size else im

    def piece(self, part, bones):
        """Everything painted with a material. bones: the order of the columns of W."""
        out, k = [], 0
        for mi, me in enumerate(self.j['meshes']):
            joints = next((self.j['skins'][n['skin']]['joints'] for n in self.j['nodes'] if n.get('mesh') == mi and 'skin' in n), None)
            for p in me['primitives']:
                if part not in self.j['materials'][p['material']]['name']: continue
                A = p['attributes']
                F = self.read(p['indices'])[:, 0].astype(int)
                used, F = np.unique(F, return_inverse=True)
                P, N, UV, J, w = (self.read(A[x])[used] for x in ('POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'))
                W, J, k = np.zeros((len(P), len(bones))), J.astype(int), k + 1
                col = np.array([bones.index(self.names[j]) for j in joints])
                for c in range(4): np.add.at(W, (np.arange(len(P)), col[J[:, c]]), w[:, c])
                loose = 'HairJoint' in self.j['nodes'][joints[J[0, w[0].argmax()]]].get('name', '')
                out.append(Piece(P * TURN, N * TURN, UV, W / W.sum(1, keepdims=True), F.reshape(-1, 3), np.full(len(P), -k if loose else k)))   # negative: a strand on its own bones
        return Piece.join(out)

    def fit(self, piece, body, bones, girth=1., legs=None):
        """Tailors a piece of this character to another body: bone by bone, longer or shorter, wider or narrower."""
        if body is self and girth == 1: return piece
        A, B, Q = self.home, body.home, np.zeros_like(piece.P)
        tall = (B['neck'][1] - B['hips'][1]) / (A['neck'][1] - A['hips'][1])
        for i, name in enumerate(bones):
            w = piece.W[:, i:i + 1]
            if not w.any(): continue
            side = 'left' if name.startswith('left') else 'right'
            bit = name[len(side):] if name.startswith(side) else name
            g = legs if legs and 'Leg' in bit else girth
            S = np.array([g, tall, g])
            if bit in NEXT:
                a, b = (np.linalg.norm(H[side + NEXT[bit]] - H[name]) for H in (A, B))
                S = np.array([b / a, g, g]) if 'Arm' in bit else np.array([g, b / a, g])
            elif bit in ('Hand', 'Foot', 'Toes', 'head') or bit.endswith(('Proximal', 'Intermediate', 'Distal')): S = np.ones(3)
            Q += w * (B[name] + S * (piece.P - A[name]))
        return Piece(Q, piece.N, piece.UV, piece.W, piece.F, piece.tag)
