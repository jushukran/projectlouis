#!/usr/bin/env python3
"""Draws Embody's illustrations (assets/art/*.svg): the leopard cub, her props, the prints and the welcome scene.

usage: python3 scripts/draw-art.py [OUT_DIR]

No SVG arc commands ("A"): some native SVG renderers distort them. Circles and curves only.
Each file has a large width/height because iOS may turn it into a bitmap at that size.
"""
import math, os, random, sys

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'assets', 'art')
os.makedirs(out, exist_ok=True)

INK, DEEP, FOREST, LEAF, LIME = '#0e2a22', '#0a1915', '#1f5a43', '#2a6e4c', '#7fb08f'
PINK, HOT, ROSE, BLUSH = '#a61e5e', '#d23c84', '#f08dbb', '#f9dbe7'
GOLD, SAND, CREAM = '#c99a55', '#ecd3a4', '#fdf6e9'
OCEAN, SKY, FOAM, W = '#1c5c80', '#7cc3e8', '#d6e8f2', '#ffffff'
FUR, CARAMEL, COCOA = '#ebba70', '#c98740', '#3a2018'


def save(name, w, h, body, scale=1):
    with open(f'{out}/{name}.svg', 'w') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w * scale:g}" height="{h * scale:g}" viewBox="0 0 {w} {h}">\n{body}\n</svg>\n')


def line(d, color, w, op=1):
    o = '' if op == 1 else f' opacity="{op}"'
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"{o}/>'


def fill(d, color):
    return f'<path d="{d}" fill="{color}"/>'


def dot(x, y, r, c):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}"/>'


def oval(x, y, rx, ry, c, rot=0):
    t = f' transform="rotate({rot} {x} {y})"' if rot else ''
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{c}"{t}/>'


def rrect(x, y, w, h, r, c):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{c}"/>'


def at(x, y, s, body, rot=0):
    return f'<g transform="translate({x} {y}) rotate({rot}) scale({s})">{body}</g>'


def petals(cx, cy, r, n, color, w=.36):
    return ''.join(f'<ellipse cx="{cx}" cy="{cy - r * .62:.1f}" rx="{r * w:.1f}" ry="{r * .5:.1f}" fill="{color}" transform="rotate({360 / n * i:.0f} {cx} {cy})"/>' for i in range(n))


def flower(x, y, r, color=HOT, inner=BLUSH):
    return petals(x, y, r, 5, color, .46) + petals(x, y, r * .5, 5, inner, .4) + dot(x, y, round(r * .17, 1), GOLD)


# ── Leopard print ──
def smooth(pts, closed=True):
    """A soft closed curve through the middle of each pair of points."""
    mid = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(pts, pts[1:] + pts[:1])]
    d = f'M{mid[-1][0]:.0f} {mid[-1][1]:.0f}'
    for p, m in zip(pts, mid):
        d += f'Q{p[0]:.0f} {p[1]:.0f} {m[0]:.0f} {m[1]:.0f}'
    return d + 'Z'


def rosette(rnd, x, y, r):
    """One coat marking: an uneven ring broken into two to four tapering pieces. Returns (ring path, core path)."""
    rot, squash = rnd.uniform(0, math.pi), rnd.uniform(.66, .92)
    p1, p2 = rnd.uniform(0, 6.3), rnd.uniform(0, 6.3)

    def pt(t, k):
        q = r * k * (1 + .13 * math.sin(2 * t + p1) + .09 * math.sin(3 * t + p2))
        a, b = q * math.cos(t), q * math.sin(t) * squash
        return x + a * math.cos(rot) - b * math.sin(rot), y + a * math.sin(rot) + b * math.cos(rot)

    n = rnd.choice([2, 3, 3, 3, 4])
    cuts = [rnd.uniform(-.25, .25) + 2 * math.pi * i / n for i in range(n)]
    ring = ''
    for i in range(n):
        a = cuts[i] + rnd.uniform(.1, .2)
        b = (cuts[i + 1] if i + 1 < n else cuts[0] + 2 * math.pi) - rnd.uniform(.1, .2)
        thick, lean = rnd.uniform(.4, .56), rnd.uniform(.7, 1.4)
        steps = max(4, round((b - a) * 2.6))
        ts = [a + (b - a) * j / steps for j in range(steps + 1)]
        w = [.16 + thick * math.sin(math.pi * (j / steps) ** lean) ** .7 for j in range(steps + 1)]
        ring += smooth([pt(t, 1 + q * .3) for t, q in zip(ts, w)] + [pt(t, 1 - q * .7) for t, q in reversed(list(zip(ts, w)))])
    return ring, smooth([pt(2 * math.pi * j / 9, .84) for j in range(9)])


