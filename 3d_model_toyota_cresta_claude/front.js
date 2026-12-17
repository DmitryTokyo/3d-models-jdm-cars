import * as THREE from 'three';

// The nose is measured on the front photo cresta-6: columns fx and rows fy.
const HALF = 390;                                             // photo pixels from the centre to the side
const HEIGHT = [[278,.74],[338,.585],[437,.37],[515,.22]];    // row to metres, anchored on the side photo
// Side profile: height in metres to the column of cresta-9 where the nose ends at the centre line.
const PROFILE = [[.20,46],[.23,36],[.30,30],[.56,30],[.60,34],[.66,36],[.71,43],[.75,53],[.80,90],[.86,100]];
const ROUNDNESS = 3.6;                                        // corner shape seen from above

function lerp(table, v) {
  if (v <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [b, vb] = table[i], [a, va] = table[i - 1];
    if (v <= b) return va + (vb - va) * (v - a) / (b - a);
  }
  return table.at(-1)[1];
}

export function addFront({ scene, paint, toX, toY, halfWidth, section, join }) {
  const { bottom, edge, crown } = section(join);
  const back = toX(join);
  const width = y => halfWidth(join, Math.min(y, edge));
  const heightAt = fy => lerp(HEIGHT, fy);
  const shareAt = fx => (fx - 500) / HALF;

  // Point of the nose at side share s (-1..1) and height y, lifted off the surface.
  function nose(s, y, lift = 0) {
    const k = Math.min(1, Math.abs(s));
    const depth = back - toX(lerp(PROFILE, y));
    const x = back - depth * Math.pow(1 - k ** ROUNDNESS, 1 / ROUNDNESS);
    return new THREE.Vector3(x - lift * (1 - k ** 6 * .6), y, s * (width(y) + lift * k ** 4));
  }

  const material = (color, roughness, metalness = 0, extra = {}) =>
    new THREE.MeshPhysicalMaterial({ color, roughness, metalness, side: THREE.DoubleSide, ...extra });
  const black = material(0x050607, .5);
  const chrome = material(0xdfe4ea, .14, 1);
  const darkChrome = material(0x4a5056, .3, 1);
  const lens = material(0xdcecff, .03, 0, { transparent: true, opacity: .12, clearcoat: 1, depthWrite: false });
  const amber = material(0xc9771c, .12, .4, { emissive: 0x2a1600 });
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

  // Painted shell. It ends in the same crowned ring as the body.
  const topAtShare = s => edge + crown * Math.sqrt(Math.max(0, 1 - s * s));
  const share = u => Math.sin((u - .5) * Math.PI);            // dense near the corners
  surface((u, v) => nose(share(u), bottom + (topAtShare(share(u)) - bottom) * v), paint, 160, 90);
  for (const y of [() => bottom, topAtShare]) {
    surface((u, v) => {
      const s = share(u), p = nose(s, y(s));
      return p.setX(p.x + (back - p.x) * v);
    }, paint, 160, 4);
  }

  // Filled outline in photo pixels, wrapped onto the nose.
  function patch(outline, mat, lift, uvOf) {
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
    }, mat, 60, 10);
    if (uvOf) photo.forEach(([fx, fy], i) => mesh.geometry.attributes.uv.setXY(i, ...uvOf(fx, fy)));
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

  // The inside of the left lamp, painted in photo pixels: depth comes from shading.
  function lampTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 206 * 6;
    canvas.height = 62 * 6;
    const g = canvas.getContext('2d');
    g.scale(6, 6);
    g.translate(-126, -279);
    const fill = (style, x, y, w, h) => { g.fillStyle = style; g.fillRect(x, y, w, h); };
    const gradient = (make, stops) => {
      stops.forEach((colour, i) => make.addColorStop(i / (stops.length - 1), colour));
      return make;
    };
    const down = stops => gradient(g.createLinearGradient(0, 279, 0, 341), stops);
    fill(down(['#59636d', '#aeb8c1', '#dfe5ea', '#8d979f']), 126, 279, 206, 62);

    // A reflector bowl: dark rim, lit floor, bulb.
    function bowl(x, w, colours, bulb) {
      g.save();
      g.beginPath();
      g.roundRect(x, 287, w, 49, 4);
      g.clip();
      fill(gradient(g.createRadialGradient(x + w / 2, 322, 2, x + w / 2, 310, w * .85), colours), x, 287, w, 49);
      fill(gradient(g.createLinearGradient(0, 287, 0, 304), ['rgba(5,10,22,.7)', 'rgba(5,10,22,0)']), x, 287, w, 17);
      fill(gradient(g.createRadialGradient(x + w / 2, 314, 0, x + w / 2, 314, 6),
        ['#ffffff', bulb, 'rgba(255,255,255,0)']), x, 287, w, 49);
      g.restore();
    }
    bowl(178, 39, ['#8fa6cc', '#38548c', '#101c36'], 'rgba(170,195,235,.55)');
    bowl(233, 47, ['#97aed3', '#3a5892', '#111d3a'], 'rgba(170,195,235,.55)');
    bowl(284, 42, ['#dde3e8', '#aab4bc', '#5d676f'], 'rgba(255,255,255,.5)');
    fill(down(['#3b4147', '#777f87', '#565d64']), 126, 279, 41, 62);          // smoked corner

    for (let x = 169; x < 332; x += 3.4) {                                     // ribs of the glass
      fill('rgba(255,255,255,.3)', x, 284, .9, 55);
      fill('rgba(10,20,35,.28)', x + 1.2, 284, .9, 55);
    }
    for (const y of [296, 318]) fill('rgba(255,255,255,.28)', 130, y, 200, .6);
    fill(down(['rgba(0,0,0,.6)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,.35)']), 126, 279, 206, 62);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return texture;
  }
  const art = lampTexture();
  const lampInside = material(0xffffff, .3, .35, { map: art, emissive: 0xffffff, emissiveMap: art, emissiveIntensity: .05 });

  const mirror = points => points.map(([x, y]) => [1000 - x, y]).reverse();

  for (const flip of [p => p, mirror]) {
    // Headlight: painted reflectors under clear glass, amber marker at the corner.
    const lamp = flip([[126,282],[160,279],[332,284],[323,340],[170,339],[128,336]]);
    const left = fx => flip === mirror ? 1000 - fx : fx;
    patch(lamp, lampInside, .006, (fx, fy) => [(left(fx) - 126) / 206, 1 - (fy - 279) / 62]);
    patch(lamp, lens, .016);
    patch(flip([[128,293],[145,292],[146,333],[129,332]]), amber, .019);
    bead(flip([[166,280],[168,339]]), darkChrome, .005, .017);
    bead(lamp, darkChrome, .008, .012, true);

    // Fog lamp in its pocket and the slot in the lip.
    patch(flip([[128,421],[232,423],[230,463],[150,460],[130,448]]), black, .004);
    patch(flip([[135,426],[222,428],[220,455],[152,453],[137,444]]), material(0x8a6a45, .08, .7), .01);
    for (let fx = 146; fx < 218; fx += 8) bead(flip([[fx,428],[fx,452]]), darkChrome, .0018, .012);
    bead(flip([[135,426],[222,428],[220,455],[152,453],[137,444]]), darkChrome, .006, .012, true);
    patch(flip([[164,493],[250,495],[240,508],[185,507]]), black, .02);
  }

  // Grille: a trapezoid, wider at the bottom. Its sides are also the inner edges of the lamps.
  const grille = [[333,284],[667,284],[676,330],[673,340],[662,344],[338,344],[327,340],[324,330]];
  patch(grille, black, .004);
  for (const fy of [294,303,312,321,330]) {
    const side = 337 - (fy - 284) * 9 / 46;
    bead([[side,fy],[1000 - side,fy]], darkChrome, .0042, .01);
  }
  for (let fx = 362; fx < 660; fx += 27) bead([[fx,288],[fx,342]], black, .002, .008);
  bead(grille, chrome, .009, .012, true);
  patch([[489,292],[515,292],[514,328],[502,340],[490,328]], black, .02);
  bead([[489,292],[515,292],[514,328],[502,340],[490,328]], chrome, .004, .022, true);
  bead([[495,303],[502,326],[509,303]], gold, .006, .026);

  // Bumper: seam under the lamps, lower intake with two bars, lip and plate.
  bead([[114,349],[200,348],[330,353],[672,353],[800,348],[886,349]], black, .004, .002);
  const intake = [[303,422],[698,422],[690,455],[668,468],[334,468],[312,455]];
  patch(intake, black, .004);
  for (const fy of [439,452]) bead([[312,fy],[690,fy]], darkChrome, .0065, .012);
  for (const fx of [356,399,601,644]) bead([[fx,425],[fx,465]], darkChrome, .003, .009);
  bead(intake, paint, .012, .006, true);
  patch([[120,478],[180,486],[420,482],[580,482],[820,486],[880,478],[872,505],[780,515],[220,515],[128,505]], paint, .018);
  bead([[120,478],[180,486],[420,482],[580,482],[820,486],[880,478]], paint, .011, .018);
  bead([[124,475],[180,481],[420,477],[580,477],[820,481],[876,475]], black, .0055, .01);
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
  patch([[422,379],[580,379],[580,467],[422,467]], black, .024);
  // The plate is flat, unlike the bumper behind it.
  const front = nose(0, heightAt(423), .034);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.33, .17), new THREE.MeshStandardMaterial({ map: texture }));
  plate.position.copy(front);
  plate.rotation.y = -Math.PI / 2;
  scene.add(plate);
}
