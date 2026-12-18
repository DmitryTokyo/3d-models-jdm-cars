import * as THREE from 'three';

// Iteration 6 tire. It keeps the measured section of iteration 5 (bead at RIM_R, tread at
// TIRE_R, the same squash at the ground and the outer sidewall at z .855), so the flat views
// still lie on the side photo and the rim still sits in the bead. On that section it adds
// real relief: four circumferential grooves between five ribs, lateral cuts and shoulder
// blocks that spill over the shoulder, a rim protector rib, sidewall bulge at the contact
// patch, raised sidewall lettering, mould rings and a grain bump.

const TAU = Math.PI * 2;
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const sm = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
const wrap = v => v - Math.round(v);
const band = (d, h, e) => 1 - sm((Math.abs(d) - (h - e)) / e);

const U_S = 0.80;              // sidewall share of the section, from the bead to the shoulder
const PITCHES = 56;            // tread pattern repeats around the tire
const ANG = 1080;              // angular steps around the tire
const GE = 0.018;              // wall bevel of a circumferential groove, in w
const RIM_RIB = 0.0046;        // rim protector rib, meters above the sidewall bow
const CONTACT_BULGE = 0.0065;  // sidewall bulge at the bottom, meters
const GROOVE_SHADE = 0.58;     // how much darker the groove floors are than the blocks

// Tread layout across the width w = z / Z_T: four grooves between five ribs.
const GROOVES = [[0.63, 0.745], [0.245, 0.35], [-0.35, -0.245], [-0.745, -0.63]];   // [lo, hi]
const SHOULDER_Q = [0.14, 0.30, 0.47, 0.64, 0.79, 0.90, 1];
const SIDE_US = [0, .03, .06, .09, .112, .128, .142, .155, .169, .186, .21, .245, .285, .33,
  .375, .42, .465, .51, .555, .60, .64, .675, .705, .73, .75, .766, .78, .791, .80];

function circCut(w) {
  for (const [lo, hi] of GROOVES) {
    if (w > lo && w < hi) return Math.min(sm((w - lo) / GE), sm((hi - w) / GE));
  }
  return 0;
}

// Every cut is a share from 0 (block surface) to 1 (full groove depth). The pattern is
// turned half a pitch between the two shoulders, so it has 180 degree symmetry.
function lateralCut(p, w) {
  if (w <= -0.745) {                       // shoulder blocks, outer side
    return band(wrap(p + 0.26 * (w + 0.745) / 0.255 - 0.25), 0.115, 0.03);
  }
  if (w >= 0.745) {                        // shoulder blocks, inner side
    return band(wrap(p - 0.26 * (w - 0.745) / 0.255 - 0.75), 0.115, 0.03);
  }
  if (w <= -0.35 && w >= -0.63) {          // rib beside the outer shoulder
    return 0.92 * band(wrap(p + 0.20 * (w + 0.63) / 0.28 - 0.75), 0.062, 0.035);
  }
  if (w >= 0.35 && w <= 0.63) {            // rib beside the inner shoulder
    return 0.92 * band(wrap(p - 0.20 * (w - 0.35) / 0.28 - 0.25), 0.062, 0.035);
  }
  if (w > -0.245 && w < -0.11) {           // short notches in the centre rib
    return 0.72 * band(wrap(p + 0.12 * (w + 0.245) / 0.135 - 0.25), 0.038, 0.022);
  }
  if (w < 0.245 && w > 0.11) {
    return 0.72 * band(wrap(p - 0.12 * (w - 0.245) / 0.135 - 0.75), 0.038, 0.022);
  }
  return 0;
}

// Lateral shoulder grooves continue over the shoulder, narrowing and fading out towards the
// sidewall, as the blocks in photos/wheels/cresta-wheel-4.png do.
function shoulderCut(p, side, q) {
  const we = side * (1 + 0.28 * (1 - q));
  const d = side > 0
    ? wrap(p - 0.26 * (we - 0.745) / 0.255 - 0.75)
    : wrap(p + 0.26 * (we + 0.745) / 0.255 - 0.25);
  const h = 0.115 * (0.55 + 0.45 * q), e = 0.03 * (0.6 + 0.4 * q);
  return sm(q) * band(d, h, e);
}

