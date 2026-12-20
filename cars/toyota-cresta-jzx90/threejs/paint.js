import * as THREE from 'three';

// Body colours for iteration 50 and later. `night` is the pearl white of the studio photos:
// a cold grey-white base under a glossy clear coat, with a warm cream lift on faces turned to
// the camera and a smoky blue-grey flop on glancing angles. Iteration 51 pulled the base a
// little closer to the studio photos, which are a shade darker and more silvery than iteration 50.
const NIGHT_50 = { color: 0xd3d9dc, metalness: .34, roughness: .25, envMapIntensity: .95, sheen: .2 };
// Iteration 52 makes the pearl paint play: a deeper silver base with a sharper metallic reflection,
// a tighter clear coat, no fuzzy sheen and a stronger cool flop on glancing angles. Both paints
// reflect a new studio with dark walls and bright strip soft boxes, so the clear coat draws moving
// highlights along the hood, roof and shoulders.
const NIGHT_52 = {
  color: 0xbcc4ca,
  metalness: .58,
  roughness: .14,
  clearcoat: 1,
  clearcoatRoughness: .018,
  envMapIntensity: 1.05,
  sheen: 0,
  sheenColor: 0xa3b9d0,
  sheenRoughness: .5,
  iridescence: .12,
  iridescenceIOR: 1.4,
  iridescenceThicknessMin: 200,
  iridescenceThicknessMax: 360,
  pearl: 2,
  env: 'studio',
};
const GREEN_52 = {
  color: 0x073a27,
  metalness: .86,
  roughness: .3,
  clearcoatRoughness: .03,
  envMapIntensity: 1.05,
  sheen: .1,
  sheenColor: 0x2f8a68,
  sheenRoughness: .45,
  pearl: 0,
  env: 'studio',
};
// Iteration 55 softens the coat of iteration 52, which was a perfect mirror and turned every
// millimetre of unevenness into a dent. A factory coat of the nineties has a light orange peel:
// the highlights stay clear but their edges blur. The pearl base under the coat is satin, so
// the silver metallic look goes down as well. The studio strips are dimmer and the walls lighter.
const NIGHT_55 = { metalness: .45, roughness: .3, clearcoatRoughness: .065 };
const GREEN_55 = { clearcoatRoughness: .06 };
export const CAR_PAINTS = {
  night: {
    label: 'Белая ночь',
    color: 0xc1c8cc,
    metalness: .36,
    roughness: .26,
    clearcoat: 1,
    clearcoatRoughness: .055,
    envMapIntensity: .9,
    sheen: .18,
    sheenColor: 0xa3b9d0,
    sheenRoughness: .4,
    iridescence: .18,
    iridescenceIOR: 1.4,
    iridescenceThicknessMin: 220,
    iridescenceThicknessMax: 400,
    pearl: 1,
    env: 'night',
  },
  green: {
    label: 'Бутылочно-зелёный',
    color: 0x05301f,
    metalness: .8,
    roughness: .4,
    clearcoat: 1,
    clearcoatRoughness: .04,
    envMapIntensity: 1,
    sheen: .25,
    sheenColor: 0x1d6a4c,
    sheenRoughness: .4,
    iridescence: 0,
    iridescenceIOR: 1.3,
    iridescenceThicknessMin: 100,
    iridescenceThicknessMax: 400,
    pearl: 0,
    env: 'green',
  },
};

