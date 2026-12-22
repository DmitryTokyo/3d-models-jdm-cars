import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeMaterials, PAINTS } from './materials.js';
import { makeStudio } from './studio.js';
import { makeSketch } from './sketch.js';

const $ = id => document.getElementById(id);
const canvas = $('view');
const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const studio = makeStudio(renderer, scene);
const materials = makeMaterials();

// Cameras of the photos: position, turns and focal length (photo pixels / 1000), fitted to the factory
// wheelbase, the tyres and the body corners. See surface.py for the frame.
const PHOTOS = {
  side: { file: 'side/cresta-9-side.png', at: [.1264, .4924, 17.4231], yaw: .0002, pitch: .0138, roll: .0009, focal: 3.4737, look: [0, 0, -1] },
  front: { file: 'front/cresta-6.png', at: [-10.3045, 0.4311, -0.0167], yaw: 0.002, pitch: 0.0165, roll: 0.0081, focal: 4.0946, look: [1, 0, 0] },
  rear: { file: 'rear/cresta-7.png', at: [12.3951, 0.4889, 0.1064], yaw: 0.0103, pitch: 0.0124, roll: 0.0033, focal: 4.7094, look: [-1, 0, 0] },
};
const FREE = { hero: [[-4.95, 1.75, 4.35], [-.02, .60, 0]], front: [[-6.6, .95, 0], [0, .62, 0]], side: [[.12, .95, 8.2], [.12, .62, 0]],
  rear: [[6.9, 1.0, 0], [0, .62, 0]], back: [[5.0, 1.85, 4.2], [.1, .58, 0]] };

const camera = new THREE.PerspectiveCamera(30, 1.5, .1, 80);
const photoCamera = new THREE.PerspectiveCamera(10, 1000 / 668, .5, 60);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: true, dampingFactor: .07, minDistance: 1.2, maxDistance: 11, maxPolarAngle: 1.555, enablePan: true, autoRotateSpeed: .9 });

let view = params.get('view') in FREE ? params.get('view') : 'hero';
let compare = params.get('compare') === '1', flight = null, dirty = true;

const onPhoto = () => compare && !!PHOTOS[view];
const cameraNow = () => [...camera.position.toArray(), ...controls.target.toArray()];
function setCamera(n) { camera.position.set(...n.slice(0, 3)); controls.target.set(...n.slice(3, 6)); controls.update(); }
const sketch = makeSketch({
  canvas,
  // Over a photo the lines are in photo pixels. Over the free camera 668 px is the height of a wide window
  // and [500, 334] is its centre, so a line stays on its place in a window of another size.
  frame() {
    if (onPhoto()) return [0, 0, 1000, 668];
    const h = 668 * Math.tan(camera.fov * Math.PI / 360) / Math.tan(15 * Math.PI / 180), w = h * camera.aspect;
    return [500 - w / 2, 334 - h / 2, w, h];
  },
  key: () => onPhoto() ? `${view} photo` : view,
  pose: () => onPhoto() ? null : cameraNow(),
  onPen: updatePen,
  onChange: saveLink,
  onCopy: copyLink,
});
// A pen stops the camera and returns it to the drawing that is already in this view.
function updatePen() {
  const on = !!sketch.pen;
  controls.enabled = !on && !onPhoto();
  controls.enableDamping = !on;
  if (on) {
    spin(false);
    if (flight) { const { p, t } = flight.to; flight = null; setCamera([...p.toArray(), ...t.toArray()]); }
    controls.update();
    if (!onPhoto() && sketch.pose) setCamera(sketch.pose);
  }
  dirty = true;
}
function makeLink() {
  // Plain commas, not %2C: the link stays readable in the chat.
  const lines = sketch.query(), query = [`view=${view}`];
  if (compare) query.push('compare=1');
  if (lines.length && !onPhoto()) query.push(`cam=${cameraNow().map(v => +v.toFixed(3)).join(',')}`);
  return `${location.origin}${location.pathname}?${[...query, ...lines].join('&')}`;
}
function saveLink() { history.replaceState(null, '', makeLink()); }
function copyLink() {
  const link = makeLink();
  const say = text => {
    $('toast').textContent = text;
    $('toast').hidden = false;
    clearTimeout(copyLink.timer);
    copyLink.timer = setTimeout(() => { $('toast').hidden = true; }, 6000);
  };
  navigator.clipboard.writeText(link).then(() => say('Ссылка скопирована. Вставь её в чат и напиши, что здесь не так.'), () => say(link));
}

function photoPose({ at, yaw, pitch, roll, focal, look }) {
  const up = new THREE.Vector3(0, 1, 0), f0 = new THREE.Vector3(...look);
  const r0 = f0.clone().cross(up);
  const f1 = f0.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(r0, Math.sin(yaw));
  const r1 = f1.clone().cross(up);
  const f2 = f1.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(up, Math.sin(pitch));
  const u2 = r1.clone().cross(f2);
  const r3 = r1.clone().multiplyScalar(Math.cos(roll)).addScaledVector(u2, Math.sin(roll));
  const u3 = u2.clone().multiplyScalar(Math.cos(roll)).addScaledVector(r1, -Math.sin(roll));
  photoCamera.matrixAutoUpdate = true;
  photoCamera.position.set(...at);
  photoCamera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(r3, u3, f2.clone().negate()));
  photoCamera.fov = 2 * Math.atan(334 / (focal * 1000)) * 180 / Math.PI;
  photoCamera.updateProjectionMatrix();
}

