import * as THREE from 'three';

// The nose is measured on the front photo cresta-6: columns fx and rows fy.
const HALF = 390;                                             // photo pixels from the centre to the side
const HEIGHT = [[278,.715],[338,.585],[437,.37],[515,.22]];    // row to metres, anchored on the side photo
// Side profile of the lower nose: height in metres to the column of cresta-9. Above it the
// profile continues the bonnet line of the body, so the two meet without a step.
const LOWER = [[.20,46],[.23,34],[.265,31],[.29,37],[.34,38],[.43,37],[.49,30],[.53,29],[.565,30],[.585,41],[.60,44],[.68,45]];
const ROUNDNESS = 2.8;                                        // corner shape seen from above
// From iteration 24 the lamps and the grille stand in a nearly flat front, as on the photos of the
// white car: the front is straight across the grille and rounds only near the corners. The bumper
// top is a short flat shelf that ends at the lower edge of the lamps, so the lamps stand on the
// bumper and do not hang over it.
const FLAT_ROUNDNESS = 4.2;
const FLAT_LOWER = [[.20,46],[.23,34],[.265,31],[.29,37],[.34,38],[.43,37],[.49,30],[.53,29],[.565,30],[.571,31],[.577,43],[.60,44],[.68,45]];

function smoothstep(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function lerp(table, v) {
  if (v <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [b, vb] = table[i], [a, va] = table[i - 1];
    if (v <= b) return va + (vb - va) * (v - a) / (b - a);
  }
  return table.at(-1)[1];
}

// The polyline of the photo has a crease at every point. Above the lamps it is blurred into
// one curve, so the bonnet rolls down to the lamps without a step; the lower parts keep their shape.
const BLUR = .02;
const PROFILE_STEP = .002;
function makeProfile(points, blurFrom = .58) {
  const rows = [];
  for (let y = 0; y <= 1; y += PROFILE_STEP) {
    let sum = 0, weight = 0;
    for (let d = -3 * BLUR; d <= 3 * BLUR; d += PROFILE_STEP) {
      const w = Math.exp(-(d * d) / (2 * BLUR * BLUR));
      sum += lerp(points, y + d) * w;
      weight += w;
    }
    const up = Math.min(1, Math.max(0, (y - blurFrom) / .08)), down = 1 - Math.min(1, Math.max(0, (y - .72) / .06));
    const k = up * up * (3 - 2 * up) * down * down * (3 - 2 * down);
    rows.push(lerp(points, y) + (sum / weight - lerp(points, y)) * k);
  }
  return y => {
    const t = Math.min(rows.length - 1.001, Math.max(0, y / PROFILE_STEP)), i = Math.floor(t);
    return rows[i] + (rows[i + 1] - rows[i]) * (t - i);
  };
}

// Openings of the bumper on the photo: fog lamp pocket and lip slot (left), central intake.
const POCKET = [[127,418],[276,421],[268,452],[240,465],[150,461],[130,448]];
const SLOT = [[148,485],[170,491],[258,492],[240,512],[176,512]];
const INTAKE = [[301,419],[699,419],[690,452],[668,470],[332,470],[310,452]];
// The same intake measured closer on cresta-6: straight top, outer ends that curve down and in.
const ROUND_LEFT = [[300,423],[301,430],[305,441],[310,451],[316,459],[323,465],[333,468]];
const INTAKE_ROUND = [[304,420], [696,420], ...ROUND_LEFT.map(([x, y]) => [1000 - x, y]), ...ROUND_LEFT.slice().reverse()];
const flipped = outline => outline.map(([x, y]) => [1000 - x, y]).reverse();

// Outline of the left headlight opening on the photo.
const LAMP = [[126,282],[160,279],[332,284],[323,340],[170,339],[128,336]];
// From iteration 20 the corner lamp wraps round onto the wing as on the side photo cresta-9 and on
// cresta-3: its side part reaches column 94 at the top and 85 at the bottom. Near the side the
// nose compresses many centimetres into a few columns of the front photo, so these are 110-114.
const LAMP_WIDE = [[110,282],[160,279],[332,284],[323,340],[170,339],[113.5,337]];

// Rounds corners of an outline. `corners` maps a point index to [share of the previous edge,
// share of the next edge]; each such corner becomes a quadratic curve between those two points.
function rounded(outline, corners) {
  return outline.flatMap((c, i) => {
    if (!corners[i]) return [c];
    const p = outline[(i + outline.length - 1) % outline.length], n = outline[(i + 1) % outline.length];
    const [tp, tn] = corners[i];
    const a = [c[0] + (p[0] - c[0]) * tp, c[1] + (p[1] - c[1]) * tp];
    const b = [c[0] + (n[0] - c[0]) * tn, c[1] + (n[1] - c[1]) * tn];
    return Array.from({ length: 9 }, (_, k) => {
      const t = k / 8, u = 1 - t;
      return [0, 1].map(j => u * u * a[j] + 2 * u * t * c[j] + t * t * b[j]);
    });
  });
}
// From iteration 21 the outer end of the corner lamp has soft round corners, as on the photo of
// the white car (RHD) and on the loose lamps. Near the side one column of the front photo is about
// a centimetre, so the curves take a few columns and about ten rows.
const LAMP_SOFT = rounded(LAMP_WIDE, { 0: [.2, .1], 5: [.12, .2] });
// The amber reflector inside the corner lamp: a large block at the outer end, nearly the full
// height of the lamp, with soft corners. It follows the outer edge of the lamp.
const AMBER = rounded([[111,287],[127.5,287],[127.5,332],[114.3,332]], { 0: [.2, .25], 1: [.2, .08], 2: [.08, .2], 3: [.25, .2] });

// Grille: a trapezoid, wider at the bottom. Its sides are also the inner edges of the lamps.
const GRILLE = [[333,284],[667,284],[676,330],[673,332],[662,335],[338,335],[327,332],[324,330]];

function inside(x, y, outline) {
  let odd = false;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) odd = !odd;
  });
  return odd;
}

