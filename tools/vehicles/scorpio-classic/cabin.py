"""The S11 cabin: dash, centre stack, wheel, seats, door cards, headliner and seals. Same frame as shape.py; the driver sits at x = -.40."""
import numpy as np
import shape as S
from sdf import box, capsule, poly, smax, smin, step
from parts import arr

DX = -.40                                   # driver's centre line
FLOOR = .53
WHEEL, TILT, RIM = (DX, 1.180, .315), .50, .184


def _bow(x): return .046 * (np.abs(x) / .75) ** 3        # the dash curves away towards the doors
def _in(x, y, z, gap=.030): return np.maximum(S.cabin(x, y, z) + gap, S.screen(x, y, z) + .016)


def _rect(u, v, hu, hv, r):
    a, b = np.abs(u) - (hu - r), np.abs(v) - (hv - r)
    return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r


# ---------- dash ----------
TOP = [(1.12, 1.10), (1.12, 1.196), (.98, 1.206), (.80, 1.214), (.710, 1.212), (.676, 1.192), (.668, 1.160), (.682, 1.128), (.72, 1.118)]
LOW = [(.700, 1.128), (.684, 1.122), (.680, 1.060), (.690, .965), (.724, .860), (.80, .780), (.92, .745), (1.10, .740), (1.10, 1.128)]
HOOD = [(-.208, 1.090), (-.208, 1.200), (-.150, 1.262), (.150, 1.262), (.208, 1.200), (.208, 1.090)]
WELL = [(-.182, 1.096), (-.182, 1.196), (-.138, 1.242), (.138, 1.242), (.182, 1.196), (.182, 1.096)]


def _stack(y): return .648 - (1.235 - y) * .085            # the face of the centre stack
def _dial(y): return .712 + (y - 1.165) * .20               # the face of the instruments


def dash_top(x, y, z):
    x, y, z = arr(x, y, z); q = z - _bow(x)
    d = smax(poly(q, y, TOP, .014), np.abs(x) - .800, .02)
    pod = np.maximum(_rect(np.abs(x) - .668, y - 1.158, .052, .050, .016), np.maximum(.660 - q, q - .80))
    d = smin(d, pod, .012)
    lip = .634 + np.maximum(1.262 - y, 0) * .30
    hood = smax(poly(x - DX, y + np.maximum(z - .66, 0) * .20, HOOD, .040), np.maximum(lip - z, z - .93), .012)
    d = smin(d, hood, .022)
    st = smax(_rect(x, y - .990, .182, .250, .022), np.maximum(_stack(y) + .006 - z, z - .84), .012)
    d = smin(d, st, .010)
    d = smax(d, -np.maximum(poly(x - DX, y, WELL, .030), z - .722), .004)
    d = smax(d, -np.maximum(_rect(np.abs(x) - .668, y - 1.158, .041, .039, .012), q - .690), .003)
    d = smax(d, -np.maximum(_rect(np.abs(x) - .1385, y - 1.145, .0185, .060, .008), z - .690), .003)
    d = smax(d, -np.maximum(_rect(x, y - .845, .130, .046, .014), z - .740), .006)
    # demister slot along the glass
    d = smax(d, -np.maximum(np.maximum(np.abs(q - .985) - .008, np.abs(x) - .56), 1.196 - y), .003)
    return np.maximum(d, _in(x, y, z))


def dash_low(x, y, z):
    x, y, z = arr(x, y, z); q = z - _bow(x)
    d = smax(poly(q, y, LOW, .034), np.abs(x) - .800, .02)
    lid = _rect(x - .475, y - .955, .240, .098, .020)          # glovebox
    d = smax(d, -np.maximum(np.abs(lid) - .0016, -(poly(q, y, LOW, .034) + .003)), .0015)
    knee = _rect(x - DX, y - .930, .190, .085, .020)
    d = smax(d, -np.maximum(np.abs(knee) - .0016, q - .74), .0015)
    d = np.maximum(d, -np.maximum(poly(x - DX, y, HOOD, .040) - .002, z - .80))
    return np.maximum(d, .176 - np.abs(x))


