"""Cameras of the three studio photos. A point of the car goes to the pixel of the photo and back.

pose: x, y, z of the camera, yaw, pitch, roll, focal length / 1000 px. Same numbers as in viewer.js.
"""
import numpy as np

POSE = {
    'side': [.1264, .4924, 17.4231, .0002, .0138, .0009, 3.4737],
    'front': [-10.3045, 0.4311, -0.0167, 0.002, 0.0165, 0.0081, 4.0946],
    'rear': [12.3951, 0.4889, 0.1064, 0.0103, 0.0124, 0.0033, 4.7094],
}
AXES = {'side': ((0, 0, -1), (1, 0, 0)), 'front': ((1, 0, 0), (0, 0, 1)), 'rear': ((-1, 0, 0), (0, 0, -1))}


def basis(view):
    x, y, z, yaw, pitch, roll, f = POSE[view]
    f0, r0 = (np.array(a, float) for a in AXES[view])
    up = np.array([0, 1., 0])
    f1 = f0 * np.cos(yaw) + r0 * np.sin(yaw)
    r1 = np.cross(f1, up)
    f2 = f1 * np.cos(pitch) + up * np.sin(pitch)
    u2 = np.cross(r1, f2)
    return np.array([x, y, z]), r1 * np.cos(roll) + u2 * np.sin(roll), u2 * np.cos(roll) - r1 * np.sin(roll), f2, f * 1000


def pixels(view, p):
    """Pixels of points. The rear photo shows the right side on the right, so the half model is mirrored for it."""
    c, r, u, f, k = basis(view)
    q = np.asarray(p, float) * ([1, 1, -1] if view == 'rear' else [1, 1, 1]) - c
    w = q @ f
    return np.stack([500 + k * (q @ r) / w, 334 - k * (q @ u) / w], 1)


def scale(view, p):
    c, r, u, f, k = basis(view)
    return k / ((np.asarray(p, float) * ([1, 1, -1] if view == 'rear' else [1, 1, 1]) - c) @ f)


def ray(view, px, axis, value):
    """The point of a pixel on the plane axis = value (left half of the car)."""
    c, r, u, f, k = basis(view)
    d = f + r * (px[0] - 500) / k - u * (px[1] - 334) / k
    if view == 'rear' and axis == 2:
        value = -value
    p = c + d * (value - c[axis]) / d[axis]
    return p * ([1, 1, -1] if view == 'rear' else [1, 1, 1])
