#!/usr/bin/env python3
"""Draws Embody's illustrations: the Muse (faceless, layered paper), her props, the animals, the cycle phases and the icons.

usage: python3 scripts/draw-art.py OUT_DIR && node scripts/render-art.mjs OUT_DIR

The paper shadows are SVG/CSS filters, which native SVG renderers ignore, so the app ships WebP pictures made from
these files (render-art.mjs), not the SVGs. The body map's shapes are written to src/components/body-paths.ts.
"""
import json, math, os, random, re, sys

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')

# Wine, terracotta, clay, cream and gold: keep in step with src/constants/theme.ts.
WINE, TERRA, CLAY, SUN, SAND, CREAM = '#5c1226', '#b9573f', '#e0a06a', '#e7b85c', '#c98a5a', '#f1e0c6'
SKIN, SKIN_SHADE, FACE_LIT, FACE_SHADE, LIPS = '#cf946c', '#b57a50', '#d59c74', '#c4875f', '#99303f'
HAIR, HAIR_MID, HAIR_LIT = '#241310', '#3a2019', '#573226'
LEGGING, LEGGING_LIT, TOP, TOP_LIT, GOLD = '#2a1215', '#43201f', '#8f3230', '#b04a3a', '#dfae56'
# Props.
INK, DEEP, LEAF, LIME = '#2a1215', '#1c0c0e', '#5f6b4c', '#93a07a'
PINK, HOT, ROSE, BLUSH = '#5c1226', '#99303f', '#d9b27c', '#f0dfc4'
OCEAN, SKY, FOAM, W, COCOA, CARAMEL = '#4f6679', '#a9bcc6', '#e3e6e4', '#fffaf3', '#24140f', '#a8692c'


def f1(v):
    return f'{v:.1f}'.rstrip('0').rstrip('.')


def fill(d, c, x=''):
    return f'<path d="{d}" fill="{c}" {x}/>'


def line(d, c, w, op=1):
    return f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" opacity="{op}"/>'


def dot(x, y, r, c):
    return f'<circle cx="{f1(x)}" cy="{f1(y)}" r="{f1(r)}" fill="{c}"/>'


def oval(x, y, rx, ry, c, rot=0):
    return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{c}" transform="rotate({rot} {x} {y})"/>'


def rrect(x, y, w, h, r, c):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{c}"/>'


def at(x, y, s, body, rot=0, ox=0, oy=0):
    return f'<g transform="translate({x} {y}) rotate({rot}) scale({s}) translate({-ox} {-oy})">{body}</g>'


def paper(body, drop=4, blur=4, a=.36):
    """A sheet of paper lying on what is below it."""
    return f'<g style="filter:drop-shadow(0 {drop}px {blur}px rgba(40,10,10,{a}))">{body}</g>'


def save(name, w, h, body, box=None):
    with open(f'{out}/{name}.svg', 'w') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box or f"0 0 {w} {h}"}" width="{w}" height="{h}">{body}</svg>')


