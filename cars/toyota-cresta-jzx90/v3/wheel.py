"""Six-spoke 16-inch alloy wheel with a tyre. The axis is z, the outer face looks to +z, the centre is the hub."""
import numpy as np
from mesh import Mesh, cut, grid, join, lathe, outward, poly_distance, rounded, sweep

R_TYRE, R_RIM, HALF = .3165, .2185, .1025
SPOKES = 6
GROW = 1.024                 # the rim is drawn for R_RIM; the side photo shows it this much larger


def tyre():
    p = [(.2140, .075), (.2190, .088), (.2245, .0955), (.2330, .1010), (.2480, .1065), (.2660, .1072), (.2840, .1040), (.2960, .0980), (.3060, .0890), (.3115, .0800), (.3140, .0730)]
    side = np.array(p)
    t = np.linspace(0, 1, 60)
    i = np.linspace(0, 1, len(p))
    from scipy.interpolate import PchipInterpolator
    side = np.stack([PchipInterpolator(i, side[:, 0])(t), PchipInterpolator(i, side[:, 1])(t)], 1)
    # Fine rings of the sidewall.
    for r0 in (.2295, .2925):
        side[:, 1] += .0012 * np.exp(-((side[:, 0] - r0) / .0012) ** 2)
    tread = []
    for z in np.linspace(.073, -.073, 147):
        g = min(abs(abs(z) - a) for a in (.018, .047))
        r = R_TYRE - .0022 * (z / .073) ** 2 - (.007 if g < .0042 else 0)
        tread.append((r, z))
    prof = np.concatenate([side, tread, side[::-1] * [1, -1]])
    m = outward(lathe(prof, 180)).with_normals(32)
    cuts = []                              # cross sipes on the shoulders
    a = np.arange(0, 2 * np.pi, 2 * np.pi / 66)
    for s in (1, -1):
        for k, t in enumerate(a):
            z = np.linspace(.052, .088, 7)
            r = np.interp(z, [.052, .073, .080, .089], [.3154, .3146, .3119, .3066])
            w = t + s * .02 + (z - .05) * .8
            c, d = np.stack([r * np.cos(w), r * np.sin(w), s * z], 1), .0016 / .31
            e = np.stack([r * np.cos(w + 2 * d), r * np.sin(w + 2 * d), s * z], 1)
            cuts.append(grid(np.stack([c, e], 1)))
    return m, join(*[c.with_normals() for c in cuts])


def curve(points):
    """Smooth function of the radius through (radius, depth) points, without overshoot."""
    from scipy.interpolate import PchipInterpolator
    r, z = np.array(points).T
    return PchipInterpolator(r, z)


R_CAP = .0790
RING = .1945                 # inner edge of the flat outer ring
CAP_Z = curve([(0, .0968), (.03, .0964), (.06, .0951), (.0762, .0937), (.0780, .0932), (R_CAP - .0002, .0912)])
# Convex face: highest at the cap, it falls to the ring; a fine step, then the lip.
FACE_Z = curve([(.0793, .0912), (.0803, .0930), (.10, .0921), (.13, .0900), (.16, .0878), (.18, .0863), (.1900, .0855), (.1922, .0846), (.1932, .0846), (.1948, .0862), (.2085, .0862),
                (.2098, .0850), (.2106, .0850), (.2122, .0880), (.2145, .0892), (.2165, .0885), (.2185, .0850)])


def window():
    """Opening between two spokes on the axis x, from cresta-wheel-2.jpg: outline and its outward normals.

    The table is half of the outline: radius as a share of the rim radius, half angle in degrees.
    """
    from scipy.interpolate import CubicSpline
    half = [(.457, 0), (.463, 5), (.485, 10), (.522, 14.8), (.580, 18.3), (.650, 19.9), (.750, 20.4), (.830, 20.4), (.872, 18.9), (.889, 15), (.890, 10), (.890, 5), (.890, 0)]
    pts = half + [(r, -a) for r, a in half[-2:0:-1]]
    p = np.array([(r * R_RIM * np.cos(np.radians(a)), r * R_RIM * np.sin(np.radians(a))) for r, a in pts])
    p = np.concatenate([p, p[:1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1) ** .5)])
    fine = CubicSpline(s, p, bc_type='periodic')(np.linspace(0, s[-1], 2001))
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))])
    t = np.linspace(0, s[-1], 181)[:-1]
    p = np.stack([np.interp(t, s, fine[:, k]) for k in (0, 1)], 1)
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    n = np.stack([-d[:, 1], d[:, 0]], 1) / np.linalg.norm(d, axis=1, keepdims=True)
    return p, n


