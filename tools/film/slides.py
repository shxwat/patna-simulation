"""The loading slides: key art painted from the trailer's own takes (see slides.sh).
slides.py frames/ masks/ out/ [name ...]  Every slide becomes two layers, the subject and what is behind it, so that
the page can move them apart. Both get brush strokes, a fine ink line and one colour script for the picture."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.signal import fftconvolve

W, H = 2176, 1088
# name: take, left edge of the crop, shadows, lights, saturation, contrast
SLIDES = {
    'kafila': ('k_blueboss', 40, (6, 16, 58), (255, 214, 150), 1.22, 1.16),
    'chase': ('c_side', 384, (34, 4, 26), (255, 206, 190), 1.08, 1.22),
    'leap': ('t_jump', 0, (34, 22, 74), (255, 214, 168), 1.3, 1.16),
    'ganga': ('boat', 150, (24, 14, 66), (255, 200, 160), 1.36, 1.2),
    'taxi': ('taxi', 250, (12, 30, 60), (255, 232, 176), 1.2, 1.18),
}


def paint(img, radius):
    """Kuwahara filter over eight soft sectors: flat strokes that follow the shapes."""
    n = np.arange(-2 * radius, 2 * radius + 1)
    y, x = np.meshgrid(n, n, indexing='ij')
    fall, angle = np.exp(-(x * x + y * y) / (2 * radius * radius)), np.arctan2(y, x)
    total, weight = np.zeros_like(img), np.zeros(img.shape[:2] + (1,), np.float32)
    for k in range(8):
        off = np.abs((angle - k * np.pi / 4 + np.pi) % (2 * np.pi) - np.pi)
        kernel = fall * np.clip(1.25 - off / (np.pi / 5), 0, 1); kernel[2 * radius, 2 * radius] = fall.max() / 8
        kernel = (kernel / kernel.sum()).astype(np.float32)
        far = lambda a: fftconvolve(np.pad(a, 2 * radius, mode='edge'), kernel, 'valid').astype(np.float32)
        mean = np.stack([far(img[..., c]) for c in range(3)], -1)
        spread = sum(np.maximum(far(img[..., c] ** 2) - mean[..., c] ** 2, 0) for c in range(3))
        w = (1 / (1e-4 + spread) ** 3.2)[..., None]
        total += mean * w; weight += w
    return total / weight


def fill(img, hole):
    """What the subject hides, guessed from around it: only a rim of it ever shows."""
    known, value, weight = (~hole).astype(np.float32), np.zeros_like(img), np.zeros(hole.shape, np.float32)
    for s in (4, 10, 28, 80, 220):
        w = nd.gaussian_filter(known, s) * (1 - np.clip(weight, 0, 1)) + 1e-9
        value += np.stack([nd.gaussian_filter(img[..., c] * known, s) for c in range(3)], -1) / (nd.gaussian_filter(known, s) + 1e-9)[..., None] * w[..., None]
        weight += w
    out = np.where(hole[..., None], value / weight[..., None], img)
    return out.astype(np.float32)


def ink(img, strength):
    grey = img @ np.array([.3, .59, .11], np.float32)
    line = np.clip((nd.gaussian_filter(grey, 2.2) - nd.gaussian_filter(grey, .9)) * 9 - .12, 0, 1)
    return img * (1 - strength * line)[..., None]


def grade(img, shadows, lights, saturation, contrast):
    grey = (img @ np.array([.3, .59, .11], np.float32))[..., None]
    img = grey + (img - grey) * saturation
    img = np.clip(img, 0, 1); img = img + (contrast - 1) * 2.4 * (img * img * (3 - 2 * img) - img)
    lo, hi = np.array(shadows, np.float32) / 255, np.array(lights, np.float32) / 255
    img = img + (1 - np.clip(grey * 2.6, 0, 1)) * lo * .62
    return np.clip(img * (1 - .5 * grey + .5 * grey * hi / hi.max()), 0, 1)


def save(array, path, quality):
    Image.fromarray((np.clip(array, 0, 1) * 255 + .5).astype(np.uint8)).save(path, quality=quality, method=6)


def main(frames, masks, out, names):
    for name in names or SLIDES:
        take, x0, *look = SLIDES[name]
        box = (x0, 0, x0 + W, H)
        img = np.asarray(Image.open(Path(frames, take + '.png')).convert('RGB').crop(box), np.float32) / 255
        cut = Image.open(Path(masks, take + '-1.png')).convert('L'); draw = ImageDraw.Draw(cut)
        if name == 'kafila': draw.rectangle((1796, 0, 2560, H), fill=0)          # a wheel of the car beside it
        if name == 'taxi': draw.polygon(((1272, 196), (1376, 198), (1384, 262), (1270, 262)), fill=255)   # its roof sign
        mask = np.asarray(cut.crop(box), np.float32) / 255
        mask = nd.gaussian_filter(np.clip((mask - .35) / .5, 0, 1), .7)
        behind = fill(img, nd.binary_dilation(mask > .04, iterations=4))
        glow = np.stack([nd.gaussian_filter(np.clip(img[..., c] - .72, 0, 1), 26) for c in range(3)], -1)
        behind = grade(ink(paint(behind, 5), .35) + glow * .35, *look)
        subject = grade(ink(paint(img, 2) * .75 + img * .25, .5) * 1.04, *look)
        save(behind, Path(out, name + '.webp'), 88)
        save(np.dstack([subject, mask]), Path(out, name + '-front.webp'), 90)
        flat = Image.fromarray(((behind * (1 - mask[..., None]) + subject * mask[..., None]).clip(0, 1) * 255 + .5).astype(np.uint8))
        flat.resize((1280, 640), Image.LANCZOS).save(Path(out, name + '-flat.webp'), quality=84, method=6)   # for phones
        print(name, *(Path(out, f).stat().st_size // 1024 for f in (name + '.webp', name + '-front.webp', name + '-flat.webp')), flush=True)


if __name__ == '__main__': main(*sys.argv[1:4], sys.argv[4:])
