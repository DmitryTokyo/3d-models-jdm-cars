import * as THREE from 'three';
import { gapRibbon } from './hood.js';
import { createRearWrap } from './rearWrap.js';
import { createContours } from './contours.js';
import { CAR_PAINTS, createBodyPaint, createNightStudio, createShowroomStudio, applyBodyPaint } from './paint.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Outlines are in pixels of the side photo cresta-9 (the car faces left).
const SIDE = { cx: 503, ground: 484, scale: 199 };
const TOP = [[30,372],[34,365],[41,361],[43,343],[53,335],[90,324],[150,311],[220,301],[300,292],[318,287],[350,268],
  [390,242],[420,228],[445,220],[500,214],[560,211],[620,212],[670,216],[697,221],[720,233],[760,251],[800,265],[825,273],
  [880,276],[940,281],[955,285],[963,305],[966,345],[975,354],[976,385]];
const BOTTOM = [[30,415],[40,441],[115,446],[265,444],[682,445],[838,435],[900,424],[945,418],[966,412],[976,385]];
const WHEELS = [187, 757];
const WHEEL_Y = 423, ARCH_R = 75;
// Wheel outline traced on the side photo (cresta-9-wheel-contours.png): the tire radius is
// 67.3 px around the hub and the bottom is flattened by 5.8 px at the ground (py 484.5).
const TIRE_R = 67.3, TIRE_SQUASH = 5.8;
// The rim edge traced on the same file is 46.1 px from the hub.
const RIM_R = 46.1;
// Tyre width: the real 205/55R16 is 205 mm, or 0.2194 m at the scale of the traced wheel
// (67.3 px / 199 px/m against the real 315.95 mm radius). The outer sidewall stays at z .855.
const TIRE_WIDTH = .2194, TIRE_Z = .855 - TIRE_WIDTH / 2;

// Half-width in meters by height in meters (front and rear photos).
const WIDTH = [[0,.80],[.2,.84],[.45,.875],[.65,.87],[.8,.85],[.9,.81],[1,.75],[1.15,.67],[1.28,.60],[1.4,.52]];

const toX = px => (px - SIDE.cx) / SIDE.scale;
const toY = py => (SIDE.ground - py) / SIDE.scale;

function lerp(table, v) {
  if (v <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [b, vb] = table[i], [a, va] = table[i - 1];
    if (v <= b) return va + (vb - va) * (v - a) / (b - a || 1);
  }
  return table.at(-1)[1];
}

// The polyline of the photo gives a crease at every point. Over the bonnet it is blurred
// into one smooth curve; the cowl and the roof keep their measured shape.
const SMOOTH_TO = 300, SMOOTH_FADE = 40, SIGMA = 22;
const blurred = (() => {
  const rows = [];
  for (let px = 0; px <= 1000; px++) {
    let sum = 0, weight = 0;
    for (let d = -SIGMA * 3; d <= SIGMA * 3; d++) {
      const w = Math.exp(-(d * d) / (2 * SIGMA * SIGMA));
      sum += lerp(TOP, px + d) * w;
      weight += w;
    }
    rows.push(sum / weight);
  }
  return rows;
})();
// From iteration 25 the windscreen, the roof and the rear window follow a smooth curve through the
// traced points: a cubic spline with continuous curvature. With straight lines between the points
// every segment was a flat band, and the light showed the roof as a row of strips. The ends keep the
// slope of their outer segments, so the creases at the base of the windscreen and the rear window stay.
const CABIN_FROM = 350, CABIN_TO = 825;
const cabin = (() => {
  const pts = TOP.filter(([px]) => px >= CABIN_FROM && px <= CABIN_TO);
  const n = pts.length, x = pts.map(p => p[0]), y = pts.map(p => p[1]);
  const h = x.slice(1).map((v, i) => v - x[i]);
  const s0 = (y[1] - y[0]) / h[0], s1 = (y[n - 1] - y[n - 2]) / h[n - 2];
  // Clamped spline: solve for the second derivatives m (tridiagonal system).
  const a = [], b = [], c = [], d = [];
  for (let i = 0; i < n; i++) {
    const hl = h[i - 1] ?? 0, hr = h[i] ?? 0;
    const sl = i ? (y[i] - y[i - 1]) / hl : s0, sr = i < n - 1 ? (y[i + 1] - y[i]) / hr : s1;
    a.push(hl); b.push(2 * (hl + hr)); c.push(hr); d.push(6 * (sr - sl));
  }
  for (let i = 1; i < n; i++) {
    const k = a[i] / b[i - 1];
    b[i] -= k * c[i - 1]; d[i] -= k * d[i - 1];
  }
  const m = new Array(n);
  m[n - 1] = d[n - 1] / b[n - 1];
  for (let i = n - 2; i >= 0; i--) m[i] = (d[i] - c[i] * m[i + 1]) / b[i];
  return px => {
    let i = 0;
    while (i < n - 2 && px > x[i + 1]) i++;
    const t = px - x[i], u = x[i + 1] - px, hi = h[i];
    return (m[i] * u ** 3 + m[i + 1] * t ** 3) / (6 * hi)
      + (y[i] / hi - m[i] * hi / 6) * u + (y[i + 1] / hi - m[i + 1] * hi / 6) * t;
  };
})();
// The rear glass keeps its slope right down to the front edge of the boot.
function topAt(px) {
  if (ITERATION >= 40 && px >= 680 && px <= CABIN_TO) {
    const t = (px-700)/125;
    const screen = 223 + 56*t - 6*t*t;
    return toY(THREE.MathUtils.lerp(cabin(px),screen,THREE.MathUtils.smoothstep(px,680,715)));
  }
  if (ITERATION >= 25 && px >= CABIN_FROM && px <= CABIN_TO) return toY(cabin(px));
  const raw = lerp(TOP, px);
  const k = Math.min(1, Math.max(0, (SMOOTH_TO + SMOOTH_FADE - px) / SMOOTH_FADE));
  const i = Math.min(999, Math.max(0, Math.floor(px)));
  const smooth = blurred[i] + (blurred[i + 1] - blurred[i]) * (px - i);
  return toY(raw + (smooth - raw) * k);
}
function bottomAt(px) {
  let y = toY(lerp(BOTTOM, px));
  for (const wx of WHEELS) {
    const d = px - wx;
    if (Math.abs(d) < ARCH_R) y = Math.max(y, toY(WHEEL_Y - Math.sqrt(ARCH_R ** 2 - d * d)));
  }
  return y;
}
// Cubic sections share their slopes. The two close samples at the door shoulder
// keep its highlight narrow while the broad lower panels curve continuously.
const FLANK = [
  // height, half width, slope
  [0,.80,.20], [.2,.84,.20], [.45,.875,.035], [.65,.87,-.085],
  [.78,.853,-.17], [.82,.842,-.36], [.9,.81,-.49],
  [1,.75,-.58], [1.15,.67,-.54], [1.28,.60,-.59], [1.4,.52,-.67]
];
function flankWidth(y) {
  let i = 1;
  while (i < FLANK.length-1 && y > FLANK[i][0]) i++;
  const [a,w0,m0] = FLANK[i-1], [b,w1,m1] = FLANK[i];
  const t = (y-a)/(b-a);
  return w0 + (w1-w0)*t*t*(3-2*t) + (b-a)*t*(1-t)*(m0*(1-t)-m1*t);
}

// The body narrows towards both ends when seen from above.
function halfWidth(px, y) {
  const end = Math.min(1, Math.min(px - 30, 976 - px) / 130);
  const width = (ITERATION >= 39 ? flankWidth(y) : lerp(WIDTH, y)) * (.86 + .14 * Math.sin(end * Math.PI / 2));
  if (ITERATION < 34 || px <= 808 || px >= 960) return width;
  // Fade the bumper shoulder and lower return into the wheel arch (side photo 9).
  const smooth = THREE.MathUtils.smoothstep;
  const weight = smooth(px,808,927) * (1-smooth(px,938,960));
  const py = SIDE.ground - y*SIDE.scale;
  const line = py - 5 * (1-weight);
  const shoulderEnd = ITERATION >= 48
    ? 359 - 3*smooth(px,927,940) - 3*smooth(px,945,972)
    : 356;
  const shoulder = .024 * smooth(line,ITERATION >= 48 ? 346 : 343,shoulderEnd) * (1-smooth(line,378,399));
  const lip = .009 * smooth(line,397,403) - .014 * smooth(line,404,410);
  // Iteration 48: a soft crease highlight under the rear wing (side photo py 283).
  const upper = ITERATION >= 48
    ? .006 * Math.exp(-(((py - 283)/2)**2)) * smooth(px,890,905) * (1-smooth(px,930,948))
    : 0;
  return width + weight * (shoulder + lip) + upper;
}

