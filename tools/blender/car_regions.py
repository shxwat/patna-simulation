"""Outlines and fittings for build_indian_cars.py. Outlines are in pixels of the downloaded atlas as drawn at the
size given per material (y down); the last outline that contains a point decides its finish, None leaves a hole."""
import math

import numpy as np


def arc(points, r):
    """Polygon with rounded corners."""
    out = []
    n = len(points)
    for i, p in enumerate(points):
        p = np.array(p, float); a = np.array(points[i - 1], float) - p; b = np.array(points[(i + 1) % n], float) - p
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        k = min(r, la * .45, lb * .45)
        p0, p1 = p + a / la * k, p + b / lb * k
        for t in np.linspace(0, 1, 5):
            out.append(tuple((1 - t) ** 2 * p0 + 2 * t * (1 - t) * p + t * t * p1))
    return out


def rect(x0, y0, x1, y1, r=0):
    p = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    return arc(p, r) if r else p


def disc(x, y, rx, ry=None, n=24):
    return [(x + rx * math.cos(k * 2 * math.pi / n), y + (ry or rx) * math.sin(k * 2 * math.pi / n)) for k in range(n)]


def line(points, w):
    """Closed ribbon along an open polyline."""
    p = np.array(points, float)
    d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True)
    n = np.column_stack([-d[:, 1], d[:, 0]]) * w / 2
    return [tuple(v) for v in p + n] + [tuple(v) for v in (p - n)[::-1]]


def shift(regions, dx=0, dy=0):
    return [(c, [(x + dx, y + dy) for x, y in p]) for c, p in regions]


def flip(regions, width):
    return [(c, [(width - x, y) for x, y in p][::-1]) for c, p in regions]


# ---------------------------------------------------------------- Maruti Omni
OMNI = {
    'body': (1400, 'carpaint', [
        ('underbody', rect(90, 375, 650, 625)), ('underbody', rect(0, 1268, 255, 1400)), ('underbody', rect(0, 1195, 262, 1268)),
        ('chrome', rect(465, 15, 545, 120)),
        ('seam', line([(855, 8), (856, 368)], 1.8)), ('seam', line([(1117, 8), (1119, 120), (1121, 368)], 1.8)),
        ('seam', line([(1385, 92), (1377, 160), (1371, 232)], 1.8)), ('seam', line([(612, 214), (855, 211)], 1.4)),
        ('black_plastic', rect(1064, 157, 1090, 193, 6)), ('black_plastic', rect(1150, 177, 1190, 192, 5)),
        ('black_plastic', rect(1117, 304, 1128, 326, 3)),
        ('black_plastic', rect(775, 1228, 930, 1244)),
        ('seam', line([(672, 1196), (662, 1318), (1040, 1318), (1028, 1196)], 1.8)),
    ]),
    'plastic': (1400, 'black_plastic', [
        ('stripe_grey', rect(14, 100, 56, 600)), ('stripe_dark', rect(24, 100, 28, 600)), ('stripe_dark', rect(42, 100, 46, 600)),
        ('tail_lens', rect(92, 26, 193, 118, 8)), ('amber_indicator', rect(209, 26, 290, 118, 6)), ('reflector_red', rect(306, 26, 383, 118, 6)),
        ('amber_indicator', rect(122, 195, 192, 209, 3)), ('amber_indicator', rect(465, 195, 537, 209, 3)),
        ('gloss_black', rect(28, 805, 532, 902)), ('grey_metal', line([(40, 822), (520, 822)], 3)), ('grey_metal', line([(110, 833), (450, 833)], 3)),
    ]),
    'glass': (1400, 'glass', [
        ('head_lens', rect(40, 990, 212, 1170)), ('mirror_chrome', rect(205, 875, 368, 972)),
    ]),
}


def omni(lib, soup, lod):
    pass


