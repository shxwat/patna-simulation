"""python build.py <out dir> [grid scale] [part,part]: meshes every panel at two levels of detail and writes parts.json + parts.bin.
Naming parts rebuilds only those and keeps the rest of an earlier run.
assemble.mjs turns those into the two GLBs. Needs numpy, scipy, scikit-image and fast-simplification."""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from sdf import corner_normals, grids

BODY, HEAD, TAIL, DOOR, WHEEL = 'body', 'head', 'tail', 'door', 'wheel'
CABIN, STEER_RIM, STEER_HUB = 'int_cabin', 'int_wheel_rim', 'int_wheel_hub'
FACE = (0, .30, 1.45), (.95, 1.12, 2.26)
# name, node, material, function, low corner, high corner, grid, triangles near, triangles far, mirrored
P = [
    ('body', BODY, None, 'shape', 'body', (0, .29, -2.32), (.96, 1.98, 2.26), .0050, 34000, 6500, 1),
    ('door', DOOR, None, 'shape', 'door', (.62, .38, -.21), (.96, 1.79, .80), .0045, 6500, 2600, 1),
    ('windscreen', BODY, 'glass_tint', 'parts', 'windscreen', (0, 1.18, .34), (.80, 1.78, 1.10), .006, 1100, 260, 1),
    ('rear_glass', BODY, 'glass_tint', 'parts', 'rear_glass', (0, 1.26, -2.12), (.74, 1.84, -1.84), .006, 700, 160, 1),
    ('glass_door', DOOR, 'glass_tint', 'parts', 'glass_door', (.68, 1.16, -.12), (.90, 1.74, .78), .005, 420, 110, 1),
    ('glass_rear', BODY, 'glass_tint', 'parts', 'glass_rear', (.66, 1.18, -1.88), (.90, 1.80, -.22), .005, 700, 180, 1),
    ('divider', BODY, 'black_plastic', 'parts', 'divider', (.68, 1.18, -.90), (.90, 1.78, -.64), .0035, 160, 40, 1),
    ('pillar_body', BODY, 'gloss_black', 'parts', 'pillar_body', (.68, 1.18, -1.18), (.90, 1.78, -.15), .003, 420, 100, 1),
    ('pillar_door', DOOR, 'gloss_black', 'parts', 'pillar_door', (.68, 1.18, -.20), (.90, 1.74, -.06), .003, 220, 50, 1),
    ('grille_frame', BODY, 'grille_black', 'parts', 'grille_frame', (0, .74, 1.98), (.52, 1.10, 2.24), .0030, 1800, 420, 1),
    ('louvres', BODY, 'grille_black', 'parts', 'louvres', (0, .78, 2.02), (.48, 1.06, 2.20), .0026, 1100, 260, 1),
    ('mouth_mesh', BODY, 'black_plastic', 'parts', 'mouth_mesh', (0, .43, 2.04), (.56, .68, 2.24), .0028, 2200, 420, 1),
    ('skid', BODY, 'satin_silver_skid_plate', 'parts', 'skid', (0, .30, 1.90), (.66, .54, 2.26), .0035, 1900, 420, 1),
    ('chin', BODY, 'black_plastic', 'parts', 'chin', (.52, .30, 1.66), (.96, .44, 2.20), .0035, 700, 160, 1),
    ('drl', HEAD, 'led_white', 'parts', 'drl', (.56, .67, 1.76), (.92, .75, 2.18), .0018, 1500, 120, 1),
    ('fog_ring', BODY, 'chrome', 'parts', 'fog_ring', (.64, .52, 1.88), (.80, .66, 2.18), .0018, 700, 140, 1),
    ('fog_lens', BODY, 'foglight_lens', 'parts', 'fog_lens', (.64, .52, 1.88), (.80, .66, 2.18), .0018, 420, 90, 1),
    ('fog_trim', BODY, 'black_plastic', 'parts', 'fog_trim', (.56, .52, 1.72), (.92, .68, 2.18), .0028, 600, 140, 1),
    ('lamp_lens', BODY, 'lamp_lens', 'parts', 'lamp_lens', (.46, .84, 1.66), (.93, 1.10, 2.18), .0045, 900, 0, 1),
    ('lamp_chrome', BODY, 'reflector', 'parts', 'lamp_chrome', (.48, .86, 1.70), (.86, 1.06, 2.16), .0019, 1000, 200, 1),
    ('lamp_shroud', BODY, 'lamp_housing', 'parts', 'lamp_shroud', (.47, .85, 1.66), (.92, 1.09, 2.16), .0028, 1800, 380, 1),
    ('lamp_led', HEAD, 'led_white', 'parts', 'lamp_led', (.47, .86, 1.66), (.92, 1.09, 2.17), .0020, 2600, 420, 1),
    ('lamp_ball', BODY, 'projector', 'parts', 'lamp_ball', (.62, .90, 1.80), (.86, 1.04, 2.12), .0020, 900, 160, 1),
    ('lamp_amber', BODY, 'amber_lens', 'parts', 'lamp_amber', (.52, .86, 1.96), (.72, .92, 2.16), .0022, 160, 40, 1),
    ('strip_door', DOOR, 'silver_trim', 'parts', 'strip_door', (.84, .56, -.20), (.95, .71, .69), .0026, 700, 120, 1),
    ('scoop_mesh', BODY, 'black_plastic', 'parts', 'scoop_mesh', (-.18, 1.17, 1.56), (.18, 1.25, 1.61), .0020, 2200, 160, 0),
    ('strip_body', BODY, 'silver_trim', 'parts', 'strip_body', (.84, .63, -.68), (.95, .72, -.17), .0026, 240, 60, 1),
    ('badge_rim', BODY, 'chrome', 'parts', 'badge_rim', (.80, .97, .77), (.93, 1.11, 1.05), .0020, 700, 120, 1),
    ('badge_mesh', BODY, 'black_plastic', 'parts', 'badge_mesh', (.80, .97, .77), (.93, 1.11, 1.05), .0016, 1500, 60, 1),
    ('handle_door', DOOR, 'carpaint', 'parts', 'handle_door', (.84, 1.09, -.16), (.93, 1.16, .08), .0022, 420, 90, 1),
    ('handle_rear', BODY, 'carpaint', 'parts', 'handle_rear', (.84, 1.11, -1.03), (.93, 1.18, -.79), .0022, 420, 90, 1),
    ('footstep', BODY, 'black_plastic', 'parts', 'footstep', (.62, .31, -.83), (.98, .40, .98), .0040, 6000, 0, 1),
    ('mirror_shell', DOOR, 'gloss_black', 'parts', 'mirror_shell', (.88, 1.20, .57), (1.12, 1.39, .72), .0030, 1300, 260, 1),
    ('mirror_foot', DOOR, 'black_plastic', 'parts', 'mirror_foot', (.72, 1.19, .54), (.97, 1.36, .76), .0030, 500, 110, 1),
    ('mirror_amber', DOOR, 'mirror_amber', 'parts', 'mirror_amber', (1.00, 1.25, .63), (1.12, 1.29, .72), .0018, 120, 30, 1),
    ('cabin_mirror', BODY, 'int_black', 'cabin', 'cabin_mirror', (-.15, 1.58, .40), (.15, 1.74, .53), .0028, 1300, 0, 0),
    ('dash_top', CABIN, 'int_black', 'cabin', 'dash_top', (-.81, .72, .60), (.81, 1.28, 1.08), .0036, 10000, 900, 0),
    ('dash_low', CABIN, 'int_beige', 'cabin', 'dash_low', (-.81, .72, .66), (.81, 1.14, 1.12), .0036, 3600, 260, 0),
    ('dash_strip', CABIN, 'int_silver', 'cabin', 'dash_strip', (-.81, 1.11, .66), (.81, 1.14, .78), .0024, 900, 60, 0),
    ('silver', CABIN, 'int_silver', 'cabin', 'silver', (-.74, .90, .60), (.74, 1.25, .74), .0018, 4000, 240, 0),
    ('stack_face', CABIN, 'int_gloss', 'cabin', 'stack_face', (-.18, .90, .59), (.18, 1.24, .67), .0020, 1200, 120, 0),
    ('screen_glass', CABIN, 'int_screen', 'cabin', 'screen_glass', (-.12, 1.07, .62), (.12, 1.22, .66), .0020, 60, 24, 0),
    ('buttons', CABIN, 'int_black', 'cabin', 'buttons', (-.74, .94, .60), (.74, 1.22, .74), .0016, 3600, 0, 0),
    ('dial_plate', CABIN, 'int_screen', 'cabin', 'dial_plate', (-.60, 1.08, .69), (-.20, 1.26, .74), .0024, 120, 40, 0),
    ('column', CABIN, 'int_black', 'cabin', 'column', (-.60, .94, .30), (-.20, 1.26, .70), .0032, 1700, 80, 0),
    ('wheel_rim', STEER_RIM, 'int_black', 'cabin', 'wheel_rim', (-.61, .98, .19), (-.19, 1.38, .44), .0032, 2600, 420, 0),
    ('wheel_hub', STEER_HUB, 'int_black', 'cabin', 'wheel_hub', (-.61, .98, .19), (-.19, 1.38, .44), .0026, 3200, 240, 0),
    ('wheel_silver', STEER_HUB, 'int_silver', 'cabin', 'wheel_silver', (-.61, .98, .19), (-.19, 1.38, .44), .0016, 1500, 0, 0),
    ('wheel_keys', STEER_HUB, 'int_gloss', 'cabin', 'wheel_keys', (-.61, .98, .19), (-.19, 1.38, .44), .0016, 1000, 0, 0),
    ('console', CABIN, 'int_black', 'cabin', 'console', (-.14, .52, -.08), (.14, 1.00, .76), .0036, 2800, 200, 0),
    ('brake_lever', CABIN, 'int_black', 'cabin', 'brake_lever', (-.03, .68, -.24), (.08, .84, .11), .0030, 700, 0, 0),
    ('lever_silver', CABIN, 'int_silver', 'cabin', 'lever_silver', (-.08, .72, -.24), (.08, 1.00, .52), .0018, 1800, 0, 0),
    ('carpet', CABIN, 'int_carpet', 'cabin', 'carpet', (0, .48, -2.05), (.82, .62, .99), .0080, 500, 60, 1),
    ('pedals', CABIN, 'int_black', 'cabin', 'pedals', (-.57, .56, .70), (-.26, .86, .90), .0036, 420, 0, 0),
    ('seat_front', CABIN, 'int_leather', 'cabin', 'seat_front', (.12, .70, -.56), (.68, 1.52, .20), .0060, 2600, 300, 1),
    ('seat_front_side', CABIN, 'int_leather_black', 'cabin', 'seat_front_side', (.12, .52, -.60), (.68, 1.70, .20), .0060, 3000, 420, 1),
    ('seat_mid', CABIN, 'int_leather', 'cabin', 'seat_mid', (0, .66, -1.52), (.68, 1.46, -.76), .0070, 1300, 220, 1),
    ('seat_mid_side', CABIN, 'int_leather_black', 'cabin', 'seat_mid_side', (0, .52, -1.58), (.68, 1.62, -.76), .0070, 1600, 300, 1),
    ('seat_back', CABIN, 'int_leather', 'cabin', 'seat_back', (0, .64, -2.06), (.62, 1.30, -1.50), .0070, 700, 140, 1),
    ('seat_back_side', CABIN, 'int_leather_black', 'cabin', 'seat_back_side', (0, .52, -2.10), (.62, 1.46, -1.50), .0070, 1000, 200, 1),
    ('armrest', CABIN, 'int_leather_black', 'cabin', 'armrest', (.08, 1.00, -.28), (.16, 1.09, .05), .0040, 600, 0, 1),
    ('liner', CABIN, 'int_headliner', 'cabin', 'liner', (0, 1.18, -2.10), (.84, 1.90, 1.06), .0045, 9000, 0, 1),
    ('liner_door', DOOR, 'int_headliner', 'cabin', 'liner_door', (.62, 1.18, -.19), (.84, 1.74, .78), .0030, 1800, 0, 1),
    ('grabs', CABIN, 'int_headliner', 'cabin', 'grabs', (-.66, 1.63, -.86), (.66, 1.72, .10), .0036, 900, 0, 0),
    ('roof_lamp', CABIN, 'int_headliner', 'cabin', 'roof_lamp', (-.09, 1.72, .18), (.09, 1.79, .32), .0040, 260, 0, 0),
    ('card_black', DOOR, 'int_black', 'cabin', 'card_black', (.70, .55, -.16), (.83, 1.23, .73), .0040, 1300, 160, 1),
    ('card_silver', DOOR, 'int_silver', 'cabin', 'card_silver', (.70, .65, -.16), (.83, 1.15, .73), .0026, 800, 0, 1),
    ('rear_black', CABIN, 'int_black', 'cabin', 'rear_black', (.70, .55, -.98), (.83, 1.23, -.19), .0040, 1800, 120, 1),
    ('rear_silver', CABIN, 'int_silver', 'cabin', 'rear_silver', (.70, .65, -.98), (.83, 1.15, -.19), .0026, 600, 0, 1),
    ('visors', BODY, 'int_headliner', 'parts', 'visors', (.14, 1.66, .28), (.58, 1.78, .46), .0040, 700, 0, 1),
    ('mudflap_f', BODY, 'rear_mudflap', 'parts', 'mudflap_f', (.67, .17, .90), (.92, .43, 1.02), .0040, 60, 24, 1),
    ('mudflap_r', BODY, 'rear_mudflap', 'parts', 'mudflap_r', (.67, .17, -1.80), (.92, .44, -1.68), .0040, 60, 24, 1),
    ('rails', BODY, 'black_plastic', 'parts', 'rails', (.54, 1.76, -1.62), (.64, 2.03, .18), .0032, 1700, 320, 1),
    ('antenna', BODY, 'black_plastic', 'parts', 'antenna', (-.04, 1.78, .18), (.04, 2.06, .35), .0018, 260, 60, 0),
    ('wiper_l', BODY, 'black_matte', 'parts', 'wiper_l', (-.10, 1.21, .82), (.60, 1.36, 1.12), .0026, 700, 130, 0),
    ('wiper_r', BODY, 'black_matte', 'parts', 'wiper_r', (-.62, 1.21, .82), (.08, 1.36, 1.12), .0026, 700, 130, 0),
    ('cowl', BODY, 'black_matte', 'parts', 'cowl', (0, 1.19, .84), (.76, 1.30, 1.14), .0035, 420, 100, 1),
    ('rear_wiper', BODY, 'black_matte', 'parts', 'rear_wiper', (-.38, 1.31, -2.12), (.04, 1.40, -2.02), .0026, 260, 60, 0),
    ('tail_red', TAIL, 'rear_red_optics', 'parts', 'tail_red', (.68, .93, -2.16), (.92, 1.32, -1.84), .0030, 1500, 320, 1),
    ('tail_white', BODY, 'rear_clear_optics', 'parts', 'tail_white', (.72, .98, -2.16), (.84, 1.26, -1.96), .0020, 900, 120, 1),
    ('tail_ring', BODY, 'gloss_black', 'parts', 'tail_ring', (.60, .93, -2.17), (.92, 1.80, -1.82), .0028, 1900, 380, 1),
    ('tail_strip', TAIL, 'rear_red_optics', 'parts', 'tail_strip', (.60, 1.30, -2.10), (.88, 1.80, -1.82), .0032, 700, 160, 1),
    ('garnish', BODY, 'chrome', 'parts', 'garnish', (0, 1.06, -2.18), (.32, 1.13, -2.06), .0022, 1600, 100, 1),
    ('high_stop', BODY, 'rear_center_stop_lens', 'parts', 'high_stop', (-.15, 1.85, -2.06), (.15, 1.89, -2.00), .0026, 90, 30, 0),
    ('bumper_under', BODY, 'black_plastic', 'parts', 'bumper_under', (0, .30, -2.28), (.94, .52, -1.78), .0040, 900, 200, 1),
    ('reflector', BODY, 'rear_reflector_prisms', 'parts', 'reflector', (.60, .54, -2.28), (.72, .58, -2.10), .0026, 80, 24, 1),
    ('exhaust', BODY, 'brake', 'parts', 'exhaust', (.38, .27, -2.24), (.48, .39, -1.64), .0030, 260, 60, 0),
    ('chassis', BODY, 'chassis', 'parts', 'chassis', (0, .22, -1.95), (.76, .50, 2.02), .0090, 1400, 360, 1),
    ('rim_black', WHEEL, 'rim_black', 'parts', 'rim_black', (-.105, -.225, -.225), (.10, .225, .225), .0026, 4600, 620, 0),
    ('rim_cut', WHEEL, 'rim_cut', 'parts', 'rim_cut', (.02, -.225, -.225), (.10, .225, .225), .0018, 1700, 420, 0),
    ('rim_lugs', WHEEL, 'dark_chrome', 'parts', 'rim_lugs', (.02, -.07, -.07), (.06, .07, .07), .0013, 900, 0, 0),
    ('hub_cap', WHEEL, 'rim_black', 'parts', 'hub_cap', (.028, -.03, -.03), (.044, .03, .03), .0016, 120, 0, 0),
]


