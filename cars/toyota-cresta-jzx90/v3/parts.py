"""All parts of the car on the body surface. Lines are pixels of the photos: side, front (left half of the car
is the right half of the photo) and rear (mirrored: the right half of the photo stands for both halves)."""
import numpy as np

import surface as S
import wheel as W
from mesh import (Mesh, blob, cut, grid, join, lathe, outward, poly_distance, refine, rounded, smooth_closed, sweep, wall)
from photos import pixels, ray, scale

step = S.step
SIDE = {
    'glass': [(340, 298, 3), (352, 283, 8), (376, 262, 20), (402, 244, 30), (430, 229.5, 30), (456, 221.5, 25), (482, 218.5, 20), (530, 216.5), (560, 216), (606, 216.5, 20), (640, 219, 20), (662, 225, 18),
              (681, 238, 18), (700, 256.5, 12), (710, 270, 6), (708, 279, 5), (700, 283, 6), (686, 285.5, 8), (620, 288), (535, 292), (400, 297), (346, 299, 3)],
    'pillar': [(532.5, 214), (556, 214), (551, 293), (519.5, 293)],
    'door_front': [(322, 283), (319.5, 288), (314, 297), (309, 307), (305.5, 322), (303, 340), (302, 362), (302.6, 380), (304.5, 395), (308, 409), (313, 421), (318, 432)],
    'door_mid': [(547, 212), (545, 228), (540, 260), (535, 291), (531.3, 312), (529, 335), (528, 358), (528.4, 380), (530, 398), (533, 413), (537, 426), (538, 434)],
    'door_rear': [(661, 219), (667, 221.5), (680, 228), (700, 242), (720, 259.5), (733, 273), (739.5, 284), (742, 297), (741.4, 312), (739.6, 326), (736.6, 335.5), (731, 340.3), (719, 346.5),
                  (704, 356), (692, 367), (683, 380), (677, 394), (673, 409), (671.5, 424), (671, 434)],
    'frame_top': [(455, 216.5), (482, 213.6), (530, 211.6), (590, 211.8), (635, 214.0), (661, 219)],
    'fuel': [(796, 288.5, 6), (832, 288.5, 6), (835, 316, 6), (797.5, 316, 6)],
    'handle_front': [(477, 314.5, 6), (513, 312.8, 5), (517, 325, 4), (480, 326.5, 6)],
    'cup_front': [(480.5, 316, 4), (508, 314.5, 4), (508, 323.2, 2), (482, 324, 3)],
    'handle_rear': [(692.5, 306, 6), (728, 303.6, 6), (731, 315.5, 5), (694, 318, 6)],
    'cup_rear': [(696, 307.2, 4), (723, 305.4, 4), (723.4, 314.2, 2), (697, 315.4, 3)],
}
FRONT = {
    'screen': [(480, 53.5), (560, 54.8), (640, 58.5), (690, 63, 10), (717, 67.5, 6), (735, 93), (760, 130), (806, 199), (828, 232), (480, 232)],
    'grille': [(480, 284.2), (600, 284.9), (657, 286.2, 8), (667.5, 291, 4), (679, 336, 5), (674, 343, 4), (640, 344.7), (480, 345.2)],
    'mesh': [(480, 289.6), (600, 290.2), (654, 291.5, 5), (662, 296, 3), (672.5, 333, 4), (667, 338, 4), (640, 340), (480, 342.5)],
    'intake': [(480, 422.5), (680, 423.5), (702, 425, 7), (699, 441, 8), (689, 461, 10), (672, 472.5, 10), (640, 474), (480, 475)],
    'fog': [(727, 427.5, 8), (878, 426.5, 3), (872, 443, 8), (858, 456, 14), (800, 462), (706, 466, 2), (718, 446, 6)],
    'fog_lens': [(781, 429.5, 2), (874.5, 428.5, 3), (868, 443, 8), (855, 452.5, 12), (774.5, 460, 2)],
    'vent': [(713, 501, 2), (849, 499, 2), (838, 515.5, 5), (739, 519, 5)],
    'recess': [(480, 379), (579, 379, 3), (587.5, 387, 4), (586, 424), (480, 424)],
}
REAR = {
    'screen': [(480, 51.5), (570, 53.5), (640, 57.5), (690, 62, 20), (716, 67, 14), (731, 77, 14), (752, 100), (781, 133), (802, 158), (806, 185), (480, 185)],
    'recess': [(480, 346.5), (580, 346.5, 6), (594, 356, 8), (591, 398, 10), (581, 429, 3), (480, 429)],
}


def region(view, name, r=1.0, limit=None, src=None):
    """Signed distance in metres to a line on a photo."""
    table = src or {'side': SIDE, 'front': FRONT, 'rear': REAR}[view]
    poly = smooth_closed(table[name], 0, 7)

    def fn(v):
        d = poly_distance(poly, pixels(view, v)) / scale(view, v)
        if limit is not None:
            d = np.maximum(d, limit(v))
        return d
    return fn


def open_line(points, n=90):
    from scipy.interpolate import CubicSpline
    p = np.array(points, float)
    t = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    return CubicSpline(t, p)(np.linspace(0, t[-1], n))


class Car:
    def __init__(self, half):
        self.rest = half
        self.out = {}

    def add(self, name, mat, *meshes, both=True):
        m = join(*meshes)
        if both and len(m.f):
            m = join(m, m.mirrored())
        if len(m.f):
            key = (name, mat)
            self.out[key] = join(self.out[key], m) if key in self.out else m

    def take(self, fn):
        inside, self.rest = cut(self.rest, fn)
        return inside

    def groove(self, dist, width=.0038, depth=.011, where=None, bucket=None):
        """A shut line: the strip goes out of the panel and comes back as a dark channel under it."""
        near = lambda v: np.maximum(np.abs(dist(v)) - .03, where(v) if where else -1)
        strip, rest = cut(self.rest, near)
        strip_a, r1 = cut(strip, lambda v: dist(v) - width / 2)
        g, r2 = cut(strip_a, lambda v: -dist(v) - width / 2)
        self.rest = join(rest, r1, r2)
        if len(g.f):
            floor = Mesh(g.v - g.n * depth, g.f, g.n)
            (self.gaps if bucket is None else bucket).append(floor)
            w = wall(Mesh(g.v, g.f), lambda v: -normals_at(v) * depth)
            if w:
                self.gaps.append(w)


def normals_at(v):
    g = S.gradient(S.body, v)
    return g / np.linalg.norm(g, axis=1, keepdims=True)


def shift(m, by):
    return Mesh(m.v + m.n * by, m.f, m.n)