# ---------------------------------------------------------------- Maruti Eeco
def van_side():
    glass = [arc([(268, 580), (426, 588), (438, 836), (332, 824), (268, 705)], 14),
             arc([(500, 610), (690, 636), (688, 852), (498, 836)], 14), arc([(747, 628), (902, 650), (896, 852), (744, 846)], 14)]
    frame = [arc([(222, 562), (424, 570), (442, 590), (450, 888), (335, 888), (292, 858), (222, 690)], 18),
             arc([(486, 590), (704, 612), (698, 904), (482, 892)], 18), arc([(734, 606), (916, 628), (908, 910), (730, 898)], 18)]
    return [
        ('black_plastic', [(270, -20), (745, -20), (738, 42), (278, 42)]),
        ('black_plastic', [(-20, 0), (96, 14), (92, 112), (72, 122), (66, 284), (12, 288), (-20, 60)]),
        ('black_plastic', [(900, 88), (990, 88), (990, 330), (944, 330), (944, 150), (905, 136)]),
        ('photo', [(30, 292), (63, 288), (58, 386), (42, 392), (30, 380)]),
        ('tail_lens', [(944, 334), (990, 334), (990, 546), (944, 550)]),
        ('amber_indicator', disc(181, 396, 9, 12)),
        ('stripe_orange', [(320, 384), (345, 379), (462, 386), (604, 442), (764, 520), (942, 566), (942, 580), (742, 535), (592, 472), (472, 432), (352, 414)]),
        ('stripe_dark', [(470, 381), (562, 379), (702, 440), (832, 489), (944, 530), (944, 556), (822, 516), (690, 466), (562, 412)]),
        ('gloss_black', rect(730, 404, 944, 450, 3)),
        ('seam', line([(205, 246), (205, 420), (208, 562)], 2)), ('seam', line([(468, 92), (467, 400), (464, 918)], 2)),
        ('seam', line([(468, 98), (708, 103), (724, 112), (730, 150), (731, 404)], 2)), ('seam', line([(728, 450), (720, 918)], 2)),
        ('seam', line([(404, 92), (408, 205), (430, 250), (464, 254)], 1.8)),
        ('chrome', arc(rect(402, 392, 452, 494), 14)), ('gloss_black', arc(rect(409, 440, 446, 482), 8)),
        ('chrome', arc(rect(486, 394, 538, 498), 14)), ('gloss_black', arc(rect(500, 404, 522, 490), 8)),
        *[('gloss_black', p) for p in frame], *[('glass', p) for p in glass],
    ]


EECO = {
    'Material': (966, 'carpaint', van_side()),
    'Material_2': (966, 'carpaint', flip(van_side(), 966)),
    'Material_1': (966, 'carpaint', [
        ('black_plastic', [(-20, -20), (986, -20), (986, 299), (738, 297), (724, 287), (246, 287), (228, 297), (-20, 299)]),
        ('photo', arc([(192, 118), (728, 118), (728, 226), (192, 226)], 10)), ('photo', disc(134, 172, 48)), ('photo', disc(792, 172, 48)),
        ('photo', arc([(246, 288), (724, 288), (752, 388), (204, 388)], 14)),
        ('photo', arc([(-6, 308), (226, 298), (216, 365), (160, 428), (-6, 424)], 8)), ('photo', arc([(972, 308), (734, 298), (744, 365), (806, 428), (972, 424)], 8)),
        ('head_lens', disc(126, 372, 30)), ('head_lens', disc(832, 372, 30)),
        ('seam', line([(44, 436), (66, 632)], 2)), ('seam', line([(918, 436), (906, 632)], 2)),
        ('gloss_black', arc([(58, 630), (922, 630), (906, 696), (842, 918), (150, 918), (138, 896), (62, 690)], 16)),
        ('glass', arc([(88, 662), (890, 662), (822, 896), (172, 896)], 14)),
    ]),
    'Material_4': (966, 'carpaint', [
        ('black_plastic', [(-20, -20), (986, -20), (986, 262), (904, 256), (890, 196), (76, 196), (62, 256), (-20, 262)]),
        ('photo', arc([(-10, 266), (63, 262), (60, 400), (44, 470), (-10, 498)], 8)), ('photo', arc([(976, 266), (904, 262), (908, 400), (922, 470), (976, 498)], 8)),
        ('tail_lens', rect(8, 326, 56, 362, 6)), ('tail_lens', rect(908, 326, 960, 362, 6)),
        ('tail_lens', arc([(4, 428), (52, 428), (40, 468), (4, 488)], 6)), ('tail_lens', arc([(962, 428), (914, 428), (926, 468), (962, 488)], 6)),
        ('gloss_black', arc([(270, 372), (702, 372), (696, 400), (276, 400)], 6)),
        ('seam', line([(76, 196), (72, 560)], 2)), ('seam', line([(890, 196), (896, 560)], 2)), ('seam', line([(72, 408), (896, 408)], 2)),
        ('gloss_black', arc([(94, 582), (862, 582), (894, 624), (846, 898), (130, 898), (76, 624)], 24)),
        ('glass', arc([(110, 602), (846, 602), (872, 632), (828, 880), (148, 880), (98, 632)], 20)),
    ]),
    'Material_3': (1, 'carpaint', []), 'Material_5': (1, 'underbody', []), 'Material_6': (1, 'underbody', []), 'Material_7': (1, 'glass', []),
}


