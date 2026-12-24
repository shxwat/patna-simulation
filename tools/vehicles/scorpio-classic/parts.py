"""Everything bolted to the shell, without maker's emblems or lettering: lamps, grille, trim, glass, rails, mirrors, wheels. Same frame as shape.py."""
import numpy as np
import shape as S
from sdf import F32, box, capsule, poly, smax, smin, step

form = S.form


def _on(axis, a, b, start, stop):
    """Where the skin crosses a line parallel to an axis (bisection from outside in)."""
    lo, hi = start, stop
    for _ in range(46):
        m = (lo + hi) / 2
        p = {'x': (m, a, b), 'y': (a, m, b), 'z': (a, b, m)}[axis]
        if form(*(np.asarray(v, np.float64) for v in p)) > 0: lo = m
        else: hi = m
    return (lo + hi) / 2


def zf(x, y): return _on('z', x, y, 2.5, 1.5)
def zr(x, y): return _on('z', x, y, -2.6, -1.5)
def xs(y, z): return _on('x', y, z, 1.1, .2)
def yt(x, z): return _on('y', x, z, 2.2, .8)


def arr(x, y, z): return tuple(np.asarray(v, F32) for v in (x, y, z))


def sheet(region, top, thick, r=0.0):
    """A panel lying on the skin: `top` metres proud of it (negative = sunk), `thick` deep, cut to a region."""
    def f(x, y, z):
        x, y, z = arr(x, y, z); d = form(x, y, z)
        return smax(smax(d - top, -(d - top + thick), r * .5), region(x, y, z), r)
    return f


front = lambda z: 1.45 - z
back = lambda z: z + 1.60
flank = lambda x: .45 - np.abs(x)

# ---------- glass ----------
windscreen = sheet(lambda x, y, z: np.maximum(poly(x, y, S.GLASS_F, .035) - .003, .30 - z), -.004, .016)
rear_glass = sheet(lambda x, y, z: np.maximum(poly(x, y, S.GLASS_R, .035) - .003, z + 1.62), -.004, .016)
glass_door = sheet(lambda x, y, z: np.maximum(poly(z, y, S.W1, .030) - .002, flank(x)), -.009, .014)
glass_rear = sheet(lambda x, y, z: np.maximum(np.minimum(poly(z, y, S.W2, .030), poly(z, y, S.W3, .030)) - .003, flank(x)), -.008, .014)


def _band(d, a, b): return np.maximum(d - b, a - d)


# the fixed quarter light in the rear door
divider = sheet(lambda x, y, z: np.maximum(np.maximum(np.abs(z + .770 + (y - 1.25) * -.10) - .012, poly(z, y, S.W2, .030)), flank(x)), -.004, .008)
PILLAR_B = [(-.178, 1.224), (-.178, 1.705), (-.262, 1.708), (-.262, 1.226)]
PILLAR_BD = [(-.098, 1.224), (-.098, 1.702), (-.170, 1.705), (-.170, 1.224)]
PILLAR_C = [(-1.016, 1.268), (-.902, 1.738), (-1.036, 1.740), (-1.138, 1.290)]
pillar_body = sheet(lambda x, y, z: np.maximum(np.minimum(poly(z, y, PILLAR_B, .004), poly(z, y, PILLAR_C, .006)), flank(x)), .0036, .011, .002)
pillar_door = sheet(lambda x, y, z: np.maximum(poly(z, y, PILLAR_BD, .004), flank(x)), .0036, .011, .002)

# ---------- front ----------


def grille_frame(x, y, z):
    x, y, z = arr(x, y, z); d = form(x, y, z); p = poly(x, y, S.GRILLE, .020)
    ring = _band(p, -.008, .024)
    return smax(smax(smax(d - .011, -(d + .05), .004), ring, .008), front(z), 0)


def louvres(x, y, z):
    x, y, z = arr(x, y, z); d = form(x, y, z)
    pitch = .0415; v = (y - .822) / pitch; i = np.clip(np.round(v - .5), 0, 4); q = (v - .5 - i) * pitch
    slat = np.abs(q - (d + .022) * .62) - .0078
    e = np.maximum(np.maximum(slat, np.abs(d + .022) - .018), poly(x, y, S.GRILLE, .020) + .004)
    return np.maximum(e, front(z)).astype(F32)


def mouth_mesh(x, y, z):
    x, y, z = arr(x, y, z); d = form(x, y, z); a = np.abs(x)
    r = poly(x, y, S.MOUTH, .018)
    bars = np.minimum(np.minimum(np.abs(y - .606) - .013, np.abs(y - .556) - .011), np.abs(y - .506) - .011)
    b = smax(np.abs(d + .030) - .014, bars, .006)
    u = np.abs(((a + .045) % .090) - .045) - .0035
    c = np.maximum(np.maximum(u, np.abs(d + .048) - .006), -(.62 - y))
    lip = smax(_band(r, -.010, .010), np.abs(d + .012) - .016, .004)
    return np.maximum(np.minimum(np.minimum(b, c), 9) if False else smin(np.maximum(np.minimum(b, c), r - .004), np.maximum(lip, front(z)), .001), front(z)).astype(F32)