// Vertical extent of the cross-section at one station.
function section(px) {
  const top = topAt(px), bottom = Math.min(bottomAt(px), top - .02);
  const flatten = ITERATION >= 35 ? THREE.MathUtils.smoothstep(px,895,958) : 0;
  const crown = Math.min(.045 - .036*flatten, (top - bottom) / 3);
  return { top, bottom, crown, edge: top - crown };
}

// Each station along the car is one closed cross-section ring.
const ITERATION = Number(document.body.dataset.iteration || 1);
// From iteration 14 the body behind the rear arch ends higher (photos 7 and 8: the bumper corner is
// about 0.33 m above the floor there, and the mud flap hangs from it). The side photo traced 0.25 m.
if (ITERATION >= 14) { BOTTOM[5] = [838, 418]; BOTTOM[6] = [900, 416]; }
// The horizontal crease runs just above the lamps. Keep the last strip nearly vertical.
if (ITERATION >= 35) TOP.splice(TOP.length-6, 3,
  [940,278],[950,279],[954,280],[956,282],[962.5,298],[963,299],[963.3,307]);
else if (ITERATION >= 34) TOP.splice(TOP.length-4, 1, [961,295], [964,302]);
const rearDrop = ITERATION >= 32 ? .05 : 0;
if (ITERATION >= 31) {
  const offset = rearDrop * SIDE.scale;
  BOTTOM.splice(6, 3, [900, 405 + offset * .65], [937, 398 + offset], [966, 396 + offset]);
}
// Iteration 46 wraps the tail lamp and the body corner above it around the wing on one
// large-radius plan curve (rearWrap.js). Iteration 47 flattens the top edge to the photo slope.
const rearWrap = ITERATION >= 46 ? createRearWrap({ halfWidth, toY, scale: SIDE.scale, slope47: ITERATION >= 47 }) : null;
const NOSE = 100;                 // iteration 3 builds its own nose up to this column

// Centres of the painted surrounds in the side photo. The belt line rises towards the rear.
const handles = ITERATION >= 38 ? [{x:496,y:319,lock:true},{x:711,y:310,lock:false}] : [];
// Viewed from above, the joint bows slightly towards the rear in the middle.
function deckX(px,z) {
  const blend = THREE.MathUtils.smoothstep(px,700,825)*(1-THREE.MathUtils.smoothstep(px,825,905));
  return toX(px - 10*blend*(z/.67)**2);
}
// Trace the finished cross-sections so the gap follows the roll down to the lamps.
function addBootGaps(columns,rings,rows,across) {
  const first = columns.indexOf(CABIN_TO), last = ITERATION >= 42 ? columns.length - 1 : columns.indexOf(963.3);
  const trim = {width:.0065, dark:true};
  const paths = [[],[]];
  for (let i = first; i <= last; i++) {
    const ring = rings[i];
    const z = .594 + .058 * Math.min(1,(columns[i]-CABIN_TO)/125);
    let j = rows;
    while (j < rows+across/2 && ring[j+1][2] > z) j++;
    const a = new THREE.Vector3(...ring[j]), b = new THREE.Vector3(...ring[j+1]);
    const point = a.lerp(b,(a.z-z)/(a.z-b.z));
    paths[0].push(point);
    paths[1].push(new THREE.Vector3(point.x,point.y,-point.z));
  }
  for (const path of paths) {
    const normals = path.map((p,i) => {
      const tangent = path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(0,i-1)]);
      return new THREE.Vector3(-tangent.y,tangent.x,0).normalize();
    });
    gapRibbon(scene,path,normals,trim);
  }
  // Close the outline along the seal and just above the light strip.
  for (const i of (ITERATION >= 42 ? [first] : [first,last])) {
    const end = i === first ? 0 : paths[0].length-1;
    const points = [paths[0][end]];
    for (const xyz of rings[i].slice(rows,rows+across+1)) {
      if (Math.abs(xyz[2]) < points[0].z) points.push(new THREE.Vector3(...xyz));
    }
    points.push(paths[1][end]);
    const normal = i === first ? new THREE.Vector3(0,1,0) : new THREE.Vector3(1,0,0);
    gapRibbon(scene,points,points.map(() => normal),trim);
  }
}