def coat(w, h, r, seed, base, core, mark, gap=2.5):
    """Print filling w x h: rosettes packed by random tries, then solid dots in the holes. base None = see-through."""
    rnd = random.Random(seed)
    placed, rings, cores = [], '', ''
    for size, tries in ((1, 2600), (.72, 1800), (.3, 2600)):
        for _ in range(tries):
            q = r * size * rnd.uniform(.86, 1.14)
            x, y = rnd.uniform(-r * .4, w + r * .4), rnd.uniform(-r * .4, h + r * .4)
            if any((x - a) ** 2 + (y - b) ** 2 < (1.16 * (q + c) + gap) ** 2 for a, b, c in placed):
                continue
            placed.append((x, y, q))
            if size > .5:
                a, b = rosette(rnd, x, y, q)
                rings += a
                cores += b
            else:
                e, t = rnd.uniform(.55, .8), rnd.uniform(0, 3.1)
                rings += smooth([(x + q * math.cos(k + t) * (1 if i % 2 else 1.25), y + q * e * math.sin(k + t)) for i, k in enumerate(2 * math.pi * j / 5 for j in range(5))])
    bg = f'<rect width="{w}" height="{h}" fill="{base}"/>' if base else ''
    return bg + (fill(cores, core) if core else '') + fill(rings, mark)


save('print-rose', 400, 400, coat(400, 400, 27, 7, '#f6b9d1', '#e2699f', '#4d0f2f'), 1.5)
save('print-night', 600, 900, coat(600, 900, 40, 5, None, '#1b4a3a', '#071410'), 1)
save('print-soft', 600, 1100, coat(600, 1100, 38, 3, None, '#e2699f', '#9a6a2c'), 1)


# ── Props, 96 x 96, no background. The cub holds them; the small icons put them on a scalloped cookie. ──
def leopard_spot(x, y, s, rot=0, edge=COCOA, core=CARAMEL):
    a, b = rosette(random.Random(round(x * 7 + y * 13 + rot)), 0, 0, 9)
    return at(x, y, s, fill(b, core) + fill(a, edge), rot)


