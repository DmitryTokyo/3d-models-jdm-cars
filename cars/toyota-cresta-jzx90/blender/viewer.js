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
// Front lamp textures (from ../threejs/front4.js): diamond amber facets and ribbed clear glass.
function frontDiamonds() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  g.fillStyle = '#c05400';
  g.fillRect(0, 0, 64, 64);
  const facet = (points, colour) => {
    g.fillStyle = colour;
    g.beginPath();
    points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.fill();
  };
  for (const [cx, cy] of [[32, 32], [0, 0], [64, 0], [0, 64], [64, 64]]) {
    const top = [cx, cy - 32], right = [cx + 32, cy], low = [cx, cy + 32], left = [cx - 32, cy], mid = [cx, cy];
    facet([left, top, mid], '#f58a14');
    facet([top, right, mid], '#d86000');
    facet([right, low, mid], '#7a2c00');
    facet([low, left, mid], '#a84600');
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}
function frontGlassTexture(strong = true) {
  const [pitch, light, dark] = strong ? [2, .36, .26] : [2.6, .3, .2];
  const canvas = document.createElement('canvas');
  canvas.width = 206 * 6;
  canvas.height = 62 * 6;
  const g = canvas.getContext('2d');
  g.scale(6, 6);
  g.fillStyle = 'rgba(232,240,248,.07)';
  g.fillRect(0, 0, 206, 62);
  for (let x = 1; x < 206; x += pitch) {
    g.fillStyle = `rgba(255,255,255,${light})`;
    g.fillRect(x, 0, pitch * .22, 62);
    g.fillStyle = `rgba(40,55,75,${dark})`;
    g.fillRect(x + pitch * .35, 0, pitch * .22, 62);
  }
  g.fillStyle = 'rgba(255,255,255,.16)';
  for (const y of [15, 45]) g.fillRect(0, y, 206, .7);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
const frontDiamondFacets = frontDiamonds();
const frontHousing = new THREE.MeshStandardMaterial({ color: 0x4e545a, roughness: .55, metalness: .4, side: THREE.DoubleSide });
const frontCorner = new THREE.MeshStandardMaterial({ color: 0x7b7a78, roughness: .5, metalness: .25, side: THREE.DoubleSide });
const frontReflector = new THREE.MeshStandardMaterial({ color: 0x697b93, roughness: .42, metalness: .32, side: THREE.DoubleSide });
const frontSquare = new THREE.MeshStandardMaterial({ color: 0x929598, roughness: .48, metalness: .28, side: THREE.DoubleSide });
const frontAmber = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .25, metalness: 0, map: frontDiamondFacets,
  emissive: 0xff7a1a, emissiveIntensity: .9, emissiveMap: frontDiamondFacets, side: THREE.DoubleSide });
const frontGlass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .05, metalness: 0, map: frontGlassTexture(true),
  transparent: true, opacity: .72, clearcoat: .4, clearcoatRoughness: .05, depthWrite: false, envMapIntensity: .7, side: THREE.DoubleSide });
const frontFrame = new THREE.MeshStandardMaterial({ color: 0x4a5056, roughness: .3, metalness: 1, side: THREE.DoubleSide });
const frontSilver = new THREE.MeshStandardMaterial({ color: 0xc9d1d9, roughness: .26, metalness: 1, side: THREE.DoubleSide });
const grilleHole = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, metalness: 0, side: THREE.DoubleSide });
const grilleSlat = new THREE.MeshStandardMaterial({ color: 0x474c52, roughness: .58, metalness: .15, side: THREE.DoubleSide });
const grilleChrome = new THREE.MeshStandardMaterial({ color: 0xd6dde4, roughness: .16, metalness: .95, side: THREE.DoubleSide });
const grillePlaque = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: .45, metalness: 0, side: THREE.DoubleSide });
const grilleGold = new THREE.MeshStandardMaterial({ color: 0xd8b45a, roughness: .25, metalness: 1, side: THREE.DoubleSide });
const MATERIALS = { paint, interior: cabin, trim, glass, seam,
  front_housing: frontHousing, front_corner: frontCorner, front_reflector: frontReflector, front_square: frontSquare,
  front_amber: frontAmber, front_glass: frontGlass, front_frame: frontFrame, front_silver: frontSilver,
  grille_hole: grilleHole, grille_slat: grilleSlat, grille_chrome: grilleChrome, grille_plaque: grillePlaque, grille_gold: grilleGold };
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

