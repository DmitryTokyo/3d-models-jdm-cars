"""Small mesh toolbox: triangle soup with indices, cuts by scalar fields, sweeps, and a GLB writer."""
import json
import struct

import numpy as np


class Mesh:
    def __init__(self, v, f, n=None):
        self.v, self.f = np.asarray(v, float).reshape(-1, 3), np.asarray(f, int).reshape(-1, 3)
        self.n = None if n is None else np.asarray(n, float).reshape(-1, 3)

    def pick(self, mask):
        f = self.f[mask]
        used, idx = np.unique(f, return_inverse=True)
        return Mesh(self.v[used], idx.reshape(-1, 3), None if self.n is None else self.n[used])

    def with_normals(self, crease=35):
        """Normals averaged over faces that meet at less than `crease` degrees."""
        m = weld(self)
        t = m.v[m.f]
        fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
        area = np.linalg.norm(fn, axis=1)
        keep = area > 1e-14
        f, fn = m.f[keep], fn[keep]
        unit = fn / np.linalg.norm(fn, axis=1, keepdims=True)
        corner = f.reshape(-1)
        face = np.repeat(np.arange(len(f)), 3)
        order = np.argsort(corner, kind='stable')
        start = np.searchsorted(corner[order], np.arange(len(m.v) + 1))
        out = np.zeros((len(corner), 3))
        cos = np.cos(np.radians(crease))
        size = np.diff(start)
        for k in np.unique(size[size > 0]):          # all vertices with k corners at once
            vs = np.where(size == k)[0]
            idx = order[start[vs][:, None] + np.arange(k)]
            u, w = unit[face[idx]], fn[face[idx]]
            near = np.einsum('aik,ajk->aij', u, u) > cos
            out[idx] = np.einsum('aij,ajk->aik', near.astype(float), w)
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)
        key = np.round(np.concatenate([m.v[corner] * 1e5, out * 200], 1)).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        return Mesh(m.v[corner][first], inv.reshape(-1, 3), out[first])

    def moved(self, by):
        return Mesh(self.v + by, self.f, self.n)

    def mirrored(self):
        s = np.array([1, 1, -1.])
        return Mesh(self.v * s, self.f[:, ::-1], None if self.n is None else self.n * s)

    def flipped(self):
        return Mesh(self.v, self.f[:, ::-1], None if self.n is None else -self.n)


def join(*parts):
    parts = [p for p in parts if p is not None and len(p.f)]
    if not parts:
        return Mesh(np.zeros((0, 3)), np.zeros((0, 3), int), np.zeros((0, 3)))
    parts = [p if p.n is not None else p.with_normals() for p in parts]
    off = np.cumsum([0] + [len(p.v) for p in parts])
    return Mesh(np.concatenate([p.v for p in parts]), np.concatenate([p.f + o for p, o in zip(parts, off)]), np.concatenate([p.n for p in parts]))


def weld(m, tol=1e-6):
    _, first, inv = np.unique(np.round(m.v / tol).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    f = inv.reshape(-1)[m.f]
    ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
    return Mesh(m.v[first], f[ok])


def split(m, d):
    """Cut along d = 0. Returns the mesh with new vertices and a mask of the triangles with d < 0."""
    d = np.where(np.abs(d) < 1e-7, 1e-7, d)
    s = d[m.f] > 0
    mixed = s.any(1) & ~s.all(1)
    f, sg = m.f[mixed], s[mixed]
    lone_pos = sg.sum(1) == 1
    odd = np.where(lone_pos[:, None], sg, ~sg).argmax(1)
    r = np.arange(len(f))
    a, b, c = f[r, odd], f[r, (odd + 1) % 3], f[r, (odd + 2) % 3]
    edges = np.sort(np.concatenate([np.stack([a, b], 1), np.stack([a, c], 1)]), 1)
    uniq, inv = np.unique(edges, axis=0, return_inverse=True) if len(edges) else (edges, np.zeros(0, int))
    inv = np.asarray(inv).reshape(-1)
    t = d[uniq[:, 0]] / (d[uniq[:, 0]] - d[uniq[:, 1]])
    v = np.concatenate([m.v, m.v[uniq[:, 0]] + (m.v[uniq[:, 1]] - m.v[uniq[:, 0]]) * t[:, None]])
    n = None
    if m.n is not None:
        q = m.n[uniq[:, 0]] + (m.n[uniq[:, 1]] - m.n[uniq[:, 0]]) * t[:, None]
        n = np.concatenate([m.n, q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-12)])
    ab, ac = inv[:len(f)] + len(m.v), inv[len(f):] + len(m.v)
    whole = m.f[~mixed]
    faces = np.concatenate([whole, np.stack([a, ab, ac], 1), np.stack([ab, b, c], 1), np.stack([ab, c, ac], 1)])
    neg = np.concatenate([~s[~mixed][:, 0], ~lone_pos, lone_pos, lone_pos])
    return Mesh(v, faces, n), neg