function bodyGeometry() {
  const start = ITERATION >= 3 ? NOSE - 1.5 : 30;   // overlaps the nose, so no crack shows
  const ROWS = ITERATION >= 34 ? 80 : 36, ACROSS = 32;
  const columns = Array.from({length:421}, (_,i) => start + (976-start)*i/420);
  if (ITERATION >= 35) {
    columns.push(...TOP.filter(([x]) => x >= 950 && x <= 963.3).map(([x]) => x));
    if (ITERATION >= 40) columns.push(CABIN_TO);
    columns.sort((a,b) => a-b);
  }
  if (ITERATION >= 42) {
    columns.splice(columns.findIndex(px => px > 961.5));
    columns.push(961.5);
  }
  if (ITERATION >= 46) {
    // Denser columns across the rounded rear corner so the body wrap is smooth.
    const kept = columns.filter(px => px < 946.5);
    columns.length = 0;
    columns.push(...kept);
    for (let i = 0; i <= 14; i++) columns.push(946.5 + (961.5 - 946.5) * i / 14);
  }
  const STATIONS = columns.length-1;
  const rings = [];
  for (const px of columns) {
    const { bottom, crown, edge } = section(px);
    const ring = [];
    const x = toX(px);
    // Clip the lower rows to the wheel opening instead of pulling every row
    // upwards with the arch. Keep equal heights across the door shoulder.
    function sideHeight(r) {
      if (ITERATION < 39) return bottom + (edge-bottom)*r/ROWS;
      const belt = Math.min(.96,edge-.02);
      const base = Math.min(toY(lerp(BOTTOM,px)),belt);
      const y = r <= 64 ? base+(belt-base)*r/64 : belt+(edge-belt)*(r-64)/(ROWS-64);
      return Math.max(bottom,y);
    }
    for (let r = 0; r <= ROWS; r++) {               // right side, upwards
      const y = sideHeight(r);
      ring.push([x, y, halfWidth(px, y)]);
    }
    const wTop = halfWidth(px, edge);
    for (let a = 1; a < ACROSS; a++) {              // crowned top
      const t = 1 - 2 * a / ACROSS;
      ring.push([x, edge + crown * Math.sqrt(1 - t * t), wTop * t]);
    }
    for (let r = ROWS; r >= 0; r--) {               // left side, downwards
      const y = sideHeight(r);
      ring.push([x, y, -halfWidth(px, y)]);
    }
    const wLow = halfWidth(px, bottom);
    for (let a = 1; a < ACROSS; a++) ring.push([x, bottom, wLow * (2 * a / ACROSS - 1)]);
    if (ITERATION >= 40 && px > 700 && px < 905) {
      for (const point of ring) {
        const blend = THREE.MathUtils.smoothstep(point[1],edge-.08,edge);
        point[0] = THREE.MathUtils.lerp(x,deckX(px,point[2]),blend);
      }
    }
    // Leave room behind the bumper for the recessed number plate.
    if (ITERATION >= 31 && px > 937) {
      for (const point of ring) {
        const blend = Math.min(1, Math.max(0, (toY(343) - point[1]) / .045));
        point[0] -= blend * (px - 937) * .62 / SIDE.scale;
      }
    }
    if (ITERATION >= 34 && ITERATION < 42 && px > 947) {
      // Tuck the old end cap behind the lens and the bumper shelf.
      for (const point of ring) {
        const py = SIDE.ground - point[1]*SIDE.scale;
        const inset = ITERATION >= 35 ? THREE.MathUtils.smoothstep(py,306,310) : THREE.MathUtils.smoothstep(py,299,305);
        const limit = toX(964 + .075*(py-302) - 3*inset);
        const radius = THREE.MathUtils.smoothstep(px,947,964);
        const side = THREE.MathUtils.smoothstep(Math.abs(point[2]),.64,.74);
        point[0] = Math.min(point[0],limit) - .022 * radius * side;
        point[2] *= 1 - .073 * radius**2 * (ITERATION >= 35 ? .55 + .45*inset : 1);
      }
    }
    // Iteration 45 rounds the rear corner of the body in plan so the lens can wrap
    // around it with a wide radius instead of a tight crease.
    if (ITERATION >= 45 && ITERATION < 46 && px > 946) {
      const f = 1 - .085 * THREE.MathUtils.smootherstep(px, 946, 961.5);
      for (const point of ring) point[2] *= f;
    }
    // Iteration 46: the body corner above the lamp follows the same smooth wrap as the lens,
    // so the highlight rolls around the corner instead of creasing at the lamp edge.
    if (ITERATION >= 46 && px > rearWrap.join) {
      const wTop = halfWidth(px, edge), wLow = halfWidth(px, bottom);
      const topZ = rearWrap.body(px, edge), lowZ = rearWrap.body(px, bottom);
      for (const point of ring) {
        if (point[1] > edge + 1e-9) point[2] *= topZ / wTop;
        else if (Math.abs(point[2]) >= halfWidth(px, point[1]) - 1e-9)
          point[2] = Math.sign(point[2]) * rearWrap.body(px, point[1]);
        else point[2] *= lowZ / wLow;
      }
    }
    rings.push(ring);
  }

  if (ITERATION >= 41) addBootGaps(columns,rings,ROWS,ACROSS);
  const size = rings[0].length;
  const positions = rings.flat(2);
  const index = [];
  for (let i = 0; i < STATIONS; i++) {
    const px = (columns[i] + columns[i+1])/2;
    const handle = handles.find(h => Math.abs(px-h.x) < 15);
    for (let j = 0; j < size; j++) {
      // Hide the cut edges under the surround. Leave the recess open on both sides.
      if (handle && (j < ROWS || (j >= ROWS+ACROSS && j < 2*ROWS+ACROSS))) {
        const y = (rings[i][j][1] + rings[i+1][j+1][1])/2;
        const py = SIDE.ground - y*SIDE.scale;
        if (Math.abs(py-handle.y+.04*(px-handle.x)) < 6.15) continue;
      }
      const a = i * size + j, b = i * size + (j + 1) % size;
      index.push(a, a + size, b, b, a + size, b + size);
    }
  }
  for (const [i, flip] of [[0, false], [STATIONS, true]].slice(ITERATION >= 3 ? 1 : 0)) {   // end caps
    const ring = rings[i];
    const base = ITERATION >= 42 ? positions.length / 3 : i * size;
    if (ITERATION >= 42) for (const p of ring) positions.push(p[0], p[1], p[2]);   // crisp rear edge, no rolled highlight
    const centre = positions.length / 3;
    positions.push(ring[0][0], (ring[0][1] + ring[ROWS][1]) / 2, 0);
    for (let j = 0; j < size; j++) {
      const a = base + j, b = base + (j + 1) % size;
      index.push(centre, ...(flip ? [b, a] : [a, b]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  if (ITERATION >= 39) {
    // The arch lifts the bottom of a ring by several centimetres in one step.
    // Take slopes at fixed x and y instead of averaging those skewed triangles.
    const normal = new THREE.Vector3();
    const attribute = geometry.attributes.normal;
    const h = .002;
    for (let i = 0; i < columns.length; i++) {
      const px = columns[i];
      const weight = 1 - THREE.MathUtils.smoothstep(px,920,936);
      if (!weight) continue;
      for (let row = 0; row < ROWS; row++) {
        const y = rings[i][row][1];
        const dx = halfWidth(px+h*SIDE.scale,y)-halfWidth(px-h*SIDE.scale,y);
        const dy = halfWidth(px,y+h)-halfWidth(px,y-h);
        for (const side of [1,-1]) {
          const id = i*size + (side === 1 ? row : 2*ROWS+ACROSS-row);
          normal.set(-dx,-dy,side*2*h).normalize();
          if (weight < 1) normal.lerp(new THREE.Vector3().fromBufferAttribute(attribute,id),1-weight).normalize();
          attribute.setXYZ(id,normal.x,normal.y,normal.z);
        }
      }
    }
  }
  geometry.userData.ringSize = size;
  if (ITERATION >= 44) {
    geometry.userData.columns = columns;
    geometry.userData.rows = ROWS;
  }
  return geometry;
}

// The nose and the body are separate meshes, so each computed its own normals and the light
// breaks along every seam. Vertices at the same place get one averaged normal.
function weldNormals(body, parts) {
  const key = (g, i) => [0, 1, 2].map(k => Math.round(g.attributes.position.getComponent(i, k) * 1e4)).join();
  const groups = new Map();
  for (const g of parts) {                                  // identical vertices of the nose parts
    for (let i = 0; i < g.attributes.position.count; i++) {
      const k = key(g, i);
      (groups.get(k) ?? groups.set(k, []).get(k)).push([g, i]);
    }
  }
  const sum = new THREE.Vector3();
  const average = list => {
    sum.set(0, 0, 0);
    for (const [g, i] of list) sum.add(new THREE.Vector3().fromBufferAttribute(g.attributes.normal, i));
    sum.normalize();
    for (const [g, i] of list) g.attributes.normal.setXYZ(i, sum.x, sum.y, sum.z);
  };
  groups.forEach(average);
  // Seam: every nose vertex on the join takes the normal interpolated along the first body ring,
  // so the light runs across the seam without a break.
  const join = toX(NOSE);
  const pa = body.attributes.position, na = body.attributes.normal;
  const ring = pa.count ? Array.from({ length: body.userData.ringSize }, (_, i) => i) : [];
  const p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  for (const g of parts) {
    const pos = g.attributes.position, nor = g.attributes.normal;
    for (let j = 0; j < pos.count; j++) {
      if (Math.abs(pos.getX(j) - join) > .004) continue;
      r.fromBufferAttribute(pos, j);
      let best = Infinity;
      for (const i of ring) {
        const k = (i + 1) % ring.length;
        p.fromBufferAttribute(pa, i); q.fromBufferAttribute(pa, k);
        d.subVectors(q, p);
        const t = Math.min(1, Math.max(0, m.subVectors(r, p).dot(d) / (d.lengthSq() || 1)));
        const dist = m.copy(p).addScaledVector(d, t).distanceToSquared(r);
        if (dist < best) {
          best = dist;
          n.fromBufferAttribute(na, i).lerp(m.fromBufferAttribute(na, k), t).normalize();
        }
      }
      nor.setXYZ(j, n.x, n.y, n.z);
    }
  }
  blurBand(body, parts, join);
}

// The rear bumper shell meets the body at the seam behind the tail lamp. Its geometry is
// matched there, and the shell normals on the seam take the body's normals, fading into the
// shell's own normals over a narrow band, so reflections run across the seam as on one panel.
function weldRearSeam(body, shell) {
  const size = body.userData.ringSize, rows = body.userData.rows, columns = body.userData.columns;
  const bp = body.attributes.position, bn = body.attributes.normal;
  const triangles = [];
  const v = i => new THREE.Vector3().fromBufferAttribute(bp, i);
  for (let c = 0; c < columns.length - 1; c++) {
    if (columns[c] < 920) continue;
    for (let r = 0; r < rows; r++) {
      const a = c * size + r, b = (c + 1) * size + r, d = c * size + r + 1, e = (c + 1) * size + r + 1;
      triangles.push([a, b, d], [d, b, e]);
    }
  }
  const tri = triangles.map(([ia, ib, ic]) => {
    const a = v(ia), b = v(ib), c = v(ic);
    return { a, b, c, na: new THREE.Vector3().fromBufferAttribute(bn, ia),
      nb: new THREE.Vector3().fromBufferAttribute(bn, ib), nc: new THREE.Vector3().fromBufferAttribute(bn, ic) };
  });
  const normalAt = (x, y) => {
    for (const t of tri) {
      const v0x = t.b.x - t.a.x, v0y = t.b.y - t.a.y, v1x = t.c.x - t.a.x, v1y = t.c.y - t.a.y;
      const den = v0x * v1y - v1x * v0y;
      if (Math.abs(den) < 1e-12) continue;
      const u = ((x - t.a.x) * v1y - v1x * (y - t.a.y)) / den;
      const w = (v0x * (y - t.a.y) - (x - t.a.x) * v0y) / den;
      if (u < -1e-4 || w < -1e-4 || u + w > 1 + 1e-4) continue;
      return new THREE.Vector3().copy(t.na).multiplyScalar(1 - u - w)
        .addScaledVector(t.nb, u).addScaledVector(t.nc, w).normalize();
    }
    return null;
  };
  const geometry = shell.geometry, uv = geometry.attributes.uv;
  const pos = geometry.attributes.position, nor = geometry.attributes.normal;
  const W = 480, H = 144;
  const BAND = .18;
  const seamN = [];
  for (const side of [1, -1]) {
    seamN[side] = [];
    for (let iy = 0; iy <= H; iy++) {
      const idx = iy * (W + 1) + (side === 1 ? 0 : W);
      const n = normalAt(pos.getX(idx), pos.getY(idx));
      if (n) { if (side === -1) n.z = -n.z; seamN[side][iy] = n; }
    }
  }
  for (let iy = 0; iy <= H; iy++) {
    for (let ix = 0; ix <= W; ix++) {
      const u = uv.getX(iy * (W + 1) + ix);
      const t = Math.abs(2 * u - 1), wing = (t - .89) / .11;
      if (wing <= 1 - BAND) continue;
      const side = u < .5 ? 1 : -1;
      const target = seamN[side][iy];
      if (!target) continue;
      const q = Math.min(1, Math.max(0, (wing - (1 - BAND)) / BAND));
      const weight = q * q * (3 - 2 * q);
      const idx = iy * (W + 1) + ix;
      const raw = new THREE.Vector3().fromBufferAttribute(nor, idx);
      const s = raw.dot(target) >= 0 ? 1 : -1;
      const own = raw.clone().multiplyScalar(s);
      const n = own.lerp(target, weight).normalize().multiplyScalar(s);
      nor.setXYZ(idx, n.x, n.y, n.z);
    }
  }
  nor.needsUpdate = true;
}

// Iteration 54: the bumper shell is a grid whose columns change formula at fixed points of the
// corner (start of the round, start of the side wing). Each change is a small kink, and the coat
// drew it as a vertical light band. Its top rows under the lamp change the corner radius fast and
// rippled. A Gaussian blur of the grid points along the corner and down the top rows removes the
// kinks; the plate recess in the middle and the seam column stay as they are.
function smoothBumperGrid(shell) {
  const W = 480, H = 144, pos = shell.geometry.attributes.position;
  const smooth = THREE.MathUtils.smoothstep;
  const blur = (count, at, sigma, weightAt) => {
    const src = Array.from({ length: count }, (_, k) => new THREE.Vector3().fromBufferAttribute(pos, at(k)));
    const reach = Math.ceil(3 * sigma);
    for (let k = 0; k < count; k++) {
      const w = weightAt(k);
      if (!w) continue;
      const sum = new THREE.Vector3();
      let total = 0;
      for (let d = -reach; d <= reach; d++) {
        const j = Math.min(count - 1, Math.max(0, k + d)), g = Math.exp(-.5 * (d / sigma) ** 2);
        sum.addScaledVector(src[j], g);
        total += g;
      }
      const p = src[k].clone().lerp(sum.divideScalar(total), w);
      pos.setXYZ(at(k), p.x, p.y, p.z);
    }
  };
  // Along each row, over the round corner and the wing, not on the seam column.
  for (let iy = 0; iy <= H; iy++) {
    blur(W + 1, ix => iy * (W + 1) + ix, 5, ix => {
      const t = Math.abs(2 * ix / W - 1);
      return smooth(t, .6, .68) * (1 - smooth(t, .975, .995));
    });
  }
  // Down each column through the top rows under the lamp (py 342 to about 362).
  for (let ix = 0; ix <= W; ix++) {
    const t = Math.abs(2 * ix / W - 1);
    const across = smooth(t, .6, .68) * (1 - smooth(t, .975, .995));
    if (!across) continue;
    blur(H + 1, iy => iy * (W + 1) + ix, 4, iy => iy === 0 ? 0 : across * (1 - smooth(iy, 40, 52)));
  }
  pos.needsUpdate = true;
  shell.geometry.computeVertexNormals();
}

// Iteration 54: the quarter panel behind the rear wheel and the bumper corner under the lamp are
// built from many small terms (shoulder, lip, seam fit). Under the mirror clear coat of iteration
// 52 they read as dents: rings and ripples in the reflections. Here both panels are treated as one
// side surface z = f(x, y). A local plane fit with a long kernel along the car and a short one
// across it smooths the bumps but keeps the horizontal lines. The body, the bumper shell and the
// dark seam strip take the same smoothed surface, so the seam stays closed, and the normals come
// from the slope of the fit. The effect fades out towards the wheel arch, the lamp and the rear face.
function smoothRearCorner(body, shell, strips) {
  const SX = .07, SY = .012, CELL_X = 3 * SX, CELL_Y = 3 * SY;
  const smooth = THREE.MathUtils.smoothstep;
  const pxOf = x => x * SIDE.scale + SIDE.cx, pyOf = y => SIDE.ground - y * SIDE.scale;
  const seamEnd = py => 937 - 2 * smooth(py, 345, 356) + 2 * smooth(py, 378, 390);
  // Weight of a vertex: 0 outside the corner, 1 in the middle of it.
  const weightOf = (x, y, nz) => {
    const px = pxOf(x), py = pyOf(y);
    return smooth(px, 832, 872) * smooth(py, 341, 349) * smooth(Math.abs(nz), .6, .85);
  };
  const items = [];
  for (const [g, kind] of [[body.geometry ?? body, 'body'], [shell.geometry, 'shell']]) {
    const pos = g.attributes.position, nor = g.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (Math.abs(z) < .5 || pxOf(x) < 820) continue;
      const nz = Math.abs(nor.getZ(i));
      const w = weightOf(x, y, nz);
      // Body vertices behind the seam sit under the bumper shell: they follow, but give no samples.
      const hidden = kind === 'body' && pxOf(x) > seamEnd(pyOf(y)) + .3;
      items.push({ g, i, x, y, z, w, hidden, sample: nz > .5 && !hidden });
    }
  }
  const grid = new Map();
  const key = (side, cx, cy) => `${side},${cx},${cy}`;
  for (const it of items) {
    if (!it.sample) continue;
    const k = key(Math.sign(it.z), Math.floor(it.x / CELL_X), Math.floor(it.y / CELL_Y));
    (grid.get(k) ?? grid.set(k, []).get(k)).push(it);
  }
  // Weighted least squares of |z| = a + b dx + c dy around (x, y).
  const fit = (x, y, side) => {
    let s0 = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0, sz = 0, sxz = 0, syz = 0;
    const cx = Math.floor(x / CELL_X), cy = Math.floor(y / CELL_Y);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const o of grid.get(key(side, cx + i, cy + j)) ?? []) {
        const dx = o.x - x, dy = o.y - y;
        const w = Math.exp(-.5 * ((dx / SX) ** 2 + (dy / SY) ** 2));
        if (w < 1e-4) continue;
        const z = Math.abs(o.z);
        s0 += w; sx += w * dx; sy += w * dy; sxx += w * dx * dx; sxy += w * dx * dy; syy += w * dy * dy;
        sz += w * z; sxz += w * dx * z; syz += w * dy * z;
      }
    }
    if (s0 < 1e-6) return null;
    const m = new THREE.Matrix3().set(s0, sx, sy, sx, sxx, sxy, sy, sxy, syy);
    if (Math.abs(m.determinant()) < 1e-18) return null;
    const v = new THREE.Vector3(sz, sxz, syz).applyMatrix3(m.invert());
    return { f: v.x, fx: v.y, fy: v.z };
  };
  const touched = new Set();
  const results = items.filter(it => it.w > 0).map(it => ({ it, r: fit(it.x, it.y, Math.sign(it.z)) }));
  for (const { it, r } of results) {
    if (!r) continue;
    const side = Math.sign(it.z), pos = it.g.attributes.position, nor = it.g.attributes.normal;
    const target = it.hidden ? Math.min(Math.abs(it.z), r.f - .002) : r.f;
    pos.setZ(it.i, side * (Math.abs(it.z) + (target - Math.abs(it.z)) * it.w));
    const own = new THREE.Vector3().fromBufferAttribute(nor, it.i);
    const n = new THREE.Vector3(-r.fx, -r.fy, side).normalize();
    if (own.dot(n) < 0) n.negate();
    n.lerp(own, 1 - it.w).normalize();
    nor.setXYZ(it.i, n.x, n.y, n.z);
    touched.add(it.g);
  }
  // The dark strip in the seam lies 1 mm above the surface.
  for (const strip of strips) {
    const pos = strip.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), side = Math.sign(z);
      const w = weightOf(x, y, 1), r = w > 0 && fit(x, y, side);
      if (r) pos.setZ(i, side * (Math.abs(z) + (r.f + .001 - Math.abs(z)) * w));
    }
    pos.needsUpdate = true;
    strip.geometry.computeBoundingSphere();
  }
  for (const g of touched) {
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
    g.computeBoundingSphere();
  }
}

