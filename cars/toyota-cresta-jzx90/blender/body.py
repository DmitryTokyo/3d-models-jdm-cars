"""Build the body shell of the Toyota Cresta JZX90 in Blender.

Run from the repository root:
    blender -b --factory-startup -P cars/toyota-cresta-jzx90/blender/body.py

The script writes build/body.glb, build/body.blend and build/version.json next to this file.

Coordinates follow the Three.js model: x along the car (the nose is at -x),
y up, z across. Units are meters. Blender is z-up, so a point (x, y, z) of the
model is stored as (x, -z, y); the glTF export turns it back into (x, y, z).
"""
import json
import math
import os
import subprocess
import sys
import time

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glass  # noqa: E402
import seams  # noqa: E402
import front_parts  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, "build")

# Outlines in pixels of the side photo side/cresta-9-side.png (the car faces left).
# The Three.js model has the same numbers in ../threejs/main.js.
SIDE = {"cx": 503, "ground": 484, "scale": 199}
# The nose top (columns 30-290) follows the photo edge: the bumper corner at 30-36, the steep front
# of the headlight at 36-44, then the hood line. The edge is measured on the photo with subpixel
# precision; the hood part is smoothed (sigma 6 px) so the rings do not ripple along the bonnet.
# The corner itself is rounded by top_at (a 10 px blur in front of the bonnet), so the top does not
# repeat the sharp step of the photo: a lip over a recessed wall would stand out as a shelf.
TOP = [[30, 373.1], [32, 372.0], [34, 370.7], [36, 370.0], [37, 368.0], [38, 357.0], [39, 352.0],
       [40, 348.7], [41, 346.5], [42, 344.3], [43, 341.9], [44, 340.1], [46, 338.4], [48, 336.9],
       [50, 335.5], [52, 334.6], [56, 332.6], [60, 330.8], [66, 328.4], [72, 326.4], [78, 324.6],
       [84, 322.8], [90, 321.1], [96, 319.6], [102, 318.2], [108, 316.8], [114, 315.5], [120, 314.3],
       [126, 313.1], [132, 311.9], [138, 310.8], [144, 309.8], [150, 308.8], [156, 307.8], [162, 306.8],
       [168, 305.9], [174, 305.1], [180, 304.2], [190, 302.9], [200, 301.6], [210, 300.3], [220, 299.1],
       [230, 297.9], [240, 296.9], [250, 295.8], [260, 294.6], [270, 293.4], [280, 292.2], [290, 290.5],
       [300, 289.4], [318, 287], [350, 268], [390, 242], [420, 228], [445, 220], [500, 214], [560, 211],
       [620, 212], [670, 216], [697, 221], [720, 233], [760, 251], [800, 265], [825, 273], [880, 276],
       [940, 281], [955, 285], [963, 305], [966, 345], [975, 354], [976, 385]]
# The corner at column 40 is rounded on a 10 px fillet (columns 38, 41, 44, 46): the sharp corner
# made the smooth floor overshoot and sag behind the lower lip of the nose.
BOTTOM = [[30, 415], [38, 435.7], [41, 439.4], [44, 441.0], [46, 441.4], [115, 446], [265, 444], [682, 445],
          [838, 435], [900, 424], [945, 418], [966, 412], [976, 385]]
WHEELS = [187, 757]
WHEEL_Y, ARCH_R = 423, 75
ARCH_WALL, ARCH_OUT = .58, 1.5   # inner wall of a wheel well (the tyre starts at .64) and the outer end of its cutter, m
# Height, half width and slope of the flank (front and rear photos).
FLANK = [[0, .80, .20], [.2, .84, .20], [.45, .875, .035], [.65, .87, -.085], [.78, .853, -.17],
         [.82, .842, -.36], [.9, .81, -.49], [1, .75, -.58], [1.15, .67, -.54], [1.28, .60, -.59],
         [1.4, .52, -.67]]
FRONT_PX, REAR_PX = 30, 976
# The ends are rounded in plan from NOSE_BACK and TAIL_BACK. The tube of sections stops at
# NOSE_LAST and TAIL_LAST; a grid of faces (end_cap) closes the front and rear faces beyond them.
NOSE_BACK, NOSE_LAST, NOSE_POWER = 120, 36, 2.6
NOSE_ROLL = 50      # side-photo column where the face turns into the bonnet
# The crown is higher at the nose: its top edge is the shoulder that turns round the front corners,
# and with the crown of the rest of the body it stayed a sharp edge there.
NOSE_CROWN, NOSE_CROWN_FADE = .055, (60, 140)
TAIL_BACK, TAIL_LAST, TAIL_POWER = 880, 955, 3.0
END_STEP = .002     # height step of the outline tables, in meters
REAR_BLUR = .06     # blur of the rear face profile, in meters: wider than 3 cm to soften the ledge under the lamps
PLAN_BLUR = .05     # blur of the plan outline across heights, in meters
TAIL_BLUR = .10     # the same at the tail: wider than the row step, or the rows show as waves
# Below these heights (nose, tail) the plan keeps one shape: the bumper lip recedes in the side
# outline, but a plan that changes with height there folds the lower corner.
PLAN_LOW = (.20, .38)   # nose below the lip wave and tail below the first face row: higher values kinked the plan above them
TAIL_WIDTH_BLUR = .22   # blur of the flank width at the tail corner, in meters: smooths the shoulder break at 0.78-0.90 m
TAIL_TAPER_FROM = .76   # height where the tail corner width starts to narrow at TAIL_TAPER instead of following the blur
TAIL_TAPER = .25    # steepest narrowing of the tail corner width, in m per m of height: FLANK narrows faster at the roof
TAIL_TAPER_SOFT = .015  # soft_min width at the taper knee, in meters
TAIL_BLEND = 4      # power of (1 - u^2) that fades the blurred width back to the flank width at TAIL_BACK
BUMPER_R, BUMPER_TO = .08, (110, 190)   # radius of the lower front corners; it fades out over the arch
SILL_R = .06        # radius of the lower corners behind the front arch
TAIL_R = .02        # radius of the lower corners of the rear bumper: 3 cm lifted the face edge at the corner and rippled it
# Where the corner radius grows and fades. At the nose it starts ahead of NOSE_LAST: the floor
# drops 5 cm between the first two rings, and a radius that grew from NOSE_LAST left the lowest
# flank row 3.5 cm low at the second ring, which waved the lower edge at the corners.
NOSE_ROUND, TAIL_SQUARE = (24, 56), (780, 850)
CABIN_FROM, CABIN_TO = 350, 825
SUBDIV = 3          # subdivision level of the exported shell
FIT_STEPS = 30      # passes that move the cage until the smooth surface meets the outline
FIT_SMOOTH = .3     # pull of each correction towards its neighbours near the end faces, per pass