SKID = [(0, .448), (.478, .450), (.548, .512), (.622, .520), (.612, .452), (.566, .352), (.40, .322), (0, .318), (-.40, .322), (-.566, .352), (-.612, .452), (-.622, .520), (-.548, .512), (-.478, .450)]


def skid(x, y, z):
    x, y, z = arr(x, y, z); d = form(x, y, z); p = poly(x, y, SKID, .010)
    crease = .012 * step(y, .400, .425) - .010 * step(y, .372, .345)
    return np.maximum(smax(smax(d - .010 - crease, -(d + .014), .003), p, .010), front(z)).astype(F32)


chin = sheet(lambda x, y, z: np.maximum(np.maximum(y - .418, .545 - np.abs(x)), np.maximum(1.70 - z, -S.wells(x, y, z))), .004, .010, .004)

def drl(x, y, z):
    """A row of lit cells with dark gaps between them."""
    x, y, z = arr(x, y, z); a = np.abs(x); d = form(x, y, z)
    p = poly(a, y, S.DRL, .006) + .0030
    cell = np.abs(((a - .600) % .034) - .017) - .0142
    return np.maximum(smax(smax(p, cell, .004), d + .0010, .004), np.maximum(-(d + .012), front(z))).astype(F32)


FOGP = (.722, .592)
_fz = zf(FOGP[0] - .02, FOGP[1])


def _fog(x, y, z):
    a = np.abs(x); dx = a - FOGP[0]; r = np.hypot(dx / 1.18, y - FOGP[1])
    return r, z - (_fz - .030 - dx * .55)


def fog_ring(x, y, z):
    x, y, z = arr(x, y, z); r, h = _fog(x, y, z)
    return (np.hypot(np.maximum(np.abs(r - .0415) - .003, 0), np.maximum(np.abs(h) - .010, 0)) - .003).astype(F32)


def fog_lens(x, y, z):
    x, y, z = arr(x, y, z); r, h = _fog(x, y, z)
    dome = np.sqrt(r * r + (h + .060) ** 2) - .073 + .0012 * np.cos(np.abs(x) * 520)
    return np.maximum(np.maximum(dome, r - .040), -h - .012).astype(F32)


fog_trim = sheet(lambda x, y, z: np.maximum(_band(poly(np.abs(x), y, S.FOG, .016), -.004, .006), front(z)), .002, .030, .003)

# ---------- headlamps ----------
lamp_lens = sheet(lambda x, y, z: S.lamp_region(x, y, z, -.001), .0015, .014, .002)
LOW, HIGH, MID = (.768, .968), (.604, .966), (.690, .944)


def _unit(c, tilt=.40):
    z0 = zf(*c) - .034
    def f(x, y, z):
        dx = np.abs(x) - c[0]
        return np.hypot(dx, y - c[1]), z - (z0 - dx * tilt)
    return f


_low, _high, _mid = _unit(LOW, .62), _unit(HIGH, .22), _unit(MID, .36)


def lamp_chrome(x, y, z):
    x, y, z = arr(x, y, z)
    d = form(x, y, z); ax = np.abs(x)
    # the stepped reflector beside the grille
    return np.maximum(np.maximum(poly(ax, y, [(.512, .905), (.516, .992), (.552, 1.018), (.556, .905)], .004), np.abs(d + .040 + .010 * (((y - .90) % .022) / .022)) - .012), front(z))


def lamp_shroud(x, y, z):
    """The dark bezel the units sit in."""
    x, y, z = arr(x, y, z); d = form(x, y, z)
    hole = np.minimum(np.minimum(_low(x, y, z)[0] - .0520, _high(x, y, z)[0] - .0475), _mid(x, y, z)[0] - .0265)
    ax = np.abs(x)
    hole = np.minimum(hole, poly(ax, y, [(.509, .902), (.513, .995), (.552, 1.021), (.559, .902)], .004))
    brow = np.maximum(-(y - (1.028 + .05 * step(ax, .50, .60)) + .035 * step(ax, .72, .86)), 0) * 0
    f = np.maximum(np.abs(d + .034 + .012 * np.sin((ax + y) * 60) * 0) - .003, S.lamp_region(x, y, z, -.003))
    return smax(f, -hole, .003).astype(F32) + brow.astype(F32)