def dash_strip(x, y, z):
    """The silver blade between the black top and the beige lower half."""
    x, y, z = arr(x, y, z); q = z - _bow(x)
    d = smax(np.abs(y - 1.1235) - .0052, np.maximum(.6765 - q, q - .72), .004)
    return np.maximum(np.maximum(d, np.abs(x) - .762), np.maximum(.183 - np.abs(x), .211 - np.abs(x - DX)))


def _ring(d, w=.0042, k=.003): return np.maximum(np.abs(d) - w, 0) if False else np.abs(d) - w


def silver(x, y, z):
    """Vent bezels, the frame of the stack, knob collars, handles."""
    x, y, z = arr(x, y, z); q = z - _bow(x)
    side = smax(_ring(_rect(np.abs(x) - .668, y - 1.158, .0445, .0425, .014)), np.abs(q - .660) - .006, .003)
    face = z - _stack(y)
    mid = smax(_ring(_rect(np.abs(x) - .1385, y - 1.145, .0215, .0630, .010), .0032), np.abs(face + .002) - .005, .003)
    frame = smax(_ring(_rect(x, y - 1.076, .1700, .1560, .022), .0036), np.abs(face) - .008, .004)
    d = np.minimum(np.minimum(side, mid), frame)
    d = np.minimum(d, smax(_rect(x - .475, y - 1.022, .060, .0085, .006), np.abs(q - .683) - .008, .004))
    return d


def stack_face(x, y, z):
    """Piano black, with the screen's glass flush in it."""
    x, y, z = arr(x, y, z); face = z - _stack(y)
    d = smax(_rect(x, y - 1.076, .1680, .1540, .020), np.abs(face - .004) - .005, .003)
    d = np.maximum(d, -(_rect(np.abs(x) - .1385, y - 1.145, .0190, .0605, .008)))
    return d


def screen_glass(x, y, z):
    x, y, z = arr(x, y, z)
    return np.maximum(_rect(x, y - 1.147, .1110, .0640, .006), np.abs(z - _stack(y) + .0035) - .0016)


def buttons(x, y, z):
    """Switches under the knobs, louvres in the vents, pointers on the knobs: all satin black."""
    x, y, z = arr(x, y, z); q = z - _bow(x); face = z - _stack(y)
    u = (x + .126) % .042 - .021
    d = np.maximum(smax(_rect(u, y - .960, .0175, .0115, .004), np.abs(face + .003) - .005, .003), np.abs(x) - .125)
    lou = np.abs((y - 1.158 + .0075) % .0150 - .0075 - (q - .672) * .35) - .0020
    d = np.minimum(d, np.maximum(np.maximum(lou, np.abs(q - .675) - .010), _rect(np.abs(x) - .668, y - 1.158, .0415, .0395, .012)))
    d = np.minimum(d, np.maximum(np.maximum(np.abs(np.abs(x) - .668) - .003, np.abs(q - .668) - .006), np.abs(y - 1.158) - .039))
    lou = np.abs((y - 1.145 + .0070) % .0140 - .0070 - (face - .012) * .35) - .0019
    d = np.minimum(d, np.maximum(np.maximum(lou, np.abs(face - .012) - .010), _rect(np.abs(x) - .1385, y - 1.145, .0190, .0605, .008)))
    return d


def dial_plate(x, y, z):
    x, y, z = arr(x, y, z)
    return np.maximum(poly(x - DX, y, WELL, .030) - .004, np.abs(z - _dial(y) - .003) - .002)


# ---------- wheel ----------
def _wheel(x, y, z):
    x, y, z = arr(x, y, z); c, s = np.cos(TILT), np.sin(TILT); a, b = y - WHEEL[1], z - WHEEL[2]
    return x - WHEEL[0], a * c + b * s, b * c - a * s          # across, up the rim, away from the driver


