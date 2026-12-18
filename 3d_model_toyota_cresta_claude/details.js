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

export function addDetails({ scene, paint, toX, toY, halfWidth, section, wheels, wheelY, scale, front, fenderLine = true, wheelWell = false }) {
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

  // Five-spoke alloy wheels as in the photo: a dished face that sits inside the tire bead,
  // spokes that widen towards the rim and a round centre cap with the badge.
  const R = 42 / scale;                       // rim radius, 0.211 m
  const alloy = material(0x878c90, .42, .78);   // satin silver, not mirror chrome
  const lipAlloy = material(0x999ea2, .34, .82);
  const capAlloy = material(0x8d9296, .42, .78);
  const barrel = material(0x585d61, .5, .7);
  const rotorMat = material(0x3e4246, .55, .7);
  const caliperMat = material(0x34373a, .65, .35);
  const badgeMat = material(0x3f4347, .36, .8);
  const empty = material(0x050607, .7, .1);

  // One petal-shaped spoke pointing up, with a rounded bevel edge. The face tilts outwards
  // so the rim reads as dished: deeper at the hub, proud at the lip.
  const TILT = .11, DEPTH = .014, BEVEL = .0035;
  const spokeOutline = new THREE.Shape();
  spokeOutline.moveTo(.020, .060);
  spokeOutline.quadraticCurveTo(.022, .095, .036, .130);
  spokeOutline.quadraticCurveTo(.050, .166, .058, .194);
  spokeOutline.quadraticCurveTo(.061, .206, .050, .207);
  spokeOutline.lineTo(-.050, .207);
  spokeOutline.quadraticCurveTo(-.061, .206, -.058, .194);
  spokeOutline.quadraticCurveTo(-.050, .166, -.036, .130);
  spokeOutline.quadraticCurveTo(-.022, .095, -.020, .060);
  spokeOutline.closePath();
  const spokeGeometry = new THREE.ExtrudeGeometry(spokeOutline, {
    depth: DEPTH, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: .0045, bevelSegments: 4, curveSegments: 16,
  }).rotateX(TILT);
  const SPOKE_Z = .0305 - (.208 * Math.sin(TILT) + (DEPTH + BEVEL) * Math.cos(TILT));

  // Chamfered centre cap: a flat face, a bevelled edge and a short drum back to the spokes.
  const capFaceGeometry = new THREE.CylinderGeometry(.080, .087, .011, 48).rotateX(Math.PI / 2);
  const capDrumGeometry = new THREE.CylinderGeometry(.087, .087, .013, 48).rotateX(Math.PI / 2);

  const lipGeometry = new THREE.TorusGeometry(R + .001, .010, 14, 72);
  const barrelGeometry = new THREE.CylinderGeometry(R - .014, R - .014, .016, 56, 1, true).rotateX(Math.PI / 2);
  const backGeometry = new THREE.CircleGeometry(R - .002, 56);
  const rotorGeometry = new THREE.CircleGeometry(.132, 56);
  const rotorHubGeometry = new THREE.CircleGeometry(.062, 40);
  const caliperGeometry = new THREE.CapsuleGeometry(.021, .052, 6, 14);
  const badgeOutline = new THREE.TorusGeometry(.0115, .0021, 8, 28);

  for (const px of wheels) {
    for (const side of [1, -1]) {
      const rim = new THREE.Group();
      rim.position.set(toX(px), toY(wheelY), side * .855);
      rim.scale.z = side;                     // local +z points out of the car on both sides
      const part = (geometry, mat, z) => {
        const mesh = new THREE.Mesh(geometry, mat);
        mesh.position.z = z;
        rim.add(mesh);
        return mesh;
      };
      // Dark well behind the spokes, then the brake disc and caliper seen through the gaps.
      part(backGeometry, empty, .003);
      part(rotorGeometry, rotorMat, .0065);
      part(rotorHubGeometry, rotorMat, .0085);
      const caliper = part(caliperGeometry, caliperMat, .007);
      caliper.scale.z = .55;
      caliper.position.set(.101 * Math.cos(.31), .101 * Math.sin(.31), .007);
      caliper.rotation.z = .31;
      // Inner barrel wall and the bright outer lip.
      part(barrelGeometry, barrel, .019);
      const lip = part(lipGeometry, lipAlloy, .023);
      lip.scale.z = .75;
      // Five dished spokes, with an opening at the top like the photo.
      for (let i = 0; i < 5; i++) {
        const spoke = part(spokeGeometry, alloy, SPOKE_Z);
        spoke.rotation.z = -Math.PI / 5 + i * Math.PI * 2 / 5;
      }
      // Round cap with the badge.
      part(capDrumGeometry, capAlloy, .0105);
      part(capFaceGeometry, capAlloy, .020);
      const badge = part(badgeOutline, badgeMat, .0257);
      badge.scale.set(1, .66, .65);
      part(badgeOutline, badgeMat, .0257).scale.set(.58, .95, .65);
      scene.add(rim);
    }
  }
}