def cut(m, fn):
    """(inside, outside) of the region fn(v) < 0."""
    if not len(m.f):
        return m, m
    whole, neg = split(m, fn(m.v))
    return whole.pick(neg), whole.pick(~neg)


def refine(m, turns=1):
    """Every triangle becomes four, for clean narrow cuts."""
    for _ in range(turns):
        e = np.sort(np.concatenate([m.f[:, [0, 1]], m.f[:, [1, 2]], m.f[:, [2, 0]]]), 1)
        uniq, inv = np.unique(e, axis=0, return_inverse=True)
        ab, bc, ca = np.asarray(inv).reshape(3, -1) + len(m.v)
        n = None
        if m.n is not None:
            q = m.n[uniq].sum(1)
            n = np.concatenate([m.n, q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-12)])
        a, b, c = m.f.T
        m = Mesh(np.concatenate([m.v, m.v[uniq].mean(1)]), np.concatenate([np.stack(t, 1) for t in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))]), n)
    return m


def boundary(m):
    """Directed edges used by one triangle only."""
    m = weld(m)
    e = np.concatenate([m.f[:, [0, 1]], m.f[:, [1, 2]], m.f[:, [2, 0]]])
    key = np.sort(e, 1)
    _, inv, count = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    return m.v, e[count[np.asarray(inv).reshape(-1)] == 1]


def wall(m, offset, keep=None):
    """A wall from the border of m to the border moved by offset (array per vertex, or a vector)."""
    v, e = boundary(m)
    e = e[np.abs(v[e][:, :, 2]).max(1) > 1e-5]          # the mirror seam at z = 0 is not a border
    if keep is not None and len(e):
        e = e[keep(v[e].mean(1))]
    if not len(e):
        return None
    o = offset(v) if callable(offset) else np.broadcast_to(offset, v.shape)
    a, b = e.T
    k = len(v)
    vv = np.concatenate([v, v + o])
    return Mesh(vv, np.concatenate([np.stack([a, a + k, b], 1), np.stack([b, a + k, b + k], 1)])).with_normals(50)


def grid(p, close_u=False, close_v=False):
    """Surface over an array of points [u, v, 3]."""
    p = np.asarray(p, float)
    a, b = p.shape[:2]
    i, j = np.meshgrid(np.arange(a if close_u else a - 1), np.arange(b if close_v else b - 1), indexing='ij')
    q = lambda s, t: ((s % a) * b + t % b).reshape(-1)
    A, B, C, D = q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)
    return Mesh(p.reshape(-1, 3), np.concatenate([np.stack([A, B, C], 1), np.stack([A, C, D], 1)]))


def outward(m, centre=None):
    c = m.v.mean(0) if centre is None else np.asarray(centre)
    t = m.v[m.f]
    vol = np.einsum('ij,ij->', np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), t.mean(1) - c)
    return m if vol >= 0 else Mesh(m.v, m.f[:, ::-1])


def sweep(path, section, up=(0, 1, 0), caps=True, scale=None):
    """Closed section [k, 2] (side, up) along a path [n, 3]."""
    path, section = np.asarray(path, float), np.asarray(section, float)
    t = np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    side = np.cross(t, np.broadcast_to(np.asarray(up, float), t.shape))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    u = np.cross(side, t)
    s = np.ones(len(path)) if scale is None else np.asarray(scale, float)
    p = path[:, None] + side[:, None] * (section[None, :, :1] * s[:, None, None]) + u[:, None] * (section[None, :, 1:] * s[:, None, None])
    m = grid(p, close_v=True)
    if caps:
        k = len(section)
        v = np.concatenate([m.v, path[[0, -1]]])
        i = np.arange(k)
        last, c = (len(path) - 1) * k, len(m.v)
        m = Mesh(v, np.concatenate([m.f, np.stack([np.full(k, c), i, (i + 1) % k], 1), np.stack([np.full(k, c + 1), last + (i + 1) % k, last + i], 1)]))
    return outward(m).with_normals(40)


def rounded(w, h, r, k=5):
    """Rounded rectangle section, centred."""
    out = []
    for cx, cy, a in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for t in np.radians(np.linspace(a, a + 90, k)):
            out.append((cx * (w / 2 - r) + r * np.cos(t), cy * (h / 2 - r) + r * np.sin(t)))
    return np.array(out)