def scrub_eeco(img):
    """Lay a clean piece of the grille over the maker's emblem (pixel rows run bottom up)."""
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1].copy()
    k = w / 966
    y0, y1, x0, x1 = (int(v * k) for v in (292, 372, 436, 520))
    px[y0:y1, x0:x1] = px[y0:y1, x0 - (x1 - x0) - 8:x1 - (x1 - x0) - 8]
    img.pixels = px[::-1].ravel()
    img.update()


def eeco(lib, soup, lod):
    pass


# ---------------------------------------------------------------- Maruti 800
def hatch_side_a():
    return [
        ('black_plastic', [(-5, 425), (86, 425), (98, 521), (40, 518), (-5, 518)]), ('black_plastic', [(752, 425), (830, 425), (830, 533), (716, 531), (748, 497)]),
        ('head_lens', arc([(34, 521), (70, 523), (62, 561), (36, 575)], 5)), ('tail_lens', arc([(782, 535), (816, 534), (808, 580), (780, 580)], 4)),
        ('amber_indicator', rect(177, 563, 212, 577, 4)),
        ('black_plastic', rect(400, 558, 445, 574, 6)), ('black_plastic', rect(582, 556, 645, 572, 6)),
        ('seam', line([(612, 446), (622, 492), (660, 526), (706, 612)], 1.8)),
        ('stripe_dark', line([(98, 521), (120, 533), (150, 538), (196, 520), (222, 498)], 2)),
    ]


def hatch_side_b():
    return [
        ('black_plastic', [(748, 790), (830, 790), (830, 884), (806, 885), (734, 882)]), ('black_plastic', [(10, 812), (86, 812), (118, 889), (10, 892)]),
        ('head_lens', arc([(768, 882), (812, 884), (812, 936), (776, 924)], 5)), ('tail_lens', arc([(24, 893), (46, 893), (48, 937), (24, 937)], 4)),
        ('amber_indicator', rect(635, 923, 667, 937, 4)),
        ('black_plastic', rect(388, 917, 447, 932, 6)), ('black_plastic', rect(183, 919, 242, 934, 6)),
        ('seam', line([(228, 803), (216, 852), (178, 886), (128, 970)], 1.8)),
    ]


M800 = {
    'car_texture': (1400, None, [
        ('carpaint', rect(0, 60, 372, 392)), ('black_plastic', rect(0, 60, 372, 166)),
        ('tail_lens', arc([(18, 168), (62, 168), (53, 222), (30, 222)], 4)), ('tail_lens', arc([(364, 168), (319, 168), (330, 222), (352, 222)], 4)),
        ('reverse_glass_lamp', disc(39, 192, 9)), ('reverse_glass_lamp', disc(342, 192, 9)),
        ('seam', line([(66, 166), (66, 258)], 1.6)), ('seam', line([(316, 166), (316, 258)], 1.6)), ('gloss_black', rect(178, 210, 204, 224, 4)),
        ('carpaint', rect(440, 60, 810, 398)), ('black_plastic', rect(440, 60, 810, 160)),
        ('gloss_black', rect(440, 160, 810, 212)),
        *[('grey_metal', line([(532, y), (722, y)], 2)) for y in (172, 181, 190, 199)],
        ('head_lens', arc([(452, 166), (522, 166), (526, 204), (456, 206)], 6)), ('head_lens', arc([(798, 166), (730, 166), (726, 204), (796, 206)], 6)),
        ('amber_indicator', rect(476, 122, 516, 137, 4)), ('amber_indicator', rect(735, 122, 775, 137, 4)),
        ('seam', line([(462, 214), (790, 214)], 1.8)),
        ('carpaint', rect(832, 70, 1094, 440)),
        ('carpaint', [(0, 425), (832, 425), (832, 620), (700, 745), (350, 745), (225, 625), (0, 590)]), *hatch_side_a(),
        ('carpaint', [(0, 790), (600, 790), (600, 800), (832, 800), (832, 945), (600, 990), (480, 1095), (130, 1095), (0, 980)]), *hatch_side_b(),
        ('underbody', rect(88, 800, 214, 872)), ('underbody', rect(622, 802, 746, 880)),
        ('underbody', rect(1100, 0, 1400, 550)),
    ]),
    'windows': (1, 'glass', []),
    'mirrors': (1, lambda p, n, *a: 'mirror_chrome' if n[1] > .8 else 'black_plastic', []),
}


def m800(lib, soup, lod):
    # drip rail and window surrounds the source leaves out
    pass


