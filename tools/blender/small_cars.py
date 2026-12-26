"""Maruti 800, Omni and Eeco, modelled here from their published dimensions (photographs were looked at, none is used).

Each body is a side profile carried across the car: the edges are rolled over a radius, the flanks follow half_width()
(tumblehome, sill tuck, pressed creases, wheel-arch flares) and nose, screen, roof and tail are bowed. Windows and panel
gaps are outlined in metres on that skin and cut by build_indian_cars.cut(); lamps, grille, bumpers, handles and seals
are panels raised from the skin, so they follow its curves.

Blender frame as in build_indian_cars.py: nose towards -y, z up, metres.
"""
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

SCALE = 4000
mm = lambda pts: [((a + 2) * 1000, b * 1000) for a, b in pts]


def smooth(a, b, v):
    t = min(1, max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def bump(v, at, w):
    return max(0, 1 - abs(v - at) / w)


def rounded(points, r, steps=6):
    """Polygon (or, with r per point, each corner its own) with its corners turned into arcs."""
    out, n = [], len(points)
    for i, p in enumerate(points):
        p = np.array(p[:2], float); a = np.array(points[i - 1][:2], float) - p; b = np.array(points[(i + 1) % n][:2], float) - p
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        k = min(r[i] if hasattr(r, '__len__') else r, la * .48, lb * .48)
        if k < 1e-5: out.append(tuple(p)); continue
        p0, p1 = p + a / la * k, p + b / lb * k
        for t in np.linspace(0, 1, steps): out.append(tuple((1 - t) ** 2 * p0 + 2 * t * (1 - t) * p + t * t * p1))
    return out


def resample(poly, step):
    out = []
    for (a, b), (c, d) in zip(poly, poly[1:] + poly[:1]):
        k = max(1, int(math.ceil(math.hypot(c - a, d - b) / step)))
        out += [(a + (c - a) * i / k, b + (d - b) * i / k) for i in range(k)]
    return out


def inside(poly, x, y):
    hit = False
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0: hit = not hit
    return hit


def ribbon(points, w):
    p = np.array(points, float)
    d = np.gradient(p, axis=0); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    n = np.column_stack([-d[:, 1], d[:, 0]]) * w / 2
    return [tuple(v) for v in p + n] + [tuple(v) for v in (p - n)[::-1]]


def grow(poly, d):
    """The outline moved outwards by d (inwards when negative)."""
    P = np.array(poly, float)
    area = (P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]).sum()
    t = np.roll(P, -1, 0) - np.roll(P, 1, 0); t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    n = np.column_stack([t[:, 1], -t[:, 0]]) * (1 if area > 0 else -1)
    return [tuple(v) for v in P + n * d]