def blob(size, centre=(0, 0, 0), power=4, k=40):
    """Superellipsoid: a soft box."""
    th, ph = np.linspace(-np.pi / 2, np.pi / 2, k // 2 + 1), np.linspace(-np.pi, np.pi, k, endpoint=False)
    s = lambda a: np.sign(a) * np.abs(a) ** (2 / power)
    T, P = np.meshgrid(th, ph, indexing='ij')
    p = np.stack([s(np.cos(T)) * s(np.cos(P)), s(np.sin(T)), s(np.cos(T)) * s(np.sin(P))], -1) * np.asarray(size) / 2
    return outward(weld(Mesh((p + np.asarray(centre)).reshape(-1, 3), grid(p, close_v=True).f))).with_normals(60)


def lathe(profile, k=96, axis_z=True):
    """Profile [(radius, depth)] turned round z."""
    p = np.asarray(profile, float)
    a = np.linspace(0, 2 * np.pi, k, endpoint=False)
    q = np.stack([p[:, None, 0] * np.cos(a), p[:, None, 0] * np.sin(a), np.broadcast_to(p[:, None, 1], (len(p), k))], -1)
    return Mesh(q.reshape(-1, 3), grid(q, close_v=True).f)


def poly_distance(poly, p, closed=True, block=20000):
    """Signed distance to a 2D polygon (negative inside), or distance to an open line."""
    poly, p = np.asarray(poly, float), np.asarray(p, float)
    a, b = (poly, np.roll(poly, -1, 0)) if closed else (poly[:-1], poly[1:])
    out = np.empty(len(p))
    ab = b - a
    L = np.maximum((ab * ab).sum(1), 1e-18)
    for s in range(0, len(p), block):
        q = p[s:s + block, None] - a[None]
        t = np.clip((q * ab).sum(2) / L, 0, 1)
        d = np.sqrt(((q - ab * t[..., None]) ** 2).sum(2).min(1))
        if closed:
            y = p[s:s + block, 1, None]
            over = (a[:, 1] > y) != (b[:, 1] > y)
            with np.errstate(divide='ignore', invalid='ignore'):
                x = a[:, 0] + (y - a[:, 1]) * ab[:, 0] / ab[:, 1]
            inside = (over & (p[s:s + block, 0, None] < x)).sum(1) % 2 == 1
            d = np.where(inside, -d, d)
        out[s:s + block] = d
    return out


def smooth_closed(points, r=.0, k=8):
    """Round the corners of a polygon: each point is (x, y) or (x, y, radius)."""
    pts = [tuple(p) + (r,) * (3 - len(p)) for p in points]
    out = []
    for i, (x, y, rad) in enumerate(pts):
        p, a, b = np.array([x, y]), np.array(pts[i - 1][:2]), np.array(pts[(i + 1) % len(pts)][:2])
        da, db = a - p, b - p
        la, lb = np.linalg.norm(da), np.linalg.norm(db)
        rad = min(rad, la * .49, lb * .49)
        if rad <= 0:
            out.append(p)
            continue
        s, e = p + da / la * rad, p + db / lb * rad
        for t in np.linspace(0, 1, k):
            out.append(s * (1 - t) ** 2 + 2 * p * t * (1 - t) + e * t * t)
    return np.array(out)


def write_glb(path, parts, materials, extras=None):
    """parts: [(name, material, Mesh)]; materials: {name: glTF material dict}."""
    blob_, views, access, meshes, nodes = bytearray(), [], [], [], []
    names = list(materials)

    def add(data, target, comp, kind, lo=None, hi=None):
        while len(blob_) % 4:
            blob_.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob_), 'byteLength': data.nbytes, 'target': target})
        blob_.extend(data.tobytes())
        a = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(data) if kind != 'SCALAR' else data.size, 'type': kind}
        if lo is not None:
            a['min'], a['max'] = lo, hi
        access.append(a)
        return len(access) - 1
    total = 0
    for name, mat, m in parts:
        if m is None or not len(m.f):
            continue
        if m.n is None:
            m = m.with_normals()
        v, n = m.v.astype('<f4'), m.n.astype('<f4')
        at = {'POSITION': add(v, 34962, 5126, 'VEC3', v.min(0).tolist(), v.max(0).tolist()), 'NORMAL': add(n, 34962, 5126, 'VEC3')}
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': add(m.f.astype('<u4').reshape(-1), 34963, 5125, 'SCALAR'), 'material': names.index(mat)}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1})
        total += len(m.f)
    while len(blob_) % 4:
        blob_.append(0)
    doc = {'asset': {'version': '2.0', 'generator': 'cresta v3'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
           'materials': [{'name': k, **v} for k, v in materials.items()], 'accessors': access, 'bufferViews': views, 'buffers': [{'byteLength': len(blob_)}], 'extras': extras or {}}
    j = json.dumps(doc).encode()
    j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(blob_)))
        f.write(struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob_), 0x004E4942) + bytes(blob_))
    return total