function fit() {
  // Keep the whole car in the frame on narrow screens.
  const box = $('stage').getBoundingClientRect();
  renderer.setSize(box.width, box.height, false);
  camera.aspect = box.width / box.height;
  camera.fov = 2 * Math.atan(Math.tan(15 * Math.PI / 180) * Math.max(1, 1.45 / camera.aspect)) * 180 / Math.PI;
  camera.updateProjectionMatrix();
  dirty = true;
}

function show(name, jump = false) {
  view = name;
  const photo = compare && PHOTOS[name];
  document.body.classList.toggle('photo', !!photo);
  $('photo').hidden = !photo;
  $('mix-label').hidden = !photo;
  canvas.style.opacity = photo ? $('mix').value / 100 : 1;
  studio.room.visible = !photo;
  scene.background = null;
  if (photo) { $('photo').src = `../../../assets/toyota-cresta-jzx90/photos/${photo.file}`; photoPose(photo); }
  else {
    const [p, t] = FREE[name];
    const to = { p: new THREE.Vector3(...p), t: new THREE.Vector3(...t) };
    if (jump || sketch.pen || matchMedia('(prefers-reduced-motion: reduce)').matches) { camera.position.copy(to.p); controls.target.copy(to.t); }
    else flight = { from: { p: camera.position.clone(), t: controls.target.clone() }, to, start: performance.now() };
  }
  for (const b of $('views').children) b.classList.toggle('on', b.dataset.view === name);
  toggle('compare', compare);
  fit();
  updatePen();
  saveLink();
}
function toggle(id, on) { $(id).classList.toggle('on', on); $(id).setAttribute('aria-pressed', on); }

for (const b of $('views').children) b.onclick = () => { spin(false); show(b.dataset.view); };
$('compare').onclick = () => { compare = !compare; if (compare && !PHOTOS[view]) view = 'side'; spin(false); show(view, true); };
$('mix').oninput = () => { canvas.style.opacity = $('mix').value / 100; };
const spin = on => { controls.autoRotate = on; toggle('spin', on); dirty = true; };
$('spin').onclick = () => { if (compare) { compare = false; show('hero', true); } const on = !controls.autoRotate; if (on) sketch.setPen(null); spin(on); };
let lit = false, night = false;
$('lights').onclick = () => { lit = !lit; toggle('lights', lit); materials.lights(lit); studio.lights(lit, night); dirty = true; };
$('night').onclick = () => { night = !night; toggle('night', night); document.body.classList.toggle('night', night); studio.night(night); studio.lights(lit, night); dirty = true; };
PAINTS.forEach((paint, i) => {
  const b = document.createElement('button');
  b.title = paint.name;
  b.setAttribute('aria-label', paint.name);
  b.innerHTML = `<span style="background:${paint.chip}"></span>`;
  b.onclick = () => { materials.paint(i); for (const c of $('paints').children) c.classList.toggle('on', c === b); dirty = true; };
  $('paints').append(b);
});
$('paints').children[PAINTS[+params.get('paint')] ? +params.get('paint') : 0].click();
controls.addEventListener('change', () => { dirty = true; });
controls.addEventListener('start', () => { flight = null; for (const b of $('views').children) b.classList.remove('on'); });
addEventListener('resize', fit);

new GLTFLoader().load(`build/car.glb?v=${Date.now()}`, gltf => {
  gltf.scene.traverse(m => {
    if (!m.isMesh) return;
    m.material = materials.get(m.material.name);
    m.castShadow = !m.material.transparent;
    m.receiveShadow = true;
    if (m.material.transparent) m.renderOrder = m.material.userData.order ?? 1;
  });
  scene.add(gltf.scene);
  window.car = gltf.scene;
  $('status').hidden = true;
  studio.still();
  dirty = true;
  requestAnimationFrame(() => { document.body.dataset.ready = '1'; });
}, undefined, e => { console.error(e); $('status').textContent = 'Модель не собрана. Запусти: direnv exec . python cars/toyota-cresta-jzx90/v3/build.py'; });

// For checks: free camera from the console or the link (?cam=x,y,z,tx,ty,tz).
window.look = (...n) => { compare = false; show(view, true); camera.position.set(...n.slice(0, 3)); controls.target.set(...n.slice(3, 6)); if (n[6]) { camera.fov = n[6]; camera.updateProjectionMatrix(); } controls.update(); dirty = true; return 1; };
show(view, true);
const cam = params.get('cam')?.split(',').map(Number);
if (cam?.length >= 6) window.look(...cam);
sketch.load(params);

renderer.setAnimationLoop(now => {
  if (flight) {
    const k = Math.min(1, (now - flight.start) / 1100), e = k * k * (3 - 2 * k);
    // Fly round the car, not through it.
    const { from, to } = flight, a = new THREE.Spherical().setFromVector3(from.p.clone().sub(from.t)), b = new THREE.Spherical().setFromVector3(to.p.clone().sub(to.t));
    let turn = b.theta - a.theta;
    if (turn > Math.PI) turn -= 2 * Math.PI;
    if (turn < -Math.PI) turn += 2 * Math.PI;
    controls.target.lerpVectors(from.t, to.t, e);
    camera.position.setFromSpherical(new THREE.Spherical(a.radius + (b.radius - a.radius) * e, a.phi + (b.phi - a.phi) * e, a.theta + turn * e)).add(controls.target);
    if (k === 1) flight = null;
    dirty = true;
  }
  if (controls.enabled) controls.update();
  if (!dirty && !controls.autoRotate) return;
  dirty = false;
  renderer.render(scene, onPhoto() ? photoCamera : camera);
  sketch.draw();
});