def wheel_rim(x, y, z):
    u, v, w = _wheel(x, y, z); r = np.hypot(u, v); t = np.arctan2(v, np.abs(u))
    fat = .0148 + .0020 * np.exp(-((t - .60) / .16) ** 2) + .0012 * np.exp(-((t + .15) / .25) ** 2)
    return np.hypot(r - RIM, w * .94) - fat


def wheel_hub(x, y, z):
    u, v, w = _wheel(x, y, z); a = np.abs(u)
    pad = smax(poly(a, v, [(-.072, .050), (.050, .056), (.074, .030), (.066, -.035), (.036, -.066), (-.036, -.066)], .018),
               np.abs(w + .010 + .9 * (u * u + v * v)) - .026, .016)
    arm = smax(np.maximum(np.abs(v - .004 + .10 * (a - .07)) - .0215, np.abs(a - .120) - .062), np.abs(w - .004) - .0085, .008)
    leg = smax(np.maximum(np.abs(a - .030 - (-v - .06) * .10) - .0125, np.abs(v + .118) - .062), np.abs(w - .006) - .0080, .007)
    return smin(pad, smin(arm, leg, .010), .010)


def wheel_silver(x, y, z):
    u, v, w = _wheel(x, y, z); a = np.abs(u)
    leg = smax(np.maximum(np.abs(a - .030 - (-v - .06) * .10) - .0085, np.abs(v + .116) - .044), np.abs(w + .002) - .0030, .002)
    arm = smax(_ring(_rect(a - .108, v - .001, .026, .0165, .008), .0015), np.abs(w + .004) - .0030, .002)
    return np.minimum(leg, arm)


def wheel_keys(x, y, z):
    u, v, w = _wheel(x, y, z); a = np.abs(u)
    q = np.minimum(_rect(a - .097, v - .001, .0095, .0125, .003), np.minimum(_rect(a - .120, v - .0075, .0095, .0055, .002), _rect(a - .120, v + .0055, .0095, .0055, .002)))
    return smax(q, np.abs(w + .005) - .0035, .002)


def column(x, y, z):
    u, v, w = _wheel(x, y, z)
    d = smax(_rect(u, v, .046, .040, .024), np.abs(w - .200) - .160, .015)
    x, y, z = arr(x, y, z)
    for s in (-1, 1):
        d = np.minimum(d, capsule(u, v, w, (s * .035, .018, .066), (s * .128, .036, .058), (.0075, .0055)))
        d = np.minimum(d, capsule(u, v, w, (s * .128, .036, .058), (s * .165, .042, .054), .0095))
    return d


# ---------- between the seats ----------
def console(x, y, z):
    x, y, z = arr(x, y, z); a = np.abs(x)
    top = .742 + .075 * step(z, .20, .60)
    d = smax(smax(a - .112 - .02 * np.maximum(top - y, 0), y - top, .020), np.maximum(z - .74, -.06 - z), .02)
    d = np.maximum(d, FLOOR - .01 - y)
    for cz in (.115, .205): d = smax(d, -np.maximum(np.hypot(x, z - cz) - .036, .705 - y), .004)
    gate = smax(np.hypot(x / 1.0, (z - .440) * .86) - .060, np.abs(y - .790 - (z - .44) * .16) - .040, .010)
    boot = np.maximum(np.hypot(x, z - .440 + (y - .80) * .10) - .044 + np.clip(y - .80, 0, .1) * .40 + .0022 * np.cos((y - .80) * 420), np.abs(y - .845) - .050)
    knob = np.sqrt(x * x + ((y - .952) / 1.22) ** 2 + (z - .424) ** 2) - .0245
    return np.minimum(np.minimum(smin(d, gate, .006), boot), knob)


def brake_lever(x, y, z):
    x, y, z = arr(x, y, z)
    d = capsule(x, y, z, (.026, .735, .010), (.026, .800, -.190), (.014, .0165))
    return smin(d, box(x, y, z, (.026, .720, .010), (.028, .026, .075), .012), .02)


