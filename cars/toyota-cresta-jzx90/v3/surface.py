"""Shape of the Toyota Cresta JZX90 as one implicit field.

Metres. x runs from the nose (-) to the tail (+) with zero in the middle of the wheelbase,
y is up from the ground, z is across. The field is negative inside the body. All tables come from
the side, front and rear photos through their fitted cameras; the wheelbase is the factory 2.730 m.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator, UnivariateSpline

AXLE = 1.365
HUB_Y = .302
ARCH = {-1: (-AXLE + .006, .305, .364), 1: (AXLE - .002, .300, .368)}


def table(points, smooth=0.0):
    p = np.array(points, float)
    if smooth:
        f = UnivariateSpline(p[:, 0], p[:, 1], k=3, s=len(p) * smooth ** 2)
    else:
        f = PchipInterpolator(p[:, 0], p[:, 1])
    lo, hi = p[0, 0], p[-1, 0]
    grid = np.linspace(lo, hi, 2400)
    val = f(grid)
    return lambda v: np.interp(v, grid, val)


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k * .25


def smin(a, b, k):
    return -smax(-a, -b, k)


def step(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def px_x(px):
    return .1264 + (np.asarray(px, float) - 500) / 199.4


def px_y(py):
    return .4924 + (381.9 - np.asarray(py, float)) / 199.4


# Top of the lower body on the centre line: bonnet, belt under the cabin, boot lid.
TOP = table([[-2.30, .600], [-2.20, .668], [-2.157, .698], [-2.117, .7285], [-2.077, .749], [-2.0, .7755], [-1.926, .796],
             [-1.776, .831], [-1.626, .860], [-1.475, .884], [-1.325, .905], [-1.174, .922], [-1.024, .937], [-.90, .945],
             [-.70, .935], [-.40, .925], [0, .934], [.5, .950], [1.0, .972], [1.4, .995], [1.7, 1.016], [1.836, 1.018], [1.936, 1.015],
             [2.037, 1.011], [2.2, 1.0], [2.32, .990], [2.45, .972], [2.6, .945]], .0012)
CROWN = table([[-2.3, .010], [-2.1, .018], [-1.6, .030], [-1.0, .035], [-.7, .02], [-.3, 0], [1.2, .0], [1.6, .03], [2.2, .032], [2.6, .03]])
SHOULDER = table([[-2.3, .08], [-1.9, .12], [-1.2, .14], [-.75, .11], [-.4, .07], [.7, .06], [1.3, .07], [1.8, .10], [2.2, .11], [2.6, .10]])
WIDTH = table([[-2.4, .795], [-1.9, .807], [-1.365, .836], [-.8, .858], [-.2, .873], [.3, .875], [1.0, .872], [1.5, .864], [1.9, .846], [2.2, .822], [2.6, .795]])
# How far the flank falls inwards from its widest line, by height: front wing, doors, rear wing.
FALL_Y = [.10, .18, .25, .33, .42, .50, .57, .64, .70, .76, .82, .88, .94, 1.02, 1.2]
FALL = {
    -1.7: [.05, .035, .024, .012, .004, .000, .001, .012, .032, .062, .094, .124, .157, .21, .34],
    -.7: [.07, .050, .034, .020, .008, .001, .000, .005, .015, .031, .053, .081, .115, .17, .30],
    .5: [.07, .050, .034, .020, .008, .001, .000, .003, .009, .018, .031, .050, .074, .12, .26],
    1.4: [.06, .042, .028, .016, .006, .001, .000, .004, .012, .024, .041, .064, .092, .14, .28],
    1.95: [.080, .066, .050, .031, .015, .003, .006, .036, .067, .090, .106, .120, .140, .17, .30],
}
_fx = np.array(sorted(FALL))
_fy = [table(list(zip(FALL_Y, FALL[k])), .0004) for k in _fx]
# Nose and tail on the centre line, pixels of the side photo (row, column).
NOSE = table([[px_y(b), px_x(a)] for b, a in [(470, 48), (450, 40), (441, 37), (436, 36), (431, 36.2), (427, 37), (422, 37.6), (416, 36.6),
              (409, 34.6), (403, 32.6), (400, 30.6), (395, 28.8), (388, 28.2), (380, 28.8), (374, 30.8), (370, 33.4), (367, 36.2), (364.5, 38.0),
              (360, 38.9), (355, 40), (350, 41.4), (345, 43.0), (341, 44.8), (336, 47.6), (325, 55), (300, 80)]], .0007)
TAIL = table([[px_y(b), px_x(a)] for b, a in [(450, 935), (425, 951), (416, 960), (412, 965), (408, 967), (404, 966.4), (401, 965.6), (398, 966.6), (390, 971.4),
              (382, 974.8), (372, 976.4), (365, 976.4), (358, 974.4), (354, 971), (350, 967.4), (346, 965.8), (343, 965.4), (330, 965.4), (320, 964.8),
              (312, 963.4), (308, 961.8), (304, 961), (297, 958.5), (290, 953.5), (282, 946), (274, 936), (255, 910)]], .0007)
BOTTOM = table([[-2.4, .196], [-2.1, .196], [-1.75, .176], [-1.6, .17], [-1.0, .175], [1.0, .175], [1.6, .27], [1.9, .30], [2.25, .312], [2.6, .325]])

ROOF = table([[-1.0, 1.20], [-.5, 1.262], [-.246, 1.301], [-.121, 1.323], [.004, 1.338], [.13, 1.348], [.255, 1.355], [.381, 1.360], [.506, 1.361], [.632, 1.361],
              [.757, 1.357], [.883, 1.348], [1.008, 1.333], [1.134, 1.312], [1.3, 1.275], [1.8, 1.12]], .001)
# Half width of the cabin by height, and its plan along the car.
CABIN_W = table([[.7, .855], [.85, .826], [.92, .806], [.97, .785], [1.03, .754], [1.10, .714], [1.17, .672], [1.23, .636], [1.28, .604], [1.34, .56], [1.5, .43]], .001)
CABIN_PLAN = table([[-1.3, -.12], [-.8, -.082], [-.4, -.050], [-.15, -.025], [.1, -.006], [.35, .0], [.7, .008], [1.0, .010], [1.4, -.028], [1.8, -.08]])


def width(x, y):
    i = np.clip(np.searchsorted(_fx, x) - 1, 0, len(_fx) - 2)
    t = np.clip((x - _fx[i]) / (_fx[i + 1] - _fx[i]), 0, 1)
    t = t * t * (3 - 2 * t)
    f = np.stack([g(y) for g in _fy])
    fall = np.take_along_axis(f, i[None], 0)[0] * (1 - t) + np.take_along_axis(f, i[None] + 1, 0)[0] * t
    w = WIDTH(x) - fall
    # Rubbing strip along the doors, with pointed ends.
    yc = .5365 + .012 * (x + .35) * .35
    ends = step(x, -.955, -.915) * (1 - step(x, 1.02, 1.055))
    w = w + .0065 * ends * step(y, yc - .0265, yc - .0195) * (1 - step(y, yc + .0165, yc + .0265))
    # Crease from the rear arch into the bumper: the wing above it steps in.
    y0 = .6 + .012 * step(x, 1.7, 2.3)
    w = w - .004 * step(x, 1.62, 2.0) * step(y, y0, y0 + .06)
    # Rolled lip round both arches.
    for cx, cy, r in ARCH.values():
        d = np.hypot(x - cx, y - cy) - r
        w = w + .009 * np.exp(-np.square(np.maximum(d, 0) / .028)) * step(y, .16, .30)
    return w


def nose_plan(z):
    u = np.clip(np.abs(z) / .885, 0, .9995)
    return .16 * z * z + .50 * (1 - (1 - u ** 2.8) ** (1 / 2.8))


def tail_plan(z):
    u = np.clip(np.abs(z) / .880, 0, .9995)
    return .15 * z * z + .42 * (1 - (1 - u ** 2.8) ** (1 / 2.8))


def front(x, y, z):
    """Signed distance (about) to the nose surface."""
    e = 1e-3
    d = NOSE(y) + .008 + nose_plan(z) - x
    sy = (NOSE(y + e) - NOSE(y - e)) / (2 * e)
    sz = (nose_plan(np.abs(z) + e) - nose_plan(np.abs(z) - e)) / (2 * e)
    return d / np.sqrt(1 + np.minimum(sy * sy, 4) + np.minimum(sz * sz, 16))


def rear(x, y, z):
    e = 1e-3
    d = x - TAIL(y) + .004 + tail_plan(z)
    sy = (TAIL(y + e) - TAIL(y - e)) / (2 * e)
    sz = (tail_plan(np.abs(z) + e) - tail_plan(np.abs(z) - e)) / (2 * e)
    return d / np.sqrt(1 + np.minimum(sy * sy, 4) + np.minimum(sz * sz, 16))


def top(x, z):
    a = np.abs(z)
    y = TOP(x) - .005 - .009 * (1 - step(x, -1.3, -1.0)) - CROWN(x) * (a / .7) ** 2
    # Two soft folds of the bonnet, from the pillars to the grille.
    k = step(x, -2.12, -1.8) * (1 - step(x, -1.0, -.8))
    fold = .33 + .24 * (x + 2.1) / 1.2
    return y + .007 * k * (1 - step(a, fold - .02, fold + .075))


def lower(x, y, z):
    a = np.abs(z)
    side = (a - width(x, y)) * .985
    ends = np.where(x < 0, front(x, y, z), rear(x, y, z))
    body = smax(side, ends, .05)
    k = SHOULDER(x)
    lid = (y - top(x, z)) * .98
    # The bonnet and boot edges are tight, the shoulders are soft.
    near = np.exp(-np.square(np.maximum(-ends, 0) / .10))
    body = smax(body, lid, np.where(x < 0, k * (1 - near) + (.022 + .4 * k * step(a, .45, .85)) * near, k * (1 - near * (.5 - .25 * step(a, .3, .75)))))
    return smax(body, BOTTOM(x) - y, .02)


def screen_front(y, z):
    """x of the windscreen plane."""
    zc = np.interp(y, [.90, 1.264, 1.35], [.720, .535, .49])
    b = np.interp(y, [.90, 1.018, 1.09, 1.21, 1.27, 1.35], [.20, .178, .160, .112, .085, .06])
    return -.737 + (y - .915) * 1.619 - b * (1 - (np.abs(z) / zc) ** 2)


def screen_rear(y, z):
    zc = np.interp(y, [1.0, 1.276, 1.35], [.68, .556, .52])
    b = np.interp(y, [1.0, 1.10, 1.19, 1.23, 1.276, 1.35], [.20, .20, .168, .15, .12, .10])
    return 1.092 + (1.276 - y) * 1.925 + b * (1 - (np.abs(z) / zc) ** 2)


def cabin(x, y, z):
    a = np.abs(z)
    w = CABIN_W(y) + CABIN_PLAN(x) * (.55 + .45 * step(y, .9, 1.25))
    side = (a - w) * .86
    roof = y - (ROOF(x) - .005 - .042 * (a / .53) ** 2.4)
    ws = (screen_front(y, z) - x) * .53
    rs = (x - screen_rear(y, z)) * .46
    f = smax(side, roof, .042)
    f = smax(f, ws, .035)
    f = smax(f, rs, .05)
    return smax(f, .75 - y, .02)


def body(x, y, z):
    a = np.abs(z)
    side = step(a, .40, .74)
    soft = np.clip((x - .35) / 1.5, 0, 1) ** 2 * (3 - 2 * np.clip((x - .35) / 1.5, 0, 1))   # the rear pillar melts into the wing
    k = .014 + side * (.026 + .13 * soft + .020 * step(-x, .0, 1.1))
    return smin(lower(x, y, z), cabin(x, y, z), k)


def gradient(f, p, e=1.2e-3):
    x, y, z = p.T
    g = np.stack([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], 1) / (2 * e)
    return g


def project(p, f=body, turns=3):
    """Move points onto the surface; returns points and unit normals."""
    p = p.copy()
    for _ in range(turns):
        g = gradient(f, p)
        p -= g * np.clip(f(*p.T) / np.maximum((g * g).sum(1), .05), -.01, .01)[:, None]
    g = gradient(f, p)
    return p, g / np.linalg.norm(g, axis=1, keepdims=True)
