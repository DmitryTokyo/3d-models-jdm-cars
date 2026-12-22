"""Six-spoke 16-inch alloy wheel with a tyre. The axis is z, the outer face looks to +z, the centre is the hub."""
import numpy as np
from mesh import Mesh, blob, cut, grid, join, lathe, outward, poly_distance, rounded, smooth_closed, sweep, wall

R_TYRE, R_RIM, HALF = .3165, .2185, .1025
SPOKES = 6


def tyre():
    p = [(.2090, .075), (.2140, .088), (.2200, .0955), (.2300, .1010), (.2480, .1065), (.2660, .1072), (.2840, .1040), (.2960, .0980), (.3060, .0890), (.3115, .0800), (.3140, .0730)]
    side = np.array(p)
    t = np.linspace(0, 1, 60)
    i = np.linspace(0, 1, len(p))
    from scipy.interpolate import PchipInterpolator
    side = np.stack([PchipInterpolator(i, side[:, 0])(t), PchipInterpolator(i, side[:, 1])(t)], 1)
    # Fine rings of the sidewall.
    for r0 in (.2255, .2925):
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


def face_z(r):
    """Depth of the wheel face by radius: flat cap, spokes that dip a little, a stepped lip."""
    return np.interp(r, [0, .05, .072, .0765, .080, .11, .15, .180, .190, .1945, .1975, .205, .2100, .2140, .2185],
                     [.0800, .0792, .0765, .0740, .0735, .0760, .0790, .0795, .0790, .0775, .0850, .0885, .0900, .0890, .0850])


def window():
    """One opening between two spokes, as (radius along x, across): wide at the rim, rounded at the hub."""
    half_out, half_in = np.radians(20.5), np.radians(12.5)
    ro, ri = .1845, .1010
    arc = [(ro * np.cos(t), ro * np.sin(t)) for t in np.linspace(-half_out, half_out, 9)]
    left = (ri * np.cos(half_in), ri * np.sin(half_in))
    pts = [(*arc[0], .016)] + [(*p, 0) for p in arc[1:-1]] + [(*arc[-1], .016), (.142, .0405, .03), (*left, .022), (left[0] - .008, 0, .03), (left[0], -left[1], .022), (.142, -.0405, .03)]
    return smooth_closed(pts, 0, 7)


def rim():
    r = np.unique(np.concatenate([np.linspace(.0, .2185, 120), [.0755, .0765, .0775, .1945, .1975]]))
    a = np.linspace(0, 2 * np.pi, 480, endpoint=False)
    p = np.stack([r[:, None] * np.cos(a), r[:, None] * np.sin(a), np.zeros((len(r), len(a)))], -1)
    disc = grid(p, close_v=True)
    poly = window()

    def dist(v):
        t = np.arctan2(v[:, 1], v[:, 0])
        s = 2 * np.pi / SPOKES
        t = t - s * np.round(t / s)
        q = np.hypot(v[:, 0], v[:, 1])
        return poly_distance(poly, np.stack([q * np.cos(t), q * np.sin(t)], 1))
    _, solid = cut(disc, dist)

    def lift(v):
        rr = np.hypot(v[:, 0], v[:, 1])
        d = np.maximum(dist(v), 0)
        k = np.clip(d / .017, 0, 1)
        on = np.clip((rr - .078) / .012, 0, 1) * np.clip((.1955 - rr) / .008, 0, 1)
        rib = face_z(rr) - .015 * (1 - np.sqrt(np.clip(1 - (1 - k) ** 2.4, 0, 1))) * on
        # The spokes are crowned in the middle.
        return np.stack([v[:, 0], v[:, 1], rib], 1)
    flat = solid.v
    e = 6e-4
    gx, gy = [(lift(flat + d)[:, 2] - lift(flat - d)[:, 2]) / (2 * e) for d in (np.array([e, 0, 0]), np.array([0, e, 0]))]
    n = np.stack([-gx, -gy, np.ones(len(gx))], 1)
    m = outward(Mesh(lift(flat), solid.f, n / np.linalg.norm(n, axis=1, keepdims=True)), [0, 0, -1])
    solid = m
    walls = wall(Mesh(solid.v, solid.f), np.array([0, 0, -.034]), keep=lambda c: (np.hypot(c[:, 0], c[:, 1]) < .2))
    barrel = lathe([(.2185, .085), (.2190, .078), (.2060, .070), (.1975, .055), (.1930, .02), (.1900, -.09), (.2150, -.095)], 120).with_normals(35)
    return m, walls, barrel


def emblem(r=.021, z=.0815, w=.0016):
    """Three ovals of the Toyota badge."""
    out = []
    t = np.linspace(0, 2 * np.pi, 49)[:-1]
    for a, b, cy in ((1, .68, 0), (.62, .27, .36), (.24, .62, 0)):
        path = np.stack([r * a * np.cos(t), r * (b * np.sin(t) + cy * .68), np.full(len(t), z)], 1)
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
    face, walls, barrel = rim()
    disc, cal = brakes()
    ring = outward(lathe([(.0752, .0755), (.0765, .0725), (.0778, .0750)], 96)).with_normals()
    back = lathe([(.02, -.04), (.20, -.04)], 48).with_normals()
    nuts = join(*[blob((.018, .018, .02), (.052 * np.cos(q), .052 * np.sin(q), .03), 3, 16) for q in np.radians(np.arange(0, 360, 72))])
    a = np.radians(-60 + 17)
    valve = sweep([(.176 * np.cos(a), .176 * np.sin(a), .03), (.172 * np.cos(a), .172 * np.sin(a), .062)], rounded(.007, .007, .003))
    return [('rubber', t), ('dark', sipes), ('wheel', join(face, walls, barrel)), ('gap', ring), ('satin', emblem()), ('disc', disc), ('caliper', cal), ('dark', back), ('caliper', nuts), ('black', valve)]
