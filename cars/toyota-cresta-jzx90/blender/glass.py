"""Windows of the Cresta body: glass panels on the shell and a dark cabin under them.

body.py calls add_windows() after the shell is smoothed and the wheel arches are cut.
Each window is a separate panel. A Shrinkwrap modifier lays it on the body surface
a few millimetres above the paint. The outer strip of each panel is opaque black, like
the ceramic band and the rubber seal of a real window. The body faces under the glass
become dark, so the glass reads as a window into the cabin. The black strip hides the
stepped edge of these faces.
"""
import math

import bmesh
import bpy
from mathutils import Vector

# Outlines in pixels of the side photo cresta-9, the same as in ../threejs/details.js.
FRONT_WINDOW = [[366, 292], [385, 271], [410, 248], [436, 230], [465, 223], [533, 221], [521, 290]]
REAR_WINDOW = [[555, 219], [610, 220], [650, 226], [676, 238], [696, 257], [707, 278], [690, 288], [551, 289]]
B_PILLAR = [[533, 221], [555, 219], [551, 290], [521, 290]]
SCREEN_FROM, SCREEN_TO = 318, 445      # windscreen: from the cowl to the start of the flat roof
REAR_FROM, REAR_TO = 690, 825          # rear glass: from the end of the roof to the boot lid
PILLAR = .03                           # the A- and C-pillars show as a strip this wide on the corner
# The side windows stop this far under the roof edge (the crown edge of the body), on the straight flank:
# the rolled shoulder starts at the edge, so the glass seal does not climb onto the rounding.
# The front window follows this line up the A-pillar from A_PILLAR_FROM.
ROOF_GAP = .014
A_PILLAR_FROM = 372                    # column where the front edge of the front window meets the line
# Horizontal shift of the front window's top-left outline against roof_line: the photo A-pillar edge
# leans forward at the top more than the body edge profile does.
FRONT_SHIFT = [[372, 9], [380, 5], [387, 3], [397, 0], [533, 0]]
LIFT = .003                            # glass above the paint, in meters
START = .05                            # a panel starts this far outside the body before the cast
SIDE_BORDER, TOP_BORDER = .014, .03    # width of the black strip, in meters
SCREEN_COWL_SHIFT = .012               # the windscreen side edge moves forward (m) near the cowl, to the photo A-pillar
# Lower line of the side windows: cubic through the photo beltline (dark seal to paint gradient).
BELT = (-5.13384663e-07, 9.21583195e-04, -5.77153833e-01, 4.12623711e+02)


def belt_y(px):
    return ((BELT[0] * px + BELT[1]) * px + BELT[2]) * px + BELT[3]


def front_shift(px):
    for (a, da), (b, db) in zip(FRONT_SHIFT, FRONT_SHIFT[1:]):
        if px <= b:
            return da + (db - da) * (px - a) / (b - a)
    return 0.0


def belt_points(x0, x1, step=5):
    """Points along the beltline from x0 to x1, both ends included."""
    sign = 1 if x1 >= x0 else -1
    xs = list(range(x0, x1, sign * step)) + [x1]
    return [[x, belt_y(x)] for x in xs]