HEART = 'M48 84C20 64 10 50 10 34C10 20 20 12 31 12C39 12 45 16 48 23C51 16 57 12 65 12C76 12 86 20 86 34C86 50 76 64 48 84Z'
PROP = {
    'dumbbell': '<g transform="rotate(-24 48 48)">' + rrect(26, 43, 44, 10, 5, INK) + rrect(14, 24, 16, 48, 8, HOT) + rrect(66, 24, 16, 48, 8, HOT)
                + rrect(6, 34, 10, 28, 5, PINK) + rrect(80, 34, 10, 28, 5, PINK) + rrect(18, 31, 4, 26, 2, BLUSH) + rrect(70, 31, 4, 26, 2, BLUSH) + '</g>',
    'food': fill('M27 48C14 34 30 18 44 26C48 12 68 16 66 31C80 30 80 44 72 48Z', LEAF) + line('M44 44L41 33M60 43L63 33', LIME, 3) + dot(32, 43, 8, HOT) + dot(66, 42, 7, GOLD)
            + oval(49, 42, 9, 10, W) + dot(49, 43, 5, '#f2b43c') + fill('M10 47H86C86 68 72 82 48 82C24 82 10 68 10 47Z', ROSE) + fill(HEART, CREAM).replace('<path', '<path transform="translate(36 54) scale(.25)"'),
    'calendar': rrect(13, 18, 70, 66, 14, W) + fill('M13 40V32C13 24 19 18 27 18H69C77 18 83 24 83 32V40Z', HOT) + rrect(29, 10, 7, 16, 3.5, INK) + rrect(60, 10, 7, 16, 3.5, INK)
                + ''.join(dot(x, y, 4, BLUSH) for x in (27, 41, 55, 69) for y in (52, 68)) + fill(HEART, HOT).replace('<path', '<path transform="translate(40 45) scale(.32)"'),
    'plan': rrect(18, 14, 60, 74, 12, W) + rrect(34, 7, 28, 15, 7, HOT) + ''.join(rrect(44, y, w, 7, 3.5, c) for y, w, c in ((34, 25, ROSE), (50, 25, SAND), (66, 16, ROSE)))
            + ''.join(fill(HEART, HOT).replace('<path', f'<path transform="translate(26 {y}) scale(.13)"') for y in (31, 47, 63)),
    'book': fill('M48 28C38 18 22 16 8 18V74C22 72 38 74 48 84C58 74 74 72 88 74V18C74 16 58 18 48 28Z', HOT) + fill('M48 32C39 24 26 22 14 23V67C26 66 39 68 48 76Z', W)
            + fill('M48 32C57 24 70 22 82 23V67C70 66 57 68 48 76Z', CREAM) + line('M22 35C29 35 35 37 40 40M22 47C29 47 35 49 40 52', ROSE, 4) + fill(HEART, ROSE).replace('<path', '<path transform="translate(54 34) scale(.23)"'),
    'chart': rrect(8, 8, 80, 80, 16, W) + rrect(20, 54, 13, 22, 5, SAND) + rrect(41, 42, 13, 34, 5, ROSE) + rrect(62, 28, 13, 48, 5, HOT) + line('M20 40L40 28L50 31L66 17', INK, 4),
    'trophy': line('M28 24H14C14 42 22 50 34 50M68 24H82C82 42 74 50 62 50', GOLD, 7) + fill('M25 13H71V38C71 54 61 62 48 62C35 62 25 54 25 38Z', '#f0bf5e') + rrect(43, 60, 10, 14, 0, GOLD)
              + rrect(28, 72, 40, 13, 6, PINK) + fill(HEART, W).replace('<path', '<path transform="translate(35 23) scale(.27)"'),
    'target': dot(44, 52, 36, HOT) + dot(44, 52, 26, W) + dot(44, 52, 16, HOT) + dot(44, 52, 6, W) + line('M44 52L74 22', INK, 5) + fill('M68 28V15L79 5V17H91L81 28Z', '#f0bf5e'),
    'chat': fill('M24 14H72C82 14 88 21 88 30V50C88 60 82 66 72 66H48L28 84V66H24C14 66 8 60 8 50V30C8 21 14 14 24 14Z', HOT) + fill(HEART, W).replace('<path', '<path transform="translate(31 23) scale(.36)"'),
    'tape': dot(44, 44, 34, ROSE) + dot(44, 44, 23, W) + dot(44, 44, 10, HOT) + rrect(44, 62, 46, 16, 4, ROSE) + line('M54 63V70M64 63V73M74 63V70M84 63V73', PINK, 3),
    'camera': rrect(8, 28, 80, 54, 14, ROSE) + rrect(32, 16, 32, 18, 8, PINK) + dot(48, 55, 21, W) + dot(48, 55, 14, INK) + dot(43, 50, 5, SKY) + dot(76, 40, 4, W),
    'shoe': fill('M10 34C20 40 30 36 34 24L44 23C48 36 60 46 74 48C84 50 88 57 88 66H10Z', HOT) + fill('M8 63H89C91 74 86 80 78 80H20C11 80 6 74 8 63Z', W) + line('M44 40L53 33M53 47L62 40', W, 5)
            + fill('M10 34C20 40 27 38 32 32L35 52C28 59 18 60 10 57Z', '#edc283') + leopard_spot(17, 47, .62) + leopard_spot(28, 47, .5),
    'glass': dot(40, 40, 30, HOT) + dot(40, 40, 21, FOAM) + line('M64 64L82 82', PINK, 12) + line('M27 38C28 31 33 27 39 27', W, 5),
    'gift': rrect(12, 38, 72, 46, 10, ROSE) + rrect(8, 26, 80, 18, 8, HOT) + rrect(42, 26, 12, 58, 0, W) + line('M48 25C34 26 26 18 31 11C37 5 46 14 48 25C50 14 59 5 65 11C70 18 62 26 48 25', PINK, 6),
    'shop': rrect(16, 38, 64, 46, 8, W) + fill('M20 12H76L88 38C88 45 78 47 74 40C70 47 60 47 56 40C52 47 44 47 40 40C36 47 26 47 22 40C18 47 8 45 8 38Z', HOT)
            + fill('M36 12H48V43C44 45 41 43 40 40L31 40Z', BLUSH) + fill('M62 12H76L88 38C88 45 78 47 74 40Z', BLUSH) + rrect(54, 54, 17, 30, 5, PINK) + rrect(25, 54, 21, 17, 4, SKY),
    'sprout': fill('M22 52H74L68 82C67 86 64 88 60 88H36C32 88 29 86 28 82Z', ROSE) + rrect(17, 46, 62, 12, 6, HOT) + line('M48 46V26', LEAF, 5) + fill('M48 34C32 36 22 26 22 12C38 12 48 20 48 34Z', LIME)
              + fill('M48 28C48 13 58 5 74 5C74 20 64 28 48 28Z', LEAF),
    'mug': line('M70 44C88 40 88 68 69 66', HOT, 8) + fill('M18 34H74V66C74 78 66 86 54 86H38C26 86 18 78 18 66Z', HOT) + fill(HEART, W).replace('<path', '<path transform="translate(31 45) scale(.31)"')
           + line('M36 24C32 18 40 15 36 8M56 24C52 18 60 15 56 8', ROSE, 5),
    'cycle': flower(48, 48, 40),
}