// The curvature changes a little at the join and the light shows it as a soft stripe. In a
// narrow band on both sides the normals are blurred, so the shading runs on without it.
function blurBand(body, parts, join) {
  const BAND = .16, SIGMA = .035, CELL = .07;
  const items = [];
  const pick = (g, limit) => {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const d = Math.abs(pos.getX(i) - join);
      if (d < limit) items.push({ g, i, d, p: new THREE.Vector3().fromBufferAttribute(pos, i), n: new THREE.Vector3().fromBufferAttribute(g.attributes.normal, i) });
    }
  };
  pick(body, BAND);
  parts.forEach(g => pick(g, BAND));
  const cell = v => Math.floor(v / CELL);
  const grid = new Map();
  for (const it of items) {
    const k = `${cell(it.p.x)},${cell(it.p.y)},${cell(it.p.z)}`;
    (grid.get(k) ?? grid.set(k, []).get(k)).push(it);
  }
  const out = items.map(it => {
    const sum = new THREE.Vector3();
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const o of grid.get(`${cell(it.p.x) + dx},${cell(it.p.y) + dy},${cell(it.p.z) + dz}`) ?? []) {
        let w = Math.exp(-it.p.distanceToSquared(o.p) / (2 * SIGMA * SIGMA));
        // Iteration 53: the side and the top of the wing meet at a sharp shoulder. Mixing their
        // normals tipped the shoulder up near the join and back further on, a dent over the lamp.
        if (ITERATION >= 53) w *= THREE.MathUtils.smoothstep(it.n.dot(o.n), .85, .97);
        sum.addScaledVector(o.n, w);
      }
    }
    const t = it.d / BAND, weight = 1 - t * t * (3 - 2 * t);
    return sum.normalize().multiplyScalar(weight).addScaledVector(it.n, 1 - weight).normalize();
  });
  items.forEach((it, k) => it.g.attributes.normal.setXYZ(it.i, out[k].x, out[k].y, out[k].z));
  [body, ...parts].forEach(g => { g.attributes.normal.needsUpdate = true; });
}

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
if (ITERATION >= 52) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .95;
}
const scene = new THREE.Scene();
const hemisphere = new THREE.HemisphereLight(0xffffff, ITERATION >= 7 ? 0xb8b4aa : 0x223044, ITERATION >= 52 ? .5 : 1.6);
scene.add(hemisphere);
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(-3, 5, 4);
scene.add(sun);

