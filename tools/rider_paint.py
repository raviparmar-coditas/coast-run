"""The clothes, faces and hair of our riders, painted over the pictures that come with the VRoid samples."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

KIT = 100                                             # alpha of pixels that take the player's colour
BIG = 4096                                            # masks are drawn this large, then made smaller
GOTHIC, IMPACT = '/System/Library/Fonts/ヒラギノ角ゴシック W8.ttc', '/System/Library/Fonts/Supplemental/Impact.ttf'
rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)


def light(im, low=2, high=98):                        # how bright each pixel is, stretched to 0..1
    a = np.asarray(im.convert('RGB'), float) @ [.3, .59, .11]
    lo, hi = np.percentile(a, [low, high])
    return np.clip((a - lo) / max(hi - lo, 1), 0, 1)


def shade(L, stops):                                  # brightness -> colour. stops: 'dark mid light', spread evenly
    col = [rgb(h) for h in stops.split()]
    at = np.linspace(0, 1, len(col))
    return np.stack([np.interp(L, at, [c[k] for c in col]) for k in range(3)], -1)


def picture(a, alpha=255):
    b = np.full(a.shape[:2], alpha, float) if np.isscalar(alpha) else alpha
    return Image.fromarray(np.dstack([a, b]).clip(0, 255).astype('u1'), 'RGBA')


class Mask:
    """Shapes on a square picture, in 0..1."""
    def __init__(self): self.im = Image.new('L', (BIG, BIG), 0); self.d = ImageDraw.Draw(self.im)
    def s(self, *v): return [x * BIG for x in v]
    def box(self, x0, y0, x1, y1): self.d.rectangle(self.s(x0, y0, x1, y1), fill=255); return self
    def sleeves(self, y0, y1): return self.box(0, y0, .305, y1).box(.695, y0, 1, y1)
    def line(self, pts, w): self.d.line([tuple(self.s(*p)) for p in pts], fill=255, width=int(w * BIG), joint='curve'); return self
    def shape(self, pts): self.d.polygon([tuple(self.s(*p)) for p in pts], fill=255); return self
    def star(self, x, y, r): return self.shape([(x + np.sin(i * np.pi / 5) * r * (.42 if i % 2 else 1), y - np.cos(i * np.pi / 5) * r * (.42 if i % 2 else 1)) for i in range(10)])
    def back(self, sign, y, left=.1005, right=.8995):    # a drawing across the seam in the back: its right half starts at the left edge
        w, h = sign.size
        self.im.paste(255, (int(left * BIG), int(y * BIG)), sign.crop((w // 2, 0, w, h))); self.im.paste(255, (int(right * BIG) - w // 2, int(y * BIG)), sign.crop((0, 0, w // 2, h))); return self
    def at(self, size): return np.asarray(self.im.resize(size, Image.LANCZOS), float) / 255


def sign(size, draw):
    im = Image.new('L', size, 0); draw(ImageDraw.Draw(im)); return im


def round_sign(letter, r=450, size=560):
    def draw(d):
        d.ellipse([10, 10, 2 * r - 10, 2 * r - 10], outline=255, width=44)
        d.text((r, r - 10), letter, font=ImageFont.truetype(GOTHIC, size), fill=255, anchor='mm')
    return sign((2 * r, 2 * r), draw)


def cloth(L, stops, kit=None, prints=(), white='5a5f6c a3a9b6 eef0f4 ffffff', plain=(0, .55, .085, 1)):
    """L: the painted folds, 0..1. kit: Mask of what takes the player's colour. prints: [(Mask, colours)]. plain: a patch of nothing but player's colour."""
    size = L.shape[::-1]
    a = shade(L, stops)
    for m, col in prints:
        M = m.at(size)[..., None]; a = a * (1 - M) + shade(L, col) * M
    kit = kit or Mask()
    M = kit.at(size)
    a = a * (1 - M[..., None]) + shade(L, white) * M[..., None]
    out = np.asarray(picture(a, 255 - (255 - KIT) * M)).copy()
    if plain:
        x0, y0, x1, y1 = (int(v * size[0]) for v in plain); out[y0 + 4:y1, x0:x1] = (255, 255, 255, KIT)
    return Image.fromarray(out, 'RGBA')


def hoodie(v): return np.clip(np.asarray(v.picture('Tops_01', (1024, 1024)).convert('RGB'), float)[..., 0] / 245, 0, 1)     # red: the folds were painted in blue, so they are darkest here


WARM = np.array([1., .90, .82])                       # full sunlight washes the painted skin out
def skin(v, part, size, warm=WARM): return np.asarray(v.picture(part, size).convert('RGB'), float) * warm


def hair(v, part, size, stops, tips=None, start=.45, low=1, high=99.6):
    """tips: colours towards the ends of the strands, which lie at the bottom of the picture."""
    L = light(v.picture(part, size), low, high)
    a = shade(L, stops)
    if tips:
        t = np.clip((np.linspace(0, 1, size[1]) - start) / (.95 - start), 0, 1)[:, None, None]; a = a * (1 - t) + shade(L, tips) * t
    return picture(a)


def eyes(v, iris, line='342c3a', brow=None, white=.6):
    c = rgb(iris)
    e = np.asarray(v.picture('EyeIris', (256, 128)), float)
    V, lo = e[..., :3].max(-1), e[..., :3].min(-1)
    out = {'iris': picture((V / 255)[..., None] ** .9 * c * 1.15 + lo[..., None] * .55, e[..., 3]), 'white': picture(np.asarray(v.picture('EyeWhite', (256, 128)).convert('RGB'), float) * white + 255 * (1 - white) * .96)}
    s = np.asarray(v.picture('EyeHighlight', (256, 64)), float)
    out['shine'] = picture(np.full(s.shape[:2] + (3,), 255.), s[..., 3])
    for name, part, tint in (('line', 'FaceEyeline', rgb(line)), ('lash', 'FaceEyelash', rgb(line)), ('brow', 'FaceBrow', rgb(brow or line))):
        a = np.asarray(v.picture(part, (256, 64)), float)
        out[name] = picture(a[..., :3] / 255 * .5 * tint + tint * .5, a[..., 3])
    return out


def half_mask(face, top, colour, teeth=False, edge=None):
    """A cloth mask over nose and mouth, drawn on the face picture."""
    h = face.shape[0]
    m = Image.new('L', (1024, 1024), 0); d = ImageDraw.Draw(m)
    line = [(0, top - .06), (.16, top - .035), (.32, top + .005), (.42, top - .02), (.5, top - .055), (.58, top - .02), (.68, top + .005), (.84, top - .035), (1, top - .06)]
    d.polygon([(x * 1024, y * 1024) for x, y in line + [(1, 1), (0, 1)]], fill=255)
    M = np.asarray(m.resize((h, h), Image.LANCZOS), float)[..., None] / 255
    y = np.linspace(0, 1, h)[:, None]; fold = .85 + .3 * np.clip(np.sin((y + .10 * np.abs(np.linspace(-1, 1, h))[None]) * 58), 0, 1)
    out = face * (1 - M) + rgb(colour) * fold[..., None] * M
    k = Image.new('L', (1024, 1024), 0); d = ImageDraw.Draw(k)
    if edge: d.line([(x * 1024, y * 1024) for x, y in line], fill=255, width=10, joint='curve')
    if teeth:
        for i in range(-5, 6):                        # a grin of bone
            x, w = 512 + i * 44 * (1 - abs(i) * .03), 19 - abs(i) * .9; mid = 768 - abs(i) ** 1.7 * 3.2
            d.rounded_rectangle([x - w, mid - 44 + abs(i) * 3, x + w, mid - 4], 9, fill=255); d.rounded_rectangle([x - w, mid + 4, x + w, mid + 40 - abs(i) * 3], 9, fill=255)
    K = np.asarray(k.resize((h, h), Image.LANCZOS), float)[..., None] / 255
    return out * (1 - K) + rgb(edge or 'e9e4d4') * K


# ---------------------------------------------------------------- one after the other
def ren(v, at):
    kit = Mask().box(.235, 0, .765, .30).box(.325, .30, .675, .425).box(.333, .425, .3585, .635).box(.6415, .425, .667, .635)     # hood, its lining, cords
    kit.sleeves(.392, .484).sleeves(.272, .289).sleeves(.299, .329).box(.09, .905, .91, 1).back(round_sign('風'), .60)              # cuffs, stripes, hem, 'wind'
    return {'top': cloth(hoodie(v['M']), '0b0f1a 141b2c 26314a 35435f', kit), 'face': picture(skin(v['M'], 'Face_00_SKIN', at['face'])), 'skin': picture(skin(v['M'], 'Body_00_SKIN', at['skin'])),
            'pants': picture(shade(light(v['M'].picture('Bottoms_01', at['pants']), 6, 99.5), '474c58 767c89 a9aeb9 d9dce3')), 'shoes': picture(shade(light(v['M'].picture('Shoes_01', at['shoes']), 1, 99.5), '6d7480 c9cdd5 e6e8ec ffffff')),
            'hair': hair(v['M'], 'HAIR', at['hair'], '7f8ca6 b3bed1 dde4ef ffffff'), **eyes(v['M'], '35d6bd', brow='768096')}


def riko(v, at):
    kit = Mask().box(.235, 0, .765, .30).box(.325, .30, .675, .425).box(.333, .425, .3585, .635).box(.6415, .425, .667, .635)
    kit.sleeves(0, .392).box(.09, .905, .91, .925).box(.09, .94, .91, .957).star(.585, .60, .034)                               # sleeves, lines in the hem, a star on the heart
    def name(d):
        d.text((560, 0), 'RIKO', font=ImageFont.truetype(IMPACT, 270), fill=255, anchor='mt'); d.text((560, 300), '07', font=ImageFont.truetype(IMPACT, 640), fill=255, anchor='mt')
    kit.back(sign((1120, 860), name), .585)
    v_line = Mask()
    for x in np.linspace(.12, .88, 24): v_line.line([(x, .47), (x, .905)], .0016)                                              # pinstripes
    legs = skin(v['HF'], 'Body_00_SKIN', at['skin'])
    h, w = legs.shape[:2]
    L = .75 + .25 * light(Image.fromarray(legs.clip(0, 255).astype('u1')))[..., None]
    for x0, x1 in ((0, .235), (.765, 1)):
        a, b = int(x0 * w), int(x1 * w)
        legs[int(.49 * h):, a:b] = (rgb('2b2438') * L * 1.05)[int(.49 * h):, a:b]                                                 # leggings
        for y in (.915, .945): legs[int(y * h):int((y + .015) * h), a:b] = rgb('ff5b95')
    return {'top': cloth(hoodie(v['M']), '6f7694 b9bfd2 f1f1f6 ffffff', kit, [(v_line, '6a5f86 a89cc0 d2c6e2 dcd2ea')]), 'face': picture(skin(v['HF'], 'Face_00_SKIN', at['face'])), 'skin': picture(legs),
            'pants': cloth(light(v['M'].picture('Bottoms_01', at['pants']), 6, 99.5), '19162a 2a2542 40395f 5a5280', Mask().box(.235, .1, .262, 1).box(.738, .1, .765, 1), plain=None), 'shoes': cloth(light(v['HF'].picture('Shoes_01', at['shoes'])), '9a9fb0 dcdde6 f4f4f8 ffffff', Mask().box(0, .92, 1, 1), plain=None),
            'hair': hair(v['HF'], 'HAIR_01', at['hair'], 'b0416f e56a9d ff9cc0 ffd9e6', 'd8487f ff7fae ffc0d8 ffffff'), 'hair2': picture(np.full(at['hair2'][::-1] + (3,), 255.) * rgb('ff9cc0') / 255), **eyes(v['HF'], 'ff4f93', '4a2438', 'b0416f')}


def spark(v, at):
    # the vest: rib and neckline in the player's colour, 'thunder' on the back, a bolt over the heart
    t = v['Fu'].picture('Tops_01', (1024, 1024)); a = np.asarray(t.convert('RGB'), float) @ [.3, .59, .11]
    L = np.clip((a - 22) / 62, 0, 1)
    kit = Mask().box(.06, .90, .94, 1).back(round_sign('雷'), .50, .0695, .9305)
    kit.line([(.395, .36), (.41, .43), (.435, .47), (.5, .53), (.565, .47), (.59, .43), (.605, .36)], .022)
    kit.shape([(.66, .60), (.60, .71), (.635, .71), (.615, .80), (.69, .68), (.65, .68), (.685, .60)])
    body = skin(v['M'], 'Body_00_SKIN', at['skin']); h, w = body.shape[:2]
    P = picture(body); px = np.asarray(P).copy()
    for x0, x1 in ((0, .235), (.765, 1)):                                                                                       # wristbands
        a_, b_ = int(x0 * w), int(x1 * w); px[int(.385 * h):int(.47 * h), a_:b_] = (255, 255, 255, KIT); px[int(.41 * h):int(.42 * h), a_:b_] = (*rgb('23304f').astype(int), 255); px[int(.437 * h):int(.447 * h), a_:b_] = (*rgb('23304f').astype(int), 255)
    return {'top': cloth(L, '6b1512 a8241c d93a2a f0604a', kit, plain=(0, .45, .06, .9)), 'face': picture(skin(v['Fu'], 'Face_00_SKIN', at['face'])), 'skin': Image.fromarray(px, 'RGBA'),
            'pants': cloth(light(v['M'].picture('Bottoms_01', at['pants']), 6, 99.5), '565266 9d98a6 d9d4d6 f7f3ee', Mask().box(.0, .925, 1, .965), plain=None), 'shoes': picture(shade(light(v['M'].picture('Shoes_01', at['shoes']), 1, 99.5), '101a38 1f3a86 3560c8 5f8df0')),
            'hair': hair(v['M'], 'HAIR', at['hair'], '16308c 2a5ce0 5aa0ff b9e4ff'), **eyes(v['Fu'], '3f8dff', '1b2348', '1c3a9a')}


def kage(v, at):
    kit = Mask().sleeves(.392, .484).box(.09, .905, .91, .93).back(round_sign('影', 330, 410), .60)
    straps = Mask().line([(.36, .47), (.66, .90)], .020).line([(.64, .47), (.34, .90)], .020).box(.09, .85, .91, .885)
    wraps = Mask()
    for y in (.262, .286, .310, .334, .358, .382): wraps.sleeves(y, y + .017)
    buckle = Mask().box(.488, .668, .512, .700)
    body = skin(v['M'], 'Body_00_SKIN', at['skin']); h, w = body.shape[:2]
    body[:int(.60 * h), int(.24 * w):int(.76 * w)] = rgb('15161f')   # undershirt up the neck
    hands = skin(v['M'], 'Body_00_SKIN', at['skin'])
    for x0, x1 in ((.30, .425), (.575, .70)): a, b = int(x0 * w), int(x1 * w); body[:int(.21 * h), a:b] = hands[:int(.21 * h), a:b] * .16 + rgb('181922') * .6          # gloves on the palms
    legs = Mask()
    for i in range(7): y = .66 + i * .046; legs.box(0, y, 1, y + .034)
    return {'top': cloth(hoodie(v['M']), '05060a 0e0f17 1c1e2b 30334a', kit, [(wraps, '3a3c48 6d707e a2a5b0 c8cad2'), (straps, '1c1614 382c28 5a4840 7a6458'), (buckle, '3c404a 6a6f7a 8f95a0 b4bac4')]),
            'face': picture(half_mask(skin(v['Fu'], 'Face_00_SKIN', at['face']), .665, '1a1b27', edge='3a3d55')), 'skin': picture(body),
            'pants': cloth(light(v['M'].picture('Bottoms_01', at['pants']), 6, 99.5), '07080d 12131c 23253a 383b52', Mask().box(.235, .1, .25, .64).box(.75, .1, .765, .64), [(legs, '3a3c48 6d707e a2a5b0 c8cad2')], plain=None), 'shoes': picture(shade(light(v['M'].picture('Shoes_01', at['shoes']), 1, 99.5), '08090e 15161f 262838 4a4d62')),
            'hair': hair(v['Fu'], 'HAIR_01', at['hair'], '1a1030 35205e 5a3a96 9a78d8', low=20), 'hair2': hair(v['Fu'], 'HAIR_02', at['hair2'], '120a22 22143e 3a2466 5a3a96'), **eyes(v['Fu'], 'ff3b52', '1c1424', '2c1c4c')}


def volt(v, at):
    """Dark suit -> white armour, turquoise -> the player's colour, light lines stay light."""
    def armour(im, bare=None):
        a = np.asarray(im, float); c = a[..., :3]; V, lo = c.max(-1), c.min(-1); S = (V - lo) / np.maximum(V, 1)
        out = shade(np.clip(V / 110, 0, 1) * .55 + .45, '8b93a3 c4cad4 eef1f6 ffffff'); alpha = np.full(V.shape, 255.)
        teal = np.clip((c[..., 1] - c[..., 0] * 1.25 - 70) / 20, 0, 1); lines = np.clip((c[..., 0] + c[..., 1] - 370) / 60, 0, 1)
        out = out * (1 - teal[..., None]) + shade(np.clip(V / 235, 0, 1), '8a8f9a d8dbe0 ffffff') * teal[..., None]; alpha -= (255 - KIT) * teal * (1 - lines)
        out = out * (1 - lines[..., None]) + rgb('8ff6ff') * lines[..., None]
        flesh = np.clip((c[..., 0] - c[..., 2] - 6) / 14, 0, 1) * (V > 150)
        if bare: out = out * (1 - flesh[..., None]) + rgb(bare) * (.7 + .3 * V / 255)[..., None] * flesh[..., None]; alpha = alpha * (1 - flesh) + 255 * flesh
        return out, np.where(a[..., 3] < 128, 0, alpha)
    top, ta = armour(v['Vi'].picture('Tops_01', at['top'])); body, ba = armour(v['Vi'].picture('Body_00', at['skin']), '2c3344'); shoes, sa = armour(v['Vi'].picture('Shoes_01', at['shoes']))
    h, w = body.shape[:2]
    def dark(y0, y1, x0, x1):                                                                                                   # shorts, down over the thighs
        a = slice(int(y0 * h), int(y1 * h)), slice(int(x0 * w), int(x1 * w)); body[a] = rgb('1d2433') * (.8 + .4 * light(v['Vi'].picture('Body_00', at['skin']))[a][..., None]); ba[a] = 255
    def band(y0, y1, x0, x1): a = slice(int(y0 * h), int(y1 * h)), slice(int(x0 * w), int(x1 * w)); body[a] = 255; ba[a] = KIT
    dark(.415, .66, .235, .765)
    for x0, x1 in ((0, .236), (.764, 1)): dark(.49, .66, x0, x1); band(.655, .675, x0, x1); band(.83, .85, x0, x1); band(.865, .872, x0, x1)
    neck = skin(v['Vi'], 'Body_00_SKIN', at['skin']); a, b = int(.44 * w), int(.56 * w); body[:int(.13 * h), a:b] = neck[:int(.13 * h), a:b]
    h2 = np.asarray(v['Vi'].picture('HAIR_03', at['hair2']).convert('RGB'), float).max(-1)[..., None] / 255; h2 = np.clip((h2 - .62) * 4, 0, 1); antenna = rgb('20283a') * (1 - h2) + rgb('8ff6ff') * h2
    f = skin(v['Vi'], 'Face_00_SKIN', at['face'])
    return {'top': picture(top, ta), 'skin': picture(body, ba), 'shoes': picture(shoes, np.where(sa == 0, 255, sa)), 'face': picture(f),
            'hair': hair(v['Vi'], 'HAIR_01', at['hair'], '1c9fb4 3fd0de 86f0f4 e2ffff', low=0), 'hair2': picture(antenna), **eyes(v['Vi'], '38e8ff', '1b3a4c', '2aa0b4')}


