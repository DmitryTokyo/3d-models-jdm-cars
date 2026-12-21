"""Score a car model against its reference photo by the silhouette.

The script opens a viewer page in an Orca browser tab, renders one flat view
(side, front or rear) in the 1000x668 pixel space of its photo, and compares
the model silhouette with the car silhouette on the photo.

Usage (from the repository root):

    direnv exec . python tools/compare.py --page <page id> \
        --url http://127.0.0.1:8765/cars/<slug>/threejs/ --view side --out <dir>

Output:
    - SCORE lines: IoU and contour distances in photo pixels.
    - GAP lines: the column and row bands where the edges differ most.
    - <out>/<view>-diff.png: photo, red = model only, blue = photo only.
    - <out>/<view>-model.png and <out>/<view>-photo-mask.png.

Only views that use the photo camera are valid. In the Three.js model from
iteration 3, the "front" view uses a perspective camera, so do not score it.
"""
import argparse
import base64
import json
import os
import random
import subprocess
import sys
import time
import urllib.parse

import cv2
import numpy as np

W, H = 1000, 668
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

CAPTURE_JS = r"""
(async () => {
  const frame = () => new Promise(r => requestAnimationFrame(r));
  const compare = document.getElementById('compare');
  if (compare && compare.checked) compare.click();
  const canvas = document.querySelector('#stage canvas');
  const button = document.querySelector('button[data-view="VIEW"]');
  const s = document.createElement('canvas'); s.width = 1000; s.height = 668;
  const x = s.getContext('2d', { willReadFrequently: true });
  let last = -1, url = '';
  for (let i = 0; i < 80; i++) {
    button.click();
    await frame();
    x.clearRect(0, 0, 1000, 668);
    x.drawImage(canvas, 0, 0, 1000, 668);
    const d = x.getImageData(0, 0, 1000, 668).data;
    let n = 0;
    for (let p = 3; p < d.length; p += 4) if (d[p] > 128) n++;
    if (n > 1000 && n === last) { url = s.toDataURL('image/png'); break; }
    last = n;
    await new Promise(r => setTimeout(r, 250));
  }
  return JSON.stringify({ image: url, photo: document.getElementById('photo').src });
})()
"""


def orca(*args):
    out = subprocess.run(["orca", *args, "--json"], capture_output=True, text=True, check=True).stdout
    data = json.loads(out)
    if not data.get("ok"):
        sys.exit(f"orca {args[0]} failed: {data.get('error')}")
    return data["result"]


def capture(page, url, view):
    parts = urllib.parse.urlsplit(url)
    query = dict(urllib.parse.parse_qsl(parts.query))
    query.update(view=view, v=str(random.randrange(10**9)))
    full = urllib.parse.urlunsplit(parts._replace(query=urllib.parse.urlencode(query)))
    orca("eval", "--page", page, "--expression", f"location.replace({json.dumps(full)}); 1")
    time.sleep(3)
    for _ in range(10):
        try:
            res = orca("eval", "--page", page, "--expression", CAPTURE_JS.replace("VIEW", view))
            break
        except subprocess.CalledProcessError:
            time.sleep(2)
    else:
        sys.exit("The page did not answer. Check the tab and the console.")
    data = json.loads(res["result"])
    if not data["image"]:
        sys.exit("The model did not render. Check that the model file loads.")
    raw = base64.b64decode(data["image"].split(",", 1)[1])
    rgba = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_UNCHANGED)
    photo = urllib.parse.unquote(urllib.parse.urlsplit(data["photo"]).path).lstrip("/")
    return rgba, os.path.join(ROOT, photo)


def largest(mask):
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    if n < 2:
        return mask
    keep = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    return np.where(labels == keep, 255, 0).astype(np.uint8)


def fill_holes(mask):
    flood = mask.copy()
    cv2.floodFill(flood, np.zeros((H + 2, W + 2), np.uint8), (0, 0), 255)
    return mask | cv2.bitwise_not(flood)