def cookie(body, bg):
    """A scalloped round, like a pressed biscuit."""
    edge = ''.join(dot(round(48 + 37 * math.cos(2 * math.pi * i / 12), 1), round(48 + 37 * math.sin(2 * math.pi * i / 12), 1), 10.5, bg) for i in range(12))
    return edge + dot(48, 48, 38, bg) + at(17, 17, .645, body)


for name, prop, bg in (('icon-cycle', 'cycle', BLUSH), ('icon-dumbbell', 'dumbbell', '#fbe6c4'), ('icon-food', 'food', '#dff0e4'), ('icon-calendar', 'calendar', FOAM)):
    save(name, 96, 96, cookie(PROP[prop], bg), 3)


# ── The cub, 200 x 200. ──
def bow(x, y, s, c=HOT, dark=PINK, rot=18):
    return at(x, y, s, fill('M0 0C-8 -16 -30 -18 -31 -5C-32 8 -14 12 0 0Z', c) + fill('M0 0C8 -16 30 -18 31 -5C32 8 14 12 0 0Z', c) + fill('M-3 3C-9 10 -13 17 -12 25L-5 20L0 26C2 17 2 10 0 3Z', dark)
              + line('M-7 -2C-13 -7 -19 -8 -23 -6M7 -2C13 -7 19 -8 23 -6', dark, 2.5) + oval(0, 0, 7, 7.5, dark), rot)


