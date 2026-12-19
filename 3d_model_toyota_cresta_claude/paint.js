import * as THREE from 'three';

// Body colours for iteration 50 and later. `night` is the pearl white of the studio photos:
// a cold grey-white base under a glossy clear coat, with a warm cream lift on faces turned to
// the camera and a smoky blue-grey flop on glancing angles. Iteration 51 pulled the base a
// little closer to the studio photos, which are a shade darker and more silvery than iteration 50.
const NIGHT_50 = { color: 0xd3d9dc, metalness: .34, roughness: .25, envMapIntensity: .95, sheen: .2 };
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
// `uniforms.uPearl` switches that hook on for the white night and off for the bottle green.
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
          vec3 base = diffuseColor.rgb * (1.0 + panels * 0.09 + drift * 0.035);

          // Cold smoky grey on the sliding angles, warm cream on the faces toward the light.
          vec3 cool = vec3(0.74, 0.83, 0.95);
          vec3 warm = vec3(1.06, 1.0, 0.885);
          vec3 pearl = base * mix(cool, warm, flop) * mix(0.87, 1.015, flop);
          pearl += flake * (0.03 + 0.05 * facing);
          diffuseColor.rgb = mix(diffuseColor.rgb, pearl, uPearl);
        }
      `);
  };
  material.customProgramCacheKey = () => 'cresta-body-paint-v1';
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
    const c = ca.clone().lerp(cb, Math.min(1, Math.max(0, (y - a) / (b - a))));
    domeColors.push(c.r, c.g, c.b);
  }
  domeGeometry.setAttribute('color', new THREE.Float32BufferAttribute(domeColors, 3));
  studio.add(new THREE.Mesh(domeGeometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const lamp = (x, y, z, w, h, k, tint) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide }));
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

// Iteration 50 keeps the lighter white night it was made with; from 51 the list uses the new one.
export function paintLook(key, iteration = Infinity) {
  const look = CAR_PAINTS[key] ?? CAR_PAINTS.night;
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