# Lines of the front lamp on the body: u = |z| + x runs along the lamp and round the corner, then the height.
# The side photo shows the lamp about 15 mm higher than the front photo. The lines take 30 % of that, so both stay within 3 px.
LAMP = {
    'bonnet': [(-2.40, .671), (-2.15, .672), (-1.90, .674), (-1.73, .6785), (-1.61, .6825), (-1.51, .686), (-1.42, .6875), (-1.32, .688), (-1.25, .6875), (-1.19, .6866),
               (-1.135, .6843), (-1.10, .681), (-1.072, .6766), (-1.056, .6695), (-1.0495, .658)],
    'border': [(-1.0495, .658), (-1.052, .643), (-1.053, .629), (-1.056, .6145), (-1.062, .600), (-1.071, .586), (-1.0785, .571), (-1.082, .5665)],
    'bumper': [(-1.082, .5665), (-1.15, .5652), (-1.21, .564), (-1.29, .561), (-1.37, .559), (-1.50, .5575), (-1.65, .5565), (-1.80, .555), (-2.40, .555)],
    'top': [(-1.90, .661), (-1.78, .6655), (-1.71, .668), (-1.613, .672), (-1.51, .675), (-1.42, .6765), (-1.322, .679), (-1.257, .6805), (-1.19, .679), (-1.136, .676),
            (-1.10, .6725), (-1.075, .667), (-1.061, .658)],
    'outer': [(-1.061, .658), (-1.0615, .643), (-1.062, .629), (-1.066, .6145), (-1.070, .600), (-1.079, .586), (-1.086, .5725)],
    'low': [(-1.086, .5725), (-1.142, .5706), (-1.207, .5688), (-1.29, .5668), (-1.365, .5657), (-1.42, .5645), (-1.47, .564), (-1.65, .562), (-1.80, .5608), (-1.90, .5608)],
    # The amber part: an upright strip with a foot.
    'amber': [(-1.083, .6505), (-1.0665, .6505), (-1.071, .6245), (-1.075, .6145), (-1.078, .605), (-1.084, .595), (-1.092, .583), (-1.125, .583), (-1.125, .594), (-1.104, .596),
              (-1.100, .605), (-1.097, .6145), (-1.092, .624), (-1.088, .632)],
}


def lamp_region(*names):
    """Signed distance to a closed line of the lamp, on the body."""
    line = np.concatenate([open_line(LAMP[n], 60) if n != 'amber' else np.array(LAMP[n]) for n in names])
    return lambda v: np.where(v[:, 0] < -1.6, poly_distance(line, np.stack([np.abs(v[:, 2]) + v[:, 0], v[:, 1]], 1)), 1.)


def lamp_proud(u):
    """The corner glass stands a little out of the body."""
    return .004 * step(u, -1.25, -1.10)


def tail_top(z):
    return np.interp(np.abs(z), [0, .25, .45, .62, .68, .72, .75, .78, .82], [.851, .850, .846, .838, .829, .817, .805, .792, .780])


TAIL_LOW = .6785


