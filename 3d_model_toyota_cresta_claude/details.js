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

  // Six-spoke alloy wheels.
  const radius = 42 / scale;
  for (const px of wheels) {
    for (const side of [1, -1]) {
      const rim = new THREE.Group();
      rim.position.set(toX(px), toY(wheelY), side * .856);
      const part = (geometry, mat, z = 0) => {
        const mesh = new THREE.Mesh(geometry, mat);
        mesh.position.z = side * z;
        rim.add(mesh);
        return mesh;
      };
      part(new THREE.CircleGeometry(radius, 48), black, .001);
      part(new THREE.TorusGeometry(radius, .018, 12, 64), chrome, .004).scale.z = .3;
      for (let i = 0; i < 6; i++) {
        const spoke = new THREE.Group();
        spoke.rotation.z = i * Math.PI / 3;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(.075, radius, .018), chrome);
        bar.position.set(0, radius / 2, side * .01);
        spoke.add(bar);
        rim.add(spoke);
      }
      part(new THREE.CylinderGeometry(.06, .06, .03, 32).rotateX(Math.PI / 2), chrome, .02);
      scene.add(rim);
    }
  }
}