def lamp_led(x, y, z):
    """What glows: the light guide under the brow, the projector core, the main bulb."""
    x, y, z = arr(x, y, z); d = form(x, y, z)
    reg = S.lamp_region(x, y, z)
    top = np.maximum(_band(poly(np.abs(x), y, S.LAMP, .022), -.0165, -.0070), .985 - y + .25 * np.maximum(np.abs(x) - .80, 0))
    guide = np.maximum(np.maximum(top, np.abs(d + .014) - .006), reg + .004)
    r, h = _low(x, y, z)
    core = np.maximum(np.maximum(np.hypot(r, h + .032) - .0512, r - .0175), -h - .02)
    r, h = _high(x, y, z)
    bulb = np.maximum(np.hypot(r, (h + .012) * .7) - .013, -h - .03)
    r, h = _mid(x, y, z)
    pilot = np.maximum(np.maximum(np.hypot(r, h + .020) - .0268, r - .0085), -h - .02)
    return np.minimum(np.minimum(guide, core), np.minimum(bulb, pilot)).astype(F32)


def lamp_ball(x, y, z):
    x, y, z = arr(x, y, z)
    r, h = _low(x, y, z); a = np.maximum(np.maximum(np.hypot(r, h + .032) - .050, r - .0430), -h - .02)
    r, h = _mid(x, y, z); b = np.maximum(np.maximum(np.hypot(r, h + .020) - .026, r - .0210), -h - .02)
    return np.minimum(a, b).astype(F32)


lamp_amber = sheet(lambda x, y, z: np.maximum(poly(np.abs(x), y, [(.560, .884), (.668, .880), (.650, .897), (.566, .900)], .004), front(z)), -.012, .012, .003)

# ---------- flanks ----------
STRIP_F = [(.655, .588), (.360, .588), (.325, .640), (-.166, .652), (-.166, .692), (.535, .686)]
STRIP_R = [(-.194, .652), (-.640, .664), (-.660, .702), (-.194, .692)]
strip_door = sheet(lambda x, y, z: np.maximum(poly(z, y, STRIP_F, .004), flank(x)), .0055, .018, .003)
strip_body = sheet(lambda x, y, z: np.maximum(poly(z, y, STRIP_R, .004), flank(x)), .0055, .018, .003)
BADGE = [(1.018, 1.078), (.800, 1.088), (.858, 1.002), (.880, 1.000)]
badge_rim = sheet(lambda x, y, z: np.maximum(_band(poly(z, y, BADGE, .010), -.011, .002), flank(x)), .0060, .012, .005)


def badge_mesh(x, y, z):
    x, y, z = arr(x, y, z); d = form(x, y, z)
    p = poly(z, y, BADGE, .010) + .010
    k = .0135; u, v = z / k, y / (k * .866)
    row = np.floor(v); fu = np.abs(((u + .5 * (row % 2)) % 1) - .5); fv = np.abs((v % 1) - .5)
    cell = np.maximum(fu, fu * .5 + fv * .75) * k
    return np.maximum(np.maximum(p, flank(x)), np.maximum(d - .0005 - .0035 * step(cell, .0040, .0056), -(d + .006))).astype(F32)


def _handle(hy, hz):
    x0 = xs(hy + .035, hz)
    def f(x, y, z):
        x, y, z = arr(x, y, z); a = np.abs(x); u = z - hz
        bow = x0 + .011 - 1.1 * u * u
        d = box(a, y, z, (0, hy, hz), (9, .0135, .098), .010)
        return smax(d, np.abs(a - bow + .008) - .010, .010).astype(F32)
    return f


handle_door, handle_rear = _handle(1.122, -.040), _handle(1.146, -.910)


def footstep(x, y, z):
    x, y, z = arr(x, y, z); a = np.abs(x)
    d = box(a, y, z, (.862, .352, .075), (.092, .022, .880), .016)
    treads = np.maximum(np.maximum(np.abs(((z % .050) - .025)) - .009, np.abs(a - .885) - .042), .3705 - y)
    d = smax(d, -np.maximum(treads, np.abs(z - .075) - .84), .002)
    for zz in (.72, .08, -.60): d = np.minimum(d, box(a, y, z, (.74, .362, zz), (.09, .014, .022), .006))
    return d.astype(F32)


def step_trim(x, y, z):
    x, y, z = arr(x, y, z)
    return box(np.abs(x), y, z, (.9545, .352, .075), (.0025, .0065, .845), .002)


def mirror_shell(x, y, z):
    x, y, z = arr(x, y, z); a = np.abs(x)
    u, v, w = (a - 1.000) / .104, (y - 1.292) / .078, (z - .640) / .062
    w = np.where(w > 0, w, w * 1.7)
    d = ((np.abs(u) ** 3.2 + np.abs(v) ** 3.0 + np.abs(w) ** 2.4) ** (1 / 2.8) - 1) * .062
    bowl = np.maximum(d + .0085, z - .662)
    d = smax(smax(d, .612 - z, .006), -bowl, .003)
    return d.astype(F32)


def mirror_foot(x, y, z):
    x, y, z = arr(x, y, z); a = np.abs(x)
    sail = np.maximum(poly(z, y, [(.735, 1.214), (.560, 1.214), (.575, 1.235), (.612, 1.342), (.640, 1.312)], .006), np.abs(form(x, y, z) + .003) - .008)
    arm = capsule(a, y, z, (.838, 1.232, .655), (.918, 1.240, .664), (.021, .016))
    arm = np.maximum(arm * 1.0, np.abs(y - 1.234) - .014)
    return np.maximum(smin(sail, arm, .014), .5 - a).astype(F32)