// Drawing: freehand lines over the stage, one drawing for each view. A line keeps its points in pixels
// of the 1000 x 668 stage. In the side, front and rear views these are the pixels of the photo.
// The link keeps each line as <colour>=x,y,x,y…, so the agent gets the exact points of the user.
const PENS = { yellow: '#ffd60a', red: '#e5232b', green: '#12a84a', blue: '#1769ff', black: '#000000' };
const sketch = document.getElementById('sketch');
const drawings = {};
const stage = document.getElementById('stage');
const markButton = document.getElementById('mark');
let pen = null, line = null, marking = false, start = null;
const cameraNow = () => [...perspective.position.toArray(), ...controls.target.toArray()];
{
  const lines = [...params].filter(([key]) => key in PENS).map(([colour, text]) => ({ colour, points: nums(text) }))
    .filter(l => l.points.length >= 4 && l.points.length % 2 === 0);
  if (lines.length) drawings[view in VIEWS ? view : 'free'] = { lines, cam: cameraNow() };
}
// A drawing over the 3D view is correct only from the camera it was made with.
function visibleLines() {
  const d = drawings[view];
  if (!d) return [];
  return VIEWS[view] || cameraNow().every((v, i) => Math.abs(v - d.cam[i]) < .002) ? d.lines : [];
}

function makeLink() {
  // Plain commas, not %2C: the link stays readable in the chat.
  const list = (values, digits) => values.map(v => +v.toFixed(digits)).join(',');
  const lines = visibleLines(), query = [`view=${view}`];
  if (!VIEWS[view] && (box || lines.length)) query.push(`cam=${list(cameraNow(), 3)}`);
  if (box) query.push(`box=${list(box, 3)}`);
  if (document.getElementById('wire').checked) query.push('wire=1');
  for (const l of lines) query.push(`${l.colour}=${list(l.points, 1)}`);
  return `${location.origin}${location.pathname}?${query.join('&')}`;
}
const saveLink = () => history.replaceState(null, '', makeLink());

function applyOpacity() {
  const over = !photo.hidden;
  for (const m of [paint, rubber, rim, wireMat, cabin, trim, glass, seam,
    frontHousing, frontCorner, frontReflector, frontSquare, frontAmber, frontGlass, frontFrame, frontSilver,
    grilleHole, grilleSlat, grilleChrome, grillePlaque, grilleGold]) {
    m.userData.opacity ??= m.opacity;
    const clear = m === glass || m === seam || m === frontGlass;
    m.transparent = over || clear;
    m.opacity = m.userData.opacity * (over ? opacity.value / 100 : 1);
    m.depthWrite = !over && !clear;
  }
  floor.visible = !VIEWS[view];
}

function setBox(next) {
  box = next;
  saveLink();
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
  updateTools();
  for (const b of document.querySelectorAll('button[data-view]')) b.classList.toggle('active', b.dataset.view === view);
  saveLink();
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
    photo.style.transform = box ? `scale(${1 / box[2]}) translate(${-box[0] * 100}%, ${-box[1] * 100}%)` : '';
    renderer.render(scene, camera);
    drawSketch();
  });
}
controls.addEventListener('change', draw);
addEventListener('resize', draw);
// A turn of the camera leaves the close part and shows the full stage again.
controls.addEventListener('start', () => { if (box) setBox(null); });