# ── Props, 96 x 96 ──
STAR = 'M48 6C52 35 61 44 90 48C61 52 52 61 48 90C44 61 35 52 6 48C35 44 44 35 48 6Z'
PROP = {
    'dumbbell': '<g transform="rotate(-24 48 48)">' + rrect(26, 43, 44, 10, 5, INK) + rrect(14, 24, 16, 48, 8, HOT) + rrect(66, 24, 16, 48, 8, HOT)
                + rrect(6, 34, 10, 28, 5, PINK) + rrect(80, 34, 10, 28, 5, PINK) + rrect(18, 31, 4, 26, 2, BLUSH) + rrect(70, 31, 4, 26, 2, BLUSH) + '</g>',
    'food': fill('M27 48C14 34 30 18 44 26C48 12 68 16 66 31C80 30 80 44 72 48Z', LEAF) + line('M44 44L41 33M60 43L63 33', LIME, 3) + dot(32, 43, 8, HOT) + dot(66, 42, 7, GOLD)
            + oval(49, 42, 9, 10, W) + dot(49, 43, 5, '#f2b43c') + fill('M10 47H86C86 68 72 82 48 82C24 82 10 68 10 47Z', ROSE) + fill(STAR, CREAM).replace('<path', '<path transform="translate(36 54) scale(.25)"'),
    'calendar': rrect(13, 18, 70, 66, 14, W) + fill('M13 40V32C13 24 19 18 27 18H69C77 18 83 24 83 32V40Z', HOT) + rrect(29, 10, 7, 16, 3.5, INK) + rrect(60, 10, 7, 16, 3.5, INK)
                + ''.join(dot(x, y, 4, BLUSH) for x in (27, 41, 55, 69) for y in (52, 68)) + fill(STAR, HOT).replace('<path', '<path transform="translate(40 45) scale(.32)"'),
    'plan': rrect(18, 14, 60, 74, 12, W) + rrect(34, 7, 28, 15, 7, HOT) + ''.join(rrect(44, y, w, 7, 3.5, c) for y, w, c in ((34, 25, ROSE), (50, 25, SAND), (66, 16, ROSE)))
            + ''.join(fill(STAR, HOT).replace('<path', f'<path transform="translate(26 {y}) scale(.13)"') for y in (31, 47, 63)),
    'book': fill('M48 28C38 18 22 16 8 18V74C22 72 38 74 48 84C58 74 74 72 88 74V18C74 16 58 18 48 28Z', HOT) + fill('M48 32C39 24 26 22 14 23V67C26 66 39 68 48 76Z', W)
            + fill('M48 32C57 24 70 22 82 23V67C70 66 57 68 48 76Z', CREAM) + line('M22 35C29 35 35 37 40 40M22 47C29 47 35 49 40 52', ROSE, 4) + fill(STAR, ROSE).replace('<path', '<path transform="translate(54 34) scale(.23)"'),
    'chart': rrect(8, 8, 80, 80, 16, W) + rrect(20, 54, 13, 22, 5, SAND) + rrect(41, 42, 13, 34, 5, ROSE) + rrect(62, 28, 13, 48, 5, HOT) + line('M20 40L40 28L50 31L66 17', INK, 4),
    'trophy': line('M28 24H14C14 42 22 50 34 50M68 24H82C82 42 74 50 62 50', GOLD, 7) + fill('M25 13H71V38C71 54 61 62 48 62C35 62 25 54 25 38Z', '#f0bf5e') + rrect(43, 60, 10, 14, 0, GOLD)
              + rrect(28, 72, 40, 13, 6, PINK) + fill(STAR, W).replace('<path', '<path transform="translate(35 23) scale(.27)"'),
    'target': dot(44, 52, 36, HOT) + dot(44, 52, 26, W) + dot(44, 52, 16, HOT) + dot(44, 52, 6, W) + line('M44 52L74 22', INK, 5) + fill('M68 28V15L79 5V17H91L81 28Z', '#f0bf5e'),
    'chat': fill('M24 14H72C82 14 88 21 88 30V50C88 60 82 66 72 66H48L28 84V66H24C14 66 8 60 8 50V30C8 21 14 14 24 14Z', HOT) + fill(STAR, W).replace('<path', '<path transform="translate(31 23) scale(.36)"'),
    'tape': dot(44, 44, 34, ROSE) + dot(44, 44, 23, W) + dot(44, 44, 10, HOT) + rrect(44, 62, 46, 16, 4, ROSE) + line('M54 63V70M64 63V73M74 63V70M84 63V73', PINK, 3),
    'camera': rrect(8, 28, 80, 54, 14, ROSE) + rrect(32, 16, 32, 18, 8, PINK) + dot(48, 55, 21, W) + dot(48, 55, 14, INK) + dot(43, 50, 5, SKY) + dot(76, 40, 4, W),
    'shoe': fill('M10 34C20 40 30 36 34 24L44 23C48 36 60 46 74 48C84 50 88 57 88 66H10Z', HOT) + fill('M8 63H89C91 74 86 80 78 80H20C11 80 6 74 8 63Z', W) + line('M44 40L53 33M53 47L62 40', W, 5)
            + fill('M10 34C20 40 27 38 32 32L35 52C28 59 18 60 10 57Z', '#edc283') + '',
    'glass': dot(40, 40, 30, HOT) + dot(40, 40, 21, FOAM) + line('M64 64L82 82', PINK, 12) + line('M27 38C28 31 33 27 39 27', W, 5),
    'gift': rrect(12, 38, 72, 46, 10, ROSE) + rrect(8, 26, 80, 18, 8, HOT) + rrect(42, 26, 12, 58, 0, W) + line('M48 25C34 26 26 18 31 11C37 5 46 14 48 25C50 14 59 5 65 11C70 18 62 26 48 25', PINK, 6),
    'shop': rrect(16, 38, 64, 46, 8, W) + fill('M20 12H76L88 38C88 45 78 47 74 40C70 47 60 47 56 40C52 47 44 47 40 40C36 47 26 47 22 40C18 47 8 45 8 38Z', HOT)
            + fill('M36 12H48V43C44 45 41 43 40 40L31 40Z', BLUSH) + fill('M62 12H76L88 38C88 45 78 47 74 40Z', BLUSH) + rrect(54, 54, 17, 30, 5, PINK) + rrect(25, 54, 21, 17, 4, SKY),
    'sprout': fill('M22 52H74L68 82C67 86 64 88 60 88H36C32 88 29 86 28 82Z', ROSE) + rrect(17, 46, 62, 12, 6, HOT) + line('M48 46V26', LEAF, 5) + fill('M48 34C32 36 22 26 22 12C38 12 48 20 48 34Z', LIME)
              + fill('M48 28C48 13 58 5 74 5C74 20 64 28 48 28Z', LEAF),
    'mug': line('M70 44C88 40 88 68 69 66', HOT, 8) + fill('M18 34H74V66C74 78 66 86 54 86H38C26 86 18 78 18 66Z', HOT) + fill(STAR, W).replace('<path', '<path transform="translate(31 45) scale(.31)"')
           + line('M36 24C32 18 40 15 36 8M56 24C52 18 60 15 56 8', ROSE, 5),
    'cycle': dot(48, 48, 36, GOLD) + fill('M48 12C28 12 12 28 12 48C12 68 28 84 48 84C36 74 31 62 31 48C31 34 36 22 48 12Z', PINK) + ''.join(dot(x, y, r, '#b98546') for x, y, r in ((62, 36, 5), (54, 60, 7), (70, 56, 3.5))),
}




# ── The Muse. The head is drawn 400 wide around (200, 200); the figure stands about 390 tall around x = 200. ──
FACE = 'M200 96C247 96 268 132 266 180C265 212 256 246 238 272C226 290 213 299 200 299C187 299 174 290 162 272C144 246 135 212 134 180C132 132 153 96 200 96Z'
MOUTH = 'M174 261C183 252 193 249 200 254C207 249 217 252 226 261C218 278 209 284 200 284C191 284 182 278 174 261Z'
CAP = 'M126 196C112 126 146 80 200 80C254 80 288 126 274 196C270 160 248 132 200 102C152 132 130 160 126 196Z'
PROFILE = ('M150 104C138 122 134 140 135 156C136 164 132 172 126 182C120 192 112 201 111 206C111 211 118 213 125 214C124 219 119 222 117 227C116 231 121 233 125 235'
           'C120 238 118 243 121 248C124 252 129 254 129 259C126 266 126 276 132 284C140 294 160 291 184 282L226 284C250 250 262 180 214 92C190 82 164 88 150 104Z')


def cloud(cx, cy, rx, ry, seed, n, r, c):
    """A scalloped mass of curls."""
    rnd, b = random.Random(seed), f'<ellipse cx="{cx}" cy="{cy}" rx="{f1(rx)}" ry="{f1(ry)}" fill="{c}"/>'
    for i in range(n):
        t, q, k = 2 * math.pi * i / n, r * rnd.uniform(.72, 1.12), rnd.uniform(.92, 1.03)
        b += dot(cx + rx * k * math.cos(t), cy + ry * k * math.sin(t), q, c)
    return b


