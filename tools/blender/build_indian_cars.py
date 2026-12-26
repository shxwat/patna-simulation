"""Rebuild CC-BY Indian cars as game vehicles (Ambassador, Nano, City) and model the Ace, Omni, Eeco and M800.

blender -b --factory-startup --disable-autoexec --python build_indian_cars.py -- <sources> <out dir> <Name> <hi|lo>

<sources> holds <key>/model.glb as downloaded (see CREDITS.md). The downloads paint windows, lamps, seams and
badges into one photo atlas, so paint could neither be tinted nor clear-coated and glass was opaque. Here the
atlas is only a drawing to trace: REGIONS (car_regions.py) outlines every pane, lamp, seam and trim in atlas
pixels, and each triangle is cut along those outlines. The result is real paint, glass and trim surfaces with the
original shape. Badges and registration photos are simply not traced, so they become plain paint.
Wheels are modelled (steel or alloy), front doors are cut out as hinged leaves, and an inner skin closes the shell.

Blender frame: x left/right as in the game, nose towards -y, z up, metres.
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

sys.path.insert(0, str(Path(__file__).parent))
from car_regions import CARS, regions_for

# name: colour (linear), roughness, metalness, alpha
MATERIALS = {
    'carpaint': ((.8, .8, .8), .34, 0, 1), 'glass': ((.02, .026, .03), .06, 0, .4),
    'black_plastic': ((.017, .0175, .0185), .62, 0, 1), 'gloss_black': ((.006, .006, .007), .2, 0, 1),
    'seam': ((.008, .008, .009), .8, 0, 1), 'chrome': ((.62, .63, .65), .16, 1, 1),
    'grey_metal': ((.32, .33, .34), .42, .8, 1), 'cabin_lining': ((.03, .029, .028), .9, 0, 1),
    'underbody': ((.012, .012, .0125), .92, 0, 1), 'amber_indicator': ((.8, .2, .01), .16, 0, 1),
    'head_lens': ((.6, .62, .64), .12, .6, 1), 'tail_lens': ((.4, .01, .012), .18, .1, 1),
    'reverse_glass_lamp': ((.6, .6, .6), .14, .1, 1), 'reflector_red': ((.35, .008, .01), .2, 0, 1),
    'tyre_rubber': ((.016, .016, .017), .88, 0, 1), 'rim_steel': ((.42, .43, .44), .36, .85, 1),
    'rim_black': ((.03, .031, .033), .45, .5, 1), 'rim_alloy': ((.6, .61, .63), .24, .9, 1),
    'brake_dark': ((.03, .03, .03), .7, .4, 1), 'mirror_chrome': ((.75, .77, .8), .04, 1, 1),
    'stripe_dark': ((.05, .04, .06), .35, 0, 1), 'stripe_orange': ((.62, .14, .012), .35, 0, 1),
    'stripe_grey': ((.2, .21, .22), .4, 0, 1), 'stripe_yellow': ((.8, .42, .01), .4, 0, 1),
    'seat_grey': ((.055, .058, .066), .85, 0, 1),
    'load_bed': ((.06, .062, .066), .7, .3, 1), 'white_sign': ((.75, .74, .68), .4, 0, 1),
}


class Soup:
    """Triangles by finish: position, normal and uv for each corner."""

    def __init__(self):
        self.t = {}

    def add(self, cls, p, n, uv=None):
        self.t.setdefault(cls, []).append((np.asarray(p, float), np.asarray(n, float),
                                           np.zeros((3, 2)) if uv is None else np.asarray(uv, float)))

    def extend(self, other, rename=None):
        for k, v in other.t.items():
            self.t.setdefault(rename.get(k, k) if rename else k, []).extend(v)

    def count(self):
        return sum(len(v) for v in self.t.values())


# ---------------------------------------------------------------- source
def load(path, spec, lod):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if path is None:
        return []
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    keep = []
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
        if (o.name in spec['drop'] if spec.get('exact_drop') else any(k in o.name for k in spec.get('drop', ()))) or any(m and m.name in spec.get('drop_mats', ()) for m in o.data.materials):
            bpy.data.objects.remove(o)
            continue
        o.data = o.data.copy()
        o.data.transform(o.matrix_world)
        keep.append(o)
    # some downloads carry a turntable animation, which would move the parts again on the next evaluation
    for o in bpy.context.scene.objects:
        o.animation_data_clear()
    for o in keep:
        o.parent = None
        o.matrix_basis = Matrix()
    bpy.context.view_layer.update()
    turn = Matrix.Rotation(math.radians(spec['turn']), 4, 'Z')
    for o in keep:
        o.data.transform(turn)
    body = [o for o in keep if o.name not in spec.get('wheels', ())]
    pts = np.array([v.co[:] for o in body if not any(k in o.name for k in spec.get('unmeasured', ())) for v in o.data.vertices])
    every = np.array([v.co[:] for o in keep for v in o.data.vertices])
    lo, hi = pts.min(0), pts.max(0)
    W, L, H = spec['size']
    ground = every[:, 2].min()
    s = (W / (hi[0] - lo[0]), L / (hi[1] - lo[1]), H / (hi[2] - ground))
    fix = Matrix.Diagonal((*s, 1)) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -ground))
    for o in keep:
        o.data.transform(fix)
    print('SCALE', spec['size'], [round(v, 3) for v in s])
    return keep


def select(objs, active):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def apply(o, kind, **values):
    m = o.modifiers.new(kind, kind)
    for k, v in values.items():
        setattr(m, k, v)
    select([o], o)
    bpy.ops.object.modifier_apply(modifier=m.name)


def shell(objs, spec, lod):
    """One welded mesh with smoothed corner normals, so a cut never shows as a shading seam."""
    for o in objs:
        ratio = spec.get('decimate', {}).get(lod, {}).get(o.data.materials[0].name)
        if ratio:
            select([o], o)
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.mesh.remove_doubles(threshold=.0004); bpy.ops.object.mode_set(mode='OBJECT')
            apply(o, 'DECIMATE', ratio=ratio, use_collapse_triangulate=True)
    base = objs[0]
    for o in objs:
        for lay in list(o.data.uv_layers)[1:]:
            o.data.uv_layers.remove(lay)
        if o.data.uv_layers:
            o.data.uv_layers[0].name = 'UVMap'
        o.data.shade_smooth()
    select(objs, base)
    if len(objs) > 1:
        bpy.ops.object.join()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=spec.get('weld', .0015))
    if spec.get('recalc'):
        bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    if spec.get('bevel'):
        apply(base, 'BEVEL', width=spec['bevel'], segments=3 if lod == 'hi' else 2, limit_method='ANGLE',
              angle_limit=math.radians(24), use_clamp_overlap=True, loop_slide=False)
    if base.data.has_custom_normals:
        select([base], base)
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    base.data.shade_smooth()
    base.data.set_sharp_from_angle(angle=math.radians(spec.get('smooth', 38)))
    return base


# ---------------------------------------------------------------- cutting
def inside(poly, x, y):
    hit = False
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            hit = not hit
    return hit


def cut(obj, name):
    """Split every triangle along the traced outlines and sort the pieces by finish."""
    me = obj.data
    me.calc_loop_triangles()
    uvs = me.uv_layers[0].data if me.uv_layers else None
    normals = me.corner_normals
    soup = Soup()
    plan = {}
    shades = {}
    if CARS[name].get('colour'):
        for i, m in enumerate(me.materials):
            if m.name in CARS[name]['regions']: continue
            links = [l for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED' for l in n.inputs['Base Color'].links]
            node = links[0].from_node
            while node.type != 'TEX_IMAGE': node = next(l for inp in node.inputs for l in inp.links).from_node
            w, h = node.image.size
            shades[i] = np.array(node.image.pixels[:], dtype=np.float32).reshape(h, w, -1)[:, :, :3]
    for i, m in enumerate(me.materials):
        size, default, regions = regions_for(name, m.name)
        plan[i] = (size, default, [(c, p, np.array(p).min(0), np.array(p).max(0)) for c, p in regions])
    for t in me.loop_triangles:
        size, default, regions = plan[t.material_index]
        P = np.array([me.vertices[v].co[:] for v in t.vertices])
        N = np.array([normals[l].vector[:] for l in t.loops])
        uv = np.array([uvs[l].uv[:] for l in t.loops]) if uvs else np.zeros((3, 2))
        if t.material_index in shades:
            img = shades[t.material_index]
            u, v = uv.mean(0) % 1
            cls = CARS[name]['colour'](img[int(v * img.shape[0]) % img.shape[0], int(u * img.shape[1]) % img.shape[1]], P.mean(0), N.mean(0))
            if cls: soup.add(cls, P, N, uv)
            continue
        q = uv.copy(); q[:, 1] = 1 - q[:, 1]
        q = (q - np.floor(q.mean(0))) * size
        lo, hi = q.min(0), q.max(0)
        near = [r for r in regions if (r[2] <= hi).all() and (r[3] >= lo).all()]

        def finish(x, y):
            cls = default
            for c, p, a, b in near:
                if a[0] <= x <= b[0] and a[1] <= y <= b[1] and inside(p, x, y):
                    cls = c
            if callable(cls):
                cls = cls(P.mean(0), N.mean(0))
            return cls
        area = abs(np.cross(q[1] - q[0], q[2] - q[0])) / 2
        if not near or area < .05:
            cls = finish(*q.mean(0))
            if cls:
                soup.add(cls, P, N, uv)
            continue
        verts = [Vector(v) for v in q]
        edges = []
        for c, p, a, b in near:
            k = len(verts)
            verts += [Vector(v) for v in p]
            edges += [(k + i, k + (i + 1) % len(p)) for i in range(len(p))]
        ccw = np.cross(q[1] - q[0], q[2] - q[0]) > 0
        out, _, faces, *_ = delaunay_2d_cdt(verts, edges, [(0, 1, 2) if ccw else (0, 2, 1)], 1, 1e-5)
        T = np.array([q[1] - q[0], q[2] - q[0]]).T
        inv = np.linalg.inv(T)
        for f in faces:
            for k in range(1, len(f) - 1):
                c = np.array([out[f[0]][:], out[f[k]][:], out[f[k + 1]][:]])
                if abs(np.cross(c[1] - c[0], c[2] - c[0])) < 1e-4:
                    continue
                w = (inv @ (c - q[0]).T).T
                m = w.mean(0)
                if m[0] < 0 or m[1] < 0 or m.sum() > 1:   # an outline closed outside this triangle
                    continue
                cls = finish(*c.mean(0))
                if not cls:
                    continue
                w = np.column_stack([1 - w.sum(1), w])
                if not ccw:
                    w = w[::-1]
                soup.add(cls, w @ P, w @ N, w @ uv)
    return soup


def split_planes(soup, side, planes, depth):
    """Cut the outer skin of one door out of the shell: (rest, leaf)."""
    rest, leaf = Soup(), Soup()
    keep_out = {'underbody', 'cabin_lining'}
    for cls, tris in soup.t.items():
        for p, n, uv in tris:
            if cls in keep_out or (side * p[:, 0]).max() < depth:
                rest.add(cls, p, n, uv)
                continue
            poly = [(p[i], n[i], uv[i]) for i in range(3)]
            pieces = []
            for co, no in planes:
                d = [(v[0] - co) @ no for v in poly]
                kept, gone = [], []
                for i in range(len(poly)):
                    j = i - 1
                    if (d[j] < 0) != (d[i] < 0):
                        f = d[j] / (d[j] - d[i])
                        m = tuple(poly[j][k] * (1 - f) + poly[i][k] * f for k in range(3))
                        kept.append(m); gone.append(m)
                    (kept if d[i] >= 0 else gone).append(poly[i])
                if len(gone) > 2:
                    pieces.append(gone)
                poly = kept
                if len(poly) < 3:
                    break
            for g in pieces:
                for k in range(1, len(g) - 1):
                    rest.add(cls, *(np.array([g[0][a], g[k][a], g[k + 1][a]]) for a in range(3)))
            for k in range(1, len(poly) - 1):
                leaf.add(cls, *(np.array([poly[0][a], poly[k][a], poly[k + 1][a]]) for a in range(3)))
    return rest, leaf


def door_planes(d):
    """hinge y, latch y, latch y at the roof, sill, belt, y and z of the top front corner of the frame"""
    yh, yl, yt, zs, zb, ya, zt = d
    v = lambda *a: np.array(a, float)
    slope = v(0, zt - zb, -(ya - yh)); slope /= np.linalg.norm(slope)
    rear = v(0, -(zt - zs), yt - yl); rear /= np.linalg.norm(rear)
    return [(v(0, 0, zs), v(0, 0, 1)), (v(0, 0, zt), v(0, 0, -1)), (v(0, yl, zs), rear), (v(0, yh, 0), v(0, 1, 0)), (v(0, yh, zb), slope)]


# ---------------------------------------------------------------- modelled parts
def grid(soup, cls, rows, closed=False, flip=False):
    """Quads between rows of points, with normals from the surface itself."""
    R = np.array(rows, float)
    nr, nc = R.shape[:2]
    N = np.zeros_like(R)
    cols = nc if closed else nc - 1
    for i in range(nr - 1):
        for j in range(cols):
            k = (j + 1) % nc
            f = np.cross(R[i + 1, j] - R[i, j], R[i, k] - R[i, j]) + np.cross(R[i + 1, k] - R[i, k], R[i + 1, k] - R[i + 1, j])
            for a, b in ((i, j), (i + 1, j), (i, k), (i + 1, k)):
                N[a, b] += f
    N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
    if flip:
        N = -N
    for i in range(nr - 1):
        for j in range(cols):
            k = (j + 1) % nc
            for q in (((i, j), (i + 1, j), (i, k)), ((i, k), (i + 1, j), (i + 1, k))):
                if flip:
                    q = q[::-1]
                p = np.array([R[a] for a in q])
                if np.linalg.norm(np.cross(p[1] - p[0], p[2] - p[0])) > 1e-10:
                    soup.add(cls, p, np.array([N[a] for a in q]))


def box(soup, cls, lo, hi, bevel=.012, shape=None):
    """Rounded block. shape(p) moves each corner, for tapers."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    lo, hi = np.minimum(lo, hi), np.maximum(lo, hi)
    c, h = (lo + hi) / 2, (hi - lo) / 2
    b = min(bevel, h.min() * .9)
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3
        for s in (-1, 1):
            # flat centre plus a chamfer strip whose normals roll into the next face
            us, vs = [-h[u], -h[u] + b, h[u] - b, h[u]], [-h[v], -h[v] + b, h[v] - b, h[v]]
            P = np.zeros((4, 4, 3)); N = np.zeros((4, 4, 3))
            for i in range(4):
                for j in range(4):
                    eu, ev = i in (0, 3), j in (0, 3)
                    p = np.zeros(3); n = np.zeros(3)
                    p[u], p[v] = us[i], vs[j]
                    p[ax] = s * (h[ax] - (b * .3 if eu else 0) - (b * .3 if ev else 0))
                    if eu: p[u] *= 1 - b * .3 / h[u]
                    if ev: p[v] *= 1 - b * .3 / h[v]
                    n[ax] = s
                    if eu: n[u] = np.sign(us[i])
                    if ev: n[v] = np.sign(vs[j])
                    P[i, j] = c + p; N[i, j] = n / np.linalg.norm(n)
            if shape:
                P = np.array([[shape(p) for p in r] for r in P])
            for i in range(3):
                for j in range(3):
                    for q in (((i, j), (i + 1, j), (i + 1, j + 1)), ((i, j), (i + 1, j + 1), (i, j + 1))):
                        if s < 0: q = q[::-1]
                        soup.add(cls, np.array([P[a] for a in q]), np.array([N[a] for a in q]))