// Physical, so iteration 18 can add a clear coat. With no coat it renders as the standard material.
// From iteration 50 the body paint is the pearl material of paint.js, chosen from a list.
const paintUniforms = { uPearl: { value: 0 } };
const paint = ITERATION >= 50
  ? createBodyPaint(paintUniforms)
  : new THREE.MeshPhysicalMaterial({ color: 0x2f9c8f, metalness: .35, roughness: .38, side: THREE.DoubleSide });
const paintMaps = { night: null, green: null, studio: null };
const askedPaint = new URLSearchParams(location.hash.slice(1)).get('paint');
let paintKey = askedPaint && Object.hasOwn(CAR_PAINTS, askedPaint) ? askedPaint : 'night';
function applyPaintLook(key) {
  const look = applyBodyPaint(paint, key, paintMaps, ITERATION);
  paintUniforms.uPearl.value = look.pearl;
  // The nose shell is a clone of `paint` with its own polygon offset; it carries the same look.
  scene.traverse(o => {
    for (const m of o.material ? [].concat(o.material) : []) {
      if (m !== paint && m.userData.paintClone) applyBodyPaint(m, key, paintMaps, ITERATION);
    }
  });
}
const body = bodyGeometry();
scene.add(new THREE.Mesh(body, paint));
if (ITERATION >= 56) {
  // The body shell is open underneath. On the glossy studio floor the inner sides of the white
  // panels showed through as a glow under the bumpers, and the baked shadow lost its middle.
  // A dark underbody tray closes it just above the sill line.
  const tray = new THREE.Shape();
  // Iteration 57 ends the tray in front of the rear axle: behind it hang the suspension and
  // the exhaust under a higher boot floor.
  const [x0, x1, z, r] = [-2.05, ITERATION >= 57 ? 1.02 : 1.85, .8, ITERATION >= 57 ? .2 : .35];
  tray.moveTo(x0 + r, -z);
  tray.lineTo(x1 - r, -z);
  tray.quadraticCurveTo(x1, -z, x1, -z + r);
  tray.lineTo(x1, z - r);
  tray.quadraticCurveTo(x1, z, x1 - r, z);
  tray.lineTo(x0 + r, z);
  tray.quadraticCurveTo(x0, z, x0, z - r);
  tray.lineTo(x0, -z + r);
  tray.quadraticCurveTo(x0, -z, x0 + r, -z);
  // At a grazing angle the rough standard material still mirrored the bright studio, and the
  // tray showed as a light band under the rear bumper. From iteration 57 it has no reflection.
  const trayMat = ITERATION >= 57
    ? new THREE.MeshLambertMaterial({ color: 0x060708, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: .9, side: THREE.DoubleSide });
  const underbody = new THREE.Mesh(new THREE.ShapeGeometry(tray, 8).rotateX(Math.PI / 2), trayMat);
  underbody.position.y = .22;
  scene.add(underbody);
  if (ITERATION >= 57) addRearUnderside(trayMat);
}