# ---------------------------------------------------------------- Hindustan Ambassador
def ambassador_colour(rgb, p, n):
    r, g, b = rgb
    front, z = p[1] < 0, p[2]
    if abs(p[0]) < .68 and abs(p[1]) < 1.25 and .3 < z < 1.42 and not (r < .1 and .02 < g < .25 and b < .1):
        return None   # its low cabin; the game fits its own
    if r > .75 and g > .75:
        if front: return 'head_lens' if z > .5 else 'chrome'
        return 'reverse_glass_lamp' if abs(p[0]) > .45 and z > .5 else 'chrome'
    if r > .5 and g > .2: return 'black_plastic' if abs(p[0]) < .3 and not front else 'amber_indicator'
    if r > .6: return 'tail_lens'
    if g > r * 1.6 + .01: return 'carpaint'
    if r > .1 and r > g * 1.7: return None
    if z < .3: return 'underbody'
    if r < .06: return 'black_plastic'
    return 'chrome'


def taxi(lib, soup, lod):
    """Roof lamp with TAXI on both faces."""
    import bpy
    y, z = -.30, 1.585
    lib.box(soup, 'black_plastic', (-.20, y - .06, z - .03), (.20, y + .06, z + .012), .01)
    lib.box(soup, 'white_sign', (-.17, y - .045, z + .01), (.17, y + .045, z + .125), .02)
    for s in (-1, 1):
        cu = bpy.data.curves.new('t', 'FONT'); cu.body = 'TAXI'; cu.size = .105; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.resolution_u = 2
        o = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(o)
        lib.select([o], o); bpy.ops.object.convert(target='MESH')
        me = o.data; me.calc_loop_triangles()
        for t in me.loop_triangles:
            q = np.array([(-s * me.vertices[v].co.x, y + s * .0465, z + .068 + me.vertices[v].co.y) for v in t.vertices])
            if np.cross(q[1] - q[0], q[2] - q[0])[1] * s < 0: q = q[::-1]
            soup.add('gloss_black', q, [(0, s, 0)] * 3)


# ---------------------------------------------------------------- Tata Nano
def nano_plastic(p, n, *a):
    x, y, z = p
    if abs(x) < .6 and -1.05 < y < 1.2 and z > .33: return None
    return 'black_plastic' if z > .22 else 'underbody'


def nano_chrome(p, n, *a):
    x, y, z = p
    if abs(x) < .15 and y > 1.1 or abs(x) > .6 and z < .6: return None   # maker's emblems
    if y < -.9 and abs(x) > .3 and .5 < z < 1.02: return 'head_lens'
    if abs(x) > .7 and z > .9: return 'mirror_chrome'
    return 'chrome'


NANO = {
    'carpaint': (1, 'carpaint', []), 'outdoor_plastic': (1, 'black_plastic', []), 'plastic_mat': (1, nano_plastic, []),
    'Architectural_Glass': (1, None, []), 'Transparent_Glass': (1, 'glass', []), 'chrome': (1, nano_chrome, []),
    'chrome_red': (1, 'tail_lens', []), 'red_glass': (1, 'amber_indicator', []), 'chrome_orage': (1, 'amber_indicator', []),
}

# ---------------------------------------------------------------- Honda City
CITY = {
    'Body': (1, 'carpaint', []), 'Black100': (1, 'black_plastic', []), 'Black80_Blin': (1, 'gloss_black', []),
    'Black80_lambert': (1, 'black_plastic', []), 'bodyList1': (1, 'seam', []), 'Chrome': (1, 'chrome', []),
    'Kaca': (1, 'glass', []), 'knalpot': (1, 'grey_metal', []), 'TransLampu': (1, None, []),
    'Lamp_1Material': (644, lambda p, n, *a: 'photo' if p[2] < .62 or abs(p[0]) < .44 and p[1] < 0 else 'head_photo' if p[1] < 0 else 'tail_photo', []),
}