def bones(v, at):
    kit = Mask().box(0, 0, 1, 1)
    bone = Mask()
    bone.line([(.5, .51), (.5, .77)], .016)                                                                                     # the ribs in front
    for i in range(5):
        y, w = .535 + i * .048, .098 - abs(i - 1.6) * .013
        for s in (-1, 1): bone.line([(.5 + s * (.012 + w * t), y + .030 * np.sin(t * 2.5) - .012 * t) for t in np.linspace(0, 1, 14)], .0155)
    for s in (-1, 1): bone.line([(.5 + s * .012, .515), (.5 + s * .115, .495)], .015)
    def skull(d):
        d.ellipse([110, 20, 790, 640], fill=255); d.rounded_rectangle([250, 480, 650, 820], 70, fill=255)
        for x in (300, 600): d.ellipse([x - 105, 290, x + 105, 500], fill=0)
        d.polygon([(450, 500), (405, 590), (495, 590)], fill=0)
        for x in (330, 410, 490, 570): d.line([(x, 660), (x, 820)], fill=0, width=20)
        d.line([(250, 735), (650, 735)], fill=0, width=16)
    bone.back(sign((900, 840), skull), .575)
    for y in (.27, .315, .36): bone.sleeves(y, y + .020)
    dark = Mask().sleeves(.392, .484).box(.09, .905, .91, 1)
    body = skin(v['Sh'], 'Body_00_SKIN', at['skin']); h, w = body.shape[:2]
    body[:int(.60 * h), int(.235 * w):int(.765 * w)] = rgb('14121c')     # undershirt up the neck
    for x0, x1 in ((.30, .425), (.575, .70)): a, b = int(x0 * w), int(x1 * w); body[:int(.21 * h), a:b] = skin(v['Sh'], 'Body_00_SKIN', at['skin'])[:int(.21 * h), a:b]
    for x0, x1 in ((0, .235), (.765, 1)):                                                                                       # striped stockings
        a, b = int(x0 * w), int(x1 * w)
        for y in range(int(.49 * h), h): body[y, a:b] = rgb('e9e4d4') if int((y / h - .49) / .032) % 2 else rgb('1b1826')
    body[int(.575 * h):int(.79 * h), int(.235 * w):int(.765 * w)] = rgb('1b1826')                                                # socks
    out = cloth(hoodie(v['M']), '1c1826 2a2438 463c5c 5e5278', kit, plain=None)
    a = np.asarray(out, float); L = hoodie(v['M']); px = a[..., :3]; al = a[..., 3]
    for m, col in ((dark, '0c0a12 171421 2a2539 3d3650'), (bone, '8f8a7c c9c3b0 efead9 fffdf2')):
        M = m.at((1024, 1024)); px = px * (1 - M[..., None]) + shade(L, col) * M[..., None]; al = al * (1 - M) + 255 * M
    return {'top': picture(px, al), 'face': picture(half_mask(skin(v['Sh'], 'Face_00_SKIN', at['face'], [1., .93, .88]), .69, '14121c', teeth=True)), 'skin': picture(body),
            'pants': picture(shade(light(v['M'].picture('Bottoms_01', at['pants']), 6, 99.5), '0a0910 16141f 292539 3d3752')), 'shoes': picture(shade(light(v['Sh'].picture('Shoes_01', at['shoes']), 1, 99), '0c0a12 1b1826 34304a 5c5678')),
            'hair': hair(v['Sh'], 'HAIR_01', at['hair'], '8c98a4 c3cdd4 eaf0f2 ffffff', '2f9f62 5fd890 a8f8c4 e8fff0', .50), 'hair2': picture(np.zeros(at['hair2'][::-1] + (3,)) + rgb('46ff8a')), **eyes(v['Sh'], '4dff8e', '1c2a24', '7c8a92')}
