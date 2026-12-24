"""Shrink the supersampled tree views into the two atlases (called by tools/osm/bake-tree-views.mjs)."""
import sys, os
import numpy as np
from PIL import Image
src, cell, ss, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
KINDS, N, CUT = ['neem', 'peepal', 'ashoka', 'eucalyptus', 'palm'], 5, .36
S = N * cell
def box(a, f): h, w = a.shape[0] // f, a.shape[1] // f; return a[:h * f, :w * f].reshape(h, f, w, f, -1).mean((1, 3))
def bleed(rgb, w, steps):
    rgb = rgb * w
    for _ in range(steps):
        s = np.zeros_like(rgb); c = np.zeros_like(w)
        for d in ((0, 1), (0, -1), (1, 0), (-1, 0)): s += np.roll(rgb, d, (0, 1)); c += np.roll(w, d, (0, 1))
        new = (w == 0) & (c > 0); rgb = np.where(new, s / np.maximum(c, 1), rgb); w = np.where(new, 1., w)
    return rgb, w
A = np.zeros((2 * S, 3 * S, 4), np.float32); B = np.zeros((S, 3 * S // 2, 4), np.float32) + [.5, .5, .5, 1]
for k, name in enumerate(KINDS):
    c = np.asarray(Image.open(f'{src}/{name}-0.png').convert('RGBA')).astype(np.float32) / 255
    m = np.asarray(Image.open(f'{src}/{name}-1.png').convert('RGBA')).astype(np.float32) / 255
    solid = (c[..., 3:] > .5).astype(np.float32); cover = box(solid, ss)
    colour = np.sqrt(box(c[..., :3] ** 2 * solid, ss) / np.maximum(cover, 1e-6))
    # Thin sprays cover less than a texel: scale alpha per species until as many texels pass the cut as the mesh covers.
    lo, hi = .5, 6.
    for _ in range(18):
        mid = (lo + hi) / 2; lo, hi = (mid, hi) if (cover * mid > CUT).mean() < cover.mean() else (lo, mid)
    alpha = np.minimum(1, cover * hi); rgb, _ = bleed(colour, (cover > 0).astype(np.float32), 10)
    y, x = (1 - k // 3) * S, (k % 3) * S; A[y:y + S, x:x + S] = np.dstack([rgb, alpha])
    f = ss * 2; w = box(solid, f); v = box((m[..., :3] - .5) * solid, f) / np.maximum(w, 1e-6)
    # The averaged normal keeps its shortened length (leaves facing many ways). Alpha marks leaf (1) or bark (half).
    raw = np.linalg.norm(m[..., :3] - .5, axis=2, keepdims=True); leaf = box((raw > .37) * solid, f) / np.maximum(w, 1e-6) > .5
    v = np.where(leaf, v, v * 2); v, _ = bleed(np.dstack([v, np.where(leaf, 1., .5)]), (w > 0).astype(np.float32), 6)
    B[y // 2:(y + S) // 2, x // 2:(x + S) // 2] = v + [.5, .5, .5, 0]
    print(name, 'cover', round(float(cover.mean()), 3), 'alpha x', round(hi, 2), 'mean leaf colour', (c[..., :3] * solid).sum((0, 1)) / solid.sum() * 255 // 1)
to8 = lambda a: (a * 255 + .5).clip(0, 255).astype(np.uint8)
Image.fromarray(to8(A), 'RGBA').save(f'{out}/oct-trees.webp', quality=86, method=6, exact=True)
Image.fromarray(to8(np.dstack([B[..., :3], np.maximum(B[..., 3:], .5)])), 'RGBA').save(f'{out}/oct-trees-n.webp', quality=88, method=6)
print({f: os.path.getsize(f'{out}/{f}') // 1024 for f in ('oct-trees.webp', 'oct-trees-n.webp')}, 'KB')