# ---------------------------------------------------------------- Tata Ace, modelled here
def ace_cab(lib, lod):
    import bpy
    prof = [(-1.80, .40), (-1.885, .47), (-1.90, .60), (-1.885, .84), (-1.845, .98), (-1.79, 1.05), (-1.23, 1.735), (-1.13, 1.81), (-1.0, 1.842),
            (-.52, 1.845), (-.44, 1.80), (-.42, 1.70), (-.42, .40)]
    dense = []
    for (a, b), (c, d) in zip(prof, prof[1:] + prof[:1]):
        k = max(1, int(math.hypot(c - a, d - b) / .12))
        dense += [(a + (c - a) * i / k, b + (d - b) * i / k) for i in range(k)]
    P = np.array(dense)
    t = np.roll(P, -1, 0) - np.roll(P, 1, 0); t /= np.linalg.norm(t, axis=1, keepdims=True)
    nrm = np.column_stack([-t[:, 1], t[:, 0]])
    hw, rho, steps = .74, .075, (5 if lod == 'hi' else 3)
    narrow = lambda z: 1 - .11 * max(0, (z - 1.0) / .85) ** 1.15
    cols = []
    for th in np.linspace(-math.pi / 2, 0, steps + 1): cols.append((-(hw - rho) + rho * math.sin(th), rho * (1 - math.cos(th))))
    cols += [(-.42, 0), (0, 0), (.42, 0)]
    cols += [(-x, d) for x, d in cols[:steps + 1][::-1]]
    verts, faces, uvs, mats = [], [], [], []

    def put(q, uv, mat):
        faces.append(tuple(range(len(verts), len(verts) + len(q)))); verts.extend(q); uvs.extend(uv); mats.append(mat)
    rows = [[(x * narrow(p[1] - n[1] * d), p[0] - n[0] * d, p[1] - n[1] * d) for x, d in cols] for p, n in zip(P, nrm)]
    side_uv = lambda v: ((v[1] + 2) / 4, 1 - v[2] / 4)
    face_uv = lambda v: ((v[0] + 2) / 4, 1 - v[2] / 4)
    N = len(P)
    for i in range(N):
        j = (i + 1) % N
        ny = (nrm[i][0] + nrm[j][0]) / 2
        low, y = (nrm[i][1] + nrm[j][1]) / 2 < -.5, (P[i][0] + P[j][0]) / 2
        mat = 4 if low else 1 if ny < -.45 else 2 if ny > .8 else 3
        for c in range(len(cols) - 1):
            q = [rows[i][c], rows[i][c + 1], rows[j][c + 1], rows[j][c]]
            if low and abs(y + 1.2) < .36 and min(abs(v[0]) for v in q) > .4: continue   # wheel arch
            put(q, [face_uv(v) for v in q], mat)
    for col, s in ((0, -1), (-1, 1)):
        q = [rows[i][col] for i in range(N)]
        ymid = -1.1
        # fan from a belt line keeps the tumblehome crease along the window sill
        from mathutils import Vector
        from mathutils.geometry import delaunay_2d_cdt
        flat = [Vector((v[1], v[2])) for v in q]
        extra = [Vector((y, z)) for z in (.7, 1.0, 1.2, 1.4, 1.6) for y in np.linspace(-1.75, -.5, 9)]
        extra = [e for e in extra if lib_inside([tuple(v) for v in flat], *e)]
        out, _, tri, *_ = delaunay_2d_cdt(flat + extra, [], [tuple(range(N))], 1, 1e-6)
        for f in tri:
            v = [(s * hw * narrow(out[k][1]), out[k][0], out[k][1]) for k in f]
            put(v, [side_uv(a) for a in v], 0)
    me = bpy.data.meshes.new('cab'); me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    lay = me.uv_layers.new(name='UVMap')
    lay.data.foreach_set('uv', np.array(uvs, dtype=np.float32).ravel())
    for m in ('side', 'front', 'back', 'roof', 'under'): me.materials.append(bpy.data.materials.new(m))
    me.polygons.foreach_set('material_index', mats)
    o = bpy.data.objects.new('cab', me); bpy.context.scene.collection.objects.link(o)
    lib.select([o], o)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=.0005); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(42))
    return o


def lib_inside(poly, x, y):
    hit = False
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0: hit = not hit
    return hit


