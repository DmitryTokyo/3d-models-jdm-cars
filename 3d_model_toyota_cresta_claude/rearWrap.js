// Iteration 46: the tail lamp and the body corner above it wrap around the rear wing as one
// continuous rounded corner with a large radius. The plan curve leaves the rear face
// tangentially, turns to the heading of the flank with zero curvature at both joins, and its
// arc length drives the lamp texture, so the lens ribs run around the corner without a jump.

const clamp01 = x => Math.min(1, Math.max(0, x));
const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };

// Heading along the corner as a function of the arc length fraction: the curvature ramps up
// over the first RAMP, holds, and ramps down to zero at the flank.
const STEPS = 48, RAMP = .2;
const PROFILE = (() => {
  const k = [];
  for (let i = 0; i <= STEPS; i++) {
    const w = i / STEPS;
    k.push(smooth(w / RAMP) * (1 - smooth((w - (1 - RAMP)) / RAMP)));
  }
  const g = [0];
  let sum = 0;
  for (let i = 1; i <= STEPS; i++) { sum += (k[i] + k[i - 1]) / 2; g.push(sum); }
  return g.map(v => v / sum);
})();

function integrals(theta) {
  let s = 0, c = 0;
  for (let i = 0; i <= STEPS; i++) {
    const w = i === 0 || i === STEPS ? .5 : 1;
    s += w * Math.sin(theta * PROFILE[i]);
    c += w * Math.cos(theta * PROFILE[i]);
  }
  return { s: s / STEPS, c: c / STEPS };
}

export const LAMP_T0 = 330;        // texture coordinate where the rear face ends (as in iteration 45)
export const LAMP_BACK = 962.8;    // lens rear face plane at the top, in side-photo pixels (2 px per unit down)
export const LAMP_INSET = .058;    // lens rear face edge inside the body half width
export const LAMP_PROUD = .0015;   // lens stand-off from the body on the flank
export const BODY_REAR = 961.5;    // body rear plane
export const BODY_JOIN = 949.18;   // where the body corner meets the flank
export const BODY_COVER = .004;    // body cap rim tucked under the lens edge

// Lamp edges on the rear face (side-photo py): the same curves as iteration 45.
// Iteration 47 lowers the outer end of the top edge so the side strip falls at ~14-15 deg.
const bottomRear = t => 343 + .8 * (t / 440) ** 2;
// Outer end of the lamp: the top edge keeps falling in one convex arc to the front tip,
// the bottom edge stays level.
const TOP_END = 319.2, TOP_END_SLOPE = 52;        // py and py per metre of path at the tip
const TOP_END_47 = 319.0, TOP_END_SLOPE_47 = 50;  // iteration 47: shallower, photo-matched top edge
const TOP_REAR_K = 1.5, TOP_REAR_K_47 = 6.4;
const BOTTOM_END = 343.9, BOTTOM_END_SLOPE = 1.5;

const hermite = (u, a, ma, b, mb, L) => {
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * L * ma + (-2 * u3 + 3 * u2) * b + (u3 - u2) * L * mb;
};
// Front edge of the side strip: rounded top corner, front-most a little below the top,
// receding towards the bottom as in photo 9.
const tipAt = down => 930.0 + 5.4 * down ** 1.4 + 1.0 * (1 - down) ** 6;