def smoothstep(v, a, b):
    t = min(1, max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def material(name, color, roughness, alpha=1.0, metallic=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.diffuse_color = (*color, alpha)
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Alpha"].default_value = alpha
    return mat


def smooth_run(points, steps=12):
    """Catmull-Rom curve through the points, as smoothRun() in details.js."""
    p = [[2 * points[0][0] - points[1][0], 2 * points[0][1] - points[1][1]], *points,
         [2 * points[-1][0] - points[-2][0], 2 * points[-1][1] - points[-2][1]]]
    out = [list(points[0])]
    for i in range(1, len(p) - 2):
        for k in range(1, steps + 1):
            t = k / steps
            t2, t3 = t * t, t * t * t
            out.append([.5 * (2 * p[i][j] + (p[i + 1][j] - p[i - 1][j]) * t
                              + (2 * p[i - 1][j] - 5 * p[i][j] + 4 * p[i + 1][j] - p[i + 2][j]) * t2
                              + (3 * p[i][j] - p[i - 1][j] - 3 * p[i + 1][j] + p[i + 2][j]) * t3)
                        for j in (0, 1)])
    return out


def resample(polygon, count):
    """The closed polygon as `count` points at equal steps along its length."""
    pts = [Vector(p) for p in polygon]
    edges = [(pts[i], pts[(i + 1) % len(pts)]) for i in range(len(pts))]
    total = sum((b - a).length for a, b in edges)
    out, walked, i = [], 0.0, 0
    for k in range(count):
        want = total * k / count
        while walked + (edges[i][1] - edges[i][0]).length < want:
            walked += (edges[i][1] - edges[i][0]).length
            i += 1
        a, b = edges[i]
        out.append(a + (b - a) * ((want - walked) / ((b - a).length or 1)))
    return out


def area(polygon):
    return sum(polygon[i - 1][0] * polygon[i][1] - polygon[i][0] * polygon[i - 1][1]
               for i in range(len(polygon))) / 2


def inset(polygon, d):
    """Move each point of a convex polygon inwards by d along the mean of its edge normals."""
    sign = 1 if area(polygon) > 0 else -1
    out = []
    n = len(polygon)
    for i in range(n):
        a, b, c = Vector(polygon[i - 1]), Vector(polygon[i]), Vector(polygon[(i + 1) % n])
        normals = []
        for e in (b - a, c - b):
            e = e.normalized()
            normals.append(Vector((-e.y, e.x)) * sign)
        m = (normals[0] + normals[1])
        m = m.normalized() if m.length > 1e-9 else normals[0]
        cos = max(.4, m.dot(normals[0]))
        out.append(b + m * (d / cos))
    return out


def inside(polygon, x, y):
    hit = False
    n = len(polygon)
    for i in range(n):
        (ax, ay), (bx, by) = polygon[i - 1], polygon[i]
        if (ay > y) != (by > y) and x < ax + (bx - ax) * (y - ay) / (by - ay):
            hit = not hit
    return hit


def span(polygon, a):
    """Lowest and highest b where the line at a crosses a convex polygon of (a, b) points."""
    hits = []
    for i in range(len(polygon)):
        (a0, b0), (a1, b1) = polygon[i - 1], polygon[i]
        if (a0 - a) * (a1 - a) <= 0 and a0 != a1:
            hits.append(b0 + (b1 - b0) * (a - a0) / (a1 - a0))
    return (min(hits), max(hits)) if hits else None


def wrapped(name, bm, mats, axis, direction, target, lift):
    """Turn a bmesh into an object that a Shrinkwrap lays on the body, with the body normals."""
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for mat in mats:
        mesh.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    wrap = obj.modifiers.new("on_body", "SHRINKWRAP")
    wrap.wrap_method = "PROJECT"
    wrap.target = target
    wrap.use_project_y = axis == "Y"
    wrap.use_project_z = axis == "Z"
    # Each panel starts outside the body and is cast towards it, so the offset keeps it outside.
    wrap.use_negative_direction = direction < 0
    wrap.use_positive_direction = direction > 0
    wrap.offset = lift
    # Normals of the body under the panel: the panel reflects light as one smooth sheet.
    normals = obj.modifiers.new("body_normals", "DATA_TRANSFER")
    normals.object = target
    normals.use_loop_data = True
    normals.data_types_loops = {"CUSTOM_NORMAL"}
    normals.loop_mapping = "POLYINTERP_NEAREST"
    return obj


def panel(name, outline, border, to_3d, axis, direction, target, trim, glass, columns=90, rows=40, across=1):
    """Build a window from a convex outline in a plane and wrap it onto the body.

    The window is two objects: a black strip along the outline and a sheet of glass. The
    glass reaches half way under the strip, so no gap shows between them. With glass=None
    the sheet is black too (the B-pillar).

    outline: points (a, b) in the plane; border: width of the strip in plane units;
    to_3d(a, b) gives the Blender position of a plane point outside the body;
    axis: "Y" for the flanks, "Z" for the top; direction: the sign of the cast along the axis.
    across: rows of the strip across its width. 1 is a flat strip between its edges; the top
    panels need more, as the strip spans the rounded A-pillar and a flat strip there cut through
    the glass along the pillar.
    """
    outer = resample(outline, 200)
    inner = inset(outer, border)
    n = len(outer)
    loops = [[outer[i] * (1 - j / across) + inner[i] * (j / across) for i in range(n)]
             for j in range(across + 1)]
    bm = bmesh.new()
    rings = [[bm.verts.new(to_3d(p.x, p.y)) for p in loop] for loop in loops]
    for j in range(across):
        for i in range(n):
            bm.faces.new((rings[j][i], rings[j][(i + 1) % n],
                          rings[j + 1][(i + 1) % n], rings[j + 1][i]))
    strip = wrapped(f"{name}_seal", bm, [trim], axis, direction, target, LIFT + .0008)

    sheet = [(p.x, p.y) for p in inset(outer, border / 2)]
    a_min, a_max = min(p[0] for p in sheet), max(p[0] for p in sheet)
    bm = bmesh.new()
    grid = []
    for i in range(columns + 1):
        a = a_min + (a_max - a_min) * (.0005 + .999 * i / columns)
        low, high = span(sheet, a)
        grid.append([bm.verts.new(to_3d(a, low + (high - low) * j / rows)) for j in range(rows + 1)])
    for i in range(columns):
        for j in range(rows):
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    pane = wrapped(name, bm, [glass or trim], axis, direction, target, LIFT)
    return [strip, pane]


def top_outlines(car):
    """Windscreen and rear glass outlines in top view: (x, z) in meters."""
    to_x = car.to_x

    def top_outline(px_from, px_to, width, bow_from, bow_to, steps=40):
        right = []
        for i in range(steps + 1):
            px = px_from + (px_to - px_from) * i / steps
            right.append((to_x(px) - SCREEN_COWL_SHIFT * (1 - smoothstep(px, 385, 415)), width(px)))
        left = [(x, -z) for x, z in reversed(right)]
        front_edge = [(to_x(px_from) - bow_from * (1 - (2 * k / 20 - 1) ** 2), -right[0][1] + 2 * right[0][1] * k / 20)
                      for k in range(1, 20)]
        back_edge = [(to_x(px_to) - bow_to * (1 - (2 * k / 20 - 1) ** 2), right[-1][1] - 2 * right[-1][1] * k / 20)
                     for k in range(1, 20)]
        return round_corners(front_edge + right + back_edge + left, .045)

    def screen_width(px):
        _, _, _, edge = car.section(px)
        return car.half_width(px, edge) - PILLAR

    def rear_width(px):
        _, _, _, edge = car.section(px)
        u = (px - REAR_FROM) / (REAR_TO - REAR_FROM)
        return min(car.half_width(px, edge) - PILLAR, .56 + .135 * u)

    screen = top_outline(SCREEN_FROM, SCREEN_TO, screen_width, -.03, -.015)
    back = top_outline(REAR_FROM + 3, REAR_TO - 2, rear_width, .012, -.02)
    return screen, back


def add_windows(body, car):
    """Add the glass panels and darken the body under them. Returns the new objects."""
    trim = material("trim", (.015, .016, .018), .35)
    glass = material("glass", (.03, .045, .05), .03, alpha=.35)
    cabin = material("interior", (.02, .021, .023), .8)
    body.data.materials.append(cabin)
    cabin_index = len(body.data.materials) - 1
    to_x, to_y, scale = car.to_x, car.to_y, car.SIDE["scale"]

    # Side windows and the B-pillar, in side-photo pixels, kept under the roof edge.
    def roof_line(px):
        return car.SIDE["ground"] - (car.section(px)[3] - ROOF_GAP) * scale

    def under_roof(outline):
        return [[px, max(py, roof_line(px))] for px, py in outline]
    top_to = FRONT_WINDOW[5][0]
    front = ([[FRONT_WINDOW[0][0], belt_y(FRONT_WINDOW[0][0])]]
             + [[px + front_shift(px), roof_line(px)] for px in range(A_PILLAR_FROM, top_to, 3)]
             + [[top_to, roof_line(top_to)]]
             + belt_points(FRONT_WINDOW[6][0], FRONT_WINDOW[0][0]))
    rear = under_roof(smooth_run(REAR_WINDOW[:6]) + belt_points(690, 551))
    b_pillar = under_roof(B_PILLAR[:2] + belt_points(551, 521))
    side_border = SIDE_BORDER * scale
    side_dark = [inset(resample(p, 160), side_border / 2) for p in (front, rear)]
    side_dark = [[(v.x, v.y) for v in p] for p in side_dark]

    screen, back = top_outlines(car)
    top_dark = [[(v.x, v.y) for v in inset(resample(p, 160), TOP_BORDER / 2)] for p in (screen, back)]
    top_ranges = [(SCREEN_FROM, SCREEN_TO, .8), (REAR_FROM, REAR_TO, .95)]

    # Darken the body faces under the glass.
    mesh = body.data
    count = 0
    for poly in mesh.polygons:
        c, nrm = poly.center, poly.normal
        x, y, z = c.x, c.z, -c.y          # back to model coordinates
        px, py = x * scale + car.SIDE["cx"], car.SIDE["ground"] - y * scale
        dark = False
        if abs(nrm.y) > .35:
            dark = any(inside(p, px, py) for p in side_dark)
        if not dark and nrm.z > .15:
            for p, (a, b, low) in zip(top_dark, top_ranges):
                if a - 5 <= px <= b + 5 and y > low and inside(p, x, z):
                    dark = True
        if dark:
            poly.material_index = cabin_index
            count += 1
    print(f"glass: {count} body faces under the windows")

    objects = []
    for side in (1, -1):
        def side_point(px, py, side=side):
            x, y = to_x(px), to_y(py)
            return car.blender_co(x, y, side * (car.half_width(px, y) + START))
        for name, outline in (("front_window", front), ("rear_window", rear)):
            objects += panel(f"{name}_{'right' if side > 0 else 'left'}", outline, side_border,
                             side_point, "Y", side, body, trim, glass)
        objects += panel(f"b_pillar_{'right' if side > 0 else 'left'}", b_pillar, 1, side_point, "Y",
                         side, body, trim, None)

    def top_point(x, z):
        px = x * scale + car.SIDE["cx"]
        return car.blender_co(x, car.crown_y(px, z) + START, z)
    objects += panel("windscreen", screen, TOP_BORDER, top_point, "Z", -1, body, trim, glass, across=4)
    objects += panel("rear_glass", back, TOP_BORDER, top_point, "Z", -1, body, trim, glass, across=4)
    return objects


def round_corners(polygon, radius, steps=6):
    """Replace each sharp corner of a closed polygon by an arc of about `radius`."""
    out = []
    n = len(polygon)
    for i in range(n):
        a, b, c = Vector(polygon[i - 1]), Vector(polygon[i]), Vector(polygon[(i + 1) % n])
        u, v = (a - b), (c - b)
        if u.length < 1e-9 or v.length < 1e-9:
            continue
        angle = u.angle(v)
        if angle > math.radians(150):
            out.append(b)
            continue
        cut = min(radius / math.tan(angle / 2), u.length * .45, v.length * .45)
        p0, p1 = b + u.normalized() * cut, b + v.normalized() * cut
        for k in range(steps + 1):
            t = k / steps
            out.append(p0 * (1 - t) ** 2 + b * 2 * t * (1 - t) + p1 * t * t)
    return [(p.x, p.y) for p in out]
