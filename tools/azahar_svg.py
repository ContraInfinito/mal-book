"""Draw the orange-blossom (flor de azahar) sprig used as a page background.

Run from the project root:  python tools/azahar_svg.py   ->  assets/azahar.svg

Original illustration in the book's style: cocoa-brown outlines, flat fills
with soft shading, waxy five-petal blossoms, closed buds and glossy citrus leaves.
"""
import math
import random
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "assets" / "azahar.svg"

INK = "#5c3a2e"
PETAL = "#fffdf7"
PETAL_SHADE = "#f1e6d2"
ANTHER = "#f4c43f"
PISTIL = "#cbd46a"
LEAF = "#86ad5c"
LEAF_DARK = "#6b9446"
LEAF_LIGHT = "#a8c97c"
STEM = "#7d9a4e"

random.seed(7)
parts = []


def leaf(x, y, angle, length=110, width=34):
    """A pointed citrus leaf whose base sits at (x, y), pointing along `angle`."""
    L, W = length, width
    body = (f"M0 0 C {L*.18} {-W*.75} {L*.62} {-W*.9} {L} 0 "
            f"C {L*.62} {W*.9} {L*.18} {W*.75} 0 0 Z")
    upper = f"M0 0 C {L*.18} {-W*.75} {L*.62} {-W*.9} {L} 0 Q {L*.5} {-W*.05} 0 0 Z"
    rib = f"M{L*.04} 0 Q {L*.5} {-W*.06} {L*.94} 0"
    veins = " ".join(
        f"M{L*t:.1f} {-W*.04*t:.1f} q {L*.06:.1f} {-W*.2:.1f} {L*.14:.1f} {-W*.3*(1-t*.6):.1f} "
        f"M{L*t:.1f} {-W*.02*t:.1f} q {L*.06:.1f} {W*.2:.1f} {L*.14:.1f} {W*.3*(1-t*.6):.1f}"
        for t in (.22, .42, .62))
    parts.append(
        f'<g transform="translate({x:.1f} {y:.1f}) rotate({angle:.1f})">'
        f'<path d="{body}" fill="{LEAF}" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/>'
        f'<path d="{upper}" fill="{LEAF_DARK}" opacity=".55"/>'
        f'<path d="{veins}" fill="none" stroke="{LEAF_DARK}" stroke-width="1.3" stroke-linecap="round" opacity=".8"/>'
        f'<path d="{rib}" fill="none" stroke="{INK}" stroke-width="1.6" stroke-linecap="round"/>'
        f'<ellipse cx="{L*.36:.1f}" cy="{W*.28:.1f}" rx="{L*.16:.1f}" ry="{W*.08:.1f}" fill="{LEAF_LIGHT}" opacity=".7" '
        f'transform="rotate(8 {L*.36:.1f} {W*.28:.1f})"/>'
        f'</g>')