def lever_silver(x, y, z):
    x, y, z = arr(x, y, z)
    d = capsule(x, y, z, (0, .880, .434), (0, .930, .426), .0062)
    d = np.minimum(d, smax(np.abs(np.hypot(x, (z - .440) * .86) - .060) - .0035, np.abs(y - .826 - (z - .44) * .16) - .005, .003))
    d = np.minimum(d, np.sqrt(x * x + ((y - .972) / .45) ** 2 + (z - .423) ** 2) - .0150)
    d = np.minimum(d, capsule(x, y, z, (.026, .8055, -.206), (.026, .8080, -.214), .0075))
    return d


def carpet(x, y, z):
    x, y, z = arr(x, y, z); a = np.abs(x)
    d = np.maximum(np.abs(y - FLOOR + .002 - .22 * np.maximum(z - .66, 0)) - .012, np.maximum(a - .800, np.maximum(-2.03 - z, z - .97)))
    return smin(d, smax(np.maximum(a - .13, y - .60), np.maximum(-.90 - z, z - .1), .03), .03)


def pedals(x, y, z):
    x, y, z = arr(x, y, z); d = None
    for px, w, h, py in ((-.300, .024, .062, .640), (-.415, .034, .028, .675), (-.520, .034, .028, .675)):
        t = np.maximum(np.abs(x - px) - w, np.maximum(np.abs(y - py) - h, np.abs(z - .770 - (y - py) * .55) - .008))
        t = np.minimum(t, capsule(x, y, z, (px, py + .01, .785), (px, py + .16, .87), .007))
        d = t if d is None else np.minimum(d, t)
    return d


# ---------- seats ----------
def _seat(u, y, z, w, top, hinge, high, lean, deep, pads=1):
    """One upholstered place: u across it, half width w. Returns the whole form."""
    l = z - hinge
    a = np.abs(u)
    side = step(a, w - .115, w - .040)
    ribs = .0035 * np.abs(np.cos((l - .03) * np.pi / .062)) ** 6 * (1 - side)
    cu = smax(smax(a - w, np.abs(l - deep / 2) - deep / 2, .07), smax(y - top - .034 * side * pads - .018 * step(l, deep * .55, deep) + ribs, top - .150 - y, .03), .045)
    c, s = np.cos(lean), np.sin(lean); b, f = (y - top + .06) * c - (l - .005) * s, (l - .005) * c + (y - top + .06) * s
    ribs = .0035 * np.abs(np.cos((b - .02) * np.pi / .072)) ** 6 * (1 - side)
    back = smax(smax(a - w + .028 * step(b, high * .55, high), np.abs(b - high / 2) - high / 2, .09),
                smax(f - .046 - .036 * side * pads * step(b, high, high * .72) + ribs, -.062 - f, .035), .04)
    return cu, back, b, f


def _rest(u, b, f, high, w=.128):
    r = smax(smax(np.abs(u) - w, np.abs(b - high - .100) - .070, .06), np.abs(f - .012) - .048, .055)
    for s in (-1, 1): r = np.minimum(r, np.maximum(np.hypot(u - s * .055, f) - .006, np.abs(b - high - .01) - .05))
    return r


ROWS = ((.400, .245, .872, -.335, .580, .235, .490, 1, .60), (.335, .330, .850, -1.245, .540, .28, .440, .55, .58), (.300, .295, .820, -1.925, .420, .10, .390, .3, .58))


def _row(i, x, y, z):
    cx, w, top, hinge, high, lean, deep, pads, base = ROWS[i]; u = x - cx
    cu, back, b, f = _seat(u, y, z, w, top, hinge, high, lean, deep, pads)
    return np.minimum(cu, back), _rest(u, b, f, high), np.abs(u), w, (cu, back, b, f)