export function createRearWrap({ halfWidth, toY, scale, slope47 = false }) {
  const topK = slope47 ? TOP_REAR_K_47 : TOP_REAR_K;
  const topRear = t => 307 + topK * (t / 440) ** 2;
  const topEnd = slope47 ? TOP_END_47 : TOP_END;
  const topEndSlope = slope47 ? TOP_END_SLOPE_47 : TOP_END_SLOPE;
  const flankHeading = (px, y) => {
    const d = .25;
    const dz = halfWidth(px - d, y) - halfWidth(px + d, y);
    return Math.atan2(1 / scale, dz / (2 * d));
  };
  const zRear = (y, down = .5) => halfWidth(LAMP_BACK + 2 * down, y) + LAMP_PROUD - LAMP_INSET;

  // Corner from (x0, z0) heading straight out of the rear face to the flank z = halfWidth + lift.
  function cornerAt(x0, z0, lift, y) {
    const f = pxJ => {
      const th = 2 * Math.atan2((x0 - pxJ) / scale, halfWidth(pxJ, y) + lift - z0);
      return th - flankHeading(pxJ, y);
    };
    let lo = 935, hi = x0 - 1;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (f(m) > 0) lo = m; else hi = m;
    }
    const pxJ = (lo + hi) / 2;
    const theta = 2 * Math.atan2((x0 - pxJ) / scale, halfWidth(pxJ, y) + lift - z0);
    const L = (x0 - pxJ) / scale / integrals(theta).s;
    return { pxJ, theta, L };
  }

  // Body corner in plan: lateral half width of the body at column px in [BODY_JOIN, BODY_REAR].
  function body(px, y) {
    if (px <= BODY_JOIN) return halfWidth(px, y);
    const zt = zRear(y) - BODY_COVER;
    const zEnd = halfWidth(BODY_JOIN, y);
    const DX = (BODY_REAR - BODY_JOIN) / scale, DZ = zEnd - zt;
    if (px >= BODY_REAR) return zt;
    const theta = 2 * Math.atan2(DX, DZ);
    const L = DX / integrals(theta).s;
    const target = (BODY_REAR - px) / (L * scale);
    // arc distance fraction w whose x reaches px
    let lo = 0, hi = 1, sum = 0;
    const sin = PROFILE.map(g => Math.sin(theta * g));
    const cum = [0];
    for (let i = 1; i <= STEPS; i++) cum.push(cum[i - 1] + (sin[i] + sin[i - 1]) / 2 / STEPS);
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2, k = m * STEPS, i = Math.min(STEPS - 1, Math.floor(k));
      sum = cum[i] + (cum[i + 1] - cum[i]) * (k - i);
      if (sum < target) lo = m; else hi = m;
    }
    const w = (lo + hi) / 2, k = w * STEPS, i = Math.min(STEPS - 1, Math.floor(k));
    let z = 0;
    for (let j = 0; j < i; j++) z += (Math.cos(theta * PROFILE[j]) + Math.cos(theta * PROFILE[j + 1])) / 2 / STEPS;
    z += (Math.cos(theta * PROFILE[i]) + Math.cos(theta * PROFILE[i + 1])) / 2 / STEPS * (k - i);
    return zt + L * z;
  }

  const outerEdge = (u, down, sTot, m0Top, m0Bottom) => {
    const top = hermite(u, topRear(LAMP_T0), m0Top, topEnd, topEndSlope, sTot);
    const bottom = hermite(u, bottomRear(LAMP_T0), m0Bottom, BOTTOM_END, BOTTOM_END_SLOPE, sTot);
    return toY(top + (bottom - top) * down);
  };

  // Row table for one height fraction: outer path from the corner start to the front tip.
  const rows = new Map();
  function rowAt(down) {
    const key = Math.round(down * 2e4);
    let row = rows.get(key);
    if (row) return row;
    const yStart = toY(topRear(LAMP_T0) + (bottomRear(LAMP_T0) - topRear(LAMP_T0)) * down);
    const x0 = LAMP_BACK + 2 * down;
    const z0 = zRear(yStart, down);
    const mPerT = z0 / LAMP_T0;
    const m0Top = 2 * topK * LAMP_T0 / 440 ** 2 / mPerT, m0Bottom = 1.6 * LAMP_T0 / 440 ** 2 / mPerT;
    const pxEnd = tipAt(down);
    let sTot = .21, uJ = .46, corner, flank;
    for (let iter = 0; iter < 12; iter++) {
      const yJ = outerEdge(uJ, down, sTot, m0Top, m0Bottom);
      corner = cornerAt(x0, z0, LAMP_PROUD, yJ);
      flank = [];
      let s = corner.L, px = corner.pxJ, z = halfWidth(px, yJ) + LAMP_PROUD;
      const step = .2;
      while (px > pxEnd + 1e-6) {
        const nx = Math.max(pxEnd, px - step);
        const ny = outerEdge(clamp01(s / sTot), down, sTot, m0Top, m0Bottom);
        const nz = halfWidth(nx, ny) + LAMP_PROUD;
        s += Math.hypot((nx - px) / scale, nz - z);
        px = nx; z = nz;
        flank.push([s, px, z, flankHeading(px, ny)]);
      }
      const uJNew = corner.L / s;
      const done = Math.abs(s - sTot) < 1e-5 && Math.abs(uJNew - uJ) < 1e-4;
      sTot = s; uJ = uJNew;
      row = { x0, z0, mPerT, sTot, uJ, corner, flank, m0Top, m0Bottom };
      if (done) break;
    }
    // sampled outer path: cumulative arrays for lookup by arc length
    const sin = PROFILE.map(g => Math.sin(row.corner.theta * g));
    const cos = PROFILE.map(g => Math.cos(row.corner.theta * g));
    const s = [], px = [], z = [], th = [];
    let cs = 0, cc = 0;
    for (let i = 0; i <= STEPS; i++) {
      if (i > 0) {
        cs += (sin[i] + sin[i - 1]) / 2 / STEPS;
        cc += (cos[i] + cos[i - 1]) / 2 / STEPS;
      }
      s.push(row.corner.L * i / STEPS);
      px.push(row.x0 - row.corner.L * scale * cs);
      z.push(row.z0 + row.corner.L * cc);
      th.push(row.corner.theta * PROFILE[i]);
    }
    for (const p of row.flank) { s.push(p[0]); px.push(p[1]); z.push(p[2]); th.push(p[3]); }
    row.s = s; row.px = px; row.z = z; row.th = th;
    row.tip = LAMP_T0 + row.sTot / row.mPerT;
    rows.set(key, row);
    return row;
  }

  const sample = (arr, k) => {
    const i = Math.min(arr.length - 2, Math.floor(k));
    return arr[i] + (arr[i + 1] - arr[i]) * (k - i);
  };

  // Point on the lamp surface in plan (side-photo px, lateral z, height y) and the heading of
  // the path there. On the rear face t <= LAMP_T0 this is the same face as iteration 45.
  function lampAt(t, down) {
    const row = rowAt(down);
    const tip = row.tip;
    if (t <= LAMP_T0) {
      const y = toY(topRear(t) + (bottomRear(t) - topRear(t)) * down);
      return { px: row.x0, z: zRear(y, down) * (t / LAMP_T0), y, angle: 0, tip };
    }
    const tt = Math.min(t, tip);
    const s = (tt - LAMP_T0) * row.mPerT;
    let lo = 0, hi = row.s.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (row.s[m] < s) lo = m; else hi = m;
    }
    const span = row.s[hi] - row.s[lo];
    const k = lo + (span > 1e-12 ? (s - row.s[lo]) / span : 0);
    const u = clamp01(s / row.sTot);
    return {
      px: sample(row.px, k), z: sample(row.z, k),
      y: outerEdge(u, down, row.sTot, row.m0Top, row.m0Bottom),
      angle: sample(row.th, k), tip,
    };
  }

  return { body, lampAt, join: BODY_JOIN, tTip: down => rowAt(down).tip };
}
