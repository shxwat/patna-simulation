"""Draw the neem spray cards: assets/tex/trees/neem_spray.webp (2 cells of 512 px, about 1 m each).
Neem (Azadirachta indica) carries pinnate leaves 20-35 cm long, crowded at the shoot tips and drooping, each with
8-14 pairs of small sickle leaflets. Flat albedo only: the game lights it.   python3 tools/trees/neem_spray.py"""
import math, random, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
N, SS = 512, 4
OUT = os.path.join(os.path.dirname(__file__), '../../assets/tex/trees/neem_spray.webp')

def leaflet(d, x, y, ang, L, col, curve):
    a, b = [], []
    for i in range(9):
        t = i / 8; w = L * .15 * math.sin(math.pi * min(1, t * .93 + .07)) ** .8 * (1 - .35 * t)
        th = ang + curve * t; px = x + math.cos(ang + curve * t * .5) * L * t; py = y + math.sin(ang + curve * t * .5) * L * t
        nx, ny = -math.sin(th), math.cos(th); a.append((px + nx * w, py + ny * w)); b.append((px - nx * w, py - ny * w))
    d.polygon(a + b[::-1], fill=col)
    dark = tuple(int(c * .8) for c in col[:3]) + (255,)
    d.polygon(b + [(x + math.cos(ang + curve * t / 8 * .5) * L * t / 8, y + math.sin(ang + curve * t / 8 * .5) * L * t / 8) for t in range(8, -1, -1)], fill=dark)

def compound(d, R, x, y, ang, L, base):
    n = R.randint(8, 12); droop = (1 if math.cos(ang) > 0 else -1) * R.uniform(.25, .8)
    k = R.uniform(.78, 1.2); warm = R.uniform(-.06, .12)
    col = (int(base[0] * k * (1 + warm)), int(base[1] * k), int(base[2] * k * (1 - warm)), 255)
    pts, a = [(x, y)], ang
    for i in range(n):
        a += droop / n; x += math.cos(a) * L / n; y += math.sin(a) * L / n; pts.append((x, y))
    d.line(pts, fill=(94, 92, 48, 255), width=int(SS * 1.3))
    for i, (px, py) in enumerate(pts[1:]):
        t = (i + 1) / n; ll = L * .27 * (1 - .35 * abs(t - .45)); th = ang + droop * t
        for s in (-1, 1): leaflet(d, px, py, th + s * R.uniform(.85, 1.15), ll, col, -s * .55)
    leaflet(d, *pts[-1], ang + droop, L * .24, col, .1)

def cell(seed):
    R = random.Random(seed); S = N * SS; W = S * 2; im = Image.new('RGBA', (W, W), (0, 0, 0, 0)); d = ImageDraw.Draw(im); tips = []
    for i in range(7):
        a = -math.pi / 2 + (i - 3) * .2 + R.uniform(-.08, .08); L = S * R.uniform(.36, .62) * (1 - .1 * abs(i - 3)); x0, y0 = W / 2, W * .75; pts = [(x0, y0)]
        for j in range(6): a += R.uniform(-.09, .09); x0 += math.cos(a) * L / 6; y0 += math.sin(a) * L / 6; pts.append((x0, y0))
        d.line(pts, fill=(88, 72, 50, 255), width=SS * 3); tips += [(p, a, j) for j, p in enumerate(pts) if j > 0]
    R.shuffle(tips)
    # dark leaves behind, lighter ones in front
    for layer, base in enumerate([(50, 72, 28), (66, 92, 35), (82, 112, 43)]):
        for (x, y), a, j in tips:
            if layer == 2 and j < 3: continue
            for s in ((-1, 1) if layer < 2 else (R.choice((-1, 1)),)):
                th = a + s * R.uniform(.3, 1.35); compound(d, R, x, y, th, S * R.uniform(.13, .19), base)
    # fit the drawing into the cell with a clear rim: a leaf cut by the card's edge shows as a straight line
    x0, y0, x1, y1 = im.getbbox(); m = int(S * .02); o = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    o.paste(im.crop((x0, y0, x1, y1)).resize((S - 2 * m, S - 2 * m), Image.LANCZOS), (m, m)); return o.resize((N, N), Image.BOX)

def bleed(im, steps=40):
    """carry leaf colour into the clear pixels, so no mip level or filtered edge picks up a fringe"""
    a = np.asarray(im).astype(np.float32); al = a[..., 3:4] / 255; rgb = a[..., :3].copy(); w = (al > .02).astype(np.float32); rgb *= w
    for _ in range(steps):
        s = np.zeros_like(rgb); c = np.zeros_like(w)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): s += np.roll(rgb, (dy, dx), (0, 1)); c += np.roll(w, (dy, dx), (0, 1))
        new = (w == 0) & (c > 0); rgb = np.where(new, s / np.maximum(c, 1), rgb); w = np.where(new, 1, w)
    rgb = np.where(w > 0, rgb, rgb[a[..., 3] > 200].mean(0)); return Image.fromarray(np.dstack([rgb, a[..., 3]]).clip(0, 255).astype(np.uint8), 'RGBA')

if __name__ == '__main__':
    o = Image.new('RGBA', (N * 2, N)); [o.paste(bleed(cell(s)), (i * N, 0)) for i, s in enumerate((3, 11))]
    o.save(OUT, quality=88, exact=True, method=6); print(OUT, os.path.getsize(OUT), 'cover', (np.asarray(o)[..., 3] > 128).mean())
