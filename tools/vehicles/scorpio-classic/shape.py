"""Scorpio Classic S11 body, left half (x >= 0). Metres; x = left, y = up, z = forward.
Wheels at z = 1.428 / -1.252 on a 2.68 m wheelbase; 4.456 m long, 1.82 m wide over the flares."""
import numpy as np
from sdf import F32, box, capsule, curve, poly, smax, smin, step

FRONT, REAR, AXLE = 1.428, -1.252, .372

# ---------- lower body ----------
_side_y = curve((.28, .815), (.40, .850), (.50, .866), (.62, .874), (.80, .879), (.96, .882), (1.08, .876), (1.16, .862), (1.22, .842), (1.30, .81))
_side_z = curve((-2.35, -.075), (-2.1, -.045), (-1.8, -.020), (-1.2, -.003), (-.3, .0), (.8, -.002), (1.3, -.008), (1.7, -.026), (1.95, -.058), (2.25, -.125))
_clad = curve((-2.35, .800), (-2.05, .815), (-1.86, .862), (-1.66, .930), (-1.46, .982), (-1.26, .998), (-1.08, .980), (-.92, .915), (-.77, .835), (-.60, .793), (0, .783),
              (.72, .788), (.90, .800), (1.02, .842), (1.14, .892), (1.28, .930), (1.43, .944), (1.60, .930), (1.76, .888), (1.92, .826), (2.06, .775), (2.3, .745))
_flare = curve((-2.35, .014), (-2.0, .020), (-1.7, .036), (-1.25, .042), (-.85, .036), (-.6, .028), (.7, .028), (.95, .036), (1.43, .044), (1.75, .036), (2.0, .018), (2.3, .006))
_zc = curve((.28, 2.02), (.33, 2.10), (.38, 2.158), (.44, 2.186), (.52, 2.196), (.64, 2.202), (.745, 2.203), (.785, 2.190), (.82, 2.160), (.88, 2.142), (.96, 2.128),
            (1.04, 2.108), (1.09, 2.080), (1.2, 1.98))
_zr = curve((.34, -2.17), (.42, -2.222), (.50, -2.246), (.66, -2.252), (.720, -2.243), (.752, -2.205), (.785, -2.150), (.82, -2.136), (.95, -2.128), (1.12, -2.108), (1.24, -2.080), (1.4, -2.03))


def side(y, z):
    d = _clad(z) - y
    t = np.minimum(smax(d / .042, 0 * d, .36), 1)              # eased in, so the crease above the arch holds a clean highlight
    lip = (1 - (1 - t) ** 2.3) * _flare(z)
    # the cladding rolls under towards the sill
    under = np.maximum(.52 - y, 0) ** 2 * 1.1
    return _side_y(y) + _side_z(z) + lip - under


def nose(x, y):
    a = np.abs(x)
    z = _zc(y) - .150 * (a / .75) ** 3.4
    # the bumper corners stand proud of the grille shield; a crease runs from the lamp down to the skid plate
    line = .50 + (.80 - y) * .16
    return z - .016 * step(a, line, line + .018) * step(y, .84, .78) * step(y, .40, .46) * 0 + .012 * step(a, line, line + .02) * step(y, .86, .80) * step(y, .42, .48)


def tail(x, y):
    a = np.abs(x)
    return _zr(y) + .060 * (a / .78) ** 4


_bonnet = curve((.80, 1.240), (1.02, 1.236), (1.25, 1.226), (1.5, 1.207), (1.7, 1.178), (1.85, 1.146), (1.97, 1.110), (2.05, 1.078), (2.10, 1.050), (2.14, 1.0), (2.2, .93))
_drop = curve((0, 0), (.30, .002), (.45, .008), (.55, .017), (.65, .034), (.74, .060), (.82, .097), (.90, .15), (1.0, .23))
_c1 = curve((.9, .640), (1.2, .588), (1.5, .540), (1.8, .500), (2.12, .468))
_c2 = curve((1.0, .350), (1.4, .322), (1.8, .300), (2.12, .292))


def bonnet(x, z, scoop=True):
    a = np.abs(x)
    y = _bonnet(z) - _drop(a)
    c1, c2 = _c1(z), _c2(z)
    on = step(z, .98, 1.10) * step(z, 2.12, 1.98)
    y = y + .020 * on * step(a, c1 + .034, c1) * (1 - .55 * step(a, c1 - .01, c1 - .17))       # outer ridge: sharp outside, soft inside
    y = y + .011 * step(z, 1.20, 1.55) * step(z, 2.11, 1.95) * step(a, c2 + .020, c2 - .004)     # raised centre
    if scoop:
        hump = step(z, 1.16, 1.62) ** 1.2 * step(z, 1.632, 1.620) * step(a, .300, .176)
        y = y + .037 * hump
    return y


