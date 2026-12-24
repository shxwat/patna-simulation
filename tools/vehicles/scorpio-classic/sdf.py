"""Small signed-distance kit: every panel of the car is a formula, meshed by marching cubes and thinned."""
import os
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from scipy.interpolate import PchipInterpolator

F32 = np.float32


def curve(*pts):
    p = np.array(sorted(pts), float)
    f = PchipInterpolator(p[:, 0], p[:, 1], extrapolate=False)
    lo, hi = p[0], p[-1]
    return lambda t: f(np.clip(t, lo[0], hi[0])).astype(F32)


def smax(a, b, k):
    if k <= 0: return np.maximum(a, b)
    h = np.maximum(k - np.abs(a - b), 0)
    return np.maximum(a, b) + h * h / (4 * k)


def smin(a, b, k): return -smax(-a, -b, k)


def step(t, a, b):
    t = np.clip((t - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def poly(u, v, pts, r=0.0):
    """Distance to a closed polygon whose corners are rounded with radius r."""
    pts = np.asarray(pts, float)
    if r: pts = inset(pts, r)
    d = None; inside = None
    n = len(pts)
    for i in range(n):
        ax, ay = pts[i]; bx, by = pts[(i + 1) % n]
        ex, ey = bx - ax, by - ay
        wx, wy = u - ax, v - ay
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        q = (wx - ex * t) ** 2 + (wy - ey * t) ** 2
        d = q if d is None else np.minimum(d, q)
        c = ((ay <= v) & (by > v)) | ((by <= v) & (ay > v))
        hit = c & (wx < ex * wy / (ey if abs(ey) > 1e-12 else 1e-12))
        inside = hit if inside is None else inside ^ hit
    d = np.sqrt(d)
    return (np.where(inside, -d, d) - r).astype(F32)


def inset(p, r):
    a = 0.5 * np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])
    if a < 0: p = p[::-1]
    out = []
    n = len(p)
    for i in range(n):
        e0 = p[i] - p[i - 1]; e1 = p[(i + 1) % n] - p[i]
        n0 = np.array([-e0[1], e0[0]]) / np.hypot(*e0); n1 = np.array([-e1[1], e1[0]]) / np.hypot(*e1)
        m = n0 + n1; m /= max(m @ m / 2, .3)
        out.append(p[i] + m * r)
    return np.array(out)


def box(x, y, z, c, h, r=0.0):
    q = [np.abs(a - b) - (s - r) for a, b, s in zip((x, y, z), c, h)]
    out = np.sqrt(sum(np.maximum(a, 0) ** 2 for a in q))
    return (out + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r).astype(F32)


def capsule(x, y, z, a, b, r):
    a, b = np.array(a, float), np.array(b, float); e = b - a
    w = (x - a[0], y - a[1], z - a[2])
    t = np.clip((w[0] * e[0] + w[1] * e[1] + w[2] * e[2]) / (e @ e), 0, 1)
    rr = r if np.isscalar(r) else r[0] + (r[1] - r[0]) * t
    return (np.sqrt(sum((w[i] - e[i] * t) ** 2 for i in range(3))) - rr).astype(F32)


# ---------- meshing ----------
def _chunk(args):
    from skimage.measure import marching_cubes
    module, name, lo, hi, h, z0, z1 = args
    import importlib
    f = getattr(importlib.import_module(module), name)
    xs = np.arange(lo[0], hi[0] + h, h, dtype=np.float64); ys = np.arange(lo[1], hi[1] + h, h, dtype=np.float64)
    zs = lo[2] + h * np.arange(z0, z1 + 1)
    v = np.broadcast_to(f(xs[:, None, None], ys[None, :, None], zs[None, None, :]), (len(xs), len(ys), len(zs))).astype(F32)
    if v.min() > 0 or v.max() < 0: return np.zeros((0, 3)), np.zeros((0, 3), int)
    p, t, _, _ = marching_cubes(v, 0.0, spacing=(h, h, h), gradient_direction='ascent', allow_degenerate=False)
    return p + np.array([xs[0], ys[0], zs[0]]), t[:, ::-1]      # counter-clockwise seen from outside


def weld(p, t, eps=1e-6):
    q = np.round(p / eps).astype(np.int64)
    _, first, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    t = inv.reshape(-1)[t]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    return p[first], t


def grids(jobs, workers=4):
    """jobs: {key: (module, function, lo, hi, h)} -> {key: (points, triangles)}, all chunks in one pool."""
    todo = []
    for key, (m, f, lo, hi, h) in jobs.items():
        n = int(np.ceil((hi[2] - lo[2]) / h)); per = max(4, int(1.0e6 / (((hi[0] - lo[0]) / h + 1) * ((hi[1] - lo[1]) / h + 1))))
        for a in range(0, n, per): todo.append((key, (m, f, lo, hi, h, a, min(n, a + per))))
    out = {}
    with ProcessPoolExecutor(min(workers, os.cpu_count())) as ex:
        for (key, _), (p, t) in zip(todo, ex.map(_chunk, [j for _, j in todo])): out.setdefault(key, []).append((p, t))
    done = {}
    for key, parts in out.items():
        n = 0; P = []; T = []
        for p, t in parts: P.append(p); T.append(t + n); n += len(p)
        done[key] = weld(np.concatenate(P), np.concatenate(T))
    return done


def gradient(f, p, e=0.0008):
    g = np.stack([f(*(p + d).T) - f(*(p - d).T) for d in np.eye(3) * e], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def corner_normals(f, p, t, pull=0.35, reach=0.010):
    """One normal per triangle corner, read from the formula slightly inside the face: a crease stays crisp and the
    panel next to it stays flat, however few triangles are left."""
    c = p[t]; mid = c.mean(1, keepdims=True); d = mid - c
    L = np.linalg.norm(d, axis=2, keepdims=True)
    q = c + d * np.minimum(pull, reach / np.maximum(L, 1e-9))
    q = q.reshape(-1, 3)
    n = gradient(f, q).reshape(-1, 3, 3)
    fn = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    bad = np.einsum('ijk,ik->ij', n, fn) < 0.55
    n[bad] = np.repeat(fn[:, None], 3, 1)[bad]
    twice = np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1)
    return soften(n, t, twice, twice / np.linalg.norm(c - np.roll(c, 1, 1), axis=2).max(1) < .0016)


def soften(n, t, area, thin, limit=.93):
    """Corners that meet at a point and nearly agree share one normal, so a highlight runs across the triangles unbroken.
    A sliver takes the normal of the broad face beside it: its own would glint along the crease."""
    from scipy.sparse import csr_matrix
    flat = n.reshape(-1, 3); at = t.reshape(-1); k = np.arange(len(at)); w = np.repeat(np.sqrt(area) + 1e-6, 3)
    M = csr_matrix((np.ones(len(at), np.float32), (k, at))); pair = (M @ M.T).tocoo(); i, j = pair.row, pair.col
    dot = np.einsum('ij,ij->i', flat[i], flat[j]); near = dot > limit
    out = np.stack([np.bincount(i[near], flat[j[near], c] * w[j[near]], len(at)) for c in range(3)], 1)
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    slim = np.repeat(thin, 3); take = slim[i] & ~slim[j] & (dot > .2); a, b, v = i[take], j[take], dot[take]
    order = np.argsort(v, kind='stable'); best = np.full(len(at), -1); best[a[order]] = b[order]; hit = best >= 0
    out[hit] = out[best[hit]]
    return out.reshape(-1, 3, 3)