def photo_mask(img, model, margin):
    """Cut the car out of the photo with GrabCut, seeded by the model silhouette.

    Pixels far inside the model are sure car, pixels far outside are sure background.
    GrabCut decides the band of `margin` pixels around the model edge by colour.
    """
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * margin + 1, 2 * margin + 1))
    seed = np.full((H, W), cv2.GC_BGD, np.uint8)
    seed[cv2.dilate(model, k, iterations=2) > 0] = cv2.GC_PR_BGD
    seed[cv2.dilate(model, k) > 0] = cv2.GC_PR_FGD
    seed[cv2.erode(model, k) > 0] = cv2.GC_FGD
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(img, seed, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
    mask = np.where((seed == cv2.GC_FGD) | (seed == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    return fill_holes(largest(mask))


def model_mask(rgba):
    """Silhouette of the model: every part, because the wheels are separate from the body."""
    alpha = rgba[..., 3] if rgba.shape[2] == 4 else np.full((H, W), 255, np.uint8)
    mask = np.where(alpha > 128, 255, 0).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    keep = np.zeros_like(mask)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= 500:
            keep[labels == i] = 255
    return fill_holes(keep)


def edge_distances(a, b):
    """Distance in pixels from each contour point of mask a to the contour of mask b."""
    ca = cv2.Canny(a, 50, 150) > 0
    cb = cv2.Canny(b, 50, 150)
    dist = cv2.distanceTransform(cv2.bitwise_not(cb), cv2.DIST_L2, 3)
    return dist[ca]


def bands(model, photo, axis, step):
    """Signed gaps of the outer edges in bands along one axis."""
    lines = []
    size = W if axis == 0 else H
    for start in range(0, size, step):
        sl = slice(start, start + step)
        m = model[:, sl] if axis == 0 else model[sl, :]
        p = photo[:, sl] if axis == 0 else photo[sl, :]
        for name, pick in (("first", np.argmax), ("last", lambda v: len(v) - 1 - np.argmax(v[::-1]))):
            gaps = []
            for i in range(m.shape[1 - axis]):
                mv = m[:, i] if axis == 0 else m[i, :]
                pv = p[:, i] if axis == 0 else p[i, :]
                if mv.any() and pv.any():
                    gaps.append(int(pick(mv > 0)) - int(pick(pv > 0)))
            if gaps:
                g = int(np.median(gaps))
                if abs(g) >= 2:
                    lines.append((abs(g), start, start + step, name, g))
    return lines


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--page", required=True, help="browser page id from `orca tab list --json`")
    ap.add_argument("--url", required=True, help="viewer page, for example http://127.0.0.1:8765/cars/<slug>/threejs/")
    ap.add_argument("--view", default="side", choices=["side", "front", "rear"])
    ap.add_argument("--out", required=True, help="folder for the images")
    ap.add_argument("--mask", help="reference mask of the photo; default: masks/<photo name>.png next to the photo folder")
    ap.add_argument("--margin", type=int, default=20, help="GrabCut band around the model edge, in pixels")
    ap.add_argument("--band", type=int, default=25, help="band width in pixels for GAP lines")
    args = ap.parse_args()

    os.makedirs(args.out, exist_ok=True)
    rgba, photo_path = capture(args.page, args.url, args.view)
    model = model_mask(rgba)
    img = cv2.imread(photo_path)
    if img is None:
        sys.exit(f"No photo: {photo_path}")
    img = cv2.resize(img, (W, H))
    photos = os.path.dirname(os.path.dirname(photo_path))
    mask_path = args.mask or os.path.join(photos, "masks", os.path.splitext(os.path.basename(photo_path))[0] + ".png")
    mask_path = os.path.realpath(mask_path)
    if os.path.exists(mask_path):
        photo = np.where(cv2.imread(mask_path, cv2.IMREAD_GRAYSCALE) > 127, 255, 0).astype(np.uint8)
        print(f"MASK {mask_path}")
    else:
        photo = photo_mask(img, model, args.margin)
        print(f"MASK draft from GrabCut. Check {args.view}-photo-mask.png, then copy it to {mask_path}")

    both = (model > 0) & (photo > 0)
    union = (model > 0) | (photo > 0)
    iou = both.sum() / max(union.sum(), 1)
    to_photo = edge_distances(model, photo)
    to_model = edge_distances(photo, model)
    print(f"SCORE view={args.view} iou={iou:.4f} model_only={int(((model > 0) & ~both).sum())} "
          f"photo_only={int(((photo > 0) & ~both).sum())}")
    print(f"SCORE edge_px mean={to_photo.mean():.2f} p95={np.percentile(to_photo, 95):.2f} "
          f"max={to_photo.max():.1f} | photo_to_model mean={to_model.mean():.2f} "
          f"p95={np.percentile(to_model, 95):.2f}")

    # Positive gap: the model edge is lower (rows) or further right (columns) than the photo edge.
    gaps = [("cols", *g) for g in bands(model, photo, 0, args.band)]
    gaps += [("rows", *g) for g in bands(model, photo, 1, args.band)]
    for kind, _, a, b, name, g in sorted(gaps, key=lambda t: -t[1])[:12]:
        edge = {("cols", "first"): "top edge", ("cols", "last"): "bottom edge",
                ("rows", "first"): "left edge", ("rows", "last"): "right edge"}[(kind, name)]
        print(f"GAP {kind} {a}-{b} {edge} {g:+d} px")

    diff = img.copy()
    diff[(model > 0) & ~both] = (40, 40, 230)
    diff[(photo > 0) & ~both] = (230, 120, 30)
    cv2.imwrite(os.path.join(args.out, f"{args.view}-diff.png"), diff)
    cv2.imwrite(os.path.join(args.out, f"{args.view}-model.png"), rgba)
    cv2.imwrite(os.path.join(args.out, f"{args.view}-photo-mask.png"), photo)


if __name__ == "__main__":
    main()