def lower(x, y, z, scoop=True):
    a = np.abs(x)
    s = (a - side(y, z)) * .985
    f = (z - nose(x, y)) * .93
    r = (tail(x, y) - z) * .97
    d = smax(s, f, .16)
    d = smax(d, r, .13)
    top = (y - bonnet(x, z, scoop)) * .965
    d = smax(d, top, .030)
    floor = .335 + .075 * step(z, 1.95, 1.75) + .02 * step(z, -1.7, -2.0)
    return smax(d, floor - y, .03)


# ---------- greenhouse ----------
_gx = curve((1.0, .872), (1.17, .846), (1.25, .832), (1.45, .796), (1.62, .762), (1.75, .732), (1.86, .700), (2.0, .65))
_gz = curve((-2.2, -.065), (-1.95, -.040), (-1.5, -.012), (-.8, 0), (.1, -.002), (.6, -.020), (1.1, -.050))
_roof = curve((-2.3, 1.925), (-1.9, 1.927), (-1.4, 1.921), (-1.0, 1.908), (-.6, 1.890), (-.2, 1.864), (.1, 1.834), (.30, 1.802), (.46, 1.764), (.6, 1.72), (1.1, 1.60))


def roof(x, z):
    a = np.abs(x)
    y = _roof(z) - .040 * (a / .62) ** 2.6 - .012
    return y + .018 * step(z, -.42, -.80) * step(a, .672, .630)          # the raised rear roof


def screen(x, y, z):
    """Signed distance in front of the windscreen."""
    a = np.abs(x)
    return (z - (1.048 - (y - 1.236) * 1.135 - .105 * (a / .72) ** 2.3)) * .661


def backlight(x, y, z):
    a = np.abs(x)
    return ((-2.062 + (y - 1.30) * .262 + .045 * (a / .7) ** 3) - z) * .967


def cabin(x, y, z):
    a = np.abs(x)
    s = (a - _gx(y) - _gz(z)) * .975
    d = smax(s, (y - roof(x, z)) * .985, .085)
    w = screen(x, y, z)
    d = smax(d, w, .035)
    return smax(d, backlight(x, y, z), .05)


def spoiler(x, y, z):
    a = np.abs(x)
    top = 1.934 - .040 * (a / .62) ** 2.6 + (z + 1.95) * -.05
    d = smax(y - top, top - .040 - .10 * np.maximum(z + 2.06, 0) - y, .012)
    d = smax(d, (a - _gx(y) - _gz(z)) * .975 + .006, .045)          # its ends run flush into the sides
    d = smax(d, -2.085 + .055 * (a / .66) ** 3 - z, .016)
    return smax(d, z + 1.80, .02)


def shell(x, y, z, scoop=True):
    """The whole painted form with nothing cut out of it."""
    d = smin(lower(x, y, z, scoop), smax(cabin(x, y, z), 1.10 - y, 0), .016)
    return smin(d, spoiler(x, y, z), .02)


def form(x, y, z): return shell(x, y, z, False)


# ---------- openings ----------
def ellipse_arch(y, z, cz, r):
    # a little flat on top and wider at the sill, like the pressed arch
    return np.sqrt((z - cz) ** 2 + (np.maximum(y, AXLE - .05) - AXLE) ** 2 * .98) - r


W1 = [(-.085, 1.222), (.735, 1.204), (.325, 1.668), (.27, 1.690), (-.085, 1.702)]
W2 = [(-.275, 1.226), (-.275, 1.708), (-.885, 1.738), (-1.000, 1.262)]
W3 = [(-1.150, 1.292), (-1.048, 1.742), (-1.715, 1.752), (-1.835, 1.330), (-1.800, 1.300)]
DOOR = [(-.176, .425), (.748, .425), (.768, .80), (.768, 1.03), (.752, 1.172), (.302, 1.724), (.262, 1.742), (-.176, 1.756)]
RDOOR = [(-.186, .425), (-.186, 1.758), (-1.010, 1.790), (-1.105, 1.262), (-1.085, 1.05), (-.99, .93), (-.835, .72), (-.800, .425)]
GLASS_F = [(0, 1.262), (.52, 1.252), (.752, 1.228), (.694, 1.60), (.664, 1.694), (.45, 1.716), (0, 1.724), (-.45, 1.716), (-.664, 1.694), (-.694, 1.60), (-.752, 1.228), (-.52, 1.252)]
GLASS_R = [(0, 1.338), (.40, 1.336), (.50, 1.300), (.672, 1.316), (.640, 1.60), (.600, 1.772), (0, 1.798), (-.600, 1.772), (-.640, 1.60), (-.672, 1.316), (-.50, 1.300), (-.40, 1.336)]
GRILLE = [(0, 1.040), (.405, 1.036), (.458, .985), (.408, .835), (.375, .812), (0, .806), (-.375, .812), (-.408, .835), (-.458, .985), (-.405, 1.036)]
MOUTH = [(0, .652), (.412, .650), (.520, .462), (0, .456), (-.520, .462), (-.412, .650)]
LAMP = [(.492, 1.012), (.560, 1.050), (.660, 1.072), (.80, 1.074), (.96, 1.060), (.96, .866), (.80, .874), (.640, .876), (.520, .890)]
DRL = [(.592, .716), (.86, .728), (.86, .702), (.640, .690)]
FOG = [(.590, .650), (.840, .650), (.840, .545), (.665, .545), (.622, .570)]
PLATE_R = [(-.285, .905), (.285, .905), (.275, 1.075), (-.275, 1.075)]
VENT = [(.905, 1.030), (1.085, 1.036), (1.070, 1.060), (.905, 1.056)]


