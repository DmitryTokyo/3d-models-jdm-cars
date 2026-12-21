import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Photo calibration from ../threejs/main.js: the pixel of the car centre, the ground line and
// pixels per meter. The front and rear photos have a separate vertical scale.
const PHOTOS = '../../../assets/toyota-cresta-jzx90/photos/';
const VIEWS = {
  side:  { file: 'side/cresta-9-side.png', cx: 503, ground: 484, scale: 199, from: [0, 0, 10] },
  front: { file: 'front/cresta-6.png', cx: 500, ground: 594, scale: 446, scaleY: 397, from: [-10, 0, 0] },
  rear:  { file: 'rear/cresta-7.png', cx: 495, ground: 604, scale: 432, scaleY: 398, from: [10, 0, 0] },
};
// Wheels from the side photo: hub pixels 187 and 757 at py 423, tyre radius 67.3 px, 205 mm wide.
const toX = px => (px - 503) / 199, toY = py => (484 - py) / 199;
const WHEELS = [187, 757].map(toX), HUB_Y = toY(423), TIRE_R = 67.3 / 199, TIRE_W = .205, TIRE_Z = .855 - .11;

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = .85;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(-3, 6, 4);
scene.add(sun, new THREE.HemisphereLight(0xffffff, 0x8a8478, .5));

// Glossy pale paint: the reflections show every dent of the surface.
const paint = new THREE.MeshPhysicalMaterial({ color: 0x7d838b, roughness: .3, metalness: .2, clearcoat: 1,
  clearcoatRoughness: .05, side: THREE.DoubleSide });
// Dark cabin under the glass, black seals and a tinted glass over them.
const cabin = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: .85, side: THREE.DoubleSide });
const trim = new THREE.MeshStandardMaterial({ color: 0x060708, roughness: .8, envMapIntensity: .15, side: THREE.DoubleSide });
const glass = new THREE.MeshPhysicalMaterial({ color: 0x1a2428, roughness: .02, metalness: 0, transparent: true,
  opacity: .5, envMapIntensity: .55, side: THREE.DoubleSide, depthWrite: false });
// Shut lines: dark ribbons with the same soft-edge fade as gapRibbon in ../threejs/hood.js.
const seam = (() => {
  const fade = document.createElement('canvas');
  fade.width = 64; fade.height = 1;
  const g = fade.getContext('2d');
  const shade = g.createLinearGradient(0, 0, 64, 0);
  const a = (1 - .45) / 2;
  shade.addColorStop(0, 'rgb(0,0,0)');
  shade.addColorStop(a * .4, 'rgb(40,40,40)');
  shade.addColorStop(a, 'rgb(150,150,150)');
  shade.addColorStop(a + .02, 'rgb(255,255,255)');
  shade.addColorStop(1 - a - .02, 'rgb(255,255,255)');
  shade.addColorStop(1 - a, 'rgb(150,150,150)');
  shade.addColorStop(1 - a * .4, 'rgb(40,40,40)');
  shade.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = shade; g.fillRect(0, 0, 64, 1);
  return new THREE.MeshBasicMaterial({ color: 0x010202, alphaMap: new THREE.CanvasTexture(fade), transparent: true,
    depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
})();
const MATERIALS = { paint, interior: cabin, trim, glass, seam };
const pick = m => MATERIALS[m?.name?.replace(/\.\d+$/, '')] ?? paint;
const wireMat = new THREE.MeshBasicMaterial({ color: 0x1f6fd1, wireframe: true });
const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: .85 });
const rim = new THREE.MeshStandardMaterial({ color: 0x9a9ea3, roughness: .35, metalness: .8 });