mm = lambda pts: [((a + 2) * 1000, b * 1000) for a, b in pts]
ACE = {
    'side': (4000, 'carpaint', [
        ('black_plastic', mm([(-2, .3), (0, .3), (0, .52), (-2, .52)])),
        ('gloss_black', arc(mm([(-1.70, 1.055), (-1.20, 1.695), (-.57, 1.705), (-.555, 1.055)]), 45)),
        ('glass', arc(mm([(-1.645, 1.08), (-1.19, 1.668), (-.595, 1.68), (-.58, 1.08)]), 35)),
        ('gloss_black', mm([(-1.44, 1.08), (-1.42, 1.08), (-1.42, 1.40), (-1.44, 1.375)])),
        ('seam', line(mm([(-1.61, 1.02), (-1.60, .80), (-1.575, .52)]), 6)), ('seam', line(mm([(-.53, 1.74), (-.52, 1.05), (-.52, .52)]), 6)),
        ('seam', line(mm([(-1.68, 1.03), (-1.17, 1.72), (-.53, 1.74)]), 5)),
        ('black_plastic', arc(mm([(-.75, .955), (-.60, .955), (-.60, .995), (-.75, .995)]), 10)),
        ('stripe_orange', mm([(-1.48, .86), (-.95, .76), (-.56, .745), (-.56, .765), (-.93, .79)])),
        ('stripe_yellow', mm([(-1.30, .90), (-.90, .81), (-.56, .785), (-.56, .80), (-.88, .835)])),
        ('amber_indicator', disc(380, 900, 26, 14)),
        ('black_plastic', disc(800, 270, 395, n=40)), (None, disc(800, 270, 345, n=40)),
    ]),
    'front': (4000, 'carpaint', [
        ('black_plastic', mm([(-1, .3), (1, .3), (1, .56), (-1, .56)])),
        ('gloss_black', arc(mm([(-.70, .665), (.70, .665), (.69, .875), (-.69, .875)]), 30)),
        ('grey_metal', mm([(-.36, .715), (.36, .715), (.36, .727), (-.36, .727)])), ('grey_metal', mm([(-.36, .765), (.36, .765), (.36, .777), (-.36, .777)])),
        ('grey_metal', mm([(-.36, .815), (.36, .815), (.36, .827), (-.36, .827)])),
        ('amber_indicator', arc(mm([(.63, .69), (.685, .69), (.675, .85), (.63, .85)]), 10)), ('amber_indicator', arc(mm([(-.63, .69), (-.685, .69), (-.675, .85), (-.63, .85)]), 10)),
        ('gloss_black', arc(mm([(-.675, 1.02), (.675, 1.02), (.60, 1.735), (-.60, 1.735)]), 50)),
        ('glass', arc(mm([(-.64, 1.065), (.64, 1.065), (.575, 1.70), (-.575, 1.70)]), 45)),
        ('seam', line(mm([(-.69, .975), (.69, .975)]), 6)),
        ('gloss_black', arc(mm([(-.4, .44), (.4, .44), (.4, .53), (-.4, .53)]), 15)),
    ]),
    'back': (4000, 'carpaint', [
        ('gloss_black', arc(mm([(-.42, 1.22), (.42, 1.22), (.40, 1.64), (-.40, 1.64)]), 40)), ('glass', arc(mm([(-.39, 1.245), (.39, 1.245), (.375, 1.615), (-.375, 1.615)]), 35)),
    ]),
    'roof': (4000, 'carpaint', []), 'under': (4000, 'underbody', []),
}


def ace(lib, soup, lod):
    soup.extend(lib.cut(ace_cab(lib, lod), 'Ace'))
    B = lambda c, a, b, r=.01: lib.box(soup, c, a, b, r)
    # wipers, steps, bumper lip
    for x in (-.32, .24): B('gloss_black', (x - .02, -1.80, 1.075), (x + .30, -1.775, 1.088), .003)
    for s in (-1, 1):
        lib.lamp(soup, s * .515, -1.888, .77, .078, True, lod=lod)
        B('black_plastic', (s * .60, -.66, .36), (s * .74, -.46, .41))
    # load body: floor, ribbed sides and tailgate on a ladder chassis
    f, top, y0, y1, w = .615, .985, -.345, 1.875, .745
    B('load_bed', (-w + .03, y0, f - .05), (w - .03, y1, f), .006)
    if True:
        for x in np.linspace(-.6, .6, 9): B('grey_metal', (x - .012, y0 + .03, f), (x + .012, y1 - .04, f + .008), .003)
    for s in (-1, 1):
        B('carpaint', (s * (w - .028), y0, f - .07), (s * w, y1, top), .008)
        for z in (f + .07, f + .20): B('carpaint', (s * w, y0 + .02, z), (s * (w + .016), y1 - .02, z + .055), .008)
        for y in np.linspace(y0 + .06, y1 - .06, 5): B('carpaint', (s * w, y - .025, f - .06), (s * (w + .024), y + .025, top + .01), .008)
        for y in (y0 + .62, y0 + 1.36): B('black_plastic', (s * (w + .018), y - .03, top - .10), (s * (w + .036), y + .03, top - .03), .006)
        B('grey_metal', (s * .34, -1.6, .42), (s * .40, 1.82, .54), .006)
        B('underbody', (s * .56, 1.18, .28), (s * .73, 1.20, .56), .004)
        # tail lamps under the bed
        B('black_plastic', (s * .44, 1.835, .44), (s * .72, 1.875, .56), .01)
        B('tail_lens', (s * .60, 1.868, .455), (s * .705, 1.885, .545), .006)
        B('amber_indicator', (s * .53, 1.868, .455), (s * .59, 1.885, .545), .005)
        B('reverse_glass_lamp', (s * .46, 1.868, .455), (s * .52, 1.885, .545), .005)
    B('carpaint', (-w, y1 - .03, f - .07), (w, y1, top), .008)
    for z in (f + .05, f + .17, f + .29): B('carpaint', (-w + .05, y1, z), (w - .05, y1 + .014, z + .05), .008)
    for s in (-1, 1):
        for k in range(3): B('stripe_yellow' if k % 2 == 0 else 'reflector_red', (s * (.32 + k * .11), y1 + .012, f + .175), (s * (.40 + k * .11), y1 + .017, f + .215), .002)
    # head board with the usual tubular rack
    B('carpaint', (-w, y0, f - .07), (w, y0 + .03, top), .008)
    for x in (-.70, -.35, 0, .35, .70): B('carpaint', (x - .016, y0 + .002, top - .02), (x + .016, y0 + .032, 1.56), .01)
    for z in (1.16, 1.36, 1.545): B('carpaint', (-.716, y0, z - .015), (.716, y0 + .034, z + .015), .01)
    B('grey_metal', (-.36, 1.60, .44), (.36, 1.66, .52), .006); B('grey_metal', (-.36, .2, .44), (.36, .26, .52), .006)
    B('black_plastic', (.42, .05, .30), (.70, .52, .50), .03)      # fuel tank
    B('grey_metal', (-.70, .06, .32), (-.45, .36, .50), .02)       # battery box
    B('underbody', (-.05, -1.1, .24), (.05, .9, .30), .01)         # propeller shaft
    B('underbody', (-.60, .84, .22), (.60, .96, .32), .03)         # rear axle
    B('chrome', (.30, 1.0, .25), (.34, 1.84, .29), .015)           # exhaust
    # cabin: bench, dash, wheel, floor
    B('cabin_lining', (-.68, -1.62, .50), (.68, -.44, .54), .01)
    for s in (-1, 1):
        B('seat_grey', (s * .10, -1.12, .72), (s * .62, -.66, .86), .04); B('seat_grey', (s * .10, -.72, .84), (s * .62, -.60, 1.36), .04)
        B('underbody', (s * .08, -1.10, .52), (s * .64, -.62, .73), .02)
        B('seat_grey', (s * .24, -.70, 1.36), (s * .48, -.61, 1.52), .03)
    B('black_plastic', (-.68, -1.82, .82), (.68, -1.52, 1.045), .04); B('gloss_black', (-.52, -1.525, .96), (-.22, -1.50, 1.06), .02)
    B('black_plastic', (-.42, -1.56, .84), (-.34, -1.42, .96), .02)


