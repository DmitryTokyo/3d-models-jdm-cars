'use strict';

(() => {
  /* ============================================================
     Утилиты
     ============================================================ */
  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d', { alpha: false });

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const reduceMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
  const MOTION = reduceMotion ? 0.35 : 1;

  /* ============================================================
     Палитра
     ============================================================ */
  const TREE_PALETTES = [
    {
      trunk: '#6b4a35',
      trunkLight: '#8a6647',
      shade: ['#1e5137', '#25603f', '#2c6b45'],
      main: ['#337a4b', '#3d8851', '#489457', '#55a260'],
      light: ['#69b56b', '#7bc273', '#8fce7d', '#a8da8a', '#c3e69b'],
    },
    {
      trunk: '#66452f',
      trunkLight: '#87613f',
      shade: ['#1c4d36', '#235c3d', '#2b6742'],
      main: ['#2f7448', '#38814e', '#438c54', '#509a5d'],
      light: ['#63ae66', '#76bb6e', '#8ac97a', '#a4d688', '#bfe499'],
    },
    {
      trunk: '#70503a',
      trunkLight: '#8f6c4c',
      shade: ['#215537', '#28633f', '#306f47'],
      main: ['#367f4c', '#408c53', '#4b9859', '#58a663'],
      light: ['#70ba6c', '#83c774', '#97d17f', '#b0dd8d', '#cbe99f'],
    },
  ];

  const PALE_PALETTE = {
    trunk: '#7d6048',
    trunkLight: '#9c7d60',
    shade: ['#4e7d5c', '#588565', '#618d6b'],
    main: ['#6b9a73', '#75a37b', '#80ac83', '#8cb58c'],
    light: ['#9dc394', '#a9cd9c', '#b6d6a6', '#c4dfb2', '#d3e8bf'],
  };

  const BIRD_COLORS = ['#3f5147', '#4a5b4f', '#54665a', '#6b7f70'];

  /* ============================================================
     Состояние
     ============================================================ */
  const S = {
    w: 0,
    h: 0,
    dpr: 1,
    k: 1,

    t: 0,
    camX: 0,
    speed: 0,
    wind: 0.6,

    horizon: 0,
    pathTop: 0,
    pathBottom: 0,
    bikeX: 0,
    bikeY: 0,
    bikeScale: 1,

    pointerX: 0.5,
    pointerY: 0.5,
    lookPX: 0,
    lookPY: 0,

    look: 0,
    lookTarget: 0,
    lookTimer: 2.6,
    lookStep: 0,

    sprites: {},
    trees: [],
    props: [],
    tile: 1800,
    farCrowns: [],
    farLoop: 1600,

    pebbles: [],
    lawnTufts: [],
    blades: [],
    flowers: [],
    lightSpots: [],

    birds: [],
    leaves: [],
    motes: [],
    puffs: [],
    puffTimer: 0,
  };

  /* ============================================================
     Геометрия / размеры
     ============================================================ */
  function resize() {
    S.w = Math.max(320, window.innerWidth);
    S.h = Math.max(320, window.innerHeight);
    S.dpr = clamp(window.devicePixelRatio || 1, 1, 2);

    canvas.width = Math.round(S.w * S.dpr);
    canvas.height = Math.round(S.h * S.dpr);
    canvas.style.width = S.w + 'px';
    canvas.style.height = S.h + 'px';

    S.k = clamp(S.h / 800, 0.56, 1.35);
    S.horizon = S.h * 0.6;
    S.pathTop = S.h * 0.688;
    S.pathBottom = S.h * 0.825;
    S.bikeY = S.h * 0.798;
    S.bikeX = S.w * 0.435;
    S.bikeScale = clamp(S.h / 800, 0.6, 1.35) * 1.55;

    S.tile = Math.ceil(Math.max(S.w * 1.25, 1750 * S.k));
    S.farLoop = Math.ceil(Math.max(S.w * 1.1, 1500 * S.k));

    buildSprites();
    buildWorld();
    seedParticles();

    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
  }

  /* ============================================================
     Спрайты
     ============================================================ */
  function makeCanvas(cssW, cssH, scale) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(cssW * scale));
    cv.height = Math.max(1, Math.round(cssH * scale));
    cv._cssW = cssW;
    cv._cssH = cssH;
    return cv;
  }

  function buildSprites() {
    const dpr = Math.min(S.dpr, 1.6);
    S.sprites.trees = [];
    S.sprites.treesFar = [];
    const sprH = S.h * 0.52;
    for (let i = 0; i < TREE_PALETTES.length; i++) {
      S.sprites.trees.push(
        buildTreeSprite(1300 + i * 91, sprH * (0.96 + i * 0.03), TREE_PALETTES[i], dpr)
      );
    }
    for (let i = 0; i < 2; i++) {
      S.sprites.treesFar.push(
        buildTreeSprite(7100 + i * 137, sprH * (0.9 + i * 0.06), PALE_PALETTE, dpr)
      );
    }
    S.sprites.bush = buildBushSprite(4242, 104 * S.k, TREE_PALETTES[1], dpr);
    S.sprites.frameL = buildFrameLeaves(9911, S.w * 0.42, S.h * 0.4, 1);
    S.sprites.frameR = buildFrameLeaves(5533, S.w * 0.3, S.h * 0.32, 2);
    S.sprites.beamWide = buildBeam(0.55);
    S.sprites.beamThin = buildBeam(0.9);
  }

  function buildTreeSprite(seed, cssH, pal, scale) {
    const rnd = mulberry32(seed);
    const cssW = cssH * 0.98;
    const cv = makeCanvas(cssW, cssH, scale);
    const g = cv.getContext('2d');
    g.scale(scale, scale);

    const W = cssW;
    const H = cssH;
    const bx = W / 2;
    const by = H - 1;

    const trunkH = H * (0.33 + rnd() * 0.07);
    const top = { x: bx + (rnd() - 0.5) * W * 0.05, y: by - trunkH };
    const tw = H * 0.045;

    // ствол
    g.fillStyle = pal.trunk;
    g.beginPath();
    g.moveTo(bx - tw * 1.1, by);
    g.quadraticCurveTo(bx - tw * 0.55, by - trunkH * 0.5, top.x - tw * 0.3, top.y);
    g.lineTo(top.x + tw * 0.3, top.y);
    g.quadraticCurveTo(bx + tw * 0.6, by - trunkH * 0.5, bx + tw * 1.1, by);
    g.closePath();
    g.fill();

    // тень на стволе (солнце справа)
    g.fillStyle = 'rgba(46,31,21,0.32)';
    g.beginPath();
    g.moveTo(bx - tw * 1.1, by);
    g.quadraticCurveTo(bx - tw * 0.55, by - trunkH * 0.5, top.x - tw * 0.3, top.y);
    g.lineTo(top.x - tw * 0.02, top.y);
    g.quadraticCurveTo(bx + tw * 0.02, by - trunkH * 0.45, bx - tw * 0.2, by);
    g.closePath();
    g.fill();

    // блик на стволе
    g.fillStyle = 'rgba(255,226,180,0.35)';
    g.beginPath();
    g.moveTo(bx + tw * 0.72, by);
    g.quadraticCurveTo(bx + tw * 0.42, by - trunkH * 0.5, top.x + tw * 0.16, top.y + trunkH * 0.08);
    g.lineTo(top.x + tw * 0.3, top.y + trunkH * 0.08);
    g.quadraticCurveTo(bx + tw * 0.6, by - trunkH * 0.45, bx + tw * 1.1, by);
    g.closePath();
    g.fill();

    // ветви
    for (let i = 0; i < 5; i++) {
      const tt = 0.24 + rnd() * 0.55;
      const sx = lerp(bx, top.x, tt);
      const sy = lerp(by, top.y, tt);
      const side = i % 2 === 0 ? -1 : 1;
      const ang = -Math.PI / 2 + side * (0.5 + rnd() * 0.6);
      const len = H * (0.17 + rnd() * 0.14);
      g.strokeStyle = pal.trunk;
      g.lineWidth = Math.max(2.2, H * 0.017 * (1.15 - tt * 0.55));
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(sx, sy);
      g.quadraticCurveTo(
        sx + Math.cos(ang) * len * 0.5,
        sy + Math.sin(ang) * len * 0.5,
        sx + Math.cos(ang) * len,
        sy + Math.sin(ang) * len
      );
      g.stroke();
    }

    // якоря кроны
    const anchors = [
      { x: top.x - W * 0.22, y: top.y - H * 0.13, r: H * 0.19 },
      { x: top.x + W * 0.21, y: top.y - H * 0.16, r: H * 0.2 },
      { x: top.x + W * 0.01, y: top.y - H * 0.25, r: H * 0.225 },
      { x: top.x - W * 0.32, y: top.y + H * 0.02, r: H * 0.12 },
      { x: top.x + W * 0.32, y: top.y + H * 0.0, r: H * 0.125 },
      { x: top.x - W * 0.12, y: top.y + H * 0.01, r: H * 0.155 },
      { x: top.x + W * 0.14, y: top.y - H * 0.05, r: H * 0.16 },
      { x: top.x - W * 0.01, y: top.y - H * 0.02, r: H * 0.18 },
    ];

    /* ---------- силуэт кроны ---------- */
    const path = new Path2D();
    for (const a of anchors) {
      for (let i = 0; i < 10; i++) {
        const ang = rnd() * TAU;
        const rr = Math.sqrt(rnd()) * a.r * 0.55;
        const rad = a.r * (0.6 + rnd() * 0.38);
        const x = a.x + Math.cos(ang) * rr;
        const y = a.y + Math.sin(ang) * rr * 0.9;
        path.moveTo(x + rad, y);
        path.arc(x, y, rad, 0, TAU);
      }
      for (let i = 0; i < 18; i++) {
        const ang = rnd() * TAU;
        const rr = a.r * (0.8 + rnd() * 0.2);
        const rad = a.r * (0.09 + rnd() * 0.14);
        const x = a.x + Math.cos(ang) * rr;
        const y = a.y + Math.sin(ang) * rr * 0.88;
        path.moveTo(x + rad, y);
        path.arc(x, y, rad, 0, TAU);
      }
    }

    let minX = W;
    let maxX = 0;
    let minY = H;
    let maxY = 0;
    for (const a of anchors) {
      minX = Math.min(minX, a.x - a.r * 1.05);
      maxX = Math.max(maxX, a.x + a.r * 1.05);
      minY = Math.min(minY, a.y - a.r * 1.05);
      maxY = Math.max(maxY, a.y + a.r * 1.05);
    }

    g.save();
    try {
      g.filter = 'blur(1.5px)';
    } catch (e) {
      /* без размытия */
    }
    const baseGrad = g.createLinearGradient(maxX, minY, minX, maxY);
    baseGrad.addColorStop(0, pal.light[3]);
    baseGrad.addColorStop(0.5, pal.main[1]);
    baseGrad.addColorStop(1, pal.shade[1]);
    g.fillStyle = baseGrad;
    g.fill(path);
    g.restore();

    /* ---------- фактура внутри силуэта ---------- */
    g.save();
    g.clip(path);

    const spot = (cx, cy, r, color, alpha) => {
      g.globalAlpha = alpha;
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(cx, cy, r, r * (0.7 + rnd() * 0.3), rnd() * TAU, 0, TAU);
      g.fill();
    };

    for (const a of anchors) {
      for (let i = 0; i < 15; i++) {
        const ang = rnd() * TAU;
        const rr = Math.sqrt(rnd()) * a.r * 0.95;
        spot(
          a.x + Math.cos(ang) * rr - a.r * 0.1,
          a.y + Math.sin(ang) * rr * 0.85 + a.r * 0.12,
          a.r * (0.06 + rnd() * 0.12),
          pal.shade[(rnd() * pal.shade.length) | 0],
          0.28 + rnd() * 0.26
        );
      }
    }
    for (const a of anchors) {
      for (let i = 0; i < 20; i++) {
        const ang = rnd() * TAU;
        const rr = Math.sqrt(rnd()) * a.r * 0.9;
        spot(
          a.x + Math.cos(ang) * rr,
          a.y + Math.sin(ang) * rr * 0.84,
          a.r * (0.06 + rnd() * 0.13),
          pal.main[(rnd() * pal.main.length) | 0],
          0.55 + rnd() * 0.3
        );
      }
    }
    for (const a of anchors) {
      for (let i = 0; i < 16; i++) {
        const ang = -0.8 + rnd() * 2.2;
        const rr = a.r * (0.28 + rnd() * 0.58);
        spot(
          a.x + Math.cos(ang) * rr + a.r * 0.06,
          a.y + Math.sin(ang) * rr * 0.9 - a.r * 0.12,
          a.r * (0.05 + rnd() * 0.1),
          pal.light[(rnd() * pal.light.length) | 0],
          0.5 + rnd() * 0.4
        );
      }
    }
    // солнечные искры и тени листвы
    for (const a of anchors) {
      for (let i = 0; i < 22; i++) {
        const ang = rnd() * TAU;
        const rr = Math.sqrt(rnd()) * a.r * 0.9;
        const x = a.x + Math.cos(ang) * rr;
        const y = a.y + Math.sin(ang) * rr * 0.86;
        g.fillStyle = rnd() > 0.5 ? 'rgba(234,250,184,0.45)' : 'rgba(14,44,29,0.26)';
        g.beginPath();
        g.ellipse(x, y, 0.8 + rnd() * 1.7, 0.6 + rnd() * 1.1, rnd() * TAU, 0, TAU);
        g.fill();
      }
    }
    for (let i = 0; i < 24; i++) {
      const a = anchors[(rnd() * anchors.length) | 0];
      const ang = rnd() * TAU;
      const rr = Math.sqrt(rnd()) * a.r * 0.9;
      g.fillStyle = 'rgba(12,38,26,0.1)';
      g.beginPath();
      g.ellipse(
        a.x + Math.cos(ang) * rr,
        a.y + Math.sin(ang) * rr * 0.9,
        3 + rnd() * 9,
        2 + rnd() * 6,
        rnd() * TAU,
        0,
        TAU
      );
      g.fill();
    }
    g.globalAlpha = 1;
    g.restore();

    // подсвеченный солнцем край
    g.save();
    g.globalAlpha = 0.5;
    for (const a of anchors) {
      for (let i = 0; i < 7; i++) {
        const ang = -1.1 + rnd() * 1.5;
        const rr = a.r * (0.92 + rnd() * 0.12);
        g.fillStyle = 'rgba(240,251,190,0.55)';
        g.beginPath();
        g.arc(a.x + Math.cos(ang) * rr, a.y + Math.sin(ang) * rr * 0.9, 1.4 + rnd() * 2.2, 0, TAU);
        g.fill();
      }
    }
    g.restore();

    return cv;
  }

  function buildBushSprite(seed, cssH, pal, scale) {
    const rnd = mulberry32(seed);
    const cssW = cssH * 2.1;
    const cv = makeCanvas(cssW, cssH, scale);
    const g = cv.getContext('2d');
    g.scale(scale, scale);
    const by = cssH - 1;

    const spots = [];
    for (let i = 0; i < 7; i++) {
      spots.push({
        x: cssW * (0.12 + (i / 6) * 0.76) + (rnd() - 0.5) * cssW * 0.06,
        y: by - cssH * (0.18 + rnd() * 0.3),
        r: cssH * (0.16 + rnd() * 0.14),
      });
    }
    const blob = (dx, dy, mult, colors, n) => {
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU;
        const rr = Math.sqrt(rnd());
        for (const s of spots) {
          const x = s.x + Math.cos(a + i) * rr * s.r;
          const y = s.y + Math.sin(a + i) * rr * s.r * 0.7 + dy;
          g.fillStyle = colors[(rnd() * colors.length) | 0];
          g.beginPath();
          g.arc(x, y, s.r * (0.12 + rnd() * 0.2) * mult, 0, TAU);
          g.fill();
        }
      }
    };
    blob(-2, 2, 1.1, pal.shade, 5);
    blob(0, 0, 1, pal.main, 7);
    blob(1.5, -1.5, 0.85, pal.light, 4);
    return cv;
  }

  function buildBeam(alpha) {
    const cv = document.createElement('canvas');
    cv.width = 96;
    cv.height = 1024;
    const g = cv.getContext('2d');
    let lg = g.createLinearGradient(0, 0, 96, 0);
    lg.addColorStop(0, 'rgba(255,244,204,0)');
    lg.addColorStop(0.32, 'rgba(255,245,208,' + alpha * 0.55 + ')');
    lg.addColorStop(0.5, 'rgba(255,248,220,' + alpha + ')');
    lg.addColorStop(0.68, 'rgba(255,245,208,' + alpha * 0.55 + ')');
    lg.addColorStop(1, 'rgba(255,244,204,0)');
    g.fillStyle = lg;
    g.fillRect(0, 0, 96, 1024);
    g.globalCompositeOperation = 'destination-in';
    lg = g.createLinearGradient(0, 0, 0, 1024);
    lg.addColorStop(0, 'rgba(0,0,0,0.9)');
    lg.addColorStop(0.25, 'rgba(0,0,0,0.62)');
    lg.addColorStop(0.7, 'rgba(0,0,0,0.16)');
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lg;
    g.fillRect(0, 0, 96, 1024);
    return cv;
  }

  function buildFrameLeaves(seed, cssW, cssH, variant) {
    const dpr = Math.min(S.dpr, 1.5);
    const rnd = mulberry32(seed);
    const cv = makeCanvas(cssW, cssH, dpr);
    const g = cv.getContext('2d');
    g.scale(dpr, dpr);
    try {
      g.filter = 'blur(1.7px)';
    } catch (e) {
      /* без размытия */
    }

    const dark = ['#143a27', '#184430', '#1e4c36', '#24573d', '#2b6143'];
    const mid = ['#2c6746', '#357552', '#3f8259'];
    const glow = ['#5f9e58', '#74b066', '#8bc074'];

    const leaf = (x, y, len, wide, ang, color, alpha) => {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      g.globalAlpha = alpha;
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(len * 0.42, -wide, len, 0);
      g.quadraticCurveTo(len * 0.42, wide, 0, 0);
      g.fill();
      g.closePath();
      const lg = g.createLinearGradient(0, -wide, 0, wide);
      lg.addColorStop(0, 'rgba(230,250,180,0.16)');
      lg.addColorStop(1, 'rgba(6,26,16,0.16)');
      g.fillStyle = lg;
      g.fill();
      g.restore();
    };

    const qPoint = (p0, p1, p2, t) => {
      const mt = 1 - t;
      return {
        x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
        y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
      };
    };

    const pick = () => {
      const r = rnd();
      return r > 0.86 ? glow[(rnd() * glow.length) | 0] : r > 0.6 ? mid[(rnd() * mid.length) | 0] : dark[(rnd() * dark.length) | 0];
    };

    if (variant === 1) {
      const p0 = { x: -cssW * 0.04, y: cssH * 0.24 };
      const p1 = { x: cssW * 0.3, y: cssH * -0.02 };
      const p2 = { x: cssW * 0.92, y: cssH * 0.1 };
      g.strokeStyle = '#1f3529';
      g.lineWidth = 8;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(p0.x, p0.y);
      g.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
      g.stroke();

      // свисающая ветка
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(cssW * 0.18, cssH * 0.05);
      g.quadraticCurveTo(cssW * 0.24, cssH * 0.28, cssW * 0.32, cssH * 0.5);
      g.stroke();

      for (let i = 0; i < 38; i++) {
        const u = 0.02 + (i / 38) * 0.96;
        const p = qPoint(p0, p1, p2, u);
        const down = rnd() > 0.42;
        const ang = down ? 0.75 + rnd() * 1.5 : -2.5 + rnd() * 1.2;
        const len = cssW * (0.05 + rnd() * 0.065);
        leaf(
          p.x + (rnd() - 0.5) * cssW * 0.06,
          p.y + (rnd() - 0.5) * cssH * 0.06 + 4,
          len,
          len * (0.3 + rnd() * 0.12),
          ang,
          pick(),
          0.86 + rnd() * 0.14
        );
      }
      for (let i = 0; i < 11; i++) {
        const u = 0.05 + rnd() * 0.9;
        const q = { x: cssW * 0.19 + u * cssW * 0.14, y: cssH * (0.06 + u * 0.44) };
        const len = cssW * (0.055 + rnd() * 0.06);
        leaf(q.x, q.y, len, len * 0.32, 0.7 + rnd() * 2.1, pick(), 0.85);
      }
    } else {
      const p0 = { x: cssW * 1.04, y: cssH * 0.16 };
      const p1 = { x: cssW * 0.72, y: cssH * -0.02 };
      const p2 = { x: cssW * 0.16, y: cssH * 0.14 };
      g.strokeStyle = '#1f3529';
      g.lineWidth = 5.5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(p0.x, p0.y);
      g.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
      g.stroke();

      for (let i = 0; i < 19; i++) {
        const u = 0.04 + (i / 19) * 0.92;
        const p = qPoint(p0, p1, p2, u);
        const down = rnd() > 0.5;
        const ang = down ? Math.PI - 2.3 + rnd() * 1.3 : 0.4 + rnd() * 1.4;
        const len = cssW * (0.06 + rnd() * 0.07);
        leaf(
          p.x + (rnd() - 0.5) * cssW * 0.04,
          p.y + (rnd() - 0.5) * cssH * 0.05,
          len,
          len * (0.3 + rnd() * 0.1),
          ang,
          pick(),
          0.8 + rnd() * 0.18
        );
      }
    }

    return cv;
  }

  /* ============================================================
     Мир: деревья, реквизит, фоновые кроны
     ============================================================ */
  function buildWorld() {
    const rnd = mulberry32(8080);

    // деревья вдоль дорожки
    S.trees = [];

    // дальний ряд (светлее, мельче)
    const farCount = Math.max(3, Math.round(S.tile / (430 * S.k)));
    for (let i = 0; i < farCount; i++) {
      S.trees.push({
        x: (i + 0.1 + rnd() * 0.75) * (S.tile / farCount),
        h: S.h * (0.25 + rnd() * 0.07),
        sprite: S.sprites.treesFar[(rnd() * S.sprites.treesFar.length) | 0],
        far: true,
        phase: rnd() * TAU,
        speed: 0.5 + rnd() * 0.4,
        lean: (rnd() - 0.5) * 0.012,
        base: S.pathTop - 1,
      });
    }

    // основной ряд
    const count = Math.max(4, Math.round(S.tile / (300 * S.k)));
    for (let i = 0; i < count; i++) {
      S.trees.push({
        x: (i + 0.1 + rnd() * 0.75) * (S.tile / count),
        h: S.h * (0.34 + rnd() * 0.13),
        sprite: S.sprites.trees[(rnd() * S.sprites.trees.length) | 0],
        far: false,
        phase: rnd() * TAU,
        speed: 0.6 + rnd() * 0.5,
        lean: (rnd() - 0.5) * 0.014,
        base: S.pathTop + 2,
      });
    }

    // скамейки, фонари, кусты
    S.props = [];
    let px = 60;
    while (px < S.tile) {
      const r = rnd();
      if (r < 0.34) {
        S.props.push({ type: 'lamp', x: px, s: 0.9 + rnd() * 0.2 });
        px += (520 + rnd() * 300) * S.k;
      } else if (r < 0.68) {
        S.props.push({ type: 'bench', x: px, s: 0.9 + rnd() * 0.2 });
        px += (460 + rnd() * 320) * S.k;
      } else {
        S.props.push({ type: 'bush', x: px, s: 0.7 + rnd() * 0.4 });
        px += (380 + rnd() * 300) * S.k;
      }
    }

    // дальние кроны
    S.farCrowns = [];
    let fx = 0;
    while (fx < S.farLoop) {
      S.farCrowns.push({
        x: fx,
        h: 20 + rnd() * 34,
        w: 30 + rnd() * 40,
        tone: rnd(),
        phase: rnd() * TAU,
      });
      fx += 16 + rnd() * 26;
    }

    // камешки на дорожке
    S.pebbles = [];
    for (let i = 0; i < 160; i++) {
      S.pebbles.push({
        x: rnd() * S.tile * 1.6,
        y: rnd(),
        r: 0.6 + rnd() * 1.7,
        a: 0.08 + rnd() * 0.2,
        light: rnd() > 0.55,
      });
    }

    // травинки на газоне
    S.lawnTufts = [];
    for (let i = 0; i < 110; i++) {
      S.lawnTufts.push({
        x: rnd() * S.tile * 1.6,
        y: rnd(),
        h: 3 + rnd() * 7,
        phase: rnd() * TAU,
      });
    }

    // передний план: высокая трава
    S.blades = [];
    for (let i = 0; i < 190; i++) {
      S.blades.push({
        x: rnd() * S.tile * 1.9,
        y: rnd(),
        h: 26 + rnd() * 76,
        w: 4 + rnd() * 6,
        lean: (rnd() - 0.5) * 16,
        phase: rnd() * TAU,
        tone: rnd(),
      });
    }
    S.bladesMid = [];
    for (let i = 0; i < 110; i++) {
      S.bladesMid.push({
        x: rnd() * S.tile * 1.55,
        y: rnd(),
        h: 14 + rnd() * 30,
        w: 2.5 + rnd() * 4,
        lean: (rnd() - 0.5) * 10,
        phase: rnd() * TAU,
        tone: rnd(),
      });
    }
    S.edgeBlades = [];
    for (let i = 0; i < 190; i++) {
      S.edgeBlades.push({
        x: rnd() * S.tile * 1.6,
        y: rnd(),
        h: 7 + rnd() * 20,
        w: 1.8 + rnd() * 2.2,
        phase: rnd() * TAU,
        tone: rnd(),
      });
    }

    S.flowers = [];
    for (let i = 0; i < 14; i++) {
      S.flowers.push({
        x: rnd() * S.tile * 1.9,
        y: 0.9 + rnd() * 0.1,
        s: 0.7 + rnd() * 0.7,
        phase: rnd() * TAU,
        kind: rnd() > 0.55 ? 'daisy' : 'butter',
      });
    }

    // солнечные пятна на дорожке
    S.lightSpots = [];
    for (let i = 0; i < 9; i++) {
      S.lightSpots.push({
        x: rnd() * S.tile * 1.3,
        y: 0.1 + rnd() * 0.8,
        rx: 34 + rnd() * 90,
        ry: 7 + rnd() * 14,
        a: 0.1 + rnd() * 0.13,
        phase: rnd() * TAU,
      });
    }
  }

  /* ============================================================
     Частицы
     ============================================================ */
  function seedParticles() {
    const rnd = Math.random;
    S.birds = [];
    const birdCount = S.w > 1100 ? 10 : S.w > 700 ? 8 : 6;
    for (let i = 0; i < birdCount; i++) S.birds.push(makeBird(true));
    for (let i = 0; i < 2; i++) {
      const b = makeBird(true);
      b.s = 1.5 + rnd() * 0.5;
      b.y = S.h * (0.08 + rnd() * 0.16);
      b.baseY = b.y;
      b.flapSpeed = 2.2 + rnd();
      b.vx *= 0.55;
      b.alpha = 0.38;
      b.color = '#6b7f70';
      S.birds.push(b);
    }

    S.leaves = [];
    for (let i = 0; i < 16; i++) S.leaves.push(makeLeaf(true));

    S.motes = [];
    for (let i = 0; i < 42; i++) {
      S.motes.push({
        x: rnd() * S.w,
        y: rnd() * S.h * 0.8,
        r: 0.6 + rnd() * 1.5,
        vx: 2 + rnd() * 9,
        vy: -(2 + rnd() * 7),
        phase: rnd() * TAU,
        a: 0.12 + rnd() * 0.3,
      });
    }

    S.puffs = [];
    S.puffTimer = 0;
  }

  function makeBird(anywhere) {
    const rnd = Math.random;
    const dir = rnd() < 0.5 ? 1 : -1;
    const s = 0.55 + rnd() * 1.0;
    const y = S.h * (0.1 + rnd() * 0.3);
    return {
      x: anywhere ? rnd() * S.w : dir > 0 ? -90 : S.w + 90,
      y,
      baseY: y,
      s,
      dir,
      vx: (24 + rnd() * 46) * (0.7 + s * 0.5) * dir,
      vy: 0,
      flapPhase: rnd() * TAU,
      flapSpeed: 4.5 + rnd() * 5,
      bobAmp: 5 + rnd() * 13,
      bobFreq: 0.45 + rnd() * 0.75,
      color: BIRD_COLORS[(rnd() * BIRD_COLORS.length) | 0],
      alpha: 0.5 + rnd() * 0.38,
    };
  }

  function makeLeaf(anywhere) {
    const rnd = Math.random;
    return {
      x: rnd() * S.w,
      y: anywhere ? rnd() * S.h : -20 - rnd() * 60,
      size: 3 + rnd() * 6,
      vy: 14 + rnd() * 30,
      vx: -12 + rnd() * 22,
      sway: 8 + rnd() * 18,
      swayFreq: 0.5 + rnd() * 1.1,
      rot: rnd() * TAU,
      vr: (rnd() - 0.5) * 2.6,
      phase: rnd() * TAU,
      color: ['#9cbf5c', '#c9b24e', '#7fae52', '#d9a83e', '#b3c96c'][(rnd() * 5) | 0],
      alpha: 0.5 + rnd() * 0.45,
    };
  }

  /* ============================================================
     Рисование: небо, солнце, лучи
     ============================================================ */
  function sunPosition() {
    return {
      x: S.w * 0.795 + S.lookPX * -6,
      y: S.h * 0.105 + S.lookPY * -5,
    };
  }

  function drawSky() {
    const sun = sunPosition();
    const g = ctx.createLinearGradient(0, 0, 0, S.horizon + 4);
    g.addColorStop(0, '#3f92c8');
    g.addColorStop(0.38, '#72badd');
    g.addColorStop(0.68, '#a9d7e6');
    g.addColorStop(0.88, '#e2e8d2');
    g.addColorStop(1, '#f8e8c6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S.w, S.horizon + 4);

    // ореол солнца
    const halo = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, S.h * 0.62);
    halo.addColorStop(0, 'rgba(255,250,226,0.9)');
    halo.addColorStop(0.06, 'rgba(255,240,194,0.42)');
    halo.addColorStop(0.24, 'rgba(255,229,168,0.13)');
    halo.addColorStop(0.62, 'rgba(255,222,158,0.04)');
    halo.addColorStop(1, 'rgba(255,220,160,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, S.w, S.horizon + 4);

    // диск
    const disc = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, S.h * 0.062);
    disc.addColorStop(0, 'rgba(255,254,246,1)');
    disc.addColorStop(0.42, 'rgba(255,251,231,0.92)');
    disc.addColorStop(0.75, 'rgba(255,246,206,0.4)');
    disc.addColorStop(1, 'rgba(255,240,188,0)');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, S.h * 0.062, 0, TAU);
    ctx.fill();
  }

  function drawClouds() {
    const t = S.t;
    const clouds = [
      { x: 0.16, y: 0.16, w: 0.17, h: 0.035, a: 0.3, sp: 3 },
      { x: 0.52, y: 0.1, w: 0.13, h: 0.026, a: 0.22, sp: 2 },
      { x: 0.9, y: 0.24, w: 0.2, h: 0.04, a: 0.26, sp: 4 },
    ];
    for (const c of clouds) {
      const span = S.w + S.w * 0.5;
      let x = (c.x * S.w + t * c.sp) % span;
      x -= S.w * 0.25;
      x += S.lookPX * -8;
      const y = c.y * S.h + S.lookPY * -3;
      const w = c.w * S.w;
      const h = c.h * S.h;
      const puffs = [
        [-w * 0.42, 0, 0.7],
        [-w * 0.12, -h * 0.55, 1],
        [w * 0.22, -h * 0.3, 0.85],
        [w * 0.48, h * 0.05, 0.6],
        [w * 0.05, h * 0.15, 0.9],
      ];
      for (const p of puffs) {
        const r = w * 0.24 * p[2];
        const cg = ctx.createRadialGradient(
          x + p[0],
          y + p[1],
          0,
          x + p[0],
          y + p[1],
          r
        );
        cg.addColorStop(0, 'rgba(255,252,244,' + c.a + ')');
        cg.addColorStop(1, 'rgba(255,252,244,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(x + p[0], y + p[1], r, 0, TAU);
        ctx.fill();
      }
    }
  }

  const RAYS_BACK = [
    { ang: -0.62, w: 0.2, a: 0.5, sp: 0.11, ph: 0.4 },
    { ang: -0.46, w: 0.12, a: 0.34, sp: 0.16, ph: 1.9 },
    { ang: -0.33, w: 0.16, a: 0.42, sp: 0.09, ph: 3.2 },
    { ang: -0.19, w: 0.09, a: 0.26, sp: 0.13, ph: 5.1 },
    { ang: -0.72, w: 0.1, a: 0.24, sp: 0.12, ph: 2.6 },
  ];
  const RAYS_FRONT = [
    { ang: -0.52, w: 0.05, a: 0.4, sp: 0.17, ph: 0.9 },
    { ang: -0.29, w: 0.035, a: 0.32, sp: 0.21, ph: 4.2 },
    { ang: -0.66, w: 0.04, a: 0.3, sp: 0.14, ph: 2.2 },
    { ang: -0.4, w: 0.024, a: 0.62, sp: 0.19, ph: 3.4 },
    { ang: -0.75, w: 0.018, a: 0.5, sp: 0.12, ph: 5.6 },
    { ang: -0.58, w: 0.014, a: 0.42, sp: 0.23, ph: 1.4 },
  ];

  function drawRays(kind) {
    const sun = sunPosition();
    const list = kind === 'back' ? RAYS_BACK : RAYS_FRONT;
    const spr = kind === 'back' ? S.sprites.beamWide : S.sprites.beamThin;
    if (!spr) return;
    const len = S.h * (kind === 'back' ? 1.55 : 1.2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const r of list) {
      const breathe = 0.62 + 0.38 * Math.sin(S.t * r.sp + r.ph) + 0.16 * S.wind;
      const alpha = clamp(r.a * breathe, 0, 0.75) * (kind === 'back' ? 0.72 : 0.92);
      if (alpha <= 0.005) continue;
      ctx.save();
      ctx.translate(sun.x, sun.y);
      ctx.rotate(r.ang + Math.sin(S.t * r.sp * 0.6 + r.ph) * 0.012);
      ctx.globalAlpha = alpha;
      const w = r.w * S.w;
      ctx.drawImage(spr, -w / 2, 0, w, len);
      ctx.restore();
    }
    ctx.restore();
  }

  /* ============================================================
     Рисование: дальний план
     ============================================================ */
  function drawHorizon() {
    // холмы
    const hillA = ctx.createLinearGradient(0, S.horizon - S.h * 0.1, 0, S.horizon + 4);
    hillA.addColorStop(0, 'rgba(190,214,178,0.5)');
    hillA.addColorStop(1, 'rgba(170,201,167,0.08)');
    ctx.fillStyle = hillA;
    ctx.beginPath();
    ctx.moveTo(0, S.horizon - S.h * 0.015);
    ctx.quadraticCurveTo(S.w * 0.18, S.horizon - S.h * 0.1, S.w * 0.42, S.horizon - S.h * 0.025);
    ctx.quadraticCurveTo(S.w * 0.66, S.horizon + S.h * 0.025, S.w, S.horizon - S.h * 0.065);
    ctx.lineTo(S.w, S.horizon + 8);
    ctx.lineTo(0, S.horizon + 8);
    ctx.closePath();
    ctx.fill();

    // дымка у горизонта
    const haze = ctx.createLinearGradient(0, S.horizon - S.h * 0.16, 0, S.horizon + 4);
    haze.addColorStop(0, 'rgba(255,244,214,0)');
    haze.addColorStop(1, 'rgba(255,241,210,0.55)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, S.horizon - S.h * 0.16, S.w, S.h * 0.16 + 4);

    const cam = S.camX * 0.075 + S.lookPX * 10;
    const loop = S.farLoop;
    const base = S.horizon;

    const drawLayer = (color, alpha, sc, toneMax, yOff) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      for (const c of S.farCrowns) {
        if (c.tone > toneMax) continue;
        let x = c.x - cam;
        x = ((x % loop) + loop) % loop;
        if (x < -90) x += loop;
        if (x < -90 || x > S.w + 90) continue;
        const h = c.h * sc;
        const y = base + (yOff || 0);
        ctx.beginPath();
        ctx.arc(x, y - h * 0.58, h * 0.54, 0, TAU);
        ctx.arc(x - c.w * 0.34, y - h * 0.4, h * 0.44, 0, TAU);
        ctx.arc(x + c.w * 0.34, y - h * 0.38, h * 0.42, 0, TAU);
        ctx.fill();
      }
    };
    drawLayer('#d3e5cb', 0.8, 1.3, 1.01, 2);
    drawLayer('#b3d1b2', 0.9, 0.98, 0.72, 1);
    drawLayer('#93b998', 0.75, 0.75, 0.4, 0);

    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(146,184,157,0.55)';
    ctx.fillRect(0, S.horizon - 1.5, S.w, 4);
  }

  function drawLawn() {
    const g = ctx.createLinearGradient(0, S.horizon - 6, 0, S.pathTop + 6);
    g.addColorStop(0, '#a6cd84');
    g.addColorStop(0.35, '#8cc06b');
    g.addColorStop(0.72, '#79b45c');
    g.addColorStop(1, '#6daa53');
    ctx.fillStyle = g;
    ctx.fillRect(0, S.horizon - 6, S.w, S.pathTop - S.horizon + 14);

    // мягкие полосы травы
    const cam = S.camX * 0.32 + S.lookPX * 9;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, S.horizon - 6, S.w, S.pathTop - S.horizon + 14);
    ctx.clip();
    for (let i = 0; i < 14; i++) {
      const y = S.horizon + ((i + 0.5) / 14) * (S.pathTop - S.horizon);
      const h = (S.pathTop - S.horizon) / 16;
      ctx.fillStyle = i % 2 ? 'rgba(48,104,52,0.07)' : 'rgba(226,246,190,0.09)';
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(S.w * 0.5, y - h * 0.4, S.w, y);
      ctx.lineTo(S.w, y + h);
      ctx.quadraticCurveTo(S.w * 0.5, y + h * 0.6, 0, y + h);
      ctx.closePath();
      ctx.fill();
    }

    // травинки
    const span = S.tile * 1.6;
    for (const tf of S.lawnTufts) {
      let x = tf.x - cam;
      x = ((x % span) + span) % span;
      if (x < -12) x += span;
      if (x > S.w + 12) x -= span;
      if (x < -12 || x > S.w + 12) continue;
      const y = S.horizon + 4 + tf.y * (S.pathTop - S.horizon - 4);
      const sway = Math.sin(S.t * 1.3 + tf.phase) * 1.2 * S.wind;
      ctx.strokeStyle = 'rgba(60,110,54,0.28)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + sway * 0.5, y - tf.h * 0.6, x + sway, y - tf.h);
      ctx.stroke();
    }

    // тёплый свет у горизонта
    const warm = ctx.createLinearGradient(S.w * 0.45, S.horizon, S.w * 1.1, S.pathTop);
    warm.addColorStop(0, 'rgba(255,232,168,0)');
    warm.addColorStop(0.6, 'rgba(255,230,160,0.14)');
    warm.addColorStop(1, 'rgba(255,230,160,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, S.horizon - 6, S.w, S.pathTop - S.horizon + 14);

    // длинные тени деревьев на газоне
    const shadowSpan = S.tile * 1.2;
    for (let i = 0; i < 5; i++) {
      const bx = (((i * 263.7 - S.camX * 0.5 + S.lookPX * 12) % shadowSpan) + shadowSpan) % shadowSpan;
      if (bx < -S.w * 0.3) continue;
      const yy = S.horizon + 8 + ((i * 0.23) % 0.8) * (S.pathTop - S.horizon);
      const rx = (60 + ((i * 43) % 70)) * S.k;
      const ry = (10 + ((i * 19) % 12)) * S.k;
      ctx.save();
      ctx.translate(bx - rx * 0.7, yy);
      ctx.rotate(-0.22);
      ctx.scale(1, ry / rx);
      const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      sg.addColorStop(0, 'rgba(46,86,54,0.13)');
      sg.addColorStop(1, 'rgba(46,86,54,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /* ============================================================
     Деревья, реквизит, дорожка
     ============================================================ */
  function drawMidTrees() {
    const cam = S.camX * 0.33 + S.lookPX * 15;
    const loop = S.tile;
    for (let layer = 0; layer < 2; layer++) {
      for (const tr of S.trees) {
        if ((layer === 0) !== !!tr.far) continue;
        let x = tr.x - cam;
        x = ((x % loop) + loop) % loop;
        const spr = tr.sprite;
        const h = tr.h;
        const w = spr._cssW * (h / spr._cssH);
        if (x < -w * 0.8) x += loop;
        if (x > S.w + w * 0.8) x -= loop;
        if (x < -w * 0.8 || x > S.w + w * 0.8) continue;

        const sway =
          (Math.sin(S.t * 0.62 * tr.speed + tr.phase) * 0.7 +
            Math.sin(S.t * 1.53 * tr.speed + tr.phase * 1.7) * 0.3) *
          0.017 *
          (0.4 + S.wind) *
          MOTION;
        ctx.save();
        ctx.translate(x, tr.base);
        ctx.rotate(sway + tr.lean);
        ctx.globalAlpha = tr.far ? 0.88 : 1;
        ctx.drawImage(spr, -w / 2, -h, w, h);
        ctx.restore();

        // контактная тень у ствола
        ctx.save();
        ctx.globalAlpha = 0.18;
        const sh = ctx.createRadialGradient(x, tr.base, 0, x, tr.base, w * 0.34);
        sh.addColorStop(0, 'rgba(40,72,46,0.5)');
        sh.addColorStop(1, 'rgba(40,72,46,0)');
        ctx.fillStyle = sh;
        ctx.beginPath();
        ctx.ellipse(x, tr.base + 1, w * 0.34, 7 * S.k, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawProps() {
    const cam = S.camX * 0.55 + S.lookPX * 20;
    const loop = S.tile;
    const base = S.pathTop + 6;
    for (const p of S.props) {
      let x = p.x - cam;
      x = ((x % loop) + loop) % loop;
      if (x < -260) x += loop;
      if (x > S.w + 260) x -= loop;
      if (x < -260 || x > S.w + 260) continue;

      if (p.type === 'lamp') {
        drawLamp(x, base, p.s * S.k);
      } else if (p.type === 'bench') {
        drawBench(x, base, p.s * S.k);
      } else {
        const spr = S.sprites.bush;
        const w = spr._cssW * p.s * 0.55;
        const h = spr._cssH * p.s * 0.55;
        ctx.save();
        ctx.translate(x, base + 2);
        ctx.drawImage(spr, -w / 2, -h, w, h);
        ctx.restore();
      }
    }
  }

  function drawLamp(x, base, s) {
    const h = 165 * s;
    ctx.save();
    ctx.translate(x, base);
    ctx.strokeStyle = '#33493c';
    ctx.fillStyle = '#33493c';
    ctx.lineWidth = Math.max(2, 3.4 * s);

    // тень
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#2c4a33';
    ctx.beginPath();
    ctx.ellipse(6 * s, 2 * s, 26 * s, 5 * s, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    // столб
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -h);
    ctx.stroke();
    // база
    ctx.beginPath();
    ctx.ellipse(0, 0, 7 * s, 3 * s, 0, 0, TAU);
    ctx.fill();
    // изгиб
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.quadraticCurveTo(2 * s, -h - 10 * s, 14 * s, -h - 12 * s);
    ctx.stroke();
    // плафон
    ctx.beginPath();
    ctx.moveTo(10 * s, -h - 13 * s);
    ctx.lineTo(22 * s, -h - 13 * s);
    ctx.lineTo(18 * s, -h - 4 * s);
    ctx.lineTo(14 * s, -h - 4 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawBench(x, base, s) {
    const w = 78 * s;
    const seatY = -26 * s;
    ctx.save();
    ctx.translate(x, base);

    // тень
    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = '#2c4a33';
    ctx.beginPath();
    ctx.ellipse(4 * s, 1 * s, w * 0.55, 5 * s, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#4a5b48';
    ctx.fillStyle = '#5a6a52';
    ctx.lineWidth = Math.max(1.4, 2.4 * s);
    // ножки
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, 0);
    ctx.lineTo(-w * 0.34, seatY);
    ctx.moveTo(w * 0.34, 0);
    ctx.lineTo(w * 0.34, seatY);
    ctx.stroke();
    // сиденье
    ctx.fillRect(-w * 0.5, seatY - 5 * s, w, 5 * s);
    // спинка
    ctx.fillStyle = '#54644d';
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(-w * 0.46, seatY - 22 * s + i * 6 * s, w * 0.92, 3.4 * s);
    }
    // подлокотники
    ctx.strokeStyle = '#465642';
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, seatY - 4 * s);
    ctx.lineTo(-w * 0.46, seatY - 24 * s);
    ctx.moveTo(w * 0.46, seatY - 4 * s);
    ctx.lineTo(w * 0.46, seatY - 24 * s);
    ctx.stroke();
    ctx.restore();
  }

  function drawPath() {
    const y0 = S.pathTop;
    const y1 = S.pathBottom;
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, '#c2b184');
    g.addColorStop(0.12, '#e6d6b1');
    g.addColorStop(0.5, '#f0e0bc');
    g.addColorStop(0.82, '#e2cfa7');
    g.addColorStop(1, '#c8b287');
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, S.w, y1 - y0);

    // светлая кромка сверху
    ctx.fillStyle = 'rgba(255,248,222,0.45)';
    ctx.fillRect(0, y0, S.w, 1.8);

    // горизонтальные штрихи текстуры
    const cam = S.camX + S.lookPX * 30;
    const span = S.tile * 1.6;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 34; i++) {
      const yy = y0 + ((i * 0.618 + 0.13) % 1) * (y1 - y0);
      let x = ((i * 271.3 - cam * 0.97) % span + span) % span;
      const len = (18 + ((i * 37) % 60)) * S.k;
      if (x < -len) x += span;
      if (x < -len || x > S.w + len) continue;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,250,232,0.16)' : 'rgba(140,118,82,0.1)';
      ctx.lineWidth = 1 + (i % 4) * 0.5;
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.lineTo(x + len, yy + 0.5);
      ctx.stroke();
    }
    ctx.restore();

    // камешки
    for (const p of S.pebbles) {
      let x = p.x - cam;
      x = ((x % span) + span) % span;
      if (x < -6) x += span;
      if (x < -6 || x > S.w + 6) continue;
      const y = y0 + p.y * (y1 - y0);
      const r = p.r * S.k;
      ctx.fillStyle = p.light
        ? 'rgba(255,249,228,' + p.a * 1.4 + ')'
        : 'rgba(122,104,74,' + p.a + ')';
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.8, r, 0, 0, TAU);
      ctx.fill();
    }

    // следы колёс вдоль дорожки
    ctx.save();
    ctx.strokeStyle = 'rgba(146,124,88,0.13)';
    ctx.lineWidth = 9 * S.k;
    for (const off of [0.34, 0.78]) {
      const yy = y0 + off * (y1 - y0);
      ctx.beginPath();
      ctx.moveTo(-10, yy);
      ctx.bezierCurveTo(S.w * 0.3, yy - 2.5, S.w * 0.7, yy + 2.5, S.w + 10, yy);
      ctx.stroke();
    }
    ctx.restore();

    // опавшие листья
    for (let i = 0; i < 22; i++) {
      let x = ((i * 187.3 - cam * 1.02) % span + span) % span;
      if (x < -20) x += span;
      if (x < -20 || x > S.w + 20) continue;
      const yy = y0 + ((i * 0.37 + 0.11) % 1) * (y1 - y0);
      const sc = (0.8 + ((i * 13) % 7) * 0.12) * S.k;
      ctx.save();
      ctx.translate(x, yy);
      ctx.rotate(i * 1.7);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(196,156,66,0.55)' : 'rgba(140,146,74,0.5)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.4 * sc, 2.3 * sc, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // травинки на кромке
    const fringeSpan = S.tile * 0.9;
    for (let i = 0; i < 46; i++) {
      let x = ((i * 97.7 - S.camX * 0.92 + S.lookPX * 26) % fringeSpan + fringeSpan) % fringeSpan;
      const yy = y0 + ((i * 13) % 5);
      const h = 3 + ((i * 29) % 9);
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(120,170,96,0.7)' : 'rgba(74,130,72,0.6)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.quadraticCurveTo(x + 1, yy - h * 0.6, x + 2 + Math.sin(S.t * 1.5 + i) * 2, yy - h);
      ctx.stroke();
    }
  }

  function drawPathLight() {
    const cam = S.camX * 0.92 + S.lookPX * 30;
    const span = S.tile * 1.3;
    const y0 = S.pathTop;
    const y1 = S.pathBottom;

    // мягкие тени от листвы
    ctx.save();
    for (let i = 0; i < 7; i++) {
      const baseX = ((i * 223.1 - cam * 0.86) % span + span) % span;
      if (baseX < -220) continue;
      const yy = y0 + (0.14 + ((i * 0.37) % 0.7)) * (y1 - y0);
      const rx = (48 + ((i * 41) % 60)) * S.k;
      const ry = (9 + ((i * 17) % 14)) * S.k;
      ctx.save();
      ctx.translate(baseX, yy);
      ctx.scale(1, ry / rx);
      const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      sg.addColorStop(0, 'rgba(64,92,58,0.12)');
      sg.addColorStop(1, 'rgba(64,92,58,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const s of S.lightSpots) {
      let x = s.x - cam;
      x = ((x % span) + span) % span;
      if (x < -200) x += span;
      if (x < -200 || x > S.w + 200) continue;
      const y = y0 + s.y * (y1 - y0);
      const a = s.a * (0.75 + 0.25 * Math.sin(S.t * 0.7 + s.phase));
      const rx = s.rx * S.k;
      const ry = s.ry * S.k;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx / ry, 1);
      const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
      rg.addColorStop(0, 'rgba(255,246,206,' + a + ')');
      rg.addColorStop(0.55, 'rgba(255,238,186,' + a * 0.55 + ')');
      rg.addColorStop(1, 'rgba(255,236,180,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, ry, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /* ============================================================
     Велосипедист
     ============================================================ */
  function ik(hip, foot, l1, l2, bend) {
    const dx = foot.x - hip.x;
    const dy = foot.y - hip.y;
    const d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.5, l1 + l2 - 0.5);
    const base = Math.atan2(dy, dx);
    const cos = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const a = Math.acos(cos);
    return {
      x: hip.x + Math.cos(base - bend * a) * l1,
      y: hip.y + Math.sin(base - bend * a) * l1,
    };
  }

  function limb(a, b, width, color, cap) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = cap || 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  function drawWheel(x, y, r, spin) {
    // шина
    ctx.strokeStyle = '#28302b';
    ctx.lineWidth = r * 0.17;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.92, 0, TAU);
    ctx.stroke();

    // обод
    ctx.strokeStyle = '#e6ece2';
    ctx.lineWidth = r * 0.06;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.79, 0, TAU);
    ctx.stroke();

    // спицы
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin);
    ctx.strokeStyle = 'rgba(240,246,238,0.55)';
    ctx.lineWidth = r * 0.032;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16);
      ctx.lineTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78);
      ctx.stroke();
    }
    ctx.restore();

    // ступица
    ctx.fillStyle = '#5f6d63';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.1, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(x - r * 0.03, y - r * 0.03, r * 0.045, 0, TAU);
    ctx.fill();
  }

  function fender(x, y, r, a0, a1) {
    ctx.strokeStyle = '#f4ead2';
    ctx.lineWidth = r * 0.13;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, r * 1.1, a0, a1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,104,70,0.35)';
    ctx.lineWidth = r * 0.04;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.12, a0, a1);
    ctx.stroke();
  }

  function drawCyclist() {
    const s = S.bikeScale;
    const crank = S.t * TAU * 1.42;
    const bob = (Math.sin(crank * 2) * 1.1 + Math.sin(crank * 2 + 1.9) * 0.45) * MOTION;
    const look = S.look;
    const bx = S.bikeX + S.lookPX * 5;
    const by = S.bikeY + bob * s;

    // тень на дорожке
    softEllipse(S.bikeX + 6 * s, S.bikeY + 2 * s, 104 * s, 12 * s, 'rgba(50,70,46,0.3)', 'rgba(50,70,46,0)');
    softEllipse(S.bikeX - 26 * s, S.bikeY + 4 * s, 62 * s, 7 * s, 'rgba(50,70,46,0.2)', 'rgba(50,70,46,0)');

    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(s, s);

    const spin = S.camX / (26.5 * s);
    const R = 26.5;
    const rear = { x: -54, y: -R };
    const front = { x: 56, y: -R };
    const bb = { x: 0, y: -25 };
    const saddle = { x: -16, y: -65 };
    const head = { x: 38, y: -56 };
    const grip = { x: 47, y: -66 };

    const pedalA = { x: bb.x + Math.cos(crank) * 13, y: bb.y + Math.sin(crank) * 13 };
    const pedalB = { x: bb.x + Math.cos(crank + Math.PI) * 13, y: bb.y + Math.sin(crank + Math.PI) * 13 };
    const hip = { x: -14, y: -68 };
    const shoulder = { x: 13 + look * 1.4, y: -103 };
    const hand = { x: grip.x, y: grip.y - 1 };
    const kneeFar = ik(hip, pedalB, 29, 31, 1);
    const kneeNear = ik(hip, pedalA, 29, 31, 1);

    /* --- дальняя педаль --- */
    limb({ x: bb.x, y: bb.y }, pedalB, 2.4, '#8f9c92');
    drawPedal(pedalB.x, pedalB.y);

    /* --- колёса --- */
    drawWheel(rear.x, rear.y, R, spin);
    drawWheel(front.x, front.y, R, spin);

    /* --- крылья --- */
    fender(rear.x, rear.y, R, Math.PI * 1.02, Math.PI * 1.86);
    fender(front.x, front.y, R, Math.PI * 1.08, Math.PI * 1.92);

    /* --- рама --- */
    const frame = '#1f6f68';
    const frameLight = '#2f9488';
    const lw = 3.4;
    ctx.lineCap = 'round';
    const tube = (a, b, w, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };
    // заднее колесо -> каретка -> подседельная
    tube(rear, bb, lw, frame);
    tube(bb, { x: saddle.x + 1, y: saddle.y - 1 }, lw, frame);
    tube({ x: saddle.x + 1, y: saddle.y - 1 }, rear, lw, frame);
    tube({ x: saddle.x + 1, y: saddle.y - 2 }, head, lw * 1.05, frame);
    tube(bb, head, lw * 1.15, frame);
    // вилка
    ctx.strokeStyle = frame;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(head.x, head.y);
    ctx.quadraticCurveTo(head.x + 10, head.y + 12, front.x, front.y);
    ctx.stroke();
    // руль
    ctx.strokeStyle = '#d8dfd6';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(head.x, head.y);
    ctx.lineTo(head.x + 2, head.y - 9);
    ctx.quadraticCurveTo(head.x + 7, head.y - 11, grip.x, grip.y);
    ctx.stroke();
    // грипса
    ctx.strokeStyle = '#7a5236';
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(grip.x - 4, grip.y + 0.5);
    ctx.lineTo(grip.x + 3, grip.y - 1.2);
    ctx.stroke();

    // блик на раме
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = frameLight;
    ctx.lineWidth = 1.1;
    tube({ x: bb.x + 0.6, y: bb.y - 1.6 }, { x: head.x - 1, y: head.y - 1.6 }, 1.1, frameLight);
    ctx.restore();

    // седло
    ctx.fillStyle = '#6e4b33';
    ctx.beginPath();
    ctx.moveTo(saddle.x - 8, saddle.y - 1);
    ctx.quadraticCurveTo(saddle.x - 2, saddle.y - 5, saddle.x + 8, saddle.y - 2.5);
    ctx.quadraticCurveTo(saddle.x + 2, saddle.y + 1.5, saddle.x - 8, saddle.y + 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,235,200,0.35)';
    ctx.beginPath();
    ctx.ellipse(saddle.x + 1, saddle.y - 3.2, 6, 1.4, -0.12, 0, TAU);
    ctx.fill();

    /* --- цепь и звезда --- */
    ctx.strokeStyle = 'rgba(58,66,60,0.8)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(bb.x, bb.y - 5.5);
    ctx.lineTo(rear.x, rear.y - 2.4);
    ctx.moveTo(bb.x, bb.y + 5.5);
    ctx.lineTo(rear.x, rear.y + 2.4);
    ctx.stroke();
    ctx.fillStyle = '#8f9c92';
    ctx.beginPath();
    ctx.arc(bb.x, bb.y, 5.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#5d6a60';
    ctx.beginPath();
    ctx.arc(bb.x, bb.y, 2.4, 0, TAU);
    ctx.fill();

    /* --- дальняя нога --- */
    limb({ x: hip.x - 2, y: hip.y + 2 }, { x: kneeFar.x - 2.5, y: kneeFar.y + 1 }, 8.4, '#243d57');
    limb(
      { x: kneeFar.x - 2.5, y: kneeFar.y + 1 },
      { x: pedalB.x - 2, y: pedalB.y - 1 },
      6.6,
      '#1e3650'
    );
    drawShoe(pedalB.x - 2, pedalB.y, 0.9, '#1f2b27');

    /* --- ближняя нога --- */
    limb({ x: bb.x, y: bb.y }, pedalA, 2.6, '#c6cfc6');
    drawPedal(pedalA.x, pedalA.y);
    limb(hip, kneeNear, 9.4, '#33506b');
    limb(kneeNear, { x: pedalA.x, y: pedalA.y - 1 }, 7.4, '#2b4560');
    drawShoe(pedalA.x, pedalA.y, 1, '#2e3a34');

    /* --- шарф --- */
    drawScarf(look);

    /* --- корпус --- */
    ctx.save();
    ctx.strokeStyle = '#f6efdd';
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(hip.x + 2, hip.y + 1);
    ctx.quadraticCurveTo(lerp(hip.x, shoulder.x, 0.55) + look * 0.8, lerp(hip.y, shoulder.y, 0.5) + 1, shoulder.x, shoulder.y);
    ctx.stroke();

    // объём
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#c9b48f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(hip.x + 6, hip.y + 5);
    ctx.quadraticCurveTo(shoulder.x - 2, lerp(hip.y, shoulder.y, 0.5) + 6, shoulder.x + 2, shoulder.y + 5);
    ctx.stroke();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#fffdf4';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(hip.x - 1, hip.y - 6);
    ctx.quadraticCurveTo(lerp(hip.x, shoulder.x, 0.6), lerp(hip.y, shoulder.y, 0.55) - 5, shoulder.x - 2, shoulder.y - 6);
    ctx.stroke();
    ctx.restore();

    // воротник
    ctx.fillStyle = '#e8dfc7';
    ctx.beginPath();
    ctx.ellipse(shoulder.x - 1, shoulder.y - 1, 5.5, 3.4, -0.5, 0, TAU);
    ctx.fill();

    /* --- голова --- */
    drawHead(shoulder, look, crank, bob);

    /* --- руки --- */
    drawArm(shoulder, hand, true, look);
    drawArm(shoulder, hand, false, look);

    ctx.restore();
  }

  function drawShoe(x, y, k, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(2.2 * k, -1.4 * k, 6.2 * k, 3 * k, -0.08, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.ellipse(2 * k, -2.8 * k, 4.4 * k, 1.1 * k, -0.08, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawPedal(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#3b453f';
    ctx.fillRect(-3.6, -0.6, 7.2, 2.6);
    ctx.restore();
  }

  function drawScarf(look) {
    const pts = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const wob = Math.sin(S.t * 6.2 - u * 3.6 + 0.4) * u * 4.6 * MOTION;
      const wob2 = Math.sin(S.t * 2.4 + u * 2.2) * u * 2.2;
      pts.push({
        x: 12 - u * 33 - look * 1.5,
        y: -108 + u * 7 + wob + wob2,
        w: 4.6 * (1 - u * 0.72),
      });
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y - pts[0].w);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y - pts[i].w);
    }
    for (let i = pts.length - 1; i >= 0; i--) {
      ctx.lineTo(pts[i].x, pts[i].y + pts[i].w);
    }
    ctx.closePath();
    ctx.fillStyle = '#f0a53c';
    ctx.fill();
    // тень складки
    ctx.strokeStyle = 'rgba(184,110,32,0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y + pts[i].w * 0.35);
    }
    ctx.stroke();
  }

  function drawArm(shoulder, hand, near, look) {
    const sh = { x: shoulder.x + (near ? 2.5 : -1.5), y: shoulder.y + (near ? 0.5 : -1) + look * 0.4 };
    const hd = { x: hand.x + (near ? 0 : -2), y: hand.y + (near ? 0 : 1.5) };
    const elbow = ik(sh, hd, 24, 25, -1);

    if (!near) {
      limb(sh, elbow, 7.4, '#d9cfb6');
      limb(elbow, hd, 5.6, '#dcb08a');
    } else {
      limb(sh, elbow, 8.4, '#f3ecda');
      limb(elbow, hd, 6.4, '#f0c49c');
      // ладонь
      ctx.fillStyle = '#eabb92';
      ctx.beginPath();
      ctx.arc(hd.x, hd.y, 3.1, 0, TAU);
      ctx.fill();
      // манжета
      ctx.strokeStyle = '#e6dcc4';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(elbow.x + (hd.x - elbow.x) * 0.42, elbow.y + (hd.y - elbow.y) * 0.42);
      ctx.lineTo(elbow.x + (hd.x - elbow.x) * 0.56, elbow.y + (hd.y - elbow.y) * 0.56);
      ctx.stroke();
    }
  }

  function drawHead(shoulder, look, crank, bob) {
    const pivot = { x: 19, y: -107 };
    ctx.save();
    ctx.translate(pivot.x, pivot.y);
    ctx.rotate(look * 0.26);
    ctx.translate(-pivot.x, -pivot.y);

    const hx = 24 + look * 1.8;
    const hy = -117 + Math.sin(crank * 2 + 0.6) * 0.6 * MOTION;
    const turn = look;

    // шея
    limb({ x: 16, y: -104 }, { x: hx - 4, y: hy + 5 }, 5.6, '#e8b98f');

    // волосы сзади
    ctx.fillStyle = '#463127';
    ctx.beginPath();
    ctx.ellipse(hx - 4.5 - turn * 1.4, hy - 0.5, 7.4, 6.6, -0.2, 0, TAU);
    ctx.fill();

    // голова
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath();
    ctx.ellipse(hx, hy, 9.4, 8.8, 0.06, 0, TAU);
    ctx.fill();

    // ухо
    ctx.fillStyle = '#e3ae83';
    ctx.beginPath();
    ctx.ellipse(hx - 5.6 + turn * 1.8, hy + 1.4, 2.2, 2.9, 0.1, 0, TAU);
    ctx.fill();

    // нос
    const noseX = hx + 8.2 + turn * 2.6;
    ctx.fillStyle = '#ecb98d';
    ctx.beginPath();
    ctx.moveTo(noseX - 2.2, hy + 0.4);
    ctx.quadraticCurveTo(noseX + 2.6, hy + 1.8, noseX - 0.4, hy + 3.6);
    ctx.closePath();
    ctx.fill();

    // очки
    const gx = hx + 1.4 + turn * 4.2;
    ctx.fillStyle = '#2e393b';
    roundRect(gx, hy - 2.6, 8.6, 4.4, 1.9);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    roundRect(gx + 1, hy - 1.9, 3.2, 1.1, 0.5);
    ctx.fill();
    // дужка
    ctx.strokeStyle = '#2e393b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(gx, hy - 1.9);
    ctx.quadraticCurveTo(gx - 4, hy - 2.6, hx - 3.4, hy - 0.4);
    ctx.stroke();

    // рот
    ctx.strokeStyle = '#b9754f';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const mx = hx + 5.2 + turn * 1.9;
    ctx.moveTo(mx - 2.2, hy + 5.1);
    ctx.quadraticCurveTo(mx, hy + 6.2, mx + 2.2, hy + 4.9);
    ctx.stroke();

    // шлем
    ctx.fillStyle = '#e2603f';
    ctx.beginPath();
    ctx.ellipse(hx - 0.6, hy - 3.2, 10.6, 8.6, -0.14, Math.PI * 0.94, Math.PI * 2.08);
    ctx.closePath();
    ctx.fill();
    // козырёк
    ctx.beginPath();
    ctx.moveTo(hx + 8.6, hy - 2.4);
    ctx.quadraticCurveTo(hx + 12.4, hy - 2, hx + 11.6, hy + 0.4);
    ctx.lineTo(hx + 7.6, hy + 0.6);
    ctx.closePath();
    ctx.fill();
    // блик на шлеме
    ctx.strokeStyle = 'rgba(255,214,188,0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(hx - 0.8, hy - 3.4, 8.2, Math.PI * 1.18, Math.PI * 1.62);
    ctx.stroke();
    // вентиляционные линии
    ctx.strokeStyle = 'rgba(160,60,38,0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx - 5.6, hy - 8.6);
    ctx.quadraticCurveTo(hx - 4.4, hy - 5.6, hx - 5, hy - 3.6);
    ctx.moveTo(hx - 0.8, hy - 9.8);
    ctx.quadraticCurveTo(hx + 0.4, hy - 6, hx - 0.2, hy - 4);
    ctx.stroke();
    // ремешок
    ctx.strokeStyle = 'rgba(120,90,72,0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx - 6.2, hy + 1.6);
    ctx.quadraticCurveTo(hx - 3.8, hy + 6.4, hx + 1.4, hy + 7.2);
    ctx.stroke();

    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function softEllipse(x, y, rx, ry, inner, outer) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / Math.max(0.001, rx));
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, inner);
    g.addColorStop(0.55, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /* ============================================================
     Передний план
     ============================================================ */
  function drawForeground() {
    const k = S.k;
    const top = S.pathBottom + 2;

    // основная масса ближней травы с живой кромкой
    const g = ctx.createLinearGradient(0, top - 16, 0, S.h);
    g.addColorStop(0, 'rgba(94,158,88,0)');
    g.addColorStop(0.24, 'rgba(70,134,72,0.7)');
    g.addColorStop(0.58, 'rgba(48,106,60,0.95)');
    g.addColorStop(1, '#245434');

    const camEdge = S.camX * 1.3 + S.lookPX * 24;
    ctx.beginPath();
    ctx.moveTo(-10, top + 24);
    for (let x = -10; x <= S.w + 20; x += 12) {
      const y =
        top +
        8 +
        Math.sin((x + camEdge) * 0.011) * 5 +
        Math.sin((x + camEdge) * 0.041 + 1.7) * 2.5;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(S.w + 20, S.h + 4);
    ctx.lineTo(-10, S.h + 4);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();

    // мягкая кромка травы на стыке с дорожкой
    const camEdgeB = S.camX * 1.34 + S.lookPX * 25;
    const spanEdge = S.tile * 1.6;
    for (const b of S.edgeBlades) {
      let x = b.x - camEdgeB;
      x = ((x % spanEdge) + spanEdge) % spanEdge;
      if (x < -20) x += spanEdge;
      if (x < -20 || x > S.w + 20) continue;
      const yBase = top + 3 + b.y * 12;
      const sway = Math.sin(S.t * 1.8 + b.phase) * 2 + S.wind * 4;
      const h = b.h * k;
      ctx.fillStyle =
        b.tone > 0.7
          ? 'rgba(120,174,96,0.85)'
          : b.tone > 0.35
          ? 'rgba(64,124,68,0.9)'
          : 'rgba(40,94,54,0.95)';
      ctx.beginPath();
      ctx.moveTo(x - b.w * 0.5, yBase);
      ctx.quadraticCurveTo(x + sway * 0.4, yBase - h * 0.6, x + sway, yBase - h);
      ctx.quadraticCurveTo(x + sway * 0.2 + b.w * 0.5, yBase - h * 0.4, x + b.w * 0.5, yBase);
      ctx.closePath();
      ctx.fill();
    }

    // средний ряд травы на кромке
    const camMid = S.camX * 1.24 + S.lookPX * 25;
    const spanMid = S.tile * 1.55;
    for (const b of S.bladesMid) {
      let x = b.x - camMid;
      x = ((x % spanMid) + spanMid) % spanMid;
      if (x < -40) x += spanMid;
      if (x < -40 || x > S.w + 40) continue;
      const yBase = top + 8 + b.y * 26;
      const sway = Math.sin(S.t * 1.6 + b.phase) * 3 + S.wind * 6;
      const h = b.h * k;
      ctx.fillStyle =
        b.tone > 0.72
          ? 'rgba(120,176,96,0.72)'
          : b.tone > 0.4
          ? 'rgba(70,132,72,0.8)'
          : 'rgba(46,104,58,0.88)';
      ctx.beginPath();
      ctx.moveTo(x - b.w * 0.5, yBase);
      ctx.quadraticCurveTo(x + sway * 0.4, yBase - h * 0.6, x + sway, yBase - h);
      ctx.quadraticCurveTo(x + sway * 0.2 + b.w * 0.5, yBase - h * 0.42, x + b.w * 0.5, yBase);
      ctx.closePath();
      ctx.fill();
    }

    const cam = S.camX * 1.85 + S.lookPX * 34;
    const span = S.tile * 1.9;

    // ближние травинки
    for (const b of S.blades) {
      let x = b.x - cam;
      x = ((x % span) + span) % span;
      if (x < -60) x += span;
      if (x < -60 || x > S.w + 60) continue;
      const yBase = S.pathBottom - 4 + b.y * (S.h - S.pathBottom + 10);
      const sway = (Math.sin(S.t * 1.9 + b.phase) * 4 + S.wind * 9) * MOTION;
      const h = b.h * k;
      const lean = (b.lean * k) / 16 * 2 + sway * 0.6;
      const light = b.tone > 0.78;

      const blade = (bx, byy, bh, bw, bl, color) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(bx - bw * 0.5, byy);
        ctx.quadraticCurveTo(bx + bl * 0.4, byy - bh * 0.6, bx + bl, byy - bh);
        ctx.quadraticCurveTo(bx + bl * 0.2 + bw * 0.5, byy - bh * 0.42, bx + bw * 0.5, byy);
        ctx.closePath();
        ctx.fill();
      };

      const base = light
        ? 'rgba(146,196,110,0.95)'
        : b.tone > 0.5
        ? 'rgba(66,132,74,0.97)'
        : b.tone > 0.26
        ? 'rgba(44,104,58,1)'
        : 'rgba(28,78,46,1)';

      blade(x, yBase, h, b.w, lean, base);
      blade(
        x + b.w * 1.2 + 2,
        yBase + 2,
        h * (0.62 + b.tone * 0.2),
        b.w * 0.8,
        lean * 1.5 + 4,
        light ? 'rgba(112,170,92,0.9)' : 'rgba(40,98,54,0.95)'
      );
      blade(
        x - b.w * 1.1 - 2,
        yBase + 1,
        h * (0.7 + (1 - b.tone) * 0.2),
        b.w * 0.85,
        lean * 0.6 - 4,
        light ? 'rgba(96,158,82,0.9)' : 'rgba(52,116,64,0.95)'
      );

      if (light) {
        ctx.strokeStyle = 'rgba(206,238,156,0.5)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + 0.5, yBase - 1);
        ctx.quadraticCurveTo(x + lean * 0.4, yBase - h * 0.6, x + lean + sway * 0.3, yBase - h);
        ctx.stroke();
      }
    }

    // цветы
    for (const f of S.flowers) {
      let x = f.x - cam * 0.94;
      x = ((x % span) + span) % span;
      if (x < -40) x += span;
      if (x < -40 || x > S.w + 40) continue;
      const y = S.pathBottom + 2 + f.y * (S.h - S.pathBottom);
      const sway = Math.sin(S.t * 1.6 + f.phase) * 2.4 + S.wind * 3;
      const sc = f.s * S.k;
      ctx.strokeStyle = 'rgba(52,110,60,0.9)';
      ctx.lineWidth = 1.6 * sc;
      ctx.beginPath();
      ctx.moveTo(x, y + 12 * sc);
      ctx.quadraticCurveTo(x + sway * 0.5, y + 4 * sc, x + sway, y);
      ctx.stroke();
      if (f.kind === 'daisy') {
        ctx.fillStyle = 'rgba(255,253,242,0.95)';
        for (let p = 0; p < 6; p++) {
          const a = (p / 6) * TAU + f.phase;
          ctx.beginPath();
          ctx.ellipse(
            x + sway + Math.cos(a) * 3.4 * sc,
            y + Math.sin(a) * 3.4 * sc,
            2.6 * sc,
            1.5 * sc,
            a,
            0,
            TAU
          );
          ctx.fill();
        }
        ctx.fillStyle = '#f2c13c';
        ctx.beginPath();
        ctx.arc(x + sway, y, 1.9 * sc, 0, TAU);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(236,183,64,0.95)';
        for (let p = 0; p < 4; p++) {
          const a = (p / 4) * TAU + f.phase;
          ctx.beginPath();
          ctx.ellipse(
            x + sway + Math.cos(a) * 2.6 * sc,
            y + Math.sin(a) * 2.6 * sc,
            2.4 * sc,
            2 * sc,
            a,
            0,
            TAU
          );
          ctx.fill();
        }
        ctx.fillStyle = '#b3732e';
        ctx.beginPath();
        ctx.arc(x + sway, y, 1.4 * sc, 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawFraming() {
    const sway = (0.0035 + S.wind * 0.004) * Math.sin(S.t * 0.55) * MOTION;
    ctx.save();
    ctx.globalAlpha = 0.92;
    if (S.sprites.frameL) {
      ctx.save();
      ctx.translate(-S.w * 0.015, -S.h * 0.02);
      ctx.rotate(sway);
      ctx.drawImage(S.sprites.frameL, 0, 0, S.sprites.frameL._cssW, S.sprites.frameL._cssH);
      ctx.restore();
    }
    if (S.sprites.frameR) {
      ctx.save();
      ctx.globalAlpha = 0.7;
      ctx.translate(S.w * 1.005, -S.h * 0.03);
      ctx.rotate(-sway * 1.3);
      ctx.scale(-1, 1);
      ctx.drawImage(S.sprites.frameR, 0, 0, S.sprites.frameR._cssW, S.sprites.frameR._cssH);
      ctx.restore();
    }
    ctx.restore();
  }

  /* ============================================================
     Птицы, листья, пыль
     ============================================================ */
  function drawBird(b) {
    const flap = Math.sin(S.t * b.flapSpeed + b.flapPhase);
    const s = b.s;
    const w = 15 * s;
    const h = 5.5 * s;
    const lift = flap * 8 * s;

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.sin(S.t * 0.7 + b.flapPhase) * 0.06 + b.vy * 0.0015);
    ctx.scale(b.dir, 1);
    ctx.globalAlpha = b.alpha;
    ctx.fillStyle = b.color;

    // хвост
    ctx.beginPath();
    ctx.moveTo(-2 * s, 0);
    ctx.lineTo(-8 * s, 1.5 * s);
    ctx.lineTo(-7.4 * s, -1 * s);
    ctx.closePath();
    ctx.fill();

    // крылья
    ctx.beginPath();
    ctx.moveTo(0, 0.5 * s);
    ctx.quadraticCurveTo(w * 0.45, -h * 1.5 - lift, w, -h * 0.9 - lift * 1.1);
    ctx.quadraticCurveTo(w * 0.5, h * 0.4 - lift * 0.35, 0, 1.7 * s);
    ctx.quadraticCurveTo(-w * 0.5, h * 0.4 - lift * 0.35, -w, -h * 0.9 - lift * 1.1);
    ctx.quadraticCurveTo(-w * 0.45, -h * 1.5 - lift, 0, 0.5 * s);
    ctx.closePath();
    ctx.fill();

    // тело и голова
    ctx.beginPath();
    ctx.ellipse(0.6 * s, 0.2 * s, 3.3 * s, 1.9 * s, 0.05, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(3.2 * s, -0.7 * s, 1.5 * s, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  function drawBirds() {
    for (const b of S.birds) drawBird(b);
  }

  function drawLeaf(l) {
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(l.rot);
    ctx.globalAlpha = l.alpha;
    ctx.fillStyle = l.color;
    ctx.beginPath();
    ctx.moveTo(-l.size, 0);
    ctx.quadraticCurveTo(0, -l.size * 0.72, l.size, 0);
    ctx.quadraticCurveTo(0, l.size * 0.72, -l.size, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,80,40,0.35)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-l.size * 0.8, 0);
    ctx.lineTo(l.size * 0.8, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawLeaves() {
    for (const l of S.leaves) drawLeaf(l);
  }

  function drawPuffs() {
    for (const p of S.puffs) {
      const k = p.life / p.maxLife;
      const r = p.r * (1.6 - k * 0.7);
      const a = 0.16 * k;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, 'rgba(236,226,200,' + a + ')');
      g.addColorStop(1, 'rgba(236,226,200,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
    }
  }

  function drawMotes() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of S.motes) {
      ctx.fillStyle = 'rgba(255,244,200,' + m.a * (0.6 + 0.4 * Math.sin(S.t * 2 + m.phase)) + ')';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ============================================================
     Финал: тёплый градиент + виньетка
     ============================================================ */
  function drawGrade() {
    const sun = sunPosition();
    const warm = ctx.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, S.h * 1.0);
    warm.addColorStop(0, 'rgba(255,226,160,0.14)');
    warm.addColorStop(0.45, 'rgba(255,214,150,0.05)');
    warm.addColorStop(1, 'rgba(255,208,140,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, S.w, S.h);

    const vig = ctx.createRadialGradient(
      S.w * 0.5,
      S.h * 0.48,
      Math.min(S.w, S.h) * 0.28,
      S.w * 0.5,
      S.h * 0.5,
      Math.max(S.w, S.h) * 0.78
    );
    vig.addColorStop(0, 'rgba(22,44,26,0)');
    vig.addColorStop(0.72, 'rgba(22,44,26,0.08)');
    vig.addColorStop(1, 'rgba(16,36,22,0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, S.w, S.h);
  }

  /* ============================================================
     Обновление
     ============================================================ */
  function update(dt) {
    S.t += dt;

    const gustTarget =
      0.55 +
      0.26 * Math.sin(S.t * 0.31) +
      0.12 * Math.sin(S.t * 0.83 + 1.2) +
      0.22 * Math.max(0, Math.sin(S.t * 0.107 + 0.6));
    S.wind = lerp(S.wind, clamp(gustTarget, 0.15, 1.2), Math.min(1, dt * 1.4));

    const baseSpeed = reduceMotion ? 130 : 205;
    S.speed = baseSpeed * S.k * (1 + 0.05 * Math.sin(S.t * 0.37)) * (1 + 0.03 * Math.sin(S.t * 1.1));
    S.camX += S.speed * dt;

    // плавный параллакс от курсора
    S.lookPX = lerp(S.lookPX, (S.pointerX - 0.5) * 2, Math.min(1, dt * 2.4));
    S.lookPY = lerp(S.lookPY, (S.pointerY - 0.5) * 2, Math.min(1, dt * 2.4));

    // взгляды по сторонам
    S.lookTimer -= dt;
    if (S.lookTimer <= 0) {
      const seq = [1, 0.35, -0.9, 0, 0.7, -0.55, 0];
      S.lookStep = (S.lookStep + 1) % seq.length;
      const amp = 0.7 + Math.random() * 0.3;
      S.lookTarget = seq[S.lookStep] * amp;
      S.lookTimer = 1.5 + Math.random() * 2.4;
    }
    S.look = lerp(S.look, S.lookTarget, Math.min(1, dt * 4.2));

    // птицы
    for (const b of S.birds) {
      b.x += b.vx * dt * (reduceMotion ? 0.7 : 1);
      b.y = b.baseY + Math.sin(S.t * b.bobFreq + b.flapPhase) * b.bobAmp;
      if (b.vy) {
        b.baseY += b.vy * dt;
        b.vy *= 0.6;
        b.vy = Math.abs(b.vy) < 0.5 ? 0 : b.vy;
        b.y = b.baseY + Math.sin(S.t * b.bobFreq + b.flapPhase) * b.bobAmp * 0.4;
      }
      const margin = 120;
      if (b.vx > 0 && b.x > S.w + margin) {
        b.x = -margin;
        b.baseY = S.h * (0.1 + Math.random() * 0.3);
        b.flapPhase = Math.random() * TAU;
      } else if (b.vx < 0 && b.x < -margin) {
        b.x = S.w + margin;
        b.baseY = S.h * (0.1 + Math.random() * 0.3);
        b.flapPhase = Math.random() * TAU;
      }
    }

    // листья
    for (const l of S.leaves) {
      l.y += l.vy * dt;
      l.x += (l.vx + Math.sin(S.t * l.swayFreq + l.phase) * l.sway) * dt;
      l.rot += l.vr * dt;
      if (l.y > S.h + 30) {
        l.y = -20;
        l.x = Math.random() * S.w;
        l.phase = Math.random() * TAU;
      }
      if (l.x < -40) l.x = S.w + 30;
      if (l.x > S.w + 40) l.x = -30;
    }

    // пыль
    for (const m of S.motes) {
      m.x += (m.vx + Math.sin(S.t * 0.6 + m.phase) * 6) * dt;
      m.y += m.vy * dt;
      if (m.y < -10) {
        m.y = S.h * 0.75;
        m.x = Math.random() * S.w;
      }
      if (m.x > S.w + 10) m.x = -10;
    }

    // пыль из-под колеса
    S.puffTimer -= dt;
    if (S.puffTimer <= 0) {
      S.puffTimer = 0.11;
      const s = S.bikeScale;
      S.puffs.push({
        x: S.bikeX - 56 * s,
        y: S.bikeY - 2 * s,
        r: (7 + Math.random() * 6) * s,
        life: 0.75,
        maxLife: 0.75,
      });
    }
    for (let i = S.puffs.length - 1; i >= 0; i--) {
      const p = S.puffs[i];
      p.life -= dt;
      p.x -= 26 * dt * S.k;
      p.y -= 4 * dt;
      if (p.life <= 0) S.puffs.splice(i, 1);
    }
  }

  /* ============================================================
     Рендер
     ============================================================ */
  function render() {
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    drawSky();
    drawClouds();
    drawRays('back');
    drawHorizon();
    drawLawn();
    drawMidTrees();
    drawProps();
    drawPath();
    drawPathLight();
    drawRays('front');
    drawPuffs();
    drawCyclist();
    drawForeground();
    drawBirds();
    drawLeaves();
    drawMotes();
    drawFraming();
    drawGrade();
  }

  /* ============================================================
     Цикл
     ============================================================ */
  let last = 0;
  function loop(now) {
    if (!last) last = now;
    let dt = (now - last) / 1000;
    last = now;
    dt = clamp(dt, 0, 0.05);
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  /* ============================================================
     События
     ============================================================ */
  function onPointer(e) {
    const x = e.touches ? e.touches[0].clientX : e.clientX;
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    S.pointerX = clamp(x / S.w, 0, 1);
    S.pointerY = clamp(y / S.h, 0, 1);
  }

  function burst(x, y) {
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU;
      const sp = 40 + Math.random() * 130;
      const leaf = makeLeaf(false);
      leaf.x = x;
      leaf.y = y;
      leaf.vx = Math.cos(a) * sp;
      leaf.vy = Math.sin(a) * sp * 0.5 + 30;
      leaf.rot = Math.random() * TAU;
      leaf.vr = (Math.random() - 0.5) * 6;
      leaf.size = 3 + Math.random() * 5;
      leaf.alpha = 0.7 + Math.random() * 0.3;
      S.leaves.push(leaf);
    }
    if (S.leaves.length > 90) S.leaves.splice(0, S.leaves.length - 90);

    const n = 3 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const b = makeBird(false);
      b.x = x + (Math.random() - 0.5) * 40;
      b.baseY = y;
      b.y = y;
      b.vy = -(60 + Math.random() * 90);
      b.vx = (60 + Math.random() * 90) * (Math.random() > 0.5 ? 1 : -0.7);
      b.s = 0.6 + Math.random() * 0.6;
      S.birds.push(b);
    }
    if (S.birds.length > 26) S.birds.splice(0, S.birds.length - 26);
  }

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 140);
  });

  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    if (e.target !== canvas) return;
    burst(e.clientX, e.clientY);
  });
  window.addEventListener(
    'touchstart',
    (e) => {
      if (e.target !== canvas) return;
      if (e.touches[0]) burst(e.touches[0].clientX, e.touches[0].clientY);
    },
    { passive: true }
  );

  /* ============================================================
     Старт
     ============================================================ */
  resize();
  requestAnimationFrame(loop);
})();