def head(eyes='open', c_bow=HOT, crown=False):
    b = ''.join(dot(x, 47, 18, FUR) + dot(x, 48, 10, ROSE) for x in (62, 138))
    b += fill('M100 33C134 33 153 54 153 82C153 108 130 121 100 121C70 121 47 108 47 82C47 54 66 33 100 33Z', FUR)
    b += ''.join(oval(x, y, rx, ry, COCOA, r) for x, y, rx, ry, r in ((100, 43, 3.6, 6, 0), (87, 47, 3.2, 5.5, -20), (113, 47, 3.2, 5.5, 20), (100, 57, 2.8, 4.2, 0)))
    b += ''.join(leopard_spot(x, y, .55, r) for x, y, r in ((62, 68, 10), (138, 68, 50))) + ''.join(oval(x, y, 2.6, 4, COCOA, r) for x, y, r in ((53, 84, 10), (147, 84, -10), (57, 97, 30), (143, 97, -30)))
    b += oval(67, 99, 9, 5.5, ROSE) + oval(133, 99, 9, 5.5, ROSE)
    b += oval(91, 101, 14, 11.5, CREAM) + oval(109, 101, 14, 11.5, CREAM) + oval(100, 107, 12, 8, CREAM)
    b += fill('M92 91C95 88 105 88 108 91C109 95 103 98 100 99C97 98 91 95 92 91Z', PINK) + line('M100 99V103M100 103C97 109 90 109 87 105M100 103C103 109 110 109 113 105', COCOA, 2.6)
    for x, s in ((78, -1), (122, 1)):
        kind = eyes if eyes != 'wink' else ('open' if s < 0 else 'closed')
        if kind == 'open':
            b += oval(x, 82, 7.5, 9, COCOA) + dot(x + 2.5, 78.5, 2.9, W) + dot(x - 2.4, 85.5, 1.5, W) + line(f'M{x + s * 6} 76L{x + s * 11} 72M{x + s * 7.5} 80L{x + s * 13} 78', COCOA, 2.6)
        elif kind == 'heart':
            b += at(x - 11, 71, .23, fill(HEART, HOT))
        else:
            b += line(f'M{x - 8} 82C{x - 4} 89 {x + 4} 89 {x + 8} 82', COCOA, 3) + line(f'M{x + s * 7} 84L{x + s * 12} 87M{x + s * 3} 87L{x + s * 6} 92', COCOA, 2.4)
    if crown:
        return b + ''.join(oval(x, y, 9, 4.5, LEAF, r) for x, y, r in ((62, 40, -50), (138, 40, 50), (83, 33, -15), (117, 33, 15))) + flower(72, 38, 12, ROSE, W) + flower(128, 38, 12, ROSE, W) + flower(100, 31, 15)
    return b + bow(134, 38, .82, c_bow, PINK if c_bow == HOT else INK)


def arm(d):
    return line(d, CARAMEL, 19) + line(d, FUR, 16.5)


WAVING_ARM = (arm('M131 128C156 128 172 112 176 92') + dot(177, 88, 10, CREAM) + ''.join(dot(x, y, 2.3, ROSE) for x, y in ((173, 86), (177, 83), (181, 86)))
              + dot(177, 91, 3.3, ROSE))


