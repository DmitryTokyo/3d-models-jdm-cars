import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

// Iteration 56: a car photo studio instead of the showroom. A round cyclorama turns the floor
// into the wall with no corner, big light panels hang under a dark ceiling, tall soft boxes stand
// along both sides, and the floor is a light satin concrete with a faint blurred reflection.
// The camera stays closer than 8 m to the car, so every stand and wall is further than that.
const FLOOR_R = 11;        // flat floor radius; the cove starts here
const COVE = 3;            // radius of the floor-to-wall curve
const WALL_R = FLOOR_R + COVE;
const WALL_TOP = 8.5;
const CEILING = 10.5;

// A mid-grey floor under near-white walls, as on the rear studio photo (photos/rear/cresta-8.png).
// Colours are before tone mapping; the walls go over 1 so they still read near white after it.
const FLOOR_CENTER = new THREE.Color('#8f8e8a');
const FLOOR_EDGE = new THREE.Color('#878682');

function cycloramaGeometry() {
  // Profile in (radius, height): cove, wall, a second soft curve into the ceiling, ceiling.
  const points = [], tones = [];
  const stops = [[0, FLOOR_EDGE], [.16, new THREE.Color('#d2d2d0')], [.36, new THREE.Color('#f4f4f4').multiplyScalar(1.35)],
    [.7, new THREE.Color('#eeeeee').multiplyScalar(1.2)], [.86, new THREE.Color('#5e6064')], [1, new THREE.Color('#1d1e21')]];
  const push = (r, y) => points.push(new THREE.Vector2(r, y));
  for (let i = 0; i <= 16; i++) {
    const t = i / 16 * Math.PI / 2;
    push(FLOOR_R + COVE * Math.sin(t), COVE - COVE * Math.cos(t));
  }
  for (let i = 1; i <= 6; i++) push(WALL_R, COVE + (WALL_TOP - COVE) * i / 6);
  for (let i = 1; i <= 10; i++) {
    const t = i / 10 * Math.PI / 2;
    push(WALL_R - 2 + 2 * Math.cos(t), WALL_TOP + 2 * Math.sin(t));
  }
  for (let i = 1; i <= 4; i++) push((WALL_R - 2) * (1 - i / 4), CEILING);
  // Tone along the profile: arc length share, so the gradient follows the surface.
  let total = 0;
  const lengths = points.map((p, i) => (total += i ? p.distanceTo(points[i - 1]) : 0));
  for (const l of lengths) {
    const s = l / total;
    let k = 1;
    while (k < stops.length - 1 && s > stops[k][0]) k++;
    const [a, ca] = stops[k - 1], [b, cb] = stops[k];
    tones.push(ca.clone().lerp(cb, THREE.MathUtils.smoothstep(s, a, b)));
  }
  const geometry = new THREE.LatheGeometry(points, 128);
  const colors = [];
  const perRing = points.length;
  for (let i = 0; i < geometry.attributes.position.count; i++) {
    const c = tones[i % perRing];
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

// A satin concrete floor: a light grey with soft cloudy tone, a few fine pores, and the mirrored
// scene blurred and faded to a faint sheen. Brighter under the ceiling panels, a touch darker
// toward the cove, where it meets the cyclorama in the same colour.
const floorShader = {
  name: 'StudioFloor',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uCenter: { value: FLOOR_CENTER },
    uEdge: { value: FLOOR_EDGE },
    uRadius: { value: FLOOR_R },
    uReflect: { value: .09 },
    uBlur: { value: .012 },
  },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform vec3 uCenter, uEdge;
    uniform float uRadius, uReflect, uBlur;
    varying vec4 vUv;
    varying vec3 vWorld;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }

    void main() {
      float r = length(vWorld.xz);
      vec3 base = mix(uCenter, uEdge, smoothstep(1.5, uRadius, r));
      // Troweled concrete: slow clouds and fine pores, kept faint so the floor reads as one surface.
      float cloud = noise(vWorld.xz * 0.45) * 0.6 + noise(vWorld.xz * 1.3) * 0.4 - 0.5;
      float pores = step(0.985, hash(floor(vWorld.xz * 220.0)));
      base *= 1.0 + cloud * 0.05 - pores * 0.12;

      // The satin surface scatters the mirror: a disc of samples around the mirrored point.
      vec2 uv = vUv.xy / vUv.w;
      vec3 sum = texture2D(tDiffuse, uv).rgb;
      float n = 1.0;
      for (int i = 0; i < 12; i++) {
        float a = float(i) * 2.39996;
        float d = sqrt(float(i + 1) / 12.0);
        sum += texture2D(tDiffuse, uv + vec2(cos(a), sin(a)) * d * uBlur).rgb;
        n += 1.0;
      }
      vec3 mirror = sum / n;
      // Only a faint sheen, and it fades out toward the cove.
      float k = uReflect * (1.0 - smoothstep(5.0, uRadius, r));
      gl_FragColor = vec4(base * (1.0 - k) + mirror * k, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

const glow = (k, tint = '#ffffff') => new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(k), side: THREE.DoubleSide });

// A tall strip soft box on a floor stand, with its diffuser facing `look`.
function softBox(x, z, look, k) {
  const box = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: .6, metalness: .2 });
  const width = 1.05, height = 3.8, depth = .38, bottom = .55;
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), shell);
  body.position.y = bottom + height / 2;
  box.add(body);
  const diffuser = new THREE.Mesh(new THREE.PlaneGeometry(width - .1, height - .1), glow(k, '#fffaf2'));
  diffuser.position.set(0, bottom + height / 2, depth / 2 + .005);
  diffuser.userData.light = true;
  box.add(diffuser);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, bottom + .2, 10), shell);
  pole.position.set(0, (bottom + .2) / 2, -.05);
  box.add(pole);
  const hip = new THREE.Vector3(0, .32, -.05);
  for (let i = 0; i < 3; i++) {   // tripod legs from the pole out to the floor
    const a = (i / 3 + .25) * Math.PI * 2;
    const foot = new THREE.Vector3(Math.cos(a) * .38, 0, Math.sin(a) * .38 - .05);
    const along = foot.clone().sub(hip);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, along.length(), 8), shell);
    leg.position.copy(hip).addScaledVector(along, .5);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
    box.add(leg);
  }
  box.position.set(x, 0, z);
  box.lookAt(look.x, 0, look.z);
  return box;
}