def side_line(a, b):
    """Metres past the line a-b of the side photo (positive to the right of it)."""
    a, b = np.array(a, float), np.array(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    return lambda v: ((pixels('side', v) - a) @ np.array([d[1], -d[0]])) / scale('side', v)


def make(half):
    c = Car(half)
    c.gaps = []
    lower_part = lambda v: S.cabin(*v.T) - S.lower(*v.T)       # negative on the cabin

    arches(c)
    screens(c)
    nose(c)
    tail(c)
    side(c)
    lids(c)
    cabin_inside(c, half)
    c.add('body', 'paint', c.rest)
    c.add('gaps', 'gap', *c.gaps)
    mirrors(c)
    spoiler(c)
    small(c)
    plates(c)
    wheels(c)
    under(c)
    return [(n, m, mesh) for (n, m), mesh in c.out.items()]


def arch_distance(v):
    d = np.full(len(v), 9.)
    for cx, cy, r in S.ARCH.values():
        up = np.hypot(v[:, 0] - cx, v[:, 1] - cy) - r
        down = np.abs(v[:, 0] - cx) - r + (cy - v[:, 1]) * .02
        d = np.minimum(d, np.where(v[:, 1] > cy, up, down))
    return d


def arches(c):
    c.take(lambda v: np.maximum(arch_distance(v), .40 - v[:, 2]))
    for cx, cy, r in S.ARCH.values():
        t = np.concatenate([[[1, -1.0]], np.stack([np.cos(np.linspace(0, np.pi, 80)), np.sin(np.linspace(0, np.pi, 80))], 1), [[-1, -1.0]]])
        t[0, 1] = t[-1, 1] = -.36
        edge = np.stack([cx + r * t[:, 0], cy + r * t[:, 1]], 1)
        # Edge on the body: solve z on the surface.
        z = np.full(len(edge), .93)
        for _ in range(60):
            f = S.body(edge[:, 0], edge[:, 1], z)
            z -= np.clip(f, -.02, .02)
        # Rolled lip: a small radius, then a flange inwards, then the dark liner.
        ring = []
        for dr, dz in ((0, 0), (-.0006, -.0022), (-.001, -.006), (-.001, -.020)):
            ring.append(np.stack([cx + (r + dr) * t[:, 0], cy + (r + dr) * t[:, 1], z + dz], 1))
        lip = outward(grid(ring), [cx, cy, .3]).flipped().with_normals(60)
        inner = -1 if cx > 0 else 1                     # the arch meets the black sill on this side
        dark, lip = cut(lip, lambda v: np.maximum(v[:, 1] - .288, -(v[:, 0] - cx) * inner))
        c.add('arch_lips', 'paint', lip)
        c.add('arch_lips', 'sill', dark)
        R = r + .016
        lin = [np.stack([cx + (r - .001) * t[:, 0], cy + (r - .001) * t[:, 1], z - .020], 1)]
        lin += [np.stack([cx + R * t[:, 0], cy + R * t[:, 1], z * 0 + d], 1) for d in (.80, .70, .56)]
        lin[1][:, 2] = np.minimum(z - .03, .80)
        lin += [np.stack([cx + R * k * t[:, 0], cy + R * k * t[:, 1], z * 0 + .55], 1) for k in (.9, .5, .02)]
        c.add('arch_liners', 'dark', grid(lin).with_normals(60))


def behind(v):
    """Negative at the rear screen: the lines of the rear photo also cross the flanks in front of it."""
    return np.maximum(.97 - v[:, 0], S.screen_rear(v[:, 1], v[:, 2]) - .10 - v[:, 0])


def screens(c):
    cabin = lambda v: S.cabin(*v.T) - S.lower(*v.T)
    for view, x in (('front', lambda v: v[:, 0] + .10), ('rear', behind)):
        fn = region(view, 'screen', limit=lambda v, x=x: np.maximum(x(v), cabin(v) + (.004 if view == 'front' else .012)))
        part = c.take(fn)
        c.gaps.append(wall(part, lambda v: -normals_at(v) * .010))
        seal, pane = cut(part, lambda v: -fn(v) - .007)
        frit, pane = cut(pane, lambda v: -fn(v) - .030)
        name = 'windscreen' if view == 'front' else 'rear_screen'
        c.add(name + '_seal', 'black', shift(seal, -.0015))
        c.add(name + '_frit', 'gloss', shift(frit, -.004))
        c.add(name, 'glass', shift(pane, -.004))
        if view == 'rear':
            lines = []
            for y in np.arange(1.075, 1.262, .0165):
                z = np.linspace(0, np.interp(y, [1.07, 1.26], [.565, .485]), 20)
                x0 = S.screen_rear(np.full(20, y), z) + .02
                p, n = S.project(np.stack([x0, np.full(20, y), z], 1), turns=12)
                p -= n * .0065
                w = np.array([-.5, .86, 0]) * .0007
                lines.append(grid(np.stack([p - w, p + w], 1)).with_normals())
            c.add('demister', 'caliper', *lines)


def nose(c):
    gr = region('front', 'grille', limit=lambda v: v[:, 0] + 1.9)
    px = lambda v: pixels('front', v)
    inner = lambda v: -((px(v)[:, 0] - np.interp(px(v)[:, 1], [286, 338], [669.2, 679.4])) / scale('front', v))
    glass = lamp_region('top', 'outer', 'low')
    opening = lamp_region('bonnet', 'border', 'bumper')
    # Bonnet edge: a dark gap above the lamps and the grille.
    lid = c.take(lambda v: np.minimum(opening(v), gr(v) - .0035))
    lid = refine(lid, 2)
    region_g, rest = cut(lid, gr)
    region_l, rest = cut(rest, lambda v: np.maximum(glass(v), inner(v)))
    # Under the headlamp the gap has a grey strip, under the corner lamp it is dark.
    strip, rest = cut(rest, lambda v: np.maximum.reduce([v[:, 1] - .575, np.abs(v[:, 2]) + v[:, 0] + 1.375, inner(v)]))
    c.add('lamp_strip', 'satin', shift(strip, -.0015))
    c.gaps.append(shift(rest, -.012))
    c.gaps.append(wall(lid, lambda v: -normals_at(v) * .014))

    # Lamp: ribbed lens on the body line, chrome bowls behind it.
    parting = lambda v: (px(v)[:, 0] - np.interp(px(v)[:, 1], [288, 336], [836.8, 841.0])) / scale('front', v)
    main, turn = cut(region_l, parting)
    main, slit_a = cut(main, lambda v: parting(v) + .002)
    slit_b, turn = cut(turn, lambda v: parting(v) - .002)
    c.gaps += [shift(slit_a, -.006), shift(slit_b, -.006)]
    turn = Mesh(turn.v + turn.n * lamp_proud(np.abs(turn.v[:, 2]) + turn.v[:, 0])[:, None], turn.f, turn.n)
    for part, name in ((main, 'headlamp'), (turn, 'corner_lamp')):
        c.add(name + '_lens', 'lens', part)
    c.add('headlamp_bowl', 'reflector', wall(main, lambda v: np.stack([np.full(len(v), .085), v[:, 1] * 0, v[:, 2] * 0 - .015], 1)))
    c.add('corner_lamp_bowl', 'satin', shift(turn, -.022), wall(turn, lambda v: -normals_at(v) * .022))
    # Back walls of the bowls with three reflector cells.
    cells = [(.345, .458, .030, .9), (.458, .645, .055, 1.0), (.645, .700, .030, .9)]
    for z0, z1, depth, _ in cells:
        u, w = np.linspace(-1, 1, 25), np.linspace(-1, 1, 17)
        U, Q = np.meshgrid(u, w, indexing='ij')
        z = (z0 + z1) / 2 + U * (z1 - z0) / 2
        low, high = np.interp(z, [.35, .70], [.5625, .566]), np.interp(z, [.35, .70], [.6645, .677])      # inside the glass
        y = (low + high) / 2 + Q * (high - low) / 2
        x = S.NOSE(y) + S.nose_plan(z) + .012 + depth * (1 - .5 * U ** 2 - .5 * Q ** 2)
        c.add('headlamp_bowl', 'reflector', grid(np.stack([x, y, z], -1)).with_normals(40))
    for z, r in ((.408, .010), (.552, .013)):
        x = float(S.NOSE(np.array([.6185]))[0] + S.nose_plan(np.array([z]))[0]) + .040
        c.add('headlamp_bulb', 'bulb', blob((.030, 2 * r, 2 * r), (x, .6185, z), 2.2, 28))
    # Ribs of the lens: thin upright prisms, denser at the ends as on the photo.
    ribs = []
    for z in np.concatenate([np.arange(.365, .455, .0058), np.arange(.470, .545, .0095), np.arange(.560, .678, .0068)]):
        y = np.linspace(.568, np.interp(z, [.36, .68], [.664, .676]), 10)
        x = S.NOSE(y) + .008 + S.nose_plan(np.full(10, z))
        p, n = S.project(np.stack([x, y, np.full(10, z)], 1), turns=6)
        p = p + n * .0004
        tz = np.cross(n, [0, 1., 0])
        ribs.append(Mesh(*(lambda g: (g.v, g.f))(grid(np.stack([p - tz * .0011, p + tz * .0011], 1))), np.repeat(n, 2, 0)))
    # Ribs of the corner glass follow it round the corner.
    zs = np.linspace(.66, .785, 200)
    xs = S.NOSE(np.full(200, .62)) + .008 + S.nose_plan(zs, .62)
    for u in np.arange(-1.335, -1.150, .0075):
        i = np.interp(u, xs + zs, np.arange(200))
        y = np.linspace(.575, .672, 10)
        p, n = S.project(np.stack([np.full(10, np.interp(i, np.arange(200), xs)), y, np.full(10, np.interp(i, np.arange(200), zs))], 1), turns=8)
        p = p + n * (lamp_proud(u) + .0004)
        tz = np.cross(n, [0, 1., 0])
        ribs.append(Mesh(*(lambda g: (g.v, g.f))(grid(np.stack([p - tz * .0011, p + tz * .0011], 1))), np.repeat(n, 2, 0)))
    c.add('lens_ribs', 'lens_rib', *ribs)
    amber, _ = cut(turn, lamp_region('amber'))
    # It is a block: its front side makes it visible from the front.
    amber = shift(amber, -.0015)
    c.add('corner_amber', 'amber', amber, wall(amber, lambda v: np.stack([v[:, 0] * 0, v[:, 0] * 0, -.002 - .010 * step(v[:, 1], .590, .602)], 1)))

    # Grille: chrome frame, black hole, slats and the badge.
    mesh_fn = region('front', 'mesh')
    hole, frame = cut(region_g, mesh_fn)
    c.add('grille_frame', 'chrome', shift(frame, .003), wall(shift(frame, .003), lambda v: -normals_at(v) * .02))
    c.add('grille_hole', 'dark', Mesh(hole.v + [.055, 0, 0], hole.f, hole.n), wall(hole, np.array([.055, 0, 0])))
    for y in np.linspace(.5795, .6535, 6):
        zmax = float(ray('front', (np.interp(y, [.568, .665], [670.5, 660]), 320), 0, -2.17)[2]) + .003
        z = np.linspace(0, zmax, 30)
        x = S.NOSE(np.full(30, y)) + .008 + S.nose_plan(z) + .009
        sec = [(-.0125, -.0012), (-.0125, .0014), (-.006, .0036), (.012, .0020), (.012, -.0020), (-.006, -.0030)]
        c.add('grille_slats', 'black', sweep(np.stack([x, np.full(30, y), z], 1), [(-a, b) for a, b in sec]))
        c.add('grille_slats', 'satin', sweep(np.stack([x - .0124, np.full(30, y + .0002), z], 1), rounded(.0012, .0009, .0003, 2)))
    for z in (.105, .205, .30):
        y = np.linspace(.566, .664, 8)
        c.add('grille_slats', 'black', sweep(np.stack([S.NOSE(y) + .034 + S.nose_plan(np.full(8, z)), y, np.full(8, z) - (y - .6) * .09], 1), rounded(.003, .010, .001, 2), up=(1, 0, 0)))
    x = float(S.NOSE(np.array([.615]))[0]) + .004
    shield = smooth_closed([(-.034, .046, .006), (.034, .046, .006), (.022, -.040, .012), (-.022, -.040, .012)], 0, 6)
    for scale_, mat, dx in ((1.0, 'chrome', 0), (.88, 'gloss', -.002)):
        p = np.stack([np.stack([np.full(len(shield), x + d + dx), .615 + shield[:, 1] * scale_ * k, shield[:, 0] * scale_ * k], 1) for d, k in ((.02, 1), (-.003, 1), (-.006, .95), (-.007, .0))])
        c.add('grille_badge', mat, outward(grid(p, close_v=True)).with_normals(40), both=False)
    for s in (1, -1):
        for path in ([(.017, .026), (.004, -.006)], [(.004, -.006), (.011, -.024)], [(.017, .026), (.008, .026)], [(.011, -.024), (.003, -.024)]):
            q = np.array([[x - .0105, .615 + b, a * s] for a, b in np.linspace(path[0], path[1], 4)])
            c.add('grille_badge', 'gold', sweep(q, rounded(.004, .004, .001, 2), up=(1, 0, 0)), both=False)

    # Bumper: middle intake with two bars, fog lamps, lip vents.
    hole = c.take(region('front', 'intake', limit=lambda v: v[:, 0] + 1.9))
    c.add('intake_edge', 'paint', wall(hole, np.array([.030, 0, 0])))
    c.add('intake', 'dark', wall(Mesh(hole.v + [.030, 0, 0], hole.f), np.array([.07, 0, 0])), Mesh(hole.v + [.10, 0, 0], hole.f, hole.n))
    for y, h, zmax in ((.3385, .0075, .386), (.366, .004, .392), (.312, .004, .372)):
        z = np.linspace(0, zmax, 30)
        x0 = -2.2 + S.nose_plan(z) + .040
        c.add('intake_bars', 'satin' if h > .005 else 'black', sweep(np.stack([x0, np.full(30, y), z], 1), rounded(.012, h, h * .4, 3)))
    for z in (.235,):
        c.add('intake_bars', 'black', sweep([(-2.145, .29, z), (-2.145, .39, z)], rounded(.006, .012, .001, 2), up=(1, 0, 0)))
    pocket = c.take(region('front', 'fog', limit=lambda v: v[:, 0] + 1.75))
    lens_fn = region('front', 'fog_lens')
    lens, hollow = cut(pocket, lens_fn)
    c.add('fog_edge', 'paint', wall(pocket, np.array([.020, 0, 0])))
    c.add('fog_pocket', 'dark', Mesh(hollow.v + [.045, 0, 0], hollow.f, hollow.n), wall(Mesh(pocket.v + [.02, 0, 0], pocket.f), np.array([.04, 0, 0])))
    lens = Mesh(lens.v + [.010, 0, 0], lens.f, lens.n)
    amber_f, clear_f = cut(lens, lambda v: np.abs(px(v)[:, 0] - 838) - 18)
    c.add('fog_lens', 'lens', lens)
    c.add('fog_back', 'fog_amber', Mesh(amber_f.v + [.012, 0, 0], amber_f.f, amber_f.n))
    c.add('fog_back', 'satin', Mesh(clear_f.v + [.012, 0, 0], clear_f.f, clear_f.n), wall(lens, np.array([.03, 0, 0])))
    vent = c.take(region('front', 'vent', limit=lambda v: v[:, 0] + 1.75))
    c.add('vent_edge', 'paint', wall(vent, np.array([.022, .004, 0])))
    c.add('vent', 'dark', Mesh(vent.v + [.03, .0, 0], vent.f, vent.n), wall(Mesh(vent.v + [.02, .004, 0], vent.f), np.array([.03, 0, 0])))
    # Bumper top line from the lamp to the arch.
    line = lambda v: v[:, 1] - np.interp(v[:, 0], [-1.87, -1.60], [.5675, .577])
    c.groove(line, .003, .008, where=lambda v: np.maximum(v[:, 0] + 1.55, -1.862 - v[:, 0]))


def tail(c):
    side_edge = side_line((932.5, 316), (938.5, 346))
    top = lambda v: v[:, 1] - tail_top(v[:, 2])
    fn = lambda v: np.maximum.reduce([S.smax(top(v), side_edge(v) * -1, .022), TAIL_LOW - v[:, 1], 1.9 - v[:, 0]])
    strip = c.take(fn)
    c.gaps.append(wall(strip, lambda v: -normals_at(v) * .016))
    rim, lamp = cut(strip, lambda v: -fn(v) - .0042)
    c.gaps.append(shift(rim, -.004))
    pz = lambda v: v[:, 2] - np.interp(v[:, 1], [.68, .85], [.2085, .1985])
    centre, lamp = cut(lamp, lambda v: pz(v) + .0022)
    slot, lamp = cut(lamp, lambda v: pz(v) - .0022)
    c.gaps.append(shift(slot, -.006))
    c.add('garnish', 'red_dark', centre)
    y = lambda v: v[:, 1]
    edge, body = cut(lamp, lambda v: np.maximum(.7000 - y(v), .230 - v[:, 2]))
    low, body = cut(lamp, lambda v: y(v) - .7005)
    c.add('tail_border', 'red_deep', low)
    bands = [('red_a', 'red', .7500, .9), ('gap_a', 'red_deep', .7455, .7500), ('up', None, .7255, .7455), ('gap_b', 'red_deep', .7215, .7255), ('dn', None, .7005, .7215)]
    for name, mat, a, b in bands:
        p, _ = cut(cut(body, lambda v: a - y(v))[0], lambda v: y(v) - b)
        if mat == 'red':
            inner, out = cut(p, lambda v: np.maximum(-(fn(v) * -1) + .006 + .0, .2135 - v[:, 2]))
            c.add('tail_red', 'red', inner)
            c.add('tail_border', 'red_deep', out)
        elif mat:
            c.add('tail_border', mat, p)
        else:
            first, p = cut(p, lambda v: v[:, 2] - .238)
            white, amber = cut(p, lambda v: v[:, 2] - .440)
            c.add('tail_border', 'red_deep', first)
            c.add('tail_white', 'tail_white', white)
            c.add('tail_amber', 'tail_amber', amber)
    # Fine optics of the lens: upright ribs inside the red field.
    ribs = []
    for z in np.arange(.222, .745, .0085):
        y0, y1 = .7535, float(tail_top(z)) - .0125
        yy = np.linspace(y0, y1, 6)
        p, n = S.project(np.stack([S.TAIL(yy) - S.tail_plan(np.full(6, z)), yy, np.full(6, z)], 1), turns=6)
        if (fn(p) > -.008).any():       # past the edge of the lamp
            continue
        p = p + n * .0003
        t = np.cross(n, [0, 1., 0])
        ribs.append(Mesh(grid(np.stack([p - t * .0008, p + t * .0008], 1)).v, grid(np.stack([p - t * .0008, p + t * .0008], 1)).f, np.repeat(n, 2, 0)))
    c.add('tail_ribs', 'red_deep', *ribs)

    hole = c.take(region('rear', 'recess', limit=lambda v: 1.9 - v[:, 0]))
    c.add('plate_recess', 'paint', wall(hole, np.array([-.030, 0, 0])), Mesh(hole.v + [-.030, 0, 0], hole.f, hole.n))
    # Bumper ends.
    line = lambda v: (pixels('side', v)[:, 0] - 937.8) / scale('side', v)
    c.groove(line, .0024, .008, where=lambda v: np.maximum.reduce([v[:, 1] - TAIL_LOW, 1.7 - v[:, 0], .33 - v[:, 1]]))


def side(c):
    # Black sill between the arches.
    top = lambda v: v[:, 1] - np.interp(pixels('side', v)[:, 0], [262, 330, 540, 690], [.2835, .2965, .3000, .3010])
    sill = c.take(lambda v: np.maximum.reduce([top(v), np.abs(v[:, 0]) - 1.15, .30 - v[:, 2]]))
    c.add('sills', 'sill', shift(sill, -.009), wall(sill, lambda v: -normals_at(v) * .009))

    fn = region('side', 'glass', limit=lambda v: .50 - v[:, 2])
    part = c.take(fn)
    c.gaps.append(wall(part, lambda v: -normals_at(v) * .010))
    ring, inner = cut(part, lambda v: -fn(v) - .0065)
    # A thin bright strip along the belt, black rubber round the rest.
    low = lambda v: np.interp(pixels('side', v)[:, 0], [340, 535, 700], [290, 284, 276]) - pixels('side', v)[:, 1]
    bright, black = cut(ring, low)
    c.add('belt_strip', 'chrome', shift(bright, .0015), wall(shift(bright, .0015), lambda v: -normals_at(v) * .004))
    c.add('window_seals', 'black', shift(black, -.001))
    sail, inner = cut(inner, lambda v: (pixels('side', v)[:, 0] - np.interp(pixels('side', v)[:, 1], [255, 297], [381, 372])) / 209)
    c.add('mirror_sails', 'black', shift(sail, -.002))
    seal, inner = cut(inner, lambda v: -fn(v) - .017)
    c.add('window_seals', 'black', shift(seal, -.004))
    post, pane = cut(inner, region('side', 'pillar'))
    split_line = open_line(SIDE['door_mid'][:5])
    pd = lambda v: poly_distance(split_line, pixels('side', v), closed=False) / scale('side', v)
    crack, post = cut(post, lambda v: pd(v) - .0018)
    c.gaps.append(shift(crack, -.010))
    c.add('pillars', 'gloss', shift(post, -.003))
    c.add('side_glass', 'glass_side', shift(pane, -.007))

    # Shut lines of the doors.
    flank = lambda v: .50 - v[:, 2]
    for name in ('door_front', 'door_mid', 'door_rear', 'frame_top'):
        line = open_line(SIDE[name], 160)
        t = np.gradient(line, axis=0)
        t /= np.linalg.norm(t, axis=1, keepdims=True)

        def dist(v, line=line, t=t):
            q = pixels('side', v)
            nv = normals_at(v)
            out = np.empty(len(q))
            for s in range(0, len(q), 40000):
                e = q[s:s + 40000, None] - line[None]
                i = (e ** 2).sum(2).argmin(1)
                w = e[np.arange(len(i)), i]
                d = w[:, 0] * t[i, 1] - w[:, 1] * t[i, 0]
                # On the roof the surface runs away from the camera: keep the real width of the gap there.
                g = t[i, 1] * nv[s:s + 40000, 0] + t[i, 0] * nv[s:s + 40000, 1]
                d = d / np.sqrt(np.clip(1 - g * g, .02, 1))
                over = np.abs((w * t[i]).sum(1))                # past the ends of the line
                out[s:s + 40000] = np.where(over > 2.5, np.sign(d + 1e-9) * 99, d)
            return out / scale('side', v)
        c.groove(dist, .0040, .012, where=flank)
    # Fuel lid on the left side only: kept apart from the mirrored half.
    c.fuel = region('side', 'fuel', limit=lambda v: .45 - v[:, 2])
    for name, x in (('front', 0), ('rear', 1)):
        plate_fn, cup_fn = region('side', 'handle_' + name, limit=lambda v: .6 - v[:, 2]), region('side', 'cup_' + name, limit=lambda v: .6 - v[:, 2])
        plate = c.take(plate_fn)
        cup, plate = cut(plate, cup_fn)
        rim, plate = cut(plate, lambda v, f=plate_fn: -f(v) - .0016)
        c.gaps.append(shift(rim, -.003))
        c.add('handles', 'paint', shift(plate, .0025), wall(shift(plate, .0025), lambda v: -normals_at(v) * .006))
        c.add('handle_cups', 'dark', shift(cup, -.022), wall(cup, lambda v: -normals_at(v) * .022))
        a, b = pixels_box(cup)
        grip = np.array([ray('side', (px, (a[1] * .66 + b[1] * .34)), 2, .8) for px in np.linspace(a[0] + 1.5, b[0] - 1.5, 12)])
        zz = np.full(len(grip), .9)
        for _ in range(60):
            zz -= np.clip(S.body(grip[:, 0], grip[:, 1], zz), -.02, .02)
        grip[:, 2] = zz + .001
        c.add('handles', 'paint', sweep(grip, rounded(.010, .021, .004), up=(0, 1, 0)))


def pixels_box(m):
    q = pixels('side', m.v)
    return q.min(0), q.max(0)


def lids(c):
    # Bonnet sides and back edge, boot sides and front edge, seen from above.
    hood = lambda x: np.interp(x, [-2.12, -2.0, -1.8, -1.5, -1.2, -.95, -.80, -.72], [.632, .643, .660, .682, .698, .709, .712, .704])
    up = lambda v: .55 - normals_at(v)[:, 1]
    c.groove(lambda v: v[:, 2] - hood(v[:, 0]), .0040, .012, where=lambda v: np.maximum.reduce([v[:, 0] + .74, -2.13 - v[:, 0], .60 - v[:, 1]]))
    cowl = lambda v: v[:, 0] - (S.screen_front(np.full(len(v), .925), v[:, 2]) - .042)
    lower = lambda v: S.lower(*v.T) - S.cabin(*v.T)
    strip = c.take(lambda v: np.maximum.reduce([-cowl(v), lower(v) - .001, v[:, 0] + .55, v[:, 2] - hood(v[:, 0]) + .004, .85 - v[:, 1]]))
    c.add('cowl', 'black', shift(strip, -.010), wall(strip, lambda v: -normals_at(v) * .014))

    boot = lambda x, y: np.interp(x, [1.55, 1.75, 2.0, 2.3, 2.5], [.668, .664, .652, .630, .618])
    c.groove(lambda v: v[:, 2] - boot(v[:, 0], v[:, 1]), .0040, .012,
             where=lambda v: np.maximum.reduce([1.60 - v[:, 0], tail_top(v[:, 2]) + .001 - v[:, 1], lower(v)]))
    gap = lambda v: v[:, 0] - (S.screen_rear(np.full(len(v), 1.02), v[:, 2]) + .035)
    c.groove(gap, .005, .012, where=lambda v: np.maximum(v[:, 2] - boot(v[:, 0], 0), .9 - v[:, 1]))


def cabin_inside(c, half):
    # Trim: the body shell again, a little smaller and dark, without the glass.
    shell, _ = cut(half, lambda v: np.maximum.reduce([.50 - v[:, 1], np.abs(v[:, 0] - .35) - 1.35]))
    _, shell = cut(shell, lambda v: np.maximum(arch_distance(v) - .018, .40 - v[:, 2]))      # not in front of the tyres
    for view, name, x in (('front', 'screen', lambda v: v[:, 0] + .10), ('rear', 'screen', behind)):
        fn = region(view, name, limit=x)
        _, shell = cut(shell, lambda v: fn(v) + .02)
    _, shell = cut(shell, lambda v: np.maximum(region('side', 'glass', limit=lambda q: .5 - q[:, 2])(v) + .016, -region('side', 'pillar')(v)))
    c.add('trim', 'seat', shift(shell, -.022).flipped())
    # Floor pan and dashboard.
    # Two pieces: the rear one is narrow, between the wheel wells.
    c.add('floor', 'seat', blob((1.90, .05, 1.5), (0, .46, 0), 12), blob((.90, .05, 1.08), (1.20, .46, 0), 12), both=False)
    z = np.linspace(-.70, .70, 41)
    prof = np.array([(-.80, .875), (-.62, .905), (-.40, .915), (-.20, .905), (-.13, .885), (-.115, .85), (-.13, .78), (-.17, .70), (-.20, .55), (-.75, .50)])
    from scipy.interpolate import PchipInterpolator
    t = np.linspace(0, 1, len(prof))
    q = PchipInterpolator(t, prof)(np.linspace(0, 1, 50))
    P = np.stack([np.stack([q[:, 0] - .05 * (abs(a) / .7) ** 2 * -1, q[:, 1] - .012 * (a / .7) ** 2, np.full(50, a)], 1) for a in z])
    # Hood of the dials in front of the driver (the right side).
    bump = np.exp(-((P[..., 2] + .36) / .17) ** 4) * np.exp(-((P[..., 0] + .24) / .13) ** 2) * (P[..., 1] > .80)
    P[..., 1] += .040 * bump
    c.add('dash', 'dash', grid(P).with_normals(45), both=False)
    # Steering wheel on the right.
    a = np.linspace(0, 2 * np.pi, 61)[:-1]
    ctr, tilt = np.array([.045, .885, -.36]), np.radians(24)
    ex, ey = np.array([0, 0, 1.]), np.array([np.sin(tilt), np.cos(tilt), 0])
    ez = np.cross(ex, ey)
    ring = ctr + .185 * (np.cos(a)[:, None] * ex + np.sin(a)[:, None] * ey)
    s = np.linspace(0, 2 * np.pi, 13)[:-1]
    out = np.cos(a)[:, None] * ex + np.sin(a)[:, None] * ey
    c.add('steering', 'gloss', outward(grid(ring[:, None] + .0145 * (np.cos(s)[None, :, None] * out[:, None] + np.sin(s)[None, :, None] * ez), True, True)).with_normals(60), both=False)
    c.add('steering', 'dash', blob((.06, .11, .15), ctr + ez * .0, 3, 30), both=False)
    for an in (0, np.pi, -np.pi / 2):
        d = np.cos(an) * ex + np.sin(an) * ey
        c.add('steering', 'dash', sweep([ctr + d * .04, ctr + d * .18], rounded(.036, .016, .006), up=ez), both=False)
    # Seats: cushion, back, side bolsters and head rests.
    for x, wide in ((.40, 1), (1.02, 0)):
        for zc in ((.36, -.36) if wide else (0,)):
            w = .50 if wide else 1.30
            lean = np.radians(18 if wide else 20)
            c.add('seats', 'seat', blob((.52, .17, w), (x - .12, .60, zc), 5, 40), both=False)
            back = blob((.13, .60 if wide else .56, w * .94), (0, .31, 0), 5, 40)
            rot = np.array([[np.cos(lean), np.sin(lean), 0], [-np.sin(lean), np.cos(lean), 0], [0, 0, 1]])
            back = Mesh(back.v @ rot.T + [x + .06, .60, zc], back.f, back.n @ rot.T)
            c.add('seats', 'seat', back, both=False)
            for hz in ((zc,) if wide else (.36, -.36)):
                top = np.array([x + .06 + np.sin(lean) * (.66 if wide else .58), .60 + np.cos(lean) * (.66 if wide else .58), hz])
                c.add('seats', 'seat', blob((.095, .17 if wide else .12, .27), top, 3.2, 32), both=False)
    c.add('inner_mirror', 'gloss', blob((.03, .062, .235), (-.20, 1.205, 0), 4, 30), both=False)


def mirrors(c):
    # Housing: a shell that is round in front and flat behind, on a foot from the sail of the door.
    n, k = 28, 48
    u = np.linspace(0, 1, n)
    a = np.linspace(0, 2 * np.pi, k, endpoint=False)
    rings = []
    x0, x1 = -.592, -.418
    for s in u:
        g = (1 - (1 - s) ** 2.3) ** (1 / 2.1)
        hw, hh = .101 * (.22 + .78 * g) if s else 0, .058 * (.20 + .80 * g) if s else 0
        sgn = lambda q: np.sign(q) * np.abs(q) ** (2 / 2.9)
        z = .836 + .012 * s + hw * sgn(np.cos(a))
        y = .964 + .004 * s + hh * sgn(np.sin(a)) * np.where(np.sin(a) > 0, 1, .95) + .10 * (z - .84) * -.12
        rings.append(np.stack([np.full(k, x0 + (x1 - x0) * (1 - (1 - s) ** 1.35)) + .22 * np.maximum(z - .84, 0) * (1 - s) * 1.0, y, z], 1))
    rings = np.array(rings)
    shell = outward(grid(rings, close_v=True)).with_normals(50)
    c.add('mirrors', 'paint', shell)
    last = rings[-1]
    mid = last.mean(0)
    lip = np.array([last, mid + (last - mid) * .955 + [.0015, 0, 0], mid + (last - mid) * .93 + [-.010, 0, 0]])
    c.add('mirrors_black', 'black', outward(grid(lip, close_v=True), [0, .95, 0]).with_normals(50))
    g = np.array([mid + (last - mid) * k_ + [-.010, 0, 0] for k_ in (.93, .5, 0)])
    c.add('mirror_glass', 'chrome', Mesh(grid(g, close_v=True).v, grid(g, close_v=True).f, np.tile([1., 0, 0], (g.shape[0] * g.shape[1], 1))))
    path = [(-.555, .925, .725), (-.545, .930, .760), (-.530, .938, .800), (-.520, .945, .835)]
    c.add('mirrors_foot', 'black', sweep(open3(path, 14), rounded(.105, .036, .014, 5), scale=np.linspace(1.12, .8, 14)))


def open3(p, n):
    from scipy.interpolate import CubicSpline
    return CubicSpline(np.linspace(0, 1, len(p)), np.array(p, float))(np.linspace(0, 1, n))


def deck(x, z):
    """Height of the boot lid and the wing under the spoiler."""
    lo, hi = np.full(len(x), .60), np.full(len(x), 1.05)
    for _ in range(24):
        mid = (lo + hi) / 2
        inside = S.body(x, mid, z) < 0
        lo, hi = np.where(inside, mid, lo), np.where(inside, hi, mid)
    return lo


def smoother(v, a, b):
    """Like step, but the curvature is even too: reflections show no line where it starts."""
    t = np.clip((v - a) / (b - a), 0, 1)
    return t ** 3 * (10 - 15 * t + 6 * t * t)


def spoiler(c):
    """One loft: a thin wing in the middle, feet on the boot lid, and tips that hang over the wings with a gap.

    Every line of it is one smooth formula. A table with many points makes waves on the paint."""
    INNER, SEAM, TIP = .5520, .632, .697           # inner wall of the foot, side gap of the lid, end of the tip
    corner = lambda z, a, p: 1 - (1 - np.clip((z - a) / (TIP - a), 0, 1) ** p) ** (1 / p)      # 0 to 1, round
    crest = lambda z: 1.0620 - .0640 * z * z - .0450 * corner(z, .57, 2.8)
    # Top line from the front edge to the back edge: share of the length, share of the height.
    wing = lambda u: np.where(u < .6, 1 - (1 - u / .6) ** 2, 1 - .38 * ((u - .6) / .4) ** 2)
    foot = lambda u: 1 - np.abs(1 - u / .92) ** 2.3 - .15 * np.clip((u - .8) / .2, 0, 1) ** 3
    u = np.linspace(0, 1, 48)
    u = u + .05 * np.sin(2 * np.pi * u) * -1       # more points at both edges
    rows = []
    for z in np.concatenate([np.linspace(0, .36, 12), np.linspace(.37, INNER, 60), np.linspace(.555, .62, 30), .62 + (TIP - .62) * np.sin(np.linspace(.04, np.pi / 2, 40))]):
        e, h = smoother(z, .42, .64), smoother(z, .47, .62)    # the plan and the height change to the foot
        tip = corner(z, .60, 3)                    # the tip is round from above
        x0 = 2.262 * (1 - e) + 2.098 * e + .075 * tip
        x1 = 2.411 - .148 * z * z - .035 * tip
        x = x0 + (x1 - x0) * u
        base = 1.052 - .075 * z * z
        out = smoother(z, .58, .66)                # from the lid to the level edge of the tip
        front = base * (1 - h) + (deck(np.array([x0]), np.array([min(z, SEAM)]))[0] * (1 - out) + .986 * out) * h
        top_ = front + (crest(z) - front) * (wing(u) * (1 - h) + foot(u) * h)
        # The lower line: a flat part, then a back face that leans out to the upper edge.
        flat, back = np.clip(u / .86, 0, 1), np.clip((u - .86) / .14, 0, 1) ** 1.1
        lean = lambda x, y: (x + (x1 - x) * back, y + (top_[-1] - .002 - y) * back)
        xw, yw = lean(x0 + (x1 - .016 - x0) * flat, base - (.008 - .008 * z) * np.sin(np.pi * flat ** .8) - .010 * flat)
        # Under the foot: into the lid. Under the tip: level, so the round wing leaves a gap.
        xf = x0 + (x1 - .072 * (1 - tip) - x0) * flat
        seat = step(z, SEAM - .026, SEAM + .004)
        xf, yf = lean(xf, (deck(xf, np.full(len(u), z)) - .006) * (1 - seat) + .9835 * seat)
        t = np.clip((z - .500) / (INNER - .500), 0, 1)
        f = 1 - np.sqrt(1 - t * t)                 # the opening ends with a quarter circle
        xl, low = xw * (1 - f) + xf * f, yw * (1 - f) + yf * f
        low = np.minimum(low, np.interp(xl, x, top_) - .0015)      # the top stays smooth, the lower side gives way
        rows.append(np.concatenate([np.stack([x, top_], 1), np.stack([xl, low], 1)[::-1]]))
        rows[-1] = np.concatenate([rows[-1], np.full((2 * len(u), 1), z)], 1)
    last = rows[-1]
    rows.append(last * [0, 0, 1] + last.mean(0) * [1, 1, 0])
    c.add('spoiler', 'paint', outward(grid(rows, close_v=True), [2.34, 1.03, .35]).with_normals(48))
    c.add('spoiler', 'paint', sweep([(2.335, .955, 0), (2.340, 1.046, 0)], rounded(.050, .070, .022, 6), up=(1, 0, 0)), both=False)
    y = np.linspace(-.200, .200, 40)
    r = .0072 * np.sqrt(np.clip(1 - (np.abs(y) / .2005) ** 30, 0, 1))
    c.add('brake_light', 'red', sweep(np.stack([2.4005 - .148 * y ** 2, np.full(40, 1.0490) - .07 * y ** 2, y], 1), rounded(.024, .0150, .0055, 5), scale=np.maximum(r / .0072, .2)), both=False)


# Stroke letters on a 1 x 1.4 box.
A = lambda r, a, b, x=.5, y=.7, k=12, sy=1.: [(x + r * np.cos(t), y + r * sy * np.sin(t)) for t in np.radians(np.linspace(a, b, k))]
GLYPH = {
    'C': [A(.5, 48, 312, sy=1.4)], 'R': [[(0, 0), (0, 1.4), (.6, 1.4), (.92, 1.22), (.92, .92), (.6, .72), (0, .72)], [(.5, .72), (1, 0)]],
    'E': [[(1, 0), (0, 0), (0, 1.4), (1, 1.4)], [(0, .72), (.85, .72)]], 'S': [[(1, 1.2), (.78, 1.4), (.22, 1.4), (0, 1.2), (0, .92), (.2, .75), (.8, .65), (1, .48), (1, .2), (.78, 0), (.22, 0), (0, .2)]],
    'T': [[(0, 1.4), (1, 1.4)], [(.5, 1.4), (.5, 0)]], 'A': [[(0, 0), (.5, 1.4), (1, 0)], [(.2, .48), (.8, .48)]], 'O': [A(.5, 0, 360, k=22, sy=1.4)],
    'U': [[(0, 1.4), (0, .3), (.2, 0), (.8, 0), (1, .3), (1, 1.4)]], 'V': [[(0, 1.4), (.5, 0), (1, 1.4)]], 'J': [[(.9, 1.4), (.9, .3), (.7, 0), (.25, 0), (0, .3)]],
    'Z': [[(0, 1.4), (1, 1.4), (0, 0), (1, 0)]], 'X': [[(0, 1.4), (1, 0)], [(0, 0), (1, 1.4)]], '9': [[(.1, .1), (.5, 0), (.9, .4), (.95, 1.0), (.7, 1.4), (.25, 1.4), (0, 1.15), (0, .85), (.25, .62), (.7, .62), (.95, .9)]],
    '0': [[(.25, 0), (.75, 0), (1, .3), (1, 1.1), (.75, 1.4), (.25, 1.4), (0, 1.1), (0, .3), (.25, 0)]], '-': [[(.15, .7), (.85, .7)]], ' ': [],
}


def text(word, height, at, right, up, out, gap=.55, width=1., stroke=.10, thick=.0012, slant=0.):
    """Raised letters. `at` is the centre of the line; `at` may be a function of the along distance."""
    k = height / 1.4
    total = (len(word) * width + (len(word) - 1) * gap) * k
    right, up, out = (np.asarray(a, float) for a in (right, up, out))
    parts, x = [], -total / 2
    for ch in word:
        for line in GLYPH[ch]:
            p = np.array(line, float)
            s = (p[:, 0] * width + slant * p[:, 1]) * k + x
            h = (p[:, 1] - .7) * k
            base = at(s, h) if callable(at) else np.asarray(at) + right * s[:, None] + up * h[:, None]
            for a, b in zip(base[:-1], base[1:]):
                d = (b - a) / max(np.linalg.norm(b - a), 1e-9) * stroke * k * .45
                parts.append(sweep([a - d, b + d], rounded(stroke * k * 1.6, thick * 2, thick * .5, 2), up=out))
        x += (width + gap) * k
    return join(*parts)


def small(c):
    # Letters and badges of the tail. The rear view looks to -x, so words run to -z.
    def on_tail(y0, z0=0., lift=.0006):
        def at(s, h):
            z, y = z0 - s, y0 + h
            p, n = S.project(np.stack([S.TAIL(y) + .004 - S.tail_plan(z), y, np.abs(z)], 1), turns=8)
            p = p + n * lift
            p[:, 2] *= np.where(z < 0, -1, 1)
            return p
        return at
    out = np.array([1., .1, 0])
    c.add('cresta', 'letter', text('CRESTA',   .021, on_tail(.7470, .0), (0, 0, -1), (0, 1, 0), out, gap=2.15, width=1.25, stroke=.085), both=False)
    c.add('tourer', 'satin', text('TOURER V', .024, on_tail(.9440, .505), (0, 0, -1), (0, 1, 0), out, gap=.22, width=.95, stroke=.2, thick=.0022, slant=.18), both=False)
    b = W.emblem(.040, 0, .0030)
    p, n = S.project(np.array([[float(S.TAIL(np.array([.923]))[0]), .923, 0.]]), turns=8)
    n = n[0]
    ex, ey = np.array([0, 0, -1.]), np.cross(n, [0, 0, -1.])
    ey = ey if ey[1] > 0 else -ey
    c.add('badge', 'chrome', Mesh(p[0] + n * .003 + b.v[:, :1] * ex + b.v[:, 1:2] * ey + b.v[:, 2:] * n, b.f, b.n[:, :1] * ex + b.n[:, 1:2] * ey + b.n[:, 2:] * n), both=False)
    lock, ln = S.project(np.array([[2.46, .815, .163]]), turns=8)
    q = lathe([(.0001, .004), (.0075, .004), (.0085, .002), (.012, .002), (.0135, 0)], 40).with_normals(30)
    c.add('lock', 'chrome', Mesh(np.stack([q.v[:, 2], q.v[:, 1], -q.v[:, 0]], 1) + lock[0] * [1, 1, -1], q.f, np.stack([q.n[:, 2], q.n[:, 1], -q.n[:, 0]], 1)), both=False)

    # Washer jets on the bonnet and the lamp washers on the wings.
    for x, z in ((-1.02, .265),):
        p, n = S.project(np.array([[x, .94, z]]), turns=8)
        c.add('jets', 'black', blob((.026, .012, .020), p[0] + n[0] * .003, 3, 20))
    p, n = S.project(np.array([[-1.835, .765, .690]]), turns=8)
    c.add('lamp_washers', 'black', blob((.058, .012, .024), p[0] + n[0] * .003, 3, 24))
    c.add('lamp_washers', 'chrome', blob((.034, .013, .014), p[0] + n[0] * .010 + [-.004, 0, 0], 2.6, 24))

    # Wipers rest at the foot of the windscreen. They sweep for a right-hand drive car.
    def on_glass(z, y):
        z, y = np.asarray(z, float), np.asarray(y, float)
        p, n = S.project(np.stack([S.screen_front(y, z), y, np.abs(z)], 1), turns=10)
        p[:, 2] *= np.sign(z + 1e-9)
        n[:, 2] *= np.sign(z + 1e-9)
        return p, n
    for z0, z1, y0, y1 in ((-.60, -.03, .950, .975), (-.02, .56, .962, .955)):
        z = np.linspace(z0, z1, 24)
        p, n = on_glass(z, np.linspace(y0, y1, 24))
        c.add('wipers', 'black', sweep(p + n * .006, rounded(.007, .010, .002, 3), up=(-.8, .6, 0)), both=False)
        p, n = on_glass(np.linspace(z0 - .02, (z0 + z1) / 2, 14), np.linspace(y0 - .016, (y0 + y1) / 2, 14))
        c.add('wipers', 'black', sweep(p + n * .015, rounded(.013, .008, .003, 3), up=(-.8, .6, 0), scale=np.linspace(1.2, .7, 14)), both=False)
    # Fuel lid line, left side only.
    ring = smooth_closed(SIDE['fuel'], 0, 8)
    ring = np.concatenate([ring, ring[:1]])
    t = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(ring, axis=0).T))])
    u = np.linspace(0, t[-1], 240)
    p3 = np.array([ray('side', q, 2, .86) for q in np.stack([np.interp(u, t, ring[:, 0]), np.interp(u, t, ring[:, 1])], 1)])
    zz = np.full(len(p3), .93)
    for _ in range(60):
        zz -= np.clip(S.body(p3[:, 0], p3[:, 1], zz), -.02, .02)
    p3[:, 2] = zz
    n = normals_at(p3)
    t = np.gradient(p3, axis=0)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    s = np.cross(n, t) * .0016
    g = grid(np.stack([p3 - s, p3 + s], 1) + n[:, None] * .0009)
    c.add('fuel_lid', 'gap', Mesh(g.v, g.f, np.repeat(n, 2, 0)), both=False)