def cub(pose='hold', eyes='open', prop=None, back='', front='', top=HOT, legs=FOREST, c_bow=HOT, crown=False, size=.66, loose=False):
    """loose leaves the waving arm out: it is its own file, so the app can move it."""
    tail = 'M136 184C176 190 184 158 168 138'
    b = back + line(tail, FUR, 13) + line('M171 146C171 143 170 140 168 138', COCOA, 13) + oval(172, 172, 3, 5, COCOA, 70) + oval(158, 183, 3, 5, COCOA, 100)
    if pose == 'lotus':
        b += fill('M72 112C62 134 62 160 66 180H134C138 160 138 134 128 112Z', FUR) + fill('M69 118C64 132 63 142 63 152H137C137 142 136 132 131 118Z', top)
        b += line('M66 178C52 176 42 182 44 188C62 194 96 192 118 184', legs, 19) + line('M134 178C148 176 158 182 156 188C138 194 104 192 82 184', legs, 19) + oval(122, 187, 9, 7, CREAM) + oval(78, 187, 9, 7, CREAM)
        b += arm('M70 126C52 138 44 154 44 170') + arm('M130 126C148 138 156 154 156 170') + dot(44, 172, 9, CREAM) + dot(156, 172, 9, CREAM)
        return b + head(eyes, c_bow, crown) + front
    b += oval(80, 191, 15, 8, CREAM) + oval(120, 191, 15, 8, CREAM)
    b += fill('M72 112C60 134 58 164 62 190H98L100 178L102 190H138C142 164 140 134 128 112Z', legs) + fill('M72 112C66 124 62 138 61 152H139C138 138 134 124 128 112Z', FUR) + fill('M72 112C67 122 64 131 62 141H138C136 131 133 122 128 112Z', top)
    b += ''.join(oval(x, 147, 2.4, 3.6, COCOA, 20) for x in (70, 130))
    if pose == 'up':
        b += arm('M70 126C44 116 32 82 32 44') + arm('M130 126C156 116 168 82 168 44')
        return b + head(eyes, c_bow, crown) + front + dot(32, 40, 9.5, CREAM) + dot(168, 40, 9.5, CREAM)
    if pose == 'wave':
        b += arm('M70 126C54 138 50 152 56 164') + dot(57, 166, 9, CREAM) + head(eyes, c_bow, crown)
        return b + ('' if loose else WAVING_ARM) + front
    b += head(eyes, c_bow, crown)
    if prop:
        b += at(100 - 48 * size, 156 - 48 * size, size, PROP[prop])
    reach = 48 * size * .84
    l, r = 100 - reach, 100 + reach
    return b + arm(f'M69 127C54 136 50 152 {l - 4:.0f} 160') + arm(f'M131 127C146 136 150 152 {r + 4:.0f} 160') + dot(round(l, 1), 161, 9, CREAM) + dot(round(r, 1), 161, 9, CREAM) + front


def sparkle(x, y, s, c=GOLD):
    return at(x, y, s, fill('M0 -10C1 -3 3 -1 10 0C3 1 1 3 0 10C-1 3 -3 1 -10 0C-3 -1 -1 -3 0 -10Z', c))


barbell = rrect(14, 34, 172, 8, 4, INK) + rrect(12, 14, 13, 48, 6, HOT) + rrect(175, 14, 13, 48, 6, HOT) + rrect(2, 23, 10, 30, 5, PINK) + rrect(188, 23, 10, 30, 5, PINK)
zzz = ''.join(line(f'M{x} {y}H{x + s}L{x} {y + s}H{x + s}', OCEAN, 3.5) for x, y, s in ((166, 62, 9), (180, 42, 12)))
blanket = fill('M64 116C40 134 32 166 36 194H164C168 166 160 134 136 116C120 128 80 128 64 116Z', ROSE) + fill('M64 116C80 128 120 128 136 116L143 124C124 140 76 140 57 124Z', HOT)
blanket += ''.join(at(x, y, .14, fill(HEART, W)) for x, y in ((50, 160), (76, 148), (92, 172), (112, 150), (136, 162), (66, 178), (122, 176))) + oval(88, 134, 9, 8, CREAM) + oval(112, 134, 9, 8, CREAM)