// The physical clear coat, sheen and iridescence cover the gloss. The shader hook adds what a
// three.js material has no input for: mica flake, panel-to-panel tone drift and the facing flop.
// `uniforms.uPearl` selects the look: 0 skips the hook (bottle green), 1 is the white night of
// iterations 50 and 51, 2 is the cleaner silver pearl of iteration 52.
export function createBodyPaint(uniforms) {
  const material = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide });
  material.userData.pearlPaint = true;
  material.onBeforeCompile = shader => {
    shader.uniforms.uPearl = uniforms.uPearl;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaintPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaintPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uPearl;
        varying vec3 vPaintPos;

        float paintHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float paintNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(paintHash(i), paintHash(i + vec3(1.0, 0.0, 0.0)), f.x),
                mix(paintHash(i + vec3(0.0, 1.0, 0.0)), paintHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
            mix(mix(paintHash(i + vec3(0.0, 0.0, 1.0)), paintHash(i + vec3(1.0, 0.0, 1.0)), f.x),
                mix(paintHash(i + vec3(0.0, 1.0, 1.0)), paintHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
            f.z);
        }
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uPearl > 0.0) {
          // Facing weight: 0 on sliding edges, 1 on panels turned straight to the camera.
          float facing = saturate(dot(normalize(vViewPosition), normal));
          float flop = smoothstep(0.05, 0.95, facing);

          // Slow tone drift across the panels plus finer mica flake, both from world position:
          // the body and the nose shell share it, so the paint flows over their joint.
          float panels = paintNoise(vPaintPos * vec3(0.9, 1.35, 0.9) + vec3(3.1, 1.7, 5.3)) - 0.5;
          float drift = paintNoise(vPaintPos * vec3(3.4, 2.7, 3.4) + vec3(11.0, 4.0, 2.0)) - 0.5;
          float flake = (paintNoise(vPaintPos * 46.0) * 0.6 + paintNoise(vPaintPos * 91.0) * 0.4) - 0.5;
          // Cold smoky grey on the sliding angles, warm cream on the faces toward the light.
          if (uPearl < 1.5) {
            vec3 base = diffuseColor.rgb * (1.0 + panels * 0.09 + drift * 0.035);
            vec3 pearl = base * mix(vec3(0.74, 0.83, 0.95), vec3(1.06, 1.0, 0.885), flop) * mix(0.87, 1.015, flop);
            pearl += flake * (0.03 + 0.05 * facing);
            diffuseColor.rgb = pearl;
          } else {
            // Iteration 52: clean silver white with almost no clouding; flake stays a faint sparkle.
            vec3 base = diffuseColor.rgb * (1.0 + panels * 0.025);
            vec3 pearl = base * mix(vec3(0.72, 0.81, 0.94), vec3(1.04, 1.0, 0.94), flop) * mix(0.8, 1.03, flop);
            pearl += flake * 0.012;
            diffuseColor.rgb = pearl;
          }
        }
      `);
  };
  material.customProgramCacheKey = () => 'cresta-body-paint-v2';
  return material;
}

// A cool studio for the white night: a grey floor and horizon under a pale ceiling, with a few
// bright soft boxes. The clear coat picks up their sharp reflections and the panels keep their
// smoky mid tone instead of washing out in the white showroom.
export function createNightStudio(pmrem) {
  const studio = new THREE.Scene();
  const domeGeometry = new THREE.SphereGeometry(12, 48, 24);
  const position = domeGeometry.attributes.position;
  const stops = [[-1, '#7c838a'], [-.22, '#6d747c'], [-.04, '#8e959c'], [.05, '#a8afb6'],
    [.35, '#cbd1d6'], [.7, '#e7ebee'], [1, '#f5f7f8']].map(([at, hex]) => [at, new THREE.Color(hex)]);
  const domeColors = [];
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) / 12;
    let k = 1;
    while (k < stops.length - 1 && y > stops[k][0]) k++;
    const [a, ca] = stops[k - 1], [b, cb] = stops[k];
    const c = ca.clone().lerp(cb, Math.min(1, Math.max(0, (y - a) / (b - a)))).lerp(new THREE.Color('#5a626b'), lift);
    domeColors.push(c.r, c.g, c.b);
  }
  domeGeometry.setAttribute('color', new THREE.Float32BufferAttribute(domeColors, 3));
  studio.add(new THREE.Mesh(domeGeometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const lamp = (x, y, z, w, h, k, tint) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k * dim), side: THREE.DoubleSide }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  };
  lamp(0, 6.2, .6, 6.5, 2.2, 4.6, '#fff8ee');       // long overhead bank, warm white
  lamp(-4.6, 2.5, 4.6, 2.8, 1.6, 9, '#fff0dc');    // front-left key, cream
  lamp(4.7, 1.9, 2.2, 1.3, 3.2, 6, '#edf4ff');     // right flank strip, cool white
  lamp(-3.4, 3.6, -3.2, 3.0, 1.0, 7, '#ffffff');   // rear-left rim
  lamp(.5, 2.3, -5.2, 4.5, .9, 4, '#fff0dc');      // rear bank, cream
  return pmrem.fromScene(studio, .02).texture;
}

// A dark studio ringed with rows of bright strip soft boxes, with dark gaps between them.
// Every curved panel mirrors a piece of this pattern, so the clear coat draws sharp highlights
// that run along the hood and shoulders and slide as the camera orbits.
// `soft` (iteration 55) lifts the dark walls and dims the strips, so the reflections are calmer.
export function createShowroomStudio(pmrem, soft = false) {
  const lift = soft ? .35 : 0, dim = soft ? .6 : 1;
  const studio = new THREE.Scene();
  const domeGeometry = new THREE.SphereGeometry(16, 64, 32);
  const position = domeGeometry.attributes.position;
  const stops = [[-1, '#0d0f12'], [-.3, '#14171b'], [-.05, '#20262d'], [0, '#333d48'],
    [.12, '#242b33'], [.4, '#1e242b'], [.75, '#1c2229'], [1, '#242b33']].map(([at, hex]) => [at, new THREE.Color(hex)]);
  const domeColors = [];
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) / 16;
    let k = 1;
    while (k < stops.length - 1 && y > stops[k][0]) k++;
    const [a, ca] = stops[k - 1], [b, cb] = stops[k];
    const c = ca.clone().lerp(cb, Math.min(1, Math.max(0, (y - a) / (b - a))));
    domeColors.push(c.r, c.g, c.b);
  }
  domeGeometry.setAttribute('color', new THREE.Float32BufferAttribute(domeColors, 3));
  studio.add(new THREE.Mesh(domeGeometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  // Floor: grey bounce light for the lower door panels.
  const floor = new THREE.Mesh(new THREE.CircleGeometry(15, 48), new THREE.MeshBasicMaterial({ color: 0x4a515a }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.6;
  studio.add(floor);
  // One ring panel: theta and arc in degrees along the horizon, y and height in meters.
  const ring = (theta, arc, y, height, k, tint) => {
    const panel = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, height, 1, 1, true, THREE.MathUtils.degToRad(theta), THREE.MathUtils.degToRad(arc)),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k * dim), side: THREE.BackSide }));
    panel.position.y = y;
    studio.add(panel);
  };
  // A row of evenly spaced soft boxes around the whole horizon, with dark gaps between them.
  const row = (theta0, count, arc, gap, y, height, k, tint) => {
    for (let i = 0; i < count; i++) ring(theta0 + i * (arc + gap), arc, y, height, k, tint);
  };
  row(0, 8, 28, 17, 1.9, .9, 9, '#fff8f0');       // low bars: shoulders and lower hood
  row(22, 8, 24, 21, 3.2, .75, 8, '#eef5ff');      // hood and roof from the default view
  row(8, 8, 24, 21, 4.8, 1.1, 6, '#fff6ea');       // fenders and upper nose
  row(30, 6, 30, 30, 6.7, .9, 5, '#f2f7ff');       // high boxes for steep fender curves
  row(13, 8, 6, 39, 3.8, 2.4, 15, '#ffffff');      // tall thin tubes: crisp light streaks
  // Broad soft ceiling with three long bright strips: curved top panels mirror them.
  const slab = (w, d, y, k, tint, z = 0, x = 0) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k * dim), side: THREE.DoubleSide }));
    panel.rotation.x = Math.PI / 2;
    panel.position.set(x, y, z);
    studio.add(panel);
  };
  slab(14, 11, 10.4, 1.1, '#e8f0f8');
  slab(14, .9, 9.7, 7, '#ffffff', 2.6);
  slab(14, .9, 9.7, 6, '#fff8ee', -2.6);
  return pmrem.fromScene(studio, .02).texture;
}

// Iteration 50 keeps the lighter white night it was made with, 51 the darker one; from 52 the
// list uses the playing silver pearl and the shared showroom; from 55 with a softer coat.
export function paintLook(key, iteration = Infinity) {
  const look = CAR_PAINTS[key] ?? CAR_PAINTS.night;
  if (iteration >= 52) {
    const soft = iteration >= 55;
    if (look === CAR_PAINTS.night) return { ...look, ...NIGHT_52, ...(soft ? NIGHT_55 : {}) };
    if (look === CAR_PAINTS.green) return { ...look, ...GREEN_52, ...(soft ? GREEN_55 : {}) };
  }
  return iteration < 51 && look === CAR_PAINTS.night ? { ...look, ...NIGHT_50 } : look;
}

// Writes a list entry into a body material (the body itself and any cloned nose shell).
export function applyBodyPaint(material, key, maps, iteration = Infinity) {
  const look = paintLook(key, iteration);
  material.color.set(look.color);
  material.metalness = look.metalness;
  material.roughness = look.roughness;
  material.clearcoat = look.clearcoat;
  material.clearcoatRoughness = look.clearcoatRoughness;
  material.envMapIntensity = look.envMapIntensity;
  material.sheen = look.sheen;
  material.sheenColor.set(look.sheenColor);
  material.sheenRoughness = look.sheenRoughness;
  material.iridescence = look.iridescence;
  material.iridescenceIOR = look.iridescenceIOR;
  material.iridescenceThicknessMinimum = look.iridescenceThicknessMin;
  material.iridescenceThicknessMaximum = look.iridescenceThicknessMax;
  material.envMap = maps[look.env] ?? null;
  material.userData.lacquer = look.env === 'green';
  material.userData.paint = key;
  material.needsUpdate = true;
  return look;
}