def _mid(i):
    def f(x, y, z):
        x, y, z = arr(x, y, z); _, _, u, w, (cu, back, b, f) = _row(i, x, y, z); top, high = ROWS[i][2], ROWS[i][4]
        cu, back = np.maximum(cu, top - .075 - y), np.maximum(back, np.maximum(-.004 - f, b - high + .070))
        return np.maximum(np.minimum(cu, back), u - (w - .082))
    return f


def _black(i):
    def f(x, y, z):
        x, y, z = arr(x, y, z); d, rest, u, w, _ = _row(i, x, y, z); cx, _, top, hinge = ROWS[i][:4]
        d = np.maximum(d, w - .0815 - u)
        stand = smax(np.abs(x - cx) - w * .82, np.maximum(np.maximum(FLOOR - y, y - top + .12), np.abs(z - hinge - .22) - .19), .02)
        return np.minimum(np.minimum(d, rest), stand)
    return f


seat_front, seat_front_side = _mid(0), _black(0)
seat_mid, seat_mid_side = _mid(1), _black(1)
seat_back, seat_back_side = _mid(2), _black(2)


def armrest(x, y, z):
    x, y, z = arr(x, y, z)
    return box(x, y, z, (.118, 1.045, -.120), (.026, .030, .150), .022)


# ---------- linings ----------
def _windows(x, y, z, g):
    side = .45 - np.abs(x)
    d = np.maximum(np.minimum(np.minimum(poly(z, y, S.W1, .030), poly(z, y, S.W2, .030)), poly(z, y, S.W3, .030)) - g, side)
    d = np.minimum(d, np.maximum(poly(x, y, S.GLASS_F, .035) - g, -.0385 - .055 * step(y, 1.69, 1.62) - S.screen(x, y, z)))
    return np.minimum(d, np.maximum(poly(x, y, S.GLASS_R, .035) - g, -.0385 - .055 * step(y, 1.75, 1.68) - S.backlight(x, y, z)))


def _brow(z): return S.roof(np.float64(.62), z) - .064                 # where the headliner starts to turn over
def _opening(y, z): return smax(S.door_region(y, z), y - _brow(z), .03)


def _liner(x, y, z): return np.maximum(np.maximum(np.abs(S.cabin(x, y, z) + .0360) - .0040, 1.195 - y), -_windows(x, y, z, .002))


def liner(x, y, z):
    x, y, z = arr(x, y, z)
    return np.maximum(_liner(x, y, z), -np.maximum(_opening(y, z) + .008, .60 - np.abs(x)))


def liner_door(x, y, z):
    x, y, z = arr(x, y, z)
    return np.maximum(np.maximum(_liner(x, y, z), _opening(y, z) - .002), .60 - np.abs(x))


def grabs(x, y, z):
    x, y, z = arr(x, y, z); d = None
    for side, zz in ((1, -.02), (1, -.75), (-1, -.75)):         # the driver has a wheel to hold
        a, b = (side * .634, 1.690, zz - .085), (side * .634, 1.690, zz + .085)
        p, q = (side * .600, 1.668, zz - .070), (side * .600, 1.668, zz + .070)
        t = smin(capsule(x, y, z, p, q, .0088), np.minimum(capsule(x, y, z, p, a, .010), capsule(x, y, z, q, b, .010)), .008)
        d = t if d is None else np.minimum(d, t)
    return d


def roof_lamp(x, y, z):
    x, y, z = arr(x, y, z)
    return box(x, y, z, (0, 1.752, .250), (.075, .020, .055), .012)


def _mirror(x, y, z):
    x, y, z = arr(x, y, z); t = .27; u = x * np.cos(t) - (z - .462) * np.sin(t); w = (z - .462) * np.cos(t) + x * np.sin(t)
    v = y - 1.628; v, w = v * np.cos(.075) - w * np.sin(.075), w * np.cos(.075) + v * np.sin(.075)
    return u, v, w, x, y, z