// Columns across the flat tread in descending w, with extra columns on the groove walls.
function treadColumns() {
  const ws = [];
  const add = w => { if (w < 1 - 1e-9 && w > -1 + 1e-9) ws.push(w); };
  const rib = (hi, lo, n) => {
    for (let k = 1; k <= n; k++) add(hi + (lo - hi) * k / (n + 1));
    add(lo);
  };
  const groove = (hi, lo) => {
    add(hi - 0.4 * GE); add(hi - GE); add(lo + GE); add(lo + 0.4 * GE); add(lo);
  };
  rib(1, 0.745, 5);
  groove(0.745, 0.63);
  rib(0.63, 0.35, 6);
  groove(0.35, 0.245);
  rib(0.245, -0.245, 9);
  groove(-0.245, -0.35);
  rib(-0.35, -0.63, 6);
  groove(-0.63, -0.745);
  rib(-0.745, -1, 5);
  return ws;
}

function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sidewall markings as in the wheel photos: raised brand and model names, size and load
// text in two bands, thin mould rings and bead knurling. One strip 4096 x 512 wraps once
// around the wheel: x is the angle, y is the sidewall from bead (V 0) to shoulder (V 1).
const SIDEWALL_TEXTS = [
  ['TOYO', 0.72, 0.535, 118, 900],
  ['TOYO', 0.22, 0.535, 118, 900],
  ['PROXES', 0.635, 0.532, 58, 900],
  ['PROXES', 0.105, 0.532, 58, 900],
  ['RADIAL TUBELESS', 0.36, 0.706, 46, 700],
  ['205/55R16 91V', 0.525, 0.706, 48, 800],
  ['MADE IN JAPAN', 0.06, 0.706, 46, 700],
  ['TREADWEAR 280 TRACTION A', 0.76, 0.706, 44, 700],
  ['TEMPERATURE A', 0.93, 0.706, 44, 700],
  ['MAX PRESS 350 kPa', 0.055, 0.335, 42, 700],
  ['TOYO TIRE & RUBBER CO.', 0.27, 0.335, 42, 700],
  ['STEEL BELTED RADIAL', 0.47, 0.335, 42, 700],
  ['DOT XXXX 0124', 0.65, 0.335, 42, 700],
  ['TUBELESS', 0.80, 0.335, 42, 700],
];

