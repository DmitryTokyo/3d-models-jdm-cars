import * as THREE from 'three';

// A light showroom for iteration 7: pale walls and ceiling, a concrete floor with slab
// joints, and a soft shadow under the car. Everything is drawn on canvases, so no assets.
const W = 18, D = 14, H = 5;   // meters; the car stands near the middle of the floor

function canvasTexture(size, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

function speckle(g, size, count, alpha) {
  for (let i = 0; i < count; i++) {
    const v = Math.random() < .5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
    g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

function floorTexture() {
  const slab = 3;   // meters per slab
  return canvasTexture(1024, (g, s) => {
    g.fillStyle = '#b9bbbb';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 40; i++) {   // soft cloudy tone, as on a troweled slab
      const x = Math.random() * s, y = Math.random() * s, r = 80 + Math.random() * 220;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const v = Math.random() < .5 ? '255,255,255' : '90,95,100';
      grad.addColorStop(0, `rgba(${v},.07)`);
      grad.addColorStop(1, `rgba(${v},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
    }
    speckle(g, s, 9000, .16);
    g.strokeStyle = 'rgba(60,64,68,.55)';   // slab joint on the tile edge
    g.lineWidth = 3;
    g.strokeRect(0, 0, s, s);
    g.strokeStyle = 'rgba(255,255,255,.35)';
    g.strokeRect(4, 4, s - 8, s - 8);
  }, [W / slab, D / slab]);
}

function wallTexture(repeatX) {
  return canvasTexture(512, (g, s) => {
    const grad = g.createLinearGradient(0, 0, 0, s);   // darker near the floor, lighter near the ceiling
    grad.addColorStop(0, '#f3f1ec');
    grad.addColorStop(.82, '#e6e3dc');
    grad.addColorStop(.9, '#d4d0c8');
    grad.addColorStop(1, '#bdb9b0');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    speckle(g, s, 1500, .05);
    g.fillStyle = 'rgba(70,66,60,.28)';   // baseboard
    g.fillRect(0, s * .93, s, s * .07);
    g.fillStyle = 'rgba(0,0,0,.08)';      // panel seam
    g.fillRect(0, 0, 2, s);
  }, [repeatX, 1]);
}

function shadowTexture() {
  return canvasTexture(256, (g, s) => {
    g.clearRect(0, 0, s, s);
    for (const [r, a] of [[.5, .28], [.34, .3], [.2, .3]]) {   // wide penumbra, then a darker core
      g.save();
      g.translate(s / 2, s / 2);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, s * r);
      grad.addColorStop(0, `rgba(25,28,32,${a})`);
      grad.addColorStop(.6, `rgba(25,28,32,${a * .5})`);
      grad.addColorStop(1, 'rgba(25,28,32,0)');
      g.fillStyle = grad;
      g.fillRect(-s / 2, -s / 2, s, s);
      g.restore();
    }
  });
}

export function addRoom(scene) {
  const room = new THREE.Group();
  const basic = map => new THREE.MeshBasicMaterial({ map, side: THREE.BackSide });
  const ceiling = new THREE.MeshBasicMaterial({ color: 0xf6f5f1, side: THREE.BackSide });
  const none = new THREE.MeshBasicMaterial({ visible: false });
  // BackSide faces are culled when the camera is outside, so a far-away camera sees into the room.
  const shell = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [
    basic(wallTexture(D / 3)), basic(wallTexture(D / 3)),   // +x, -x
    ceiling, none,                                          // +y, -y
    basic(wallTexture(W / 3)), basic(wallTexture(W / 3)),   // +z, -z
  ]);
  shell.position.y = H / 2 - .01;
  room.add(shell);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshBasicMaterial({ map: floorTexture() }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.002;
  room.add(floor);

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.4),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(-.1, .001, 0);
  room.add(shadow);

  room.traverse(({ material }) => { for (const m of material ? [].concat(material) : []) m.userData.fixed = true; });
  scene.add(room);
  return room;
}
