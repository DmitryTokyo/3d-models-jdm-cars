"""Shut lines of the bonnet, doors and boot lid of the Cresta body.

Each shut line is a thin dark ribbon on the paint, like the gap ribbons of the Three.js
model (../threejs/details.js, hood.js). The lines lie on the body surface: every sample
is the hit of a ray from the flat camera of its photo (side, front or rear view), so the
line lands on the photo pixel of the seam and wraps the body exactly as the metal does.
The material is the dark cabinet black with the soft edge of the Three.js gap (the viewer
draws it), WIDTH and LIFT are the same as in hood.js.
"""
import math

import bmesh
import bpy
from mathutils import Vector

# Flat camera calibration of the front and rear photos, as in viewer.js and ../threejs/main.js.
FRONT = {"cx": 500, "ground": 594, "scale": 446, "scale_y": 397}
REAR = {"cx": 495, "ground": 604, "scale": 432, "scale_y": 398}

WIDTH = .006          # metres: the dark gap and its soft edge (hood.js WIDTH)
LIFT = .0008          # metres above the paint (hood.js LIFT)

# Front photo pixels of the bonnet front gap: column, row (hood.js FRONT).
FRONT_GAP = [[141, 278.3], [160, 277], [332, 280.5], [500, 279.5], [668, 280.5],
             [840, 277], [859, 278.3]]
# Bonnet side gap seen from the front: photo row and its half width from the centre line
# (traced on front/cresta-6.png; the seam rises from the front gap to the windscreen).
HOOD_SIDE = [[278, 317], [275, 317], [272, 318], [269, 318], [266, 318.5], [263, 318.5],
             [260, 319], [257, 319], [254, 319.5], [251, 320], [248, 320], [245, 321],
             [242, 321], [239, 321.5], [236, 321.5], [233, 322], [230, 322.5], [227, 322.5],
             [224, 322], [221, 321.5], [218, 320.5], [215, 319.5], [212, 319], [210, 318.5],
             [208, 315], [207, 314]]

# Door shut lines traced from the side photo (details.js DOOR_SEAMS_49, iteration 49).
FRONT_EDGE_49 = [[318.6, 289], [315.1, 296], [311.5, 303], [308.3, 310], [305.9, 317],
                 [303.7, 331], [302.2, 345], [301.2, 359], [301.6, 373], [302.6, 387],
                 [304.2, 397], [306.7, 408], [310.2, 417], [312.5, 422]]
B_PILLAR_EDGE_49 = [[534.8, 422], [533.0, 416], [531.2, 408], [530.0, 400], [529.2, 394],
                    [528.3, 385], [527.9, 373], [527.8, 359], [528.1, 345], [528.8, 337],
                    [529.5, 324], [530.6, 312], [532.0, 303], [533.1, 296], [534.3, 289]]
REAR_EDGE_49 = [[671.0, 422], [672.0, 413], [673.5, 405], [675.0, 399], [676.0, 395],
                [677.5, 389], [680.0, 383], [683.0, 378], [686.1, 373], [690.0, 368],
                [693.9, 363], [698.3, 358], [703.0, 355], [707.1, 352], [710.0, 350],
                [714.0, 347.5], [718.7, 345], [724.7, 342], [730.5, 339.5], [735.5, 336],
                [737.5, 332], [738.5, 328], [739.5, 322], [740.4, 315], [741.0, 308],
                [741.7, 300], [741.8, 292], [741.4, 288], [740.2, 283], [738.8, 280],
                [736.4, 276], [733.5, 272], [729.9, 268], [726.3, 264], [722.6, 260],
                [718.6, 256], [714.4, 252], [710.1, 248], [705.5, 244], [700.6, 240],
                [695.3, 236], [689.5, 232], [683.3, 228], [677.9, 225], [673.9, 223],
                [669.5, 221], [666.9, 220]]

# Boot lid: half width of the side seams and height of the bottom seam above the tail lamps.
BOOT_Z = .689          # metres: half width of the boot lid seam, from the rear photo
BOOT_COL = 831         # side-photo column of the boot seam behind the rear glass seal (ends at 827)
BOOT_FLOOR = .864      # metres: height of the bottom seam, the top of the tail lamp strip


def smooth_run(points, steps=12):
    """Catmull-Rom curve through the points, as smoothRun in details.js."""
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


def resample(points, step):
    """The polyline with samples at most step apart (same steps in x and y pixels)."""
    out = [list(points[0])]
    for a, b in zip(points, points[1:]):
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        n = max(1, int(math.ceil(length / step)))
        for i in range(1, n + 1):
            out.append([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n])
    return out


