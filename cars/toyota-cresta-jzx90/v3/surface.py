"""Shape of the Toyota Cresta JZX90 as one implicit field.

Metres. x runs from the nose (-) to the tail (+) with zero in the middle of the wheelbase,
y is up from the ground, z is across. The field is negative inside the body. All tables come from
the side, front and rear photos through their fitted cameras; the wheelbase is the factory 2.730 m.
"""
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator

AXLE = 1.365
HUB_Y = .302
ARCH = {-1: (-AXLE + .006, .305, .364), 1: (AXLE - .002, .300, .368)}


def table(points, smooth=False):
    p = np.array(points, float)
    f = CubicSpline(p[:, 0], p[:, 1], bc_type='natural') if smooth else PchipInterpolator(p[:, 0], p[:, 1])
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
TOP = table([[-2.3, .6065], [-2.2, .6707], [-2.157, .6978], [-2.117, .7201], [-2.077, .7383], [-2, .7638], [-1.926, .7818], [-1.776, .8179], [-1.626, .8511],
             [-1.475, .8797], [-1.325, .9011], [-1.174, .9166], [-1.024, .9285], [-.9, .9328], [-.7, .9235], [-.4, .9167], [0, .9264], [.5, .9473],
             [1, .9722], [1.4, .9988], [1.7, 1.0229], [1.836, 1.0235], [1.936, 1.0206], [2.037, 1.0156], [2.2, 1.0033], [2.32, .99], [2.45, .9711],
             [2.6, .9431]], smooth=True)
CROWN = table([[-2.3, .003], [-2.1, .0116], [-1.6, .0232], [-1, .03], [-.7, .0166], [-.3, -.0015], [1.2, -.0186], [1.6, .0083], [1.7, .0143], [2.05, .0238], [2.2, .0241], [2.6, .0261]])
SHOULDER = table([[-2.3, .0358], [-1.9, .0811], [-1.2, .1164], [-.75, .1004], [-.4, .0693], [.7, .0801], [1.3, .1108], [1.7, .1037], [1.87, .0863], [2.05, .0834], [2.2, .0714], [2.6, .0531]])
WIDTH = table([[-2.4, .833], [-1.9, .8346], [-1.365, .85], [-.8, .8585], [-.2, .8692], [.3, .8726], [1, .8763], [1.5, .8711], [1.9, .8616], [2.2, .8461], [2.6, .8138]])
# How far the flank falls inwards from its widest line, by height: front wing, doors, rear wing.
FALL_Y = [.10, .18, .25, .33, .42, .50, .57, .64, .70, .76, .82, .88, .94, 1.02, 1.2]
FALL = {
    -1.7: [.054, .0413, .0298, .02, .016, .0136, .0108, .0087, .033, .0741, .1017, .126, .152, .1969, .3219],
    -.7: [.0701, .0507, .036, .0219, .0098, .0031, .0016, .0059, .015, .0299, .0514, .0798, .1143, .1674, .2984],
    .5: [.0691, .0489, .0336, .0191, .0076, .0018, .0005, .0032, .0087, .0181, .0318, .0506, .0753, .1201, .2606],
    1.4: [.0457, .0311, .0202, .0097, .0035, .0046, .0068, .009, .0127, .0246, .0345, .0484, .0771, .1414, .4441],
    2.25: [.0625, .0575, .049, .0391, .0323, .0306, .0305, .0407, .0578, .0677, .0746, .0873, .1103, .1458, .3108],
}
_fx = np.array(sorted(FALL))
_fy = [table(list(zip(FALL_Y, FALL[k])), smooth=True) for k in _fx]
# Nose and tail on the centre line: height, x.
NOSE = table([[.0506, -2.1242], [.1509, -2.16], [.196, -2.1734], [.2211, -2.1774], [.2462, -2.1776], [.2662, -2.1763], [.2913, -2.1777], [.3214, -2.1886],
              [.3565, -2.2027], [.3866, -2.216], [.4016, -2.2205], [.4267, -2.2253], [.4618, -2.2264], [.5019, -2.219], [.532, -2.2056],
              [.5521, -2.1894], [.5671, -2.1749], [.5797, -2.1683], [.6022, -2.1655], [.6273, -2.1646], [.6524, -2.159], [.6775, -2.1502],
              [.6975, -2.1407], [.7226, -2.1247], [.7778, -2.0801], [.9031, -1.94]], smooth=True)