def plates(c):
    # Neutral show plates.
    for x, y, tilt, s, hh in ((-2.232, .400, -.02, -1, .110), (2.492, .492, .03, 1, .110)):
        ey = np.array([-tilt * s, 1, 0])
        for size, mat, dx in (((.010, hh + .036, .336), 'black', 0), ((.006, hh + .008, .300), 'plate', .0055)):
            b = blob(size, (0, 0, 0), 16, 40)
            v = b.v.copy()
            v[:, 0] += v[:, 1] * tilt * -s * s
            c.add('plates', mat, Mesh(v + [x + dx * s, y, 0], b.f, b.n), both=False)
        at = lambda q, h: np.stack([np.full(len(q), x + s * .0092) - h * tilt, y - .010 + h, -s * q], 1)
        c.add('plate_text', 'ink', text('JZX90', .058, at, None or (0, 0, 1), (0, 1, 0), (s, 0, 0), gap=.42, width=.92, stroke=.17), both=False)
        at2 = lambda q, h: np.stack([np.full(len(q), x + s * .0092) - h * tilt, y + .039 + h, -s * q], 1)
        c.add('plate_text', 'ink', text('CRESTA', .014, at2, (0, 0, 1), (0, 1, 0), (s, 0, 0), gap=.8, width=1.1, stroke=.15), both=False)