// Under the rear bumper the photos (rear/cresta-7, left-side-rear/cresta-10) show dark parts:
// the boot floor with the spare wheel well, the fuel tank, the rear axle with the differential
// and the arms to the hubs, and the muffler on the right with the pipe to the tip.
function addRearUnderside(floorMat) {
  const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: .75, metalness: .4, envMapIntensity: .3 });
  const rusty = new THREE.MeshStandardMaterial({ color: 0x1d1b19, roughness: .9, metalness: .2, envMapIntensity: .2 });
  const part = (geometry, mat, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };
  const axleX = toX(WHEELS[1]), hubY = toY(WHEEL_Y);
  // Boot floor just above the bumper bottom, and the step down to the tray in front of it.
  part(new THREE.PlaneGeometry(1.3, 1.3).rotateX(Math.PI / 2), floorMat, 1.67, .37, 0);
  part(new THREE.PlaneGeometry(1.3, .15).rotateY(Math.PI / 2), floorMat, 1.02, .295, 0);
  // Fuel tank in front of the axle and the spare wheel well behind it.
  part(new THREE.BoxGeometry(.42, .14, 1.1), rusty, .8, .29, 0);
  part(new THREE.CylinderGeometry(.34, .32, .1, 32), rusty, 1.86, .32, .08);
  // Subframe across the car, the differential with its cover and the drive shafts to the hubs.
  part(new THREE.BoxGeometry(.09, .07, 1.25), dark, axleX - .17, .31, 0);
  part(new THREE.SphereGeometry(.12, 24, 16).scale(1.1, .85, 1), dark, axleX, .27, 0);
  part(new THREE.CylinderGeometry(.08, .08, .05, 24).rotateZ(Math.PI / 2), rusty, axleX + .12, .27, 0);
  part(new THREE.CylinderGeometry(.03, .03, 1.3, 12).rotateX(Math.PI / 2), dark, axleX, hubY - .02, 0);
  part(new THREE.CylinderGeometry(.04, .04, 1, 12).rotateZ(Math.PI / 2), dark, axleX - .6, .27, 0);
  for (const side of [-1, 1]) {
    // Lower arm from the subframe out to the hub, and the damper up into the arch.
    const arm = part(new THREE.BoxGeometry(.08, .035, .5), dark, axleX + .02, .2, side * .5);
    arm.rotation.x = side * -.12;
    const damper = part(new THREE.CylinderGeometry(.028, .028, .34, 12), dark, axleX - .07, .36, side * .6);
    damper.rotation.x = side * .15;
  }
  // Muffler on the right side and the pipe that ends at the chrome tip (details.js).
  const tipX = toX(980) - .25, tipY = toY(401) - rearDrop;
  part(new THREE.CylinderGeometry(.08, .08, .45, 32).scale(1, 1, 1.4).rotateZ(Math.PI / 2), rusty, 1.74, .28, -.42);
  const link = new THREE.Vector3(tipX, tipY, -.56).sub(new THREE.Vector3(1.96, .28, -.45));
  const pipe = part(new THREE.CylinderGeometry(.03, .03, link.length(), 12), dark, 1.96 + link.x / 2, .28 + link.y / 2, -.45 + link.z / 2);
  pipe.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), link.clone().normalize());
  part(new THREE.CylinderGeometry(.03, .03, 1.2, 12).rotateZ(Math.PI / 2), dark, 1.02, .2, -.36);
}

const rubber = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: .9 });
// Up to iteration 4 the tire is a solid extrusion across the tread width: a circle of TIRE_R,
// smoothly flattened near the ground contact.
function solidTireGeometry() {
  const r = TIRE_R / SIDE.scale, squash = TIRE_SQUASH / SIDE.scale;
  const profile = [];
  for (let i = 0; i < 72; i++) {
    const a = i * Math.PI / 36, down = Math.sin(a);
    const y = down > 0 ? down * r - squash * down ** 10 : down * r;
    profile.push(new THREE.Vector2(Math.cos(a) * r, -y));
  }
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(profile), { depth: TIRE_WIDTH, bevelEnabled: false, steps: 1, curveSegments: 1 });
  geometry.translate(0, 0, -TIRE_WIDTH / 2);
  return geometry;
}

// Iteration 5 follows the wheel photo (photos/wheels/cresta-wheel-4.png): the tire is hollow
// and its bead meets the rim lip level with the lip face, BEAD_INSET behind the widest point
// of the sidewall. From the bead the sidewall bows out to that widest point in a shallow
// bulge, then rolls over the shoulder into the tread. The section is revolved around the
// axle; at the ground the tread flattens by TIRE_SQUASH while the bead stays round.
const BEAD_INSET = .008;                    // 8 mm from the bead to the widest point of the sidewall
function hollowTireGeometry() {
  const rBead = RIM_R / SIDE.scale, rOut = TIRE_R / SIDE.scale;
  const squash = TIRE_SQUASH / SIDE.scale, half = TIRE_WIDTH / 2;
  const span = rOut - rBead, uMid = .4, uShoulder = .78;
  const zTread = .09;                       // half the tread width, tire-local z
  const section = [];
  for (let i = 0; i <= 10; i++) {           // sidewall: shallow bulge from the bead to the shoulder
    const u = uShoulder * i / 10;
    section.push([rBead + span * u, half - BEAD_INSET * ((u - uMid) / uMid) ** 2]);
  }
  const [rs, zs] = section.at(-1);
  const slope = -2 * BEAD_INSET * (uShoulder - uMid) / (uMid * uMid * span);   // dz/dr at the shoulder start
  const p1 = [rs + .009, zs + slope * .009], p2 = [rOut, zTread + .007], p3 = [rOut, zTread];
  for (let i = 1; i <= 6; i++) {            // shoulder: cubic Bezier round to the tread edge
    const t = i / 6, s = 1 - t;
    section.push([0, 1].map(k => s ** 3 * [rs, zs][k] + 3 * s * s * t * p1[k] + 3 * s * t * t * p2[k] + t ** 3 * p3[k]));
  }
  for (let i = 1; i <= 4; i++) section.push([rOut, zTread * (1 - i / 4)]);     // tread across to the centre
  // Closed loop round the section: the outer face, back along the inner face, then the hole for the rim.
  const loop = [...section.map(([r, z]) => [r, -z]), ...section.slice(0, -1).reverse()];
  const ANGLES = 96, SIZE = loop.length;
  const positions = [], index = [];
  for (let i = 0; i < ANGLES; i++) {
    const a = i * Math.PI * 2 / ANGLES, cos = Math.cos(a), sin = Math.sin(a);
    const flat = sin > 0 ? squash * sin ** 10 : 0;
    for (const [rho, z] of loop) {
      const u = Math.min(1, Math.max(0, (rho - rBead) / span));
      const r = rho - flat * u * u;         // the bead keeps its circle, the tread flattens
      positions.push(r * cos, -r * sin, z);
    }
  }
  for (let i = 0; i < ANGLES; i++) {
    for (let j = 0; j < SIZE; j++) {
      const a = i * SIZE + j, b = i * SIZE + (j + 1) % SIZE;
      const c = ((i + 1) % ANGLES) * SIZE + j, d = ((i + 1) % ANGLES) * SIZE + (j + 1) % SIZE;
      index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
// Iteration 6 builds the tire in tire.js: the same measured section, cut into a real tread
// pattern with sidewall lettering, a rim protector rib and contact patch bulge.
if (ITERATION >= 6) {
  const { buildRealisticTire } = await import('./tire.js');
  const { geometry, sidewallMaterial, treadMaterial } = buildRealisticTire({
    rimRadius: RIM_R / SIDE.scale, tireRadius: TIRE_R / SIDE.scale, width: TIRE_WIDTH,
    squash: TIRE_SQUASH / SIDE.scale, beadInset: BEAD_INSET, zTread: .09,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  for (const wx of WHEELS) {
    for (const z of [-TIRE_Z, TIRE_Z]) {
      const wheel = new THREE.Mesh(geometry, [sidewallMaterial, treadMaterial]);
      wheel.position.set(toX(wx), toY(WHEEL_Y), z);
      scene.add(wheel);
    }
  }
} else {
  const tire = ITERATION >= 5 ? hollowTireGeometry() : solidTireGeometry();
  for (const wx of WHEELS) {
    for (const z of [-TIRE_Z, TIRE_Z]) {
      const wheel = new THREE.Mesh(tire, rubber);
      wheel.position.set(toX(wx), toY(WHEEL_Y), z);
      scene.add(wheel);
    }
  }
}

if (ITERATION >= 2) {
  const { addDetails } = await import('./details.js');
  const details = addDetails({ scene, paint, toX, toY, halfWidth, section, wheels: WHEELS, wheelY: WHEEL_Y, scale: SIDE.scale, front: ITERATION === 2, fenderLine: ITERATION < 4, wheelWell: ITERATION >= 4, rimInside: ITERATION >= 5, valve: ITERATION >= 6, brakes: ITERATION >= 8, realBrakes: ITERATION >= 9, broadSpokes: ITERATION >= 10, domedFace: ITERATION >= 11, photoFace: ITERATION >= 12, lacquer: ITERATION >= 13, linerInBody: ITERATION >= 14, screenFrom: ITERATION >= 20 ? 314 : 325, screenReach: ITERATION >= 20 ? 1 : .9, wrapScreen: ITERATION >= 20, spokes: ITERATION >= 8 ? 6 : 5, flatSeams: ITERATION >= 26, sideLine: ITERATION < 27, smoothWindows: ITERATION >= 28, pillarScreen: ITERATION >= 28, shapedMirrors: ITERATION >= 29, rearLights: ITERATION >= 30, rearBumper: ITERATION >= 31, sculptedSpoiler: ITERATION >= 33, flushRear: ITERATION >= 34, tallerLid: ITERATION >= 35, tourerS: ITERATION >= 36, chromeBadges: ITERATION >= 37, handles, rearDrop, bootGaps: ITERATION >= 41, sleekRear: ITERATION >= 42, lampFit: ITERATION >= 43, seamFit: ITERATION >= 44, smoothLamp: ITERATION >= 45, wrapLamp: ITERATION >= 46, lampSlope: ITERATION >= 47, rearLines: ITERATION >= 48, doorSeams: ITERATION >= 49, wideGlass: ITERATION >= 57, deckX: ITERATION >= 40 ? deckX : null });
  if (ITERATION >= 54) smoothBumperGrid(details.bumperShell);
  if (ITERATION >= 44) weldRearSeam(body, details.bumperShell);
  if (ITERATION >= 54) smoothRearCorner(body, details.bumperShell, details.seamStrips);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .7;
  sun.intensity = ITERATION >= 52 ? 1.3 : 1.2;
  if (ITERATION >= 18 && ITERATION < 50) {
    // Deep bottle-green mica under a glossy clear coat: near-black pine green in shadow, emerald
    // jade where the light falls. Targets: shadow #0A1410, middle #132B21, glint #285642.
    paint.color.set(0x05301f);
    paint.metalness = .8;
    paint.roughness = .4;                                     // the mica layer scatters the light
    paint.clearcoat = 1;
    paint.clearcoatRoughness = .04;                            // the coat on top stays a mirror
    // A white room in the coat greys the whole body. The studio of the wheels is darker and has
    // a few bright soft boxes: the paint stays deep and the coat shows sharp glints.
    paint.userData.lacquer = true;
    paint.envMapIntensity = 1;
    paint.sheen = .25;
    paint.sheenColor.set(0x1d6a4c);                            // jade lift on the lit edges
    paint.sheenRoughness = .4;
  }
  if (ITERATION >= 13) {
    // The lacquered wheels reflect a studio: a grey room with a few bright soft boxes, so the
    // clear coat shows sharp lamp highlights as on the wheel photos.
    const studio = new THREE.Scene();
    studio.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: 0x5e5f61, side: THREE.BackSide })));
    studio.add(new THREE.Mesh(new THREE.PlaneGeometry(10, 5), new THREE.MeshBasicMaterial({ color: 0x8e8c87 })).translateY(-4.9).rotateX(-Math.PI / 2));
    for (const [x, y, z, w, h, k] of [[1.5, .4, 4.8, 3.2, 1.1, 10], [-2, 4.5, 2, 3, 1.4, 12], [3, 3, 3.5, 1.2, 2.6, 9], [-3.5, 1.2, 4.6, 1.4, .9, 8], [0, 4.6, -2, 4, .8, 6], [-4.6, 1.5, 0, 1, 2, 5], [4.6, 1, -1.5, 1, 1.6, 4]]) {
      const lamp = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }));
      lamp.position.set(x, y, z);
      lamp.lookAt(0, 0, 0);
      studio.add(lamp);
    }
    paintMaps.green = pmrem.fromScene(studio, .01).texture;
    scene.traverse(o => { if (o.material?.userData?.lacquer) o.material.envMap = paintMaps.green; });
  }
  if (ITERATION >= 50) {
    if (ITERATION >= 52) paintMaps.studio = createShowroomStudio(pmrem, ITERATION >= 55);
    else paintMaps.night = createNightStudio(pmrem);
    applyPaintLook(paintKey);
  }
}
if (ITERATION >= 3) {
  const { addFront } = await import(ITERATION >= 4 ? './front4.js' : './front.js');
  const front = addFront({ scene, paint, toX, toY, halfWidth, section, topAt, pixel: x => x * SIDE.scale + SIDE.cx, join: NOSE, photoGrille: ITERATION >= 15, photoIntake: ITERATION >= 16, photoLip: ITERATION >= 17, noSeamCords: ITERATION >= 19, wideCorner: ITERATION >= 20, amberInside: ITERATION >= 21, fogUnit: ITERATION >= 22, fogSpread: ITERATION >= 23, flatNose: ITERATION >= 24 });
  weldNormals(body, [front.shell, ...front.strips].map(m => m.geometry));
  if (ITERATION >= 20) (await import('./hood.js')).addHoodGaps({ scene, front, join: NOSE, section, halfWidth, toX });
}

