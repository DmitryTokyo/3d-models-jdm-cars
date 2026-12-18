import * as THREE from 'three';

// All outlines are in pixels of the side photo cresta-9, as in main.js.
const FRONT_WINDOW = [[366,292],[385,271],[410,248],[436,230],[465,223],[533,221],[521,290]];
const REAR_WINDOW = [[555,219],[610,220],[650,226],[676,238],[696,257],[707,278],[690,288],[551,289]];
const B_PILLAR = [[533,221],[555,219],[551,290],[521,290]];
const SEAMS = [
  [[318,294],[304,330],[304,385],[313,422],[528,423],[529,291]],
  [[529,423],[678,423],[688,385],[715,362],[738,340],[741,285],[712,248]],
  [[34,372],[120,370],[260,372]], [[300,372],[680,372]], [[835,366],[970,362]],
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

export function addDetails({ scene, paint, toX, toY, halfWidth, section, wheels, wheelY, scale, front, fenderLine = true, wheelWell = false, rimInside = false, valve = false }) {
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
  function onTop(from, to) {
    scene.add(surface((u, v) => {
      const px = from + (to - from) * u;
      const t = (v * 2 - 1) * (.9 - .05 * Math.abs(u * 2 - 1));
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

  function line(points, mat) {
    for (const z of [1, -1]) {
      const path = new THREE.CurvePath();
      const vectors = [];
      points.forEach(([px, py], i) => {
        if (!i) return;
        const [ax, ay] = points[i - 1];
        for (let s = 0; s <= 16; s++) {
          vectors.push(new THREE.Vector3(...sidePoint(ax + (px - ax) * s / 16, ay + (py - ay) * s / 16, z, .004)));
        }
      });
      vectors.filter((p, i) => !i || p.distanceTo(vectors[i - 1]) > 1e-4).reduce((a, b) => {
        path.add(new THREE.LineCurve3(a, b));
        return b;
      });
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(path, 300, .0045, 5), mat));
    }
  }

  function add(geometry, mat, position) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(...position);
    scene.add(mesh);
    return mesh;
  }

  onSides(FRONT_WINDOW, glass);
  onSides(REAR_WINDOW, glass);
  onSides(B_PILLAR, black, .007);
  onTop(325, 440);
  onTop(704, 810);
  for (const window of [FRONT_WINDOW, REAR_WINDOW]) line([...window, window[0]], chrome);
  for (const seam of SEAMS.filter((_, i) => fenderLine || i !== 2)) line(front ? seam : seam.map(([px, py]) => [Math.max(px, 100), py]), black);

  for (const side of [1, -1]) {
    for (const px of [495, 711]) add(new THREE.CapsuleGeometry(.018, .13, 4, 8).rotateZ(Math.PI / 2), chrome,
      sidePoint(px, 320, side, .008));
    // Mirrors.
    add(new THREE.SphereGeometry(1, 32, 16).scale(.085, .07, .12), paint, [toX(378), toY(285), side * .85]);
    add(new THREE.BoxGeometry(.07, .03, .12), black, [toX(374), toY(296), side * .77]);
    // Lamps.
    onFace(REAR_FACE, .008, 314, 345, side * .32, side * .99, red);
  }
  onSides([[934,313],[964,312],[966,345],[936,343]], red, .005);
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
  onFace(REAR_FACE, .008, 314, 345, -.32, .32, garnish);
  onFace(REAR_FACE, .012, 362, 380, -.2, .2, material(0xf2f2ee, .4));

  // Rear spoiler.
  add(new THREE.CapsuleGeometry(.028, 1.3, 6, 16).rotateX(Math.PI / 2).scale(2.6, 1, 1), paint, [toX(932), toY(271), 0]);
  for (const z of [-.6, .6]) add(new THREE.BoxGeometry(.13, .08, .05), paint, [toX(928), toY(278), z]);

  // Wheel wells: a dark barrel over each tire and a dark wall behind it, so the far wheel
  // does not show through the arch.
  if (wheelWell) {
    const well = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 1, metalness: 0, envMapIntensity: .35, side: THREE.DoubleSide });   // dark matt plastic liner
    const r = 74.5 / scale;
    for (const px of wheels) {
      for (const side of [1, -1]) {
        const at = [toX(px), toY(wheelY)];
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .36, 40, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), well);
        barrel.position.set(at[0], at[1], side * .68);
        scene.add(barrel);
        const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 40, 0, Math.PI), well);   // upper half, like the barrel
        disc.position.set(at[0], at[1], side * .5);
        scene.add(disc);
        // The arch ends in a vertical step down to the sill; the liner follows it.
        const drop = toY(wheelY) - toY(446);
        for (const end of [-1, 1]) {
          const step = new THREE.Mesh(new THREE.PlaneGeometry(.36, drop).rotateY(Math.PI / 2), well);
          step.position.set(at[0] + end * r, at[1] - drop / 2, side * .68);
          scene.add(step);
        }
      }
    }
  }

  // Five-spoke alloy wheels as in the photos: sculpted rounded spokes that flare into an
  // outer ring, a dished face recessed behind the lip, and a round cap with the badge.
  // The traced rim edge on cresta-9-wheel-contours.png is 46.1 px from the hub, and the
  // geometry below is authored for a 42 px rim with a 0.0105 m lip tube, so it is scaled in
  // its plane to that radius. From iteration 5 (rimInside) the hollow tire of main.js is cut
  // to 46.1 px and the rim sits in it: the lip runs 0.7 px under the tire bead, so the
  // visible rim edge stays at 46.1 px, and ends level with the bead, 8 mm behind the widest
  // point of the sidewall, z .855. Up to iteration 4 the rim face lies on the sidewall plane.
  const R = 42 / scale;
  const RIM_SCALE = (rimInside ? 46.8 : 46.1) / (42 + .0105 * scale);
  const LIP_TOP = .026 + .0105 * .75;            // outermost point of the lip in rim-local z
  const RIM_Z = rimInside ? .855 - .008 - LIP_TOP : .855;
  const alloy = material(0x878c91, .38, .82);
  const lipAlloy = material(0x989da1, .32, .84);
  const capAlloy = material(0x898e93, .4, .8);
  const stepAlloy = material(0x63686d, .5, .75);
  const barrel = material(0x555a5e, .5, .7);
  const rotorMat = material(0x3e4246, .55, .7);
  const caliperMat = material(0x34373a, .65, .35);
  const badgeMat = material(0x4a4f54, .36, .8);
  const empty = material(0x050607, .7, .1);

  // Sculpted spoke: a curved bar that is narrow at the cap and flares into an arc at the
  // rim ring. Its cross-section is a rounded dome with straight sides, swept along a dished
  // centreline, so the top catches light and the shoulders roll into the windows.
  const FACE_R = R - .028;
  const SPOKE_ARC = 13, SPOKE_STEPS = 24;
  function spokeGeometry() {
    const r0 = .055, m = SPOKE_ARC + 2;
    const positions = [], indices = [];
    for (let i = 0; i <= SPOKE_STEPS; i++) {
      const r = r0 + (FACE_R - r0) * i / SPOKE_STEPS;
      const u = Math.min(1, Math.max(0, (r - .07) / (FACE_R - .07)));
      const w = .018 + .010 * u + .037 * Math.pow(u, 3.2);
      const zTop = .015 + .0115 * Math.pow(u, 1.15);
      const h = .008 + .005 * u;
      const zBack = zTop - h - .0035;
      for (let j = 0; j < m; j++) {
        let x, z;
        if (j === 0) { x = -w; z = zBack; }
        else if (j === m - 1) { x = w; z = zBack; }
        else {
          const a = -Math.PI / 2 + Math.PI * (j - 1) / (SPOKE_ARC - 1);
          x = w * Math.sin(a);
          z = zTop - h * Math.cos(a);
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

  // Centre cap: flat face, bevelled edge and a short drum back to the spokes.
  const CAP_R = .081;
  const capFaceGeometry = new THREE.CylinderGeometry(CAP_R - .006, CAP_R, .010, 48).rotateX(Math.PI / 2);
  const capDrumGeometry = new THREE.CylinderGeometry(CAP_R, CAP_R, .012, 48).rotateX(Math.PI / 2);
  const capFront = .026;

  // Three-ellipse Toyota badge on the cap.
  const badgeOuter = new THREE.TorusGeometry(.0175, .0023, 8, 32);
  const badgeHoriz = new THREE.TorusGeometry(.016, .0020, 8, 28);
  const badgeVert = new THREE.TorusGeometry(.0082, .0020, 8, 24);

  const spokeRingGeometry = new THREE.TorusGeometry(R - .026, .010, 16, 80);
  const stepGeometry = new THREE.TorusGeometry(R - .014, .0045, 10, 80);
  const lipGeometry = new THREE.TorusGeometry(R, .0105, 16, 80);
  const barrelGeometry = new THREE.CylinderGeometry(R - .014, R - .014, .026, 64, 1, true).rotateX(Math.PI / 2);
  const backGeometry = new THREE.CircleGeometry(R - .004, 64);
  const rotorGeometry = new THREE.CircleGeometry(.128, 56);
  const rotorHubGeometry = new THREE.CircleGeometry(.062, 40);
  const caliperGeometry = new THREE.CapsuleGeometry(.021, .052, 6, 14);
  // Valve stem: a short rubber stem with a cap in the window between two spokes, pointing
  // out of the rim the way the valve sits in photos/wheels/cresta-wheel-2.jpg.
  const valveRubber = material(0x121315, .82);
  const valveCapMat = material(0x35383b, .45, .55);
  const valveStemGeometry = new THREE.CylinderGeometry(.004, .0048, .026, 12).rotateX(Math.PI / 2);
  const valveCapGeometry = new THREE.CylinderGeometry(.0054, .0054, .006, 12).rotateX(Math.PI / 2);
  const VALVE_ANGLE = -Math.PI * .3;               // centre of the lower right window
  const VALVE_RADIUS = R - .052;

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
      // Dark well behind the spokes, then the brake disc and caliper seen through the gaps.
      part(backGeometry, empty, .0025);
      part(rotorGeometry, rotorMat, .006);
      part(rotorHubGeometry, rotorMat, .008);
      const caliper = part(caliperGeometry, caliperMat, .007);
      caliper.scale.z = .55;
      caliper.position.set(.101 * Math.cos(.31), .101 * Math.sin(.31), .007);
      caliper.rotation.z = .31;
      // Inner barrel wall, stepped outer lip and the raised ring the spokes merge into.
      part(barrelGeometry, barrel, .013);
      const lip = part(lipGeometry, lipAlloy, .026);
      lip.scale.z = .75;
      const step = part(stepGeometry, stepAlloy, .022);
      step.scale.z = .6;
      const spokeRing = part(spokeRingGeometry, alloy, .0195);
      spokeRing.scale.z = .72;
      if (valve) {
        const vx = VALVE_RADIUS * Math.cos(VALVE_ANGLE), vy = VALVE_RADIUS * Math.sin(VALVE_ANGLE);
        part(valveStemGeometry, valveRubber, .017).position.set(vx, vy, .017);
        part(valveCapGeometry, valveCapMat, .0315).position.set(vx, vy, .0315);
      }
      // Five dished spokes, with an opening at the top like the side photo.
      for (let i = 0; i < 5; i++) {
        const spoke = part(spokeGeometryShared, alloy, 0);
        spoke.rotation.z = -Math.PI / 5 + i * Math.PI * 2 / 5;
      }
      // Round cap with the three-ellipse badge.
      part(capDrumGeometry, capAlloy, .010);
      part(capFaceGeometry, capAlloy, .021);
      const badge = (geometry, z, sx, sy, y = 0) => {
        const mesh = part(geometry, badgeMat, z);
        mesh.position.y = y;
        mesh.scale.set(sx, sy, .5);
        return mesh;
      };
      badge(badgeOuter, capFront + .0003, 1, .74);
      badge(badgeHoriz, capFront + .0007, 1, .42, -.0015);
      badge(badgeVert, capFront + .0007, .92, 1.55, .0015);
      scene.add(rim);
    }
  }
}
