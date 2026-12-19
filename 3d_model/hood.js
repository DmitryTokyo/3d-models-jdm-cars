import * as THREE from 'three';

// Gaps around the bonnet. On a photo of a white car from above the side gap runs almost along
// the outer edge of the top: it starts at the foot of the windscreen pillar and comes forward a
// little inwards to the top of the corner lamp. The wing keeps only a narrow strip outside it,
// level with the bonnet. Shares of the half-width: 0.92 on the lamp, 0.94 where the nose turns
// into the top, 0.955 at the windscreen, just outside the corner of the glass. The front gap runs
// just above the lamps and the grille. At the rear the bonnet ends over the windscreen glass, so
// there is no gap there.
const SIDE_LOW = .92, SIDE_MID = .94, SIDE_REAR = .955;
// It stays above the round chrome frame of the grille, which is 4 px thick on the photo.
const FRONT = [[141,278.3],[160,277],[332,280.5],[500,279.5],[668,280.5],[840,277],[859,278.3]];   // photo pixels: column, row
const REAR = 314;                                              // side photo column of the rear edge
const WIDTH = .006;                                            // metres: the dark core and a thin soft edge
const CORE = .45;                                              // share of WIDTH that is fully dark: under 3 mm
const LIFT = .0008;

// A dark ribbon that lies on the paint along a path of surface points. The middle is black: the
// gap itself, about 3 mm. To both sides it fades out, like the shadow of the panel edges rolling
// into the gap; on the photos this makes the gap read from far away. The door seams use it too.
let gapMaterial, fadeMaterial, bootMaterial;
function gap() {
  if (gapMaterial) return gapMaterial;
  const fade = document.createElement('canvas');
  fade.width = 64;
  fade.height = 1;
  const g = fade.getContext('2d');
  const shade = g.createLinearGradient(0, 0, 64, 0);
  const a = (1 - CORE) / 2;
  shade.addColorStop(0, 'rgb(0,0,0)');
  shade.addColorStop(a * .4, 'rgb(40,40,40)');
  shade.addColorStop(a, 'rgb(150,150,150)');
  shade.addColorStop(a + .02, 'rgb(255,255,255)');
  shade.addColorStop(1 - a - .02, 'rgb(255,255,255)');
  shade.addColorStop(1 - a, 'rgb(150,150,150)');
  shade.addColorStop(1 - a * .4, 'rgb(40,40,40)');
  shade.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = shade;
  g.fillRect(0, 0, 64, 1);
  gapMaterial = new THREE.MeshStandardMaterial({
    color: 0x010202, roughness: 1, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    alphaMap: new THREE.CanvasTexture(fade),
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });
  // Same material, kept in the transparent pass even when the photo is hidden: there the bonnet
  // gaps draw after the nose shell, which otherwise hides the gap on the front corner. Below 1,
  // so the photo switch in main.js keeps `transparent` true and the fade still works.
  fadeMaterial = gapMaterial.clone();
  fadeMaterial.opacity = .999;
  fadeMaterial.userData.opacity = .999;
  return gapMaterial;
}

// `points` lie on the paint, `normals` point out of it.
export function gapRibbon(scene, points, normals, { width = WIDTH, dark = false, fade = false } = {}) {
  const positions = [], uvs = [], index = [];
  points.forEach((p, i) => {
    const t = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
    const side = t.cross(normals[i]).normalize().multiplyScalar(width / 2);
    const base = p.clone().addScaledVector(normals[i], LIFT);
    positions.push(...base.clone().add(side).toArray(), ...base.clone().sub(side).toArray());
    uvs.push(0, i / points.length, 1, i / points.length);
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mat = gap();
  if (dark) {
    // Keep the recess dark even under the showroom lights.
    bootMaterial ??= new THREE.MeshBasicMaterial({
      color: 0x020504, alphaMap: mat.alphaMap, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6
    });
    scene.add(new THREE.Mesh(geometry,bootMaterial));
  } else scene.add(new THREE.Mesh(geometry, fade ? fadeMaterial : mat));
}

export function addHoodGaps({ scene, front, join, section, halfWidth, toX }) {
  const { nose, shareAt, heightAt, topAtShare } = front;
  // Two surfaces: the nose (share, height) and the crowned top of the body (column, across).
  const onNose = (s, y) => nose(s, y);
  const onTop = (px, t) => {
    const { edge, crown } = section(px);
    return new THREE.Vector3(toX(px), edge + crown * Math.sqrt(Math.max(0, 1 - t * t)), halfWidth(px, edge) * t);
  };
  const centre = new THREE.Vector3(0, .45, 0);

  function ribbon(samples) {
    const points = samples.map(([f, a, b]) => f(a, b));
    const normals = samples.map(([f, a, b, ea, eb]) => {
      const da = f(a + ea, b).sub(f(a - ea, b)), db = f(a, b + eb).sub(f(a, b - eb));
      const n = da.cross(db).normalize();
      const p = f(a, b);
      return n.dot(p.sub(centre)) < 0 ? n.negate() : n;
    });
    gapRibbon(scene, points, normals, { fade: true });
  }

  const N = 120;
  const ease = t => t * t * (3 - 2 * t);
  for (const sign of [1, -1]) {
    const samples = [];
    const y0 = heightAt(278);
    for (let i = 0; i <= N; i++) {
      const v = i / N, s = sign * (SIDE_LOW + (SIDE_MID - SIDE_LOW) * Math.sin(v * Math.PI / 2));
      const y1 = topAtShare(s);
      samples.push([onNose, s, y0 + (y1 - y0) * v, .002, .002]);
    }
    for (let i = 1; i <= N; i++) {
      const v = i / N, s = sign * (SIDE_MID + (SIDE_REAR - SIDE_MID) * ease(v) ** 1.5);
      samples.push([onTop, join + (REAR - join) * v, s, .5, .002]);
    }
    ribbon(samples);
  }

  const along = [];
  FRONT.forEach(([bx, by], k) => {
    if (!k) return;
    const [ax, ay] = FRONT[k - 1];
    for (let i = k === 1 ? 0 : 1; i <= 40; i++) {
      const fx = ax + (bx - ax) * i / 40, fy = ay + (by - ay) * i / 40;
      along.push([onNose, shareAt(fx), heightAt(fy), .002, .002]);
    }
  });
  ribbon(along);
}
