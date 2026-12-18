# Alloy wheels: discrepancies vs photos and improvement plan

Task: improve only the 5-spoke Toyota alloy wheels of the 3D Cresta model so they match the
reference wheel photos. Do not touch the body, nose, lights or tire unless a wheel change needs it.

## Where things are

- Current model page: `3d_model_toyota_cresta_claude/index.html?it=6` (iteration 6, loads `main.js`,
  which imports `details.js` and `tire.js`).
- Rim geometry and materials: `3d_model_toyota_cresta_claude/details.js`, section
  "Five-spoke alloy wheels" (function `addDetails`, roughly lines 178-322).
  It is shared by iterations 2-6; `rimInside` is true for iterations >= 5, `valve` only for
  iteration 6. Do not break older iterations; gate visual changes if needed.
- Wheel placement: `WHEELS = [187, 757]` px in `main.js` (front wheel x = -1.587 m,
  rear wheel x = 1.276 m, hub y = 0.3065 m in world meters). Outer rim face around z = 0.81-0.85.
  Rims are built for both sides (`for (const px of wheels) for (const side of [1, -1])`).

## Reference photos

- `photos/wheels/cresta-wheel-1.jpg` - studio face-on photo of the real 5-spoke wheel (red backdrop).
- `photos/wheels/cresta-wheel-2.jpg` - studio face-on, best for spoke/opening/cap/badge proportions.
- `photos/wheels/cresta-wheel-3.jpg` - studio 3/4 angled photo, best for depth/relief and edge shapes.
- `photos/side/cresta-9-wheel-contours.png` (and `.tmp/wheel-outline/side_front_crop.png`) - wheel on
  the car from the side photo; best for on-car look, orientation and brake/wheel-well darkness.
- `photos/wheels/cresta-wheel-4.png` - a DIFFERENT wheel (white car, multi-spoke). It was used only
  as the tire/bead section reference. Do not take the wheel face design from it.

## What already matches (do not regress)

- Five spokes; orientation matches the side photo: one spoke points straight down, an opening sits
  at 12 o'clock (spokes rotated by `-PI/5 + i*2*PI/5`).
- Center cap diameter is close: cap radius `.081` vs rim outer radius ~`.211` (about 36-37% of rim
  diameter, same as the photos).
- Rim outer radius is pinned to the traced outline (`RIM_SCALE` makes the visible lip 46.1 px,
  centered in the hollow tire bead, `RIM_Z = .855 - .008 - LIP_TOP`). Keep this fit.
- Window count (5) and valve window (lower right) match.

## Discrepancies and suggested fixes (by visual impact)

### 1. Spoke shape and window shape (biggest mismatch)

- Photos: spokes are broad, flat-topped blades with a nearly flat upper face and soft rounded
  shoulders; flanks are almost straight/slightly concave at mid radius, spokes are narrow there
  (roughly 15-20 deg angular width), and only near the rim do they flare sharply into a wide "foot"
  that blends into the rim. Openings are large rounded triangles: broad along the rim, converging
  to a rounded inner apex near the cap.
- Model (`spokeGeometry()` in `details.js`): semicircular dome cross-section (`SPOKE_ARC = 13`,
  `x = w*sin(a)`, `z = zTop - h*cos(a)`), width `w = .018 + .010*u + .037*u^3.2`,
  `zTop = .015 + .0115*u^1.15`, `h = .008 + .005*u` from `r0 = .055` to `FACE_R = R - .028`.
  Result: round "horn/petal" spokes that widen continuously (about 25 deg at mid radius), give a
  central chrome-like highlight, look twisted like turbine blades, and squeeze windows into narrow
  almond/crescent shapes.
- Suggested fix: replace the semicircular section with a flat-top + rounded-shoulder section
  (flat plateau over most of the width, small edge radius); slim the mid-radius width
  (e.g. keep root half-width ~.018, reduce mid `u=0.5` half-width to ~.016-.018) and push the flare
  later with a higher power in `u` (or model the wide foot explicitly at the rim). Flatten the dish
  so the spoke top is a gentle rise, not a dome. Verify window silhouette becomes rounded-triangular.

### 2. Spoke-to-rim junction and outer lip

- Photos: spokes merge smoothly into the outer flange/barrel; there is no groove and no separate
  ring between the spoke feet and the rim edge. The outer lip is a single thin rim flange.
- Model: spoke ends stop at `FACE_R`; a separate `spokeRing` torus (R-.026, tube .010, z .0195),
  a `step` torus (R-.014, tube .0045, z .022, darker `stepAlloy`) and a `lip` torus (R, tube .0105,
  z .026, `lipAlloy`) produce a visible dark groove and a "double/triple chrome ring" look.
- Suggested fix: blend spoke feet into one outer ring surface (fillet/continuous flare), remove
  or greatly soften the `step` torus and groove, make the lip read as the thin edge of the same
  casting, not a separate bright tube.

### 3. Center cap and Toyota badge

- Photos: cap is slightly domed/glossy with a softly rounded edge, same silver-grey paint family as
  the spokes, slightly proud of the spoke roots. The Toyota emblem is large (about 28-30% of cap
  width), embossed/raised, same silver color as the cap (defined by shading, not a dark line).
- Model: cap is a flat cylinder with a hard edge (`capFaceGeometry` frustum, `CAP_R = .081`,
  `capFront = .026`); cap material renders as a flat near-white disc. Badge is three thin tori in
  dark `badgeMat` (0x4a4f54), outer width about .0396 m vs cap diameter .162 m (~24%), and in
  renders reads as a tiny dark target/spider, not a Toyota emblem.
