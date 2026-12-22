import * as THREE from 'three';

export const PAINTS = [
  { name: 'Серебристый', chip: 'linear-gradient(150deg,#f4f5f6,#a9afb5)', color: 0xb4b9be, metalness: .55, roughness: .30 },
  { name: 'Тёмно-синяя мика', chip: 'linear-gradient(150deg,#4d6b80,#0d2230)', color: 0x0e2b3a, metalness: .55, roughness: .28 },
  { name: 'Белый', chip: 'linear-gradient(150deg,#ffffff,#dcdedf)', color: 0xe9eaea, metalness: 0, roughness: .32 },
  { name: 'Чёрный', chip: 'linear-gradient(150deg,#565b60,#08090a)', color: 0x07080a, metalness: .3, roughness: .24 },
];

export function makeMaterials() {
  const std = o => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  const phy = o => new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, ...o });
  const clear = (color, opacity, order, more = {}) => { const m = phy({ color, transparent: true, opacity, roughness: .04, metalness: 0, depthWrite: false, forceSinglePass: true, side: THREE.FrontSide, ...more }); m.userData.order = order; return m; };
  // Faces that turn away from the side of the car get darker: the ridges and the window shoulders of the wheel
  // stay readable, as the real ones do in their own shade.
  const shaded = m => { m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFacing;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacing = abs(normal.z);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFacing;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.12, 1., smoothstep(.2, .99, vFacing));');
  }; return m; };
  const paint = phy({ clearcoat: 1, clearcoatRoughness: .035 });
  const list = {
    paint,
    gap: std({ color: 0x050607, roughness: .9, envMapIntensity: .25 }),
    black: std({ color: 0x0a0b0c, roughness: .62, envMapIntensity: .6 }),
    gloss: phy({ color: 0x08090a, roughness: .22, envMapIntensity: .9 }),
    dark: std({ color: 0x060708, roughness: .95, envMapIntensity: .2 }),
    sill: std({ color: 0x0e0f10, roughness: .7, envMapIntensity: .6 }),
    chrome: std({ color: 0xdfe3e6, metalness: 1, roughness: .12 }),
    satin: std({ color: 0xb6babd, metalness: 1, roughness: .32 }),
    wheel: shaded(phy({ color: 0xd0d2d3, metalness: .68, roughness: .27, clearcoat: .6, clearcoatRoughness: .1 })),
    disc: std({ color: 0x77797a, metalness: .9, roughness: .42 }),
    caliper: std({ color: 0x3b3d3f, metalness: .5, roughness: .6 }),
    rubber: std({ color: 0x131415, roughness: .82, envMapIntensity: .75 }),
    glass: clear(0x0b1110, .58, 3),
    glass_side: clear(0x0b1110, .62, 3),
    reflector: std({ color: 0xaeb9c6, metalness: 1, roughness: .13, emissive: 0x000000 }),
    bulb: phy({ color: 0x9aa3ab, metalness: .3, roughness: .08, emissive: 0x000000 }),
    lens: clear(0xdfe8ee, .2, 4),
    lens_rib: clear(0xf4f8fa, .34, 3, { roughness: .2 }),
    amber: phy({ color: 0xd8630c, roughness: .25, emissive: 0x5a1f00, emissiveIntensity: .6 }),
    fog_amber: phy({ color: 0x9c5a2a, roughness: .3, emissive: 0x2a1000, emissiveIntensity: .6 }),
    red: phy({ color: 0x8e0710, roughness: .12, clearcoat: 1, clearcoatRoughness: .03, emissive: 0x3a0004, emissiveIntensity: .55 }),
    red_dark: phy({ color: 0x45060b, roughness: .10, clearcoat: 1, clearcoatRoughness: .03, emissive: 0x120002, emissiveIntensity: .6 }),
    red_deep: phy({ color: 0x24060a, roughness: .2, clearcoat: 1, clearcoatRoughness: .03 }),
    tail_amber: phy({ color: 0xb8500f, roughness: .2, clearcoat: 1, clearcoatRoughness: .05, emissive: 0x401400, emissiveIntensity: .5 }),
    tail_white: phy({ color: 0x9b918e, roughness: .25, clearcoat: 1, clearcoatRoughness: .05 }),
    gold: std({ color: 0xd3a548, metalness: 1, roughness: .28 }),
    plate: std({ color: 0xe9ebea, roughness: .45 }),
    ink: std({ color: 0x17191b, roughness: .6 }),
    seat: std({ color: 0x2b2d30, roughness: .95, envMapIntensity: .6 }),
    dash: std({ color: 0x1c1d1f, roughness: .85, envMapIntensity: .6 }),
    letter: std({ color: 0xa59a98, metalness: .7, roughness: .35 }),
  };
  const glow = { reflector: [0xdfe9ff, 1.1], bulb: [0xffffff, 5], red: [0xff1408, 1.5], amber: [0x5a1f00, .6] };
  return {
    get(name) { return list[name] ?? (console.warn('no material', name), list.paint); },
    paint(i) { const { color, metalness, roughness } = PAINTS[i]; paint.color.set(color); Object.assign(paint, { metalness, roughness }); },
    lights(on) {
      for (const k in glow) {
        const m = list[k], base = m.userData.base ??= [m.emissive.getHex(), m.emissiveIntensity];
        const [c, p] = on ? glow[k] : base;
        m.emissive.set(c); m.emissiveIntensity = p;
      }
    },
  };
}
