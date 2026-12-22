"""Build the whole car: body field -> mesh -> cuts along the lines of the photos -> build/car.glb.

    direnv exec . python cars/toyota-cresta-jzx90/v3/build.py      (STEP=.016 for a fast draft)

Regions are drawn in pixels of the photos (px lists below) and cut out of the body surface through the
photo cameras, so an edge of the model lies on the edge of the photo. The left half (z > 0) is built and mirrored.
"""
import os
import sys
import time

import numpy as np
from skimage.measure import marching_cubes

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import surface as S  # noqa: E402
import wheel as W  # noqa: E402
from mesh import *  # noqa: E402,F403
from photos import pixels, ray, scale  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
H = float(os.environ.get('STEP', .009))


def body_half():
    gx, gy, gz = np.arange(-2.30, 2.60, H), np.arange(.14, 1.40, H), np.arange(-2 * H, .93, H)
    field = np.empty((len(gx), len(gy), len(gz)), np.float32)
    Y, Z = [a.ravel() for a in np.meshgrid(gy, gz, indexing='ij')]
    for s in range(0, len(gx), 24):
        c = gx[s:s + 24]
        field[s:s + 24] = S.body(np.repeat(c, len(Y)), np.tile(Y, len(c)), np.tile(Z, len(c))).reshape(len(c), len(gy), len(gz))
    v, f, _, _ = marching_cubes(field, 0, spacing=(H, H, H))
    v, n = S.project(v + [gx[0], gy[0], gz[0]])
    t = v[f]
    if (np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]) * n[f[:, 0]]).sum() < 0:
        f = f[:, ::-1]
    _, half = cut(Mesh(v, f, n), lambda p: p[:, 2])
    seam = half.v[:, 2] < 1e-5
    half.v[seam, 2] = 0
    half.n[seam, 2] = 0
    half.n /= np.linalg.norm(half.n, axis=1, keepdims=True)
    return half


half = body_half()

if __name__ == '__main__':
    t0 = time.time()
    import parts
    out = parts.make(half)
    from materials import MATERIALS
    os.makedirs(os.path.join(HERE, 'build'), exist_ok=True)
    total = write_glb(os.path.join(HERE, 'build/car.glb'), out, {k: {'pbrMetallicRoughness': {'baseColorFactor': c}, 'doubleSided': True} for k, c in MATERIALS.items()})
    print(f'{total} triangles, {len(out)} parts, details {time.time() - t0:.1f} s')
