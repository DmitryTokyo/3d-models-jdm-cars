"""Front lamps and grille of the Cresta: cut openings and separate parts on the nose.

body.py calls add_front_parts() after the glass and seams are cast on the closed body.
Shapes are given in front-photo pixels of cresta-6 (left half, mirrored) and, for the corner
that wraps onto the wing, in side-photo columns of cresta-9. Heights use the front calibration
fixed on the side photo: row 279 is 0.728 m, row 337 is 0.598 m.
The body surface is sampled with rays: from the front along +x for the front face, and a fan
of rays pivoted at (x of side-photo column 187, y, 0) for the corner. Lamp geometry is built
on the +z side and mirrored to -z; the grille is built across both sides.
"""
import math
import time

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# Front photo calibration (cresta-6): row 279 is 0.728 m, row 337 is 0.598 m.
FRONT_CX, FRONT_SCALE = 500, 446
ROW_TOP, Y_TOP = 279, .728
ROW_BOT, Y_BOT = 337, .598
# Side photo calibration (cresta-9-side).
SIDE_CX, SIDE_SCALE = 503, 199
PIVOT_PX = 187
PIVOT_X = (PIVOT_PX - SIDE_CX) / SIDE_SCALE
# Depth of the openings and the outside skin of the cutters.
LAMP_DEPTH = .11
GRILLE_DEPTH = .02
CUT_OUT = .012
# The nose surface is a graph x(y, z): cut straight in along +x so the cavity walls stay
# behind their opening outline (an oblique cut let the deep lamp cavity drift into the grille).
CUT_INSIDE = Vector((1.0, 0.0, 0.0))

# Outlines in front-photo pixels (left half of the photo, fx < 500), as in ../threejs/front4.js.
LAMP_WIDE = [[110, 282], [160, 279], [332, 284], [323, 340], [170, 339], [113.5, 337]]
AMBER = [[111, 287], [127.5, 287], [127.5, 332], [114.3, 332]]
GRILLE = [[333, 284], [667, 284], [676, 330], [673, 332], [662, 335], [338, 335], [327, 332], [324, 330]]


def rounded(outline, corners):
    """Rounds corners of an outline (front4.js rounded)."""
    out = []
    for i, c in enumerate(outline):
        if i not in corners:
            out.append(list(c))
            continue
        p, n = outline[(i - 1) % len(outline)], outline[(i + 1) % len(outline)]
        tp, tn = corners[i]
        a = [c[0] + (p[0] - c[0]) * tp, c[1] + (p[1] - c[1]) * tp]
        b = [c[0] + (n[0] - c[0]) * tn, c[1] + (n[1] - c[1]) * tn]
        for k in range(9):
            t = k / 8
            u = 1 - t
            out.append([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
                        u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]])
    return out


LAMP_OUTLINE = rounded(LAMP_WIDE, {0: [.2, .1], 5: [.12, .2]})
AMBER_OUTLINE = rounded(AMBER, {0: [.2, .25], 1: [.2, .08], 2: [.08, .2], 3: [.25, .2]})


def height(fy):
    """Height in metres of a front-photo row."""
    return Y_TOP + (ROW_TOP - fy) * (Y_TOP - Y_BOT) / (ROW_BOT - ROW_TOP)


def end_column(fy):
    """Side-photo column where the corner lamp ends at a front-photo row."""
    return 94.0 + (85.0 - 94.0) * (fy - ROW_TOP) / (ROW_BOT - ROW_TOP)