def lift(p, by=.0035):
    """The far body is coarse and swells or dips by a few millimetres: stand its trims clear of it."""
    from shape import form
    from sdf import gradient
    q = p.reshape(-1, 3).astype(float); return (q + gradient(form, q, .003) * by).reshape(p.shape)


def paint_slots(name, f, mid, nrm, level):
    """Which finish each face of the shell carries, by where it lies."""
    import shape as S
    x, y, z = mid.T
    d = S.form(x, y, z)
    out = np.full(len(mid), 'carpaint', object)
    from sdf import gradient
    skin = (np.einsum('ij,ij->i', gradient(S.form, mid), nrm) > .86) & (d > (-.0060 if level == 'hi' else -.022))     # a broad face sags below the curve it spans
    d = np.where(skin, 0, d)
    out[(d < -.0035)] = 'black_matte'
    cabin = np.abs(S.inside(x, y, z)) < .004
    out[cabin & (y > 1.215)] = 'int_headliner'
    out[cabin & (y <= 1.215)] = 'int_beige'
    reveal = (d < -.0035) & (y > 1.17) & ~cabin & (z < 1.12)
    out[reveal] = 'black_plastic'
    if name == 'body':
        out[(np.abs(S.wells(x, y, z)) < .006) & (d < -.002)] = 'black_matte'
        out[(nrm[:, 1] < -.75) & (y < .46)] = 'chassis'
        out[(S.lamp_region(x, y, z) < .003) & (d < -.004)] = 'lamp_housing'
    else:
        out[(d < -.0035) & (y < 1.19) & (np.abs(x) < .80)] = 'int_beige'
    return out