// Large rectangular light panels hanging over the car, each in a thin dark frame.
function ceilingPanel(x, z, w, d, k) {
  const panel = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + .12, .12, d + .12), new THREE.MeshBasicMaterial({ color: 0x141518 }));
  panel.add(frame);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, d), glow(k, '#f6f9ff'));
  face.rotation.x = Math.PI / 2;
  face.position.y = -.065;
  face.userData.light = true;
  panel.add(face);
  panel.position.set(x, CEILING - 1.6, z);
  return panel;
}

// A soft contact shadow, baked once: the car is drawn from below into a depth map whose
// darkness falls off with height over the floor, then blurred. `height` sets how far up the
// car still darkens the floor, so a low height gives tight dark spots under the tyres.
function bakedShadow(renderer, scene, { box, height, blur, passes, darkness, opacity, size = 512 }) {
  const width = box.max.x - box.min.x, depth = box.max.z - box.min.z;
  const target = new THREE.WebGLRenderTarget(size, size);
  const blurTarget = new THREE.WebGLRenderTarget(size, size);
  target.texture.generateMipmaps = blurTarget.texture.generateMipmaps = false;
  const group = new THREE.Group();
  group.position.set((box.min.x + box.max.x) / 2, .002, (box.min.z + box.max.z) / 2);
  const geometry = new THREE.PlaneGeometry(width, depth).rotateX(Math.PI / 2);
  const plane = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: target.texture, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
  plane.scale.y = -1;   // the texture is drawn from below, so it comes out mirrored
  plane.renderOrder = 1;
  group.add(plane);
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, depth / 2, -depth / 2, 0, height);
  camera.rotation.x = Math.PI / 2;   // look up at the underside of the car
  group.add(camera);
  group.updateMatrixWorld(true);

  const depthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depthMaterial.onBeforeCompile = shader => {
    shader.uniforms.darkness = { value: darkness };
    shader.fragmentShader = `uniform float darkness;\n${shader.fragmentShader.replace(
      'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ * fragCoordZ ) * darkness );')}`;
  };
  depthMaterial.depthTest = depthMaterial.depthWrite = false;

  const horizontal = new THREE.ShaderMaterial(HorizontalBlurShader);
  const vertical = new THREE.ShaderMaterial(VerticalBlurShader);
  horizontal.depthTest = vertical.depthTest = false;
  const blurPlane = new THREE.Mesh(geometry);
  blurPlane.parent = group;   // only for its world matrix
  blurPlane.updateMatrixWorld(true);
  const blurPass = amount => {
    blurPlane.material = horizontal;
    horizontal.uniforms.tDiffuse.value = target.texture;
    horizontal.uniforms.h.value = amount / 256;
    renderer.setRenderTarget(blurTarget);
    renderer.render(blurPlane, camera);
    blurPlane.material = vertical;
    vertical.uniforms.tDiffuse.value = blurTarget.texture;
    vertical.uniforms.v.value = amount / 256;
    renderer.setRenderTarget(target);
    renderer.render(blurPlane, camera);
  };

  const bake = () => {
    const background = scene.background, clearAlpha = renderer.getClearAlpha();
    scene.background = null;
    scene.overrideMaterial = depthMaterial;
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    // Many light passes add up to a smooth Gaussian; one wide pass would leave a ringed, boxy smear.
    for (let i = 0; i < passes; i++) blurPass(blur);
    renderer.setRenderTarget(null);
    renderer.setClearAlpha(clearAlpha);
    scene.background = background;
  };
  group.userData.target = target;
  return { group, bake };
}