def smoothstep(v, a, b):
    t = min(1, max(0, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def material(name, color, roughness, metallic=0.0, alpha=1.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*color, alpha)
    shader = mat.node_tree.nodes.get("Principled BSDF")
    if shader:
        shader.inputs["Base Color"].default_value = (*color, 1)
        shader.inputs["Roughness"].default_value = roughness
        shader.inputs["Metallic"].default_value = metallic
        shader.inputs["Alpha"].default_value = alpha
    return mat


class Surface:
    """Ray-cast access to the closed body surface in model coordinates (x, y, z)."""

    def __init__(self, body):
        mesh = body.data
        verts = [tuple(v.co) for v in mesh.vertices]
        polys = [tuple(p.vertices) for p in mesh.polygons]
        self.bvh = BVHTree.FromPolygons(verts, polys, all_triangles=False)
        self._phi_front = {}
        self._phi_side = {}
        self._end = {}

    def cast(self, origin, direction):
        """Ray from origin along direction in model coordinates; returns (point, outward normal)."""
        o = Vector((origin[0], -origin[2], origin[1]))
        d = Vector((direction[0], -direction[2], direction[1])).normalized()
        loc, nrm, _index, _dist = self.bvh.ray_cast(o, d)
        if loc is None:
            return None
        if nrm.dot(d) > 0:
            nrm = -nrm
        p = Vector((loc.x, loc.z, -loc.y))
        n = Vector((nrm.x, nrm.z, -nrm.y)).normalized()
        return p, n

    def front(self, fx, fy):
        """Point on the front face at a front-photo pixel (model column fx, signed z < 0 for fx < 500)."""
        z = (fx - FRONT_CX) / FRONT_SCALE
        return self.cast((-5.0, height(fy), z), (1.0, 0.0, 0.0))

    def front_pos(self, fx, fy):
        """Point on the front face at a left-half photo pixel, on the +z (mirrored) side."""
        z = (FRONT_CX - fx) / FRONT_SCALE
        return self.cast((-5.0, height(fy), z), (1.0, 0.0, 0.0))

    def fan(self, phi, y):
        """Ray from outside toward (x of side column 187, y, 0) at an angle phi from the front (z > 0)."""
        r = 5.0
        origin = (PIVOT_X - r * math.cos(phi), y, r * math.sin(phi))
        direction = (math.cos(phi), 0.0, -math.sin(phi))
        return self.cast(origin, direction)

    def phi_front(self, fx, fy):
        """Angle of the fan ray that hits the +z surface at left-half photo column fx and row fy."""
        key = (round(fx, 3), round(fy, 3))
        if key not in self._phi_front:
            y = height(fy)
            want = (FRONT_CX - fx) / FRONT_SCALE
            lo, hi = 0.0, math.radians(75)
            for _ in range(26):
                mid = (lo + hi) / 2
                hit = self.fan(mid, y)
                if hit is not None and hit[0].z < want:
                    lo = mid
                else:
                    hi = mid
            self._phi_front[key] = (lo + hi) / 2
        return self._phi_front[key]

    def phi_side(self, px, fy):
        """Angle of the fan ray that hits the +z surface at side-photo column px and row fy."""
        key = (round(px, 3), round(fy, 3))
        if key not in self._phi_side:
            y = height(fy)
            want = (px - SIDE_CX) / SIDE_SCALE
            lo, hi = 0.0, math.radians(75)
            for _ in range(26):
                mid = (lo + hi) / 2
                hit = self.fan(mid, y)
                if hit is not None and hit[0].x < want:
                    lo = mid
                else:
                    hi = mid
            self._phi_side[key] = (lo + hi) / 2
        return self._phi_side[key]

    def phi_end(self, fy):
        """Fan angle of the corner-lamp outer end edge (side columns 94 top, 85 bottom)."""
        key = round(fy, 3)
        if key not in self._end:
            self._end[key] = self.phi_side(end_column(fy), fy)
        return self._end[key]

    def end_fx(self, fy):
        """Front-photo column where the corner-lamp end edge lies at row fy."""
        phi = self.phi_end(fy)
        hit = self.fan(phi, height(fy))
        return FRONT_CX - hit[0].z * FRONT_SCALE

    def photo_chart(self, fx, fy):
        """Chart point (phi, fy) of a left-half front-photo pixel: clamps beyond the lamp end to it."""
        if fx >= self.end_fx(fy):
            return self.phi_front(fx, fy), fy
        return self.phi_end(fy), fy

    def chart(self, phi, fy, lift=0.0):
        """Point and normal of the +z surface at chart (phi, fy), lifted along the outward normal."""
        hit = self.fan(phi, height(fy))
        if hit is None:
            raise RuntimeError(f"front_parts: no surface at phi={math.degrees(phi):.1f} row={fy:.1f}")
        p, n = hit
        return p + n * lift, n

    def column_at(self, phi, fy):
        """Front-photo column where the chart point (phi, fy) projects along +x."""
        hit = self.fan(phi, height(fy))
        if hit is None:
            raise RuntimeError(f"front_parts: no surface at phi={math.degrees(phi):.1f} row={fy:.1f}")
        return FRONT_CX - hit[0].z * FRONT_SCALE


def polygon_span(polygon, a):
    """Lowest and highest b where the vertical line at a crosses a polygon of (a, b) points."""
    hits = []
    n = len(polygon)
    for i in range(n):
        (a0, b0), (a1, b1) = polygon[i - 1], polygon[i]
        if (a0 - a) * (a1 - a) <= 0 and abs(a0 - a1) > 1e-12:
            hits.append(b0 + (b1 - b0) * (a - a0) / (a1 - a0))
    return (min(hits), max(hits)) if hits else None


def span_grid(outline, nu, nv, point, margin=.001):
    """Grid over a 2D outline: span_grid[i][j] = (point, normal) from point(a, b).

    outline is a list of (a, b) points; columns run from min a to max a, rows from the low
    to the high outline edge at that column.
    """
    lo = min(p[0] for p in outline)
    hi = max(p[0] for p in outline)
    grid = []
    for i in range(nu + 1):
        a = lo + (hi - lo) * (margin + (1 - 2 * margin) * i / nu)
        span = polygon_span(outline, a)
        if span is None:
            raise RuntimeError(f"front_parts: outline has no span at {a:.3f}")
        low, high = span
        column = []
        for j in range(nv + 1):
            b = low + (high - low) * j / nv
            column.append(point(a, b))
        grid.append(column)
    return grid


def cutter_shell(grid, depth, out=CUT_OUT, direction=None):
    """Closed solid over a surface grid: outer cap, inner cap and side walls.

    direction: inward vector for a straight extrusion; without it the caps follow the normals.
    """
    rows, cols = len(grid), len(grid[0])
    verts = []
    for outer in (True, False):
        for column in grid:
            for p, n in column:
                if direction is None:
                    verts.append(p + n * (out if outer else -depth))
                else:
                    verts.append(p - direction * out if outer else p + direction * depth)
    def vid(layer, i, j):
        return layer * rows * cols + i * cols + j
    faces = []
    for i in range(rows - 1):
        for j in range(cols - 1):
            faces.append((vid(0, i, j), vid(0, i + 1, j), vid(0, i + 1, j + 1), vid(0, i, j + 1)))
            faces.append((vid(1, i, j + 1), vid(1, i + 1, j + 1), vid(1, i + 1, j), vid(1, i, j)))
    ring = ([(i, 0) for i in range(rows - 1)] + [(rows - 1, j) for j in range(cols - 1)]
            + [(i, cols - 1) for i in range(rows - 1, 0, -1)] + [(0, j) for j in range(cols - 1, 0, -1)])
    for k in range(len(ring)):
        (i0, j0), (i1, j1) = ring[k], ring[(k + 1) % len(ring)]
        faces.append((vid(0, i0, j0), vid(0, i1, j1), vid(1, i1, j1), vid(1, i0, j0)))
    return verts, faces


def mirror_z(verts):
    return [(x, y, -z) for x, y, z in verts]


def patch_data(outline, nu, nv, point, lift, uv_fn=None, margin=.001):
    """Grid surface over an outline: verts, faces, optional uvs per vertex.

    point(a, b) returns (point, normal); lift is a number or a function of (u, v).
    uv_fn(point, a, b) gives the uv of a grid vertex.
    """
    lo = min(p[0] for p in outline)
    hi = max(p[0] for p in outline)
    verts = []
    uvs = []
    for i in range(nu + 1):
        a = lo + (hi - lo) * (margin + (1 - 2 * margin) * i / nu)
        span = polygon_span(outline, a)
        if span is None:
            raise RuntimeError(f"front_parts: outline has no span at {a:.3f}")
        low, high = span
        for j in range(nv + 1):
            b = low + (high - low) * j / nv
            p, n = point(a, b)
            lf = lift(i / nu, j / nv) if callable(lift) else lift
            q = p + n * lf
            verts.append(q)
            if uv_fn is not None:
                uvs.append(uv_fn(q, a, b))
    faces = []
    cols = nv + 1
    for i in range(nu):
        for j in range(nv):
            faces.append((i * cols + j, i * cols + j + 1, (i + 1) * cols + j + 1, (i + 1) * cols + j))
    return verts, faces, (uvs if uv_fn is not None else None)


BOWL_RIM = .0003    # rim depth behind the skin along +x, at the opening outline
BOWL_MARGIN = .08   # photo pixels the bowl stops inside the outline (frame and lens cover it)
BOWL_ROWS = 120     # horizontal row samples across the whole lamp opening
BOWL_FADE = 5.0     # columns over which a bowl rolls down to the rim at an outline edge
FY_TOP, FY_BOT = 279.0, 340.0   # vertical extent of the lamp opening in photo rows

# Split columns of the lamp in front-photo pixels: corner lamp | main reflector | square unit.
FX_DIV = 170.5
FX_JOIN = 280.0


def main_reflector_shape(a, b):
    """Depth share of the main headlamp trough (a across, b down; -1..1)."""
    ox = max(0.0, -a - .1) / .9
    oy = max(0.0, -b - .2) / .8
    curve = math.sqrt(max(0.0, 1.0 - ox * ox - oy * oy))
    top = math.sqrt(max(0.0, 1.0 - (max(0.0, b - .85) / .15) ** 2))
    return curve * top * (1.0 - .55 * smooth01(-.2, 1.0, a))


def projected_outline(surface, chart, nu=150, nv=8):
    """Opening of the lamp cut projected along +x into front-photo columns (fx, fy).

    The cutter is the chart grid of span_grid(chart, 150, 8) swept along +x; its border
    ring seen from the front is the polygon here (linear projection of the same points).
    """
    lo = min(p for p, _f in chart)
    hi = max(p for p, _f in chart)
    margin = .001
    cols = []
    for i in range(nu + 1):
        phi = lo + (hi - lo) * (margin + (1 - 2 * margin) * i / nu)
        low, high = polygon_span(chart, phi)
        cols.append((phi, low, high))
    pts = [(phi, low) for phi, low, _high in cols]
    phi, low, high = cols[-1]
    pts += [(phi, low + (high - low) * j / nv) for j in range(1, nv + 1)]
    pts += [(phi, high) for phi, _low, high in reversed(cols[:-1])]
    phi, low, high = cols[0]
    pts += [(phi, low + (high - low) * j / nv) for j in range(nv - 1, 0, -1)]
    return [(surface.column_at(phi, fy), fy) for phi, fy in pts]


def simplify_closed(points, tol=.012):
    """Remove vertices of a closed polyline while the outline stays within tol pixels."""
    pts = list(points)
    i = 0
    while i < len(pts) and len(pts) > 4:
        ax, ay = pts[i - 1]
        bx, by = pts[i]
        cx, cy = pts[(i + 1) % len(pts)]
        dx, dy = cx - ax, cy - ay
        l2 = dx * dx + dy * dy
        t = 0.0 if l2 < 1e-18 else min(1.0, max(0.0, ((bx - ax) * dx + (by - ay) * dy) / l2))
        if math.hypot(bx - (ax + t * dx), by - (ay + t * dy)) <= tol:
            pts.pop(i)
        else:
            i += 1
    return pts


def row_span(polygon, fy):
    """Leftmost and rightmost x where the horizontal line at fy crosses a polygon."""
    hits = []
    n = len(polygon)
    for i in range(n):
        (x0, y0), (x1, y1) = polygon[i - 1], polygon[i]
        if (y0 - fy) * (y1 - fy) <= 0 and abs(y0 - y1) > 1e-12:
            hits.append(x0 + (x1 - x0) * (fy - y0) / (y1 - y0))
    return (min(hits), max(hits)) if hits else None


def grid_faces(nu, nv):
    faces = []
    cols = nu + 1
    for j in range(nv):
        for i in range(nu):
            faces.append((j * cols + i, j * cols + i + 1, (j + 1) * cols + i + 1, (j + 1) * cols + i))
    return faces


def resample_closed(poly, count, wa=0.9, wb=0.00224):
    """Closed polyline resampled at equal weighted lengths (a in radians, b in pixels)."""
    n = len(poly)
    seg = []
    total = 0.0
    for i in range(n):
        a0, b0 = poly[i]
        a1, b1 = poly[(i + 1) % n]
        length = math.hypot((a1 - a0) * wa, (b1 - b0) * wb)
        seg.append(length)
        total += length
    out = []
    for k in range(count):
        want = total * k / count
        walked = 0.0
        i = 0
        while i < n - 1 and walked + seg[i] < want:
            walked += seg[i]
            i += 1
        a0, b0 = poly[i]
        a1, b1 = poly[(i + 1) % n]
        t = (want - walked) / (seg[i] or 1)
        out.append((a0 + (a1 - a0) * t, b0 + (b1 - b0) * t))
    return out


def resample_line(points, count):
    """Open polyline resampled at equal lengths in (a, b) pixel-like units."""
    seg = [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(points, points[1:])]
    total = sum(seg)
    out = []
    for k in range(count):
        want = total * k / (count - 1)
        walked = 0.0
        i = 0
        while i < len(seg) - 1 and walked + seg[i] < want:
            walked += seg[i]
            i += 1
        t = (want - walked) / (seg[i] or 1) if seg else 0.0
        a, b = points[i], points[i + 1]
        out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def tube_data(centers, normals, radius, sides=8, closed=False):
    """Round tube along centers with the surface normal as the ring reference."""
    n = len(centers)
    verts = []
    for i in range(n):
        if closed:
            t = centers[(i + 1) % n] - centers[i - 1]
        else:
            t = centers[min(n - 1, i + 1)] - centers[max(0, i - 1)]
        t.normalize()
        no = normals[i] - t * normals[i].dot(t)
        if no.length < 1e-6:
            no = Vector((0.0, 0.0, 1.0)) - t * t.z
        no.normalize()
        nb = t.cross(no)
        for k in range(sides):
            th = 2 * math.pi * k / sides
            verts.append(centers[i] + no * (radius * math.cos(th)) + nb * (radius * math.sin(th)))
    faces = []
    rings = n if closed else n - 1
    for i in range(rings):
        i2 = (i + 1) % n
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((i * sides + k, i * sides + k2, i2 * sides + k2, i2 * sides + k))
    if not closed:
        for end, sign in ((0, -1), (n - 1, 1)):
            c = len(verts)
            verts.append(centers[end])
            ring = end * sides
            for k in range(sides):
                k2 = (k + 1) % sides
                faces.append((c, ring + k, ring + k2) if sign < 0 else (c, ring + k2, ring + k))
    return verts, faces


def add_mesh_shell(bm, verts, faces, mat_index=0):
    """Add a closed shell to a bmesh, oriented so its signed volume is positive."""
    before = bm.calc_volume(signed=True)
    new_verts = [bm.verts.new((x, -z, y)) for x, y, z in verts]
    new_faces = []
    for f in faces:
        try:
            face = bm.faces.new([new_verts[i] for i in f])
            face.material_index = mat_index
            new_faces.append(face)
        except ValueError:
            pass
    bm.normal_update()
    if bm.calc_volume(signed=True) - before < 0:
        bmesh.ops.reverse_faces(bm, faces=new_faces)
    return new_faces


def merge_material_slots(mesh):
    """Merge material slots that share a material (glass adds a second 'interior' slot)."""
    seen = {}
    keep = []
    remap = {}
    for i, mat in enumerate(mesh.materials):
        key = mat.name if mat else None
        if key in seen:
            remap[i] = seen[key]
        else:
            seen[key] = len(keep)
            keep.append(mat)
    if remap:
        old = [p.material_index for p in mesh.polygons]
        mesh.materials.clear()
        for mat in keep:
            mesh.materials.append(mat)
        for poly, index in zip(mesh.polygons, old):
            poly.material_index = remap.get(index, index)


def merge_meshes(pieces):
    """Concatenate (verts, faces) pairs into one mesh."""
    verts = []
    faces = []
    for v, f in pieces:
        off = len(verts)
        verts.extend(v)
        faces.extend(tuple(i + off for i in face) for face in f)
    return verts, faces


def strip_patch(surface, fx0, fx1, rows, nu=36):
    """Grid across photo columns fx0..fx1; rows is a list of (fy, lift) across the strip."""
    verts = []
    for i in range(nu + 1):
        fx = fx0 + (fx1 - fx0) * i / nu
        for fy, lift in rows:
            p, n = surface.front(fx, fy)
            verts.append(p + n * lift)
    faces = []
    cols = len(rows)
    for i in range(nu):
        for j in range(cols - 1):
            faces.append((i * cols + j, i * cols + j + 1, (i + 1) * cols + j + 1, (i + 1) * cols + j))
    return verts, faces


def grille_data(surface):
    """Grille across the nose in front-photo pixels: slats, posts, chrome frame, plaque, badge."""
    parts = []
    slat_front, slat_back = -.004, -.018

    def side_at(fy):
        return 337.0 - (fy - 284.0) * 9.0 / 46.0

    # Five slats in each half, 4 rows high each; the plaque hides the middle.
    slat_pieces = []
    for fy in [297.5, 306.0, 314.5, 323.0, 331.5]:
        top, low = fy - 2.0, fy + 2.0
        for fx0, fx1 in ((side_at(fy), 488.0), (516.0, 1000.0 - side_at(fy))):
            slat_pieces.append(strip_patch(surface, fx0, fx1, [(top, slat_front), (low, slat_front)]))
            slat_pieces.append(strip_patch(surface, fx0, fx1, [(top, slat_back), (top, slat_front)]))
            slat_pieces.append(strip_patch(surface, fx0, fx1, [(low, slat_back), (low, slat_front)]))
            # End faces.
            for fx in (fx0, fx1):
                p0, n0 = surface.front(fx, top)
                p1, n1 = surface.front(fx, low)
                quad = [p0 + n0 * slat_front, p1 + n1 * slat_front, p1 + n1 * slat_back, p0 + n0 * slat_back]
                slat_pieces.append((quad, [(0, 1, 2, 3)]))
    verts, faces = merge_meshes(slat_pieces)
    parts.append(("grille_slats", verts, faces, None, "grille_slat"))

    # Three thin posts in each half, leaning to the centre at the bottom, behind the slats.
    post_pieces = []
    for fx in [360.5, 407.5, 454.5]:
        for x in (fx, 1000.0 - fx):
            lean = 9.0 if x < 500.0 else -9.0
            centers, normals = [], []
            for i in range(37):
                t = i / 36.0
                p, n = surface.front(x + lean * t, 289.0 + (335.0 - 289.0) * t)
                centers.append(p + n * (-.012))
                normals.append(n)
            post_pieces.append(tube_data(centers, normals, .0017, sides=6, closed=False))
    verts, faces = merge_meshes(post_pieces)
    parts.append(("grille_posts", verts, faces, None, "grille_slat"))

    # Chrome frame round the whole opening, sitting on the paint edge.
    outline = resample_closed([(fx, fy) for fx, fy in GRILLE], 180, wa=1.0, wb=1.0)
    centers, normals = [], []
    for fx, fy in outline:
        p, n = surface.front(fx, fy)
        centers.append(p + n * .006)
        normals.append(n)
    verts, faces = tube_data(centers, normals, .0085, sides=10, closed=True)
    parts.append(("grille_frame", verts, faces, None, "grille_chrome"))

    # Black plaque under the badge, its dark border and the gold badge.
    plaque = [[490, 287], [514, 287], [514, 303], [511, 324], [506, 332], [498, 332], [493, 324], [490, 303]]
    verts, faces, _ = patch_data(plaque, 24, 10, surface.front, .003, None, margin=.004)
    parts.append(("grille_plaque", verts, faces, None, "grille_plaque"))
    outline = resample_closed(plaque, 96, wa=1.0, wb=1.0)
    centers, normals = [], []
    for fx, fy in outline:
        p, n = surface.front(fx, fy)
        centers.append(p + n * .005)
        normals.append(n)
    verts, faces = tube_data(centers, normals, .0025, sides=8, closed=True)
    parts.append(("grille_plaque_border", verts, faces, None, "front_frame"))

    badge = resample_closed([(495, 300), (502, 317), (509, 300)], 60, wa=1.0, wb=1.0)
    centers, normals = [], []
    for fx, fy in badge:
        p, n = surface.front(fx, fy)
        centers.append(p + n * .0075)
        normals.append(n)
    verts, faces = tube_data(centers, normals, .0045, sides=8, closed=True)
    parts.append(("grille_badge", verts, faces, None, "grille_gold"))
    return parts


def mesh_object(name, verts, faces, mat, smooth=True, uvs=None):
    """Mesh object from model-coordinate vertices; Blender stores (x, -z, y)."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x, -z, y) for x, y, z in verts], [], faces)
    mesh.update()
    mesh.materials.append(mat)
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                layer.data[li].uv = uvs[mesh.loops[li].vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mirror_data(verts, faces):
    """Mirror model vertices across z = 0 and keep outward winding."""
    return [(x, y, -z) for x, y, z in verts], [tuple(reversed(f)) for f in faces]


def smooth01(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def lamp_data(surface):
    """Geometry of one lamp on the +z side, from ../threejs/front4.js (amberInside variant)."""
    lamp_chart = [surface.photo_chart(fx, fy) for fx, fy in LAMP_OUTLINE]
    # The amber block keeps a visible width round the corner: the body corner is rounder than
    # the photo car, where the photo's vertical inner edge (fx = 127.5) shrinks the block to
    # nothing at the bottom. Hold its inner edge at least 1.4 degrees inside the side end edge.
    amber_chart = []
    for fx, fy in AMBER_OUTLINE:
        phi, row = surface.photo_chart(fx, fy)
        if fx > 120:
            phi = min(phi, surface.phi_end(fy) - math.radians(1.2))
        amber_chart.append((phi, row))
    parts = []

    # The bowls fill the whole opening up to the frame. All three pieces share horizontal rows
    # (uniform in the photo row fy, inset by BOWL_MARGIN at the top and bottom), so their edges
    # meet at the split columns without a gap. Each vertex is cast along +x to the skin and pushed
    # back along +x (the direction of the cut), staying inside the housing cavity everywhere.
    chart = [surface.photo_chart(fx, fy) for fx, fy in LAMP_OUTLINE]
    proj = simplify_closed(projected_outline(surface, chart))
    fy_lo = min(fy for _fx, fy in LAMP_OUTLINE) + BOWL_MARGIN
    fy_hi = max(fy for _fx, fy in LAMP_OUTLINE) - BOWL_MARGIN
    rows = [(j, fy_lo + (fy_hi - fy_lo) * j / BOWL_ROWS) for j in range(BOWL_ROWS + 1)]

    def corner_shape(a, b):
        return math.sqrt(max(0.0, 1.0 - a ** 4) * max(0.0, 1.0 - b * b))

    def outline_normal(fy, side):
        """Inward unit normal of the projected opening outline at row fy (left or right edge)."""
        idx = 0 if side == "left" else 1
        d = 0.25
        above, here, below = row_span(proj, fy - d), row_span(proj, fy), row_span(proj, fy + d)
        if above and below:
            slope = (below[idx] - above[idx]) / (2 * d)
        elif below and here:
            slope = (below[idx] - here[idx]) / d
        elif above and here:
            slope = (here[idx] - above[idx]) / d
        else:
            slope = 0.0
        nx, ny = (-1.0, slope) if side == "right" else (1.0, -slope)
        length = math.hypot(nx, ny)
        return nx / length, ny / length

    def make_bowl(row_list, bounds, nu, shape, depth, fade=0.0):
        verts = []
        for fy in row_list:
            b = 1.0 - 2.0 * (fy - FY_TOP) / (FY_BOT - FY_TOP)
            lo, hi, open_left, open_right = bounds(fy)
            left_off = outline_normal(fy, "left") if open_left else None
            right_off = outline_normal(fy, "right") if open_right else None
            for i in range(nu + 1):
                u = i / nu
                fx = lo + (hi - lo) * u
                fy_v = fy
                # Keep BOWL_MARGIN inside the opening outline along its own normal, so the
                # bowl meets the housing wall everywhere without a visible gap.
                if i == 0 and left_off:
                    fx += BOWL_MARGIN * left_off[0]
                    fy_v += BOWL_MARGIN * left_off[1]
                if i == nu and right_off:
                    fx += BOWL_MARGIN * right_off[0]
                    fy_v += BOWL_MARGIN * right_off[1]
                p, _n = surface.front_pos(fx, fy_v)
                share = shape(2.0 * u - 1.0, b)
                if open_left and fade:
                    share *= smoothstep(fx - lo, 0.0, fade)
                if open_right and fade:
                    share *= smoothstep(hi - fx, 0.0, fade)
                verts.append((p.x + BOWL_RIM + depth * share, p.y, p.z))
        return verts, grid_faces(nu, len(row_list) - 1)

    # Rows of the bowl grid: shared uniform rows plus every row where the projected outline
    # changes its slope (its vertices and where it crosses the two split columns), so the
    # bowl edge follows the cavity outline exactly and no gap to the housing shows.
    split_crossings = set()
    for i, (x0, y0) in enumerate(proj):
        x1, y1 = proj[(i + 1) % len(proj)]
        for xv in (FX_DIV, FX_JOIN):
            if (x0 - xv) * (x1 - xv) <= 0 and abs(x0 - x1) > 1e-12:
                t = (xv - x0) / (x1 - x0)
                if -1e-9 <= t <= 1 + 1e-9:
                    split_crossings.add(round(y0 + (y1 - y0) * t, 4))
    base_rows = {round(279.0 + (340.0 - 279.0) * k / BOWL_ROWS, 4) for k in range(BOWL_ROWS + 1)}
    key_rows = base_rows | {round(y, 4) for _x, y in proj} | split_crossings

    def piece_rows(bounds, min_width=.25):
        y0 = min(y for _x, y in proj)
        y1 = max(y for _x, y in proj)
        first = last = None
        steps = 2000
        for k in range(steps + 1):
            fy = y0 + (y1 - y0) * k / steps
            lo, hi, _ol, _or = bounds(fy)
            if hi - lo > min_width:
                if first is None:
                    first = fy
                last = fy
        rows = [fy for fy in key_rows if first - 1e-6 <= fy <= last + 1e-6]
        rows = [fy for fy in rows if bounds(fy)[1] - bounds(fy)[0] > 1e-5]
        rows = sorted(set(rows) | {round(first, 4), round(last, 4)})
        return rows

    # Corner bowl: outer outline edge to the divider column.
    def corner_bounds(fy):
        left, right = row_span(proj, fy)
        if right < FX_DIV:
            return left, right, True, True
        return left, FX_DIV, True, False
    corner_rows = piece_rows(corner_bounds)
    def corner_shape(a, b):
        return math.sqrt(max(0.0, 1.0 - a ** 4) * max(0.0, 1.0 - b * b))
    verts, faces = make_bowl(corner_rows, corner_bounds, 64, corner_shape, .048)
    parts.append(("front_corner_right", verts, faces, None, "front_corner"))

    # Main reflector: divider column to the square unit column, clipped by the outline.
    def main_bounds(fy):
        left, right = row_span(proj, fy)
        open_left = left > FX_DIV + 1e-9
        lo = left if open_left else FX_DIV
        open_right = right < FX_JOIN - 1e-9
        hi = right if open_right else FX_JOIN
        return lo, hi, open_left, open_right
    main_rows = piece_rows(main_bounds)
    def main_shape(a, b):
        return main_reflector_shape(a, b)
    verts, faces = make_bowl(main_rows, main_bounds, 128, main_shape, .080, BOWL_FADE)
    parts.append(("front_reflector_right", verts, faces, None, "front_reflector"))

    # Square unit: square unit column to the inner outline edge; its left edge matches the
    # main reflector's right edge (shared rows, same b, same shape value there).
    def square_bounds(fy):
        left, right = row_span(proj, fy)
        open_left = left > FX_JOIN + 1e-9
        lo = left if open_left else FX_JOIN
        return lo, right, open_left, True
    square_rows = piece_rows(square_bounds)
    def square_shape(a, b):
        return main_reflector_shape(1.0, b) * math.sqrt(max(0.0, 1.0 - max(0.0, a) ** 8))
    verts, faces = make_bowl(square_rows, square_bounds, 56, square_shape, .080, BOWL_FADE)
    parts.append(("front_square_right", verts, faces, None, "front_square"))

    # Amber block, wrapped on the corner with the diamond texture uvs (11 mm per facet).
    def amber_uv(q, a, b):
        return ((abs(q.z) + q.x) / .011, q.y / .011)
    verts, faces, uvs = patch_data(amber_chart, 45, 10, surface.chart, -.007, amber_uv, margin=.002)
    parts.append(("front_amber_right", verts, faces, uvs, "front_amber"))

    # Ribbed clear lens over the whole lamp, 4 mm above the body.
    def glass_uv(q, a, b):
        fx_eq = FRONT_CX - q.z * FRONT_SCALE
        return ((fx_eq - 110.0) / 222.0, 1.0 - (b - ROW_TOP) / 62.0)
    verts, faces, uvs = patch_data(lamp_chart, 160, 12, surface.chart, .004, glass_uv, margin=.001)
    parts.append(("front_glass_right", verts, faces, uvs, "front_glass"))

    # Thin dark frame round the lens and the silver divider between corner lamp and main lamp.
    outline = resample_closed(lamp_chart, 180)
    centers, normals = [], []
    for phi, fy in outline:
        q, n = surface.chart(phi, fy, .0045)
        centers.append(q)
        normals.append(n)
    verts, faces = tube_data(centers, normals, .003, sides=8, closed=True)
    parts.append(("front_frame_right", verts, faces, None, "front_frame"))

    path = [(170.0 + (171.0 - 170.0) * t, 280.0 + (339.0 - 280.0) * t) for t in (i / 44 for i in range(45))]
    centers, normals = [], []
    for fx, fy in path:
        phi, row = surface.photo_chart(fx, fy)
        q, n = surface.chart(phi, row, .006)
        centers.append(q)
        normals.append(n)
    verts, faces = tube_data(centers, normals, .002, sides=8, closed=False)
    parts.append(("front_divider_right", verts, faces, None, "front_silver"))
    return parts


def add_front_parts(body, car):
    """Cut the lamp and grille openings into the body, build the parts; returns new objects."""
    t0 = time.time()
    scene = bpy.context.scene
    surface = Surface(body)
    print(f"front_parts: surface {time.time() - t0:.1f}s")
    mats = {
        "front_housing": material("front_housing", (.55, .58, .6), .42, .85),
        "front_corner": material("front_corner", (.76, .79, .82), .42, .75),
        "front_reflector": material("front_reflector", (.64, .66, .69), .36, .9),
        "front_square": material("front_square", (.70, .73, .75), .5, .7),
        "front_amber": material("front_amber", (1.0, .55, .15), .25, 0.0),
        "front_glass": material("front_glass", (.95, .97, 1.0), .04, 0.0),
        "front_frame": material("front_frame", (.08, .09, .1), .3, 1.0),
        "front_silver": material("front_silver", (.79, .82, .85), .26, 1.0),
        "grille_slat": material("grille_slat", (.2, .21, .22), .6),
        "grille_chrome": material("grille_chrome", (.87, .89, .91), .14, 1.0),
        "grille_plaque": material("grille_plaque", (.08, .085, .095), .45),
        "grille_gold": material("grille_gold", (.85, .71, .35), .25, 1.0),
    }
    hole = material("grille_hole", (.004, .004, .005), 1.0)

    lamps = lamp_data(surface)
    grille = grille_data(surface)

    # Lamp cutter on the +z side, mirrored to -z.
    lamp_chart = [surface.photo_chart(fx, fy) for fx, fy in LAMP_OUTLINE]
    lamp_grid = span_grid(lamp_chart, 150, 8, lambda a, b: surface.chart(a, b))
    lamp_verts, lamp_faces = cutter_shell(lamp_grid, LAMP_DEPTH, direction=CUT_INSIDE)
    # Grille cutter across both sides, in front-photo columns (signed z).
    grille_grid = span_grid(GRILLE, 150, 8, lambda a, b: surface.front(a, b))
    grille_verts, grille_faces = cutter_shell(grille_grid, GRILLE_DEPTH, direction=CUT_INSIDE)
    print(f"front_parts: cutters {time.time() - t0:.1f}s")

    bm = bmesh.new()
    add_mesh_shell(bm, lamp_verts, lamp_faces, 0)
    add_mesh_shell(bm, mirror_z(lamp_verts), lamp_faces, 0)
    add_mesh_shell(bm, grille_verts, grille_faces, 1)
    cutter_mesh = bpy.data.meshes.new("front_cutter")
    bm.to_mesh(cutter_mesh)
    bm.free()
    cutter_mesh.materials.append(mats["front_housing"])
    cutter_mesh.materials.append(hole)
    cutter = bpy.data.objects.new("front_cutter", cutter_mesh)
    scene.collection.objects.link(cutter)

    merge_material_slots(body.data)
    boolean = body.modifiers.new("front_openings", "BOOLEAN")
    boolean.operation = "DIFFERENCE"
    boolean.solver = "EXACT"
    boolean.material_mode = "TRANSFER"
    boolean.object = cutter
    cutter.hide_set(True)
    cutter.hide_render = True
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.modifier_apply(modifier=boolean.name)
    print(f"front_parts: boolean {time.time() - t0:.1f}s, body faces {len(body.data.polygons)}")
    bpy.data.objects.remove(cutter)
    bpy.data.meshes.remove(cutter_mesh)
    while None in list(body.data.materials):
        body.data.materials.pop(index=list(body.data.materials).index(None))
    print(f"front_parts: body materials {[m.name for m in body.data.materials]}")

    parts = []
    for name, verts, faces, uvs, matname in lamps:
        parts.append(mesh_object(name, verts, faces, mats[matname], True, uvs))
        mverts, mfaces = mirror_data(verts, faces)
        parts.append(mesh_object(name.replace("_right", "_left"), mverts, mfaces, mats[matname], True, uvs))
    for name, verts, faces, uvs, matname in grille:
        parts.append(mesh_object(name, verts, faces, mats[matname], True, uvs))
    print(f"front_parts: {len(parts)} front objects {time.time() - t0:.1f}s")
    return parts