def mirror_amber(x, y, z):
    x, y, z = arr(x, y, z); a = np.abs(x)
    return np.maximum(np.maximum(mirror_shell(x, y, z) - .0018, -mirror_shell(x, y, z) - .004), np.maximum(np.abs(y - 1.272) - .0065, np.maximum(1.020 - a, .655 - z))).astype(F32)


mudflap_f = lambda x, y, z: box(np.abs(x), arr(x, y, z)[1], arr(x, y, z)[2] + (arr(x, y, z)[1] - .3) * .12, (.795, .300, .962), (.105, .115, .006), .004)
mudflap_r = lambda x, y, z: box(np.abs(x), arr(x, y, z)[1], arr(x, y, z)[2] + (arr(x, y, z)[1] - .3) * .12, (.795, .305, -1.742), (.105, .120, .006), .004)



def visors(x, y, z):
    x, y, z = arr(x, y, z)
    q = y - 1.722 - (z - .36) * -.42
    return box(np.abs(x), q, z, (.36, 0, .345), (.20, .008, .062), .006)


# ---------- roof ----------


def rails(x, y, z):
    x, y, z = arr(x, y, z); a = np.abs(x)
    cx = .592 - .012 * (z + .7) * .3
    t = (z + .72) / .86                                   # -1 .. 1 along the rail
    rise = .064 * np.clip(1 - np.abs(t) ** 7, 0, 1) - .012
    top = S.roof(np.asarray(.58, F32), z) + rise
    bar = np.hypot(np.maximum(np.abs(a - cx) - .0095, 0), np.maximum(np.abs(y - top) - .0080, 0)) - .0095
    bar = np.maximum(bar, np.abs(z + .72) - .868)
    def foot(z0, z1, lean):
        u = (z - z0) / (z1 - z0)
        r = S.roof(np.asarray(.58, F32), z)
        sh = np.maximum(np.maximum(np.minimum(z0, z1) - z, z - np.maximum(z0, z1)), np.maximum(r - .02 - y, y - top - .004))
        return smax(sh * .9, np.abs(a - cx) - .0200 - .10 * np.maximum(top - y, 0), .008)
    return smin(bar, np.minimum(np.minimum(foot(.125, -.075 - 0 * z, 0), foot(-1.56, -1.40, 0)), foot(-.90, -.80, 0)), .010).astype(F32)


def antenna(x, y, z):
    x, y, z = arr(x, y, z); y0 = float(yt(0., .30))
    base = np.maximum(np.sqrt(x * x * 2.2 + (z - .30) ** 2 * .7 + (y - y0 + .004) ** 2) - .024, y0 - .01 - y)
    rod = capsule(x, y, z, (0, y0 + .015, .30), (0, y0 + .205, .215), (.0042, .0024))
    return smin(base, rod, .008).astype(F32)


def _wiper(px, tx, ty):
    def w(x, y): return 1.048 - (y - 1.236) * 1.135 - .105 * (np.abs(x) / .72) ** 2.3
    a = (px, 1.236, w(px, 1.236) + .020); b = (tx, ty, w(tx, ty) + .022)
    m = ((a[0] * .45 + b[0] * .55), 0, 0); my = a[1] * .45 + b[1] * .55; m = (m[0], my + .003, w(m[0], my) + .026)
    e = (tx * 1.0 + (tx - px) * .34, ty + .010); s = (px + (tx - px) * .30, 1.236 + (ty - 1.236) * .55)
    ee = (e[0], e[1], w(*e) + .010); ss = (s[0], s[1], w(*s) + .010)
    def f(x, y, z):
        x, y, z = arr(x, y, z)
        d = np.minimum(capsule(x, y, z, a, m, (.0085, .0055)), capsule(x, y, z, m, b, (.0055, .0045)))
        blade = np.minimum(capsule(x, y, z, ss, b, .0052), capsule(x, y, z, b, ee, .0052))
        hub = np.sqrt((x - a[0]) ** 2 + (y - a[1]) ** 2 + (z - a[2]) ** 2) - .015
        return np.minimum(np.minimum(d, blade), hub).astype(F32)
    return f


wiper_l, wiper_r = _wiper(.545, .10, 1.292), _wiper(.02, -.42, 1.290)
cowl = sheet(lambda x, y, z: np.maximum(np.maximum(-S.screen(x, y, z) - .012, S.screen(x, y, z) - .050), np.maximum(np.abs(x) - .700, y - 1.262)), .0022, .008, .002)