def rim():
    """(painted face, darker inside of the windows).

    The face is a flat-topped plateau, cut by the windows, with a quarter-round shoulder along each window.
    """
    p, n = window()
    r = np.hypot(*p.T)
    ease = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
    k = ease((RING - .001 - r) / .012)                 # wide shoulder on the spokes, a small radius at the ring
    side = ease((r - .102) / .030)
    wide, deep = .0016 + (.0112 + .0045 * side) * k, .0030 + .0190 * k
    step = .0042 * ease((r - .108) / .038) * k         # the ridge: the plateau stands over the shoulder, it fades to the hub
    edge = p + n * wide[:, None]
    lip = .0034 * step / .0042                         # width of the ridge flank
    rows = []

    def row(off, drop):
        xy = p + n * off[:, None]
        rows.append(np.concatenate([xy, (FACE_Z(np.hypot(*xy.T)) - drop)[:, None]], 1))
    for u, d in ((0, 0), (.1, .02), (.2, .08), (.3, .18), (.4, .31), (.7, .74), (.8, .86), (.9, .95)):
        row(wide - lip * u, step * d)
    for t in np.linspace(0, np.pi / 2, 17):            # from the foot of the ridge down to the opening
        row((wide - lip) * (1 - np.sin(t)), step + (deep - step) * (1 - np.cos(t)))
    shoulder = grid(rows, close_v=True).with_normals(32)
    shoulder = shoulder if shoulder.n[:, 2].sum() > 0 else shoulder.flipped()
    throat = grid([rows[-1], np.concatenate([p, np.full((len(p), 1), .034)], 1)], close_v=True).with_normals(50)

    radii = np.unique(np.concatenate([np.linspace(.0793, R_RIM, 90), np.linspace(.0793, .0807, 6), np.linspace(.1910, .1960, 10), np.linspace(.2080, R_RIM, 26)]))
    a = np.linspace(0, 2 * np.pi, 480, endpoint=False)
    disc = grid(np.stack([radii[:, None] * np.cos(a), radii[:, None] * np.sin(a), np.repeat(FACE_Z(radii)[:, None], len(a), 1)], -1), close_v=True)
    turn = 2 * np.pi / SPOKES

    def dist(v):
        t = np.arctan2(v[:, 1], v[:, 0])
        t = t - turn * np.round(t / turn)
        q = np.hypot(v[:, 0], v[:, 1])
        return poly_distance(edge, np.stack([q * np.cos(t), q * np.sin(t)], 1)) + 5e-5
    _, top = cut(disc, dist)

    def smooth(m, fn):
        """Exact normals of a surface that is turned round the axis."""
        q = np.maximum(np.hypot(m.v[:, 0], m.v[:, 1]), 1e-9)
        s = fn.derivative()(np.clip(q, fn.x[0], fn.x[-1]))
        nn = np.stack([-s * m.v[:, 0] / q, -s * m.v[:, 1] / q, np.ones(len(q))], 1)
        m = Mesh(m.v, m.f, nn / np.linalg.norm(nn, axis=1, keepdims=True))
        t = m.v[m.f[0]]
        return m if np.cross(t[1] - t[0], t[2] - t[0])[2] > 0 else Mesh(m.v, m.f[:, ::-1], m.n)
    parts, inner = [smooth(top, FACE_Z)], []
    for i in range(SPOKES):
        c, s = np.cos(i * turn), np.sin(i * turn)
        m = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
        for q, to in ((shoulder, parts), (throat, inner)):
            to.append(Mesh(q.v @ m.T, q.f, q.n @ m.T))
    r = np.concatenate([np.linspace(1e-5, .0755, 40), np.linspace(.0760, R_CAP - .0002, 10)])
    parts.append(smooth(lathe(np.stack([r, CAP_Z(r)], 1), 144), CAP_Z))
    # Behind the windows the barrel has a ledge: a dark throat, then a lit step.
    parts.append(lathe([(R_RIM, .085), (.2190, .078), (.2060, .070), (.1985, .058)], 120).with_normals(35))
    ledge = [(.1800, .0505), (.1735, .0490), (.1675, .0485), (.1655, .0470), (.1650, .0440)]
    parts.append(lathe(ledge, 144).with_normals(40))
    inner.append(lathe([(.1950, .0835), (.1935, .072), (.1905, .062), (.1860, .0545), ledge[0]], 144).with_normals(40))
    inner.append(lathe([ledge[-1], (.1660, .036), (.1900, .010), (.1900, -.09), (.2150, -.095)], 144).with_normals(40))
    return join(*parts), join(*inner)