const grid = new THREE.GridHelper(10, 20, 0x55606d, 0x2c333c);
scene.add(grid);
// Iteration 7 put the car into a light showroom instead of the dark grid; iteration 56 into a
// photo studio, whose panels and soft boxes the paint reflects.
const studio = ITERATION >= 56 ? (await import('./studio.js')).addStudio({ scene, renderer }) : null;
const room = studio ? studio.group : ITERATION >= 7 ? (await import('./room.js')).addRoom(scene) : null;
if (studio) {
  studio.bakeShadows([grid]);
  scene.environment = paintMaps.studio = studio.environment;
  scene.environmentIntensity = 1;
  hemisphere.intensity = .3;
  sun.position.set(-.8, 8, 1.2);   // key light from the ceiling panels
  sun.intensity = 1.1;
  applyPaintLook(paintKey);
}

// Each flat view maps world meters onto the pixels of its photo. The front and rear
// photos are taken from close and low, so they need a separate vertical scale.
const PHOTOS = '../../../assets/toyota-cresta-jzx90/photos/';
const VIEWS = {
  side:  { file: 'side/cresta-9-side.png', cx: 503, ground: 484, scale: 199, from: [0, 0, 10] },
  front: { file: 'front/cresta-6.png', cx: 500, ground: 594, scale: 446, scaleY: 397, from: [-10, 0, 0] },
  rear:  { file: 'rear/cresta-7.png', cx: 495, ground: 604, scale: 432, scaleY: 398, from: [10, 0, 0] },
};