def rear_wiper(x, y, z):
    x, y, z = arr(x, y, z); w = lambda yy: -2.062 + (yy - 1.30) * .262
    a, b = (0, 1.345, w(1.345) - .024), (-.36, 1.372, w(1.372) - .016)
    return np.minimum(capsule(x, y, z, a, b, (.011, .006)), np.sqrt(x * x + (y - 1.345) ** 2 + (z - a[2]) ** 2) - .019).astype(F32)


# ---------- tail ----------
def _tail_out(region):
    def f(x, y, z):
        x, y, z = arr(x, y, z); d = form(x, y, z); r = region(x, y, z)
        return smax(np.maximum(d - .004, -(d + .012)), r + .006, .010).astype(F32)
    return f


def _lobes(x, y, z):
    return np.minimum(np.hypot(z + 2.030, y - 1.205), np.hypot(z + 2.045, y - 1.045))


def tail_red(x, y, z):
    x, y, z = arr(x, y, z)
    d = _tail_out(S.tail_region)(x, y, z)
    rear = np.minimum(np.hypot(np.abs(x) - .752, y - 1.212) + .004, np.hypot(np.abs(x) - .762, y - 1.045))
    return smax(d, -(rear - .0465), .002).astype(F32)


def tail_white(x, y, z):
    x, y, z = arr(x, y, z); a = np.abs(x); d = form(x, y, z)
    r = np.minimum(np.hypot(a - .752, y - 1.212) + .004, np.hypot(a - .762, y - 1.045))
    ridge = .0014 * np.cos(r * 620)
    return np.maximum(np.maximum(r - .041, np.maximum(d - .0045 - ridge, -(d + .010))), z + 1.98).astype(F32)


def tail_ring(x, y, z):
    x, y, z = arr(x, y, z); a = np.abs(x); d = form(x, y, z)
    r = np.minimum(np.hypot(a - .752, y - 1.212) + .004, np.hypot(a - .762, y - 1.045))
    ring = np.maximum(np.abs(r - .0438) - .0030, np.maximum(np.maximum(d - .0065, -(d + .006)), z + 1.98))
    g = np.maximum(_band(S.tail_region(x, y, z), -.007, .003), np.maximum(d - .003, -(d + .020)))
    h = np.maximum(_band(S.strip_region(x, y, z), -.007, .003), np.maximum(d - .003, -(d + .016)))
    return np.minimum(np.minimum(ring, g), h).astype(F32)


tail_strip = _tail_out(S.strip_region)
tail_led = lambda x, y, z: np.maximum(np.maximum(S.strip_region(*arr(x, y, z)) + .018, np.abs(form(*arr(x, y, z)) - .0045) - .0016), np.abs(((y - 1.32) % .024) - .012) - .0085).astype(F32)


def garnish(x, y, z):
    x, y, z = arr(x, y, z); d = form(x, y, z)
    p = poly(x, y, [(-.300, 1.082), (.300, 1.082), (.288, 1.106), (-.288, 1.106)], .006)
    return smax(np.maximum(d - .020, -(d + .01)), np.maximum(p, back(z)), .012).astype(F32)


def high_stop(x, y, z):
    x, y, z = arr(x, y, z)
    return box(x, y, z, (0, 1.868, -2.030), (.135, .011, .012), .005)


bumper_pad = sheet(lambda x, y, z: np.maximum(np.maximum(np.abs(x) - .60, .712 - y), z + 2.10), .004, .010, .004)
bumper_under = sheet(lambda x, y, z: np.maximum(np.maximum(y - (.505 - .055 * step(np.abs(x), .46, .56)), z + 1.80), -S.wells(x, y, z)), .003, .010, .004)
reflector = sheet(lambda x, y, z: np.maximum(np.maximum(np.abs(np.abs(x) - .660) - .052, np.abs(y - .560) - .013), back(z)), .003, .010, .003)


def exhaust(x, y, z):
    x, y, z = arr(x, y, z)
    r = np.hypot(x - .43, y - .335 + (z + 1.9) * -.05)
    return np.maximum(np.maximum(r - .030, np.minimum(-(r - .026), z + 2.10) * 1.0), np.maximum(-2.235 - z, z + 1.65)).astype(F32)


def scoop_mesh(x, y, z):
    x, y, z = arr(x, y, z); lift = S.bonnet(x, z, False)
    k = .0150; u, v = x / k, (y - 1.2) / (k * .866)
    row = np.floor(v); fu = np.abs(((u + .5 * (row % 2)) % 1) - .5); fv = np.abs((v % 1) - .5)
    cell = np.maximum(fu, fu * .5 + fv * .75) * k
    return np.maximum(np.maximum(.0052 - cell, np.abs(z - 1.590 + .35 * x * x) - .005), np.maximum(np.abs(x) - .174, np.maximum(lift - .004 - y, y - lift - .026))).astype(F32)