function drawSidewall(ctx, W, H, bump) {
  const raised = bump ? 'rgb(240,240,240)' : 'rgb(220,222,224)';
  const line = bump ? 'rgb(200,200,200)' : 'rgb(212,214,216)';
  const cut = bump ? 'rgb(58,58,58)' : 'rgb(182,184,186)';
  const knurl = bump ? 'rgb(205,205,205)' : 'rgb(212,214,216)';
  const yOf = v => H * (1 - v);
  const ring = (v, px, style) => {
    ctx.fillStyle = style;
    ctx.fillRect(0, Math.round(yOf(v) - px / 2), W, px);
  };
  ring(0.250, 4, line); ring(0.259, 2, cut);              // mould rings just above the rim rib
  ring(0.636, 4, line); ring(0.645, 2, cut);              // between the brand and upper text
  ring(0.775, 4, line); ring(0.783, 2, cut); ring(0.796, 3, line);   // under the shoulder
  ctx.fillStyle = knurl;                                    // bead knurling
  for (let row = 0; row < 3; row++) {
    const v = 0.062 + row * 0.024, h = 9 - row, y = Math.round(yOf(v) - h / 2);
    for (let x = row % 2 ? 5 : 0; x < W; x += 11) ctx.fillRect(x, y, 5, h);
  }
  const SX = 0.3925;      // the strip is 2.5 times denser across than around: keep glyph aspect
  for (const [str, u, v, cap, weight] of SIDEWALL_TEXTS) {
    const size = cap / 0.716;
    ctx.save();
    ctx.translate(u * W, yOf(v));
    ctx.scale(SX, 1);
    ctx.font = `${weight} ${size}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = raised;
    ctx.fillText(str, 0, 0);
    ctx.restore();
  }
}

function sidewallCanvases() {
  const W = 4096, H = 512;
  const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const colorCv = make(), bumpCv = make();
  for (const [cv, bump] of [[colorCv, false], [bumpCv, true]]) {
    const ctx = cv.getContext('2d');
    const base = bump ? 92 : 196, amp = bump ? 18 : 8;
    const img = ctx.createImageData(W, H), d = img.data, rnd = mulberry(bump ? 7 : 11);
    for (let k = 0; k < d.length; k += 4) {
      const g = base + (rnd() - 0.5) * amp;
      d[k] = g; d[k + 1] = g; d[k + 2] = g; d[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    drawSidewall(ctx, W, H, bump);
  }
  return { colorCv, bumpCv };
}

// Tiling grain for the tread: rubber speckle plus soft dust and scuff patches.
function grainCanvases() {
  const S = 512;
  const make = () => { const c = document.createElement('canvas'); c.width = S; c.height = S; return c; };
  const colorCv = make(), bumpCv = make();
  for (const [cv, bump] of [[colorCv, false], [bumpCv, true]]) {
    const ctx = cv.getContext('2d');
    const base = bump ? 122 : 188, amp = bump ? 34 : 22;
    const img = ctx.createImageData(S, S), d = img.data, rnd = mulberry(bump ? 31 : 37);
    for (let k = 0; k < d.length; k += 4) {
      const g = base + (rnd() - 0.5) * amp;
      d[k] = g; d[k + 1] = g; d[k + 2] = g; d[k + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const rnd2 = mulberry(bump ? 5 : 9);
    for (let n = 0; n < (bump ? 30 : 80); n++) {
      const x = rnd2() * S, y = rnd2() * S, r = 8 + rnd2() * 34;
      const light = rnd2() > (bump ? 0.5 : 0.3), alpha = bump ? 0.10 : 0.07;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        const rgb = light ? '255,255,255' : '0,0,0';
        g.addColorStop(0, `rgba(${rgb},${alpha})`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r);
      }
    }
  }
  return { colorCv, bumpCv };
}

function canvasTexture(canvas, { srgb = false, anisotropy = 8, repeat = null, wrapT = false } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = anisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  if (repeat) {
    texture.wrapT = wrapT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    texture.repeat.set(...repeat);
  }
  return texture;
}

export function buildRealisticTire({ rimRadius, tireRadius, width, squash, beadInset = 0.008, zTread = 0.09, grooveDepth = 0.0076, anisotropy = 8 }) {
  const RB = rimRadius, RO = tireRadius, SPAN = RO - RB, HALF = width / 2, ZT = zTread, D = grooveDepth;

  // Sidewall bow from the bead to the widest point, with the rim protector rib on top.
  const sideZ = u => HALF - beadInset * ((u - 0.4) / 0.4) ** 2 + RIM_RIB * Math.exp(-(((u - 0.145) / 0.03) ** 2));
  const RS = RB + SPAN * U_S, ZS = sideZ(U_S);
  const slope = -2 * beadInset * (U_S - 0.4) / (0.16 * SPAN);   // dz/dr where the shoulder takes over
  const P0 = [RS, ZS], P1 = [RS + 0.009, ZS + slope * 0.009], P2 = [RO, ZT + 0.007], P3 = [RO, ZT];
  const shoulderAt = q => {
    const s = 1 - q;
    const b0 = s ** 3, b1 = 3 * s * s * q, b2 = 3 * s * q * q, b3 = q ** 3;
    return [b0 * P0[0] + b1 * P1[0] + b2 * P2[0] + b3 * P3[0], b0 * P0[1] + b1 * P1[1] + b2 * P2[1] + b3 * P3[1]];
  };

  // Cross-section columns in loop order: +z bead up the sidewall, over the shoulder, across
  // the tread, down the other shoulder and sidewall, then back along the inner bead seat.
  // b is the band coordinate for the tread material: -1.24..1.24, |b| <= 1 is the flat tread.
  const bandV = b => (b + 1.24) / 2.48;
  const cols = [];
  for (const u of SIDE_US) cols.push({ zone: 'side', side: 1, u, r: RB + SPAN * u, z: sideZ(u), v: u / U_S });
  for (const q of SHOULDER_Q) {
    const [r, z] = shoulderAt(q);
    cols.push({ zone: 'sh', side: 1, q, r, z, v: bandV(1 + 0.24 * (1 - q)) });
  }
  for (const w of treadColumns()) cols.push({ zone: 'tread', w, r: RO, z: w * ZT, v: bandV(w) });
  for (const q of [...SHOULDER_Q].reverse()) {
    const [r, z] = shoulderAt(q);
    cols.push({ zone: 'sh', side: -1, q, r, z: -z, v: bandV(-(1 + 0.24 * (1 - q))) });
  }
  for (const u of [...SIDE_US].reverse()) cols.push({ zone: 'side', side: -1, u, r: RB + SPAN * u, z: -sideZ(u), v: u / U_S });
  for (const z of [-0.05, 0, 0.05]) cols.push({ zone: 'bead', side: 0, u: 0, r: RB - 0.004, z, v: 0 });

  const M = cols.length, nSide = SIDE_US.length, nSh = SHOULDER_Q.length;
  const treadJ0 = nSide - 1;
  const sideBJ0 = nSide + 2 * nSh + (M - 2 * nSide - 2 * nSh - 3) - 1;

  const positions = new Float32Array((ANG + 1) * M * 3);
  const uvs = new Float32Array((ANG + 1) * M * 2);
  const colors = new Float32Array((ANG + 1) * M * 3);
  for (let i = 0; i <= ANG; i++) {
    const ii = i % ANG;
    const th = ii / ANG * TAU, cos = Math.cos(th), sin = Math.sin(th);
    const p = ii / ANG * PITCHES + 0.5;
    const down = Math.max(0, sin);
    const flatBase = squash * down ** 10, bulgeBase = CONTACT_BULGE * down ** 6;
    for (let j = 0; j < M; j++) {
      const cc = cols[j];
      let r = cc.r, z = cc.z, cut = 0;
      if (cc.zone === 'tread') {
        cut = Math.max(circCut(cc.w), lateralCut(p, cc.w));
        r -= D * cut;
      } else if (cc.zone === 'sh') {
        cut = shoulderCut(p, cc.side, cc.q);
        r -= D * cut;
      }
      const u = clamp01((cc.r - RB) / SPAN);
      r -= flatBase * u * u;                       // the tread flattens at the ground, the bead stays round
      if (cc.side) {
        const t = clamp01((u - 0.05) / 0.95);
        z += cc.side * bulgeBase * Math.sin(Math.PI * t) ** 1.3;   // the sidewall bulges out at the contact patch
      }
      const k = i * M + j;
      positions[k * 3] = r * cos; positions[k * 3 + 1] = -r * sin; positions[k * 3 + 2] = z;
      // The -z sidewall gets the mirrored angle so its lettering reads the right way round.
      const uu = cc.zone === 'side' && cc.side < 0 ? 1 - i / ANG : i / ANG;
      uvs[k * 2] = uu; uvs[k * 2 + 1] = cc.v;
      const shade = cc.zone === 'tread' || cc.zone === 'sh' ? 1 - GROOVE_SHADE * cut : 1;
      colors[k * 3] = colors[k * 3 + 1] = colors[k * 3 + 2] = shade;
    }
  }

  // Triangles in column-pair order so each material region is one contiguous index group.
  // The last pair (column M-1 back to column 0) wraps across the column index, not into the
  // next angular row: an index past the last vertex makes WebGL drop the whole group.
  const index = [];
  const emit = (j0, j1) => {
    for (let i = 0; i < ANG; i++) {
      const row = i * M, next = (i + 1) * M;
      for (let j = j0; j <= j1; j++) {
        const k = (j + 1) % M;
        const a = row + j, b = row + k, c = next + j, d = next + k;
        index.push(a, c, b, b, c, d);
      }
    }
  };
  emit(0, nSide - 2);
  const g0 = index.length;
  emit(treadJ0, sideBJ0 - 1);
  const g1 = index.length;
  emit(sideBJ0, M - 1);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.addGroup(0, g0, 0);
  geometry.addGroup(g0, g1 - g0, 1);
  geometry.addGroup(g1, index.length - g1, 0);
  geometry.computeVertexNormals();
  // The first and last angular columns share a place but not a vertex (their u differs by
  // one), so their normals are averaged to keep the seam from showing.
  const nrm = geometry.attributes.normal;
  for (let j = 0; j < M; j++) {
    const k0 = j, k1 = ANG * M + j;
    const x = nrm.getX(k0) + nrm.getX(k1), y = nrm.getY(k0) + nrm.getY(k1), z = nrm.getZ(k0) + nrm.getZ(k1);
    const len = Math.hypot(x, y, z) || 1;
    nrm.setXYZ(k0, x / len, y / len, z / len);
    nrm.setXYZ(k1, x / len, y / len, z / len);
  }

  const side = sidewallCanvases(), grain = grainCanvases();
  const sidewallMaterial = new THREE.MeshStandardMaterial({
    color: 0x1b1d21,
    map: canvasTexture(side.colorCv, { srgb: true, anisotropy }),
    bumpMap: canvasTexture(side.bumpCv, { anisotropy }),
    bumpScale: 0.7,
    roughness: 0.5, metalness: 0, vertexColors: true, envMapIntensity: 1.25,
  });
  const treadMaterial = new THREE.MeshStandardMaterial({
    color: 0x292b2e,
    map: canvasTexture(grain.colorCv, { srgb: true, anisotropy, repeat: [9, 2], wrapT: true }),
    bumpMap: canvasTexture(grain.bumpCv, { anisotropy, repeat: [9, 2], wrapT: true }),
    bumpScale: 0.4,
    roughness: 0.88, metalness: 0, vertexColors: true, envMapIntensity: 0.6,
  });
  return { geometry, sidewallMaterial, treadMaterial };
}