CUBS = {
    'cub-hello': cub('wave', 'wink', loose=True, front=at(16, 60, .2, fill(HEART, HOT)) + at(30, 40, .12, fill(HEART, ROSE))),
    'cub-lift': cub('up', back=barbell, legs=PINK),
    'cub-plan': cub(prop='plan', eyes='wink'),
    'cub-chart': cub(prop='chart', top=OCEAN, front=sparkle(26, 70, 1) + sparkle(180, 96, .8, ROSE)),
    'cub-read': cub(prop='book', eyes='closed', size=.76, top=FOREST, legs=PINK),
    'cub-yoga': cub('lotus', 'closed', front=sparkle(26, 84, .9) + sparkle(176, 90, .9, ROSE) + sparkle(168, 26, .6)),
    'cub-shop': cub(prop='shop', size=.76, top=FOREST, legs=INK),
    'cub-date': cub(prop='calendar'),
    'cub-trophy': cub(prop='trophy', eyes='heart', size=.74, front=sparkle(24, 80, 1) + sparkle(182, 100, .9, ROSE)),
    'cub-target': cub(prop='target', size=.72),
    'cub-chat': cub(prop='chat', eyes='wink', size=.72),
    'cub-tape': cub(prop='tape', size=.68, top=OCEAN),
    'cub-camera': cub(prop='camera', eyes='wink', size=.72),
    'cub-shoe': cub(prop='shoe', size=.76, top=OCEAN),
    'cub-search': cub(prop='glass', size=.72),
    'cub-party': cub(prop='gift', eyes='closed', size=.72, front=''.join(dot(x, y, r, c) for x, y, r, c in ((20, 60, 4, HOT), (34, 36, 3, GOLD), (180, 70, 4, OCEAN), (172, 34, 3, ROSE), (24, 96, 3, LEAF), (186, 104, 3, GOLD)))),
    'cub-crew': at(66, 46, .74, cub('wave', 'open', top=OCEAN, c_bow=OCEAN)) + at(-14, 52, .74, cub('hold', 'closed')),
    'phase-menstrual': cub('hold', 'closed', front=blanket + zzz),
    'phase-follicular': cub(prop='sprout', top=LEAF, legs=PINK, size=.72),
    'phase-ovulatory': cub('up', 'heart', crown=True, front=sparkle(12, 78, .9) + sparkle(188, 78, .9) + sparkle(52, 14, .6, ROSE) + sparkle(150, 12, .7, ROSE)),
    'phase-luteal': cub(prop='mug', eyes='closed', top=GOLD, legs=PINK, size=.7),
}
CUBS['cub-hello-arm'] = WAVING_ARM
for name, body in CUBS.items():
    save(name, 200, 200, body, 2)

save('heart', 96, 96, fill(HEART, HOT), 2)

# Head and paws over an edge: sits on the top border of a card.
save('cub-peek', 200, 130, head('open') + oval(62, 120, 14, 10, CREAM) + oval(138, 120, 14, 10, CREAM) + ''.join(line(f'M{x} 117V123', SAND, 2.4) for x in (57, 66, 134, 143)), 2)


# ── Welcome scene: the cub lifting under a full moon, with the moon's phases. Its foot is Brand.ink, so it runs into
# the page. Phones see a wide crop, desktops a tall one: keep the moon and the cub inside x 260-740. ──
def frond(x, y, length, rot, color, n=10, width=.42):
    b = f'<g transform="translate({x} {y}) rotate({rot})" fill="{color}">' + line(f'M0 0L0 {-length}', color, 6)
    for i in range(1, n + 1):
        t = i / n
        y0 = -length * (.12 + .86 * t)
        l = length * width * math.sin(math.pi * (.18 + .74 * t))
        for s in (-1, 1):
            b += (f'<path d="M0 {y0:.0f}C{s * l * .35:.0f} {y0 - l * .34:.0f} {s * l * .8:.0f} {y0 - l * .22:.0f} {s * l:.0f} {y0 + l * .22:.0f}'
                  f'C{s * l * .72:.0f} {y0 - l * .06:.0f} {s * l * .35:.0f} {y0 - l * .16:.0f} 0 {y0 + length * .03:.0f}Z"/>')
    return b + '</g>'