# ---------- panel gaps: thin dark ribbons following the skin ----------
def _line(axis, pts, width=.0042, lift=.0021, both=True, n=.02):
    """pts are in the two coordinates other than the axis they are dropped along."""
    pts = np.array(pts, float); out = []
    for a, b in zip(pts, pts[1:]):
        m = max(1, int(np.ceil(np.hypot(*(b - a)) / n)))
        out += [a + (b - a) * i / m for i in range(m)]
    out.append(pts[-1]); out = np.array(out)
    find = {'x': lambda p: (xs(p[1], p[0]), p[1], p[0]), 'z': lambda p: (p[0], p[1], zf(*p)), '-z': lambda p: (p[0], p[1], zr(*p)), 'y': lambda p: (p[0], yt(*p), p[1])}[axis]
    P = np.array([find(p) for p in out], float)
    e = .002; N = np.stack([form(*(P + d).T) - form(*(P - d).T) for d in np.eye(3) * e], 1); N /= np.linalg.norm(N, axis=1, keepdims=True)
    T = np.gradient(P, axis=0); B = np.cross(N, T); B /= np.linalg.norm(B, axis=1, keepdims=True)
    A, C = P + N * lift + B * width / 2, P + N * lift - B * width / 2
    tri, nor = [], []
    for i in range(len(P) - 1):
        for t in (((A, i), (C, i), (C, i + 1)), ((A, i), (C, i + 1), (A, i + 1))):
            q = [v[j] for v, j in t]; m = [N[j] for _, j in t]
            if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), m[0]) < 0: q, m = q[::-1], m[::-1]
            tri.append(q); nor.append(m)
    return np.array(tri), np.array(nor)


def ribbons(level):
    n = .025 if level == 'hi' else .09
    L = [('y', [(.742, 1.02), (.735, 1.25), (.715, 1.50), (.690, 1.72), (.655, 1.90), (.615, 2.005)], .0045),
         ('z', [(.545, 1.062), (.470, 1.070), (.20, 1.076), (0, 1.077)], .0045),
         ('x', [(-.802, .425), (-.838, .72), (-.925, .845), (-1.035, .985), (-1.092, 1.06), (-1.108, 1.255), (-1.018, 1.762)], .0045),
         ('x', [(-.186, .425), (-.802, .425)], .0040),
         ('x', [(1.795, .862), (1.748, .835), (1.722, .770), (1.716, .705)], .0040),
         ('x', [(-2.075, .790), (-1.80, .748), (-1.500, .740)], .0040),
         ('-z', [(0, .776), (.45, .776), (.668, .786), (.674, 1.00), (.676, 1.30), (.652, 1.56), (.616, 1.80)], .0045),
         ('x', [(-1.62 + .076 * np.cos(t), 1.082 + .076 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 25)], .0035),
         ('y', [(.290, .30), (.292, -.40), (.292, -1.20), (.288, -1.78)], .0085)]
    T, N = zip(*[_line(a, p, w, n=n) for a, p, w in L])
    return np.concatenate(T), np.concatenate(N)


def blocks(*items):
    """Plain boxes for the far model: (centre, half size) each."""
    T, N = [], []
    for c, h in items:
        for ax in range(3):
            for s in (-1, 1):
                u, v = (ax + 1) % 3, (ax + 2) % 3; n = np.zeros(3); n[ax] = s; q = []
                for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    p = np.array(c, float); p[ax] += s * h[ax]; p[u] += a * h[u]; p[v] += b * h[v]; q.append(p)
                if s < 0: q = q[::-1]
                T += [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]; N += [[n] * 3] * 2
    return np.array(T), np.array(N)


FAR = {'footstep': ('black_plastic', blocks(((.862, .352, .075), (.092, .022, .880)))),
       'step_trim': ('silver_trim', blocks(((.9545, .352, .075), (.0025, .0065, .845))))}


# ---------- under ----------
def chassis(x, y, z):
    x, y, z = arr(x, y, z); a = np.abs(x)
    d = box(a, y, z, (.40, .345, .05), (.055, .055, 1.95), .010)
    d = np.minimum(d, box(x, y, z, (0, .430, -.10), (.74, .035, 1.72), .010))
    d = np.minimum(d, np.hypot(y - .372, z - S.REAR) - (.036 + .085 * np.clip(1 - np.abs(x + .05) / .14, 0, 1)))
    d = np.minimum(d, np.hypot(y - .355, z - S.FRONT) - .030)
    d = np.maximum(d, a - .74)
    d = np.minimum(d, box(x, y, z, (0, .355, 1.50), (.30, .040, .42), .020))
    d = np.minimum(d, box(x, y, z, (-.22, .36, -.55), (.13, .07, .42), .030))
    return d.astype(F32)


# ---------- wheel (axle along x, face outwards at +x) ----------
def _fold(y, z):
    r = np.hypot(y, z); t = np.arctan2(z, y); k = 2 * np.pi / 5
    t = (t + k / 2) % k - k / 2
    return r, r * np.sin(t), r * np.cos(t)


def _face(r): return .046 + .032 * step(r, .07, .200)