def ace_wheel(lib, parent):
    """Steering wheel as its own part, so it turns with the driver's hands."""
    s = lib.Soup()
    lib.lathe(s, 'gloss_black', [(.205 + .013 * math.cos(a), .013 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 9)], 28, (0, 0, 0), axis=1)
    lib.lathe(s, 'black_plastic', [(.001, .02), (.045, .012), (.05, -.01), (.001, -.012)], 16, (0, 0, 0), axis=1)
    for a in (0, math.pi, -math.pi / 2):
        c, d = math.cos(a), math.sin(a)
        lib.box(s, 'gloss_black', (min(0, c * .2) - .012 * abs(d), -.006, min(0, d * .2) - .012 * abs(c)), (max(0, c * .2) + .012 * abs(d), .006, max(0, d * .2) + .012 * abs(c)), .004)
    lib.lathe(s, 'black_plastic', [(.03, -.40), (.03, -.01)], 12, (0, 0, 0), axis=1)     # column down to the dash
    o = lib.emit(s, 'int_wheel_rim', parent)
    o.location = (-.36, -1.17, 1.12); o.rotation_euler = (math.radians(52), 0, 0)


# door: hinge y, latch y, latch y at the roof, sill, belt, y and z of the frame's top front corner
CARS = {
    'Omni': dict(source='omni', turn=180, size=(1.41, 3.37, 1.64), regions=OMNI, unmeasured=('Cube.003',), wheels=[f'Cylinder.00{i}_{m}_0' for i in (1, 2, 3, 4) for m in ('tires', 'body')],
                 axles=(.272, .155, .622, .622, -1.002, 1.031), bevel=.012, smooth=34, arch=1.13, door=(-1.465, -.455, -.483, .27, 1.02, -1.10, 1.545), wheel=dict(rim=.172, metal='rim_steel', holes=(15, .115, .137, .55), cap=(.34, 'grey_metal'), nuts=4), model=omni),
    'Eeco': dict(source='eeco', turn=90, size=(1.475, 3.675, 1.80), regions=EECO, wheels=('Object_10', 'Object_11'),
                 axles=(.29, .165, .652, .652, -1.245, 1.330), weld=.004, bevel=.055, smooth=30, photo={'photo': ('Material_1', 1024, scrub_eeco)},
                 wheel=dict(rim=.186, metal='rim_steel', holes=(8, .118, .148, .42), cap=(.3, 'black_plastic'), nuts=4), model=eeco, mirrors=(.72, -.98, 1.12), arch=1.3, door=(-1.095, -.083, -.1, .43, 1.32, -.657, 1.69)),
    'M800': dict(source='m800', turn=90, size=(1.44, 3.335, 1.405), regions=M800, unmeasured=('mirror', 'tire_'), drop=('decor', 'seat', 'steering', 'handle'),
                 wheels=[f'tire_{k}_wheel_0' for k in ('bl', 'br', 'fl', 'fr')], axles=(.268, .15, .615, .615, -1.037, 1.231), weld=.003, bevel=.03, smooth=30,
                 wheel=dict(rim=.168, metal='rim_steel', holes=(12, .112, .136, .5), cap=(.5, 'grey_metal')), model=m800, arch=1.2, door=(-.56, .36, .345, .245, .96, -.09, 1.36)),
    'Ambassador': dict(source='amby', turn=-90, size=(1.90, 4.325, 1.593), regions={'blinn2': (1, 'glass', [])}, colour=ambassador_colour,
                       wheels=[k + '_blinn1_0' for k in ('FrontWheelR', 'FrontWheelL', 'RearWheelR', 'RearWheelL')], axles=(.316, .165, .735, .735, -1.452, 1.077), smooth=42,
                       wheel=dict(rim=.205, metal='rim_steel', holes=(12, .15, .165, .5), cap=(.62, 'chrome'), dish=.05), arch=1.17, door=(-.93, .05, .05, .34, 1.05, -.62, 1.465), shut_lines=[(.056, .66, .60, .34, 1.05, .056, 1.465)], decimate={'lo': {'blinn1': .8}}),
    'Nano': dict(source='nano', turn=90, size=(1.74, 3.099, 1.652), regions=NANO, wheels=('Object_50', 'Object_52'), drop=('Object_5', 'Object_7', 'Object_9', 'Object_12', 'Object_58', 'Object_54', 'Object_56'), exact_drop=True,
                 drop_mats=('lether_polyuretan', 'sedacky', 'speaker', 'wood', 'kuze_nova', 'carpet', 'centralni_display', 'plastic_mat_red', 'kuze_nova_cerna', 'perfored_leadher', 'radio', 'klimatizace'),
                 axles=(.245, .15, .655, .655, -1.057, 1.206), smooth=40, wheel=dict(rim=.158, metal='rim_steel', holes=(12, .108, .128, .5), cap=(.4, 'black_plastic'), nuts=0), door=(-.696, .195, .26, .35, 1.235, -.216, 1.585),
                 decimate={'hi': {'carpaint': .55, 'plastic_mat': .35, 'chrome_red': .25, 'chrome': .3}, 'lo': {'carpaint': .19, 'plastic_mat': .12, 'chrome_red': .08, 'chrome': .1, 'chrome_orage': .3, 'outdoor_plastic': .5, 'Transparent_Glass': .5}}),
    'City': dict(source='city', turn=0, size=(1.695, 4.44, 1.495), regions=CITY, unmeasured=('spion',), wheels=('tyre_ban_Material_0',), drop=('shadow', 'grilleEmblem', 'rearEmblem', 'license', 'TransLampu', 'spion_Black80_lambert'),
                 axles=(.318, .185, .748, .748, -1.30, 1.316), smooth=40, photo={k: ('Lamp_1Material', 1024, None) for k in ('photo', 'head_photo', 'tail_photo')},
                 wheel=dict(rim=.215, metal='rim_alloy', holes=(10, .075, .19, .62), cap=(.24, 'grey_metal'), dish=.2, face=.55), door=(-.885, .21, .27, .30, 1.04, -.28, 1.425), decimate={'lo': {'Chrome': .35, 'Black80_Blin': .5, 'bodyList1': .5, 'Body': .75}}),
    'Ace': dict(size=(1.5, 3.8, 1.845), regions=ACE, axles=(.268, .15, .625, .625, -1.20, .90), wheel=dict(rim=.17, metal='rim_steel', holes=(10, .11, .138, .5), cap=(.34, 'grey_metal'), nuts=4),
                floor=(-1.5, 1.8, .33), model=ace, extras=ace_wheel, mirrors=(.735, -1.56, 1.13), door=(-1.60, -.525, -.535, .53, 1.03, -1.17, 1.72), door_depth=.60),
}


CARS['AmbyTaxi'] = {**CARS['Ambassador'], 'model': taxi}


def regions_for(name, mat):
    size, default, regions = CARS[name]['regions'].get(mat, (1, None, []))
    return size, default, regions