def wheels(c):
    parts = W.wheel()
    for x, z in ((-S.AXLE, .737), (S.AXLE, .737)):
        for side_ in (1, -1):
            for mat, m in parts:
                v, n = m.v.copy(), m.n.copy()
                if x < 0 and mat != 'satin':                                   # on the photo the front wheel shows a window at the top
                    t = np.radians(24)
                    q = np.array([[np.cos(t), -np.sin(t), 0], [np.sin(t), np.cos(t), 0], [0, 0, 1]])
                    v, n = v @ q.T, n @ q.T
                if side_ < 0:                               # turn, do not mirror: badge stays readable
                    v, n = v * [-1, 1, -1], n * [-1, 1, -1]
                f = m.f
                v = v + [x, S.HUB_Y, side_ * z]
                if mat == 'rubber':                         # the tyre stands flat on the floor
                    low = v[:, 1] < .003
                    v[low, 1] = .001 + v[low, 1] * .02
                v[:, 1] = np.maximum(v[:, 1], .0008)
                key = (f'wheel_{mat}', mat)
                q = Mesh(v, f, n)
                c.out[key] = join(c.out[key], q) if key in c.out else q


def under(c):
    c.add('underbody', 'dark', blob((2.10, .10, 1.36), (0, .205, 0), 14, 40), both=False)
    c.add('underbody', 'dark', blob((.62, .16, 1.0), (1.95, .33, 0), 8, 40), blob((.46, .07, .90), (-1.80, .230, 0), 10, 40), both=False)
    c.add('underbody', 'dark', blob((.34, .15, .40), (2.02, .290, -.50), 3, 40), blob((3.0, .07, .10), (.4, .175, -.1), 3, 30), both=False)
    # Exhaust pipe on the right.
    pipe = [(2.00, .298), (2.30, .305), (2.368, .306)]
    ctr = np.array([[a, b, -.545] for a, b in pipe])
    a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    ring = lambda p, r: p + np.stack([np.zeros(48), r * .92 * np.sin(a), r * np.cos(a)], 1)
    c.add('exhaust', 'chrome', grid([ring(ctr[0], .040), ring(ctr[1], .046), ring(ctr[2], .047), ring(ctr[2] + [.003, 0, 0], .0455), ring(ctr[2], .043), ring(ctr[1], .042)], close_v=True).with_normals(50), both=False)
    c.add('exhaust', 'dark', grid([ring(ctr[1], .0425), ring(ctr[0], .038), ring(ctr[0], .0001)], close_v=True).with_normals(50), both=False)
    # Mud flaps behind the rear wheels.
    c.add('flaps', 'black', blob((.016, .16, .21), (1.752, .235, .735), 8, 24))