def rim_black(x, y, z):
    x, y, z = arr(x, y, z); r, u, v = _fold(y, z)
    barrel = np.maximum(np.abs(r - .2075) - .0055, np.abs(x + .004) - .092)
    lip = np.maximum(np.abs(r - .2125) - .0075, np.abs(np.abs(x + .004) - .090) - .006)
    d = smin(barrel, lip, .006)
    face = _face(r)
    disc = np.maximum(np.maximum(r - .082, x - face + .006 * step(r, .075, .05)), face - .036 - x)
    face = face - .006 * step(r, .075, .05)
    arm = np.maximum(np.abs(u) - (.0250 + .030 * step(v, .07, .205)), np.maximum(x - face, face - .030 - x))
    arm = np.maximum(np.maximum(arm, -v + .03), r - .207)
    # a slim second arm shadows every blade
    k = u - .052 - (v - .10) * .18
    slim = np.maximum(np.maximum(np.abs(k) - .0070, np.maximum(x - face + .010, face - .032 - x)), np.maximum(r - .207, .055 - v))
    d = smin(d, smin(smin(disc, arm, .004), slim, .004), .006)
    lugs = None
    c, s = np.cos(np.pi / 5), np.sin(np.pi / 5)
    hole = np.hypot(np.abs(u) - .0540 * s, v - .0540 * c) - .0125
    return smax(d, -np.maximum(hole, face - .018 - x), .003).astype(F32)


def rim_cut(x, y, z):
    """Diamond-turned blades and the bright edge of the rim."""
    x, y, z = arr(x, y, z); r, u, v = _fold(y, z); face = _face(r)
    blade = poly(u, v, [(-.0190, .100), (.0140, .093), (.0360, .150), (.0500, .209), (-.0500, .209), (-.0350, .150)], .003)
    b = np.maximum(np.maximum(blade, np.abs(x - face) - .0022), r - .2065)
    ring = np.maximum(np.abs(r - .2150) - .0052, np.abs(x - .0915) - .0035)
    return np.minimum(b, ring).astype(F32)


def rim_lugs(x, y, z):
    x, y, z = arr(x, y, z); r, u, v = _fold(y, z); face = _face(r)
    c, s = np.cos(np.pi / 5), np.sin(np.pi / 5)
    q = np.hypot(np.abs(u) - .0540 * s, v - .0540 * c)
    nut = np.maximum(q - .0088, np.abs(x - face + .008) - .008)
    cap = np.maximum(np.abs(r - .0255) - .0016, np.abs(x - face + .005) - .003)
    return np.minimum(nut, cap).astype(F32)


def hub_cap(x, y, z):
    x, y, z = arr(x, y, z); r = np.hypot(y, z)
    return np.maximum(r - .0270, np.abs(x - .0360) - .0040).astype(F32)


# ---------- swept trims: edges that must stay clean however close the camera is ----------
SLATS = (.128, .246, .362)


def _slat(c, m):
    """One chrome staple of the grille: up the face, both ends folded back into it."""
    from sdf import gradient
    ys = np.linspace(.842, 1.012, m); xs_ = c + (ys - .927) * .10
    t = np.linspace(.875, 1.000, 12); bow = np.polyfit(t, [zf(c + (v - .927) * .10, v) for v in t], 2)      # not the bumper's shelf below
    P = np.stack([xs_, ys, np.polyval(bow, ys)], -1); N = np.stack([ys * 0, -np.polyval(np.polyder(bow), ys), ys * 0 + 1], -1)
    N = N + gradient(form, np.repeat(P[len(P) // 2][None], m, 0)) * [1, 0, 0]; N /= np.linalg.norm(N, axis=1, keepdims=True); r = .010
    def fold(p, n, along):
        along = along - n * (along @ n); along /= np.linalg.norm(along); t = np.linspace(0, np.pi / 2, 5)[1:]
        q = [p + along * r * np.sin(a) - n * r * (1 - np.cos(a)) for a in t]; w = [n * np.cos(a) + along * np.sin(a) for a in t]
        return q + [q[-1] - n * .022], w + [w[-1]]
    a, na = fold(P[0], N[0], P[0] - P[1]); b, nb = fold(P[-1], N[-1], P[-1] - P[-2])
    return np.array(a[::-1] + list(P) + b), np.array(na[::-1] + list(N) + nb)


def _lamp_edge(grow, n):
    """The outline of the headlamp on the skin, traced in (angle, height) round a point inside the car."""
    from skimage.measure import find_contours
    A = np.linspace(-.5, 2.3, 440); Y = np.linspace(.84, 1.10, 150); C = (.60, 1.78)
    aa, yy = (v.astype(np.float64) for v in np.meshgrid(A, Y, indexing='ij'))
    def on(a, y):
        lo, hi = np.full(np.shape(a), .75), np.zeros(np.shape(a))
        for _ in range(34):
            m = (lo + hi) / 2; out = form(C[0] + np.sin(a) * m, y, C[1] + np.cos(a) * m) > 0
            lo, hi = np.where(out, m, lo), np.where(out, hi, m)
        r = (lo + hi) / 2; return np.stack([C[0] + np.sin(a) * r, y, C[1] + np.cos(a) * r], -1)
    G = on(aa, yy); c = max(find_contours(S.lamp_region(*np.moveaxis(G, -1, 0)).astype(float), grow), key=len)[:-1]
    P = on(np.interp(c[:, 0], range(len(A)), A), np.interp(c[:, 1], range(len(Y)), Y))
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([P, P[:1]]), axis=0), axis=1))]); k = np.linspace(0, s[-1], n, endpoint=False)
    return np.stack([np.interp(k, s, np.append(P[:, i], P[0, i])) for i in range(3)], -1)


