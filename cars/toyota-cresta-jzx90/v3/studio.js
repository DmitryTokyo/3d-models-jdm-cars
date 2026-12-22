import * as THREE from 'three';

// Light tent: big soft boxes for long clean highlights on the body, a pale floor and a wall that melts into it.
const box = (w, h, power, tint = 0xffffff) => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), d = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const e = t => { const k = Math.min(1, Math.min(t, 1 - t) / .16); return k * k * (3 - 2 * k); };
    const v = 255 * e((x + .5) / 128) * e((y + .5) / 128);
    d.data.set([v, v, v, 255], (y * 128 + x) * 4);
  }
  g.putImageData(d, 0, 0);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), map: new THREE.CanvasTexture(c),
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  return m;
};
const place = (m, p, at = [0, .5, 0]) => { m.position.set(...p); m.lookAt(...at); return m; };

function environment(renderer, dark) {
  const s = new THREE.Scene(), k = dark ? .16 : 1;
  const shell = new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { k: { value: k } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 d; uniform float k; void main(){ float y = normalize(d).y;
      float wall = mix(.42, .16, smoothstep(.0, .75, y));
      float ground = mix(.17, .10, smoothstep(.0, -.6, y));
      float v = mix(ground, wall, smoothstep(-.015, .05, y));
      gl_FragColor = vec4(vec3(v, v * 1.005, v * 1.015) * k, 1.); }` }));
  s.add(shell);
  s.add(place(box(9, 3.0, dark ? 1.5 : 6.4), [0, 8, 0], [0, 0, 0]));
  s.add(place(box(12, 2.2, dark ? .6 : 3.2), [0, 5.0, 8.5]), place(box(12, 2.2, dark ? .6 : 3.2), [0, 5.0, -8.5]));
  s.add(place(box(5, 2.2, dark ? .5 : 2.0), [-10, 4.0, 0]), place(box(5, 2.2, dark ? .5 : 2.0), [10, 4.0, 0]));
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .012, .1, 60).texture;
  p.dispose();
  return t;
}

function contactShadow() {
  const c = document.createElement('canvas');
  c.width = 768; c.height = 384;
  const g = c.getContext('2d'), d = g.createImageData(768, 384), X = 7, Z = 3.5;
  const soft = (v, a, w) => 1 / (1 + Math.exp((v - a) / w));
  for (let j = 0; j < 384; j++) for (let i = 0; i < 768; i++) {
    const x = (i / 767 - .5) * X - .15, z = Math.abs((j / 383 - .5) * Z);
    let a = .78 * soft(Math.abs(x), 2.12, .09) * soft(z, .72, .065) + .20 * soft(Math.abs(x), 2.35, .22) * soft(z, .98, .16);
    for (const w of [-1.365, 1.365]) a += .75 * Math.exp(-(((x + .15 - w) / .16) ** 2)) * soft(Math.abs(z - .74), .125, .018);
    d.data.set([0, 0, 0, 255 * Math.min(.93, a)], (j * 768 + i) * 4);
  }
  g.putImageData(d, 0, 0);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(X, Z), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = .002;
  return m;
}

export function makeStudio(renderer, scene) {
  const day = environment(renderer, false), dim = environment(renderer, true);
  const room = new THREE.Group();
  const uniforms = { floorC: { value: new THREE.Color() }, wallC: { value: new THREE.Color() }, topC: { value: new THREE.Color() } };
  // Floor and wall in one round shell: the colour depends on the direction only, so no edge is visible.
  const shell = new THREE.Mesh(new THREE.SphereGeometry(30, 64, 40), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: 'varying vec3 w; void main(){ w = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w,1.); }',
    fragmentShader: `varying vec3 w; uniform vec3 floorC, wallC, topC;
      void main(){ vec3 d = normalize(w - cameraPosition); float t = d.y;
        vec3 c = mix(wallC, topC, smoothstep(.02, .55, t));
        float r = t < -.001 ? length((cameraPosition - d * (cameraPosition.y / t)).xz) : 99.;
        c = mix(floorC, c, smoothstep(4., 13., r));
        gl_FragColor = vec4(c, 1.); 
        #include <colorspace_fragment>
      }` }));
  shell.renderOrder = -10;
  shell.frustumCulled = false;
  room.add(shell);
  const shadow = contactShadow();
  shadow.renderOrder = -5;
  room.add(shadow);
  scene.add(room);
  const sun = new THREE.DirectionalLight(0xffffff, .9);
  sun.position.set(-2.5, 7, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 2.4, bottom: -2.4, near: 2, far: 13 });
  sun.shadow.normalBias = .012;
  sun.shadow.radius = 5;
  scene.add(sun);
  const beams = [-.6, .6].map(z => {
    const l = new THREE.SpotLight(0xe8f0ff, 0, 14, .5, .8, 1.4);
    l.position.set(-2.3, .62, z);
    l.target.position.set(-8, -.1, z * 1.3);
    scene.add(l, l.target);
    return l;
  });
  const night = on => {
    scene.environment = on ? dim : day;
    renderer.toneMappingExposure = on ? 1.9 : 1.0;
    sun.intensity = on ? .15 : .9;
    uniforms.floorC.value.set(on ? 0x181a1d : 0xb4b6b7);
    uniforms.wallC.value.set(on ? 0x24282d : 0xe3e5e6);
    uniforms.topC.value.set(on ? 0x0c0e10 : 0xc9cccf);
  };
  night(false);
  return { room, night, lights: (on, dark) => beams.forEach(b => { b.intensity = on && dark ? 30 : 0; }), still: () => { sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true; } };
}