const car = new THREE.Group();
scene.add(car);
for (const x of WHEELS) for (const side of [1, -1]) {
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(TIRE_R, TIRE_R, TIRE_W, 48), rubber);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(TIRE_R * .68, TIRE_R * .68, TIRE_W + .004, 32), rim);
  for (const m of [tire, face]) {
    m.rotation.x = Math.PI / 2;
    m.position.set(x, HUB_Y, side * TIRE_Z);
    car.add(m);
  }
}
const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64), new THREE.MeshStandardMaterial({ color: 0xcfccc5, roughness: .9 }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

let body = null, wire = null;
// Iteration of the body: body.py writes it at each build.
fetch(`build/version.json?v=${Date.now()}`).then(r => r.ok ? r.json() : null).then(v => {
  if (!v) return;
  const el = document.getElementById('version');
  const edited = v.edited ? ' + правки' : '';
  el.innerHTML = `<b>Итерация ${v.iteration}${edited}</b> · ${v.commit}<small></small>`;
  el.querySelector('small').textContent = `${v.subject} · сборка ${v.built}`;
  el.hidden = false;
}).catch(() => {});
new GLTFLoader().load(`build/body.glb?v=${Date.now()}`, gltf => {
  gltf.scene.traverse(m => {
    if (!m.isMesh) return;
    if (m.name.startsWith('cage')) {
      wire = m;
      m.material = wireMat;
      m.visible = document.getElementById('wire').checked;
      return;
    }
    // Blender material names: paint, interior, trim, glass.
    m.material = Array.isArray(m.material) ? m.material.map(pick) : pick(m.material);
    if (m.material === glass || m.material.includes?.(glass)) m.renderOrder = 1;
  });
  car.add(gltf.scene);
  document.getElementById('status').remove();
  applyOpacity();
  draw();
}, undefined, error => {
  console.error(error);
  document.getElementById('status').textContent =
    'Нет файла build/body.glb. Запусти: blender -b --factory-startup -P cars/toyota-cresta-jzx90/blender/body.py';
});

const perspective = new THREE.PerspectiveCamera(32, 1000 / 668, .1, 100);
perspective.position.set(-4.6, 1.8, 5.2);
const controls = new OrbitControls(perspective, canvas);
controls.target.set(-.1, .55, 0);
controls.enableDamping = true;
controls.update();
const flat = new THREE.OrthographicCamera();

const photo = document.getElementById('photo');
const compare = document.getElementById('compare');
const opacity = document.getElementById('opacity');
const params = new URLSearchParams(location.search);
let view = params.get('view') || 'free';

// A mark link (?cam=&box=) opens one part of the stage from the camera of the user: the agent
// gets a small, close image of the place without a search over the full view.
// box = x, y, w, h in parts of the stage; the stage has a fixed aspect, so the parts match on any screen.
const nums = text => text?.split(',').map(Number).filter(Number.isFinite);
const cam = nums(params.get('cam'));
if (cam?.length === 6) {
  perspective.position.set(...cam.slice(0, 3));
  controls.target.set(...cam.slice(3));
  controls.update();
}
let box = nums(params.get('box'));
if (box?.length !== 4) box = null;
if (params.get('wire') === '1') document.getElementById('wire').checked = true;

function applyOpacity() {
  const over = !photo.hidden;
  for (const m of [paint, rubber, rim, wireMat, cabin, trim, glass, seam]) {
    m.userData.opacity ??= m.opacity;
    m.transparent = over || m === glass || m === seam;
    m.opacity = m.userData.opacity * (over ? opacity.value / 100 : 1);
    m.depthWrite = !over && m !== glass && m !== seam;
  }
  floor.visible = !VIEWS[view];
}

function setBox(next) {
  box = next;
  photo.style.transform = box ? `scale(${1 / box[2]}) translate(${-box[0] * 100}%, ${-box[1] * 100}%)` : '';
  const url = new URL(location.href);
  if (!box) for (const key of ['box', 'cam']) url.searchParams.delete(key);
  history.replaceState(null, '', url);
  draw();
}

function show(name, keepBox = false) {
  if (!keepBox && box) setBox(null);
  view = name in VIEWS ? name : 'free';
  const v = VIEWS[view];
  if (v) {
    flat.left = -v.cx / v.scale;
    flat.right = (1000 - v.cx) / v.scale;
    flat.top = v.ground / (v.scaleY ?? v.scale);
    flat.bottom = (v.ground - 668) / (v.scaleY ?? v.scale);
    flat.near = .1;
    flat.far = 30;
    flat.position.set(...v.from);
    flat.lookAt(0, 0, 0);
    flat.updateProjectionMatrix();
    photo.src = PHOTOS + v.file;
  }
  photo.hidden = !v || !compare.checked;
  document.getElementById('compare-bar').hidden = !v;
  controls.enabled = !v;
  for (const b of document.querySelectorAll('button[data-view]')) b.classList.toggle('active', b.dataset.view === view);
  const url = new URL(location.href);
  url.searchParams.set('view', view);
  history.replaceState(null, '', url);
  applyOpacity();
  draw();
}

for (const b of document.querySelectorAll('button[data-view]')) b.addEventListener('click', () => show(b.dataset.view));
compare.addEventListener('change', () => show(view));
opacity.addEventListener('input', () => {
  document.getElementById('opacity-out').textContent = `${opacity.value}%`;
  applyOpacity();
  draw();
});
document.getElementById('wire').addEventListener('change', e => {
  if (wire) wire.visible = e.target.checked;
  draw();
});

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas;
  renderer.setSize(w, h, false);
  perspective.aspect = w / h;
  perspective.updateProjectionMatrix();
}
let frame = 0;
function draw() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    resize();
    if (!VIEWS[view] && controls.update()) draw();
    const camera = VIEWS[view] ? flat : perspective;
    if (box) camera.setViewOffset(1000, 668, box[0] * 1000, box[1] * 668, box[2] * 1000, box[3] * 668);
    else if (camera.view?.enabled) camera.clearViewOffset();
    renderer.render(scene, camera);
  });
}
controls.addEventListener('change', draw);
addEventListener('resize', draw);
show(view, true);
// A turn of the camera leaves the close part and shows the full stage again.
controls.addEventListener('start', () => { if (box) setBox(null); });