def _bowls(n):
    """The chrome of the three round units, turned on a lathe and slanted along the sweep of the lamp."""
    from cabin import turn
    out = []
    dish = [(.0452 * k / 8, .022 - np.sqrt(.056 ** 2 - (.0452 * k / 8) ** 2)) for k in range(8, -1, -1)]
    for c, tilt, prof, round_ in ((LOW, .62, [(.0605, -.0265), (.0515, .0055), (.0500, .0080), (.0470, .0085), (.0440, .0070), (.0420, .0045), (.0490, -.0265)], 0),
                                  (HIGH, .22, [(.0492, -.024), (.0492, -.0065), (.0480, -.0045), (.0462, -.0045), (.0452, -.0072), dish[0]], 0), (HIGH, .22, dish, 1),
                                  (MID, .36, [(.0275, -.024), (.0275, -.0030), (.0262, 0), (.0222, 0), (.0205, -.0020), (.0205, -.024)], 0)):
        z0 = zf(*c) - .034; t, m = turn((c[0], c[1], z0), (0, 0, 1), prof, n)
        if round_: m = np.array([c[0], c[1], z0 + .022]) - t
        t[..., 2] -= tilt * (t[..., 0] - c[0]); m = np.stack([m[..., 0] + tilt * m[..., 2], m[..., 1], m[..., 2]], -1)
        out.append((t, m / np.linalg.norm(m, axis=-1, keepdims=True)))
    return tuple(np.concatenate(v) for v in zip(*out))


def swept(level):
    """(node, material, triangles, normals) for the left side; the other side is its mirror, except the glass surrounds."""
    from cabin import outline, sweep, _find, _smooth
    from sdf import gradient
    near = level == 'hi'; n = .025 if near else .10; out = []
    foot = np.full(19 if near else 13, .0275); foot[:5] = foot[-5:][::-1] = .0215, .0215, .0225, .0245, .0265
    for c in SLATS: out.append(('body', 'chrome', *sweep(*_slat(c, 9 if near else 3), foot, .0125, False), True))
    P = _smooth(_lamp_edge(.0012, 110 if near else 30), 1); out.append(('body', 'gloss_black', *sweep(P, gradient(form, P), .0105, .0026), True))
    P = np.array([(a, b, zf(a, b)) for a, b in outline(S.DRL, .006, .0022, n * .6)]); out.append(('body', 'chrome', *sweep(P, gradient(form, P), .0088, .0048), True))
    for node, a, b, y0, k in (('door', -.084, .694, 1.2102, -.021), ('body', -.982, -.288, 1.2025, -.049)):      # waist strips
        z = np.linspace(a, b, 14 if near else 4); y = y0 + k * z; P = np.array([(xs(u, v), u, v) for u, v in zip(y, z)]); N = gradient(form, P)
        out.append((node, 'gloss_black', *sweep(P, N, .0145, np.float64(.0042), False), True))
    out.append(('body', 'reflector', *_bowls(40 if near else 12), True))
    for g, a, b in ((S.GLASS_F, 1.5, .2), (S.GLASS_R, -2.6, -1.5)):       # the rubber the glass is set in
        P = np.array([_find(S.cabin, lambda t, u=u, v=v: (u, v, t), a, b) for u, v in outline(g, .035, .0015, n)])
        out.append(('body', 'black_plastic', *sweep(P, gradient(S.cabin, P), .0135, .0030), False))
        P = np.array([_find(S.cabin, lambda t, u=u, v=v: (u, v, t), a, b) for u, v in outline(g, .035, -.013, n)]); N = gradient(S.cabin, P)
        out.append(('body', 'gloss_black', *sweep(P - N * .0036, N, .032, .0021), False))       # its printed border
        if near: out.append(('body', 'int_black', *sweep(P - N * .0240, -N, .040, .0050), False))       # and the same edge from the seats
    for node, w in (('door', S.W1), ('body', S.W2), ('body', S.W3)):       # side window rubbers
        P = np.array([_find(form, lambda t, u=u, v=v: (t, v, u), 1.1, .3) for u, v in outline(w, .030, -.0045, n)]); N = gradient(form, P)
        out.append((node, 'black_plastic', *sweep(P - N * .0085, N, .0165, .0050), True))
    return out