class Skin:
    """The shell as a mesh, and its surface to lay things on."""

    def __init__(self, car, lod):
        self.car, self.lod = car, lod
        hi = lod == 'hi'
        prof = resample(rounded(car['profile'], [p[2] if len(p) > 2 else .05 for p in car['profile']], 7 if hi else 4), .07 if hi else .16)
        P = np.array(prof)
        t = np.roll(P, -1, 0) - np.roll(P, 1, 0); t /= np.linalg.norm(t, axis=1, keepdims=True)
        out = np.column_stack([-t[:, 1], t[:, 0]])
        if ((P - P.mean(0)) * out).sum() < 0: out = -out
        rho, turn = car['roll'], 6 if hi else 3
        self.hw = car['half_width']
        # columns across: rolled edge, then the crown of the panel
        phi = np.linspace(0, math.pi / 2, turn + 1)
        rim = [(rho * (1 - math.cos(a)), rho * (1 - math.sin(a))) for a in phi]     # (in from the flank, in from the profile)
        mids = np.linspace(-1, 1, 11 if hi else 9)[1:-1]
        rows = []
        for p, n in zip(P, out):
            row = []
            for dx, d in rim:
                q = p - n * d; row.append((-(self.hw(*q) - dx), *q))
            flat = self.hw(*p) - rho
            for m in mids: row.append((m * flat, *p))
            for dx, d in rim[::-1]:
                q = p - n * d; row.append((self.hw(*q) - dx, *q))
            rows.append(row)
        verts, faces, uvs, mats = [], [], [], []

        def put(q, mat):
            q = [self.bow(v) for v in q]
            a = np.cross(q[1] - q[0], q[2] - q[0]) if len(q) == 3 else np.cross(q[2] - q[0], q[3] - q[1])
            if np.linalg.norm(a) < 1e-9: return
            faces.append(tuple(range(len(verts), len(verts) + len(q)))); verts.extend(q); mats.append(mat)
            for v in q:
                uvs.append(((v[1] + 2) / 4, 1 - v[2] / 4) if mat == 0 else ((v[0] + 2) / 4, 1 - (v[1] + 2 if mat > 2 else v[2]) / 4))
        n = len(P)
        for i in range(n):
            j = (i + 1) % n
            ny, nz = (out[i] + out[j]) / 2
            mat = 4 if nz < -.5 else 1 if ny < -.45 else 2 if ny > .55 else 3
            for c in range(len(rows[0]) - 1): put([rows[i][c], rows[i][c + 1], rows[j][c + 1], rows[j][c]], mat)
        # the flanks: a net fine enough for the creases and the flares
        edge = [tuple(v) for v in P - out * rho]
        step = .055 if hi else .14
        extra = []
        for z in sorted({*np.arange(.2, 1.9, step), *car['creases'], *[c + e for c in car['creases'] for e in (-.02, .02)]}):
            extra += [(y, z) for y in np.arange(-1.9, 1.9, step)]
        for y, r in car['arches']:
            for q in (r, r + .012, r + .03, r + .055, r + .085):
                extra = [e for e in extra if abs(math.hypot(e[0] - y, e[1] - car['hub']) - q) > .014]
                extra += [(y + q * math.cos(a), car['hub'] + q * math.sin(a)) for a in np.linspace(-.6, math.pi + .6, 40 if hi else 18)]
        shy = [tuple(v) for v in P - out * (rho + .012)]
        extra = [e for e in extra if inside(shy, *e)]
        pts, _, tri, *_ = delaunay_2d_cdt([Vector(v) for v in edge + extra], [], [tuple(range(n))], 1, 1e-6)
        for s in (-1, 1):
            for f in tri: put([(s * self.hw(*pts[k]), pts[k][0], pts[k][1]) for k in f], 0)
        me = bpy.data.meshes.new('shell'); me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(uvs, dtype=np.float32).ravel())
        for m in ('side', 'front', 'back', 'roof', 'under'): me.materials.append(bpy.data.materials.new(m))
        me.polygons.foreach_set('material_index', mats)
        o = bpy.data.objects.new('shell', me); bpy.context.scene.collection.objects.link(o)
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.remove_doubles(threshold=.0008); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
        me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(50))
        self.object, self.tree = o, BVHTree.FromPolygons([v.co[:] for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
        self.faces = [(np.array([me.vertices[k].co[:] for k in p.vertices]), np.array([me.vertices[k].normal[:] for k in p.vertices])) for p in me.polygons]

    def bow(self, v):
        """Nose, screen, tail and roof are curved across."""
        x, y, z = v
        u = min(1, abs(x) / max(self.hw(y, z), 1e-3))
        c = self.car['bow']
        front = c['nose'] * (1 - smooth(c['front'][0], c['front'][1], y)); back = c['tail'] * smooth(*c['back'], y)
        up = c['roof'] * smooth(*c['high'], z) + c['hood'] * smooth(*c['low'], z) * (1 - smooth(*c['high'], z))
        return np.array((x, y + (front - back) * u ** 2.4, z - up * u ** 2.2), float)

    def at(self, view, a, b):
        """Surface point and outward normal seen from the front, the back or a side ('l', 'r'); a, b in metres."""
        hits = []
        for a, b in ((a, b), (a + .0007, b + .0004), (a - .0005, b + .0009)):      # a single ray can slip through a joint and meet the far side
            o, d = {'f': ((a, -4, b), (0, 1, 0)), 'b': ((a, 4, b), (0, -1, 0)), 'l': ((-3, a, b), (1, 0, 0)), 'r': ((3, a, b), (-1, 0, 0)), 't': ((a, b, 4), (0, 0, -1))}[view]
            hits.append(self.tree.ray_cast(Vector(o), Vector(d)))
        hits = [h for h in hits if h[0] is not None]
        if not hits: return None
        near = min(h[3] for h in hits)
        p, n, face, _ = next(h for h in hits if h[3] < near + .02)
        p, n = np.array(p), np.array(n)
        if n @ d > 0: n = -n
        # the shading normal between the corners, unless a sharp edge runs there
        q, m = self.faces[face]
        w = 1 / (np.linalg.norm(q - p, axis=1) + 1e-4) ** 2; m = (m * w[:, None]).sum(0); m /= max(np.linalg.norm(m), 1e-9)
        return p, m if m @ n > .85 else n

    def panel(self, soup, cls, view, outline, out=.006, step=.05, sink=.012, ribs=None, coarse=2.4, edge=None, lip=.6):
        """A panel in this outline, raised by out from the skin, with rolled edges. ribs = (pitch, tilt) flutes a lens."""
        hi = self.lod == 'hi'
        ring = resample(outline, step * (1 if hi else coarse))
        lo, hi_ = np.min(ring, 0), np.max(ring, 0)
        s = step if hi else step * coarse
        if ribs: s = min(s, ribs[0] / 2 if hi else ribs[0])
        fill = [(x, y) for x in np.arange(lo[0] + s / 2, hi_[0], s) for y in np.arange(lo[1] + step / 2, hi_[1], step * 1.2)]
        shy = grow(ring, -s * .3)
        fill = [f for f in fill if inside(shy, *f)]
        pts, _, tri, *_ = delaunay_2d_cdt([Vector(p) for p in ring + fill], [], [tuple(range(len(ring)))], 1, 1e-6)
        S = [self.at(view, *p) for p in pts]
        if any(q is None for q in S): return
        # one smooth normal per point: the skin is read a little to each side
        N = []
        for p, q in zip(pts, S):
            near = [self.at(view, p[0] + dx, p[1] + dy) for dx, dy in ((.012, 0), (-.012, 0), (0, .012), (0, -.012))]
            n = q[1] + sum((e[1] for e in near if e is not None), np.zeros(3)); N.append(n / np.linalg.norm(n))
        across = np.array({'f': (1, 0, 0), 'b': (1, 0, 0), 'l': (0, 1, 0), 'r': (0, 1, 0), 't': (1, 0, 0)}[view], float)
        top = [q[0] + n * out for q, n in zip(S, N)]
        shade = list(N)
        if ribs:
            shade = [n + across * ribs[1] * math.sin(p[0] / ribs[0] * 2 * math.pi) for p, n in zip(pts, N)]
            shade = [n / np.linalg.norm(n) for n in shade]
        m = len(ring)
        mid = np.array(ring).mean(0)
        centre = self.at(view, *mid)
        for f in tri:
            for k in range(1, len(f) - 1):
                t = [f[0], f[k], f[k + 1]]
                p = np.array([top[i] for i in t]); n = np.array([shade[i] for i in t])
                if np.cross(p[1] - p[0], p[2] - p[0]) @ n[0] < 0: p, n = p[::-1], n[::-1]
                soup.add(cls, p, n)
        for i in range(m):
            j = (i + 1) % m
            a, b = top[i], top[j]; c, d = S[i][0] - N[i] * sink, S[j][0] - N[j] * sink
            face = np.cross(b - a, N[i]); face /= max(np.linalg.norm(face), 1e-9)
            if face @ (a - (centre[0] if centre else a)) < 0: face = -face
            soft = lambda k: (lambda v: v / np.linalg.norm(v))(N[k] * lip + face)
            for q, w in (((a, c, d), (soft(i), face, face)), ((a, d, b), (soft(i), face, soft(j)))):
                q, w = np.array(q), np.array(w)
                if np.cross(q[1] - q[0], q[2] - q[0]) @ face < 0: q, w = q[::-1], w[::-1]
                soup.add(edge or cls, q, w)

    def seal(self, soup, cls, view, outline, w=.02, out=.006):
        """A rubber lip round an opening."""
        ring = resample(outline, .06 if self.lod == 'hi' else .17)
        inner, outer = grow(ring, -w / 2), grow(ring, w / 2)
        m = len(ring); rows = [[], [], [], []]
        for k in range(m):
            for r, (p, h) in zip(rows, ((inner[k], -.004), (np.array(inner[k]) * .7 + np.array(outer[k]) * .3, out), (np.array(inner[k]) * .3 + np.array(outer[k]) * .7, out), (outer[k], -.004))):
                q = self.at(view, *p)
                if q is None: return
                r.append(q[0] + q[1] * h)
        R = np.array(rows); facing = self.at(view, *ring[0])[1]
        self.sheet(soup, cls, R, facing)

    def sheet(self, soup, cls, R, facing):
        """Closed ribbon of rows, turned to face outwards."""
        f = np.cross(R[1, 0] - R[2, 0], R[1, 1] - R[1, 0]) if len(R) > 2 else np.cross(R[1, 0] - R[0, 0], R[0, 1] - R[0, 0])
        self.lib.grid(soup, cls, R, closed=True, flip=f @ facing > 0)


def bumper(lib, soup, skin, cls, end, z0, z1, reach, back, out=.05, r=.03, dip=0):
    """A moulded bumper that follows the plan of the car round both corners. back = where it ends along the flank."""
    hi = skin.lod == 'hi'
    s = -1 if end == 'f' else 1
    zm = (z0 + z1) / 2
    path = []
    xs = np.linspace(-1, 1, 25 if hi else 13)
    wide = skin.hw(s * (reach - .16), zm)
    corner = .15
    flank = np.linspace(back, reach - corner, 5 if hi else 3)
    for y in flank: path.append((-(skin.hw(s * y, zm)), s * y, (-1, 0)))
    for a in np.linspace(0, math.pi / 2, 9 if hi else 5)[1:-1]:
        path.append((-(wide - corner + corner * math.cos(a)), s * (reach - corner + corner * math.sin(a)), (-math.cos(a), s * math.sin(a))))
    for x in xs * (wide - corner): path.append((x, s * (reach + .018 * (1 - (x / wide) ** 2)), (0, s)))
    for a in np.linspace(math.pi / 2, 0, 9 if hi else 5)[1:-1]:
        path.append((wide - corner + corner * math.cos(a), s * (reach - corner + corner * math.sin(a)), (math.cos(a), s * math.sin(a))))
    for y in flank[::-1]: path.append((skin.hw(s * y, zm), s * y, (1, 0)))
    h = z1 - z0
    sect = [(-.05, z0 + .01), (out * .45, z0), (out * .8, z0 + r * .5), (out, z0 + r * 1.3), (out * 1.0, z0 + h * .52), (out * .9, z0 + h * .56), (out * .9, z0 + h * .60), (out, z0 + h * .64),
            (out * .96, z1 - r), (out * .72, z1 - r * .3), (out * .35, z1), (-.05, z1 + .004)]
    rows = [[(x + n[0] * o, y + n[1] * o, z + (dip * (abs(x) / wide) ** 2 if z > zm else 0)) for x, y, n in path] for o, z in sect]
    R = np.array(rows, float)
    f = np.cross(R[4, 1] - R[4, 0], R[5, 0] - R[4, 0]); want = np.array((*path[0][2], 0))
    lib.grid(soup, cls, R, flip=not (np.cross(R[5, 0] - R[4, 0], R[4, 1] - R[4, 0]) @ want > 0))
    for k in (0, -1):      # close the ends
        c = R[:, k].mean(0); nn = np.array((0, -s, 0), float)
        for i in range(len(R) - 1):
            q = np.array([c, R[i, k], R[i + 1, k]])
            if np.cross(q[1] - q[0], q[2] - q[0]) @ nn < 0: q = q[::-1]
            soup.add(cls, q, [nn] * 3)


def arch_lip(lib, soup, skin, y, r, cls='carpaint', deep=.05):
    """The flange turned in round a wheel opening."""
    hub = skin.car['hub']
    for s in (-1, 1):
        low = math.asin(min(.9, (min(p[1] for p in skin.car['profile']) + .035 - hub) / r))
        A = np.linspace(low, math.pi - low, 30 if skin.lod == 'hi' else 16)
        P = [(y + r * math.cos(a), hub + r * math.sin(a)) for a in A]
        edge = [skin.bow((s * skin.hw(*p), *p)) for p in P]
        R = np.array([edge, [e + np.array((-s * .008, 0, 0)) + .006 * np.array((0, -math.cos(a), -math.sin(a))) for e, a in zip(edge, A)],
                      [e + np.array((-s * deep, 0, 0)) + .006 * np.array((0, -math.cos(a), -math.sin(a))) for e, a in zip(edge, A)]])
        f = np.cross(R[2, 5] - R[1, 5], R[1, 6] - R[1, 5]); inward = np.array((0, -math.cos(A[5]), -math.sin(A[5])))
        lib.grid(soup, cls, R, flip=f @ inward < 0)


def round_lamp(lib, soup, skin, x, z, r, view='f', out=.012, ring=None):
    p, n = skin.at(view, x, z)
    d = -1 if view == 'f' else 1
    lib.lamp(soup, p[0], p[1] + d * out, p[2], r, view == 'f', ring, 'head_lens', skin.lod, depth=r * .22)


def wipers(soup, skin, lib, foot, z, lean, span=.40):
    """Two arms with their blades lying on the screen."""
    for x, side in foot:
        a, b = (x, z), (x + side * span * math.cos(lean), z + span * math.sin(lean))
        skin.panel(soup, 'gloss_black', 'f', ribbon([a, ((a[0] * 2 + b[0]) / 3, (a[1] * 2 + b[1]) / 3), b], .014), out=.022, sink=.0, step=.08)
        c = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        blade = [(c[0] - side * .17, c[1] - .02), c, (c[0] + side * .22, c[1] + .026)]
        skin.panel(soup, 'black_plastic', 'f', ribbon(blade, .012), out=.016, sink=.004, step=.08)
        q = skin.at('f', *a)
        lib.lathe(soup, 'gloss_black', [(.0005, .03), (.016, .026), (.018, -.01)], 10, tuple(q[0]), axis=1, sign=-1, flip=False)


def handle(soup, skin, y, z, w=.13):
    for v in 'lr':
        skin.panel(soup, 'gloss_black', v, rounded([(y - w / 2, z - .024), (y + w / 2, z - .024), (y + w / 2, z + .024), (y - w / 2, z + .024)], .012), out=.002, step=.05)
        skin.panel(soup, 'black_plastic', v, rounded([(y - w * .42, z - .002), (y + w * .42, z - .002), (y + w * .42, z + .019), (y - w * .42, z + .019)], .008), out=.017, step=.05)


def gutter(soup, skin, lib, line, cls='carpaint', w=.012):
    """Rain gutter along the roof edge."""
    for v in 'lr': skin.panel(soup, cls, v, ribbon(line, w), out=.012, step=.09, sink=.004)


def windows(soup, skin, panes):
    for p in panes:
        for v in 'lr': skin.seal(soup, 'black_plastic', v, p, .016, .005)


def flanks(panes, gaps, arches, hub, extra=(), frame=.014):
    out = []
    for p in panes: out += [('gloss_black', mm(grow(p, frame))), ('glass', mm(p))]
    out += [('seam', mm(ribbon(g, .0065))) for g in gaps]
    out += [(c, mm(p)) for c, p in extra]
    for y, r in arches: out.append((None, mm([(y + r * math.cos(a), hub + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 49)[:-1]])))
    return out


def wells(arches):
    """Holes in the floor over the wheels (x, y seen from above)."""
    return [(None, [((x + 2) * 1000, (v + 2) * 1000) for x, v in ((s * .42, y - r), (s * .9, y - r), (s * .9, y + r), (s * .42, y + r))]) for y, r in arches for s in (-1, 1)]


def valance(z):
    """The dark skirt below a bumper."""
    return ('black_plastic', mm([(-1, .1), (1, .1), (1, z), (-1, z)]))


def flares(y, z, arches, hub, high, wide=.11):
    return max(high * (1 - smooth(r, r + wide, math.hypot(y - c, z - hub))) for c, r in arches)


# ---------------------------------------------------------------- Maruti 800
A8 = [(-1.06, .325), (1.115, .325)]


def hw800(y, z):
    w = .712 - .035 * smooth(.42, .2, z) if z < .42 else .712
    w -= .13 * max(0, (z - .925) / .46) ** 1.12 + .012 * smooth(.905, .94, z)      # tumblehome above the shoulder
    w += .007 * bump(z, .79, .05) + .004 * bump(z, .50, .05)
    w -= .055 * smooth(-1.05, -1.68, y) ** 1.5 + .035 * smooth(1.2, 1.68, y) ** 1.5
    return w + flares(y, z, A8, .268, .014)


W8 = [rounded([(-.485, .955), (-.105, 1.275), (-.02, 1.298), (.318, 1.312), (.318, .955)], .03), rounded([(.392, .955), (.392, 1.312), (.80, 1.300), (.925, .955)], .03),
      rounded([(1.0, .960), (.885, 1.285), (.985, 1.270), (1.215, .990), (1.20, .960)], .025)]
M800_CAR = dict(
    profile=[(-1.60, .30, .03), (-1.628, .42), (-1.632, .60, .04), (-1.607, .775, .045), (-1.52, .812, .1), (-.74, .945, .06), (-.165, 1.345, .12), (.10, 1.392, .3), (.55, 1.405, .4), (.98, 1.378, .2), (1.13, 1.325, .07),
             (1.505, .90, .05), (1.572, .80, .05), (1.60, .60), (1.60, .42), (1.56, .28, .03), (1.3, .22, .02), (-1.3, .22, .02)],
    roll=.05, half_width=hw800, creases=(.50, .79, .925), arches=A8, hub=.268,
    bow=dict(nose=.05, front=(-1.6, -.1), tail=.045, back=(.9, 1.6), roof=.028, high=(1.1, 1.36), hood=.022, low=(.7, .85)))


def m800(lib, soup, lod):
    skin = Skin(M800_CAR, lod); skin.lib = lib
    soup.extend(lib.cut(skin.object, 'M800'))
    windows(soup, skin, W8)
    for y, r in A8: arch_lip(lib, soup, skin, y, r)
    for view, pane in (('f', SCREEN8), ('b', HATCH8)): skin.seal(soup, 'black_plastic', view, pane, .026, .007)
    # nose: black grille with bright slats between two upright lamps in chrome cases, indicators round the corner
    g = GRILLE8
    skin.panel(soup, 'gloss_black', 'f', g, out=.004, coarse=1.4)
    skin.seal(soup, 'chrome', 'f', grow(g, .002), .012, .010)
    for z in np.linspace(.662, .744, 5): skin.panel(soup, 'grey_metal', 'f', rounded([(-.375, z - .005), (.375, z - .005), (.375, z + .005), (-.375, z + .005)], .003), out=.012, step=.09, sink=.008, coarse=1)
    for s in (-1, 1):
        lamp = rounded([(s * .405, .628), (s * .628, .640), (s * .618, .768), (s * .405, .776)], .018)
        skin.panel(soup, 'grey_metal', 'f', grow(lamp, .012), out=.006)
        skin.panel(soup, 'head_lens', 'f', lamp, out=.018, step=.04, ribs=(.026, .16))
        round_lamp(lib, soup, skin, s * .50, .702, .045, out=.018, ring='chrome')
        # number-plate-high tail lamps: red over white over amber
        for cls, z0, z1 in (('tail_lens', .635, .705), ('reverse_glass_lamp', .705, .745), ('amber_indicator', .745, .80)):
            skin.panel(soup, cls, 'b', rounded([(s * .46, z0 + .002), (s * .615, z0 + .002), (s * .608, z1 - .002), (s * .46, z1 - .002)], .008), out=.016, step=.04, ribs=(.02, .1))
        skin.panel(soup, 'black_plastic', 'b', rounded([(s * .445, .622), (s * .632, .622), (s * .622, .812), (s * .445, .812)], .015), out=.008)
        # rubbing strip, mud flap, indicator repeater
    for v in 'lr':
        skin.panel(soup, 'black_plastic', v, rounded([(-.70, .555), (.76, .555), (.76, .592), (-.70, .592)], .01), out=.012, step=.12)
        skin.panel(soup, 'amber_indicator', v, rounded([(-.80, .70), (-.745, .70), (-.745, .728), (-.80, .728)], .006), out=.010, step=.04)
    skin.panel(soup, 'gloss_black', 'b', rounded([(-.055, .842), (.055, .842), (.055, .868), (-.055, .868)], .01), out=.010)
    handle(soup, skin, .235, .835); handle(soup, skin, .80, .835)
    bumper(lib, soup, skin, 'black_plastic', 'f', .37, .60, 1.625, 1.43, out=.045)
    bumper(lib, soup, skin, 'black_plastic', 'b', .37, .58, 1.60, 1.47, out=.055)
    for s in (-1, 1):
        lib.box(soup, 'amber_indicator', (s * .43, -1.692, .505), (s * .545, -1.66, .545), .006)
        lib.box(soup, 'underbody', (s * .52, -.80, .13), (s * .68, -.785, .30), .004); lib.box(soup, 'underbody', (s * .52, 1.42, .14), (s * .68, 1.435, .33), .004)
    lib.box(soup, 'gloss_black', (-.40, -1.682, .405), (.40, -1.64, .445), .006)
    wipers(soup, skin, lib, ((-.42, 1), (.08, 1)), .985, .10, .42)
    gutter(soup, skin, lib, [(-.60, .985), (-.155, 1.318), (.02, 1.349), (.5, 1.362), (.93, 1.342)])
    lib.box(soup, 'chrome', (.36, 1.40, .235), (.40, 1.66, .265), .014)


# the skin itself is dark behind a grille, so it never shows through one
GRILLE8 = rounded([(-.385, .640), (.385, .640), (.385, .765), (-.385, .765)], .012)
SCREEN8 = rounded([(-.595, .985), (.595, .985), (.505, 1.318), (-.505, 1.318)], .05)
HATCH8 = rounded([(-.555, .935), (.555, .935), (.475, 1.268), (-.475, 1.268)], .05)
M800 = {
    'side': (SCALE, 'carpaint', flanks(W8, [
        [(-.565, .30), (-.575, .60), (-.57, .93), (-.50, 1.00), (-.12, 1.322), (-.02, 1.338), (.355, 1.348)], [(.355, 1.348), (.355, .95), (.362, .27)],
        [(.362, 1.348), (.86, 1.334), (.975, .95), (.965, .80), (.86, .62), (.80, .48), (.76, .27)], [(-.72, .93), (-.735, .70), (-.74, .60)]], A8, .268,
        [('seam', ribbon([(1.30, .70), (1.42, .70), (1.42, .82), (1.30, .82), (1.30, .70)], .005))])),
    'front': (SCALE, 'carpaint', [valance(.41), ('gloss_black', mm(GRILLE8)), ('gloss_black', mm(grow(SCREEN8, .02))), ('glass', mm(SCREEN8))]),
    'back': (SCALE, 'carpaint', [valance(.40), ('gloss_black', mm(grow(HATCH8, .022))), ('glass', mm(HATCH8)), ('seam', mm(ribbon([(-.64, .60), (-.635, .86), (-.60, .93), (-.525, 1.30), (.525, 1.30), (.60, .93), (.635, .86), (.64, .60)], .007)))]),
    'roof': (SCALE, 'carpaint', [('seam', [((x + 2) * 1000, (y + 2) * 1000) for x, y in ribbon([(-.60, -1.56), (-.62, -.80), (-.60, -.765), (.60, -.765), (.62, -.80), (.60, -1.56)], .007)]),
                                 *[('gloss_black', [((x + 2) * 1000, (y + 2) * 1000) for x, y in rounded([(q, -.83), (q + .16, -.83), (q + .16, -.80), (q, -.80)], .008)]) for q in (-.42, -.20, .04, .26)]]),
    'under': (SCALE, 'underbody', wells(A8)),
}

# ---------------------------------------------------------------- Maruti Omni
AO = [(-.985, .325), (.98, .325)]


def hwo(y, z):
    w = .70 - .03 * smooth(.42, .2, z)
    w -= .105 * max(0, (z - 1.0) / .62) ** 1.35
    w += .006 * bump(z, .985, .035) - .006 * bump(z, .60, .045)
    w -= .045 * smooth(-1.1, -1.68, y) ** 1.6 + .03 * smooth(1.2, 1.68, y) ** 1.6
    return w + flares(y, z, AO, .272, .012)


WO = [rounded([(-1.395, 1.045), (-1.115, 1.420), (-1.03, 1.452), (-.52, 1.470), (-.52, 1.045)], .035), rounded([(-.385, 1.045), (-.385, 1.473), (.38, 1.473), (.38, 1.045)], .045),
      rounded([(.52, 1.045), (.52, 1.473), (1.20, 1.455), (1.36, 1.045)], .045)]
OMNI_CAR = dict(
    profile=[(-1.58, .30, .03), (-1.622, .42), (-1.632, .62, .1), (-1.605, .92, .06), (-1.565, 1.005, .05), (-1.155, 1.545, .10), (-.98, 1.607, .2), (-.45, 1.638, .4), (.70, 1.638, .4), (1.30, 1.605, .2), (1.45, 1.53, .08),
             (1.60, 1.02, .12), (1.632, .62), (1.632, .42), (1.59, .30, .03), (1.35, .25, .02), (-1.35, .25, .02)],
    roll=.075, half_width=hwo, creases=(.60, .985), arches=AO, hub=.272,
    bow=dict(nose=.075, front=(-1.6, -.5), tail=.05, back=(1.0, 1.6), roof=.035, high=(1.3, 1.6), hood=0, low=(.7, .85)))
MASKO = rounded([(-.635, .655), (.635, .655), (.622, .845), (.40, .862), (-.40, .862), (-.622, .845)], .03)
SCREENO = rounded([(-.600, 1.075), (.600, 1.075), (.530, 1.485), (-.530, 1.485)], .06)
HATCHO = rounded([(-.555, 1.055), (.555, 1.055), (.510, 1.455), (-.510, 1.455)], .06)


def omni(lib, soup, lod):
    skin = Skin(OMNI_CAR, lod); skin.lib = lib
    soup.extend(lib.cut(skin.object, 'Omni'))
    windows(soup, skin, WO)
    for y, r in AO: arch_lip(lib, soup, skin, y, r)
    for view, pane in (('f', SCREENO), ('b', HATCHO)): skin.seal(soup, 'black_plastic', view, pane, .030, .008)
    # the wide mask: lamps at its ends, painted bars between
    skin.panel(soup, 'black_plastic', 'f', MASKO, out=.006, coarse=1.4)
    for z in (.715, .765, .815): skin.panel(soup, 'carpaint', 'f', rounded([(-.33, z - .017), (.33, z - .017), (.33, z + .017), (-.33, z + .017)], .012), out=.016, step=.09, coarse=1)
    for s in (-1, 1):
        lamp = rounded([(s * .372, .682), (s * .592, .688), (s * .585, .822), (s * .415, .834), (s * .372, .80)], .03)
        skin.panel(soup, 'chrome', 'f', grow(lamp, .008), out=.012, coarse=1.2)
        skin.panel(soup, 'head_lens', 'f', lamp, out=.022, step=.04, ribs=(.028, .15))
        round_lamp(lib, soup, skin, s * .482, .757, .048, out=.021, ring='chrome')
        for cls, z0, z1 in (('tail_lens', .60, .72), ('amber_indicator', .72, .79), ('reverse_glass_lamp', .79, .84)):
            skin.panel(soup, cls, 'b', rounded([(s * .515, z0 + .002), (s * .628, z0 + .002), (s * .628, z1 - .002), (s * .515, z1 - .002)], .008), out=.018, step=.04, ribs=(.02, .1))
        skin.panel(soup, 'black_plastic', 'b', rounded([(s * .500, .585), (s * .642, .585), (s * .642, .855), (s * .500, .855)], .015), out=.009)
    for v in 'lr':
        skin.panel(soup, 'black_plastic', v, ribbon([(.40, .955), (.8, .955), (1.42, .950)], .026), out=.007, step=.14)       # rail of the sliding door
        skin.panel(soup, 'gloss_black', v, ribbon([(.40, .955), (.8, .955), (1.41, .950)], .008), out=.0095, step=.14)
        skin.panel(soup, 'amber_indicator', v, rounded([(-1.44, .80), (-1.385, .80), (-1.385, .828), (-1.44, .828)], .006), out=.010, step=.04)
    skin.panel(soup, 'black_plastic', 'b', rounded([(-.30, .905), (.30, .905), (.30, .935), (-.30, .935)], .01), out=.024)     # lamp over the plate, lock
    handle(soup, skin, -.555, .905); handle(soup, skin, -.32, .905)
    bumper(lib, soup, skin, 'black_plastic', 'f', .335, .565, 1.632, 1.36, out=.05)
    bumper(lib, soup, skin, 'black_plastic', 'b', .335, .545, 1.630, 1.38, out=.055)
    for s in (-1, 1):
        lib.box(soup, 'amber_indicator', (s * .43, -1.705, .455), (s * .56, -1.665, .505), .006)
        lib.box(soup, 'underbody', (s * .50, -.665, .13), (s * .67, -.65, .32), .004); lib.box(soup, 'underbody', (s * .50, 1.32, .14), (s * .67, 1.335, .34), .004)
    lib.box(soup, 'gloss_black', (-.36, -1.695, .372), (.36, -1.65, .410), .006)
    wipers(soup, skin, lib, ((-.43, 1), (.10, 1)), 1.10, .10, .42)
    gutter(soup, skin, lib, [(-1.36, 1.135), (-1.13, 1.462), (-1.02, 1.510), (-.5, 1.528), (.7, 1.528), (1.28, 1.505)])


OMNI = {
    'side': (SCALE, 'carpaint', flanks(WO, [
        [(-1.475, .30), (-1.48, .72), (-1.465, 1.00), (-1.135, 1.460), (-1.03, 1.498), (-.47, 1.512)], [(-.455, 1.512), (-.455, .28)], [(-.44, 1.512), (.45, 1.512), (.452, 1.0), (.452, .30)],
        [(1.40, 1.46), (1.50, 1.05), (1.53, .86)]], AO, .272)),
    'front': (SCALE, 'carpaint', [valance(.41), ('black_plastic', mm(MASKO)), ('gloss_black', mm(grow(SCREENO, .022))), ('glass', mm(SCREENO)), ('seam', mm(ribbon([(-.60, 1.012), (0, 1.02), (.60, 1.012)], .006)))]),
    'back': (SCALE, 'carpaint', [valance(.40), ('gloss_black', mm(grow(HATCHO, .022))), ('glass', mm(HATCHO)), ('seam', mm(ribbon([(-.655, .57), (-.655, .90), (-.63, 1.05), (-.555, 1.50), (.555, 1.50), (.63, 1.05), (.655, .90), (.655, .57)], .007)))]),
    'roof': (SCALE, 'carpaint', []), 'under': (SCALE, 'underbody', wells(AO)),
}

# ---------------------------------------------------------------- Maruti Eeco
AE = [(-1.215, .345), (1.17, .345)]


def hwe(y, z):
    w = .732 - .035 * smooth(.45, .2, z)
    w -= .115 * max(0, (z - 1.10) / .66) ** 1.4
    w += .007 * bump(z, 1.06, .05) + .005 * bump(z, .62, .06)
    w -= .075 * smooth(-1.15, -1.86, y) ** 1.7 + .03 * smooth(1.3, 1.84, y) ** 1.6
    return w + flares(y, z, AE, .29, .016)


WE = [rounded([(-1.02, 1.160), (-.68, 1.500), (-.60, 1.565), (-.50, 1.590), (-.145, 1.602), (-.145, 1.160)], .04), rounded([(-.02, 1.160), (-.02, 1.604), (.68, 1.604), (.68, 1.160)], .045),
      rounded([(.80, 1.160), (.80, 1.602), (1.44, 1.580), (1.565, 1.160)], .05)]
EECO_CAR = dict(
    profile=[(-1.66, .32, .04), (-1.765, .40), (-1.79, .58, .05), (-1.762, .80, .08), (-1.690, .925, .10), (-1.19, 1.150, .12), (-.655, 1.675, .16), (-.46, 1.748, .2), (.1, 1.796, .5), (1.0, 1.800, .5), (1.48, 1.765, .2), (1.63, 1.685, .08),
             (1.765, 1.12, .12), (1.795, .72), (1.795, .44), (1.74, .32, .04), (1.45, .27, .02), (-1.4, .27, .02)],
    roll=.08, half_width=hwe, creases=(.62, 1.06), arches=AE, hub=.29,
    bow=dict(nose=.13, front=(-1.75, -.5), tail=.05, back=(1.0, 1.75), roof=.038, high=(1.4, 1.75), hood=.03, low=(.85, 1.05)))
GRILLEE = rounded([(-.375, .775), (.375, .775), (.395, .880), (-.395, .880)], .02)
MOUTHE = rounded([(-.40, .455), (.40, .455), (.44, .60), (-.44, .60)], .03)
SCREENE = rounded([(-.630, 1.205), (.630, 1.205), (.550, 1.625), (-.550, 1.625)], .06)
HATCHE = rounded([(-.590, 1.165), (.590, 1.165), (.530, 1.610), (-.530, 1.610)], .07)


def eeco(lib, soup, lod):
    skin = Skin(EECO_CAR, lod); skin.lib = lib
    soup.extend(lib.cut(skin.object, 'Eeco'))
    windows(soup, skin, WE)
    for y, r in AE: arch_lip(lib, soup, skin, y, r)
    for view, pane in (('f', SCREENE), ('b', HATCHE)): skin.seal(soup, 'black_plastic', view, pane, .030, .008)
    skin.panel(soup, 'gloss_black', 'f', GRILLEE, out=.004, coarse=1.4)
    for z in (.803, .828, .853): skin.panel(soup, 'grey_metal', 'f', rounded([(-.365, z - .006), (.365, z - .006), (.365, z + .006), (-.365, z + .006)], .004), out=.013, step=.09, sink=.008, coarse=1)
    # lower mouth and fog-lamp pockets in the painted bumper
    skin.panel(soup, 'black_plastic', 'f', MOUTHE, out=.004, coarse=1.4)
    for z in (.49, .525, .56): skin.panel(soup, 'gloss_black', 'f', ribbon([(-.39, z), (0, z), (.39, z)], .010), out=.011, step=.1, sink=.008)
    for s in (-1, 1):
        lamp = rounded([(s * .420, .748), (s * .560, .730), (s * .652, .800), (s * .640, .905), (s * .565, .945), (s * .435, .890)], .035)
        skin.panel(soup, 'gloss_black', 'f', grow(lamp, .010), out=.006)
        skin.panel(soup, 'head_lens', 'f', lamp, out=.020, step=.035, ribs=(.034, .12))
        round_lamp(lib, soup, skin, s * .512, .826, .052, out=.018, ring='chrome')
        skin.panel(soup, 'amber_indicator', 'f', rounded([(s * .598, .832), (s * .636, .848), (s * .626, .900), (s * .585, .912)], .012), out=.025, step=.03)
        skin.panel(soup, 'gloss_black', 'f', rounded([(s * .505, .470), (s * .612, .480), (s * .605, .560), (s * .505, .575)], .02), out=.005)
        for cls, z0, z1 in (('tail_lens', .80, .94), ('amber_indicator', .94, 1.01), ('reverse_glass_lamp', 1.01, 1.065)):
            skin.panel(soup, cls, 'b', rounded([(s * .555, z0 + .002), (s * .655, z0 + .002), (s * (.655 - .02 * (z1 > 1.02)), z1 - .002), (s * .562, z1 - .002)], .01), out=.018, step=.04, ribs=(.02, .1))
        skin.panel(soup, 'gloss_black', 'b', rounded([(s * .545, .788), (s * .668, .788), (s * .650, 1.078), (s * .552, 1.078)], .015), out=.009)
    for v in 'lr':
        skin.panel(soup, 'black_plastic', v, ribbon([(.72, 1.045), (1.1, 1.045), (1.62, 1.040)], .024), out=.006, step=.14)
        skin.panel(soup, 'gloss_black', v, ribbon([(.72, 1.045), (1.1, 1.045), (1.61, 1.040)], .008), out=.009, step=.14)
        skin.panel(soup, 'amber_indicator', v, rounded([(-1.07, .915), (-1.02, .915), (-1.02, .940), (-1.07, .940)], .006), out=.010, step=.04)
        skin.panel(soup, 'black_plastic', v, rounded([(-.84, .335), (.80, .335), (.80, .405), (-.84, .405)], .015), out=.012, step=.14)
    skin.panel(soup, 'carpaint', 'b', rounded([(-.34, .960), (.34, .960), (.33, 1.005), (-.33, 1.005)], .015), out=.024)
    handle(soup, skin, -.20, 1.005); handle(soup, skin, .06, 1.005)
    bumper(lib, soup, skin, 'carpaint', 'b', .35, .62, 1.79, 1.55, out=.045, r=.045)
    skin.panel(soup, 'black_plastic', 'f', ribbon([(-.60, .415), (0, .405), (.60, .415)], .035), out=.022, step=.09)
    for s in (-1, 1):
        lib.box(soup, 'reflector_red', (s * .50, 1.846, .515), (s * .61, 1.825, .545), .005)
        lib.box(soup, 'underbody', (s * .53, 1.53, .15), (s * .70, 1.545, .36), .004)
    wipers(soup, skin, lib, ((-.46, 1), (.10, 1)), 1.235, .08, .46)


STRIPE = [(-.36, .800), (0, .775), (.50, .760), (1.10, .800), (1.66, .905)]
EECO = {
    'side': (SCALE, 'carpaint', flanks(WE, [
        [(-1.10, .70), (-1.11, 1.02), (-1.075, 1.150), (-.69, 1.548), (-.60, 1.612), (-.50, 1.632), (-.085, 1.645)], [(-.083, 1.645), (-.083, .30)], [(-.070, 1.645), (.74, 1.645), (.742, 1.05), (.742, .42)],
        [(1.56, 1.62), (1.665, 1.16), (1.70, 1.06), (1.71, .64)]], AE, .29,
        [('stripe_grey', ribbon([(y, z + .028) for y, z in STRIPE[1:]], .016)), ('stripe_orange', ribbon(STRIPE, .024))])),
    'front': (SCALE, 'carpaint', [valance(.41), ('gloss_black', mm(GRILLEE)), ('black_plastic', mm(MOUTHE)), ('gloss_black', mm(grow(SCREENE, .022))), ('glass', mm(SCREENE)), ('seam', mm(ribbon([(-.70, .645), (-.42, .655), (.42, .655), (.70, .645)], .007)))]),
    'back': (SCALE, 'carpaint', [valance(.40), ('gloss_black', mm(grow(HATCHE, .024))), ('glass', mm(HATCHE)), ('seam', mm(ribbon([(-.68, .635), (-.68, 1.05), (-.655, 1.15), (-.575, 1.655), (.575, 1.655), (.655, 1.15), (.68, 1.05), (.68, .635)], .007)))]),
    'roof': (SCALE, 'carpaint', [('seam', [((x + 2) * 1000, (y + 2) * 1000) for x, y in ribbon([(-.545, -1.62), (-.575, -1.30), (-.56, -1.225), (0, -1.255), (.56, -1.225), (.575, -1.30), (.545, -1.62)], .007)])]),
    'under': (SCALE, 'underbody', wells(AE)),
}

# door: hinge y, latch y, latch y at the roof, sill, belt, y and z of the frame's top front corner
SMALL = {
    'M800': dict(size=(1.44, 3.335, 1.405), regions=M800, axles=(.268, .15, .615, .605, -1.06, 1.115), floor=(-1.55, 1.52, .22), arch=1.2, model=m800, mirrors=(.665, -.43, .985),
                 wheel=dict(rim=.168, metal='rim_steel', holes=(12, .112, .136, .5), cap=(.42, 'grey_metal'), nuts=4), door=(-.56, .355, .345, .245, .95, -.06, 1.338), lining_from=.40),
    'Omni': dict(size=(1.41, 3.37, 1.64), regions=OMNI, axles=(.272, .155, .605, .605, -.985, .98), floor=(-1.56, 1.55, .25), arch=1.18, model=omni, mirrors=(.665, -1.33, 1.12),
                 wheel=dict(rim=.172, metal='rim_steel', holes=(15, .115, .137, .55), cap=(.34, 'grey_metal'), nuts=4), door=(-1.468, -.455, -.455, .27, 1.02, -1.10, 1.505), lining_from=.42),
    'Eeco': dict(size=(1.475, 3.675, 1.80), regions=EECO, axles=(.29, .165, .64, .64, -1.215, 1.17), floor=(-1.65, 1.72, .27), arch=1.18, model=eeco, mirrors=(.70, -.95, 1.20),
                 wheel=dict(rim=.186, metal='rim_steel', holes=(8, .118, .148, .42), cap=(.36, 'grey_metal'), nuts=4), door=(-1.095, -.083, -.083, .43, 1.15, -.657, 1.638), lining_from=.44),
}