- Suggested fix: dome the cap and round its edge; put cap material in the same paint family as
  spokes (slightly smoother, not white). Enlarge the badge (outer width ~28-30% of cap), thicken
  the tubes slightly, use cap-like silver material, raise it ~1 mm, and keep the three-ellipse
  Toyota layout (outer horizontal ellipse, inner horizontal ellipse, vertical ellipse).

### 4. Material and colour

- Photos: painted silver/pewter alloy, slightly warm neutral grey, satin/gloss paint; highlights are
  soft, no white chrome stripes, cap is not brighter than the spokes.
- Model: `alloy` 0x878c91 roughness .38 metalness .82, `lipAlloy` 0x989da1, `capAlloy` 0x898e93
  with `RoomEnvironment` (intensity .7) make the wheel look like cold bluish polished chrome with
  harsh white/dark contrast.
- Suggested fix: lower metalness (~0.3-0.45), tune roughness (~0.4-0.5), use a neutral/warm silver
  (e.g. around 0x8e8f8c-0x979893), keep lip/ring/cap in the same family with small variation.
  Compare in the side view with the photo overlay and in close-ups under the same lighting.

### 5. What is visible through the windows (rotor, caliper, cavity)

- Photos (on-car side view): windows are mostly dark cavity; brake parts are subtle and appear
  mainly in the lower windows; no big flat light disc filling the windows.
- Model: flat `rotorGeometry` circle radius .128 (about 58% of rim radius) at z .006 in light
  `rotorMat` 0x3e4246, `rotorHubGeometry` radius .062, and a `caliper` capsule at (.101, angle .31)
  that shows as a light grey pill in the right window. Windows read as half-filled with light grey
  with a sharp circular edge.
- Suggested fix: darken rotor/hub/caliper and push them deeper; shrink the rotor disc or make it
  read as dark; hide/tuck the caliper behind a spoke or make it much subtler; keep windows dark
  with only faint metallic hints in the lower openings.

### 6. Depth / relief in 3/4 view

- Photos (cresta-wheel-3.jpg): face is fairly flat; spokes are thin plates with a soft top, cap
  sits only a few mm above spoke roots, flange only slightly above the spokes.
- Model: in angled renders (wc2.png) the wheel looks deep and puffy: domed spokes bulge, the cap
  sits on a tall drum, the lip sticks out as a tube.
- Suggested fix: reduce spoke dome height and overall dish (flatten `zTop` growth, lower the cap
  drum / round it off, keep flange close to spoke face). Re-check with an angled camera.

### 7. Valve stem

- Photos (cresta-wheel-1/2): valve is in the lower-right window near the outer rim edge, visible as
  a short stem with a round cap, angled/leaning against the rim well, not a barely-visible dot.
- Model: cylinder along the wheel axis (`valveStemGeometry` radius .004, length .026 at z .017,
  dark rubber + dark cap 0x35383b) at `VALVE_ANGLE = -PI*.3`, `VALVE_RADIUS = R-.052`; in face-on
  render it is only a tiny dark dot.
- Suggested fix: tilt the stem obliquely (leaning towards the rim/away from the hub, as in the
  photo), slightly larger and lighter/metallic cap, keep it in the same lower-right window near the
  lip so it is recognizable but unobtrusive.

## Verification

- Serve the repo root: `python3 -m http.server 8765 --bind 127.0.0.1` from the repository root.
- Render close-ups with headless Chrome via `tasks/alloy-wheels/shot.mjs` (copied helper; a copy
  also lives in `.tmp/wheel-check/shot.mjs`):
  `node tasks/alloy-wheels/shot.mjs "<url>#cam=x,y,z,tx,ty,tz" out.png 4000 "" 1000 1000`
  (put `#cam` in the first argument; `main.js` reads it only at page load, so a later `goto:` with a new hash does nothing)
  - Front wheel face-on: `#cam=-1.587,0.3065,2.85,-1.587,0.3065,0.85`
  - Front wheel 3/4: `#cam=-2.35,0.85,2.55,-1.587,0.3065,0.85`
  - Rear wheel face-on: `#cam=1.276,0.3065,2.85,1.276,0.3065,0.85`
  - `minDistance` in free view is 2, so the camera cannot get closer than 2 m from the target.
  - Side view with overlay: load page, click `button[data-view=side]`; uncheck `#compare` to see
    the model alone, leave it checked for the photo-overlay check.
- Useful earlier screenshots (temporary, in `.tmp/wheel-check/`): `wc1.png` (front straight),
  `wc2.png` (front angled), `wc3.png` (rear straight), `cmp_side.png` (side-photo wheel vs model
  side-by-side zoom), `model_rim_zoom.png`, `ref_w1.png`, `ref_w2.png`, `grid_w2.png`,
  `grid_cont.png`. `.tmp/` is gitignored and may be cleaned; recreate if missing.
- Acceptance checks: face-on silhouette vs `cresta-wheel-2.jpg` (flat-top spokes, triangular
  windows, badge size/colour, no gap at rim); 3/4 view vs `cresta-wheel-3.jpg` (flat shallow face);
  side view wheel zoom vs `cresta-9-wheel-contours.png` (orientation, dark windows, overall tone);
  both front and rear wheels and both sides of the car.

## Repo constraints

- HTML/CSS/vanilla JS + Three.js only; no external libraries, no external assets for textures.
- Temp files/scripts/screenshots go in `.tmp/` only; do not leave temp files in project folders.
- Keep the existing iterations (`index.html?it=1` ... `index.html?it=6`) working.