TAIL = table([[.1509, 2.2997], [.2763, 2.3657], [.3214, 2.4065], [.3414, 2.4283], [.3615, 2.4375], [.3816, 2.4334], [.3966, 2.4305], [.4117, 2.434], [.4518, 2.4594],
              [.4919, 2.4761], [.542, 2.4841], [.5772, 2.485], [.6123, 2.475], [.6323, 2.457], [.6524, 2.441], [.6724, 2.4308], [.6875, 2.427],
              [.7527, 2.4295], [.8028, 2.4274], [.843, 2.4194], [.863, 2.414], [.8831, 2.4103], [.9182, 2.4028], [.9533, 2.3843], [.9934, 2.351],
              [1.0335, 2.3083], [1.1288, 2.1917]], smooth=True)
BOTTOM = table([[-2.4, .196], [-2.1, .196], [-1.75, .176], [-1.6, .17], [-1.0, .175], [1.0, .175], [1.6, .27], [1.9, .30], [2.25, .312], [2.6, .325]])

ROOF = table([[-1, 1.2069], [-.5, 1.2676], [-.246, 1.31], [-.121, 1.329], [.004, 1.3408], [.13, 1.3471], [.255, 1.3539], [.381, 1.3602], [.506, 1.3629],
              [.632, 1.3624], [.757, 1.3591], [.883, 1.3513], [1.008, 1.3321], [1.134, 1.3024], [1.3, 1.2478], [1.8, 1.0541]], smooth=True)
# Half width of the cabin by height, and its plan along the car.
CABIN_W = table([[.7, .7853], [.85, .779], [.92, .7688], [.97, .7636], [1.03, .7455], [1.1, .7097], [1.17, .662], [1.23, .6127], [1.28, .5723], [1.34, .5327],
                 [1.5, .4325]], smooth=True)
CABIN_PLAN = table([[-1.3, -.1592], [-.8, -.0996], [-.4, -.0492], [-.15, -.0146], [.1, .003], [.35, .0112], [.7, .0159], [1, -.0002], [1.4, -.0371], [1.8, -.0931]])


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


# Plan of the nose: bow across the car, then a turn to the flank: where it is, how soft, and the slope after it.
# It comes from lamp, fog lamp and lip points seen on the front and the side photo; the silhouettes do not show it.
NOSE_PLAN = [.2216, .7408, .0152, 4.4395]
NOSE_TOP = .016
# Plan of the tail: bow across the car, depth of the corner, its half width and its squareness.
TAIL_PLAN = [.1065, .2932, .9064, 5.261]


def plan(z, bow, depth, half, power):
    u = np.clip(np.abs(z) / half, 0, .9995)
    return bow * z * z + depth * (1 - (1 - u ** power) ** (1 / power))


def nose_plan(z, y=.6):
    bow, turn, soft, slope = NOSE_PLAN
    turn = turn - NOSE_TOP * step(y, .59, .67)      # the wing above the lamp is narrower
    return bow * z * z + slope * soft * np.logaddexp(0, (np.abs(z) - turn) / soft)


def tail_plan(z):
    return plan(z, *TAIL_PLAN)


def front(x, y, z):
    """Signed distance (about) to the nose surface."""
    e = 1e-3
    d = NOSE(y) + .008 + nose_plan(z, y) - x
    sy = (NOSE(y + e) - NOSE(y - e)) / (2 * e)
    sz = (nose_plan(np.abs(z) + e, y) - nose_plan(np.abs(z) - e, y)) / (2 * e)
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
    # The edge at the pillar stands forward of the plane, as the side photo shows. The centre line does not move.
    edge = np.interp(y, [.90, .98, 1.14, 1.20, 1.27, 1.35], [.050, .057, .057, .040, .016, 0])
    return -.737 + (y - .915) * 1.619 - edge - (b - edge) * (1 - (np.abs(z) / zc) ** 2)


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
    soft = np.clip((x - .3593) / 1.104, 0, 1) ** 2 * (3 - 2 * np.clip((x - .3593) / 1.104, 0, 1))   # the rear pillar melts into the wing
    # It fades out below the shoulder. Lower down it would drag the slope of the rear window across the wing as a fold.
    soft = soft * step(y, .74, 1.01)
    k = .014 + side * (.026 + .0664 * soft + .020 * step(-x, .0, 1.1))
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