def curls(c, seed, k=1):
    return cloud(116, 284, 50 * k, 66 * k, seed + 3, 18, 22, c) + cloud(284, 284, 50 * k, 66 * k, seed + 4, 18, 22, c) + cloud(200, 186, 130 * k, 122 * k, seed, 32, 27, c)


def fringe(c):
    return cloud(200, 92, 64, 16, 5, 18, 17, c) + cloud(133, 142, 11, 38, 8, 11, 12, c) + cloud(268, 140, 11, 38, 9, 11, 12, c)


def earring(x, y, s=1, rot=0, w=4.4):
    petal = 'M0 0C-9 9 -11 24 0 32C11 24 9 9 0 0Z'
    return at(x, y, s, ''.join(f'<g transform="rotate({a}) scale({k})">{line(petal, GOLD, w)}</g>' for a, k in ((0, 1.12), (62, .95), (-62, .95), (130, .6), (-130, .6))) + dot(0, 0, 4, GOLD), rot)


def head(look='curls', ear=1.35):
    face = paper(fill(FACE, FACE_LIT), 6, 6) + fill('M216 98C224 150 206 190 222 226C230 250 214 270 208 297C226 290 250 250 262 200C268 150 250 104 216 98Z', FACE_SHADE) + fill(MOUTH, LIPS) + line('M177 262C190 266 210 266 223 262', PINK, 1.6)
    if look == 'bun':
        return paper(dot(200, 54, 42, HAIR_MID), 6, 6) + face + paper(fill(CAP, HAIR), 5, 5) + ''.join(f'<circle cx="{x}" cy="240" r="12" fill="none" stroke="{GOLD}" stroke-width="7"/>' for x in (128, 272))
    return (paper(curls(HAIR, 11), 8, 8) + paper(curls(HAIR_MID, 21, .88), 6, 6) + paper(curls(HAIR_LIT, 31, .74), 6, 6) + face + paper(fringe(HAIR), 5, 5)
            + paper(earring(124, 250, ear, 8) + earring(276, 250, ear, -8), 2, 2))


def side_head():
    """Looking left; drawn around (190, 200)."""
    b = paper(cloud(262, 186, 92, 112, 21, 24, 28, HAIR) + dot(286, 300, 44, HAIR) + dot(246, 318, 34, HAIR), 7, 7) + paper(fill(PROFILE, FACE_LIT), 5, 5)
    b += fill('M184 282C150 290 140 270 150 254C176 262 186 226 176 196C170 170 190 130 214 92C262 180 250 250 226 284Z', FACE_SHADE)
    b += fill('M125 213C123 219 119 222 116 227C115 231 121 233 125 235C120 238 117 243 121 249C128 247 138 240 144 233C138 224 131 217 125 213Z', LIPS)
    return b + paper(cloud(266, 190, 72, 96, 23, 20, 24, HAIR_LIT) + dot(276, 292, 30, HAIR_LIT), 5, 5) + paper(cloud(194, 94, 46, 16, 24, 11, 17, HAIR), 4, 4) + paper(earring(196, 258, 1.4), 2, 2)