BADGE = ((1, .68, 0), (.62, .27, .36 * .68), (.24, .62, 0))                 # half width, half height, centre
CAP_BADGE = ((.96, .85, 0), (.68, .28, .47), (.24, .72, .02))         # rounder, from cresta-wheel-2.jpg


def emblem(r=.021, z=.0815, w=.0016, ovals=BADGE):
    """Three ovals of the Toyota badge. The depth z is a number or a function of the radius."""
    out = []
    t = np.linspace(0, 2 * np.pi, 49)[:-1]
    for a, b, cy in ovals:
        x, y = r * a * np.cos(t), r * (b * np.sin(t) + cy)
        path = np.stack([x, y, z(np.hypot(x, y)) if callable(z) else np.full(len(t), z)], 1)
        sec = rounded(w * 1.5, w, w * .3, 2)
        tan = np.roll(path, -1, 0) - np.roll(path, 1, 0)
        tan /= np.linalg.norm(tan, axis=1, keepdims=True)
        nor = np.cross(tan, [0, 0, 1.])
        p = path[:, None] + nor[:, None] * sec[None, :, :1] + np.array([0, 0, 1.]) * sec[None, :, 1:]
        out.append(outward(grid(p, True, True)).with_normals(50))
    return join(*out)


def brakes():
    disc = outward(lathe([(.045, .020), (.075, .020), (.0752, .008), (.148, .008), (.148, -.014), (.045, -.014)], 96)).with_normals(30)
    a = np.linspace(np.radians(150), np.radians(212), 16)
    path = np.stack([.128 * np.cos(a), .128 * np.sin(a), np.full(16, .002)], 1)
    cal = sweep(path, rounded(.058, .062, .012), up=(0, 0, 1))
    return disc, cal


def wheel():
    """Parts as [(material, mesh)]."""
    t, sipes = tyre()
    face, inside = rim()
    disc, cal = brakes()
    ring = lathe([(R_CAP - .0004, .0915), (R_CAP, .0890), (R_CAP + .0006, .0915)], 144).with_normals()
    back = lathe([(.02, -.04), (.188, -.04)], 48).with_normals()
    badge = emblem(.0227, lambda r: CAP_Z(r) + .0004, .0015, CAP_BADGE)
    a = np.radians(-60)
    valve = sweep([(.1755 * np.cos(a), .1755 * np.sin(a), .045), (.1700 * np.cos(a), .1700 * np.sin(a), .070)], rounded(.007, .007, .003))
    face, inside, ring, badge, valve = [Mesh(m.v * [GROW, GROW, 1], m.f, m.n) for m in (face, inside, ring, badge, valve)]
    return [('rubber', t), ('dark', sipes), ('wheel', face), ('disc', inside), ('gap', ring), ('satin', badge), ('disc', disc), ('caliper', cal), ('dark', back), ('black', valve)]