def main():
    out, scale = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
    only = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else None
    import fast_simplification as fs
    import importlib
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    todo = [p for p in P if not only or p[0] in only]
    R = grids({p[0]: (p[3], p[4], p[5], p[6], p[7] * scale) for p in todo})
    print('meshed in %.1f s' % (time.time() - t0))
    man, blob = [], []
    size = 0
    if only:
        from parts import FAR
        old = open(os.path.join(out, 'parts.bin'), 'rb').read(); known = {p[0] for p in P}
        for m in json.load(open(os.path.join(out, 'parts.json'))):
            if m['part'] in only or m['part'] not in known or m['part'] in FAR and m['level'] == 'lo': continue
            n = m['triangles'] * 72
            man.append({**m, 'offset': size}); blob.append(old[m['offset']:m['offset'] + n]); size += n
    for name, node, mat, mod, fn, lo, hi, h, near, far, mirror in todo:
        f = getattr(importlib.import_module(mod), fn)
        p, t = R[name]
        if not len(t): print('EMPTY', name); continue
        if mirror:                       # close the seam before thinning so both halves meet
            q = p.copy(); q[:, 0] *= -1
            seam = lo[0] == 0
            if seam:
                p[np.abs(p[:, 0]) < h * scale * .02, 0] = 0
        for level, want in (('hi', near), ('lo', far)):
            if not want: continue
            n = min(want, len(t))
            v, s = p.astype(np.float32), t.astype(np.int32)
            for agg in (1, 2, 3, 5, 7, 9):       # gentle passes first: they keep the pressed edges straight
                if len(s) <= n * 1.04: break
                v, s = fs.simplify(v, s, target_count=n, agg=agg)
            v = v.astype(float); c = v[s]
            fnm = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]); ok = np.linalg.norm(fnm, axis=1) > 1e-10
            s, c, fnm = s[ok], c[ok], fnm[ok]; fnm /= np.linalg.norm(fnm, axis=1, keepdims=True)
            N = corner_normals(f, v, s)
            mid = c.mean(1)
            if mat == 'glass_tint' or name == 'lamp_lens':      # one skin of glass, not two
                from shape import form
                from sdf import gradient
                keep = np.einsum('ij,ij->i', gradient(form, mid), fnm) > .5
                c, N, mid, fnm = c[keep], N[keep], mid[keep], fnm[keep]
            if name.startswith('liner'):                        # only the side that faces the cabin
                import shape
                from sdf import gradient
                keep = np.einsum('ij,ij->i', gradient(shape.cabin, mid), fnm) < .5
                c, N, mid, fnm = c[keep], N[keep], mid[keep], fnm[keep]
            if level == 'lo' and mat and mod == 'parts' and node in (BODY, HEAD, TAIL, DOOR) and mat not in ('glass_tint', 'carpaint', 'chassis', 'rear_mudflap'): c = lift(c, .010 if name in ('strip_door', 'strip_body', 'drl') else .0035)
            slots = paint_slots(name, f, mid + 0, fnm, level) if mat is None else np.full(len(c), mat, object)
            for m in dict.fromkeys(slots):
                if level == 'hi' and m == 'int_headliner' and mat is None: continue     # the liner covers it
                k = slots == m
                a, b = c[k].astype('<f4'), N[k].astype('<f4')
                if mirror and node != DOOR:
                    a2, b2 = a[:, ::-1] * np.float32([-1, 1, 1]), b[:, ::-1] * np.float32([-1, 1, 1])
                    a, b = np.concatenate([a, a2]), np.concatenate([b, b2])
                blob += [a.tobytes(), b.tobytes()]
                man.append({'part': name, 'node': node, 'material': m, 'level': level, 'triangles': len(a), 'offset': size})
                size += a.nbytes * 2
    import parts
    for level in ('hi', 'lo'):
        a, b = (v.astype('<f4') for v in parts.ribbons(level))
        a, b = (np.concatenate([v, v[:, ::-1] * np.float32([-1, 1, 1])]) for v in (a, b))
        blob += [a.tobytes(), b.tobytes()]
        man.append({'part': 'ribbons', 'node': BODY, 'material': 'bonnet_shutline_rubber', 'level': level, 'triangles': len(a), 'offset': size}); size += a.nbytes * 2
        for name, (mat, (a, b)) in parts.FAR.items():
            if level == 'hi' and name != 'step_trim': continue
            a, b = a.astype('<f4'), b.astype('<f4')
            a, b = (np.concatenate([v, v[:, ::-1] * np.float32([-1, 1, 1])]) for v in (a, b))
            blob += [a.tobytes(), b.tobytes()]
            man.append({'part': name, 'node': BODY, 'material': mat, 'level': level, 'triangles': len(a), 'offset': size}); size += a.nbytes * 2
        import cabin
        a, b = (v.astype('<f4') for v in cabin.pane((1.000, 1.292, .638), .19, -.115, .0900, .0660, .030))     # door mirrors
        blob += [a.tobytes(), b.tobytes()]
        man.append({'part': 'trim_mirror', 'node': DOOR, 'material': 'mirror', 'level': level, 'triangles': len(a), 'offset': size}); size += a.nbytes * 2
        for node, mat, a, b, both in cabin.exact(level) + [(n, m, lift(p, .009 if m == 'chrome' else .0025) if level == 'lo' else p, q, w) for n, m, p, q, w in parts.swept(level)]:
            a, b = a.astype('<f4'), b.astype('<f4')
            if both and node != DOOR: a, b = (np.concatenate([v, v[:, ::-1] * np.float32([-1, 1, 1])]) for v in (a, b))
            blob += [a.tobytes(), b.tobytes()]
            man.append({'part': 'trim_' + node, 'node': node, 'material': mat, 'level': level, 'triangles': len(a), 'offset': size}); size += a.nbytes * 2
    open(os.path.join(out, 'parts.bin'), 'wb').write(b''.join(blob))
    json.dump(man, open(os.path.join(out, 'parts.json'), 'w'), indent=0)
    for lv in ('hi', 'lo'): print(lv, sum(m['triangles'] for m in man if m['level'] == lv), 'triangles (wheel and door counted once)')
    print('%.1f s' % (time.time() - t0))


if __name__ == '__main__': main()
