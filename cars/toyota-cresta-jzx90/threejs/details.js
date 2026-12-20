import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { gapRibbon } from './hood.js';
import { createRearWrap, LAMP_T0 } from './rearWrap.js';

// All outlines are in pixels of the side photo cresta-9, as in main.js.
const FRONT_WINDOW = [[366,292],[385,271],[410,248],[436,230],[465,223],[533,221],[521,290]];
const REAR_WINDOW = [[555,219],[610,220],[650,226],[676,238],[696,257],[707,278],[690,288],[551,289]];
// From iteration 28 the curved part of each window outline is a smooth curve through the traced
// points (Catmull-Rom), so the chrome frame and the glass edge have no kinks. The real corners stay:
// the window corners at the B-pillar, the lower front corner and the rear tip.
function smoothRun(points, steps = 12) {
  const p = [[2 * points[0][0] - points[1][0], 2 * points[0][1] - points[1][1]], ...points,
    [2 * points.at(-1)[0] - points.at(-2)[0], 2 * points.at(-1)[1] - points.at(-2)[1]]];
  const out = [points[0]];
  for (let i = 1; i < p.length - 2; i++) {
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => .5 * (2 * p[i][j] + (p[i + 1][j] - p[i - 1][j]) * t
        + (2 * p[i - 1][j] - 5 * p[i][j] + 4 * p[i + 1][j] - p[i + 2][j]) * t2
        + (3 * p[i][j] - p[i - 1][j] - 3 * p[i + 1][j] + p[i + 2][j]) * t3)));
    }
  }
  return out;
}
const FRONT_WINDOW_SMOOTH = [...smoothRun(FRONT_WINDOW.slice(0, 6)), FRONT_WINDOW[6]];
const REAR_WINDOW_SMOOTH = [...smoothRun(REAR_WINDOW.slice(0, 6)), ...REAR_WINDOW.slice(6)];
const B_PILLAR = [[533,221],[555,219],[551,290],[521,290]];
const SEAMS = [
  [[318,294],[304,330],[304,385],[313,422],[528,423],[529,291]],
  [[529,423],[678,423],[688,385],[715,362],[738,340],[741,285],[712,248]],
  [[34,372],[120,370],[260,372]], [[300,372],[680,372]], [[835,366],[970,362]],
];
// Iteration 49: door shut lines traced from the side photo cresta-9. Each curve is a smooth
// Catmull-Rom through measured photo pixels (12 steps per span), so the gaps follow the photo's
// arcs instead of a few straight joints. Front edge: hood/fender joint down to the sill.
// B-pillar: sill up to the belt line. Rear edge: sill up around the wheel arch and along the
// window frame to the roof.
const FRONT_EDGE_49 = [[318.6,289],[315.1,296],[311.5,303],[308.3,310],[305.9,317],[303.7,331],
  [302.2,345],[301.2,359],[301.6,373],[302.6,387],[304.2,397],[306.7,408],[310.2,417],[312.5,422]];
const B_PILLAR_EDGE_49 = [[534.8,422],[533.0,416],[531.2,408],[530.0,400],[529.2,394],[528.3,385],
  [527.9,373],[527.8,359],[528.1,345],[528.8,337],[529.5,324],[530.6,312],[532.0,303],[533.1,296],[534.3,289]];
const REAR_EDGE_49 = [[671.0,422],[672.0,413],[673.5,405],[675.0,399],[676.0,395],[677.5,389],
  [680.0,383],[683.0,378],[686.1,373],[690.0,368],[693.9,363],[698.3,358],[703.0,355],[707.1,352],
  [710.0,350],[714.0,347.5],[718.7,345],[724.7,342],[730.5,339.5],[735.5,336],[737.5,332],[738.5,328],
  [739.5,322],[740.4,315],[741.0,308],[741.7,300],[741.8,292],[741.4,288],[740.2,283],[738.8,280],
  [736.4,276],[733.5,272],[729.9,268],[726.3,264],[722.6,260],[718.6,256],[714.4,252],[710.1,248],
  [705.5,244],[700.6,240],[695.3,236],[689.5,232],[683.3,228],[677.9,225],[673.9,223],[669.5,221],[666.9,220]];
const DOOR_SEAMS_49 = [
  [...smoothRun(FRONT_EDGE_49), ...smoothRun(B_PILLAR_EDGE_49)],
  [[534.8,422], ...smoothRun(REAR_EDGE_49)],
];
// Height (py) to position (px) of the front and rear faces.
const FRONT_FACE = [[335,53],[343,43],[361,41],[365,34],[372,30],[445,30]];
const REAR_FACE = [[285,955],[305,963],[345,966],[354,975],[445,976]];

const material = (color, roughness, metalness = 0, extra = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness, metalness, side: THREE.DoubleSide, ...extra });

// A grid surface: point(u, v) returns [x, y, z] for u and v from 0 to 1.
function surface(point, mat, nu = 40, nv = 12) {
  const geometry = new THREE.PlaneGeometry(1, 1, nu, nv);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) position.setXYZ(i, ...point(uv.getX(i), uv.getY(i)));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, mat);
}

// Lowest and highest py of a polygon at column px.
function span(polygon, px) {
  const hits = [];
  polygon.forEach(([ax, ay], i) => {
    const [bx, by] = polygon[(i + 1) % polygon.length];
    if (ax !== bx && px >= Math.min(ax, bx) && px <= Math.max(ax, bx)) hits.push(ay + (by - ay) * (px - ax) / (bx - ax));
  });
  return [Math.min(...hits), Math.max(...hits)];
}

function atHeight(table, py) {
  const i = Math.max(1, table.findIndex(([h]) => h >= py));
  const [a, pa] = table[i - 1], [b, pb] = table[i];
  return pa + (pb - pa) * Math.min(1, Math.max(0, (py - a) / (b - a)));
}