export function addStudio({ scene, renderer }) {
  const studio = new THREE.Group();
  const cyclorama = new THREE.Mesh(cycloramaGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  studio.add(cyclorama);

  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  const floor = new Reflector(new THREE.CircleGeometry(FLOOR_R + .02, 96), {
    shader: floorShader,
    textureWidth: Math.max(512, size.x / 2),
    textureHeight: Math.max(512, size.y / 2),
    multisample: 0,
  });
  floor.rotation.x = -Math.PI / 2;
  studio.add(floor);

  // Three big panels over the car and a softer fill panel on each side of them.
  for (const [x, z, w, d, k] of [[-2.7, 0, 2.3, 3.2, 5], [0, 0, 2.3, 3.2, 5.5], [2.7, 0, 2.3, 3.2, 5], [0, 3.6, 7.6, 1, 3], [0, -3.6, 7.6, 1, 3]]) {
    studio.add(ceilingPanel(x, z, w, d, k));
  }
  // Three tall strip boxes along each flank draw long vertical highlights on the doors and wings;
  // two more stand off the nose and the tail corners.
  const center = new THREE.Vector3();
  for (const [x, z, k] of [[-3.6, 10, 7], [0, 10.6, 6], [3.6, 10, 6], [-3.6, -10, 6], [0, -10.6, 6], [3.6, -10, 7], [-10.5, 3.2, 5], [10.5, -3.2, 5]]) {
    studio.add(softBox(x, z, center, k));
  }

  // Every studio material stays as it is over a photo: the studio is hidden there.
  studio.traverse(({ material }) => { for (const m of material ? [].concat(material) : []) m.userData.fixed = true; });
  scene.add(studio);

  // The car reflects the same studio: copies of the cyclorama, panels and boxes with a plain
  // floor instead of the mirror. The bright faces push the coat highlights over 1.
  const envScene = new THREE.Scene();
  studio.traverse(o => {
    if (o.isMesh && o !== floor) {
      const copy = new THREE.Mesh(o.geometry, o.material);
      o.updateWorldMatrix(true, false);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(o.matrixWorld);
      envScene.add(copy);
    }
  });
  const envFloor = new THREE.Mesh(new THREE.CircleGeometry(FLOOR_R + .02, 64), new THREE.MeshBasicMaterial({ color: FLOOR_CENTER.clone().lerp(FLOOR_EDGE, .5) }));
  envFloor.rotation.x = -Math.PI / 2;
  envScene.add(envFloor);
  envScene.add(new THREE.AmbientLight(0xffffff, 1.2));   // lets the dark stands of the boxes show as grey
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(envScene, .015, .1, 60, { size: 512, position: new THREE.Vector3(0, .7, 0) }).texture;

  // Back light: follows the camera and always shines from behind the car toward it, low and
  // weak, so a thin bright edge runs around the roof and the shoulders.
  const rim = new THREE.DirectionalLight(0xf4f7ff, 1.1);
  scene.add(rim, rim.target);
  const away = new THREE.Vector3();
  const follow = (camera, target) => {
    away.subVectors(target, camera.position).setY(0);
    if (away.lengthSq() < 1e-6) away.set(1, 0, 0);
    away.normalize();
    rim.position.copy(target).addScaledVector(away, 6).setY(target.y + 2.6);
    rim.target.position.copy(target);
    rim.target.updateMatrixWorld();
  };

  // Soft shadows, baked once the car is complete: a tight dark contact under the tyres and
  // sills, and a broad soft shade under the whole body. The body is open underneath, so between
  // the wheels the camera below sees only the roof; the broad shade reaches 2 m up to catch it,
  // otherwise the floor under the doors stayed light.
  const shadows = [];
  const bakeShadows = (hide = []) => {
    const box = new THREE.Box3();
    studio.visible = false;
    for (const o of hide) o.visible = false;
    // Only the car: Box3.setFromObject ignores `visible`, so the studio is skipped by hand.
    scene.traverse(o => {
      let shown = o.visible;
      for (let p = o.parent; p && shown; p = p.parent) shown = p.visible;
      if (o.isMesh && shown) box.expandByObject(o, true);
    });
    box.expandByVector(new THREE.Vector3(1.2, 0, 1.2));
    shadows.push(bakedShadow(renderer, scene, { box, height: .3, blur: .6, passes: 3, darkness: 1.8, opacity: .9 }));
    shadows.push(bakedShadow(renderer, scene, { box: box.clone().expandByVector(new THREE.Vector3(.6, 0, .6)), height: 2, blur: 2.4, passes: 10, darkness: 1.5, opacity: .78 }));
    for (const s of shadows) s.bake();
    for (const o of hide) o.visible = true;
    studio.visible = true;
    for (const s of shadows) studio.add(s.group);
    studio.traverse(({ material }) => { for (const m of material ? [].concat(material) : []) m.userData.fixed = true; });
  };

  const resize = (width, height) => floor.getRenderTarget().setSize(Math.max(512, width / 2), Math.max(512, height / 2));
  return { group: studio, environment, follow, bakeShadows, resize, rim };
}