const perspective = new THREE.PerspectiveCamera(32, 1000 / 668, .1, 100);
perspective.position.set(-5.2, 2.2, 5.4);
const controls = new OrbitControls(perspective, canvas);
controls.target.set(0, .6, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2;
controls.minDistance = 4;
controls.maxDistance = ITERATION >= 7 ? 8 : 14;   // iteration 7 keeps the camera inside the room
const flat = new THREE.OrthographicCamera();

const photo = document.getElementById('photo');
const compare = document.getElementById('compare');
const compareBar = document.getElementById('compare-bar');
const lines = document.getElementById('lines');
const contours = createContours(lines);
const opacityInput = document.getElementById('model-opacity');
const opacityOut = document.getElementById('model-opacity-out');
const contoursInput = document.getElementById('contours');
let modelOpacity = opacityInput.value / 100;
if (ITERATION >= 3) {
  perspective.position.set(-5.6, 1.65, 4.4);
  controls.minDistance = 2;
}
let view = new URLSearchParams(location.search).get('view') || 'free';

const pan = document.getElementById('pan');
const center = document.getElementById('center');
const pivot = document.getElementById('pivot');
function setPan(active) {
  controls.mouseButtons.LEFT = active ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  controls.touches.ONE = active ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  pan.setAttribute('aria-pressed', String(active));
  pan.classList.toggle('active', active);
  canvas.style.cursor = active ? 'move' : 'grab';
  pivot.hidden = !active;
}
pan.addEventListener('click', () => {
  if (layer.classList.contains('drawing')) markButton.click();
  setPan(!pan.classList.contains('active'));
});
controls.addEventListener('start', () => { pivot.hidden = false; });
controls.addEventListener('end', () => { pivot.hidden = !pan.classList.contains('active'); });

center.addEventListener('click', () => {
  if (layer.classList.contains('drawing')) markButton.click();
  show('free');
  const offset = perspective.position.clone().sub(controls.target).setLength(7.2);
  controls.target.set(0, .6, 0);
  perspective.position.copy(controls.target).add(offset);
  perspective.fov = 32;
  perspective.updateProjectionMatrix();
  controls.update();
  requestDraw();
});

// Over the photo every mesh becomes see-through for the chosen model opacity.
function applyMaterials() {
  scene.traverse(({ material }) => {
    for (const m of material ? [].concat(material) : []) {   // a mesh may carry one material per part
      if (m === grid.material || m.userData.fixed) continue;   // the room is hidden over a photo
      m.userData.opacity ??= m.opacity;
      m.transparent = !photo.hidden || m.userData.opacity < 1;
      m.opacity = m.userData.opacity * (photo.hidden ? 1 : modelOpacity);
      m.needsUpdate = true;
    }
  });
}

function show(name) {
  setPan(false);
  view = name in VIEWS ? name : 'free';
  const nose = ITERATION >= 3 && view === 'front';
  const v = nose ? null : VIEWS[view];
  document.getElementById('reference')?.toggleAttribute('hidden', !nose);
  if (nose) {
    perspective.position.set(-6.4, 1.05, 0);
    controls.target.set(-2, .52, 0);
  }
  if (v) {
    flat.left = -v.cx / v.scale;
    flat.right = (1000 - v.cx) / v.scale;
    flat.top = v.ground / (v.scaleY ?? v.scale);
    flat.bottom = (v.ground - 668) / (v.scaleY ?? v.scale);
    flat.position.set(...v.from);
    flat.lookAt(0, 0, 0);
    flat.updateProjectionMatrix();
    photo.src = PHOTOS + v.file;
  }
  photo.hidden = !v || !compare.checked;
  lines.hidden = !(v && compare.checked && contoursInput.checked);
  if (lines.hidden) contours.clear();
  applyMaterials();
  grid.visible = !v && !room;
  if (room) room.visible = !v;
  controls.enabled = !v;
  pan.hidden = !!v;
  compareBar.hidden = !v;
  for (const b of document.querySelectorAll('button[data-view]')) b.classList.toggle('active', b.dataset.view === view);
}
for (const b of document.querySelectorAll('button[data-view]')) b.addEventListener('click', () => show(b.dataset.view));
compare.addEventListener('change', () => show(view));
opacityInput.addEventListener('input', () => {
  modelOpacity = opacityInput.value / 100;
  opacityOut.textContent = `${opacityInput.value}%`;
  applyMaterials();
  requestDraw();
});
contoursInput.addEventListener('change', () => {
  lines.hidden = !(VIEWS[view] && compare.checked && contoursInput.checked);
  if (lines.hidden) contours.clear();
  requestDraw();
});

// Body colour list of iteration 50: white night by default, bottle green as before. The choice
// lives in the address after `#cam=...&paint=green`, so a copied view link keeps it.
const paintControl = document.getElementById('paint-control');
const paintPick = document.getElementById('paint-pick');
const paintDot = document.getElementById('paint-dot');
if (ITERATION >= 50) {
  paintPick.replaceChildren(...Object.entries(CAR_PAINTS).map(([key, look]) => new Option(look.label, key, false, key === paintKey)));
  paintControl.hidden = false;
  paintDot.dataset.paint = paintKey;
  paintPick.addEventListener('change', () => {
    paintKey = paintPick.value;
    applyPaintLook(paintKey);
    paintDot.dataset.paint = paintKey;
    writeHash();
    requestDraw();
  });
}

new ResizeObserver(() => {
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  studio?.resize(canvas.width, canvas.height);
}).observe(canvas);
show(view);

// The camera lives in the address (#cam=x,y,z,tx,ty,tz): a link restores the exact angle,
// and anyone reading the tab's address sees what the viewer sees.
const saved = new URLSearchParams(location.hash.slice(1)).get('cam')?.split(',').map(Number);
if ((saved?.length === 6 || saved?.length === 7) && saved.every(Number.isFinite) && view === 'free') {
  if (saved.length === 7) { perspective.fov = saved[6]; perspective.updateProjectionMatrix(); }   // optional 7th number: vertical field of view
  perspective.position.set(...saved.slice(0, 3));
  controls.target.set(...saved.slice(3));
  controls.update();
}
let pending = false;
controls.addEventListener('change', () => {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    writeHash();
  });
});

// Marks are rectangles in fractions of the stage (x,y,w,h), kept in the address after the
// camera (&mark=...;...), so a link shows the same angle with the same places circled.
const stage = document.getElementById('stage');
const layer = document.getElementById('marks');
const markButton = document.getElementById('mark');
const clearButton = document.getElementById('clear-marks');
let marks = (new URLSearchParams(location.hash.slice(1)).get('mark') ?? '').split(';')
  .map(m => m.split(',').map(Number)).filter(m => m.length === 4 && m.every(Number.isFinite));
function writeHash() {
  const round = v => +v.toFixed(2);
  const cam = [...perspective.position.toArray(), ...controls.target.toArray(), perspective.fov].map(round).join(',');
  const mark = marks.map(m => m.map(v => +v.toFixed(3)).join(',')).join(';');
  history.replaceState(null, '', `#cam=${cam}${mark ? `&mark=${mark}` : ''}${ITERATION >= 50 ? `&paint=${paintKey}` : ''}`);
}
function drawMarks() {
  if (!layer) return;
  layer.replaceChildren(...marks.map(([x, y, w, h]) => {
    const box = document.createElement('div');
    box.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
    return box;
  }));
  clearButton.hidden = !marks.length;
}
drawMarks();
markButton?.addEventListener('click', () => {
  setPan(false);
  const on = !layer.classList.contains('drawing');
  layer.classList.toggle('drawing', on);
  markButton.classList.toggle('active', on);
});
clearButton?.addEventListener('click', () => { marks = []; drawMarks(); writeHash(); });
layer?.addEventListener('pointerdown', e => {
  if (!layer.classList.contains('drawing')) return;
  const rect = stage.getBoundingClientRect();
  const at = ev => [Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width)), Math.min(1, Math.max(0, (ev.clientY - rect.top) / rect.height))];
  const [x0, y0] = at(e);
  const live = document.createElement('div');
  layer.append(live);
  try { layer.setPointerCapture(e.pointerId); } catch {}
  const box = ev => { const [x, y] = at(ev); return [Math.min(x, x0), Math.min(y, y0), Math.abs(x - x0), Math.abs(y - y0)]; };
  const move = ev => { const [x, y, w, h] = box(ev); live.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`; };
  const up = ev => {
    layer.removeEventListener('pointermove', move);
    layer.removeEventListener('pointerup', up);
    const b = box(ev);
    if (b[2] > .01 && b[3] > .01) marks.push(b);
    drawMarks();
    writeHash();
  };
  layer.addEventListener('pointermove', move);
  layer.addEventListener('pointerup', up);
});
const copy = document.getElementById('copy');
copy?.addEventListener('click', async () => {
  const text = location.href;
  try { await navigator.clipboard.writeText(text); }
  catch { const box = Object.assign(document.createElement('textarea'), { value: text }); document.body.append(box); box.select(); document.execCommand('copy'); box.remove(); }
  copy.textContent = 'Скопировано';
  setTimeout(() => { copy.textContent = 'Копировать ракурс'; }, 1500);
});
// The scene only changes when the camera moves, the view changes or the canvas is resized, so
// it is drawn on demand. A drawing loop at the full frame rate kept the GPU busy all the time.
// While the damping of the controls settles, update() fires 'change' and asks for the next frame.
let frame = 0;
function draw() {
  frame = 0;
  controls.update();
  studio?.follow(perspective, controls.target);
  renderer.render(scene, VIEWS[view] && !(ITERATION >= 3 && view === 'front') ? flat : perspective);
  if (!lines.hidden) contours.draw(canvas);
}
function requestDraw() {
  if (!frame) frame = requestAnimationFrame(draw);
}
controls.addEventListener('change', requestDraw);
for (const b of document.querySelectorAll('button[data-view]')) b.addEventListener('click', requestDraw);
compare.addEventListener('change', requestDraw);
new ResizeObserver(requestDraw).observe(canvas);
requestDraw();