// Marking: drag a frame over the model (or click a point). The page copies a link to this place.
const stage = document.getElementById('stage');
const markButton = document.getElementById('mark');
const markBox = document.getElementById('mark-box');
const toast = document.getElementById('toast');
let marking = false, start = null;
function setMarking(on) {
  marking = on;
  markButton.classList.toggle('active', on);
  stage.classList.toggle('marking', on);
  controls.enabled = !on && !VIEWS[view];
}
markButton.addEventListener('click', () => setMarking(!marking));
const part = e => {
  const r = canvas.getBoundingClientRect();
  return [Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1), Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1)];
};
canvas.addEventListener('pointerdown', e => {
  if (!marking) return;
  start = part(e);
  try { canvas.setPointerCapture(e.pointerId); } catch { /* a synthetic event has no pointer */ }
});
canvas.addEventListener('pointermove', e => {
  if (!start) return;
  const [x, y] = part(e);
  Object.assign(markBox.style, { left: `${Math.min(x, start[0]) * 100}%`, top: `${Math.min(y, start[1]) * 100}%`,
    width: `${Math.abs(x - start[0]) * 100}%`, height: `${Math.abs(y - start[1]) * 100}%` });
  markBox.hidden = false;
});
canvas.addEventListener('pointerup', e => {
  if (!start) return;
  const [x, y] = part(e);
  // A square in parts of the stage keeps the aspect of the stage. A click gives a frame of 20 %.
  const size = Math.min(Math.max(Math.abs(x - start[0]), Math.abs(y - start[1]), .2 / 1.15) * 1.15, 1);
  const clamp = c => Math.min(Math.max(c - size / 2, 0), 1 - size);
  let next = [clamp((x + start[0]) / 2), clamp((y + start[1]) / 2), size, size];
  // A mark inside a close part is a part of that part.
  if (box) next = [box[0] + next[0] * box[2], box[1] + next[1] * box[3], next[2] * box[2], next[3] * box[3]];
  start = null;
  markBox.hidden = true;
  setMarking(false);
  setBox(next);
  copyLink();
});

function copyLink() {
  // Plain commas, not %2C: the link stays short and readable in the chat.
  const list = values => values.map(v => +v.toFixed(3)).join(',');
  const query = [`view=${view}`];
  if (!VIEWS[view]) {
    const p = perspective.position, t = controls.target;
    query.push(`cam=${list([p.x, p.y, p.z, t.x, t.y, t.z])}`);
  }
  query.push(`box=${list(box)}`);
  if (document.getElementById('wire').checked) query.push('wire=1');
  const link = `${location.origin}${location.pathname}?${query.join('&')}`;
  history.replaceState(null, '', link);
  const say = text => {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(say.timer);
    say.timer = setTimeout(() => { toast.hidden = true; }, 6000);
  };
  navigator.clipboard.writeText(link).then(
    () => say('Ссылка скопирована. Вставь её в чат и напиши, что здесь не так. Кнопка 3D или поворот — назад.'),
    () => say(link));
}
// For checks from the console: move the camera with debug.perspective and call debug.draw().
window.debug = { perspective, controls, draw, glass, trim, scene };