export function addDetails({ scene, paint, toX, toY, halfWidth, section, wheels, wheelY, scale, front, fenderLine = true, wheelWell = false, rimInside = false, valve = false, brakes = false, realBrakes = false, broadSpokes = false, domedFace = false, photoFace = false, lacquer = false, linerInBody = false, screenFrom = 325, screenReach = .9, wrapScreen = false, spokes = 5, flatSeams = false, sideLine = true, smoothWindows = false, pillarScreen = false, shapedMirrors = false, rearLights = false, rearBumper = false, sculptedSpoiler = false, flushRear = false, tallerLid = false, tourerS = false, chromeBadges = false, handles = [], rearDrop = 0, deckX = null, bootGaps = false, sleekRear = false, lampFit = false, seamFit = false, smoothLamp = false, wrapLamp = false, lampSlope = false, rearLines = false, doorSeams = false, wideGlass = false }) {
  paint.color.set(0x123f38);
  paint.metalness = .65;
  paint.roughness = .32;

  const glass = material(0x0b1418, .04, .2, { opacity: .9, transparent: true });
  const black = material(0x07090a, .35);
  const chrome = material(0xd9dee3, .16, 1);
  const lamp = material(0xe8f4ff, .05, .6, { emissive: 0x35414a });
  const amber = material(0xd98a2b, .15, .3);
  const red = material(0xa3101a, .12, .3, { emissive: 0x2a0004 });
  const garnish = material(0x4a070c, .1, .4);
  let bumperShell = null;
  const seamStrips = [];

  const sidePoint = (px, py, z, lift) => [toX(px), toY(py), z * (halfWidth(px, toY(py)) + lift)];

  // Flat shape on both flanks that follows the curve of the body.
  function onSides(polygon, mat, lift = .006) {
    const xs = polygon.map(p => p[0]);
    const from = Math.min(...xs) + .01, to = Math.max(...xs) - .01;
    for (const z of [1, -1]) {
      scene.add(surface((u, v) => {
        const px = from + (to - from) * u;
        const [low, high] = span(polygon, px);
        return sidePoint(px, high + (low - high) * v, z, lift);
      }, mat, 70));
    }
  }

  // Windscreen and rear window lie on the crowned top of the body.
  // `reach` is the share of the half-width the glass covers; the rest is the painted pillar.
  function onTop(from, to, reach = .9) {
    scene.add(surface((u, v) => {
      const px = from + (to - from) * u;
      const t = (v * 2 - 1) * (reach - .05 * Math.abs(u * 2 - 1));
      const { edge, crown } = section(px);
      return [toX(px), edge + crown * Math.sqrt(1 - t * t) + .007, halfWidth(px, edge) * t];
    }, glass, 60, 24));
  }

  // Patch on the front or rear face; z0 and z1 are shares of the half-width.
  function onFace(table, out, py0, py1, z0, z1, mat) {
    scene.add(surface((u, v) => {
      const py = py1 + (py0 - py1) * v;
      const px = atHeight(table, py);
      return [toX(px) + out, toY(py), (z0 + (z1 - z0) * u) * halfWidth(px, toY(py))];
    }, mat, 12, 12));
  }

  function line(points, mat, steps = 16) {
    for (const z of [1, -1]) {
      const path = new THREE.CurvePath();
      const vectors = [];
      points.forEach(([px, py], i) => {
        if (!i) return;
        const [ax, ay] = points[i - 1];
        for (let s = 0; s <= steps; s++) {
          vectors.push(new THREE.Vector3(...sidePoint(ax + (px - ax) * s / steps, ay + (py - ay) * s / steps, z, .004)));
        }
      });
      vectors.filter((p, i) => !i || p.distanceTo(vectors[i - 1]) > 1e-4).reduce((a, b) => {
        path.add(new THREE.LineCurve3(a, b));
        return b;
      });
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(path, steps < 16 ? 900 : 300, .0045, 5), mat));
    }
  }

  function add(geometry, mat, position) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(...position);
    scene.add(mesh);
    return mesh;
  }

  // Loft a closed contour through successive sections. Repeat the first and
  // last control points across the seam so the highlight crosses it smoothly.
  function loft(side, mat, outline, sections, point) {
    const loop = smoothRun([outline.at(-1), ...outline, outline[0], outline[1]], 5).slice(5, -6);
    const vertices = [], indices = [], n = loop.length;
    sections.forEach((section, row) => {
      loop.forEach(([u, v], j) => {
        const [x, y, z] = point(section, u, v);
        vertices.push(toX(x), toY(y), side * z);
        if (!row) return;
        const a = (row - 1) * n + j, b = (row - 1) * n + (j + 1) % n;
        indices.push(a, b, a + n, b, b + n, a + n);
      });
    });
    if (side < 0) indices.reverse();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    add(geometry, mat, [0, 0, 0]);
  }

  function doorMirror(side) {
    // Front photo 6, from the inner shoulder across the roof to the
    // squared outer end. The bottom rises slightly away from the door.
    const profile = [[-.96,-.36],[-.64,-.86],[-.19,-1],[.51,-.97],
      [.85,-.73],[.99,-.22],[.98,.47],[.79,.76],[.26,.92],
      [-.51,1],[-.85,.91],[-.99,.55]];
    // Side photo 9 sets the nose and lip. Sweep the outer end back to
    // turn the glass toward the cabin, as seen from behind in photo 8.
    const cross = ([x, width, height, drop], u, v) => [
      x + 5 * width * u, 279.5 + drop + 12 * height * v, .902 + .111 * width * u
    ];
    loft(side, paint, profile, [
      [356,0,0,4],[356.4,.23,.25,3.8],[358,.48,.51,3],
      [361,.69,.73,2],[365,.85,.89,1],[370,.95,.97,.3],
      [376,1,1,0],[384,1,1,0],[386,.985,.985,0],
      [387,.96,.95,0],[387.2,.93,.91,0],[387,.91,.88,0]
    ], cross);
    loft(side, black, profile, [
      [387,.91,.88,0],[386.7,.89,.85,0],[385,.88,.84,0],[384,.78,.74,0],[384,0,0,0]
    ], cross);
    const silver = material(0x95a8b2, .065, .92);
    loft(side, silver, profile, [
      [384.3,.86,.81,0],[385,.855,.805,0],[385.25,.84,.79,0],
      [385.6,.6,.56,0],[386,0,0,0]
    ], cross);

    // The triangular sail follows the sloping pillar. A short painted
    // support flares out underneath the housing.
    const sail = [[341,292],[348,295],[379,294],[382,290],[381,266],[377,265],[355,281]];
    loft(side, paint, sail, [[-.03,1],[.012,1],[.019,.94],[.022,0]],
      ([depth,k], u, v) => {
        const x = 367 + k * (u - 367), y = 286 + k * (v - 286);
        return [x,y,halfWidth(x,toY(y)) + depth];
      });
    const foot = [[-1,0],[-.82,.84],[.66,1],[1,.46],[.97,-.67],[.6,-1],[-.77,-.9]];
    loft(side, paint, foot, [[.718,15,9],[.765,14,7],[.806,12,5],[.857,11,4],[.866,9,3],[.868,0,0]],
      ([z,w,h], u,v) => [369 + w*u, 288 + h*v, z]);
  }

  const windows = smoothWindows ? [FRONT_WINDOW_SMOOTH, REAR_WINDOW_SMOOTH] : [FRONT_WINDOW, REAR_WINDOW];
  for (const window of windows) onSides(window, glass);
  onSides(B_PILLAR, black, .007);
  // From iteration 20 the glass starts at the rear edge of the bonnet and reaches almost to the
  // side: on the front photo of the white car the windscreen pillars are thin and barely show.
  if (pillarScreen) screenToPillar();
  else onTop(screenFrom, 440, screenReach);
  if (wrapScreen && !pillarScreen) {
    // The windscreen also wraps down the sides of the cabin to a thin pillar just in front of the
    // side window, so from the front the pillars barely show. The pillar is the strip between the
    // front edge of the side window and a line 7 px ahead of it.
    const [[x0, y0], , , [x1, y1]] = FRONT_WINDOW;
    const lineAt = px => y0 + (y1 - y0) * (px - (x0 - 7)) / (x1 - x0);   // py of the pillar line
    for (const z of [1, -1]) {
      scene.add(surface((u, v) => {
        const px = screenFrom + (x1 - 7 - screenFrom) * u;
        const { edge } = section(px);
        const low = Math.min(edge, Math.max(toY(y0), toY(lineAt(px))));
        const y = low + (edge - low) * v;
        return [toX(px), y, z * (halfWidth(px, y) + .007)];
      }, glass, 60, 8));
    }
  }
  if (!deckX) onTop(704, 810);
  else {
    // One continuous sheet with a rounded trapezoidal outline. The border and
    // glass end on the same body section where the boot starts.
    const crownPoint = (px,z,lift) => {
      const {edge,crown} = section(px);
      const t = z/halfWidth(px,edge);
      return [deckX(px,z),edge+crown*Math.sqrt(1-t*t)+lift,z];
    };
    // From iteration 57 the glass starts right at the end of the roof and covers 94% of the
    // top at its upper edge, so the C-pillars are thin strips as on the rear photo cresta-7.
    // Before, a painted band of the roof and wide pillars framed a smaller pane.
    const [top, topWidth, widen] = wideGlass ? [690, .56, .135] : [702, .494, .177];
    function rearPane(u,v,inset,lift) {
      const t = 2*v-1;
      const len = 825 - top;
      const px = top+inset + (len-2*inset)*u + 4*t*t*(1-u);
      const width = topWidth + widen*u + .012*Math.sin(Math.PI*u) - inset/scale;
      const r = .071 - inset/scale;
      const d = Math.min(u,1-u)*(len-2*inset)/scale;
      const cut = d < r ? r - Math.sqrt(d*(2*r-d)) : 0;
      return crownPoint(px,t*(width-cut),lift);
    }
    const seal = material(0x090b0e,.44,.08);
    scene.add(surface((u,v) => rearPane(u,v,0,.002),seal,160,96));
    scene.add(surface((u,v) => rearPane(u,v,2.2,.0035),glass,160,96));
    if (!bootGaps) for (const side of [-1,1]) {
      const points = [], normals = [];
      for (let i = 0; i <= 60; i++) {
        const u = i/60;
        const z = side*(.588+.062*u);
        points.push(new THREE.Vector3(...crownPoint(825+100*u,z,.0003)));
        normals.push(new THREE.Vector3(.04,1,side*.09).normalize());
      }
      gapRibbon(scene,points,normals);
    }
  }

  // From iteration 28 the windscreen is one sheet that wraps from one A-pillar over the top to the
  // other. Its side edge runs parallel to the curved front edge of the side window, PILLAR px from it
  // at a right angle, so the pillar is a strip of even width from the cowl up to the roof (about
  // 10 px on the side photo cresta-9). The glass stays on the rounded top and never goes below its
  // corner: where the line is lower, the glass ends at the corner. The sheet ends at column
  // 445, where the roof line on the side photo turns flat. Before, the glass on the top and the
  // glass on the sides ended at different columns and a painted wedge stayed between them and the
  // window.
  function screenToPillar() {
    const PILLAR = 10, PILLAR_FRONT = .035, LIFT = .007, END = 445, BELT = FRONT_WINDOW[0][1];
    const run = FRONT_WINDOW_SMOOTH.slice(0, -1);          // front and top edge of the side window
    // The edge of the window moved forward and up, at a right angle to it.
    const line = run.map(([x, y], i) => {
      const [ax, ay] = run[Math.max(0, i - 1)], [bx, by] = run[Math.min(run.length - 1, i + 1)];
      const len = Math.hypot(bx - ax, by - ay);
      return [x + PILLAR * (by - ay) / len, y - PILLAR * (bx - ax) / len];
    });
    // Down to the belt line along the first segment, so the pillar reaches the bottom corner.
    const [[x0, y0], [x1, y1]] = line;
    line.unshift([x0 + (x1 - x0) * (BELT - y0) / (y1 - y0), BELT]);
    const pillarPy = px => {
      if (px <= line[0][0]) return BELT;
      for (let i = 1; i < line.length; i++) {
        const [bx, by] = line[i], [ax, ay] = line[i - 1];
        if (px <= bx) return ay + (by - ay) * (px - ax) / (bx - ax || 1);
      }
      return line.at(-1)[1];
    };
    const end = END;
    const NU = 90, SIDE = 12, CROWN = 48;
    const positions = [], index = [];
    for (let i = 0; i <= NU; i++) {
      const px = screenFrom + (end - screenFrom) * i / NU;
      const { edge, crown } = section(px);
      // The glass never goes below the top corner of the body: lower down the side is the painted
      // pillar and the wing, as on the side photo.
      const yPillar = toY(pillarPy(px)), low = edge;
      // Above the corner the glass edge lies on the crown, at the share `reach` of the half-width.
      // The pillar also shows from the front as a strip about 3.5 cm wide on the rounded corner of
      // the top (front photo cresta-6), so the glass stops that far inside the corner.
      const x = toX(px), w = halfWidth(px, edge);
      const reach = Math.min(1 - PILLAR_FRONT / w,
        yPillar > edge ? Math.sqrt(Math.max(0, 1 - ((yPillar - edge) / crown) ** 2)) : 1);
      const onCrown = t => {
        const c = Math.sqrt(Math.max(0, 1 - t * t));
        return [x, edge + crown * c + LIFT * c, w * t + LIFT * t];
      };
      const onSide = (y, z) => reach < 1 ? onCrown(z * reach) : [x, y, z * (halfWidth(px, y) + LIFT)];
      const row = [];
      for (let k = 0; k <= SIDE; k++) row.push(onSide(low + (edge - low) * k / SIDE, -1));   // left side, up
      for (let k = 1; k < CROWN; k++) row.push(onCrown((2 * k / CROWN - 1) * reach));       // over the crown
      for (let k = SIDE; k >= 0; k--) row.push(onSide(low + (edge - low) * k / SIDE, 1));    // right side, down
      positions.push(...row.flat());
    }
    const size = 2 * SIDE + CROWN + 1;
    for (let i = 0; i < NU; i++) {
      for (let j = 0; j < size - 1; j++) {
        const a = i * size + j;
        index.push(a, a + size, a + 1, a + 1, a + size, a + size + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    scene.add(new THREE.Mesh(geometry, glass));
  }
  for (const window of windows) line([...window, window[0]], chrome, smoothWindows ? 4 : 16);
  // From iteration 26 the seams are dark gaps that lie flat on the paint, like those around the
  // bonnet. Before they were round black tubes over the paint and read as raised rubber strips.
  function gapLine(points) {
    for (const z of [1, -1]) {
      const at = (px, py) => new THREE.Vector3(...sidePoint(px, py, z, 0));
      const samples = [];
      points.forEach(([px, py], i) => {
        if (!i) return;
        const [ax, ay] = points[i - 1];
        const steps = Math.max(2, Math.ceil(Math.hypot(px - ax, py - ay) / 2));
        for (let s = i === 1 ? 0 : 1; s <= steps; s++) samples.push([ax + (px - ax) * s / steps, ay + (py - ay) * s / steps]);
      });
      const normals = samples.map(([px, py]) => {
        const n = at(px + .5, py).sub(at(px - .5, py)).cross(at(px, py + .5).sub(at(px, py - .5))).normalize();
        return n.z * z < 0 ? n.negate() : n;
      });
      gapRibbon(scene, samples.map(([px, py]) => at(px, py)), normals);
    }
  }
  // From iteration 27 the line along the doors and behind the rear arch (SEAMS 3 and 4) is gone:
  // the photos of the green and the white car have no gap or strip there.
  for (const seam of doorSeams ? DOOR_SEAMS_49
    : SEAMS.filter((_, i) => (fenderLine || i !== 2) && (sideLine || i < 3))) {
    const points = front ? seam : seam.map(([px, py]) => [Math.max(px, 100), py]);
    if (flatSeams) gapLine(points);
    else line(points, black);
  }

  // Each row describes a rounded rectangle in side-photo pixels and its depth in metres.
  // Sweep the painted surround down into the door, then bridge the opening with a paddle.
  function doorHandle({x,y,lock},side) {
    const cx = lock ? -1.8 : -1;
    const point = (dx,dy,depth) => sidePoint(x+dx,y+dy-.04*dx,side,depth);
    function contour(u,[mx,my,w,h,r,d]) {
      const a = u*8;
      const i = Math.min(3,Math.floor(a/2));
      const t = a-2*i;
      const angle = (i+Math.min(1,t))*Math.PI/2;
      const sx = i===0 || i===3 ? 1 : -1, sy = i<2 ? 1 : -1;
      const line = 1-2*Math.max(0,t-1);
      const dx = sx*(w-r)*(i%2 ? 1 : line) + r*Math.cos(angle);
      const dy = sy*(h-r)*(i%2 ? line : 1) + r*Math.sin(angle);
      return point(mx+dx,my+dy,d);
    }
    function sweep(mat,rows) {
      const mesh = surface((u,v) => contour(u,rows[Math.round(v*(rows.length-1))]),mat,128,rows.length-1);
      scene.add(mesh);
    }
    const edge = [0,0,19.6,7.15,3.7,.001];
    const opening = [cx,0,13.4,4.95,2.4,.001];
    sweep(black,[[0,0,20,7.55,4,.0007],edge]);
    sweep(paint,[edge,[0,0,19.1,6.8,3.5,.0028],[cx,0,14.3,5.7,3,.003],
      [cx,0,13.7,5.3,2.6,.0026],opening]);
    const well = material(0x09241f,.48,.18);
    sweep(well,[opening,[cx,0,13.1,4.7,2.3,-.004],[cx,0,12.4,4.2,2,-.021],
      [cx,0,11.3,3.6,2,-.030],[cx,0,9,2.8,1.6,-.034],[cx,0,8,2,1,-.035],[cx,0,7,.8,.6,-.035],[cx,0,7,0,0,-.035]]);
    sweep(paint,[[cx,-2.15,12.7,2.25,1.45,-.012],[cx,-2.15,13,2.4,1.55,-.001],
      [cx,-2.15,12.9,2.35,1.5,.002],[cx,-2.15,12.45,2.05,1.25,.004],
      [cx,-2.15,11.5,1.5,1,.0046],[cx,-2.15,11,1,.7,.0049],[cx,-2.15,10.5,.5,.4,.005],[cx,-2.15,10.5,0,0,.005]]);
    if (lock) {
      const slope = (point(15.3,1,0)[2]-point(15.3,-1,0)[2])*scale/2;
      const tilt = -Math.atan(slope);
      const barrel = new THREE.CylinderGeometry(.009,.009,.004,40).rotateX(Math.PI/2);
      add(barrel,chrome,point(15.3,0,.0027)).rotation.x = tilt;
      add(new THREE.BoxGeometry(.002,.011,.001),black,point(15.3,0,.005)).rotation.x = tilt;
    }
  }

  for (const side of [1, -1]) {
    for (const handle of handles) doorHandle(handle,side);
    if (!handles.length) for (const px of [495, 711]) add(new THREE.CapsuleGeometry(.018, .13, 4, 8).rotateZ(Math.PI / 2), chrome,
      sidePoint(px, 320, side, .008));
    // Mirrors.
    if (shapedMirrors) {
      doorMirror(side);
    } else if (pillarScreen) {
      // From iteration 28 the mirror has the size and place of the side photo cresta-9: columns
      // 340 to 392, rows 267 to 296. It is 26 cm long and covers the foot of the A-pillar in front of
      // the window. The front is round and the rear, where the glass is, is blunt.
      const housing = new THREE.SphereGeometry(1, 40, 20);
      const pos = housing.attributes.position;
      // The rear half is shorter and flatter: 23 px behind the centre against 27 px in front.
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        if (x > 0) pos.setX(i, (23 / 27) * Math.min(1, x * (1.25 - .25 * x)));
      }
      housing.computeVertexNormals();
      housing.scale(27 / scale, 14.5 / scale, .1);
      const outer = halfWidth(368, toY(282)) + .17;
      add(housing, paint, [toX(368), toY(281.5), side * (outer - .1)]);
      add(new THREE.BoxGeometry(.06, .035, .14), black, [toX(382), toY(292), side * (outer - .19)]);
    } else {
      add(new THREE.SphereGeometry(1, 32, 16).scale(.085, .07, .12), paint, [toX(378), toY(285), side * .85]);
      add(new THREE.BoxGeometry(.07, .03, .12), black, [toX(374), toY(296), side * .77]);
    }
    // Lamps.
    if (!rearLights) onFace(REAR_FACE, .008, 314, 345, side * .32, side * .99, red);
  }
  if (!rearLights) onSides([[934,313],[964,312],[966,345],[936,343]], red, .005);
  if (front) {
    for (const side of [1, -1]) {
      onFace(FRONT_FACE, -.008, 343, 364, side * .46, side * .99, lamp);
      onFace(FRONT_FACE, -.008, 388, 404, side * .66, side * .93, amber);
    }
    onSides([[43,343],[92,342],[88,364],[42,364]], lamp, .005);
    onFace(FRONT_FACE, -.006, 342, 365, -.44, .44, black);
    for (const py of [348, 353.5, 359]) onFace(FRONT_FACE, -.01, py, py + 1.4, -.43, .43, chrome);
    onFace(FRONT_FACE, -.007, 388, 408, -.58, .58, black);
    onFace(FRONT_FACE, -.012, 372, 386, -.2, .2, material(0xf2f2ee, .4));
  }
  if (rearLights) addRearLights();
  else onFace(REAR_FACE, .008, 314, 345, -.32, .32, garnish);
  if (rearBumper) addRearBumper();
  else onFace(REAR_FACE, .012, 362, 380, -.2, .2, material(0xf2f2ee, .4));

  function addRearBumper() {
    // Profile from the lamp down to the undertray. Side-photo pixels for x/y,
    // metres for half width. The lip turns back out below the plate.
    const profilePts = rearLines
      ? [
        // Iteration 48: shift the upper corner down by 3-4 px so the highlight sits at py 356.
        [965,342,.745],[969,344,.762],[970,346,.77],[974,349,.782],
        [979,355,.8025],[980,357,.8055],[980.6,365,.80375],[980.4,373.4,.80],
        [979,378,.796],[975.5,385,.787],[974.8,388,.784],
        [976.5,391,.788],[977,393,.79],[976,395,.787],
        [972,397,.777],[963,399,.75],[942,401,.70]
      ] : [
        [965,342,.745],[969,344,.762],[970,346,.77],[974,349,.782],
        [979,352,.795],[980,354,.798],[980.6,362,.80],[980.4,371,.80],
        [979,378,.796],[975.5,385,.787],[974.8,388,.784],
        [976.5,391,.788],[977,393,.79],[976,395,.787],
        [972,397,.777],[963,399,.75],[942,401,.70]
      ];
    const profile = new THREE.CatmullRomCurve3(profilePts.map(p => new THREE.Vector3(...p)), false, 'catmullrom');
    const smooth = (a,b,x) => {
      const t = Math.max(0,Math.min(1,(x-a)/(b-a)));
      return t*t*(3-2*t);
    };
    // Stretch the face between the shelf and lip, keeping both profiles intact.
    const drop = py => rearDrop * smooth(354,388,py);
    const seamCoefficients = new Map();
    const seamCoefficientsAt = (v, py, back, radius, width) => {
      let coef = seamCoefficients.get(v);
      if (coef) return coef;
      const end = 937 - 2*smooth(345,356,py) + 2*smooth(378,390,py);
      const corner = back - 2.3 - scale*radius;
      const s = smooth(395,401,py);
      const lip = .02*smooth(398,401,py);
      const seamY = w => toY(py - 4*w*w*s) - drop(py);
      const body = w => halfWidth(corner + w*(end-corner), seamY(w));
      const wing = w => {
        const y = seamY(w);
        const flank = halfWidth(end,y) + .002 - lip;
        const slope = (halfWidth(end-1,y)-halfWidth(end,y))*(corner-end);
        return width + (flank-width)*(3*w*w - 2*w*w*w) - slope*w*w*(1-w);
      };
      const d = 1e-3;
      const value = body(1), first = (body(1+d) - body(1-d))/(2*d), second = (body(1+d) - 2*value + body(1-d))/(d*d);
      const wingValue = wing(1), wingFirst = (wing(1+d) - wing(1-d))/(2*d);
      const wingSecond = (wing(1+d) - 2*wingValue + wing(1-d))/(d*d);
      // Match the body's value, slope and curvature at the seam (w = 1)
      // while keeping the wing's value, slope and curvature at the corner (w = 0).
      const d0 = value - wingValue;
      const d1 = first - wingFirst;
      const d2 = second - wingSecond;
      const x = d1 - 3*d0, y = d2 - 6*d0;
      const c = (y - 6*x)/2, b = x - 2*c, a = d0 - b - c;
      coef = { a, b, c };
      seamCoefficients.set(v, coef);
      return coef;
    };
    const shell = surface((u,v) => {
      const {x: back,y: py,z: width} = profile.getPoint(1-v);
      const t = Math.abs(2*u-1), side = Math.sign(.5-u);
      const angle = Math.min(1,Math.max(0,(t-.7)/.19))*Math.PI/2;
      const wing = Math.max(0,(t-.89)/.11);
      const radius = .065 + .055*smooth(344,355,py);
      const span = Math.min(1,t/.7);
      const z = (width-radius)*span + radius*Math.sin(angle);
      const corner = back - 2.3*span**2 - scale*radius*(1-Math.cos(angle));
      const end = 937 - 2*smooth(345,356,py) + 2*smooth(378,390,py);
      const px = corner + wing*(end-corner);
      const y = toY(py - 4*wing*wing*smooth(395,401,py)) - drop(py);
      const flank = halfWidth(end,y) + .002 - .02*smooth(398,401,py);
      // Match the slope of the quarter panel at the seam and round into the rear face.
      const slope = (halfWidth(end-1,y)-halfWidth(end,y))*(corner-end);
      let lateral = flushRear
        ? z + (flank-width)*smooth(0,1,wing) - slope*wing*wing*(1-wing)
          + (seamFit && wing > 0
            ? (() => {
                const { a, b, c } = seamCoefficientsAt(v, py, back, radius, width);
                return wing*wing*wing*(a + wing*(b + wing*c));
              })()
            : 0)
        : z + wing*(flank-width) + .007*Math.sin(Math.PI*wing);


      // Rounded trapezoidal recess, deeper at the top under the overhang.
      const dx = z - (.198 - .00055*(py-356));
      const dy = Math.abs(py-370.5)/scale - .072;
      const d = Math.hypot(Math.max(0,dx),Math.max(0,dy)) + Math.min(0,Math.max(dx,dy)) - .018;
      const depth = (.087 - .041*smooth(355,388,py))*smooth(.004,-.026,d);
      // Shallow scallop above the exhaust on the right.
      const relief = .029*smooth(.087,0,Math.abs(side*z+.56))*smooth(388,396,py);
      return [toX(px)-depth,y+relief,side*lateral];
    }, paint, 480, 144);
    scene.add(shell);
    bumperShell = shell;

    for (const side of [-1,1]) {
      seamStrips.push(scene.add(surface((u,v) => {
        const py = 344+54*u;
        const px = 937-2*smooth(345,356,py)+2*smooth(378,390,py)-.65*v;
        const y = toY(py) - drop(py);
        return [toX(px),y,side*(halfWidth(px,y)+(seamFit ? .001 : .003))];
      },black,64,1)).children.at(-1));
    }
    add(new THREE.BoxGeometry(.012,.171,.342),black,[toX(968),toY(371) - rearDrop/2,0]);
    add(new THREE.BoxGeometry(.004,.157,.33),material(0xe4e4dd,.42),[toX(970),toY(371) - rearDrop/2,0]);
    for (const z of [-.105,.105]) {
      add(new THREE.SphereGeometry(.006,12,8),chrome,[toX(970.5),toY(358) - rearDrop/2,z]);
    }
    const pipe = new THREE.CylinderGeometry(.055,.055,.25,48,1,true).rotateZ(Math.PI/2);
    add(pipe,chrome,[toX(980)-.125,toY(401) - rearDrop,-.56]);
    add(new THREE.CylinderGeometry(.052,.052,.24,48).rotateZ(Math.PI/2),black,[toX(980)-.122,toY(401) - rearDrop,-.56]);
  }

  function addRearLights() {
    // Unroll the rear view (photo 7) around both corners to the wing
    // cutouts in photo 9. The centre of the boot is column zero.
    const lens = material(0xffffff, wrapLamp ? .3 : .24, .18, {
      map: rearLensMap(), clearcoat: 1,
      clearcoatRoughness: wrapLamp ? .6 : smoothLamp ? .19 : .115,
      envMapIntensity: wrapLamp ? .46 : .58
    });
    if (wrapLamp) {
      // Iteration 46: the lens is one continuous band wrapped around the wing corner on the
      // large-radius plan curve of rearWrap.js, the same curve the body corner above it follows.
      // The texture coordinate t runs with the arc length of the plan curve on a continuous
      // pitch, so the ribs and bands flow around the corner without a change of direction.
      const wrap = createRearWrap({ halfWidth, toY, scale, slope47: lampSlope });
      const vBevel = 36;
      const lampPoint = (t, down, flat = false, lift = 0) => {
        const p = wrap.lampAt(t, down);
        const tt = Math.min(t, p.tip);
        const seam = Math.abs(tt - 95 - 6 * down);
        const bevel = flat ? 1 : Math.min(1, vBevel * down, vBevel * (1 - down), (p.tip - tt) / 6);
        const rise = .0015 * Math.sin(Math.PI * down) - .003 * Math.max(0, 1 - seam / 3);
        const inset = rise - (1 - bevel) * .0045 + lift;
        return [toX(p.px) + inset * Math.cos(p.angle), p.y, p.z + inset * Math.sin(p.angle)];
      };
      scene.add(surface((u, v) => {
        const t = Math.abs(880 * u - 440);
        const [x, y, z] = lampPoint(t, 1 - v);
        return [x, y, Math.sign(.5 - u) * z];
      }, lens, 440, 56));
      // Thin dark gasket: a border tucked just behind the rolled lens edges, visible around the
      // top, the bottom and the front end, as on the photos.
      scene.add(surface((u, v) => {
        const [x, y, z] = lampPoint(Math.abs(880 * u - 440), .034 * v, true, -.003);
        return [x, y, Math.sign(.5 - u) * z];
      }, black, 440, 1));
      scene.add(surface((u, v) => {
        const [x, y, z] = lampPoint(Math.abs(880 * u - 440), 1 - .015 * v, true, -.003);
        return [x, y, Math.sign(.5 - u) * z];
      }, black, 440, 1));
      for (const side of [1, -1]) {
        // Dark rim around the front end of the side strip.
        scene.add(surface((u, v) => {
          const down = 1 - v;
          const [x, y, z] = lampPoint(wrap.tTip(down) - 1.6 * (1 - u), down, true, -.0035);
          return [x, y, side * z];
        }, black, 3, 24));
        // Dark gasket backing tucked behind the lens closes the gap to the rounded body corner.
        scene.add(surface((u, v) => {
          const down = -.008 + 1.016 * v;
          const t = LAMP_T0 - 4 + (wrap.tTip(down) - (LAMP_T0 - 4)) * u;
          const [x, y, z] = lampPoint(t, down, true, -.004);
          return [x, y, side * z];
        }, black, 72, 12));
      }
    } else if (smoothLamp) {
      // Iteration 45: the lens bends around the rear corner on one wide plan curve
      // and keeps the same arc length per texel as the rear face, so the optics are not
      // squeezed into vertical stripes. The plan turn is a Bezier that leaves the rear
      // face and reaches the flank tangentially, with an even bend over its length.
      const T0 = 330, T1 = 403, TURN = 18, BEND = .58, STEPS = 64;
      const ease = x => {
        x = Math.min(1, Math.max(0, x));
        return x * x * x * (x * (6 * x - 15) + 10);
      };
      const ramp = (t, a, b) => ease((t - a) / (b - a));
      const planPoint = (s, back, px1, z0, zf) => {
        const u = 1 - s, b0 = u * u * u, b1 = 3 * u * u * s, b2 = 3 * u * s * s, b3 = s * s * s;
        return [
          (b0 + b1) * back + b2 * (px1 + BEND * TURN) + b3 * px1,
          b0 * z0 + b1 * (z0 + BEND * (zf - z0)) + (b2 + b3) * zf,
        ];
      };
      // Map equal parts of the unrolled lamp (w) to equal lengths along the plan curve.
      const curveAt = s => {
        const r = TURN / (scale * .083), u = 1 - s;
        return [-r * (3 * u * s * s * (1 - BEND) + s * s * s),
          3 * u * u * s * BEND + 3 * u * s * s + s * s * s];
      };
      const cum = [0], samples = 160;
      for (let i = 1; i <= samples; i++) {
        const a = curveAt((i - 1) / samples), b = curveAt(i / samples);
        cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
      }
      const param = [];
      for (let j = 0; j <= STEPS; j++) {
        const target = cum[samples] * j / STEPS;
        let k = 1;
        while (k < samples && cum[k] < target) k++;
        const span = cum[k] - cum[k - 1];
        param.push((k - 1 + (span > 1e-12 ? (target - cum[k - 1]) / span : 0)) / samples);
      }
      const vBevel = 36;
      const lampPoint = (t, down, flat = false, lift = 0) => {
        const top = 307 + 1.5 * (t / 440) ** 2 + 9 * ramp(t, 326, 440) + .9 * ramp(t, 428, 440);
        const bottom = 343 + .8 * (t / 440) ** 2 + 1.5 * ramp(t, 320, 440) - .6 * ramp(t, 430, 440);
        const y = toY(top + (bottom - top) * down);
        const back = 962.8 + 2 * down;
        const z0 = halfWidth(back, y) + .0015 - .058;
        let px, z, angle;
        if (t <= T0) {
          px = back;
          z = z0 * (t / T0);
          angle = 0;
        } else if (t < T1) {
          const w = (t - T0) / (T1 - T0), k = Math.min(STEPS - 1, Math.floor(w * STEPS));
          const s = param[k] + (param[k + 1] - param[k]) * (w * STEPS - k);
          const px1 = back - TURN, zf = halfWidth(px1, y) + .0015;
          [px, z] = planPoint(s, back, px1, z0, zf);
          const q = 1 - s, dz = zf - z0;
          const dx = 3 * (-2 * (TURN - BEND * TURN) * q * s - BEND * TURN * s * s) / scale;
          const slope = 3 * (BEND * dz * q * q + 2 * (dz - BEND * dz) * q * s);
          angle = Math.atan2(-dx, slope);
        } else {
          const px1 = back - TURN;
          const end = 929 + 7 * down + 3 * Math.max(0, 1 - 4 * down) ** 2;
          px = px1 + (end - px1) * (t - T1) / (440 - T1);
          z = halfWidth(px, y) + .0015;
          angle = Math.PI / 2;
        }
        const seam = Math.abs(t - 95 - 6 * down);
        const bevel = flat ? 1 : Math.min(1, vBevel * down, vBevel * (1 - down), (440 - t) / 8);
        const rise = .0015 * Math.sin(Math.PI * down) - .003 * Math.max(0, 1 - seam / 3);
        const inset = rise - (1 - bevel) * .0045 + lift;
        return [toX(px) + inset * Math.cos(angle), y, z + inset * Math.sin(angle)];
      };
      scene.add(surface((u, v) => {
        const t = Math.abs(880 * u - 440);
        const [x, y, z] = lampPoint(t, 1 - v);
        return [x, y, Math.sign(.5 - u) * z];
      }, lens, 440, 56));
      // Thin dark gap along the top edge, the outer ends and the bumper seam, as on the photos.
      scene.add(surface((u, v) => {
        const t = Math.abs(880 * u - 440);
        const [x, y, z] = lampPoint(t, .034 * v, true, .0005);
        return [x, y, Math.sign(.5 - u) * z];
      }, black, 440, 1));
      scene.add(surface((u, v) => {
        const t = Math.abs(880 * u - 440);
        const [x, y, z] = lampPoint(t, 1 - .015 * v, true, .0005);
        return [x, y, Math.sign(.5 - u) * z];
      }, black, 440, 1));
      for (const side of [1, -1]) scene.add(surface((u, v) => {
        const [x, y, z] = lampPoint(440 - 1.4 * (1 - u), 1 - v, true, .0005);
        return [x, y, side * z];
      }, black, 3, 24));
    } else scene.add(surface((u, v) => {
      const t = Math.abs(880*u - 440), down = 1 - v;
      const corner = Math.min(1, Math.max(0, (t - 336) / 32));
      const wing = Math.max(0, (t - 368) / 72);
      const angle = corner * Math.PI / 2;
      const bend = corner ** 2 * (3 - 2 * corner);
      const top = tallerLid
        ? 307 + 1.5*(t/440)**2 + 4*bend + 6*wing**2
        : 302 + 2*(t/440)**2 + 7*bend + 7*wing**2;
      const bottom = 343 + wing;
      // The side of the lamp sits lower and flatter: the rear face keeps its height,
      // and the corner blends into a 22% shorter side strip against the bumper seam.
      // Iteration 43 fits the strip to photo 9: ~30 px tall, top from the corner crease
      // (314 px) to the front curve (321 px), bottom along the bumper seam (343 px).
      // The side wing reaches the seam 1.5 px lower than the rear face; the ramp
      // keeps the corner join continuous.
      const sideBottom = lampFit && wing > 0
        ? bottom + 1.5 * Math.min(1, wing / .06)
        : bottom;
      const sideTop = lampFit
        ? (wing > 0 ? 313.05 + 8.15*wing : top + 1.0*bend)
        : sleekRear ? top + .22*bend*(bottom-top) - .75*wing : top;
      const y = toY(sideTop + (sideBottom - (sleekRear ? .75*wing : 0) - sideTop) * down);
      const seam = Math.abs(t - 95 - 6 * down);
      const bevel = sleekRear
        ? Math.min(1, v*56, down*56, (440-t)/2.5)
        : Math.min(1, v*40, down*40, (440-t)/3);
      const rise = (sleekRear ? .0015 : .004) * Math.sin(Math.PI*v)
        - (sleekRear ? .003 : .004) * Math.max(0, 1-seam/3);
      const back = lampFit ? 962.8 + 2.0*down
        : tallerLid ? 963.7 + 2.5*down : flushRear ? 962.7 + 3.5*down : 966 + 3*down;
      const end = (lampFit ? 929 : 930) + 7 * down + 3 * Math.max(0, 1-4*down) ** 2;
      const radius = sleekRear ? 2 : 9;
      const px = back - radius * (1 - Math.cos(angle)) + (end - back + radius) * wing;
      const z = halfWidth(px, y) + (flushRear ? (sleekRear ? .0015 : .003) : .011)
        - (sleekRear ? .052 - .026*bend : .052) * (1-Math.sin(angle));
      // Return the perimeter into the body even at the crowned boot edge.
      const depth = sleekRear ? .0045 : flushRear ? .009 : .015 + .025 * (1-down) * Math.cos(angle);
      const inset = rise - (1-bevel) * depth;
      return [
        toX(px) + inset * Math.cos(angle),
        y,
        Math.sign(.5-u) * (z * Math.min(1,t/336) + inset * Math.sin(angle))
      ];
    }, lens, 440, sleekRear ? 56 : 40));

    if (sculptedSpoiler) return;
    const stop = material(0x740812, .19, .3, {clearcoat: 1});
    for (const [width, radius, x, mat] of [[.44,.011,945,black],[.433,.008,946,stop]]) {
      add(new THREE.CapsuleGeometry(radius, width, 6, 20).rotateX(Math.PI/2),
        mat, [toX(x),toY(271),0]);
    }
  }

  const plated = material(0xc0c5cb,.16,.93,{clearcoat:1,envMapIntensity:1.08});
  const toyota = chromeBadges ? toyotaEmblem(plated) : null;
  if (chromeBadges) {
    // Local +Z faces out of the sloping boot panel, local +X points to the viewer's right.
    const trim = new THREE.Group();
    trim.rotation.y = Math.PI/2;
    trim.rotateX(-Math.atan(6.5/16));
    trim.position.set(toX(959.1),toY(289),0);
    toyota.scale.setScalar(.101);
    trim.add(toyota);
    const letters = new THREE.Mesh(tourerLettering(),plated);
    // Each glyph follows the shallow crown of the panel.
    const vertices = letters.geometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const z = .636 - vertices.getX(i);
      const crown = .009 * (1 - Math.sqrt(1 - (z/.68)**2));
      vertices.setZ(i,vertices.getZ(i) - .38*crown);
    }
    letters.position.set(-.636,-.036,-.0006);
    trim.add(letters);
    scene.add(trim);
  } else if (tourerS) {
    const badge = material(0xffffff,.27,.24,{
      map: tourerBadgeMap(), transparent: true, depthWrite: false
    });
    badge.userData.fixed = true;
    // Follow the sloping face between the top of the lid and its lower crease.
    scene.add(surface((u,v) => {
      const z = .634 - .218*u;
      const py = 297.5 - 8*v;
      const crown = .009 * (1 - Math.sqrt(1 - (z/.68)**2));
      const px = 956 + (py - crown*scale - 282) * 6.5/16;
      return [toX(px)+.0018,toY(py),z];
    },badge,24,4));
  }

  if (sculptedSpoiler) {
    // Photo 7 gives the opening and shoulder radii. Photo 9 gives the
    // swept side profile: a thin leading edge and a raised trailing edge.
    // Half-span (m), leading and trailing x, top and underside y (side pixels).
    // Raise the centre with the lid while the wide feet stay seated on the wings.
    const lift = tallerLid ? 6 : 0;
    const stations = [
      [0,    917, 960, 269,   275],
      [.43,  913, 959, 270,   276],
      [.51,  910, 958, 270.5, 277],
      [.55,  908, 957, 271,   279],
      [.57,  907, 956, 271.4, 282],
      [.58,  906, 955, 271.7, 287],
      [.60,  905, 955, 272,   289],
      [.65,  905, 954, 273,   290],
      [.68,  906, 953, 275,   290],
      [.698, 909, 952, 278,   289],
      [.706, 912, 950, 282,   288],
      [.70,  915, 948, 286,   290],
      [.68,  918, 944, 293,   293]
    ];
    if (rearLines) {
      // Iteration 48: raise the outer stations so the spoiler ends above the fender crease.
      for (let i = 5; i < stations.length; i++) {
        const s = stations[i];
        const topCut = i === 12 ? 12 : i === 11 ? 6 : i === 10 ? 2 : 0;
        const baseCut = i === 12 ? 12 : i === 11 ? 8 : 6;
        s[3] -= topCut;
        s[4] -= baseCut;
      }
    }
    const sections = stations.map(([z,front,back,top,base]) => {
      const depth = base-top;
      const rise = lift * (1 - .5*THREE.MathUtils.smoothstep(z,.43,.62));
      const point = (x,h) => new THREE.Vector3(toX(front+(back-front)*x),toY(top-rise+Math.min(depth,7)*h + Math.max(0,depth-7)*h**3 + 5*(1-x)**2),z);
      return new THREE.CatmullRomCurve3([
        point(0,.48),point(.05,.27),point(.32,.07),point(.68,0),
        point(.94,.08),point(1,.28),point(.98,.52),point(.9,.72),
        point(.78,1),point(.56,1),point(.24,.96),point(.04,.73)
      ],true,'catmullrom');
    });
    // Interpolate matching points across the boot to blend the feet into the blade.
    const rails = Array.from({length:97},(_,i) => {
      const half = sections.map(c => c.getPoint(i/96));
      const mirror = half.slice(1).reverse().map(p => new THREE.Vector3(p.x,p.y,-p.z));
      return new THREE.CatmullRomCurve3([...mirror,...half]);
    });
    scene.add(surface((u,v) => rails[Math.round(v*96)].getPoint(u).toArray(),paint,288,96));

    // Narrow centre support under the stop light.
    add(new THREE.CylinderGeometry(.029,.023,.052 + lift/(2*scale),32).scale(1.65,1,1),
      paint,[toX(943),toY(278-.75*lift),0]);
    const stop = material(0x950c13,.18,.3,{clearcoat:1});
    for (const [radius,x,mat] of [[.011,960,black],[.0085,960.6,stop]]) {
      add(new THREE.CapsuleGeometry(radius,.42,8,24).rotateX(Math.PI/2),
        mat,[toX(x),toY(272-lift),0]);
    }
  } else {
    add(new THREE.CapsuleGeometry(.028, 1.3, 6, 16).rotateX(Math.PI / 2).scale(2.6, 1, 1), paint, [toX(932), toY(271), 0]);
    for (const z of [-.6, .6]) add(new THREE.BoxGeometry(.13, .08, .05), paint, [toX(928), toY(278), z]);
  }

  // Wheel wells: a dark barrel over each tire and a dark wall behind it, so the far wheel
  // does not show through the arch.
  if (wheelWell) {
    const well = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 1, metalness: 0, envMapIntensity: .35, side: THREE.DoubleSide });   // dark matt plastic liner
    const r = 74.5 / scale;
    for (const px of wheels) {
      // The liner hides behind the fender: its outer edge stays inside the body at every
      // station of the arch, as on the front photo, where the arch wall is not seen past the wing.
      let outer = Infinity;
      for (let k = -8; k <= 8; k++) outer = Math.min(outer, halfWidth(px + 75 * k / 8, toY(wheelY)));
      outer = linerInBody ? outer - .02 : .86;   // before iteration 14 the liner stuck out past the wing
      const inner = .5, len = outer - inner, mid = (outer + inner) / 2;
      for (const side of [1, -1]) {
        const at = [toX(px), toY(wheelY)];
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 40, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), well);
        barrel.position.set(at[0], at[1], side * mid);
        scene.add(barrel);
        const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40, 0, Math.PI), well);   // upper half, like the barrel
        disc.position.set(at[0], at[1], side * inner);
        scene.add(disc);
        // The arch ends in a vertical step down to the sill; the liner follows it.
        for (const end of [-1, 1]) {
          // From iteration 14 the step ends at the underside of the body, so no dark block
          // hangs out under the bumper: the black parts under the car are the mud flaps below.
          const low = linerInBody ? Math.max(toY(446), section(px + end * 74.5).bottom) : toY(446);
          const drop = Math.max(.001, toY(wheelY) - low);
          const step = new THREE.Mesh(new THREE.PlaneGeometry(len, drop).rotateY(Math.PI / 2), well);
          step.position.set(at[0] + end * r, at[1] - drop / 2, side * mid);
          scene.add(step);
        }
      }
    }
  }

  // Rear mud flaps (photos 7 and 8): a flat black rubber plate hangs from the underside of the
  // body right behind each rear tire, as wide as the tire, with rounded lower corners, and
  // wraps a little round the tire towards its outer edge.
  if (linerInBody) {
    // Worn dark-grey rubber: a fine speckle and a few pale scuffs, lighter towards the bottom edge.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const g = canvas.getContext('2d');
    g.fillStyle = '#2b2c2d'; g.fillRect(0, 0, 256, 256);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2600; i++) { const v = 30 + rnd() * 42; g.fillStyle = `rgba(${v},${v},${v + 2},.55)`; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
    for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(120,118,112,${.1 + rnd() * .14})`; g.lineWidth = 1 + rnd() * 2; g.beginPath(); const x = rnd() * 256, y = 100 + rnd() * 156; g.moveTo(x, y); g.lineTo(x + rnd() * 40 - 20, y + rnd() * 30); g.stroke(); }
    const dust = g.createLinearGradient(0, 120, 0, 256); dust.addColorStop(0, 'rgba(110,106,98,0)'); dust.addColorStop(1, 'rgba(110,106,98,.28)');
    g.fillStyle = dust; g.fillRect(0, 0, 256, 256);
    const rubberMap = new THREE.CanvasTexture(canvas);
    rubberMap.colorSpace = THREE.SRGBColorSpace;
    rubberMap.wrapS = rubberMap.wrapT = THREE.RepeatWrapping;
    rubberMap.repeat.set(1 / .21, 1 / .135);   // the extruded outline has uv in metres
    rubberMap.offset.y = 1;                   // the bottom edge gets the dust
    const rubber = new THREE.MeshStandardMaterial({ map: rubberMap, roughness: .88, metalness: 0, side: THREE.DoubleSide });
    const px = wheels[wheels.length - 1];
    const gap = 78;                                    // px behind the hub: a hand behind the tire (radius 67.3)
    const x0 = toX(px + gap);
    const bodyBottom = section(px + gap).bottom;
    const top = bodyBottom + .02;                       // about .35: measured on photo 8 with the model's camera fitted to it
    // Outline measured on photo 8: the model's camera was fitted to the photo (wheels and
    // spoiler ends), and the flap corners were cast from it onto the flap plane. The flap is
    // 0.21 m wide and 0.135 m high at its outer edge; its top edge slopes down towards the car
    // (the painted lip covers it), the bottom is flat and short at the inner side, and a long
    // diagonal rounds the lower outer corner.
    const H = .135, W = .21, zIn = .628, SLOPE = .076;
    const shape = new THREE.Shape();
    shape.moveTo(0, -SLOPE); shape.lineTo(W, 0); shape.lineTo(W, -.065);
    shape.quadraticCurveTo(.16, -H, .06, -H); shape.lineTo(0, -H); shape.lineTo(0, -SLOPE);
    for (const side of [1, -1]) {
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: .012, bevelEnabled: false, curveSegments: 8 });
      geometry.translate(0, 0, -.006);
      const pos = geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / W;                     // 0 at the inner edge, 1 at the outer edge
        pos.setZ(i, pos.getZ(i) - .035 * u * u);        // the outer edge curls forward, round the tire
      }
      geometry.computeVertexNormals();
      geometry.rotateY(-Math.PI / 2);                  // plate faces the rear; shape x runs across the car
      // Between the high rear arch of the model and the flap: the lower edge of the body, bent
      // down in body colour over the flap's sloping top edge, as the painted bumper corner is on the photo.
      const lipTop = bodyBottom + .03 - top;
      const lipShape = new THREE.Shape();
      lipShape.moveTo(0, -SLOPE); lipShape.lineTo(W, 0); lipShape.lineTo(W, lipTop); lipShape.lineTo(0, lipTop); lipShape.lineTo(0, -SLOPE);
      const lipGeometry = new THREE.ExtrudeGeometry(lipShape, { depth: .012, bevelEnabled: false });
      lipGeometry.translate(0, 0, -.006);
      lipGeometry.rotateY(-Math.PI / 2);
      const lip = new THREE.Mesh(lipGeometry, paint);
      lip.position.set(x0 + .004, top, side * zIn);
      lip.scale.z = side;
      scene.add(lip);
      const flap = new THREE.Mesh(geometry, rubber);
      flap.position.set(x0, top, side * zIn);
      flap.rotation.z = .1;                            // the bottom kicks out to the rear a little
      flap.scale.z = side;                             // mirror for the far side
      scene.add(flap);
    }
  }

  // Five-spoke alloy wheels as in the photos: broad flat-topped spokes with rounded shoulders
  // that stay slim at mid radius and flare late into a single casting flange, large rounded
  // triangular windows over a dark cavity, a domed cap with the raised Toyota badge and a
  // tilted valve stem in the lower right window. The traced rim edge on
  // cresta-9-wheel-contours.png is 46.1 px from the hub, and the geometry below is authored for
  // a 42 px rim with an outer lip bead of LIP_R, so it is scaled in its plane to that radius.
  // From iteration 5 (rimInside) the hollow tire of main.js is cut to 46.1 px and the rim sits
  // in it: the lip runs 0.7 px under the tire bead, so the visible rim edge stays at 46.1 px,
  // and ends level with the bead, 8 mm behind the widest point of the sidewall, z .855. Up to
  // iteration 4 the rim face lies on the sidewall plane.
  const R = 42 / scale;
  const LIP_R = .0080, LIP_H = .0060;
  const RIM_SCALE = (rimInside ? 46.8 : 46.1) / (42 + LIP_R * scale);
  const LIP_TOP = .026 + LIP_H;                  // outermost point of the lip in rim-local z
  const RIM_Z = rimInside ? .855 - .008 - LIP_TOP : .855;
  // Painted silver pewter paint family: satin finish, soft highlights, no chrome mirror.
  const satin = { envMapIntensity: 1.0 };
  const alloy = material(0x5a5b57, .27, .55, satin);
  const flangeAlloy = material(0x5d5e5a, .26, .55, satin);
  const capAlloy = material(0x595a56, .25, .55, satin);
  const badgeAlloy = material(0x676862, .23, .58, satin);
  const barrel = material(0x2c2f31, .48, .5, { envMapIntensity: .4 });
  const rotorMat = material(0x131517, .62, .5, { envMapIntensity: .25 });
  const hubMat = material(0x0c0e10, .72, .45, { envMapIntensity: .2 });
  const caliperMat = material(0x101214, .74, .3, { envMapIntensity: .2 });
  const badgeMat = badgeAlloy;
  const empty = material(0x010202, .95, .05);

  // Iteration 8 (brakes): what really sits behind the windows. A cast-iron brake disc with a
  // hat, a painted caliper over its edge, and a dark dust shield behind, so the windows show
  // lit grey metal and not a black hole.
  function discTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#4c4f52';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 160; i++) {   // fine concentric scoring from the pads
      const r = 120 + Math.random() * 136, v = 60 + Math.random() * 70;
      g.strokeStyle = `rgba(${v},${v},${v + 4},${.15 + Math.random() * .25})`;
      g.lineWidth = .6 + Math.random() * 1.6;
      g.beginPath(); g.arc(256, 256, r, 0, Math.PI * 2); g.stroke();
    }
    for (let i = 0; i < 2500; i++) {   // light rust bloom
      g.fillStyle = `rgba(110,78,52,${Math.random() * .08})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const discMat = material(0x8c8c8c, .62, .3, { map: brakes ? discTexture() : null, envMapIntensity: .22 });
  const discEdgeMat = material(0x6f6c69, .62, .7, { envMapIntensity: .5 });
  const hatMat = material(0x4b4d4f, .55, .6, { envMapIntensity: .5 });
  const underbody = material(0x1c1e21, .9, .2, { envMapIntensity: .25 });
  const suspMetal = material(0x2c2f33, .55, .55, { envMapIntensity: .35 });
  const barrelLit = material(0x7e817f, .4, .6, { envMapIntensity: .8 });   // inner wall of the rim catches light, as in the photos
  const caliperPaint = material(0x5d636a, .36, .55, { envMapIntensity: .8 });

  // Half-width of a spoke in metres by radius: broad at the hub collar, narrow through the
  // middle, then a late flare into the rim foot. Smooth monotone Hermite interpolation.
  const R_SPOKE_ROOT = .055, FACE_R = R - .024;
  const W_TABLE = [[.050, .0315], [.081, .0328], [.091, .0325], [.100, .0308], [.108, .0292],
    [.118, .0280], [.127, .0272], [.137, .0270], [.148, .0274], [.158, .0286], [.169, .0314],
    [.178, .0374], [FACE_R, .0475]];
  // Iteration 10 (broadSpokes): proportions measured on the wheel photos, as a share of the
  // visible rim radius: spokes about .25 wide at mid radius, windows from .45 to .76 of the
  // radius, and a broad flat outer ring of about .24. The spokes flare at both ends into the
  // hub ring and the outer ring, so the windows are small rounded triangles.
  const WIN_IN = .099, WIN_OUT = .166;
  const W_BROAD = [[.050, .040], [.088, .040], [.096, .035], [.104, .0310], [.114, .0292], [.126, .0288],
    [.138, .0290], [.148, .0310], [.156, .0350], [.162, .0420], [.168, .0540], [.176, .0700], [FACE_R, .0800]];
  function widthAt(r) {
    const t = broadSpokes ? W_BROAD : W_TABLE;
    if (r <= t[0][0]) return t[0][1];
    if (r >= t[t.length - 1][0]) return t[t.length - 1][1];
    let i = 1;
    while (r > t[i][0]) i++;
    const [x0, y0] = t[i - 1], [x1, y1] = t[i], h = x1 - x0, s = (r - x0) / h;
    const slope = j => {
      if (j <= 0) return (t[1][1] - t[0][1]) / (t[1][0] - t[0][0]);
      if (j >= t.length - 1) return (t[j][1] - t[j - 1][1]) / (t[j][0] - t[j - 1][0]);
      const d0 = (t[j][1] - t[j - 1][1]) / (t[j][0] - t[j - 1][0]);
      const d1 = (t[j + 1][1] - t[j][1]) / (t[j + 1][0] - t[j][0]);
      return d0 * d1 <= 0 ? 0 : 2 * d0 * d1 / (d0 + d1);
    };
    const s2 = s * s, s3 = s2 * s, m0 = slope(i - 1), m1 = slope(i);
    return (2 * s3 - 3 * s2 + 1) * y0 + (s3 - 2 * s2 + s) * h * m0
      + (-2 * s3 + 3 * s2) * y1 + (s3 - s2) * h * m1;
  }

  // Flat-topped spoke: a thin plate with a flat plateau, a soft crown and rounded shoulders
  // that turn into almost vertical flanks. Its top is a gentle rise, not a dome, and the foot
  // ends flush with the flange surface so there is no groove.
  // Iteration 11 (domedFace): the face is slightly convex, the centre stands DOME proud of the
  // outer ring. The spokes run over the window bead and lie on top of the outer ring, then
  // fall to it over the last 18 mm, as on the photos.
  const DOME = .005, RING_Z = .0163, SPOKE_TIP = WIN_OUT + .018;
  const smooth = t => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
  function domedTop(r) {
    const base = .0200 + DOME * (1 - smooth((r - WIN_IN + .012) / (WIN_OUT - WIN_IN + .012)));
    if (r <= WIN_OUT) return base;
    return base - (base - (RING_Z - .0004)) * smooth((r - WIN_OUT) / (SPOKE_TIP - WIN_OUT));
  }
  const SPOKE_STEPS = domedFace ? 44 : 32;
  const TOP_T = [-1, -.94, -.86, -.77, -.67, -.58, -.52, -.36, -.18, 0, .18, .36, .52, .58, .67, .77, .86, .94, 1];
  function spokeGeometry() {
    const m = TOP_T.length + 2, P = .58, CROWN = .0024;
    const topZ = (t, zTop, h) => {
      const a = Math.abs(t);
      if (a <= P) return zTop - CROWN * (a / P) ** 2;
      const s = Math.min(1, (a - P) / (1 - P));
      return zTop - CROWN - (h - CROWN) * (1 - Math.sqrt(Math.max(0, 1 - s * s)));
    };
    const positions = [], indices = [];
    for (let i = 0; i <= SPOKE_STEPS; i++) {
      const r0 = broadSpokes ? WIN_IN - .012 : R_SPOKE_ROOT, r1 = domedFace ? SPOKE_TIP : broadSpokes ? WIN_OUT + .010 : FACE_R;   // broad spokes grow out of the hub ring and sink into the outer ring
      const r = r0 + (r1 - r0) * i / SPOKE_STEPS;
      const u = Math.min(1, Math.max(0, (r - .07) / (FACE_R - .07)));
      const w = widthAt(r) * (spokes === 6 && !broadSpokes ? .8 : 1);   // six spokes are slimmer than five
      const zTop = domedFace ? domedTop(r) : .0180 + .0020 * Math.pow(u, 1.15);
      const h = .0060 + .0024 * u;
      const zBack = zTop - h - .0030;
      for (let j = 0; j < m; j++) {
        let x, z;
        if (j === 0) { x = -w; z = zBack; }
        else if (j === m - 1) { x = w; z = zBack; }
        else {
          const t = TOP_T[j - 1];
          x = w * t;
          z = topZ(t, zTop, h);
        }
        const psi = Math.asin(Math.max(-.95, Math.min(.95, x / r)));
        positions.push(r * Math.sin(psi), r * Math.cos(psi), z);
      }
    }
    for (let i = 0; i < SPOKE_STEPS; i++) {
      for (let j = 0; j < m; j++) {
        const a = i * m + j, b = i * m + (j + 1) % m;
        const c = (i + 1) * m + j, d = (i + 1) * m + (j + 1) % m;
        indices.push(a, b, c, b, d, c);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  const spokeGeometryShared = spokeGeometry();

  // A lathe profile around the wheel axis: points are [radius, z] in rim-local metres.
  function latheGeometry(points, mat, segments = 64) {
    const geometry = new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), segments).rotateX(Math.PI / 2);
    return new THREE.Mesh(geometry, mat);
  }

  // One casting flange: its front face rises from the window edge to the spoke foot, rolls
  // over a thin rounded outer lip and turns back behind the tire bead. No separate rings.
  const FOOT_Z = .0200;
  const flangeProfile = [
    [R - .031, .0040], [R - .0305, .0080], [R - .030, .0112], [R - .0292, .0145], [R - .0265, .0170],
    [R - .023, .0186], [R - .019, .0196], [FACE_R, FOOT_Z], [R - .023, .0205], [R - .0195, .0212],
    [R - .016, .0220], [R - .013, .0232], [R - .0105, .0248], [R - .0096, .0264],
    // Rounded outer lip bead: ellipse around r = R, z = .026 (radial LIP_R, axial LIP_H).
    ...[-70, -55, -40, -25, -10, 0, 12, 25, 40, 55, 70, 85, 100, 115, 130].map(deg => {
      const p = deg * Math.PI / 180;
      return [R + LIP_R * Math.sin(p), .026 + LIP_H * Math.cos(p)];
    }),
    [R + .002, .0192], [R - .006, .0174], [R - .016, .0150], [R - .026, .0130], [R - .030, .0112],
  ];
  // The broad outer ring moves the window edge in from R - .031 to WIN_OUT; the face stays flat
  // out to the spoke foot.
  const broadFlangeProfile = [
    ...flangeProfile.slice(0, 7).map(([r, z]) => [r - (R - .031 - WIN_OUT), z]),
    [R - .028, FOOT_Z - .0002], [R - .025, FOOT_Z], ...flangeProfile.slice(8),
  ];
  // Domed face: a rounded bead around the windows, then a flat ring below the spoke feet.
  const domedFlangeProfile = [
    [WIN_OUT, .0040], [WIN_OUT + .0005, .0090], [WIN_OUT + .0015, .0140], [WIN_OUT + .0035, .0175],
    [WIN_OUT + .0060, .0188], [WIN_OUT + .0090, .0186], [WIN_OUT + .0130, .0172], [WIN_OUT + .0170, RING_Z + .0001],
    [R - .025, RING_Z], [R - .020, RING_Z + .0003], [R - .016, .0176], [R - .013, .0200], [R - .0105, .0240],
    ...flangeProfile.slice(13),
  ];
  const flangeGeometry = latheGeometry(domedFace ? domedFlangeProfile : broadSpokes ? broadFlangeProfile : flangeProfile, flangeAlloy).geometry;
  // Iteration 12 (photoFace): the face as on the on-car photo. One cast face with six large
  // rounded triangular windows and rounded spokes, a flat cap a few millimetres proud of it and
  // a thin proud lip. Window sizes are measured on the photo as a share of the visible rim radius RV:
  // inner apex at .45, flanks almost radial, outer edge at .82, 37 degrees wide over most of
  // its length. Window centres are 24 degrees clockwise from 12 o'clock, then every 60 degrees.
  const RV = R + LIP_R;
  const PF = { FRONT: .0205, FIRST: 24, EDGE: .002, DOME: .008, DOME_IN: .100, DOME_OUT: .178, ROLL: .006, ROLL_W: .018 };
  const WINDOW_HALF = [[.452, 0], [.462, 3.5], [.48, 6.5], [.50, 8.8], [.55, 12.6], [.60, 15.0], [.65, 16.7],
    [.70, 17.8], [.75, 18.5], [.785, 18.8], [.805, 17.6], [.816, 13.5], [.821, 7], [.822, 0]];
  function windowOutline(centerDeg, grow) {
    const polar = [...WINDOW_HALF.map(([r, d]) => [r, -d]), ...WINDOW_HALF.slice(1, -1).reverse()];
    const toXY = ([rr, d]) => {
      const a = (centerDeg + d) * Math.PI / 180;
      return new THREE.Vector3(rr * RV * Math.sin(a), rr * RV * Math.cos(a), 0);
    };
    const pts = new THREE.CatmullRomCurve3(polar.map(toXY), true, 'centripetal').getSpacedPoints(140).slice(0, -1);
    // The front edge is `grow` outside the measured dark opening: the rounded edge fills that strip.
    const c = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length);
    return pts.map((p, i) => {
      const t = pts[(i + 1) % pts.length].clone().sub(pts[(i - 1 + pts.length) % pts.length]);
      const n = new THREE.Vector2(t.y, -t.x).normalize();
      if (n.x * (p.x - c.x) + n.y * (p.y - c.y) < 0) n.negate();
      return new THREE.Vector2(p.x + n.x * grow, p.y + n.y * grow);
    });
  }
  // The face is slightly convex (cresta-wheel-3.jpg): it is flat over the outer ring and rises by
  // DOME towards the hub, and every spoke has a rounded crown that rolls down by ROLL into the
  // windows. The mesh is built on rays from the hub, so the window edges stay exact: each ray
  // carries the face from the cap to the window and from the window to the outer ring.
  function photoDomeFaceGeometry() {
    const outlines = Array.from({ length: 6 }, (_, k) => windowOutline(PF.FIRST + 60 * k, PF.EDGE));
    const RA = .077, RB = R - .016, NA = 36, NB = 26, RAYS = 1440;
    const rays = [];
    for (let i = 0; i < RAYS; i++) {
      const a = 2 * Math.PI * i / RAYS, dx = Math.sin(a), dy = Math.cos(a), ts = [];
      for (const o of outlines) {
        for (let j = 0; j < o.length; j++) {
          const p = o[j], q = o[(j + 1) % o.length], ex = q.x - p.x, ey = q.y - p.y;
          const den = dx * ey - dy * ex;
          if (Math.abs(den) < 1e-12) continue;
          const t = (p.x * ey - p.y * ex) / den, u = (p.x * dy - p.y * dx) / den;
          if (t > 0 && u >= 0 && u < 1) ts.push(t);
        }
      }
      rays.push({ dx, dy, hit: ts.length >= 2, rin: Math.min(...ts), rout: Math.max(...ts) });
    }
    // Rays between windows close the face at a radius that blends between the window tips.
    for (let i = 0; i < RAYS; i++) {
      if (rays[i].hit) continue;
      let b = i, f = i;
      while (!rays[(b - 1 + RAYS) % RAYS].hit) b--;
      while (!rays[(f + 1) % RAYS].hit) f++;
      const A = rays[(b - 1 + RAYS) % RAYS], B = rays[(f + 1) % RAYS], t = (i - b + 1) / (f - b + 2);
      rays[i].rin = rays[i].rout = ((A.rin + A.rout) / 2) * (1 - t) + ((B.rin + B.rout) / 2) * t;
    }
    const distToWindow = (x, y) => {
      let best = Infinity;
      for (const o of outlines) {
        for (let j = 0; j < o.length; j++) {
          const p = o[j], q = o[(j + 1) % o.length], ex = q.x - p.x, ey = q.y - p.y;
          const t = Math.max(0, Math.min(1, ((x - p.x) * ex + (y - p.y) * ey) / (ex * ex + ey * ey)));
          const d = (x - p.x - t * ex) ** 2 + (y - p.y - t * ey) ** 2;
          if (d < best) best = d;
        }
      }
      return Math.sqrt(best);
    };
    const smooth = t => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };
    const base = r => PF.FRONT + PF.DOME * (1 - smooth((r - PF.DOME_IN) / (PF.DOME_OUT - PF.DOME_IN)));
    const height = (x, y, r) => {
      const d = distToWindow(x, y);
      const s = Math.max(0, 1 - d / PF.ROLL_W);
      return base(r) - PF.ROLL * (1 - Math.sqrt(1 - s * s));
    };
    const positions = [], indices = [], M = NA + NB;
    for (const ray of rays) {
      for (let j = 0; j < M; j++) {
        const r = j < NA ? RA + (ray.rin - RA) * j / (NA - 1) : ray.rout + (RB - ray.rout) * (j - NA) / (NB - 1);
        const x = r * ray.dx, y = r * ray.dy;
        positions.push(x, y, (j === NA - 1 || j === NA) && ray.hit ? base(r) - PF.ROLL : height(x, y, r));
      }
    }
    for (let i = 0; i < RAYS; i++) {
      const n = (i + 1) % RAYS;
      for (let j = 0; j < M - 1; j++) {
        if (j === NA - 1) continue;   // the window lies between the inner and the outer part
        const a = i * M + j, b = n * M + j, c = i * M + j + 1, d = n * M + j + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    const face = new THREE.BufferGeometry();
    face.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    face.setIndex(indices);
    face.computeVertexNormals();
    // Window walls: from the rolled edge straight back into the casting.
    const wall = [], wallIdx = [];
    for (let i = 0; i < RAYS; i++) {
      const n = (i + 1) % RAYS;
      if (!rays[i].hit || !rays[n].hit) continue;
      for (const j of [NA - 1, NA]) {
        const k = wall.length / 3;
        for (const idx of [i * M + j, n * M + j]) {
          const x = positions[idx * 3], y = positions[idx * 3 + 1], z = positions[idx * 3 + 2];
          wall.push(x, y, z, x, y, PF.FRONT - .022);
        }
        wallIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const walls = new THREE.BufferGeometry();
    walls.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
    walls.setIndex(wallIdx);
    walls.computeVertexNormals();
    return { face, walls };
  }
  const photoFaceGeoms = photoFace ? photoDomeFaceGeometry() : null;
  // Flat ring from the plate to a thin lip that stands a few millimetres proud.
  const photoFlangeGeometry = latheGeometry([
    [R - .024, PF.FRONT - .003], [R - .018, PF.FRONT], [R - .0155, PF.FRONT + .0005], [R - .013, .0222],
    [R - .0105, .0240], ...flangeProfile.slice(13),
  ], flangeAlloy, 120).geometry;
  // Iteration 13 (lacquer): metallic paint under a glossy clear coat, as on the studio photos.
  // The metallic base is light where the face turns to the light and goes dark graphite at a
  // grazing angle; the smooth clear coat on top adds sharp small highlights of the lamps.
  const coat = { clearcoat: 1, clearcoatRoughness: .03 };
  const faceSatin = lacquer ? material(0x9a9c9b, .38, .92, { envMapIntensity: .9, ...coat })
    : material(0x5a5b57, .34, .55, { envMapIntensity: 1.1 });
  const faceWall = lacquer ? material(0x6e706f, .45, .85, { envMapIntensity: .9, clearcoat: .7, clearcoatRoughness: .06 })
    : material(0x4a4b48, .45, .5, { envMapIntensity: .8, side: THREE.DoubleSide });
  const lipSatin = lacquer ? material(0xa0a2a1, .34, .92, { envMapIntensity: .9, ...coat })
    : material(0x5d5e5a, .38, .5, { envMapIntensity: 1.0 });
  if (lacquer) for (const m of [faceSatin, faceWall, lipSatin]) m.userData.lacquer = true;   // main.js gives them the studio reflection

  // Back of the broad ring, between the window edge and the barrel, and the hub ring the spokes
  // grow from around the cap.
  const ringBackGeometry = new THREE.RingGeometry(WIN_OUT - .001, R - .031, 72, 1);
  const hubRingGeometry = latheGeometry([[.060, .0195], [.088, .0199], [.094, .0196], [.097, .0188], [WIN_IN, .0168], [WIN_IN + .0012, .0120], [WIN_IN + .0012, .0030]].map(([r, z]) => [r, z + (domedFace && z > .01 ? DOME : 0)]), flangeAlloy).geometry;
  const barrelGeometry = new THREE.CylinderGeometry(R - .0315, R - .0315, .054, 64, 1, true).rotateX(Math.PI / 2);
  const backGeometry = new THREE.CircleGeometry(R - .008, 64);
  const rotorGeometry = new THREE.CircleGeometry(.094, 56);
  const rotorHubGeometry = new THREE.CircleGeometry(.050, 40);
  const caliperGeometry = new THREE.CapsuleGeometry(.017, .040, 6, 14);
  const DISC_R = .172, HAT_R = .082, DISC_Z = -.034;
  const discFaceGeometry = new THREE.RingGeometry(HAT_R, DISC_R, 64, 1);
  const discEdgeGeometry = new THREE.CylinderGeometry(DISC_R, DISC_R, .020, 64, 1, true).rotateX(Math.PI / 2).translate(0, 0, DISC_Z - .010);
  const hatGeometry = new THREE.CylinderGeometry(HAT_R - .006, HAT_R, .016, 48, 1, true).rotateX(Math.PI / 2).translate(0, 0, DISC_Z + .008);
  const hubFaceGeometry = new THREE.CircleGeometry(HAT_R - .006, 48);
  const deepBarrelGeometry = new THREE.CylinderGeometry(R - .0315, R - .0315, .095, 64, 1, true).rotateX(Math.PI / 2);   // the real barrel is deep and open at the back
  // Caliper: an annular block over the disc edge (r .118-.168, about 46 degrees), taller than the disc.
  const caliperBlock = (() => {
    const a0 = -.40, a1 = .40, ro = .177, ri = .128, steps = 16, shape = new THREE.Shape();
    for (let i = 0; i <= steps; i++) { const a = a0 + (a1 - a0) * i / steps; shape[i ? 'lineTo' : 'moveTo'](ro * Math.cos(a), ro * Math.sin(a)); }
    for (let i = steps; i >= 0; i--) { const a = a0 + (a1 - a0) * i / steps; shape.lineTo(ri * Math.cos(a), ri * Math.sin(a)); }
    const g = new THREE.ExtrudeGeometry(shape, { depth: .046, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2, curveSegments: 1 });
    return g.translate(0, 0, DISC_Z - .052);
  })();
  const CALIPER_AT = photoFace ? .1 : 1.0;   // iteration 12: in the window at 3 o'clock, as on the photo
  const BARREL_R = photoFace ? R - .026 : R - .0315;   // iteration 12: the large windows reach out to the barrel

  // Iteration 9 (realBrakes): parts in real proportions. Rim-local units are 1/1.07 of a metre
  // (RIM_SCALE), so a 276 mm disc is r .129 here. The disc face is 4-5 cm behind the backs of the
  // spokes, the caliper is a thick block over the disc edge with its outer face 2 cm behind the
  // spokes and 2 cm clear of the barrel, and a dark dust shield closes the view behind the disc.
  // Light falls off with depth: vertex colours darken the barrel, the shield and the caliper.
  const B9 = { DISC_R: .129, HAT_R: .072, DISC_Z: -.040, DISC_T: .021, CAL_RI: .104, CAL_RO: .160, CAL_A: .62, CAL_FRONT: -.013, CAL_BACK: -.084, SHIELD_Z: -.090 };
  const depthShade = (geometry, zNear, zFar, near, far) => {
    const { position } = geometry.attributes, colors = [];
    const a = new THREE.Color(near), b = new THREE.Color(far), c = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const t = Math.min(1, Math.max(0, (zNear - position.getZ(i)) / (zNear - zFar)));
      c.copy(a).lerp(b, Math.pow(t, .8));
      colors.push(c.r, c.g, c.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return geometry;
  };
  const sector = (ri, ro, a0, a1, z0, z1, bevel = .004) => {
    const shape = new THREE.Shape(), steps = 20;
    for (let i = 0; i <= steps; i++) { const a = a0 + (a1 - a0) * i / steps; shape[i ? 'lineTo' : 'moveTo'](ro * Math.cos(a), ro * Math.sin(a)); }
    for (let i = steps; i >= 0; i--) { const a = a0 + (a1 - a0) * i / steps; shape.lineTo(ri * Math.cos(a), ri * Math.sin(a)); }
    const depth = z1 - z0 - 2 * bevel;
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 1 })
      .translate(0, 0, z0 + bevel);
  };
  function disc9Texture() {
    // RingGeometry maps UVs over the outer radius: the canvas edge is the disc edge.
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d'), hat = 256 * B9.HAT_R / B9.DISC_R;
    g.fillStyle = '#5b4a3c';                                   // rust on the parts the pads miss
    g.fillRect(0, 0, 512, 512);
    const band = g.createRadialGradient(256, 256, hat + 8, 256, 256, 246);
    band.addColorStop(0, '#5d5853'); band.addColorStop(.5, '#6b6762'); band.addColorStop(1, '#5c5752');
    g.fillStyle = band;
    g.beginPath(); g.arc(256, 256, 246, 0, Math.PI * 2); g.arc(256, 256, hat + 8, 0, Math.PI * 2, true); g.fill();
    for (let i = 0; i < 220; i++) {                            // concentric scoring from the pads
      const r = hat + 10 + Math.random() * (234 - hat), v = 70 + Math.random() * 60;
      g.strokeStyle = `rgba(${v},${v - 3},${v - 6},${.12 + Math.random() * .22})`;
      g.lineWidth = .6 + Math.random() * 1.8;
      g.beginPath(); g.arc(256, 256, r, 0, Math.PI * 2); g.stroke();
    }
    for (let i = 0; i < 5000; i++) {                           // light surface rust
      g.fillStyle = `rgba(${120 + Math.random() * 30},${70 + Math.random() * 20},40,${Math.random() * .09})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const b9 = realBrakes ? {
    discFace: new THREE.RingGeometry(B9.HAT_R, B9.DISC_R, 72, 1),
    discEdge: depthShade(new THREE.CylinderGeometry(B9.DISC_R, B9.DISC_R, B9.DISC_T, 72, 2, true).rotateX(Math.PI / 2).translate(0, 0, B9.DISC_Z - B9.DISC_T / 2), B9.DISC_Z, B9.DISC_Z - B9.DISC_T, 0x6a625a, 0x2a2622),
    hat: new THREE.CylinderGeometry(B9.HAT_R - .004, B9.HAT_R, .028, 56, 1, true).rotateX(Math.PI / 2).translate(0, 0, B9.DISC_Z + .014),
    hatFace: new THREE.CircleGeometry(B9.HAT_R - .004, 56).translate(0, 0, B9.DISC_Z + .028),
    caliper: depthShade(sector(B9.CAL_RI, B9.CAL_RO, -B9.CAL_A, B9.CAL_A, B9.CAL_BACK, B9.CAL_FRONT, .007), B9.CAL_FRONT, B9.CAL_BACK, 0xa8a8a8, 0x262626),
    caliperRib: sector(B9.CAL_RI + .014, B9.CAL_RO - .012, -.40, .40, B9.CAL_FRONT - .004, B9.CAL_FRONT + .004, .003),
    bracket: depthShade(sector(B9.CAL_RI + .006, B9.CAL_RO - .004, -B9.CAL_A - .22, B9.CAL_A + .22, B9.CAL_BACK + .004, B9.DISC_Z - B9.DISC_T - .004, .003), B9.DISC_Z, B9.CAL_BACK, 0x707070, 0x262626),
    pinBoot: new THREE.CylinderGeometry(.009, .011, .022, 14).rotateX(Math.PI / 2),
    shield: depthShade(new THREE.CylinderGeometry(R - .034, B9.DISC_R + .006, .030, 72, 3, true).rotateX(Math.PI / 2).translate(0, 0, B9.SHIELD_Z + .015), B9.SHIELD_Z + .03, B9.SHIELD_Z, 0x2a2b2c, 0x0c0d0d),
    shieldBack: new THREE.CircleGeometry(BARREL_R + .001, 72).translate(0, 0, B9.SHIELD_Z - .002),
    barrel: depthShade(new THREE.CylinderGeometry(BARREL_R, BARREL_R, .102, 72, 8, true).rotateX(Math.PI / 2).translate(0, 0, .008 - .051), .006, -.094, 0x8a8c89, 0x111213),
  } : null;
  const b9Mat = realBrakes ? {
    disc: material(0x9a9690, .7, .25, { map: disc9Texture(), envMapIntensity: .18 }),
    discEdge: material(0xffffff, .65, .5, { vertexColors: true, envMapIntensity: .3 }),
    hat: material(0x4a4440, .7, .4, { envMapIntensity: .25 }),
    caliper: material(0x6a6b6a, .62, .35, { vertexColors: true, envMapIntensity: .45 }),   // matt grey casting, as in the photo
    caliperRib: material(0x505150, .58, .35, { envMapIntensity: .45 }),
    bracket: material(0x8a7660, .8, .3, { vertexColors: true, envMapIntensity: .2 }),     // rusty steel bracket
    boot: material(0x161718, .85, .05),
    shield: material(0xffffff, 1, 0, { vertexColors: true, envMapIntensity: .05, specularIntensity: .15 }),
    shieldBack: material(0x0b0c0c, 1, 0, { envMapIntensity: .05, specularIntensity: .1 }),
    barrel: material(0xffffff, .42, .55, { vertexColors: true, envMapIntensity: .55 }),
  } : null;
  // The cavity behind the spokes gets a fraction of the room light: no shadows are rendered,
  // so each part's colour is scaled by how much light reaches its depth.
  if (realBrakes) {
    const reach = { disc: .55, discEdge: .5, hat: .45, caliper: .7, caliperRib: .7, bracket: .5, shield: .3 };
    for (const [key, k] of Object.entries(reach)) b9Mat[key].color.multiplyScalar(k);
  }
  const bleedGeometry = new THREE.CylinderGeometry(.0045, .0045, .016, 10).rotateY(Math.PI / 2);

  // Domed centre cap with a softly rounded edge, only a few millimetres proud of the spoke roots.
  const CAP_R = .081;
  const capProfile = [
    [CAP_R, .010], [CAP_R, .0155], [.0808, .0180], [.0794, .0200], [.0765, .0214], [.0715, .0222],
    [.062, .0226], [.050, .02285], [.036, .0230], [.020, .02308], [.008, .0231], [0, .02312],
  ];
  const capGeometry = latheGeometry(capProfile, capAlloy, 56).geometry;
  // Iteration 12: the cap is a flat disc with a small rounded edge, 4-5 mm proud of the plate.
  const CAP_TOP = .0252;
  const photoCapGeometry = latheGeometry([[CAP_R, .010], [CAP_R, .0226], [CAP_R - .0008, .0238], [CAP_R - .0024, .0246],
    [CAP_R - .005, .0250], [.050, .0251], [0, CAP_TOP]], capAlloy, 96).geometry;
  // A small chrome emblem on a dark oval, about a quarter of the cap width.
  const emblemChrome = material(0xd4d7da, .14, 1, { envMapIntensity: 1.3 });
  const emblemBack = material(0x1b1c1e, .5, .3);
  const emblemBackGeometry = new THREE.CircleGeometry(.0225, 40).scale(1, .80, 1);

  // Raised three-ellipse Toyota badge, same silver as the cap: about 28% of the cap width.
  const badgeOuter = new THREE.TorusGeometry(.0195, .0032, 10, 40);
  const badgeHoriz = new THREE.TorusGeometry(.0155, .0028, 10, 36);
  const badgeVert = new THREE.TorusGeometry(.0075, .0028, 10, 28);

  // Valve stem: a short rubber stem leaning away from the hub with a round metallic cap,
  // sitting near the rim edge of the lower right window as in the wheel photos.
  const valveRubber = material(0x17181a, .8, .05);
  const valveCapMat = material(0x6c6e6a, .32, .55, { envMapIntensity: .9 });
  const valveStemGeometry = new THREE.CylinderGeometry(.0040, .0046, .018, 12).rotateX(Math.PI / 2).translate(0, 0, .009);
  const valveCapGeometry = new THREE.CylinderGeometry(.0065, .0065, .007, 16).rotateX(Math.PI / 2).translate(0, 0, .0215);
  const valveTipGeometry = new THREE.SphereGeometry(.0065, 14, 8).scale(1, 1, .28).translate(0, 0, .0248);
  const VALVE_ANGLE = photoFace ? -174 * Math.PI / 180 : spokes === 6 ? -Math.PI / 3 : -1.02;   // iteration 12: left window, as on the photo                       // lower right window, slightly right of centre
  const VALVE_RADIUS = photoFace ? .170 : broadSpokes ? WIN_OUT - .010 : R - .050;                   // near the flange edge
  const VALVE_TILT = .42;

  for (const px of wheels) {
    for (const side of [1, -1]) {
      const rim = new THREE.Group();
      rim.position.set(toX(px), toY(wheelY), side * RIM_Z);
      rim.scale.set(RIM_SCALE, RIM_SCALE, side);   // local +z points out of the car on both sides
      const part = (geometry, mat, z) => {
        const mesh = new THREE.Mesh(geometry, mat);
        mesh.position.z = z;
        rim.add(mesh);
        return mesh;
      };
      if (realBrakes) {
        part(b9.discFace, b9Mat.disc, B9.DISC_Z);
        part(b9.discEdge, b9Mat.discEdge, 0);
        part(b9.hat, b9Mat.hat, 0);
        part(b9.hatFace, b9Mat.hat, 0);
        part(b9.shield, b9Mat.shield, 0);
        part(b9.shieldBack, b9Mat.shieldBack, 0);
        for (const [geometry, mat] of [[b9.bracket, b9Mat.bracket], [b9.caliper, b9Mat.caliper], [b9.caliperRib, b9Mat.caliperRib]]) {
          part(geometry, mat, 0).rotation.z = CALIPER_AT;   // upper right window, like on the car
        }
        for (const end of [-1, 1]) {                        // rubber boots of the two guide pins
          const a = CALIPER_AT + end * (B9.CAL_A + .12), r = (B9.CAL_RI + B9.CAL_RO) / 2;
          const boot = part(b9.pinBoot, b9Mat.boot, B9.DISC_Z - B9.DISC_T - .012);
          boot.position.x = r * Math.cos(a);
          boot.position.y = r * Math.sin(a);
        }
        const bleed = part(bleedGeometry, hatMat, B9.CAL_FRONT - .02);
        bleed.position.set((B9.CAL_RO - .004) * Math.cos(CALIPER_AT + .35), (B9.CAL_RO - .004) * Math.sin(CALIPER_AT + .35), 0);
        bleed.rotation.z = CALIPER_AT + .35;
      } else if (brakes) {
        part(discFaceGeometry, discMat, DISC_Z);
        part(discEdgeGeometry, discEdgeMat, 0);
        part(hatGeometry, hatMat, 0);
        part(hubFaceGeometry, hatMat, DISC_Z + .016);
        const body = part(caliperBlock, caliperPaint, 0);
        body.rotation.z = CALIPER_AT;   // upper right, in the window like on the car
        const bleed = part(bleedGeometry, hatMat, DISC_Z - .052);
        bleed.position.set(.172 * Math.cos(CALIPER_AT + .3), .172 * Math.sin(CALIPER_AT + .3), 0);
        bleed.rotation.z = CALIPER_AT + .3;
      } else {
        // Dark cavity deep behind the spokes, with a darkened rotor and hub subtle inside it.
        part(backGeometry, empty, -.046);
        part(rotorGeometry, rotorMat, -.031);
        part(rotorHubGeometry, hubMat, -.024);
        const caliper = part(caliperGeometry, caliperMat, -.024);
        caliper.scale.z = .55;
        caliper.position.x = 0;
        caliper.position.y = -.088;
        caliper.rotation.z = -Math.PI / 2;
      }
      // Inner barrel wall and the single casting flange the spokes blend into.
      if (realBrakes) part(b9.barrel, b9Mat.barrel, 0);
      else part(brakes ? deepBarrelGeometry : barrelGeometry, brakes ? barrelLit : barrel, brakes ? -.0395 : -.019);
      if (photoFace) {
        part(photoFaceGeoms.face, faceSatin, 0);
        part(photoFaceGeoms.walls, faceWall, 0);
        part(photoFlangeGeometry, lipSatin, 0);
      } else part(flangeGeometry, flangeAlloy, 0);
      if (broadSpokes && !photoFace) {
        part(ringBackGeometry, flangeAlloy, .004);
        part(hubRingGeometry, alloy, 0);
      }
      if (brakes) {
        // Behind the wheel is the car, not the far wheel: the inner wall of the arch (dark
        // underbody), an axle stub, a strut, a lower arm and a tie rod. A gap stays under the wall.
        const cx = toX(px), cy = toY(wheelY), zs = side;
        const put = (geometry, mat, x, y, z, rot = [0, 0, 0]) => {
          const mesh = new THREE.Mesh(geometry, mat);
          mesh.position.set(cx + x, cy + y, zs * z);
          mesh.rotation.set(...rot);
          scene.add(mesh);
        };
        const floorY = .24, wallH = cy + .30 - floorY;   // the wall ends under the body, it never hangs below the bumper
        put(new THREE.PlaneGeometry(.80, wallH), underbody, 0, floorY + wallH / 2 - cy, .50);
        put(new THREE.CylinderGeometry(.030, .030, .30, 16).rotateX(Math.PI / 2), suspMetal, 0, 0, .64);                 // axle shaft
        put(new THREE.CylinderGeometry(.040, .040, .26, 16), suspMetal, -.045, .13, .73);                                 // strut
        put(new THREE.CylinderGeometry(.024, .024, .34, 12).rotateX(Math.PI / 2), suspMetal, .02, -.075, .66, [0, -.25 * zs, 0]);   // lower arm
        put(new THREE.CylinderGeometry(.010, .010, .30, 8).rotateX(Math.PI / 2), suspMetal, .13, -.035, .66, [0, .12 * zs, 0]);    // tie rod
      }
      if (valve) {
        const g = new THREE.Group();
        g.position.set(VALVE_RADIUS * Math.cos(VALVE_ANGLE), VALVE_RADIUS * Math.sin(VALVE_ANGLE), .004);
        g.rotation.z = VALVE_ANGLE - Math.PI / 2;
        for (const [geometry, mat] of [[valveStemGeometry, valveRubber], [valveCapGeometry, valveCapMat], [valveTipGeometry, valveCapMat]]) {
          const mesh = new THREE.Mesh(geometry, mat);
          mesh.rotation.x = -VALVE_TILT;
          g.add(mesh);
        }
        rim.add(g);
      }
      // Five spokes with an opening at the top like the side photo; the real wheel has six,
      // one straight up and one straight down as in the studio photos.
      for (let i = 0; i < (photoFace ? 0 : spokes); i++) {
        const spoke = part(spokeGeometryShared, alloy, 0);
        spoke.rotation.z = spokes === 6 ? i * Math.PI / 3 : -Math.PI / 5 + i * Math.PI * 2 / 5;
      }
      // Domed cap with the raised three-ellipse badge.
      const lift = domedFace && !photoFace ? DOME : 0;   // cap and badge ride on the domed centre
      if (photoFace) {
        part(photoCapGeometry, faceSatin, PF.DOME);   // the cap sits on top of the convex face
        if (chromeBadges) {
          const mark = toyota.clone();
          mark.scale.setScalar(.044);
          mark.position.z = CAP_TOP + PF.DOME + .0004;
          rim.add(mark);
          part(emblemBackGeometry, emblemBack, CAP_TOP + PF.DOME + .0002).scale.y = .84;
        } else {
          part(emblemBackGeometry, emblemBack, CAP_TOP + PF.DOME + .0002);
          for (const [geometry, sx, sy, y] of [[badgeOuter, 1, .73, 0], [badgeHoriz, 1, .38, .0016], [badgeVert, .92, 1.66, .0002]]) {
            const mesh = part(geometry, emblemChrome, CAP_TOP + PF.DOME + .0012);
            mesh.position.y = y;
            mesh.scale.set(sx * .9, sy * .9, .5);
          }
        }
        scene.add(rim);
        continue;
      }
      part(capGeometry, capAlloy, lift);
      const badge = (geometry, z, sx, sy, y = 0) => {
        const mesh = part(geometry, badgeMat, z);
        mesh.position.y = y;
        mesh.scale.set(sx, sy, .55);
        return mesh;
      };
      badge(badgeOuter, .0231 + lift, 1, .73);
      badge(badgeHoriz, .02315 + lift, 1, .38, .0016);
      badge(badgeVert, .02315 + lift, .92, 1.66, .0002);
      scene.add(rim);
    }
  }
  if (seamFit) return { bumperShell, seamStrips };
}

// Unit-width moulding shared by the boot and four centre caps. Offset inner
// ellipses make the strokes taper towards the top where the ovals meet.
function toyotaEmblem(chrome) {
  const group = new THREE.Group();
  function oval(rx,ry,cy,ix,iy,innerY,height) {
    group.add(surface((u,v) => {
      const a = u*2*Math.PI, b = v*2*Math.PI;
      const t = (1-Math.cos(b))/2;
      return [
        (rx+(ix-rx)*t)*Math.cos(a),
        cy+(innerY-cy)*t+(ry+(iy-ry)*t)*Math.sin(a),
        height + .027*Math.sin(b)
      ];
    },chrome,96,20));
  }
  oval(.50,.332,0, .46,.292,.006,.022);
  oval(.368,.161,.161, .309,.118,.186,.025);
  oval(.153,.311,.007, .097,.236,.001,.030);
  return group;
}

// Outlines in millimetres. Each italic letter has a flat back and rounded chrome edges.
function tourerLettering() {
  const shapes = [];
  function glyph(x,outline,hole) {
    const points = path => path.map(([a,b]) => new THREE.Vector2(x+a+.29*b,b));
    const shape = new THREE.Shape(points(outline));
    if (hole) shape.holes.push(new THREE.Path(points(hole)));
    shapes.push(shape);
  }
  const R = [[0,0],[0,22],[23,22],[27,20],[28,17],[28,12],[25,9],[20,8],[28,0],[19,0],[12,8],[6,8],[6,0]];
  const counter = [[6,13],[20,13],[22,14],[22,16],[20,17],[6,17]];
  glyph(0,[[0,22],[27,22],[27,17],[17,17],[17,0],[10,0],[10,17],[0,17]]);
  glyph(29,[[0,6],[0,16],[2,20],[7,22],[22,22],[27,20],[29,16],[29,6],[27,2],[22,0],[7,0],[2,2]],
    [[6,8],[8,5],[21,5],[23,8],[23,14],[21,17],[8,17],[6,14]]);
  glyph(62,[[0,22],[6,22],[6,8],[9,5],[19,5],[22,8],[22,22],[28,22],[28,6],[25,2],[20,0],[8,0],[3,2],[0,6]]);
  glyph(95,R,counter);
  glyph(128,[[0,0],[0,22],[25,22],[25,17],[6,17],[6,13],[23,13],[23,9],[6,9],[6,5],[25,5],[25,0]]);
  glyph(157,R,counter);
  glyph(193,[[0,9],[7,9],[9,6],[24,6],[26,8],[26,11],[5,13],[1,16],[1,25],[6,30],[28,30],[33,26],[33,22],[26,22],[24,24],[10,24],[8,22],[8,19],[29,17],[33,14],[33,5],[28,0],[5,0],[0,4]]);
  return new THREE.ExtrudeGeometry(shapes,{
    depth:2.6, bevelSize:.75, bevelThickness:.8, bevelSegments:4
  }).scale(.0009,.001,.001);
}

function tourerBadgeMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 220;
  const ctx = canvas.getContext('2d');
  ctx.lineJoin = 'round';
  // Wide italic lettering with a taller S, a dark bevel and a chrome highlight.
  function lettering(text,x,width,height) {
    ctx.save();
    ctx.translate(x,183);
    ctx.transform(1,0,-.32,1,0,0);
    ctx.font = 'bold 200px Arial, sans-serif';
    ctx.scale(width/ctx.measureText(text).width,height/ctx.measureText(text).actualBoundingBoxAscent);
    const chrome = ctx.createLinearGradient(0,-142,0,0);
    ['#ffffff','#c5cdd1','#75808a','#edf2f4','#aab3bb'].forEach((c,i) => chrome.addColorStop(i/4,c));
    ctx.strokeStyle = '#152024';
    ctx.lineWidth = 17;
    ctx.strokeText(text,0,5);
    ctx.strokeStyle = '#f4f8fa';
    ctx.lineWidth = 4;
    ctx.strokeText(text,0,0);
    ctx.fillStyle = chrome;
    ctx.fillText(text,0,0);
    ctx.restore();
  }
  lettering('TOURER',12,866,120);
  lettering('S',912,207,163);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// Moulded optics in the unlit lenses. The upper reflectors have vertical
// prisms, while the indicators and reverse lights share horizontal ribs.
function rearLensMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 2640;
  canvas.height = 240;
  const ctx = canvas.getContext('2d');
  ctx.scale(3,3);
  ctx.translate(440,0);
  function band(x,y,w,h,colors) {
    const gradient = ctx.createLinearGradient(0,y,0,y+h);
    colors.forEach((color,i) => gradient.addColorStop(i/(colors.length-1),color));
    ctx.fillStyle = gradient;
    ctx.fillRect(x,y,w,h);
  }
  ctx.fillStyle = '#12070b';
  ctx.fillRect(-440,0,880,80);
  band(-104,3,208,74,['#390711','#711422','#47070f','#561012','#320609']);
  for (const sign of [-1,1]) {
    ctx.save();
    ctx.scale(sign,1);
    ctx.beginPath();
    ctx.moveTo(95,2);
    ctx.lineTo(437,2);
    ctx.lineTo(437,78);
    ctx.lineTo(101,78);
    ctx.closePath();
    ctx.clip();
    band(94,2,344,76,['#28060e','#840915','#450510','#36070b']);
    band(100,5,334,41,['#540517','#bd1122','#780311','#ad0812','#49030b']);
    for (const x of [151,240,327,391]) {
      const reflector = ctx.createRadialGradient(x,32,0,x,32,44);
      reflector.addColorStop(0,'#ff381a88');
      reflector.addColorStop(1,'#62001033');
      ctx.fillStyle = reflector;
      ctx.fillRect(x-44,7,88,38);
    }
    for (let x=103; x<433; x+=4) {
      band(x,7,1.5,38,['#24000855','#44000a88','#ff736055','#16000799']);
      ctx.fillStyle = '#ffbca344';
      ctx.fillRect(x+1.6,34,.7,7);
    }
    band(110,48,323,23,['#391611','#a84e23','#d39154','#682915','#ad572a','#502115']);
    band(110,48,100,23,['#433637','#989192','#d4ccbd','#66585a','#b4ada3','#584c49']);
    for (let x=111; x<433; x+=2) {
      ctx.fillStyle = '#21090844';
      ctx.fillRect(x,49,.8,21);
    }
    for (let y=49; y<71; y+=4) {
      band(110,y,323,3,['#ffffff55','#ffffff0a','#22030a99']);
    }
    ctx.fillStyle = '#120407';
    ctx.rotate(-.078);
    ctx.fillRect(93,-8,4,90);
    ctx.fillStyle = '#ffd0cd66';
    ctx.fillRect(98,-4,.7,83);
    ctx.restore();
  }
  for (let y=5; y<78; y+=2) {
    ctx.fillStyle = '#10000830';
    ctx.fillRect(-435,y,870,.55);
  }
  ctx.save();
  ctx.translate(0,48);
  ctx.scale(1,.5);
  ctx.font = '24px Arial';
  ctx.textAlign = 'center';
  [...'CRESTA'].forEach((letter,i) => {
    const x = (i-2.5)*25;
    ctx.fillStyle = '#1a0408';
    ctx.fillText(letter,x,2);
    ctx.fillStyle = '#d1bcb5';
    ctx.fillText(letter,x,0);
  });
  ctx.restore();
  for (const [r,color] of [[8,'#24070b'],[5,'#807575'],[4,'#514847']]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(77,22,r,0,Math.PI*2);
    ctx.fill();
  }
  ctx.fillStyle = '#170b0b';
  ctx.fillRect(76.3,19,1.4,6);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