def cabin_mirror(x, y, z):
    u, v, w, x, y, z = _mirror(x, y, z)
    d = smax(_rect(u, v, .122, .034, .020), np.abs(w - .006 - 4 * v * v) - .013, .010)
    d = np.maximum(d, -np.maximum(_rect(u, v, .115, .0275, .014), w + .003))
    return np.minimum(d, capsule(x, y, z, (0, 1.640, .474), (0, 1.728, .478), .0075))


# ---------- door cards ----------
def _card(x, y, z, z0, z1):
    a = np.abs(x); zc, h = (z0 + z1) / 2, (z1 - z0) / 2
    top = box(a, y, z, (.792, 1.172, zc), (.030, .040, h), .018)
    pocket = smax(box(a, y, z, (.780, .630, zc), (.030, .062, h * .74), .016), -box(a, y, z, (.776, .690, zc), (.014, .060, h * .68), .006), .004)
    return np.minimum(top, pocket)


def _arm(x, y, z, zc, h):
    a = np.abs(x)
    d = box(a, y, z, (.768, .915, zc), (.034, .025, h), .018)
    return smin(d, box(a, y, z, (.786, .855, zc), (.018, .060, h * .9), .014), .03)


def _shine(x, y, z, z0, z1):
    a = np.abs(x); zc, h = (z0 + z1) / 2, (z1 - z0) / 2
    d = capsule(a, y, z, (.752, .998, zc + .16), (.752, .962, zc - .10), .0085)
    for q in ((.998, zc + .16), (.962, zc - .10)): d = np.minimum(d, capsule(a, y, z, (.752, *q), (.795, *q), .0085))
    d = np.minimum(d, box(a, y, z, (.7865, 1.072, z1 - .20), (.012, .014, .050), .006))
    return np.minimum(d, box(a, y, z, (.7905, 1.124, zc), (.004, .0035, h * .96), .002))


card_black = lambda x, y, z: np.minimum(_card(*arr(x, y, z), -.135, .705), _arm(*arr(x, y, z), .165, .235))
card_silver = lambda x, y, z: _shine(*arr(x, y, z), -.135, .705)
rear_black = lambda x, y, z: np.minimum(_card(*arr(x, y, z), -.960, -.215), _arm(*arr(x, y, z), -.560, .200))
rear_silver = lambda x, y, z: _shine(*arr(x, y, z), -.960, -.215)


# ---------- swept trims and turned rings: exact edges, few triangles ----------
def outline(pts, r, off, n=.030):
    """Points round a polygon with rounded corners, moved outwards by `off`."""
    from sdf import inset
    q = inset(np.asarray(pts, float), r); R = r + off; out = []
    for i in range(len(q)):
        a, b, c = q[i - 1], q[i], q[(i + 1) % len(q)]
        t0, t1 = np.arctan2(*(b - a)[::-1]) - np.pi / 2, np.arctan2(*(c - b)[::-1]) - np.pi / 2
        turn = (t1 - t0 + np.pi) % (2 * np.pi) - np.pi
        m = max(1, int(np.ceil(abs(turn) / .22)))
        out += [b + R * np.array([np.cos(t0 + turn * k / m), np.sin(t0 + turn * k / m)]) for k in range(m + 1)]
    fine = []
    for a, b in zip(out, out[1:] + out[:1]):
        m = max(1, int(np.ceil(np.hypot(*(b - a)) / n)))
        fine += [a + (b - a) * k / m for k in range(m)]
    return np.array(fine)


def _find(f, make, lo, hi):
    """Root of f along a line, f > 0 at lo."""
    for _ in range(40):
        m = (lo + hi) / 2
        if float(f(*(np.float64(v) for v in make(m)))) > 0: lo = m
        else: hi = m
    return make((lo + hi) / 2)