def blossom(x, y, size=1.0, rot=0.0, tilt=0.82):
    """An open orange blossom: five waxy, slightly recurved petals and a crown of stamens."""
    petal = ("M0 0 C -15 -8 -21 -38 -12 -60 C -7 -71 7 -71 12 -60 "
             "C 21 -38 15 -8 0 0 Z")
    crease = "M0 -8 Q 1.5 -34 0 -58"
    g = [f'<g transform="translate({x:.1f} {y:.1f}) rotate({rot:.1f}) scale({size:.2f} {size*tilt:.2f})">']
    base = random.uniform(0, 72)
    for k in range(5):
        a = base + k * 72 + random.uniform(-7, 7)
        s = random.uniform(.92, 1.06)
        g.append(
            f'<g transform="rotate({a:.1f}) scale({s:.2f})">'
            f'<path d="{petal}" fill="{PETAL}" stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"/>'
            f'<path d="M0 0 C -10 -6 -12 -22 0 -36 C 12 -22 10 -6 0 0 Z" fill="{PETAL_SHADE}" opacity=".85"/>'
            f'<path d="{crease}" fill="none" stroke="{PETAL_SHADE}" stroke-width="2.2" stroke-linecap="round"/>'
            f'</g>')
    # stamens: pale filaments with golden anthers
    for k in range(16):
        a = math.radians(k * 22.5 + random.uniform(-6, 6))
        r = random.uniform(15, 20)
        ex, ey = r * math.cos(a), r * math.sin(a)
        g.append(f'<path d="M{5*math.cos(a):.1f} {5*math.sin(a):.1f} L{ex:.1f} {ey:.1f}" '
                 f'stroke="#efe4c4" stroke-width="2" stroke-linecap="round"/>')
        g.append(f'<circle cx="{ex:.1f}" cy="{ey:.1f}" r="3.1" fill="{ANTHER}" stroke="{INK}" stroke-width="1.1"/>')
    g.append(f'<circle r="7.5" fill="{PISTIL}" stroke="{INK}" stroke-width="1.8"/>')
    g.append(f'<circle r="3.2" fill="#e9ee9e"/>')
    g.append('</g>')
    parts.append("".join(g))


def bud(x, y, angle, size=1.0):
    """A closed bud: plump white oval on a short stem with a little green calyx."""
    parts.append(
        f'<g transform="translate({x:.1f} {y:.1f}) rotate({angle:.1f}) scale({size:.2f})">'
        f'<path d="M0 0 L0 -14" stroke="{STEM}" stroke-width="3.2" stroke-linecap="round"/>'
        f'<path d="M0 -14 C -13 -20 -13 -46 0 -56 C 13 -46 13 -20 0 -14 Z" fill="{PETAL}" stroke="{INK}" '
        f'stroke-width="2.3" stroke-linejoin="round"/>'
        f'<path d="M-5 -22 Q -6 -38 0 -50" fill="none" stroke="{PETAL_SHADE}" stroke-width="2.4" stroke-linecap="round"/>'
        f'<path d="M-8 -14 Q 0 -24 8 -14 Q 4 -10 0 -12 Q -4 -10 -8 -14 Z" fill="{LEAF}" stroke="{INK}" '
        f'stroke-width="1.8" stroke-linejoin="round"/>'
        f'</g>')


def stem(d, width=5):
    parts.append(f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="{width + 3}" stroke-linecap="round"/>')
    parts.append(f'<path d="{d}" fill="none" stroke="{STEM}" stroke-width="{width}" stroke-linecap="round"/>')


# ── composition: a sprig rising from the lower right corner ──
# back leaves first, then stems, then flowers and buds on top
leaf(352, 470, 212, 120, 38)
leaf(300, 382, 168, 104, 34)
leaf(318, 330, 262, 96, 32)
stem("M392 520 C 360 450, 320 390, 268 330 S 180 238, 150 196")      # main branch
stem("M292 360 C 318 318, 330 270, 332 220", 4)                       # side twig -> blossom 2
stem("M212 270 C 196 240, 196 214, 206 190", 3.5)                     # bud twig
stem("M262 324 C 236 312, 212 322, 188 332", 3.5)                     # lower twig -> blossom 3
stem("M300 366 C 330 352, 352 330, 366 300", 3)                       # bud twig, right
leaf(240, 300, 118, 92, 30)
leaf(176, 228, 200, 86, 28)
leaf(354, 420, 296, 92, 30)
bud(206, 190, -12, 1.0)
bud(366, 300, 26, .8)
bud(150, 196, -38, .9)
blossom(250, 236, 1.05, 8)
blossom(332, 218, .82, -24, .78)
blossom(188, 332, .78, 30, .86)

# generous frame: the top bud's tip reaches y≈134, so a tighter box clipped it
svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="64 112 356 420">'
       '<g stroke-linecap="round">' + "".join(parts) + '</g></svg>')
OUT.write_text(svg, encoding="utf-8")
print("wrote", OUT, len(svg) // 1024, "KB")