def lamp_region(x, y, z, grow=0.0):
    a = np.abs(x)
    return np.maximum(poly(a, y, LAMP, .022) - grow, 1.705 + (1.075 - y) * .42 - z - grow)


def tail_region(x, y, z, grow=0.0):
    """The two-lobed lower lamp, seen from the side; the inner edge is straight when seen from behind."""
    a = np.abs(x)
    lobe = np.minimum(np.hypot(z + 1.990, y - 1.208) - .098, np.hypot(z + 2.002, y - 1.045) - .093)
    lobe = smin(lobe, np.maximum(z + 1.975, np.abs(y - 1.127) - .172), .012)
    return np.maximum(np.maximum(lobe - grow, .690 - a - grow), z + 1.80)


def strip_region(x, y, z, grow=0.0):
    """The tall upper lamp on the D-pillar."""
    a = np.abs(x)
    yy = poly(a, y, [(.688, 1.318), (.90, 1.318), (.90, 1.782), (.622, 1.782), (.640, 1.72)], .012)
    edge = -1.925 + (y - 1.32) * .215
    return np.maximum(yy - grow, z - edge - grow)


def inside(x, y, z):
    """Cabin air. Below the belt it keeps a door's thickness."""
    a = np.abs(x)
    up = cabin(x, y, z) + .030
    low = np.maximum(np.maximum(a - .792, z - .955), -2.055 - z)
    low = np.maximum(np.maximum(low, y - 1.24), form(x, y, z) + .028)
    return np.maximum(np.maximum(smin(np.maximum(up, 1.16 - y), low, .01), .53 - y), z - 1.6)


def wells(x, y, z):
    a = np.abs(x)
    f = np.maximum(ellipse_arch(y, z, FRONT, .432), np.maximum(.52 - a, y - 1.0))
    r = np.maximum(ellipse_arch(y, z, REAR, .428), np.maximum(.56 - a, y - 1.0))
    return np.minimum(f, r)


def cut(d, region, depth):
    """Sink a region of the skin to a given depth below the form."""
    return region if depth is None else np.maximum(region, -(d + depth))


def solid(x, y, z):
    x, y, z = (np.asarray(v, F32) for v in (x, y, z))
    a = np.abs(x)
    d = shell(x, y, z)
    base = form(x, y, z)
    # scoop mouth, open to the front
    lift = bonnet(x, z, False)
    mouth = np.maximum(np.maximum(a - .172, np.maximum(lift + .0005 - y, y - lift - .0235)), np.maximum(1.50 - z, z - 1.70))
    d = smax(d, -mouth, .003)
    side_on = .45 - a
    for w in (W1, W2, W3):
        d = smax(d, -np.maximum(poly(z, y, w, .030), side_on), .003)
    d = smax(d, -np.maximum(poly(x, y, GLASS_F, .035), .30 - z), .003)
    d = smax(d, -np.maximum(poly(x, y, GLASS_R, .035), z + 1.62), .003)
    d = np.maximum(d, -inside(x, y, z))
    d = smax(d, -wells(x, y, z), .010)
    front = 1.45 - z
    d = smax(d, -cut(base, np.maximum(poly(x, y, GRILLE, .020), front), .055), .004)
    d = smax(d, -cut(base, np.maximum(poly(x, y, MOUTH, .018), front), .080), .005)
    d = smax(d, -cut(base, lamp_region(x, y, z), .085), .003)
    d = smax(d, -cut(base, np.maximum(poly(a, y, DRL, .006), front), .020), .003)
    d = smax(d, -cut(base, np.maximum(poly(a, y, FOG, .016), front), .045), .006)
    back = z + 1.75
    d = smax(d, -cut(base, np.maximum(poly(x, y, PLATE_R, .025), back), .022), .012)
    d = smax(d, -cut(base, tail_region(x, y, z), .030), .003)
    d = smax(d, -cut(base, strip_region(x, y, z), .022), .003)
    for hz, hy in ((-.035, 1.118), (-.905, 1.142)):
        cup = np.sqrt(((z - hz) / 1.75) ** 2 + (y - hy + .004) ** 2 + ((a - .876) * 1.35) ** 2) - .043
        d = smax(d, -cup, .010)
    return d


GAP = .0056


def door_region(y, z): return poly(z, y, DOOR, .030)


def body(x, y, z):
    """Everything painted except the front doors."""
    d = solid(x, y, z)
    a = np.abs(x)
    return np.maximum(d, -np.maximum(door_region(y, z) - GAP, .66 - a)).astype(F32)


def door(x, y, z):
    d = solid(x, y, z)
    return np.maximum(np.maximum(d, door_region(y, z)), .66 - np.abs(x)).astype(F32)