def sweep(P, N, width, high, closed=True):
    """A rounded strip laid along P, standing on the surface whose normals are N."""
    from sdf import F32
    P, N = np.asarray(P, float), np.asarray(N, float)
    T = (np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else np.gradient(P, axis=0)
    B = np.cross(N, T); B /= np.linalg.norm(B, axis=1, keepdims=True)
    N = np.cross(T, B); N /= np.linalg.norm(N, axis=1, keepdims=True)
    k = np.array([(-.5, -.35), (-.5, .45), (-.40, .86), (-.24, 1), (.24, 1), (.40, .86), (.5, .45), (.5, -.35)])
    m = np.array([(-1, 0), (-1, .15), (-.62, .78), (-.12, 1), (.12, 1), (.62, .78), (1, .15), (1, 0)], float); m /= np.linalg.norm(m, axis=1, keepdims=True)
    V = P[:, None] + B[:, None] * (k[:, 0] * np.broadcast_to(width, len(P))[:, None])[:, :, None] + N[:, None] * (k[:, 1] * high)[None, :, None]
    M = B[:, None] * m[None, :, :1] + N[:, None] * m[None, :, 1:]
    tri, nor = [], []; n = len(P)
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for c in range(len(k) - 1):
            for q in (((i, c), (j, c), (j, c + 1)), ((i, c), (j, c + 1), (i, c + 1))):
                t, w = [V[a] for a in q], [M[a] for a in q]
                if np.dot(np.cross(t[1] - t[0], t[2] - t[0]), sum(w)) < 0: t, w = t[::-1], w[::-1]
                tri.append(t); nor.append(w)
    return np.array(tri), np.array(nor)


def turn(centre, axis, profile, n=28):
    """A lathe: profile is (radius, height along the axis) pairs."""
    a = np.array(axis, float); a /= np.linalg.norm(a); u = np.cross(a, (0, 1, 0) if abs(a[1]) < .9 else (1, 0, 0)); u /= np.linalg.norm(u); v = np.cross(a, u)
    c = np.array(centre, float); pr = np.array(profile, float); tri, nor = [], []
    at = lambda k, t: c + (u * np.cos(t) + v * np.sin(t)) * pr[k, 0] + a * pr[k, 1]
    for k in range(len(pr) - 1):
        d = pr[k + 1] - pr[k]; m = np.array([d[1], -d[0]]) / max(np.hypot(*d), 1e-9)
        for i in range(n):
            t0, t1 = 2 * np.pi * i / n, 2 * np.pi * (i + 1) / n
            w = [(u * np.cos(t) + v * np.sin(t)) * m[0] + a * m[1] for t in (t0, t1)]
            for q in (((k, t0, 0), (k + 1, t0, 0), (k + 1, t1, 1)), ((k, t0, 0), (k + 1, t1, 1), (k, t1, 1))):
                f = [at(b, t) for b, t, _ in q]; g = [w[e] for *_, e in q]; o = np.cross(f[1] - f[0], f[2] - f[0])
                if np.linalg.norm(o) < 1e-12: continue
                if np.dot(o, sum(g)) < 0: f, g = f[::-1], g[::-1]
                tri.append(f); nor.append(g)
    return np.array(tri), np.array(nor)


def _normal(f, P):
    from sdf import gradient
    return -gradient(f, np.asarray(P, float))


def _smooth(P, k=2):
    for _ in range(k): P = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4
    return P


def exact(level):
    """(node, material, triangles, normals, mirrored) for everything above."""
    air = lambda x, y, z: S.cabin(x, y, z) + .030
    n = .035 if level == 'hi' else .12
    out = []
    def lay(node, mat, pts, r, off, width, high, axis, mirror, f=air, smooth=0):
        O = outline(pts, r, off, n)
        if f is S.inside: O[:, 1] = np.minimum(O[:, 1], [_brow(a) for a in O[:, 0]])
        if axis == 'z': P = [_find(f, lambda t, a=a, b=b: (a, b, t), 1.5, .2) for a, b in O]
        elif axis == '-z': P = [_find(f, lambda t, a=a, b=b: (a, b, t), -2.6, -1.5) for a, b in O]
        else: P = [_find(f, lambda t, a=a, b=b: (t, b, a), 1.1, .3) for a, b in O]
        P = _smooth(np.array(P), smooth)
        out.append((node, mat, *sweep(P, _normal(f, P), width, high), mirror))
    lay('int_cabin', 'int_black', S.GLASS_F, .035, -.006, .052, .014, 'z', False)
    lay('int_cabin', 'int_black', S.GLASS_R, .035, -.008, .054, .014, '-z', False)
    lay('door', 'int_black', S.W1, .030, -.002, .026, .013, 'x', True)
    for w in (S.W2, S.W3): lay('int_cabin', 'int_black', w, .030, -.002, .026, .013, 'x', True)
    if level == 'hi':
        floor = [(a, max(b, FLOOR + .012)) for a, b in S.DOOR]
        lay('int_cabin', 'int_black', floor, .030, .004, .028, .021, 'x', True, S.inside, 3)
    # instruments, knobs, cup holders, speakers
    m = 32 if level == 'hi' else 12
    out.append(('int_cabin', 'int_silver', *_join([turn((DX + s * .100, 1.165, _dial(1.165)), (0, .197, -.980), [(.0645, -.002), (.0640, .009), (.0615, .0105), (.0590, .008), (.0590, -.002)], m) for s in (-1, 1)]), False))
    if level == 'hi':
        axis = (0, .085, -1)
        out.append(('body', 'mirror', *pane((0, 1.628, .4585), .27, .075, .1165, .0290, .014), False))
        knob = [turn((x, 1.022, _stack(1.022)), axis, p, 28) for x in (-.092, 0, .092) for p in ([(.0300, -.002), (.0298, .006), (.0280, .0085), (.0262, .0085)], [(.0215, .0250), (.0200, .0268), (.0170, .0268)])]
        out.append(('int_cabin', 'int_silver', *_join(knob), False))
        knob = [turn((x, 1.022, _stack(1.022)), axis, [(.0262, .006), (.0235, .008), (.0215, .0250), (.0170, .0262), (.0, .0245)], 28) for x in (-.092, 0, .092)]
        out.append(('int_cabin', 'int_gloss', *_join(knob), False))
        out.append(('int_cabin', 'int_silver', *_join([turn((0, .7425, z), (0, 1, 0), [(.0405, -.003), (.0400, .0025), (.0365, .0025), (.0355, -.012)], 28) for z in (.115, .205)]), False))
        for node, z in (('door', .580), ('int_cabin', -.340)):
            out.append((node, 'int_black', *turn((.7925, .760, z), (-1, 0, 0), [(.066, .0), (.0655, .009), (.060, .0095), (.058, .006), (.040, .0095), (.0, .0125)], 32), True))
            out.append((node, 'int_silver', *turn((.7925, .760, z), (-1, 0, 0), [(.0690, .0), (.0685, .0085), (.0655, .0100), (.0650, .0085)], 32), True))
    return out


def pane(at, yaw, pitch, hu, hv, r):
    """A flat rounded pane facing backwards, turned towards the driver."""
    n = np.array([-np.sin(yaw), np.sin(pitch) * -1, -np.cos(yaw)]); n /= np.linalg.norm(n)
    u = np.cross((0, 1, 0), n); u /= np.linalg.norm(u); v = np.cross(n, u)
    ring = [np.array(at) + u * a + v * b for a, b in outline([(-hu, -hv), (hu, -hv), (hu, hv), (-hu, hv)], r, 0, 1)]
    tri = []
    for a, b in zip(ring, ring[1:] + ring[:1]):
        t = [np.array(at, float), a, b]
        tri.append(t if np.dot(np.cross(t[1] - t[0], t[2] - t[0]), n) > 0 else t[::-1])
    return np.array(tri), np.tile(n, (len(tri), 3, 1))


def _join(parts): return tuple(np.concatenate(v) for v in zip(*parts))