def lerp(table, v):
    if v <= table[0][0]:
        return table[0][1]
    for (a, va), (b, vb) in zip(table, table[1:]):
        if v <= b:
            return va + (vb - va) * (v - a) / (b - a)
    return table[-1][1]


def cast(body, origin, direction):
    """Ray cast the body mesh; points and normals in model coordinates (x along, y up, z across)."""
    inv = body.matrix_world.inverted()
    o = inv @ Vector((origin[0], -origin[2], origin[1]))
    d = (inv.to_3x3() @ Vector((direction[0], -direction[2], direction[1]))).normalized()
    hit, loc, nrm, _ = body.ray_cast(o, d)
    if not hit:
        return None
    p = body.matrix_world @ loc
    n = body.matrix_world.to_3x3() @ nrm
    return Vector((p.x, p.z, -p.y)), Vector((n.x, n.z, -n.y)).normalized()


def side_cast(px, py, sign, car):
    """Ray from the side camera of the photo at column px, row py, on the flank sign (+1 or -1)."""
    return (car.to_x(px), car.to_y(py), sign * 5.0), (0.0, 0.0, -sign)


def top_cast(x, z):
    return (x, 5.0, z), (0.0, -1.0, 0.0)


def add_ribbon(name, pts, nrms, mat, scene, width=WIDTH):
    """One ribbon mesh along pts/nrms and its Blender object."""
    if len(pts) < 2:
        return None
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    rows = []
    prev_side = None
    total = 0.0
    lengths = [0.0]
    for i in range(1, len(pts)):
        total += (pts[i] - pts[i - 1]).length
        lengths.append(total)
    for i, (p, n) in enumerate(zip(pts, nrms)):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == len(pts) - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-9:
            continue
        t.normalize()
        side = n.cross(t)
        if side.length < 1e-9:
            continue
        side.normalize()
        if prev_side is not None and side.dot(prev_side) < 0:
            side.negate()
        prev_side = side
        half = side * (width / 2) + n * LIFT
        a, b = p + half, p - half
        va = bm.verts.new((a.x, -a.z, a.y))
        vb = bm.verts.new((b.x, -b.z, b.y))
        rows.append((va, vb, lengths[i] / max(total, 1e-9)))
    for (va0, vb0, v0), (va1, vb1, v1) in zip(rows, rows[1:]):
        face = bm.faces.new((va0, va1, vb1, vb0))
        face.smooth = True
        for loop, uv in zip(face.loops, ((0.0, v0), (0.0, v1), (1.0, v1), (1.0, v0))):
            loop[uv_layer].uv = uv
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return obj


def material():
    mat = bpy.data.materials.get("seam") or bpy.data.materials.new("seam")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (.008, .009, .008, 1.0)
        bsdf.inputs["Roughness"].default_value = 1.0
    return mat


def side_seams(body, car, mat, scene):
    """Door shut lines: two curves on each flank (details.js DOOR_SEAMS_49)."""
    front = smooth_run(FRONT_EDGE_49)
    pillar = smooth_run(B_PILLAR_EDGE_49)
    rear = smooth_run(REAR_EDGE_49)
    seam_a = resample(front + pillar, .55)
    seam_b = resample([[534.8, 422]] + rear, .55)
    out = []
    for sign, tag in ((1, "right"), (-1, "left")):
        for k, curve in enumerate((seam_a, seam_b)):
            pts, nrms = [], []
            for px, py in curve:
                r = cast(body, *side_cast(px, py, sign, car))
                if r is None:
                    print(f"seams: door {tag} {k} ray missed at {px:.1f},{py:.1f}")
                    continue
                pts.append(r[0])
                nrms.append(r[1])
            out.append(add_ribbon(f"seam_door_{tag}_{k}", pts, nrms, mat, scene))
    return out