def to_x(px):
    return (px - SIDE["cx"]) / SIDE["scale"]


def to_y(py):
    return (SIDE["ground"] - py) / SIDE["scale"]


def lerp(table, v):
    if v <= table[0][0]:
        return table[0][1]
    for (a, va), (b, vb) in zip(table, table[1:]):
        if v <= b:
            return va + (vb - va) * (v - a) / ((b - a) or 1)
    return table[-1][1]


def smoothstep(v, a, b):
    t = min(1, max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def clamped_spline(points):
    """Cubic spline through the points, with the slopes of the end segments kept."""
    x = [p[0] for p in points]
    y = [p[1] for p in points]
    n = len(points)
    h = [x[i + 1] - x[i] for i in range(n - 1)]
    s0 = (y[1] - y[0]) / h[0]
    s1 = (y[-1] - y[-2]) / h[-1]
    a, b, c, d = [], [], [], []
    for i in range(n):
        hl = h[i - 1] if i else 0
        hr = h[i] if i < n - 1 else 0
        sl = (y[i] - y[i - 1]) / hl if i else s0
        sr = (y[i + 1] - y[i]) / hr if i < n - 1 else s1
        a.append(hl)
        b.append(2 * (hl + hr))
        c.append(hr)
        d.append(6 * (sr - sl))
    for i in range(1, n):
        k = a[i] / b[i - 1]
        b[i] -= k * c[i - 1]
        d[i] -= k * d[i - 1]
    m = [0.0] * n
    m[-1] = d[-1] / b[-1]
    for i in range(n - 2, -1, -1):
        m[i] = (d[i] - c[i] * m[i + 1]) / b[i]

    def at(px):
        i = 0
        while i < n - 2 and px > x[i + 1]:
            i += 1
        t, u, hi = px - x[i], x[i + 1] - px, h[i]
        return ((m[i] * u ** 3 + m[i + 1] * t ** 3) / (6 * hi)
                + (y[i] / hi - m[i] * hi / 6) * u + (y[i + 1] / hi - m[i + 1] * hi / 6) * t)
    return at


CABIN = clamped_spline([p for p in TOP if CABIN_FROM <= p[0] <= CABIN_TO])


def bonnet_blur(px, sigma=22):
    total = weight = 0.0
    r = round(3 * sigma)
    for d in range(-r, r + 1):
        w = math.exp(-d * d / (2 * sigma * sigma))
        total += lerp(TOP, px + d) * w
        weight += w
    return total / weight


def top_at(px):
    """Height of the body top at one station, in meters."""
    if 680 <= px <= CABIN_TO:
        t = (px - 700) / 125
        screen = 223 + 56 * t - 6 * t * t
        k = smoothstep(px, 680, 715)
        return to_y(CABIN(px) + (screen - CABIN(px)) * k)
    if CABIN_FROM <= px <= CABIN_TO:
        return to_y(CABIN(px))
    raw = lerp(TOP, px)
    k = min(1, max(0, (340 - px) / 40))
    # The nose corner (columns 30-50) is a sharp step in the photo outline: the bonnet blur
    # rounds it off by 10-20 px. Fade the blur out in front of the bonnet so the top follows TOP.
    k *= smoothstep(px, 60, 150)
    # The bumper lip and the wall above it make a sharp step in the photo outline (columns 36-44):
    # followed exactly, they become a protruding shelf with a crease above it. Blur the outline by
    # 10 px in front of the bonnet so the lip rolls smoothly into the hood, at the cost of the side
    # contour at the corner.
    nose = 1 - smoothstep(px, 50, 70)
    if nose:
        raw += (bonnet_blur(px, 10) - raw) * nose
    return to_y(raw + (bonnet_blur(px) - raw) * k)


def bottom_at(px):
    """Height of the sill line, without the wheel arches (a boolean cuts them later)."""
    return to_y(lerp(BOTTOM, px))


def flank_width(y):
    i = 1
    while i < len(FLANK) - 1 and y > FLANK[i][0]:
        i += 1
    a, w0, m0 = FLANK[i - 1]
    b, w1, m1 = FLANK[i]
    t = (y - a) / (b - a)
    return w0 + (w1 - w0) * t * t * (3 - 2 * t) + (b - a) * t * (1 - t) * (m0 * (1 - t) - m1 * t)


def outline_ends():
    """Front-most and rear-most column of the side outline at each height, in a table by height."""
    spans = {}

    def first(columns, y):
        for px in columns:
            if px not in spans:
                spans[px] = section(px)[:2]
            top, bottom = spans[px]
            if bottom <= y <= top:
                return px
        return columns[-1]
    front_cols = [FRONT_PX + i / 4 for i in range((NOSE_BACK - FRONT_PX) * 4 + 1)]
    rear_cols = [REAR_PX - i / 4 for i in range((REAR_PX - TAIL_BACK) * 4 + 1)]
    heights = [i * END_STEP for i in range(int(1.5 / END_STEP) + 1)]
    return [first(front_cols, y) for y in heights], [first(rear_cols, y) for y in heights]


def table_at(table, y):
    t = min(len(table) - 1.001, max(0, y / END_STEP))
    i = int(t)
    return table[i] + (table[i + 1] - table[i]) * (t - i)


def blurred(table, limit, sigma=PLAN_BLUR):
    """The table pulled inside the last station and blurred, so the plan outline has no kinks."""
    n = round(3 * sigma / END_STEP)
    out = []
    for i in range(len(table)):
        total = weight = 0.0
        for d in range(-n, n + 1):
            w = math.exp(-(d * END_STEP) ** 2 / (2 * sigma * sigma))
            total += limit(table[min(len(table) - 1, max(0, i + d))]) * w
            weight += w
        out.append(total / weight)
    return out


def soft_min(a, b, k=1.5):
    """min(a, b) without a kink: the two values blend within about k of each other."""
    return min(a, b) - k * math.log1p(math.exp(-abs(a - b) / k))


# The flank width blurred over height: the tail corner follows it (see plan_share). Above
# TAIL_TAPER_FROM it narrows at most at TAIL_TAPER: the roof taper of FLANK there is faster and
# makes the corner slope jump in height.
TAIL_WIDTH = blurred([flank_width(i * END_STEP) for i in range(int(1.5 / END_STEP) + 1)],
                     lambda w: w, sigma=TAIL_WIDTH_BLUR)


def tail_width(y):
    """Width of the tail corner at height y."""
    top = table_at(TAIL_WIDTH, TAIL_TAPER_FROM) + TAIL_TAPER * TAIL_TAPER_FROM
    return soft_min(table_at(TAIL_WIDTH, y), top - TAIL_TAPER * y, TAIL_TAPER_SOFT)


def plan_share(px, y):
    """Share of the flank width at one station and height: the ends are rounded in plan.

    Seen from above, each end is a superellipse that leaves the flank at NOSE_BACK (TAIL_BACK)
    and meets the centre line at the plan outline of that height. At the tail the corner takes
    the flank width blurred over height (tail_width), so the shoulder break of FLANK does not
    kink the corner slope across the face; near TAIL_BACK it fades back to the flank width.
    """
    if px < NOSE_BACK:
        back, tip, power = NOSE_BACK, table_at(NOSE_PLAN, max(y, PLAN_LOW[0])), NOSE_POWER
    elif px > TAIL_BACK:
        back, tip, power = TAIL_BACK, table_at(TAIL_PLAN, max(y, PLAN_LOW[1])), TAIL_POWER
    else:
        return 1.0
    u = min(1, max(0, (px - back) / (tip - back)))
    share = (1 - u ** power) ** (1 / power)
    if px < NOSE_BACK:
        return share
    near = (1 - u * u) ** TAIL_BLEND
    return share + (1 - tail_width(y) / flank_width(y)) * (near - share)


# Rear quarter and bumper creases, as in the Three.js model (../threejs/main.js, halfWidth):
# a shoulder bulge on the rear wing and bumper (its top and bottom make two highlights) and a
# lower lip. Values are side-photo pixels and metres.
REAR_AMP = (.010, .006, .008)           # shoulder, lip bulge, lip recess, in metres
# Top and bottom rows of the shoulder rise, in side-photo pixels by column. Above the rise the
# flank is dark and inside it is the bright shoulder band. On the wing (left of column 885) the
# rise is longer: the dark fold at its top sits at the photo height (py 350). From column 890 it
# is short and sharp: the top edge is the crease at the bumper seam (py 348-350) and the bottom
# edge is the bumper highlight (py 360 on the wing, 356 on the bumper, 354 at the corner).
# Around column 889 the shoulder fades so the two shapes pass into each other without a kink.
REAR_START = [[835, 349.5], [850, 346.7], [870, 342.8], [880, 342.0], [890, 347.8],
              [900, 348.5], [910, 347.9], [920, 347.5], [930, 348.2], [940, 348.5], [972, 348.5]]
REAR_FADE = (970, 976)                   # the shoulder fades out at the tail tip, so the end stays closed


def rear_weight(px):
    """How much of the rear shoulder shows at a column: it builds up at the wheel arch, blends
    between the two rise shapes at column 889 and fades out at the tail tip."""
    blend = 1 - .75 * math.exp(-((px - 889) / 7) ** 2)
    return smoothstep(px, 800, 840) * blend * (1 - smoothstep(px, *REAR_FADE))


def rear_profile(px, y):
    """Lateral offset of the rear shoulder and lower lip at one column and height."""
    py = SIDE["ground"] - y * SIDE["scale"]
    weight = rear_weight(px)
    start = lerp(REAR_START, px)
    end = (359.8 - 2.6 * smoothstep(px, 830, 930) - 1.0 * smoothstep(px, 930, 950)
           - 2.6 * smoothstep(px, 945, 972) + 2.2 * smoothstep(px, 895, 920))
    shoulder = REAR_AMP[0] * smoothstep(py, start, end) * (1 - smoothstep(py, 378, 399))
    # The lip is set by the height above the bottom edge, not by the photo row: the edge rises
    # towards the corner, and a narrow lip at a fixed row crossed the sloping grid rows and rippled.
    d = lerp(BOTTOM, px) - py
    lip = REAR_AMP[1] * (1 - smoothstep(d, 16, 30)) - (REAR_AMP[1] + REAR_AMP[2]) * (1 - smoothstep(d, 2, 15))
    return weight * (shoulder + lip)


def half_width(px, y):
    return flank_width(y) * plan_share(px, y) + rear_profile(px, y)


def stations():
    """Positions along the car in side-photo pixels, denser at the nose and the tail."""
    out = []
    n = 64
    for i in range(n + 1):
        t = i / n
        s = t - math.sin(2 * math.pi * t) * .09        # a little denser at both ends
        out.append(NOSE_LAST + (TAIL_LAST - NOSE_LAST) * s)
    return out


SIDE_ROWS, UPPER_ROWS, CROWN_ROWS = 40, 4, 5

PILLAR_REACH = .15  # m: from the edge inwards the shoulder curve joins the rolled roof
PILLAR_START = .0   # m: the curve starts at the edge, tangent to the flank, so the window top stays on the flank
PILLAR_TAIL = (.20, .30, .46)   # m: distance from the edge of the last crown rows, on the rolled roof
PILLAR_HANDLE = (.40, .25)  # shares of the chord that are the handles of the Bezier, at the start and at the end
PILLAR_SPAN = (320, 360, 720, 760)     # the columns where the rolled shoulder fades in and out (side windows)
PILLAR_WEIGHT = 1.13   # sampling density of the Bezier against the flank below it


def pillar_mix(px):
    return smoothstep(px, *PILLAR_SPAN[:2]) * (1 - smoothstep(px, *PILLAR_SPAN[2:]))



def section(px):
    """Top, bottom, crown height and top corner height of one cross-section."""
    top = top_at(px)
    bottom = min(bottom_at(px), top - .05)
    # Flat crown at the tail: the grid of the face starts below the crown of the last ring.
    flatten = smoothstep(px, 820, 958)
    nose = NOSE_CROWN * (1 - smoothstep(px, *NOSE_CROWN_FADE))
    crown = min(.045 - .020 * flatten + nose, (top - bottom) / 3)
    return top, bottom, crown, top - crown


def held(table, px):
    """The table with the values above and below the end face of station px held at its edges.

    Off the face the outline jumps back to NOSE_BACK (TAIL_BACK); a blur must not mix that in.
    """
    top, bottom = section(px)[:2]
    lo, hi = math.ceil(bottom / END_STEP), math.floor(top / END_STEP)
    return [table[min(hi, max(lo, i))] for i in range(len(table))]


FRONT_END, REAR_END = outline_ends()
# The plan tip follows the side outline up to NOSE_ROLL, where the face turns into the bonnet; above
# that height and below the bumper the tip stays at its edge value.
NOSE_PLAN = blurred(held(FRONT_END, NOSE_ROLL), lambda px: px)
# The rear face has a ledge under the lamps that falls between the grid rows; blur it.
REAR_FACE = blurred(held(REAR_END, TAIL_LAST), lambda px: px, sigma=REAR_BLUR)


# The plan tip is never behind the rear face. Under the trunk lid the blur takes in the face
# below, 4 px behind the lid edge: the face grid then runs past its centre line and bulges the lid.
TAIL_PLAN = [soft_min(p, f) for p, f in zip(blurred(held(REAR_END, TAIL_LAST), lambda px: px,
                                                    sigma=TAIL_BLUR), REAR_FACE)]
# The face grid pulls the plan tip out to REAR_FACE by the difference REAR_FACE - TAIL_PLAN.
# Above the bumper that difference dips at 0.74 m and rises again at 0.88 m (the ledge under
# the lamps and soft_min), which the flat grid rows show as a wave across the face. Blur the
# pull; below PULL_LOW hold it at the bumper's value, where the raw difference turns negative
# (TAIL_PLAN is frozen below PLAN_LOW[1]) and would drag the blurred centre line inward.
PULL_BLUR = .16     # blur of the pull, in meters: wider than the dip and rise over 0.70-0.88 m
PULL_LOW = .44      # height where the raw pull is held below it: the bumper outline starts there
PULL_FROM, PULL_TO = .54, .66   # heights where the blurred pull fades in, in meters
REAR_PULL = [f - table_at(TAIL_PLAN, max(i * END_STEP, PLAN_LOW[1])) for i, f in enumerate(REAR_FACE)]
PULL_ROW = round(PULL_LOW / END_STEP)   # the table row of PULL_LOW
SMOOTH_PULL = blurred([REAR_PULL[max(i, PULL_ROW)] for i in range(len(REAR_PULL))], lambda px: px, sigma=PULL_BLUR)
REAR_PULL = [p + (q - p) * smoothstep(i * END_STEP, PULL_FROM, PULL_TO) for i, (p, q) in enumerate(zip(REAR_PULL, SMOOTH_PULL))]


def tail_plan(y):
    return table_at(TAIL_PLAN, max(y, PLAN_LOW[1]))


# The rear rings follow the plan outline at each height: at every height the last ring takes the
# same share TAIL_U of the way from TAIL_BACK to the plan tip. A last ring on one column (TAIL_LAST)
# leaves the end face 1 px deep at the lid and 20 px deep at the bumper, and the lid corner fits
# in neither the tube nor the face.
TAIL_GAP = 2        # the last rear ring stays this many pixels in front of the plan tip at the lid
TAIL_U = 1 - TAIL_GAP / (tail_plan(section(TAIL_LAST)[0]) - TAIL_BACK)


def tail_last(y):
    """Column of the last rear ring at one height."""
    a = TAIL_BACK + TAIL_U * (tail_plan(y) - TAIL_BACK)
    return soft_min(a, table_at(REAR_FACE, y) - TAIL_GAP)


# The front rings do the same as the rear ones: a ring of one column put the top of the face low in
# the middle and high at the corners, which made a V-shaped crease.
NOSE_GAP = 2        # the first ring stays this many pixels behind the plan tip at the roll
ROLL_Y = to_y(lerp(TOP, NOSE_ROLL))
NOSE_U = 1 - NOSE_GAP / (NOSE_BACK - table_at(NOSE_PLAN, ROLL_Y))


def nose_last(y):
    """Column of the first front ring at one height."""
    return NOSE_BACK + NOSE_U * (table_at(NOSE_PLAN, max(y, PLAN_LOW[0])) - NOSE_BACK)


def column(px, y):
    """Side-photo column of the ring of station px at height y; at the ends it follows the outline."""
    if NOSE_BACK <= px <= TAIL_BACK:
        return px
    if px < NOSE_BACK:
        return NOSE_BACK + (NOSE_BACK - px) / (NOSE_BACK - NOSE_LAST) * (nose_last(y) - NOSE_BACK)
    return TAIL_BACK + (px - TAIL_BACK) / (TAIL_LAST - TAIL_BACK) * (tail_last(y) - TAIL_BACK)


def ring_section(px):
    """section() of the ring of station px. At the ends, top and bottom are taken at their column."""
    top, bottom, crown, edge = section(px)
    if NOSE_BACK <= px <= TAIL_BACK:
        return top, bottom, crown, edge
    if px < NOSE_BACK:
        top = ROLL_Y
    for _ in range(4):
        top = top_at(column(px, top))
        bottom = min(bottom_at(column(px, bottom)), top - .05)
    crown = min(crown, (top - bottom) / 3)
    return top, bottom, crown, top - crown


ROOF_K = 8.5        # power of the rolled roof shoulder: 1 - t**ROOF_K rises from the edge like the flank


def crown_h(px, d):
    """Height of the rolled roof above the edge at distance d inwards from the edge (m)."""
    _, _, crown, edge = section(px)
    t = max(0.0, 1 - d / half_width(px, edge))
    return crown * (1 - t ** ROOF_K)


def crown_slope(px, d):
    """Slope dh/dd of crown_h at distance d inwards from the edge."""
    _, _, crown, edge = section(px)
    w = half_width(px, edge)
    t = max(0.05, 1 - d / w)
    return crown * ROOF_K / w * t ** (ROOF_K - 1)


def pillar_curve(px):
    """Bezier of the pillar section: points (d, h), d inwards from the flank at the edge, h above the edge.

    It starts at the belt row on the tilt of the flank (at the edge when PILLAR_START is 0), ends on the
    rolled roof crown_h at PILLAR_REACH with its slope, so the turn from the flank to the roof spreads
    over a wide arc and the side window top (ROOF_GAP below the edge) stays on the straight flank.
    The edge and the crown stay where they are; only the upper flank leans in.
    """
    _, _, crown, edge = section(px)
    w = half_width(px, edge)
    # The curve starts PILLAR_START below the edge, but never below the belt row: near the cowl the
    # edge is low, so the start is held a little above the belt row (smooth max, 1 cm blend).  Where
    # the edge is below 1.17 m the start also moves up (to 3.6 cm below the edge), or the turn would
    # lean the flank inside its design width in the rows up to 1.10 m near the cowl.
    low_edge = 1 - smoothstep(edge, 1.12, 1.17)
    gap = .036 + (PILLAR_START - .036) * (1 - low_edge)
    low, high = min(.96, edge - .03) + .002, edge - gap
    belt = .5 * (low + high + math.hypot(high - low, .01))
    dw = half_width(px, belt) - half_width(px, belt + .02)    # inward lean per 2 cm of height
    v0 = (dw, .02)
    n0 = math.hypot(*v0)
    v0 = (v0[0] / n0, v0[1] / n0)
    reach = PILLAR_REACH
    h1 = crown_h(px, reach)
    slope = crown_slope(px, reach)
    v1 = (1 / math.hypot(1, slope), slope / math.hypot(1, slope))
    p0, p3 = (w - half_width(px, belt), belt - edge), (reach, h1)
    chord = math.hypot(p3[0] - p0[0], p3[1] - p0[1])
    l0, l1 = chord * PILLAR_HANDLE[0], chord * PILLAR_HANDLE[1]
    p1 = (p0[0] + v0[0] * l0, p0[1] + v0[1] * l0)
    p2 = (p3[0] - v1[0] * l1, p3[1] - v1[1] * l1)
    out = []
    for i in range(61):
        u = i / 60
        k = [(1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3]
        out.append((sum(k[j] * q[0] for j, q in enumerate((p0, p1, p2, p3))),
                    sum(k[j] * q[1] for j, q in enumerate((p0, p1, p2, p3)))))
    return out


_curves = {}


def curve_of(px):
    key = round(px, 3)
    if key not in _curves:
        _curves[key] = pillar_curve(px)
    return _curves[key]


def curve_at(pts, v, axis):
    """Interpolate the other coordinate of the curve at v of coordinate axis (0 = d, 1 = h)."""
    o = 1 - axis
    if v <= pts[0][axis]:
        return pts[0][o]
    for a, b in zip(pts, pts[1:]):
        if v <= b[axis]:
            f = (v - a[axis]) / ((b[axis] - a[axis]) or 1)
            return a[o] + (b[o] - a[o]) * f
    return pts[-1][o]


_rows = {}


def pillar_rows(px):
    """The nine rows above the belt row along the pillar, (y, z).

    The first five sample the flank from the belt row to the start of the Bezier and the Bezier
    itself at equal steps of a weighted length (the Bezier PILLAR_WEIGHT times denser): in the
    middle of the pillar the flank gets two ~10 cm gaps, the curve start and two ~9 cm gaps on the
    turn, and near the cowl, where the flank is short, the rows spread over the turn with no tiny
    gaps and a little less weight on the turn (the turn starts higher there and its rows smooth a
    tight bend).  Then three rows on the rolled roof at PILLAR_TAIL (the same row indices as the
    main crown rows, so the fade blends like rows) and the top centre.
    """
    key = round(px, 3)
    if key in _rows:
        return _rows[key]
    _, _, crown, edge = section(px)
    w = half_width(px, edge)
    belt = min(.96, edge - .03)
    cv = curve_of(px)
    start = edge + cv[0][1]
    pts = []
    s = 0.0
    prev = (belt, half_width(px, belt))
    pts.append((prev[0], prev[1], s))
    steps = max(1, int(abs(start - belt) / .002))
    for i in range(1, steps + 1):
        y = belt + (start - belt) * i / steps
        pt = (y, half_width(px, y))
        s += math.hypot(pt[0] - prev[0], pt[1] - prev[1])
        pts.append((pt[0], pt[1], s))
        prev = pt
    low_edge = 1 - smoothstep(edge, 1.12, 1.17)
    curve_weight = PILLAR_WEIGHT - .28 * low_edge
    for d, h in cv[1:]:
        pt = (edge + h, w - d)
        s += math.hypot(pt[0] - prev[0], pt[1] - prev[1]) * curve_weight
        pts.append((pt[0], pt[1], s))
        prev = pt
    out = []
    for i in range(1, 6):
        want = s * i / 5
        j = next((n for n in range(1, len(pts)) if pts[n][2] >= want), len(pts) - 1)
        f = (want - pts[j - 1][2]) / ((pts[j][2] - pts[j - 1][2]) or 1)
        out.append((pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * f,
                    pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * f))
    for d in PILLAR_TAIL:
        out.append((edge + crown_h(px, d), w - d))
    out.append((edge + crown, 0.0))
    _rows[key] = out
    return out


def crown_rise(t, px):
    """Share of the crown height at t (1 at the edge, 0 at the centre line): the ellipse, or the rolled roof and Bezier."""
    ellipse = math.sqrt(1 - t * t)
    k = pillar_mix(px)
    if not k:
        return ellipse
    _, _, crown, edge = section(px)
    d = (1 - t) * half_width(px, edge)      # distance from the edge, in meters
    rolled = crown_h(px, d) / crown
    cv = curve_of(px)
    if d >= cv[-1][0]:
        return rolled
    return rolled + (curve_at(cv, d, 0) / crown - rolled) * k


def crown_y(px, z):
    """Height of the crowned top at the side-photo column px and the distance z from the centre."""
    _, _, crown, edge = section(px)
    t = min(1, abs(z) / half_width(px, edge))
    return edge + crown * crown_rise(t, px)


def corner_radius(px):
    """Radius of the lower corner of the cross-section: the flank starts this high above the floor.

    The front photo shows round lower corners of the front bumper (BUMPER_R). The sill behind it
    keeps SILL_R, so the front view shows the round corner. The radius goes to 0 at the tip of the
    nose, where the plan is round already. At the tail it shrinks to TAIL_R: a square corner there
    makes the fit pull the floor down near the corner, and the lower edge of the bumper waves.
    """
    r = SILL_R + (BUMPER_R - SILL_R) * (1 - smoothstep(px, *BUMPER_TO))
    return (r + (TAIL_R - r) * smoothstep(px, *TAIL_SQUARE)) * smoothstep(px, *NOSE_ROUND)


def ring(px):
    """Half of one cross-section, from the bottom centre around the side to the top centre.

    Each point is (column, y, z): the side-photo column, the height and the distance from the
    centre line. The column is px, except at the ends (see column()).
    """
    top, bottom, crown, edge = ring_section(px)
    # At the nose the flank rows end lower, so they are not crowded against the rows of the high
    # crown: the jump in the row spacing folded the surface along the junction.
    belt = min(.96, edge - .03 - 2 * NOSE_CROWN * (1 - smoothstep(px, *NOSE_CROWN_FADE)))
    radius = corner_radius(px)
    base = min(bottom, belt - .05) + radius

    def width(y):
        return half_width(column(px, y), y)
    # The floor has as many points as the crown, so a regular grid can close each end (end_cap).
    # Its last point lies on the arc of the lower corner; without the arc it is halfway out.
    pts = [(bottom, width(bottom) * .5 * c / (CROWN_ROWS - 1)) for c in range(CROWN_ROWS - 1)]
    lift = radius * (1 - math.sqrt(.5))
    half = width(bottom) * .5
    on_arc = max(half, width(bottom + lift) - lift)
    pts.append((bottom + lift, half + (on_arc - half) * min(1, radius / SILL_R)))
    for r in range(SIDE_ROWS + 1):
        y = base + (belt - base) * r / SIDE_ROWS
        pts.append((y, width(y)))
    w_top = width(edge)
    k = pillar_mix(px)
    rows = []
    for r in range(1, UPPER_ROWS + 1):
        y = belt + (edge - belt) * r / UPPER_ROWS
        rows.append((y, width(y)))
    for a in range(1, CROWN_ROWS + 1):
        t = 1 - a / CROWN_ROWS
        rows.append((edge + crown * math.sqrt(1 - t * t), w_top * t))
    if k:
        # Along the pillar the rows sample the flank, the Bezier and the crown ellipse evenly.
        rows = [(y0 + (y1 - y0) * k, z0 + (z1 - z0) * k) for (y0, z0), (y1, z1) in zip(rows, pillar_rows(px))]
    pts += rows
    return [(column(px, y), y, z) for y, z in pts]


def blender_co(x, y, z):
    return (x, -z, y)


def end_cap(px, front):
    """Grid that closes one end of the tube: the front face or the rear face.

    The last ring of the tube is the border of the grid. Column c runs from the centre line (0)
    to the corner (CROWN_ROWS); row r follows the flank rows of the ring from the floor to the
    top edge. The bottom row is the floor of the ring, the top row is its crown. Inside, each
    point lies on the plan superellipse of its height. At the rear the centre column follows the
    side outline. Returns a function (c, r) -> (x, y, z) for the inner points.
    """
    back, plan, power = (NOSE_BACK, NOSE_PLAN, NOSE_POWER) if front else (TAIL_BACK, TAIL_PLAN, TAIL_POWER)
    pts = ring(px)
    cols = CROWN_ROWS

    def point(c, r):
        _, y, z_edge = pts[cols + r]
        k_edge = z_edge / flank_width(y)
        k = k_edge * c / cols
        tip = table_at(plan, max(y, PLAN_LOW[0 if front else 1]))      # as in plan_share
        u = (1 - k ** power) ** (1 / power)
        col = back + (tip - back) * u
        # The rear plan is pulled inside the last ring; the centre line goes out to the outline
        # by the smooth pull table.
        pull = 0 if front else table_at(REAR_PULL, y)
        col += pull * (1 - c / cols) ** 2
        return to_x(col), y, z_edge * c / cols
    return point


def build_cage():
    """Return the cage mesh object and the target of every vertex: a position, a height or None."""
    columns = stations()
    rings = [[(to_x(col), y, z) for col, y, z in ring(px)] for px in columns]
    per_ring = len(rings[0])
    rows = per_ring - 2 * CROWN_ROWS - 1          # flank segments: the grid rows of a cap
    verts = [blender_co(*p) for r in rings for p in r]
    faces = []
    for i in range(len(rings) - 1):
        a, b = i * per_ring, (i + 1) * per_ring
        for j in range(per_ring - 1):
            faces.append((b + j, b + j + 1, a + j + 1, a + j))
    cols = CROWN_ROWS
    # Points that only shape the surface and are not fitted: the lower corner, the inner points
    # of the end faces off the centre line, and the whole front face: a fitted centre line there
    # left a dimple between its free neighbours.
    # Near the end faces the first flank point (j = CROWN_ROWS) is free too: fitted, it zigzags.
    # The floor off the centre line is fitted by height only (floor). Free, it stays above the
    # fitted centre line, and the centre line makes a keel under the nose.
    free = {i * per_ring + j for i, px in enumerate(columns)
            for j in range(CROWN_ROWS - 1, CROWN_ROWS + (px < NOSE_LAST + 30 or px > TAIL_LAST - 25))}
    floor = {i * per_ring + j for i in range(len(columns)) for j in range(1, CROWN_ROWS - 1)}
    for px, start, front in ((columns[0], 0, True), (columns[-1], (len(rings) - 1) * per_ring, False)):
        point = end_cap(px, front)
        grid = {}
        for c in range(cols + 1):
            grid[c, 0] = start + c
            grid[c, rows] = start + per_ring - 1 - c
        for r in range(rows + 1):
            grid[cols, r] = start + cols + r
        for r in range(1, rows):
            for c in range(cols):
                grid[c, r] = len(verts)
                verts.append(blender_co(*point(c, r)))
                if c or front:
                    free.add(grid[c, r])
        for r in range(rows):
            for c in range(cols):
                f = (grid[c, r], grid[c + 1, r], grid[c + 1, r + 1], grid[c, r + 1])
                faces.append(f if front else f[::-1])
    mesh = bpy.data.meshes.new("body_cage")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("body", mesh)
    bpy.context.scene.collection.objects.link(obj)
    targets = [None if i in free else v[2] if i in floor else v for i, v in enumerate(verts)]
    # The last floor row before the round lower corner is fitted flat, so the cage dips below the
    # outline between the last two floor rows. Raise its target by the corner-lift share that
    # subdivision would give it; the lift fades out behind the nose so the back of the car stays.
    for i, px in enumerate(columns):
        k = 1 - smoothstep(px, NOSE_BACK, NOSE_BACK + 60)
        if k:
            j = i * per_ring + CROWN_ROWS - 2
            targets[j] += k * corner_radius(px) * (1 - math.sqrt(.5)) / 8
    return obj, targets


def fit_cage(obj, targets):
    """Move the cage so the limit surface passes through the target points.

    Each pass adds the error of every fitted point to its correction (the shift from the start
    position). Near the end faces the correction is also pulled towards the mean of its
    neighbours by FIT_SMOOTH, so it makes a smooth field there: a target that the surface cannot
    meet leaves a small error instead of a fold. Points without a target take the mean of their
    neighbours. A target that is one number is a height: the point is fitted up and down and
    takes the mean of its neighbours across. The centre line and the middle of the car are
    fitted exactly.
    """
    mesh = obj.data
    start = [v.co.copy() for v in mesh.vertices]
    near = [[] for _ in mesh.vertices]
    for e in mesh.edges:
        a, b = e.vertices
        near[a].append(b)
        near[b].append(a)
    pull = []
    for i, want in enumerate(targets):
        px = start[i].x * SIDE["scale"] + SIDE["cx"]
        ends = max(1 - smoothstep(px, NOSE_BACK, NOSE_BACK + 40), smoothstep(px, TAIL_BACK - 40, TAIL_BACK))
        if want is None:
            pull.append((1.0, 1.0, 1.0))
        elif isinstance(want, float):
            pull.append((1.0, 1.0, FIT_SMOOTH * ends))
        else:
            pull.append((0.0,) * 3 if abs(want[1]) < 1e-9 else (FIT_SMOOTH * ends,) * 3)
    shift = [(0.0, 0.0, 0.0)] * len(start)
    for _ in range(FIT_STEPS):
        depsgraph = bpy.context.evaluated_depsgraph_get()
        evaluated = obj.evaluated_get(depsgraph).to_mesh()
        error = centre = 0.0
        new = []
        for i, want in enumerate(targets):
            mean = [sum(shift[j][c] for j in near[i]) / len(near[i]) for c in range(3)]
            s = [shift[i][c] + (mean[c] - shift[i][c]) * pull[i][c] for c in range(3)]
            if want is not None:
                got = evaluated.vertices[i].co
                if isinstance(want, float):
                    d = (0.0, 0.0, want - got[2])
                else:
                    d = (want[0] - got[0], want[1] - got[1], want[2] - got[2])
                e = math.sqrt(d[0] ** 2 + d[1] ** 2 + d[2] ** 2)
                error = max(error, e)
                if not isinstance(want, float) and abs(want[1]) < 1e-9:
                    centre = max(centre, e)
                s = [s[c] + d[c] for c in range(3)]
            new.append(s)
        obj.evaluated_get(depsgraph).to_mesh_clear()
        shift = new
        for i, s in enumerate(shift):
            co = mesh.vertices[i].co
            co.x = start[i].x + s[0]
            co.y = 0.0 if abs(start[i].y) < 1e-9 else start[i].y + s[1]
            co.z = start[i].z + s[2]
        mesh.update()
        print(f"fit: largest error {error * 1000:.1f} mm, on the centre line {centre * 1000:.1f} mm")


def cut_wheel_arches(obj):
    """One short cylinder from each side per axle: its cap makes the inner wall of a closed, dark well."""
    dark = glass.material("interior", (.02, .021, .023), .8)
    for px in WHEELS:
        for side in (1, -1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=ARCH_R / SIDE["scale"], depth=ARCH_OUT - ARCH_WALL,
                                                location=(to_x(px), side * (ARCH_WALL + ARCH_OUT) / 2, to_y(WHEEL_Y)),
                                                rotation=(math.pi / 2, 0, 0))
            cutter = bpy.context.object
            cutter.name = f"arch_cutter_{px}_{side}"
            cutter.data.materials.append(dark)
            boolean = obj.modifiers.new(f"arch_{px}_{side}", "BOOLEAN")
            boolean.operation = "DIFFERENCE"
            boolean.solver = "EXACT"
            boolean.material_mode = "TRANSFER"     # the cut faces take the dark material of the cutter
            boolean.object = cutter
            cutter.hide_set(True)
            cutter.hide_render = True


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obj, targets = build_cage()
    mirror = obj.modifiers.new("mirror", "MIRROR")
    mirror.use_axis = (False, True, False)
    mirror.use_clip = True
    mirror.use_mirror_merge = True
    subsurf = obj.modifiers.new("subdivision", "SUBSURF")
    subsurf.levels = SUBDIV
    subsurf.render_levels = SUBDIV
    fit_cage(obj, targets)
    # A copy of the fitted cage, mirrored but not subdivided: the viewer draws it as a wire.
    cage = obj.copy()
    cage.data = obj.data.copy()
    cage.name = "cage"
    cage.modifiers.remove(cage.modifiers["subdivision"])
    bpy.context.scene.collection.objects.link(cage)
    obj.data.materials.append(glass.material("paint", (.86, .87, .88), .25))
    cut_wheel_arches(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for modifier in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    for cutter in [o for o in bpy.data.objects if o.name.startswith("arch_cutter")]:
        bpy.data.objects.remove(cutter)
    # An empty material slot, if the boolean leaves one, has no faces.
    while None in list(obj.data.materials):
        obj.data.materials.pop(index=list(obj.data.materials).index(None))
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    panels = glass.add_windows(obj, sys.modules[__name__])
    lines = seams.add_seams(obj, sys.modules[__name__])
    front = front_parts.add_front_parts(obj, sys.modules[__name__])

    os.makedirs(BUILD, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BUILD, "body.blend"))
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    cage.select_set(True)
    for panel in panels + lines + front:
        panel.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(BUILD, "body.glb"), export_format="GLB",
                              use_selection=True, export_apply=True)
    print("wrote", os.path.join(BUILD, "body.glb"))
    write_version()


def write_version():
    """build/version.json for the page: the iteration is the number of commits that changed the model scripts."""
    def git(*args):
        return subprocess.run(["git", *args], cwd=HERE, capture_output=True, text=True).stdout.strip()
    scripts = "*.py"
    info = {
        "iteration": int(git("rev-list", "--count", "HEAD", "--", scripts) or 0),
        "commit": git("log", "-1", "--format=%h", "--", scripts),
        "subject": git("log", "-1", "--format=%s", "--", scripts),
        "edited": bool(git("status", "--porcelain", "--", scripts)),
        "built": time.strftime("%Y-%m-%d %H:%M"),
    }
    with open(os.path.join(BUILD, "version.json"), "w") as f:
        json.dump(info, f, ensure_ascii=False)


if __name__ == "__main__":
    main()