def moon(x, y, r, side, shade, lit=CREAM, dark='#8a2f5f'):
    """side 1 = lit on the right (waxing), -1 = on the left (waning); shade 0 = half moon, towards 1 = thin crescent."""
    k, e, s = r * .5523, r * shade, side
    return dot(x, y, r, dark) + fill(f'M{x} {y - r}C{x + s * k:.1f} {y - r} {x + s * r} {y - k:.1f} {x + s * r} {y}C{x + s * r} {y + k:.1f} {x + s * k:.1f} {y + r} {x} {y + r}'
                                     f'C{x + s * e * 1.2:.1f} {y + r * .55:.1f} {x + s * e * 1.2:.1f} {y - r * .55:.1f} {x} {y - r}Z', lit)


def cloud(x, y, s, op):
    return f'<g opacity="{op}">' + at(x, y, s, fill('M-70 18C-92 18 -92 -8 -68 -8C-64 -32 -28 -36 -18 -18C-4 -40 38 -34 40 -10C66 -18 84 18 58 18Z', BLUSH)) + '</g>'


random.seed(4)
b = ('<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a1748"/><stop offset="0.36" stop-color="#b8326f"/>'
     '<stop offset="0.62" stop-color="#f08dbb"/><stop offset="0.8" stop-color="#fbd9c0"/></linearGradient></defs><rect width="1000" height="640" fill="url(#s)"/>')
b += '<g opacity="0.16">' + dot(500, 290, 250, CREAM) + '</g><g opacity="0.22">' + dot(500, 290, 210, CREAM) + '</g>' + dot(500, 290, 172, CREAM)
b += ''.join(dot(x, y, r, '#f7e6cf') for x, y, r in ((398, 236, 20), (590, 200, 14), (612, 330, 22), (404, 344, 12)))
for x, y, r, side, shade in ((150, 262, 22, 1, .6), (296, 118, 26, 1, 0), (704, 118, 26, -1, 0), (850, 262, 22, -1, .6)):
    b += moon(x, y, r, side, shade)
b += ''.join(sparkle(random.randint(20, 980), random.randint(16, 120), random.choice([.5, .7, 1]), CREAM) for _ in range(16))
b += cloud(210, 350, 1, .55) + cloud(800, 372, 1.2, .5) + cloud(60, 420, .9, .4)
b += fill('M0 470C140 400 250 430 360 452C470 474 560 430 660 444C780 460 880 410 1000 452V640H0Z', '#c4457f') + fill('M0 510C160 460 300 500 500 506C700 512 840 460 1000 506V640H0Z', FOREST)
b += frond(120, 590, 250, -20, LEAF) + frond(40, 600, 270, 12, '#17473a') + frond(880, 590, 250, 20, LEAF) + frond(960, 600, 270, -12, '#17473a') + frond(262, 610, 150, -30, '#358259') + frond(738, 610, 150, 30, '#358259')
b += fill('M0 588C200 544 330 562 500 566C670 570 820 544 1000 588V640H0Z', INK)
b += oval(500, 574, 120, 11, DEEP)
for x, y, r, c in ((318, 584, 30, HOT), (268, 604, 22, ROSE), (366, 606, 18, ROSE), (682, 584, 30, HOT), (732, 604, 22, ROSE), (634, 606, 18, ROSE), (150, 600, 24, HOT), (850, 600, 24, HOT)):
    b += oval(x - r, y + r * .5, r * .8, r * .32, LEAF, 24) + oval(x + r, y + r * .5, r * .8, r * .32, LEAF, -24) + flower(x, y, r, c, W if c == ROSE else BLUSH)
save('scene', 1000, 640, b, 1.5)
# The cub on her own, in the same frame, so the app can move her over the scene.
save('scene-cub', 1000, 640, at(354, 290, 1.46, CUBS['cub-lift']), 1.5)