def limb(pts, widths, n=9):
    """A smooth tapering shape along a line of joints."""
    p, c = [pts[0], *pts, pts[-1]], []
    for i in range(1, len(p) - 2):
        a, b, d, e = p[i - 1:i + 3]
        for k in range(n + (i == len(p) - 3)):
            t = k / n
            x, y = (.5 * (2 * b[q] + (d[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * d[q] - e[q]) * t * t + (3 * b[q] - a[q] - 3 * d[q] + e[q]) * t ** 3) for q in (0, 1))
            u = t * t * (3 - 2 * t)
            c.append((x, y, (widths[i - 1] * (1 - u) + widths[i] * u) / 2))
    left, right = [], []
    for i, (x, y, w) in enumerate(c):
        a, b = c[max(0, i - 1)], c[min(len(c) - 1, i + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        m = math.hypot(dx, dy) or 1
        left.append((x - dy / m * w, y + dx / m * w))
        right.append((x + dy / m * w, y - dx / m * w))

    def cap(p, q):
        dx, dy = p[0] - q[0], p[1] - q[1]
        m = math.hypot(dx, dy) or 1
        return p[0] + dx / m * p[2] * .9, p[1] + dy / m * p[2] * .9

    o = [*left, cap(c[-1], c[-2]), *right[::-1], cap(c[0], c[1])]
    mid = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) for a, b in zip(o, o[1:] + o[:1])]
    return f'M{f1(mid[-1][0])} {f1(mid[-1][1])}' + ''.join(f'Q{f1(a[0])} {f1(a[1])} {f1(m[0])} {f1(m[1])}' for a, m in zip(o, mid)) + 'Z'


clips = 0


def piece(d, lit, shade, dx=9, dy=2):
    """A cut-out lit from the left: the same shape, moved, is its shadow side."""
    global clips
    clips += 1
    return paper(f'<clipPath id="p{clips}"><path d="{d}"/></clipPath>{fill(d, lit)}<g clip-path="url(#p{clips})">{fill(d, shade, f"""transform="translate({dx} {dy})" """)}</g>', 2.5, 2.5, .3)


def hand(x, y, rot, s=.95, flip=1):
    b = fill('M-4.5 -3C-6 4 -5 12 -2.5 17C-1 20 2 20 3 16C5 10 5.5 3 4.5 -3Z', SKIN) + fill('M4 0C8 3 9 8 8 12C6 12 4 8 3 6Z', SKIN) + line('M-.8 9L-.3 17', SKIN_SHADE, .9)
    return f'<g transform="translate({x} {y}) rotate({rot}) scale({s * flip} {s})">{b}</g>'


def arm(*pts, dx=9, dy=2):
    return piece(limb(pts, [22, 17, 15, 10] if len(pts) == 4 else [22, 17, 16, 14, 10]), SKIN, SKIN_SHADE, dx, dy)


def leg(*pts, w=(44, 38, 25, 24, 13)):
    return piece(limb(pts, w[:len(pts)]), LEGGING_LIT, LEGGING, 8)


def shoe(x, y, f=1):
    return f'<g transform="translate({x} {y}) scale({f} 1)">{fill("M-7 -8C-7 0 -8 6 -8 10H18C19 4 10 2 6 -8Z", W)}{line("M-8 10.5H18.5", GOLD, 2.6)}</g>'


def hips():
    return piece('M174 189H226C231 201 242 208 242 228C242 244 228 250 200 250C172 250 158 244 158 228C158 208 169 201 174 189Z', LEGGING_LIT, LEGGING, 24) + line('M174 190H226', GOLD, 2.6)


def body(top=None):
    lit, shade = top or (TOP_LIT, TOP)
    b = piece(limb([(200, 84), (200, 110)], [17, 21]), SKIN, SKIN_SHADE, 7)
    b += piece('M165 112C176 106 190 106 200 106C210 106 224 106 235 112C243 118 240 130 235 142C234 156 226 168 224 182L226 189H174L176 182C174 168 166 156 165 142C160 130 157 118 165 112Z', SKIN, SKIN_SHADE, 26)
    b += piece('M172 113C176 128 186 138 200 138C214 138 224 128 228 113L237 117C241 128 238 134 235 142C234 156 227 166 225 176H175C173 166 166 156 165 142C162 134 159 128 163 117Z', lit, shade, 20)
    return b + line('M172 113C176 128 186 138 200 138C214 138 224 128 228 113', GOLD, 1.3) + line('M175 176H225', GOLD, 1.8) + line('M187 108C190 118 196 123 200 125C204 123 210 118 213 108', GOLD, 1.2) + sparkle(200, 128, .35)


def sparkle(x, y, s, c=GOLD):
    return at(x, y, s, fill('M0 -10C1 -3 3 -1 10 0C3 1 1 3 0 10C-1 3 -3 1 -10 0C-3 -1 -1 -3 0 -10Z', c))


def disc(extra='', hills=True):
    b = paper(dot(200, 240, 200, WINE), 4, 5) + paper(dot(200, 240, 176, TERRA)) + paper(dot(200, 240, 150, CLAY)) + extra
    if hills:
        b += ('<clipPath id="ground"><circle cx="200" cy="240" r="200"/></clipPath><g clip-path="url(#ground)">' + paper(fill('M-10 352C80 316 170 330 240 346C310 360 360 340 420 322V460H-10Z', SAND), -3)
              + paper(fill('M-10 392C100 362 240 388 420 366V460H-10Z', CREAM), -3) + '</g>')
    return b


FULL = '-12 20 424 424'
FRONT_HEAD = lambda look='curls', y=66, rot=-4: at(200, y, .27, head(look), rot, 200, 200)
MOON = paper(dot(200, 190, 108, '#efd49a')) + dot(238, 150, 11, '#e2c27f') + dot(142, 226, 15, '#e2c27f')


def hello():
    b = leg((220, 226), (232, 290), (236, 322), (240, 360), (246, 412)) + leg((181, 226), (182, 290), (184, 322), (182, 360), (184, 412)) + shoe(246, 416) + shoe(184, 416, -1) + hips()
    b += arm((229, 120), (262, 146), (278, 120), (286, 84)) + hand(287, 82, 188) + line('M280 90L292 92', GOLD, 3)
    return b + body() + arm((170, 120), (142, 152), (134, 176), (150, 194), (168, 204)) + hand(168, 204, -62, .8) + FRONT_HEAD()


def raised(bar):
    """Both arms up: under a barbell, or open to the sun."""
    b = leg((221, 232), (240, 290), (246, 322), (248, 360), (252, 412)) + leg((179, 232), (160, 290), (154, 322), (152, 360), (148, 412)) + shoe(252, 416) + shoe(148, 416, -1) + hips()
    if not bar:
        return (b + body() + arm((170, 120), (134, 112), (112, 84), (100, 52)) + arm((230, 120), (266, 112), (288, 84), (300, 52)) + hand(99, 52, 166) + hand(301, 52, -166, .95, -1)
                + line('M97 62L108 58M292 58L303 62', GOLD, 3) + FRONT_HEAD(y=70, rot=0))
    b += line('M52 66H348', '#cbb9a4', 5) + ''.join(rrect(x, 66 - h, w, 2 * h, 3, c) for x, w, h, c in ((62, 12, 36, LEGGING), (326, 12, 36, LEGGING), (77, 7, 26, GOLD), (316, 7, 26, GOLD)))
    b += body() + arm((170, 120), (140, 112), (130, 92), (132, 68)) + arm((230, 120), (260, 112), (270, 92), (268, 68))
    return b + ''.join(rrect(x - 8, 56, 16, 20, 5, SKIN) + line(f'M{x - 3} 60V72M{x + 2} 60V72', SKIN_SHADE, .9) for x in (132, 268)) + at(200, 88, .255, head('bun'), 0, 200, 200)


def seated():
    w = (46, 42, 34, 26, 15)
    b = leg((222, 226), (286, 244), (302, 266), (256, 280), (196, 284), w=w) + leg((178, 226), (114, 244), (98, 266), (144, 282), (206, 290), w=w) + hand(206, 290, -84, 1) + hand(192, 284, 84, 1, -1) + hips() + body()
    b += arm((170, 120), (146, 164), (126, 204), (112, 240)) + arm((230, 120), (254, 164), (274, 204), (288, 240)) + hand(111, 242, 28) + hand(289, 242, -28, .95, -1) + line('M108 234L118 238M282 238L292 234', GOLD, 3)
    return f'<g transform="translate(0 118)">{b}{at(200, 62, .27, side_head(), 0, 190, 200)}</g>'


def warrior():
    b = leg((224, 250), (290, 318), (312, 344), (330, 372), (352, 410)) + shoe(352, 414) + leg((178, 250), (120, 272), (92, 290), (94, 340), (90, 412), w=(46, 42, 32, 25, 13)) + shoe(90, 416, -1)
    up = hips() + arm((230, 120), (276, 122), (312, 120), (346, 118), dx=0, dy=9) + hand(346, 118, -92, .95, -1) + body() + arm((170, 120), (124, 122), (88, 120), (54, 118), dx=0, dy=9) + hand(54, 118, 92)
    up += line('M60 112V124M340 112V124', GOLD, 3) + at(200, 62, .27, side_head(), 0, 190, 200)
    return at(200, 418, .9, b + f'<g transform="translate(0 26)">{up}</g>', 0, 200, 420)


def close(prop, look='curls', top=None, size=.66, front='', k=1.75, x=200, robe=False):
    """Waist up, holding something; her head may rise above the disc but nothing falls below it."""
    b = leg((221, 226), (232, 290), (236, 330)) + leg((179, 226), (168, 290), (164, 330)) + hips() + body(top)
    if robe:
        b += paper(fill('M182 108C150 118 132 160 128 262H272C268 160 250 118 218 108C214 130 208 146 200 156C192 146 186 130 182 108Z', WINE), 3, 3) + line('M182 108C186 132 192 148 200 158C208 148 214 132 218 108', GOLD, 1.6)
        b += hand(188, 176, -60, 1) + hand(212, 176, 60, 1, -1)
    else:
        b += paper(at(200, 200, size, PROP[prop], 0, 48, 48), 3, 3)
        r = 48 * size * .86
        b += arm((170, 120), (146, 162), (150, 192), (200 - r, 206)) + arm((230, 120), (254, 162), (250, 192), (200 + r, 206)) + hand(198 - r, 206, -80, .85) + hand(202 + r, 206, 80, .85, -1)
    b += FRONT_HEAD(look, 70, 0 if look == 'bun' else -3)
    return f'<g clip-path="url(#bust)">{at(x, 262, k, b, 0, 200, 146)}</g>' + front


BUST = '<clipPath id="bust"><path d="M-12 0H412V240H400C400 350 310 440 200 440C90 440 0 350 0 240H-12Z"/></clipPath>'
KNIT, NIGHT, SAGE = ('#f5ead9', '#dfceb2'), ('#4a1f27', '#2f1118'), ('#7d8a63', '#5f6b4c')
crescent = at(318, 86, .62, paper(fill('M58 8C32 10 14 30 14 52C14 76 34 92 56 92C70 92 82 86 90 74C60 82 38 60 44 36C46 24 51 15 58 8Z', SUN)), 0, 48, 48)


def scene(figure, extra='', hills=True):
    return BUST + disc(extra, hills) + figure


def friend(x, look, k):
    """Another woman of the team: her own skin and hair."""
    g = globals()
    keep = {n: g[n] for n in ('SKIN', 'SKIN_SHADE', 'FACE_LIT', 'FACE_SHADE', 'HAIR', 'HAIR_MID')}
    g.update(SKIN='#8a5333', SKIN_SHADE='#6d3e25', FACE_LIT='#925a38', FACE_SHADE='#774628', HAIR='#17100e', HAIR_MID='#2a1c17')
    b = close('plan', look, KNIT, k=k, x=x)
    g.update(keep)
    return b


ART = {
    'muse-hello': scene(hello()),
    'muse-lift': scene(raised(True)),
    'muse-strong': scene(warrior()),
    'muse-yoga': scene(seated(), MOON),
    'muse-plan': scene(close('plan', 'bun', KNIT)),
    'muse-chart': scene(close('chart', 'bun')),
    'muse-read': scene(close('book', top=KNIT, size=.74)),
    'muse-shop': scene(close('shop', top=NIGHT, size=.74)),
    'muse-date': scene(close('calendar', top=SAGE)),
    'muse-trophy': scene(close('trophy', size=.72, front=sparkle(60, 120, 1.6) + sparkle(346, 150, 1.2))),
    'muse-target': scene(close('target', 'bun', NIGHT)),
    'muse-chat': scene(close('chat', top=KNIT)),
    'muse-tape': scene(close('tape', 'bun')),
    'muse-camera': scene(close('camera', top=NIGHT)),
    'muse-shoe': scene(close('shoe', 'bun', SAGE, .74)),
    'muse-search': scene(close('glass', top=KNIT)),
    'muse-party': scene(close('gift', top=NIGHT, front=''.join(sparkle(x, y, s, c) for x, y, s, c in ((60, 130, 1.5, GOLD), (98, 84, .9, CREAM), (340, 120, 1.4, GOLD), (322, 170, .8, CREAM))))),
    'muse-crew': scene(friend(282, 'bun', 1.3) + close('chat', k=1.3, x=128)),
    'phase-menstrual': scene(close(None, robe=True, front=crescent), hills=False),
    'phase-follicular': scene(close('sprout', top=SAGE)),
    'phase-ovulatory': scene(raised(False), paper(dot(200, 190, 116, SUN))),
    'phase-luteal': scene(close('mug', 'bun', KNIT)),
}
for name, b in ART.items():
    save(name, 424, 424, b, FULL)

for name, prop in (('icon-cycle', 'cycle'), ('icon-dumbbell', 'dumbbell'), ('icon-food', 'food'), ('icon-calendar', 'calendar')):
    save(name, 96, 96, dot(48, 48, 47, GOLD) + dot(48, 48, 45, BLUSH) + at(19, 19, .604, paper(PROP[prop], 2, 2, .25)))
save('spark', 96, 96, fill(STAR, GOLD))

# Head and hands over an edge: sits on the top border of a card.
save('muse-peek', 400, 260, at(200, 150, .84, head(ear=1.05), 0, 200, 200) + paper(oval(44, 252, 30, 19, SKIN) + oval(356, 252, 30, 19, SKIN), 2, 3) + ''.join(line(f'M{x} 246V262', SKIN_SHADE, 3) for x in (34, 46, 346, 358)))


# ── The welcome portrait and the dark hills behind the sign-in title ──
def branch(x, y, rot, s):
    b = ''.join(fill(f'M0 {-10 - i * 26}C{d * 24} {-22 - i * 26} {d * 42} {-46 - i * 26} {d * 46} {-70 - i * 26}C{d * 18} {-62 - i * 26} {d * 2} {-42 - i * 26} 0 {-10 - i * 26}Z', '#4c5a40') for i in range(4) for d in (-1, 1))
    return paper(at(x, y, s, b + line('M0 6V-150', '#4c5a40', 5), rot), 3, 3)


def arch(x, top, c):
    r = 200 - x
    return paper(fill(f'M{x} 500V{top + r}C{x} {top + r * .45:.0f} {200 - r * .55:.0f} {top} 200 {top}C{200 + r * .55:.0f} {top} {400 - x} {top + r * .45:.0f} {400 - x} {top + r}V500Z', c), 5, 6)


b = f'<rect width="400" height="480" fill="#f1e4d2"/>' + arch(36, 40, WINE) + arch(60, 68, TERRA) + arch(84, 96, CLAY) + paper(dot(334, 78, 32, SUN))
b += paper(curls(HAIR, 11)) + paper(curls(HAIR_MID, 21, .88)) + paper(curls(HAIR_LIT, 31, .74)) + branch(18, 478, 8, 1.05) + branch(384, 478, -10, .9)
b += paper(fill('M168 262C170 308 164 324 130 338C92 352 66 372 56 490H344C334 372 308 352 270 338C236 324 230 308 232 262Z', SKIN)) + fill('M168 288C182 312 218 312 232 288V312C214 336 186 336 168 312Z', SKIN_SHADE)
b += paper(fill('M88 490C96 430 112 396 134 372C160 402 240 402 266 372C288 396 304 430 312 490Z', '#f5ead9'))
face = paper(fill(FACE, FACE_LIT), 5, 5) + f'<clipPath id="face"><path d="{FACE}"/></clipPath><g clip-path="url(#face)">{fill("M216 90C224 150 206 190 222 226C230 250 214 270 208 300H290V90Z", FACE_SHADE)}</g>'
face += paper(fill(MOUTH, LIPS), 2, 2) + line('M176 261.5C190 266 210 266 224 261.5', PINK, 1.8) + paper(fringe(HAIR)) + paper(earring(124, 250, 1.05, 8) + earring(276, 250, 1.05, -8), 2, 2)
b += f'<g transform="rotate(-4 200 230)">{face}</g>' + line('M166 328C176 356 190 370 200 376C210 370 224 356 234 328', GOLD, 2) + sparkle(200, 383, .9)
save('welcome', 400, 480, b)
save('hills', 800, 420, f'<rect width="800" height="420" fill="{INK}"/>' + paper(dot(620, 120, 62, '#6d3a2c')) + paper(fill('M0 210C140 150 280 190 420 220C560 250 680 190 800 160V420H0Z', '#3d171c'), -4, 6) + paper(fill('M0 290C160 240 330 300 480 290C620 280 710 250 800 240V420H0Z', '#4f1a20'), -4, 6)
     + paper(fill('M0 360C200 320 420 370 800 320V420H0Z', '#5c1226'), -4, 6))


# ── Animals: the avatars clients pick and the milestone pictures. Heads on a disc, 400 wide around (200, 200). ──
def half(d, c):
    """The shaded right side of a head. One per shape in a picture: the id comes from the shape."""
    k = 'h' + str(sum(map(ord, d)))
    return f'<clipPath id="{k}"><path d="{d}"/></clipPath><g clip-path="url(#{k})"><path d="M214 40C236 140 226 240 208 340H420V40Z" fill="{c}"/></g>'


def sym(b): return b+f'<g transform="translate(400 0) scale(-1 1)">{b}</g>'
def eyes(y,dx,r=11,c=INK,lid=None):
    e=dot(200-dx,y,r,c)+dot(200-dx+3,y-4,r*.3,CREAM)+dot(200+dx,y,r,c)+dot(200+dx+3,y-4,r*.3,CREAM)
    return e
def bg(a,b,c): return dot(200,200,190,a)+paper(dot(200,206,158,b),5,6)+paper(dot(200,216,122,c),5,6)
def nose(y,w=20,c=INK): return fill(f'M{200-w} {y}Q200 {y-9} {200+w} {y}Q{200+w*.5} {y+w*.9} 200 {y+w}Q{200-w*.5} {y+w*.9} {200-w} {y}Z',c)
def smile(y,w=24,c=INK): return line(f'M200 {y-14}V{y}M{200-w} {y+2}Q{200-w*.5} {y+15} 200 {y}Q{200+w*.5} {y+15} {200+w} {y+2}',c,5)
def cat(base,shade,light,ear=58):
    return paper(sym(dot(112,122,ear*.72,shade)+dot(114,126,ear*.42,light)),5,5)
def neck(c,d): return '<clipPath id="disc"><circle cx="200" cy="200" r="190"/></clipPath><g clip-path="url(#disc)">'+paper(fill('M128 260C120 320 96 352 60 396H340C304 352 280 320 272 260Z',c),5,6)+fill('M200 300C240 300 264 280 272 262C280 320 304 352 340 396H236C216 360 204 330 200 300Z',d)+'</g>'
FACEC='M200 84C268 84 304 132 302 192C300 256 262 312 200 314C138 312 100 256 98 192C96 132 132 84 200 84Z'
def cheetah():
    b,s,l='#dfa45a','#c98945','#f6e4c4'
    o=bg(WINE,TERRA,SUN)+neck(b,s)+cat(b,s,'#6b3a22',52)+paper(fill(FACEC,b),6,6)+half(FACEC,s)
    for x,y,r in((200,106,8),(172,118,8),(228,118,8),(150,140,7),(250,140,7),(186,138,7),(214,138,7),(200,160,6),(122,172,7),(278,172,7),(118,204,7),(282,204,7),(128,236,6),(272,236,6),(140,350,9),(176,340,8),(222,346,9),(260,352,9)): o+=dot(x,y,r,'#4a2417')
    o+=paper(fill('M200 214C246 214 256 244 250 268C242 298 222 306 200 306C178 306 158 298 150 268C144 244 154 214 200 214Z',l),3,3)
    o+=sym(line('M166 206C160 232 162 252 150 276',INK,9)+oval(156,192,25,17,l,-8))+eyes(192,43,12)+nose(236,21)+smile(272)
    return o
def lioness():
    b,s,l='#c98a4e','#ad7038','#f1dcb8'
    o=bg('#7a2a1e','#c98a5a',CREAM)+neck(b,s)+cat(b,s,'#8a5228',60)+paper(fill(FACEC,b),6,6)+half(FACEC,s)
    o+=fill('M182 96H218L226 220H174Z','#d9a066')+paper(fill('M200 220C250 220 262 250 254 274C244 304 222 308 200 308C178 308 156 304 146 274C138 250 150 220 200 220Z',l),3,3)
    o+=sym(oval(152,188,26,14,l,12)+line('M126 168Q148 158 172 172','#7a4a22',6))+eyes(188,46,11)+nose(236,24,'#4a2417')+smile(276,28)+sym(dot(166,272,3,INK)+dot(158,260,3,INK))
    return o
def elephant():
    b,s,l='#8b97a0','#6f7c87','#d9a79a'
    ear='M150 110C96 66 34 92 30 168C28 232 62 284 108 270C138 260 150 220 150 180Z'
    o=bg('#3c4c59','#a9bcc6','#f1e0c6')+neck(b,s)+paper(sym(fill(ear,s)),6,6)+sym(at(0,0,1,fill('M136 128C98 98 54 118 52 172C52 214 74 246 104 238C126 230 136 206 136 180Z',l)))
    f='M200 82C254 82 284 122 280 176C276 226 246 248 200 250C154 248 124 226 120 176C116 122 146 82 200 82Z'
    o+=paper(sym(fill('M160 232C150 262 146 282 158 300C166 292 176 262 178 240Z',CREAM)),3,3)+paper(fill(f,b),6,6)+half(f,s)
    t='M168 186C166 250 170 300 186 330C200 352 236 350 246 326C250 312 236 304 228 314C222 322 214 318 214 304C218 262 232 230 232 186Z'
    o+=paper(fill(t,'#97a3ab'),4,4)+''.join(line(f'M{174+i*2} {222+i*24}Q200 {230+i*24} {226-i*3} {222+i*24}',s,4) for i in range(4))
    return o+eyes(172,48,10)+sym(line('M132 148Q150 138 168 150','#4f5b65',6))
def owl():
    b,s,l='#7c4a34','#5e3425','#e3bf90'
    f='M200 92C276 60 306 110 304 190C304 280 262 344 200 346C138 344 96 280 96 190C94 110 124 60 200 92Z'
    o=bg('#2f3f4c','#4f6679','#e7b85c')+paper(fill(f,b),6,6)+half(f,s)+paper(sym(fill('M108 206C84 250 100 318 150 338C136 290 128 250 108 206Z',s)),4,4)
    for r in range(3):
        for i in range(4-r%2): o+=fill(f'M{158+i*24+(r%2)*12} {268+r*20}q12 18 24 0Z',l)
    o+=paper(sym(dot(154,184,50,l)),4,4)+sym(dot(154,184,34,CREAM))+dot(156,184,20,INK)+dot(244,184,20,INK)+dot(163,176,6,W)+dot(251,176,6,W)
    return o+paper(fill('M200 192L220 222L200 250L180 222Z',SUN),3,3)+sym(line('M112 128Q150 122 186 152','#3f2017',10))
def turtle():
    b,s,l='#8da06e','#6d8052','#d7dcae'
    sh='M200 106C288 106 336 176 338 262H62C64 176 112 106 200 106Z'
    o=bg('#39492f','#93a07a','#f1e0c6')+paper(sym(oval(108,276,40,24,s,18)),4,4)+paper(fill(sh,'#7a4a2c'),6,6)+half(sh,'#5f371f')
    o+=''.join(paper(fill(d,c),2,2) for d,c in(('M166 122L234 122L254 162L200 192L146 162Z','#b87b45'),('M132 142L142 172L190 204L176 250H92C92 200 108 164 132 142Z','#a86b38'),('M268 142L258 172L210 204L224 250H308C308 200 292 164 268 142Z','#96592c')))
    o+=paper(rrect(56,248,288,24,12,'#d9a45c'),3,3); h='M200 198C246 198 262 230 260 264C258 304 232 324 200 324C168 324 142 304 140 264C138 230 154 198 200 198Z'
    return o+paper(fill(h,b),6,6)+half(h,s)+eyes(252,32,11)+line('M176 290Q200 308 224 290',INK,5)+dot(192,274,3,INK)+dot(208,274,3,INK)+sym(oval(158,282,11,7,'#c9896a'))
def dolphin():
    b,s,l='#4f7386','#3a5a6c','#e3ebe8'
    d='M70 262C78 172 148 108 232 118C270 122 296 140 312 166C334 172 352 182 356 194C350 206 322 210 296 208C262 214 232 222 206 246C172 278 150 306 146 338C124 326 96 330 74 344C82 316 82 292 70 262Z'
    o=bg('#22455a','#a9bcc6','#e7b85c')+paper(fill('M170 124C172 88 192 66 224 58C220 84 226 104 246 122Z',s),4,4)+paper(fill(d,b),6,6)
    o+=fill('M300 208C262 214 232 222 206 246C172 278 150 306 146 338C140 334 132 332 124 331C124 286 158 236 208 214C240 200 280 200 300 208Z',l)
    o+=line('M352 194C326 200 300 196 282 188',INK,4)+dot(262,168,9,INK)+dot(265,165,3,W)+paper(fill('M186 226C178 262 154 286 124 292C128 262 142 236 164 218Z',s),4,4)
    o+=''.join(paper(line(f'M{20+i*4} {332+i*18}Q80 {312+i*18} 140 {332+i*18}T260 {332+i*18}T380 {332+i*18}',c,16),3,3) for i,c in((0,'#6f97a8'),(1,'#a9c4cd')))
    return f'<clipPath id="disc"><circle cx="200" cy="200" r="190"/></clipPath><g clip-path="url(#disc)">{o}</g>'
def hare():
    b,s,l='#b98d6b','#9b7050','#f1dfc8'
    f='M200 154C254 154 280 196 276 242C272 292 240 322 200 324C160 322 128 292 124 242C120 196 146 154 200 154Z'
    o=bg('#8f3230','#d9b27c','#5f6b4c')+neck(b,s)+paper(sym(fill('M178 172C140 140 122 84 136 38C172 58 194 112 194 168Z',b)),5,5)+sym(fill('M176 154C152 126 142 92 146 62C168 84 182 118 184 154Z','#dba394'))
    o+=paper(fill(f,b),6,6)+half(f,s)+paper(fill('M200 236C240 236 248 262 242 284C234 308 218 314 200 314C182 314 166 308 158 284C152 262 160 236 200 236Z',l),3,3)
    return o+eyes(222,44,12)+nose(254,13,'#8f3230')+smile(284,18)+sym(line('M160 272L112 264M160 282L114 288',CREAM,3))
def wolf():
    b,s,l='#6b6f78','#4d515b','#ece3d6'
    f='M200 100C252 96 300 140 306 206L276 232L262 268L200 326L138 268L124 232L94 206C100 140 148 96 200 100Z'
    o=bg('#241c2c','#5c1226','#d9b27c')+neck(s,'#3d414a')+paper(sym(fill('M112 184C96 130 100 80 116 48C148 66 172 96 180 130Z',s)+fill('M124 150C116 118 118 92 124 78C142 92 156 110 162 130Z','#c79a86')),5,5)
    o+=paper(fill(f,b),6,6)+half(f,s)+paper(sym(fill('M196 210C176 176 146 170 112 200C118 220 128 228 138 232L146 266L196 312Z',l)),2,2)+fill('M184 170H216L222 268H178Z',b)
    return o+sym(fill('M136 196Q156 180 176 202Q154 212 136 196Z',SUN)+dot(158,197,7,INK))+paper(nose(272,21),2,2)+line('M178 304Q200 316 222 304',INK,5)

for animal in (cheetah, lioness, elephant, wolf, turtle, dolphin, owl, hare):
    save('animal-' + animal.__name__, 400, 400, animal())


# ── Body map: a neck-to-ankle form, front and back, drawn around x = 0. The app colours it and makes it tappable. ──
def mirror(d):
    i, res = 0, []
    for t in re.findall(r'[A-Z]|-?[0-9.]+', d):
        if t.isalpha():
            res.append(t)
        else:
            res.append(f1(-float(t)) if i % 2 == 0 else t)
            i += 1
    return ' '.join(res)


def pair(*shapes):
    return [s for d in shapes for s in (d, mirror(d))]


TORSO = ('M0 40C4 40 8 40 9 42C9 54 11 62 24 67C36 70 47 74 48 86C46 100 40 112 37 124C33 138 32 146 34 156C37 170 47 182 49 200C48 214 30 222 0 222'
         'C-30 222 -48 214 -49 200C-47 182 -37 170 -34 156C-32 146 -33 138 -37 124C-40 112 -46 100 -48 86C-47 74 -36 70 -24 67C-11 62 -9 54 -9 42C-8 40 -4 40 0 40Z')
BASE = [*pair(limb([(43, 84), (52, 118), (57, 146), (63, 178), (67, 204)], [21, 19, 15, 14, 9]), limb([(26, 204), (27, 250), (24, 304), (25, 344), (23, 404)], [46, 42, 28, 28, 15])), TORSO]
SHOULDER = 'M33 73C44 70 53 78 54 90C54 99 51 105 47 105C43 94 38 82 33 73Z'
ABS = [f'M2 {y}C8 {y - 2} 15 {y - 2} 18 {y}C20 {y + 5} 20 {y + 10} 18 {y + 14}C12 {y + 16} 6 {y + 16} 2 {y + 14}Z' for y in (118, 136, 154)]
MUSCLES = {
    'front': {
        'shoulders': pair(SHOULDER),
        'chest': pair('M2 82C10 76 24 74 32 78C39 86 41 97 36 104C27 113 11 113 2 107Z'),
        'biceps': pair('M45 108C51 107 57 112 60 122C62 131 61 138 58 142C52 138 47 125 45 108Z'),
        'core': pair(*ABS, 'M22 116C28 115 34 112 36 110C33 124 29 138 30 152C31 162 36 168 38 176C32 174 25 168 23 160C22 146 23 130 22 116Z', 'M2 172C8 174 14 174 17 172C14 184 8 194 2 200Z'),
        'quads': pair('M8 222C10 212 24 202 40 200C49 214 49 250 40 280C36 292 30 296 24 295C12 288 7 252 8 222Z'),
        'calves': pair('M31 312C38 318 39 336 34 354C32 360 29 360 28 354C27 340 28 324 31 312Z', 'M18 314C22 322 23 338 21 354C20 360 17 360 16 354C13 340 14 324 18 314Z'),
    },
    'back': {
        'shoulders': pair(SHOULDER),
        'back': pair('M2 58C8 66 18 70 30 74C26 88 14 104 2 122Z', 'M34 88C41 94 42 104 38 116C35 130 30 146 20 160C13 162 7 156 4 146C6 128 22 106 34 88Z'),
        'triceps': pair('M46 107C53 106 60 114 62 126C63 134 62 140 59 143C52 138 47 124 46 107Z'),
        'glutes': pair('M2 184C12 174 32 174 42 186C50 200 46 220 28 224C14 226 3 220 2 208Z'),
        'hamstrings': pair('M6 232C16 236 36 234 46 226C49 250 44 278 38 292C31 298 20 298 16 291C9 276 6 254 6 232Z'),
        'calves': pair('M14 316C18 308 24 308 25 316C26 334 25 350 23 364C20 370 17 368 16 362C12 346 11 330 14 316Z', 'M28 316C30 308 36 310 38 320C40 336 37 352 33 366C30 370 27 368 27 362C26 346 26 330 28 316Z'),
    },
}
with open(f'{ROOT}/src/components/body-paths.ts', 'w') as f:
    f.write("// Written by scripts/draw-art.py: edit the script and run it again, not this file. Drawn around x = 0.\n\nimport type { Muscle } from '@/lib/types';\n\n"
            f"export const BODY_BASE: readonly string[] = {json.dumps(BASE, indent=2)};\n\n"
            f"export const BODY_MUSCLES: Record<'front' | 'back', Partial<Record<Muscle, readonly string[]>>> = {json.dumps(MUSCLES, indent=2)};\n")