def lathe(soup, cls, profile, seg, centre, axis=0, sign=1, flip=False):
    """profile of (radius, out) about the x axis (wheels) or y axis (lamps)."""
    rows = []
    for r, o in profile:
        ring = []
        for k in range(seg):
            a = k * 2 * math.pi / seg
            ring.append((sign * o, r * math.cos(a), r * math.sin(a)) if axis == 0 else (r * math.cos(a), sign * o, r * math.sin(a)))
        rows.append(np.array(ring) + np.array(centre))
    grid(soup, cls, rows, closed=True, flip=flip)


def wheel(r, w, spec, lod, side):
    """Tyre, rim barrel, pressed or spoked disc and hub cap; origin at the hub, outside towards `side`."""
    s = Soup()
    seg = 56 if lod == 'hi' else 28
    rr = spec['rim']                       # rim edge radius
    h = w / 2
    f = side < 0
    # tyre: tread, rounded shoulder, bulging sidewall and bead
    T = [(rr * .985, -h * .74), (rr * 1.05, -h * .9), ((r + rr) / 2, -h * 1.02), (r * .94, -h * .95), (r * .985, -h * .78), (r, -h * .5),
         (r * .994, -h * .28), (r * 1.0, -h * .24), (r, h * .24), (r * .994, h * .28), (r, h * .5), (r * .985, h * .78), (r * .94, h * .95), ((r + rr) / 2, h * 1.02), (rr * 1.05, h * .9), (rr * .985, h * .74)]
    lathe(s, 'tyre_rubber', T, seg, (0, 0, 0), flip=False)
    metal = spec['metal']
    face = h * spec.get('face', .42)
    # rolled lip and barrel
    lathe(s, metal, [(rr * .93, h * .5), (rr * .955, h * .76), (rr * .985, h * .8), (rr * 1.0, h * .76), (rr * .985, h * .7)], seg, (0, 0, 0), sign=side, flip=f)
    lathe(s, metal, [(rr * .84, -h * .6), (rr * .88, face * .7), (rr * .93, h * .5)], seg, (0, 0, 0), sign=side, flip=f)
    lathe(s, 'brake_dark', [(.001, -h * .2), (rr * .9, -h * .2)], seg // 2, (0, 0, 0), sign=side, flip=f)
    holes, r0, r1, frac = spec['holes']
    n = holes * (8 if lod == 'hi' else 4)
    dish = lambda q: face + spec.get('dish', .1) * h * math.cos(min(1, q / rr) * math.pi) * -1 + (0 if q < rr * .5 else 0)
    ring = lambda q, a: np.array((side * dish(q), q * math.cos(a), q * math.sin(a)))
    radii = [spec.get('bore', .001), rr * .2, r0 - rr * .03, r0, (r0 + r1) / 2, r1, rr * .9]
    per = n // holes
    for i in range(len(radii) - 1):
        a0, a1 = radii[i], radii[i + 1]
        for k in range(n):
            u0, u1 = (k % per) / per, (k % per + 1) / per
            opening = r0 <= a0 and a1 <= r1 + 1e-9
            t0, t1 = k * 2 * math.pi / n, (k + 1) * 2 * math.pi / n
            if opening and abs((u0 + u1) / 2 - .5) < frac / 2:
                continue
            P = [ring(a0, t0), ring(a1, t0), ring(a1, t1), ring(a0, t1)]
            for q in ((0, 1, 2), (0, 2, 3)):
                p = np.array([P[x] for x in q])
                nn = np.cross(p[1] - p[0], p[2] - p[0]); ln = np.linalg.norm(nn)
                if ln < 1e-10: continue
                nn /= ln
                if nn[0] * side < 0: p = p[::-1]; nn = -nn
                s.add(metal, p, [nn] * 3)
    # edges of the openings give the disc thickness
    if lod == 'hi':
        for k in range(holes):
            for e in (-1, 1):
                t = (k + .5 + e * frac / 2) * 2 * math.pi / holes
                a, b = ring(r0, t), ring(r1, t)
                deep = np.array((-side * h * .16, 0, 0))
                p = [a, b, b + deep, a + deep]
                for q in ((0, 1, 2), (0, 2, 3)):
                    tri = np.array([p[x] for x in q]); nn = np.cross(tri[1] - tri[0], tri[2] - tri[0]); nn /= max(np.linalg.norm(nn), 1e-9)
                    want = np.array((0, math.sin(t), -math.cos(t))) * e
                    if nn @ want < 0: tri = tri[::-1]; nn = -nn
                    s.add(metal, tri, [nn] * 3)
    cap = spec.get('cap', (.3, 'chrome'))
    c = cap[0] * rr
    lathe(s, cap[1], [(.0005, dish(0) + c * .34), (c * .5, dish(0) + c * .3), (c * .85, dish(0) + c * .16), (c, dish(c) - .002)], seg // 2, (0, 0, 0), sign=side, flip=not f)
    if spec.get('nuts'):
        for k in range(spec['nuts']):
            a = k * 2 * math.pi / spec['nuts'] + .3
            q = rr * .4
            lathe(s, 'grey_metal', [(.0004, .012), (.008, .011), (.0095, 0)], 6, (side * dish(q), q * math.cos(a), q * math.sin(a)), sign=side, flip=not f)
    return s


def lamp(soup, x, y, z, r, front, ring='chrome', lens='head_lens', lod='hi', depth=.02):
    """Round lamp: fluted reflector dome in a bezel."""
    seg = 32 if lod == 'hi' else 16
    d = -1 if front else 1
    prof = [(.0005, depth), (r * .3, depth * .93), (r * .6, depth * .72), (r * .85, depth * .35), (r, 0)]
    lathe(soup, lens, prof, seg, (x, y, z), axis=1, sign=d, flip=d > 0)
    if ring:
        lathe(soup, ring, [(r * .97, .001), (r * 1.02, .014), (r * 1.1, .014), (r * 1.17, .002), (r * 1.17, -.03)], seg, (x, y, z), axis=1, sign=d, flip=d > 0)


def mirror(soup, x, y, z, side, w=.09, h=.075):
    """Door mirror: housing on a short stalk, glass facing back."""
    box(soup, 'black_plastic', (x - side * .03, y - .015, z - .02), (x + side * .05, y + .02, z + .01), .008)
    box(soup, 'black_plastic', (x + side * .035, y - .035, z - h * .4), (x + side * (.035 + w * 1.5), y + .035, z + h * 1.2), .022)
    a = np.array([(x + side * .05, y + .0365, z - h * .28), (x + side * (.02 + w * 1.5), y + .0365, z - h * .28),
                  (x + side * (.02 + w * 1.5), y + .0365, z + h * 1.06), (x + side * .05, y + .0365, z + h * 1.06)])
    n = [(0, 1, 0)] * 3
    for q in ((0, 1, 2), (0, 2, 3)):
        p = a[list(q)]
        if np.cross(p[1] - p[0], p[2] - p[0])[1] < 0: p = p[::-1]
        soup.add('mirror_chrome', p, n)


def lining(soup, zmin, inset=.014, most=2400):
    """Dark inner skin, so an open door or a window never looks through the far side of the shell."""
    s = Soup()
    for cls in ('carpaint', 'black_plastic', 'gloss_black', 'seam', 'photo') + tuple(k for k in soup.t if k.startswith('stripe')):
        for p, n, uv in soup.t.get(cls, ()):
            if p[:, 2].max() < zmin: continue
            s.add('cabin_lining', (p - n * inset)[::-1], -n[::-1], uv[::-1])
    if not s.t: return s
    verts, index, faces = [], {}, []
    for p, _, _ in s.t['cabin_lining']:
        f = []
        for v in p:
            key = tuple(np.round(v * 400).astype(int))
            if key not in index: index[key] = len(verts); verts.append(tuple(v))
            f.append(index[key])
        if len(set(f)) == 3: faces.append(f)
    me = bpy.data.meshes.new('lining'); me.from_pydata(verts, [], faces)
    b = bmesh.new(); b.from_mesh(me)
    bmesh.ops.dissolve_limit(b, angle_limit=math.radians(9), verts=b.verts[:], edges=b.edges[:])
    bmesh.ops.triangulate(b, faces=b.faces[:]); b.normal_update()
    b.to_mesh(me); b.free()
    o = bpy.data.objects.new('lining', me); bpy.context.scene.collection.objects.link(o)
    if len(me.polygons) > most: apply(o, 'DECIMATE', ratio=most / len(me.polygons), use_collapse_triangulate=True)
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.triangulate(b, faces=b.faces[:]); b.normal_update()
    bpy.data.objects.remove(o)
    s = Soup()
    for f in b.faces: s.add('cabin_lining', [v.co[:] for v in f.verts], [v.normal[:] for v in f.verts])
    b.free()
    return s


def wheelhouse(soup, x, y, z, r, inner, side):
    """Closed arch over a wheel."""
    rows = []
    for px in (x + side * .02, x - side * inner):
        rows.append([(px, y + r * math.cos(a), z + r * math.sin(a)) for a in np.linspace(-.25, math.pi + .25, 13)])
    grid(soup, 'underbody', rows, flip=side < 0)
    px = x - side * inner
    c = np.array((px, y, z))
    for k in range(12):
        p = np.array([c, rows[1][k], rows[1][k + 1]])
        n = np.array((side, 0, 0))
        if np.cross(p[1] - p[0], p[2] - p[0])[0] * side < 0: p = p[::-1]
        soup.add('underbody', p, [n] * 3)


# ---------------------------------------------------------------- output
_mats = {}


def material(name, image=None):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    if image:
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = image
        m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = .3; b.inputs['Metallic'].default_value = 0
    else:
        col, ro, me, al = MATERIALS[name]
        b.inputs['Base Color'].default_value = (*col, 1)
        b.inputs['Roughness'].default_value = ro
        b.inputs['Metallic'].default_value = me
        if al < 1:
            b.inputs['Alpha'].default_value = al
            m.surface_render_method = 'BLENDED'
    m.use_backface_culling = True
    _mats[name] = m
    return m


def emit(soup, name, parent, origin=(0, 0, 0), images=None):
    origin = np.array(origin, float)
    verts, index, faces, norms, uvs, mats, slots = [], {}, [], [], [], [], []
    for cls, tris in soup.t.items():
        if not tris: continue
        slots.append(cls)
        for p, n, uv in tris:
            f = []
            for i in range(3):
                key = (*np.round(p[i] * 20000).astype(int), len(slots))
                if key not in index:
                    index[key] = len(verts); verts.append(p[i] - origin)
                f.append(index[key])
            if len(set(f)) < 3: continue
            faces.append(f); norms.extend(n); uvs.extend(uv); mats.append(len(slots) - 1)
    if not faces: return None
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    lay = me.uv_layers.new(name='UVMap')
    norms = np.array(norms); ln = np.linalg.norm(norms, axis=1, keepdims=True)
    norms = norms / np.maximum(ln, 1e-6)
    assert len(me.loops) == len(norms), name
    lay.data.foreach_set('uv', np.array(uvs, dtype=np.float32).ravel())
    me.polygons.foreach_set('material_index', mats)
    for cls in slots:
        me.materials.append(material(cls, (images or {}).get(cls)))
    me.shade_smooth()
    me.normals_split_custom_set([tuple(n) for n in norms])
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    base = Vector(origin)
    if parent and parent.type == 'EMPTY' and parent.parent:
        base = base - parent.location
    o.location = base
    return o


def empty(name, at, parent=None):
    o = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent; o.location = at
    return o


def build(sources, out, name, lod):
    spec = CARS[name]
    path = sources / spec['source'] / 'model.glb' if spec.get('source') else None
    objs = load(path, spec, lod)
    images = {}
    soup = Soup()
    if objs:
        for cls, (mat, size, edit) in spec.get('photo', {}).items():
            node = next(n for n in bpy.data.materials[mat].node_tree.nodes if n.type == 'TEX_IMAGE')
            img = node.image
            if edit: edit(img)
            top = size if lod == 'hi' else size // 2
            if max(img.size) > top:
                k = top / max(img.size); img.scale(max(1, int(img.size[0] * k)), max(1, int(img.size[1] * k)))
            img.name = f'{name}_lamps'; img.pack()
            images[cls] = img
        wheels = [o for o in objs if o.name in spec.get('wheels', ())]
        for o in wheels: bpy.data.objects.remove(o)
        objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
        soup = cut(shell(objs, spec, lod), name)
    if spec.get('model'):
        spec['model'](sys.modules[__name__], soup, lod)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for m in list(bpy.data.materials): bpy.data.materials.remove(m)   # free the finish names
    root = empty('veh_' + name, (0, 0, 0))
    r, w, track_f, track_r, yf, yr = spec['axles']
    zc = r
    for y, tr in ((yf, track_f), (yr, track_r)):
        for side in (-1, 1):
            wheelhouse(soup, side * (tr + w / 2), y, zc, r * spec.get('arch', 1.13), w * 1.35, side)
    W, L, H = spec['size']
    f0, f1, fz = spec.get('floor', (-L * .47, L * .47, r * .82))
    box(soup, 'underbody', (-track_f + w * .85, f0, fz), (track_f - w * .85, f1, fz + .05), .01)
    box(soup, 'underbody', (-track_f - w * .3, yf + r * 1.15, fz), (track_f + w * .3, yr - r * 1.15, fz + .05), .01)
    lamps = {'head': Soup(), 'tail': Soup()}
    for k, cls in (('head', 'head_lens'), ('tail', 'tail_lens')):
        for part in (cls, k + '_photo'): lamps[k].t[part] = soup.t.pop(part, [])
    if spec.get('lining', True):
        soup.extend(lining(soup, spec.get('lining_from', .42), most=1100 if lod == 'lo' and not spec.get('source') and name != 'Ace' else 2400))
    for lines in spec.get('shut_lines', ()):      # panel gaps the source leaves out
        planes = door_planes(lines)
        for side in (-1, 1):
            soup, panel = split_planes(soup, side, planes, W * .5 - .3)
            edge, panel = split_planes(panel, side, [(co + no * .0045, no) for co, no in planes], W * .5 - .3)
            soup.extend(panel)
            for cls, tris in edge.t.items(): soup.t.setdefault('seam' if cls == 'carpaint' else cls, []).extend(tris)
    doors = spec.get('door')
    if doors:
        planes = door_planes(doors)
        depth = spec.get('door_depth', W * .5 - .26)
        yh, yl, yt, zs, zb, ya, zt = doors
        zp = (zs + zb) / 2
        skin = max(abs(p[:, 0]).max() for p, _, _ in soup.t['carpaint'] if zs < p[:, 2].mean() < zb - .15 and yh < p[:, 1].mean() < yl)
        gap = [(co + no * .0045, no) for co, no in planes]
        # the lining takes part in the leaf, everything under the floor does not
        for side, role in ((-1, 'driver'), (1, 'passenger')):
            inner = soup.t.pop('cabin_lining', [])
            soup.t['lining_tmp'] = inner
            soup, leaf = split_planes(soup, side, planes, depth)
            for s in (soup, leaf):
                if 'lining_tmp' in s.t: s.t['cabin_lining'] = s.t.pop('lining_tmp')
            edge, leaf = split_planes(leaf, side, gap, depth)
            for cls, tris in edge.t.items(): soup.t.setdefault(cls if cls in ('glass', 'cabin_lining', 'underbody') else 'seam', []).extend(tris)
            if spec.get('mirrors'):
                mirror(leaf, side * spec['mirrors'][0], spec['mirrors'][1], spec['mirrors'][2], side)
            pivot = empty('front_door_' + role, (side * skin, yh, zp), root)
            emit(leaf, f'door_{role}_body', pivot, images=images)
            at = pivot.location
            for label, p in (('front_grip_outer_', (side * (skin + .02), yl - .17, zb - spec.get('grip', .1))),
                             ('front_grip_inner_', (side * (skin - .14), (yh + yl) / 2, zb - .10)),
                             ('front_door_back_', (side * skin, yl, zp))):
                empty(label + role, Vector(p) - at, pivot)
            print('DOOR', role, leaf.count(), 'skin', round(skin, 3))
    emit(soup, 'body_' + name, root, images=images)
    for k, s in lamps.items(): emit(s, f'{k}_{name}', root, images=images)
    tris = soup.count()
    if spec.get('extras'): spec['extras'](sys.modules[__name__], root)
    i = 0
    for y, tr in ((yf, track_f), (yr, track_r)):
        for side in (-1, 1):
            s = wheel(r, w, spec['wheel'], lod, side)
            o = emit(s, f'wheel{i}_{name}', root, origin=(0, 0, 0))
            o.location = (side * tr, y, r)
            i += 1
    dst = out / ('hi' if lod == 'hi' else '') / (name + '.glb')
    dst.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.view_layer.update()
    total = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print('BUILT', name, lod, 'tris', total, 'body', tris, {k: len(v) for k, v in soup.t.items()}, 'head', lamps['head'].count(), 'tail', lamps['tail'].count())
    bpy.ops.export_scene.gltf(filepath=str(dst), export_format='GLB', export_yup=True, export_apply=False,
                              export_cameras=False, export_lights=False, export_image_format='AUTO')


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    build(Path(a[0]), Path(a[1]), a[2], a[3])