def hood_seams(body, car, mat, scene):
    """Bonnet seams: the front gap across the nose and a side gap up each corner."""
    out = []
    curve = resample(smooth_run(FRONT_GAP), .8)
    pts, nrms = [], []
    for fx, fy in curve:
        y = (FRONT["ground"] - fy) / FRONT["scale_y"]
        z = (fx - FRONT["cx"]) / FRONT["scale"]
        r = cast(body, (-5.0, y, z), (1.0, 0.0, 0.0))
        if r is None:
            print(f"seams: front gap ray missed at {fx:.1f},{fy:.1f}")
            continue
        pts.append(r[0])
        nrms.append(r[1])
    out.append(add_ribbon("seam_hood_front", pts, nrms, mat, scene))
    rows = [[fy, hw] for fy, hw in HOOD_SIDE]
    for sign, tag in ((1, "right"), (-1, "left")):
        # Sample the side trace at about 0.8 px steps of its own length.
        trace = []
        for i in range(240):
            fy = HOOD_SIDE[0][0] + (HOOD_SIDE[-1][0] - HOOD_SIDE[0][0]) * i / 239
            hw = lerp(rows, fy)
            trace.append([FRONT["cx"] + sign * hw, fy])
        trace = resample(trace, .8)
        pts, nrms = [], []
        for fx, fy in trace:
            y = (FRONT["ground"] - fy) / FRONT["scale_y"]
            z = (fx - FRONT["cx"]) / FRONT["scale"]
            r = cast(body, (-5.0, y, z), (1.0, 0.0, 0.0))
            if r is None:
                print(f"seams: hood side {tag} ray missed at {fx:.1f},{fy:.1f}")
                continue
            pts.append(r[0])
            nrms.append(r[1])
        out.append(add_ribbon(f"seam_hood_{tag}", pts, nrms, mat, scene))
    return out


def boot_seams(body, car, mat, scene):
    """Boot lid outline: the seam behind the rear glass, the two side seams and the seam above the lamps."""
    out = []
    x0 = car.to_x(BOOT_COL)
    # Top seam across the deck just behind the rear glass seal.
    pts, nrms = [], []
    for i in range(241):
        z = -BOOT_Z + 2 * BOOT_Z * i / 240
        r = cast(body, *top_cast(x0, z))
        if r is None:
            print(f"seams: boot top ray missed at z={z:.3f}")
            continue
        pts.append(r[0])
        nrms.append(r[1])
    out.append(add_ribbon("seam_boot_top", pts, nrms, mat, scene))
    # Side seams: along the deck and down the rear corner, top-down rays while the height drops to the bottom seam.
    for sign, tag in ((1, "right"), (-1, "left")):
        pts, nrms = [], []
        px = float(BOOT_COL)
        last = None
        while px <= 955:
            x = car.to_x(px)
            r = cast(body, *top_cast(x, sign * BOOT_Z))
            if r is None or r[0][1] < BOOT_FLOOR:
                break
            pts.append(r[0])
            nrms.append(r[1])
            last = r
            px += .5
        if last is not None and last[0][1] > BOOT_FLOOR + .001:
            r = cast(body, (5.0, BOOT_FLOOR, sign * BOOT_Z), (-1.0, 0.0, 0.0))
            if r is not None:
                pts.append(r[0])
                nrms.append(r[1])
        out.append(add_ribbon(f"seam_boot_{tag}", pts, nrms, mat, scene))
    # Bottom seam across the rear face above the tail lamps.
    pts, nrms = [], []
    for i in range(201):
        z = -BOOT_Z + 2 * BOOT_Z * i / 200
        r = cast(body, (5.0, BOOT_FLOOR, z), (-1.0, 0.0, 0.0))
        if r is None:
            print(f"seams: boot floor ray missed at z={z:.3f}")
            continue
        pts.append(r[0])
        nrms.append(r[1])
    out.append(add_ribbon("seam_boot_floor", pts, nrms, mat, scene))
    return out


# Crease under the rear wing edge (side photo 9): a soft dark shadow line on the paint at py 283,
# from column 902 to 950. In the photo the spoiler covers the fold and the fold reads as a shadow;
# the line is cast on the body surface from the side camera, so it stays at the photo height.
UPPER_CREASE = (902.0, 950.0, 283.0)     # side-photo column from, to and row
CREASE_WIDTH = .012                      # metres across the soft line


def upper_crease(body, car, mat, scene):
    """Soft shadow line along the rear wing edge under the spoiler (side photo py 283)."""
    px0, px1, py = UPPER_CREASE
    pts, nrms = [], []
    for i in range(49):
        px = px0 + (px1 - px0) * i / 48
        r = cast(body, *side_cast(px, py, 1, car))
        if r is None:
            continue
        pts.append(r[0])
        nrms.append(r[1])
    if len(pts) < 2:
        return None
    return add_ribbon("crease_rear_upper", pts, nrms, mat, scene, width=CREASE_WIDTH)


def add_seams(body, car):
    """Add the shut line ribbons to the scene; returns their objects (for export and the wire view)."""
    mat = material()
    scene = bpy.context.scene
    objects = []
    objects += side_seams(body, car, mat, scene)
    objects += hood_seams(body, car, mat, scene)
    objects += boot_seams(body, car, mat, scene)
    objects.append(upper_crease(body, car, mat, scene))
    objects = [o for o in objects if o is not None]
    print(f"seams: {len(objects)} ribbons, {sum(len(o.data.polygons) for o in objects)} faces")
    return objects