function rowAt(y) {
  return lerp(HEIGHT.map(([row, height]) => [height, row]).reverse(), y);
}

// Drops the triangles of the shell that fall inside an outline.
function cutOpenings(geometry, outlines) {
  const { position } = geometry.attributes;
  const half = geometry.userData.half;
  const index = geometry.index.array;
  const kept = [];
  for (let i = 0; i < index.length; i += 3) {
    const corners = [index[i], index[i + 1], index[i + 2]];
    const y = corners.reduce((sum, c) => sum + position.getY(c), 0) / 3;
    const z = corners.reduce((sum, c) => sum + position.getZ(c), 0) / 3;
    const x = corners.reduce((sum, c) => sum + position.getX(c), 0) / 3;
    const fx = 500 + HALF * z / half(y, x);
    if (!outlines.some(outline => inside(fx, rowAt(y), outline))) kept.push(...corners);
  }
  geometry.setIndex(kept);
}

export function addFront({ scene, paint, toX, toY, halfWidth, section, topAt, pixel, join, photoGrille = false, photoIntake = false, photoLip = false, noSeamCords = false, wideCorner = false, amberInside = false, fogUnit = false, fogSpread = false, flatNose = false }) {
  const intake = photoIntake ? INTAKE_ROUND : INTAKE;
  const LAMP_AT = amberInside ? LAMP_SOFT : wideCorner ? LAMP_WIDE : LAMP;
  const { bottom, edge, crown } = section(join);
  const back = toX(join);
  const width = (y, x = back) => halfWidth(pixel(x), Math.min(y, edge));
  const upper = [];
  const lower = flatNose ? FLAT_LOWER : LOWER, roundness = flatNose ? FLAT_ROUNDNESS : ROUNDNESS;
  for (let px = 60; px < join; px += 1) if (topAt(px) > (upper.at(-1)?.[0] ?? lower.at(-1)[0] + .01)) upper.push([topAt(px), px]);
  // The blur starts above the lower edge of the lamps, so it does not round the shelf of the bumper.
  const profileAt = makeProfile([...lower, ...upper, [topAt(join), join], [topAt(join) + .05, join]], flatNose ? .6 : .58);
  const heightAt = fy => lerp(HEIGHT, fy);
  const shareAt = fx => (fx - 500) / HALF;

  // Point of the nose at side share s (-1..1) and height y, lifted off the surface.
  function nose(s, y, lift = 0) {
    const k = Math.min(1, Math.abs(s));
    // The body is crowned across; the nose keeps that crown on its top, so the bonnet
    // continues over the corners instead of ending in a flat step.
    const fall = crown * (1 - Math.sqrt(1 - k * k)) * smoothstep(.62, .76, y);
    const depth = back - toX(profileAt(y + fall));
    const x = back - depth * Math.pow(1 - k ** roundness, 1 / roundness);
    return new THREE.Vector3(x - lift * (1 - k ** 6 * .6), y, s * (width(y, x) + lift * k ** 4));
  }

  const material = (color, roughness, metalness = 0, extra = {}) =>
    new THREE.MeshPhysicalMaterial({ color, roughness, metalness, side: THREE.DoubleSide, ...extra });
  const black = material(0x050607, .5);
  const chrome = material(0xdfe4ea, .14, 1);
  const darkChrome = material(0x4a5056, .3, 1);
  const amber = material(0xc9771c, .12, .4, { emissive: 0x2a1600 });
  const marker = material(0xc2461f, .12, .4, { emissive: 0x2a0800 });
  const gold = material(0xd8b45a, .25, 1);

  function surface(point, mat, nu, nv) {
    const geometry = new THREE.PlaneGeometry(1, 1, nu, nv);
    const { position, uv } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const p = point(uv.getX(i), uv.getY(i));
      position.setXYZ(i, p.x, p.y, p.z);
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, mat);
    scene.add(mesh);
    return mesh;
  }

  // The nose wins the depth test over the small overlap with the body. A clone keeps its
  // polygon offset apart from the body; since iteration 50 it also keeps the paint shader hook.
  const nosePaint = paint.clone();
  nosePaint.polygonOffset = true;
  nosePaint.polygonOffsetFactor = -2;
  nosePaint.polygonOffsetUnits = -2;
  if (paint.userData.pearlPaint) {
    nosePaint.onBeforeCompile = paint.onBeforeCompile;
    nosePaint.customProgramCacheKey = paint.customProgramCacheKey;
    nosePaint.userData.paintClone = true;
  }

  // Painted shell. It ends in the same crowned ring as the body.
  const topAtShare = s => edge + crown * Math.sqrt(Math.max(0, 1 - s * s));
  const share = u => Math.sin((u - .5) * Math.PI);            // dense near the corners
  // Bottom edge of the lip on cresta-6: under the side slots it hangs about 4 px lower than in the
  // middle. Past the inner end of each slot it curves up to the straight middle part, and at the
  // outer end it rolls up into the side of the body.
  const LIP_DROP = .013;
  const bottomAtShare = s => {
    if (!photoLip) return bottom;
    const d = Math.abs(s) * HALF;                              // photo pixels from the centre
    return bottom - LIP_DROP * smoothstep(218, 240, d) * (1 - smoothstep(362, 388, d));
  };
  const shell = surface((u, v) => {
    const s = share(u), low = bottomAtShare(s);
    return nose(s, low + (topAtShare(s) - low) * v);
  }, nosePaint, 260, flatNose ? 320 : 150);   // the shelf under the lamps needs fine rows
  shell.geometry.userData.half = width;
  cutOpenings(shell.geometry, [LAMP_AT, flipped(LAMP_AT), POCKET, flipped(POCKET), SLOT, flipped(SLOT), intake, ...photoGrille ? [GRILLE] : []]);
  // The bottom strip climbs from the lip edge back to the floor of the body, so no step shows.
  const strips = [[bottomAtShare, () => bottom], [topAtShare, topAtShare]].map(([front, rear]) => surface((u, v) => {
    const s = share(u), p = nose(s, front(s));
    return p.set(p.x + (back - p.x) * v, p.y + (rear(s) - p.y) * v, p.z);
  }, nosePaint, 260, 4));

  // Filled outline in photo pixels, wrapped onto the nose.
  function patch(outline, mat, lift, uvOf, nu = 60) {
    const xs = outline.map(p => p[0]);
    const from = Math.min(...xs) + .05, to = Math.max(...xs) - .05;
    const photo = [];
    const mesh = surface((u, v) => {
      const fx = from + (to - from) * u;
      const hits = [];
      outline.forEach(([ax, ay], i) => {
        const [bx, by] = outline[(i + 1) % outline.length];
        if (ax !== bx && fx >= Math.min(ax, bx) && fx <= Math.max(ax, bx)) hits.push(ay + (by - ay) * (fx - ax) / (bx - ax));
      });
      const low = Math.max(...hits), high = Math.min(...hits);
      const fy = low + (high - low) * v;
      photo.push([fx, fy]);
      return nose(shareAt(fx), heightAt(fy), lift);
    }, mat, nu, 10);
    if (uvOf) photo.forEach(([fx, fy], i) => mesh.geometry.attributes.uv.setXY(i, ...uvOf(fx, fy)));
    return mesh;
  }

  // Raised bead along a line in photo pixels.
  function bead(points, mat, radius, lift, closed = false) {
    const all = closed ? [...points, points[0]] : points;
    const vectors = [];
    for (let i = 1; i < all.length; i++) {
      const [ax, ay] = all[i - 1], [bx, by] = all[i];
      for (let n = i === 1 ? 0 : 1; n <= 24; n++) {
        const t = n / 24;
        vectors.push(nose(shareAt(ax + (bx - ax) * t), heightAt(ay + (by - ay) * t), lift));
      }
    }
    const path = new THREE.CurvePath();
    for (let i = 1; i < vectors.length; i++) path.add(new THREE.LineCurve3(vectors[i - 1], vectors[i]));
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(path, vectors.length * 2, radius, 8), mat));
  }

  // Amber lens with small pyramid facets, as on the loose lamps: each diamond is lit on the upper
  // left and dark on the lower right. The texture repeats once per facet.
  function diamonds() {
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
    // One diamond centred in the tile and quarter diamonds in its corners.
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

  // Ribbed clear glass: mostly transparent, with light vertical flutes.
  // From iteration 21 the ribs are denser and in more contrast, as on the close photos: they blur
  // everything behind the glass.
  function glassTexture(strong = false) {
    const [pitch, light, dark] = strong ? [2, .5, .38] : [2.6, .3, .2];
    const canvas = document.createElement('canvas');
    canvas.width = 206 * 6;
    canvas.height = 62 * 6;
    const g = canvas.getContext('2d');
    g.scale(6, 6);
    g.fillStyle = 'rgba(238,243,248,.22)';
    g.fillRect(0, 0, 206, 62);
    for (let x = 1; x < 206; x += pitch) {
      g.fillStyle = `rgba(255,255,255,${light})`;
      g.fillRect(x, 0, pitch * .23, 62);
      g.fillStyle = `rgba(40,55,75,${dark})`;
      g.fillRect(x + pitch * .35, 0, pitch * .23, 62);
    }
    g.fillStyle = 'rgba(255,255,255,.3)';
    for (const y of [15, 45]) g.fillRect(0, y, 206, .7);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }
  const glass = material(0xffffff, .04, 0,
    { map: glassTexture(amberInside), transparent: true, opacity: .97, clearcoat: 1, depthWrite: false });
  // From iteration 21 the inside of the lamps is a muted grey, not bright chrome.
  const housing = amberInside ? material(0x8c9298, .42, .85) : material(0xb9c1ca, .28, 1);
  const chromeBlue = material(0xffffff, .24, .95, { vertexColors: true });
  const silver = material(0xc9d1d9, .26, 1);
  const reflector = amberInside ? material(0xa3a9af, .36, .9) : silver;
  const squareUnit = material(0xb4b9be, .5, .7);
  const DEPTH = .11;

  // A concave reflector between two columns: flat rim, deep middle.
  // `shape(a, b)` gives the depth share at a and b from -1 to 1; by default a wide trough.
  function bowl(flip, x0, x1, mat, tints, shape = (a, b) => Math.sqrt((1 - a ** 4) * (1 - b * b))) {
    const colours = [];
    const mesh = surface((u, v) => {
      const a = u * 2 - 1, b = v * 2 - 1;
      const column = x0 + (x1 - x0) * u;
      const lift = -.025 - (DEPTH - .03) * shape(a, b);
      if (tints) {
        const blue = Math.max(...tints.map(c => Math.exp(-(((column - c) / 19) ** 4)))) * Math.exp(-(b ** 6));
        const colour = new THREE.Color(0xcdd4dc).lerp(new THREE.Color(0x39589a), blue);
        colours.push(colour.r, colour.g, colour.b);
      }
      return nose(shareAt(flip(column)), heightAt(336 - 50 * v), lift);
    }, mat, 90, 24);
    if (tints) mesh.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  }

  function lamp(mirrored) {
    const flip = x => mirrored ? 1000 - x : x;
    const outline = LAMP_AT.map(([x, y]) => [flip(x), y]);
    const outer = Math.min(...LAMP_AT.map(([x]) => x));
    const ordered = mirrored ? outline.slice().reverse() : outline;
    // Housing: back wall and side walls down to it.
    patch(ordered, housing, -DEPTH, undefined, 200);
    LAMP_AT.forEach(([ax, ay], i) => {
      const [bx, by] = LAMP_AT[(i + 1) % LAMP_AT.length];
      surface((u, v) => nose(shareAt(flip(ax + (bx - ax) * u)), heightAt(ay + (by - ay) * u), -DEPTH * v), housing, 40, 4);
    });

    // The corner lamp is a separate unit. The main lamp has one chrome reflector;
    // the blue lies deep in it and fades into the chrome.
    bowl(flip, outer + 4, 168, reflector);
    // From iteration 21 the main reflector is plain chrome without the blue, as on the photos of the
    // black and the white car; the ribs of the glass stay.
    if (amberInside) {
      // As on the close photos: the outer two thirds hold the headlamp reflector, a long trough with
      // a flat top. Only its lower outer corner and its outer side curve, so the glass shows an
      // arc there; towards the grille the bottom flattens out into the square unit, so there is
      // no arc on that side and no edge on top. The square unit is shallow and a little lighter.
      const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
      bowl(flip, 173, 280, reflector, undefined, (a, b) => {
        const ox = Math.max(0, -a - .1) / .9, oy = Math.max(0, -b - .2) / .8;
        const curve = Math.sqrt(Math.max(0, 1 - ox * ox - oy * oy));
        const top = Math.sqrt(Math.max(0, 1 - (Math.max(0, b - .85) / .15) ** 2));
        return curve * top * (1 - .55 * smooth(-.2, 1, a));
      });
      bowl(flip, 280, 328, squareUnit, undefined, (a, b) => .45 * Math.sqrt((1 - Math.max(0, a) ** 8) * (1 - b ** 8)));
    } else bowl(flip, 173, 328, chromeBlue, [199, 256]);

    patch(ordered, glass, .004, (fx, fy) => [(flip(fx) - outer) / (332 - outer), 1 - (fy - 279) / 62], 200);
    if (amberInside) {
      // From iteration 21 the corner lamp has a clear lens, as on cresta-3, -6, -9 and the photo of
      // the white car. The amber is a large reflector inside, under the clear ribbed glass, at the
      // outer end of the lamp. It sits on the bend of the corner, so straight from the front or
      // from the side it shows as a narrow strip and at three quarters as a large block.
      const turn = material(0xffffff, .25, 0, { map: diamonds(), emissive: 0x9a3000, emissiveMap: diamonds() });
      const block = patch(AMBER.map(([x, y]) => [flip(x), y]), turn, -.018, undefined, 60);
      // Diamond facets of a constant size in metres: u runs along the surface round the corner.
      const { position, uv } = block.geometry.attributes;
      for (let i = 0; i < position.count; i++) uv.setXY(i, (Math.abs(position.getZ(i)) + position.getX(i)) / .011, position.getY(i) / .011);
    } else {
      const side = [[127,295],[143,305],[143,320],[129,332]];
      patch(side.map(([x, y]) => [flip(x), y]), marker, .007);
      // On the wing the amber reflector is a slanted stripe at the rear of the corner lamp.
      if (wideCorner) patch([[111,286],[115,286],[120,321],[116.5,321]].map(([x, y]) => [flip(x), y]), marker, .006, undefined, 30);
    }
    bead([[flip(169),280],[flip(171),339]], silver, .002, .006);
    bead(ordered, darkChrome, .0025, .006, true);
  }

  const mirror = points => points.map(([x, y]) => [1000 - x, y]).reverse();
  lamp(false);
  lamp(true);

  const grille = GRILLE;
  const sideAt = fy => 337 - (fy - 284) * 9 / 46;            // left inner edge of the frame at a row
  if (photoGrille) {
    // Measured on cresta-6: five flat slats of matte grey plastic, 4 px high, every 8.5 px.
    // Behind them a deep black recess. Three thin posts in each half lean towards the centre
    // at the bottom. A black plaque under the badge spans the full height; the slats end at it.
    const RECESS = -.018;
    const slat = material(0x34373b, .6);
    const hole = material(0x000000, 1);                        // no highlight: the recess reads as a hole
    patch(grille, hole, RECESS);
    grille.forEach(([ax, ay], i) => {
      const [bx, by] = grille[(i + 1) % grille.length];
      surface((u, v) => nose(shareAt(ax + (bx - ax) * u), heightAt(ay + (by - ay) * u), RECESS * v), hole, 40, 4);
    });
    for (const fy of [297.5, 306, 314.5, 323, 331.5]) {
      const top = fy - 2, low = fy + 2;
      for (const [from, to] of [[sideAt(fy), 488], [516, 1000 - sideAt(fy)]]) {
        patch([[from, top], [to, top], [to, low], [from, low]], slat, .004);
        // Top and bottom faces from the recess to the front: the top one catches the light.
        for (const edge of [top, low]) surface((u, v) => nose(shareAt(from + (to - from) * u), heightAt(edge), RECESS + (.004 - RECESS) * v), slat, 40, 2);
      }
    }
    for (const fx of [360.5, 407.5, 454.5]) {
      for (const x of [fx, 1000 - fx]) {
        const lean = x < 500 ? 9 : -9;
        bead([[x, 289], [x + lean, 335]], slat, .0017, -.004);
      }
    }
    bead(grille, chrome, .009, .012, true);
    const plaque = [[490,287],[514,287],[514,303],[511,324],[506,332],[498,332],[493,324],[490,303]];
    patch(plaque, material(0x141619, .45), .008);
    bead(plaque, darkChrome, .0025, .01, true);
    bead([[495,300],[502,317],[509,300]], gold, .006, .016);
  } else {
    patch(grille, black, .004);
    for (const fy of [294,303,312,321,330]) {
      const side = sideAt(fy);
      bead([[side,fy],[1000 - side,fy]], darkChrome, .0042, .01);
    }
    for (let fx = 362; fx < 660; fx += 27) bead([[fx,288],[fx,333]], black, .002, .008);
    bead(grille, chrome, .009, .012, true);
    patch([[490,292],[514,292],[513,314],[502,325],[491,314]], black, .02);
    bead([[490,292],[514,292],[513,314],[502,325],[491,314]], chrome, .004, .022, true);
    bead([[495,300],[502,317],[509,300]], gold, .006, .026);
  }

  // Bumper: seam under the lamps, lower intake with two bars, lip and plate.
  // The photo shows no black line under the lamps: the bumper meets the lamp with a fine gap.
  if (!noSeamCords) bead([[114,349],[200,348],[330,353],[672,353],[800,348],[886,349]], black, .004, .002);
  // A real hole: dark floor, side walls and a painted rounded rim.
  function opening(outline, depth, floor = black) {
    patch(outline, floor, -depth);
    outline.forEach(([ax, ay], i) => {
      const [bx, by] = outline[(i + 1) % outline.length];
      surface((u, v) => nose(shareAt(ax + (bx - ax) * u), heightAt(ay + (by - ay) * u), -depth * v), floor, 60, 6);
    });
    bead(outline, paint, .009, -.003, true);
  }

  opening(intake, .1, photoIntake ? material(0x000000, 1) : black);   // the photo shows no highlight inside
  if (photoIntake) {
    // One round bar across the middle and one thin post in each half, behind the bar. They are
    // plastic in the body colour: silver on cresta-6, black on a black car.
    bead([[311,445.5],[689,445.5]], paint, .0058, -.014);
    for (const fx of [382, 618]) bead([[fx,421],[fx,468]], paint, .0024, -.024);
  } else {
    for (const fy of [437,453]) bead([[312,fy],[688,fy]], darkChrome, .0065, -.022);
    for (const fx of [356,399,601,644]) bead([[fx,422],[fx,468]], darkChrome, .0035, -.035);
  }

  // From iteration 22 the bumper lamp fills its pocket, as on the loose lamps and the silver car:
  // clear ribbed glass over a white reflector, and an amber block with diamond facets under the
  // same glass at the outer end. The amber fades into the white with no edge between them.
  // The unit sits deeper in the bumper and lower than the headlamp, so all its parts are a little
  // darker than those of the headlamp; the glass itself is the same.
  const FOG = [[131,422],[272,424.5],[265,450],[239,461],[151,457],[133,446]];
  const FOG_DEPTH = .02;
  const fogGlass = material(0xaeb4ba, .05, 0, { map: glassTexture(true), transparent: true, opacity: .9, clearcoat: 1, depthWrite: false });
  const fogHousing = material(0x5a5f64, .5, .8);
  const fogReflector = material(0x858b91, .36, .9);
  const fogAmber = material(0xffffff, .3, 0, { map: diamonds(), emissive: 0x5a1c00, emissiveMap: diamonds(), vertexColors: true, transparent: true, depthWrite: false,
    opacity: .999 });   // below 1, so the photo switch in main.js keeps it transparent and the fade works
  const fogSmear = material(0xffffff, .4, 0, { vertexColors: true, transparent: true, depthWrite: false, opacity: .999, emissive: 0x3a1200 });
  // The layer fades out as the surface turns away from the camera.
  fogSmear.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
      'diffuseColor.a *= smoothstep(.25, 1., abs(dot(normal, normalize(vViewPosition))));\n#include <opaque_fragment>');
  };
  function fogLamp(flip) {
    const at = points => flip(points);
    // Lower edge of the lamp at a column: the cut corner at the outer end, the slant at the inner end.
    const lowAt = fx => fx < 151 ? 446 + (fx - 133) * 11 / 18 : fx < 239 ? 457 + (fx - 151) * 4 / 88 : 461 - (fx - 239) * 11 / 26;
    const col = fx => flip([[fx, 0]])[0][0];
    patch(at(FOG), fogHousing, -.075, undefined, 120);
    // A reflector trough under most of the glass, deepest in the middle, with a flat rim.
    surface((u, v) => {
      const fx = 150 + (262 - 150) * u, a = u * 2 - 1, b = v * 2 - 1;
      const top = 426, low = lowAt(fx) - 3;
      return nose(shareAt(col(fx)), heightAt(low + (top - low) * v), -.03 - .035 * Math.sqrt(Math.max(0, (1 - a ** 4) * (1 - b ** 4))));
    }, fogReflector, 60, 16);
    // A short rib inside the reflector holds the bulb shield.
    bead(at([[222,432],[222,452]]), fogHousing, .002, -.05);
    // Amber block at the outer end, just under the glass, as on the general photo cresta-1. It has
    // no edge towards the centre: it fades out over the reflector.
    const block = patch(at([[134,425.5],[204,426],[204,457],[151,454.5],[135,444.5]]), fogAmber, -.028, undefined, 60);
    const { position, uv } = block.geometry.attributes;
    const alpha = [], lo = Math.min(col(134), col(204)) + .05, hi = Math.max(col(134), col(204)) - .05;
    for (let i = 0; i < position.count; i++) {
      const fx = lo + (hi - lo) * uv.getX(i), x = Math.min(fx, 1000 - fx);
      alpha.push(1, 1, 1, 1 - smoothstep(158, 202, x));
      uv.setXY(i, (Math.abs(position.getZ(i)) + position.getX(i)) / .009, position.getY(i) / .009);
    }
    block.geometry.setAttribute('color', new THREE.Float32BufferAttribute(alpha, 4));
    if (fogSpread) {
      // From iteration 23: straight from the front the ribs of the glass smear the amber across the
      // lamp, and it fades out towards the inner end. From the side the amber stays at the corner.
      // A thin amber layer just behind the glass shows only where the lamp faces the camera.
      const smear = patch(at(FOG), fogSmear, -FOG_DEPTH - .002, undefined, 120);
      const { uv: su, position: sp } = smear.geometry.attributes;
      const lo = Math.min(col(131), col(272)) + .05, hi = Math.max(col(131), col(272)) - .05, tint = [];
      for (let i = 0; i < sp.count; i++) {
        const fx = lo + (hi - lo) * su.getX(i), x = Math.min(fx, 1000 - fx);
        tint.push(.93, .45, .1, .78 * (1 - smoothstep(150, 262, x)));
      }
      smear.geometry.setAttribute('color', new THREE.Float32BufferAttribute(tint, 4));
    }
    patch(at(FOG), fogGlass, -FOG_DEPTH, (fx, fy) => [(Math.min(fx, 1000 - fx) - 131) / 141 * .7, 1 - (fy - 422) / 39], 120);
    bead(at(FOG), darkChrome, .004, -FOG_DEPTH + .001, true);
  }

  for (const flip of [p => p, flipped]) {
    opening(flip(POCKET), .085);
    opening(flip(SLOT), .055);
    if (fogUnit) { fogLamp(flip); continue; }
    // The fog lamp sits inside its pocket; the hole next to it stays open.
    const fog = flip([[131,422],[226,424],[224,456],[153,455],[135,444]]);
    patch(fog, material(0x8a6a45, .08, .7), -.022);
    for (let fx = 142; fx < 224; fx += 7) {
      const column = flip([[fx,425]])[0][0];
      bead([[column,425],[column,453]], darkChrome, .0018, -.019);
    }
    bead(fog, darkChrome, .0055, -.017, true);
  }

  bead([[120,478],[180,486],[420,482],[580,482],[820,486],[880,478]], paint, .008, .002);
  // The lip is in the body colour on the photo; only its rounded edge marks the step.
  if (!noSeamCords) bead([[124,475],[180,481],[420,477],[580,477],[820,481],[876,475]], black, .0055, .01);
  bead([[500,483],[500,514]], black, .0022, .022);

  const label = document.createElement('canvas');
  label.width = 512;
  label.height = 256;
  const g = label.getContext('2d');
  g.fillStyle = '#f4f4ef';
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#15171a';
  g.lineWidth = 14;
  g.strokeRect(10, 10, 492, 236);
  g.fillStyle = '#15171a';
  g.font = 'bold 104px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('CRESTA', 256, 134);
  const texture = new THREE.CanvasTexture(label);
  texture.colorSpace = THREE.SRGBColorSpace;
  // The plate is flat, unlike the bumper behind it.
  const front = nose(0, heightAt(423), .045);
  // A flat black holder reaches back to the curved bumper.
  const holder = new THREE.Mesh(new THREE.BoxGeometry(.035, .19, .35), black);
  holder.position.copy(front).x += .02;
  scene.add(holder);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.33, .17), new THREE.MeshStandardMaterial({ map: texture }));
  plate.position.copy(front);
  plate.rotation.y = -Math.PI / 2;
  scene.add(plate);
  return { shell, strips, nose, shareAt, heightAt, topAtShare };
}