// The mark and the pens share the pointer: only one of them is active, and the camera stands still.
function updateTools() {
  const busy = marking || pen;
  markButton.classList.toggle('active', marking);
  stage.classList.toggle('marking', !!busy);
  for (const b of document.querySelectorAll('button[data-pen]')) b.setAttribute('aria-pressed', b.dataset.pen === pen);
  controls.enabled = !busy && !VIEWS[view];
  controls.enableDamping = !busy;
  controls.update();
  // A pen returns the camera to the drawing that is already in the 3D view.
  const d = drawings[view];
  if (pen && !VIEWS[view] && d?.lines.length && !visibleLines().length) {
    perspective.position.set(...d.cam.slice(0, 3));
    controls.target.set(...d.cam.slice(3));
    controls.update();
    box = null;
  }
  draw();
}
for (const b of document.querySelectorAll('button[data-pen]')) {
  b.style.setProperty('--pen', PENS[b.dataset.pen]);
  b.addEventListener('click', () => {
    pen = pen === b.dataset.pen ? null : b.dataset.pen;
    marking = false;
    updateTools();
  });
}
function drawSketch() {
  const [x, y, w, h] = box ?? [0, 0, 1, 1];
  sketch.setAttribute('viewBox', [x * 1000, y * 668, w * 1000, h * 668].join(' '));
  const lines = visibleLines();
  sketch.replaceChildren(...lines.map(l => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    // One point twice makes a visible dot.
    el.setAttribute('points', (l.points.length === 2 ? [...l.points, ...l.points] : l.points).join(' '));
    el.setAttribute('stroke', PENS[l.colour]);
    return el;
  }));
  document.getElementById('sketch-tools').hidden = !lines.length;
}
function stagePoint(e) {
  const [x, y] = part(e), [bx, by, bw, bh] = box ?? [0, 0, 1, 1];
  return [(bx + x * bw) * 1000, (by + y * bh) * 668];
}
// Douglas–Peucker: drop the points that are nearer than `limit` to the line, so the link stays short.
function simplify(points, limit) {
  const at = i => [points[i * 2], points[i * 2 + 1]];
  const last = points.length / 2 - 1, keep = new Set([0, last]), jobs = [[0, last]];
  while (jobs.length) {
    const [a, b] = jobs.pop(), [ax, ay] = at(a), [bx, by] = at(b);
    const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
    let far = limit, found = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = at(i);
      const t = length2 ? Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / length2, 0), 1) : 0;
      const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
      if (d > far) [far, found] = [d, i];
    }
    if (found > 0) { keep.add(found); jobs.push([a, found], [found, b]); }
  }
  const kept = [...keep].sort((a, b) => a - b).flatMap(at);
  return kept.length === 2 ? [...kept, ...kept] : kept;
}
function undoLine() {
  if (line || !visibleLines().length) return;
  drawings[view].lines.pop();
  drawSketch();
  saveLink();
}
document.getElementById('undo').addEventListener('click', undoLine);
document.getElementById('erase').addEventListener('click', () => {
  delete drawings[view];
  drawSketch();
  saveLink();
});
document.getElementById('copy').addEventListener('click', copyLink);
addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.code === 'KeyZ') { e.preventDefault(); undoLine(); }
});

// Marking: drag a frame over the model (or click a point). The page copies a link to this place.
const markBox = document.getElementById('mark-box');
const toast = document.getElementById('toast');
markButton.addEventListener('click', () => {
  marking = !marking;
  pen = null;
  updateTools();
});
const part = e => {
  const r = canvas.getBoundingClientRect();
  return [Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1), Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1)];
};
canvas.addEventListener('pointerdown', e => {
  if (!marking && !pen || line || start) return;
  if (pen) {
    if (!visibleLines().length) drawings[view] = { lines: [], cam: cameraNow() };
    line = { colour: pen, points: stagePoint(e) };
    drawings[view].lines.push(line);
    drawSketch();
  } else start = part(e);
  try { canvas.setPointerCapture(e.pointerId); } catch { /* a synthetic event has no pointer */ }
});
canvas.addEventListener('pointermove', e => {
  if (line) {
    line.points.push(...stagePoint(e));
    drawSketch();
  }
  if (!start) return;
  const [x, y] = part(e);
  Object.assign(markBox.style, { left: `${Math.min(x, start[0]) * 100}%`, top: `${Math.min(y, start[1]) * 100}%`,
    width: `${Math.abs(x - start[0]) * 100}%`, height: `${Math.abs(y - start[1]) * 100}%` });
  markBox.hidden = false;
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => {
  if (!line) return;
  line.points = simplify(line.points, .4 * (box?.[2] ?? 1));
  line = null;
  drawSketch();
  saveLink();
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
  marking = false;
  updateTools();
  setBox(next);
  copyLink();
});

function copyLink() {
  const link = makeLink();
  history.replaceState(null, '', link);
  const say = text => {
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(say.timer);
    say.timer = setTimeout(() => { toast.hidden = true; }, 6000);
  };
  navigator.clipboard.writeText(link).then(
    () => say('Ссылка скопирована. Вставь её в чат и напиши, что здесь не так.'),
    () => say(link));
}
show(view, true);
// For checks from the console: move the camera with debug.perspective and call debug.draw().
window.debug = { perspective, controls, draw, glass, trim, scene };
