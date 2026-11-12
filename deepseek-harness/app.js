(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const canvas = document.getElementById('park');
  const stage = document.getElementById('stage');
  const ctx = canvas.getContext('2d', { alpha: false });
  const speedValue = document.getElementById('speedValue');
  const pauseBtn = document.getElementById('pauseBtn');
  const windBtn = document.getElementById('windBtn');
  const hint = document.getElementById('hint');
  const liveStatus = document.getElementById('liveStatus');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const PALETTES = [
    { back: '#2f563b', mid: '#416c42', light: '#6f9450', glow: '#b8c47a' },
    { back: '#2a5037', mid: '#3d693f', light: '#749a55', glow: '#c4ca80' },
    { back: '#365b3c', mid: '#4a7445', light: '#7c9d56', glow: '#c7c97f' },
    { back: '#294d35', mid: '#3b653d', light: '#678f4d', glow: '#aebd70' }
  ];

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, amount) => a + (b - a) * amount;
  const mod = (value, modulus) => ((value % modulus) + modulus) % modulus;
  const smoothstep = (value) => {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeOutCubic = (value) => 1 - Math.pow(1 - clamp(value, 0, 1), 3);

  function mulberry32(seed) {
    let state = seed >>> 0;
    return () => {
      state += 0x6D2B79F5;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeGlowSprite() {
    const sprite = document.createElement('canvas');
    sprite.width = 128;
    sprite.height = 128;
    const g = sprite.getContext('2d');
    const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255, 248, 211, 0.95)');
    gradient.addColorStop(0.22, 'rgba(255, 236, 171, 0.55)');
    gradient.addColorStop(0.58, 'rgba(255, 222, 137, 0.15)');
    gradient.addColorStop(1, 'rgba(255, 218, 132, 0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 128, 128);
    return sprite;
  }

  const glowSprite = makeGlowSprite();

  const S = {
    width: 0,
    height: 0,
    dpr: 1,
    time: 0,
    scroll: 0,
    paused: false,
    speed: 1,
    windBoost: 0,
    displaySpeed: 12.4,
    speedTimer: 0,
    span: 1600,
    layout: null,
    trees: [],
    farTrees: [],
    clouds: [],
    edgePlants: [],
    edgeFlowers: [],
    foregroundLeaves: [],
    foregroundTufts: [],
    pathPebbles: [],
    pathSpots: [],
    pathShadows: [],
    birds: [],
    motes: [],
    leaves: [],
    butterflies: [],
    bench: null,
    lamp: null,
    pointer: { x: 0, y: 0, nx: 0.5, ny: 0.5, sx: 0.5, sy: 0.5, inside: false },
    look: { active: false, value: 0, target: 0, start: 0, duration: 2, next: 1.8, pitch: 0 },
    blink: { value: 0, start: -2, next: 2.5 },
    gustRings: [],
    lastDt: 0.016
  };

  function computeLayout(width, height) {
    const portrait = width / height < 0.88;
    let scale = clamp(Math.min(width / 1180, height / 820) * 1.12, 0.64, 1.35);
    if (portrait) {
      scale = clamp(width / 620, 0.64, 0.95);
    }

    const horizon = height * (portrait ? 0.555 : 0.56);
    const pathTop = height * (portrait ? 0.675 : 0.69);

    return {
      width,
      height,
      portrait,
      scale,
      horizon,
      pathTop,
      pathY: height * (portrait ? 0.82 : 0.845),
      cyclistX: width * 0.49,
      sunX: width * (portrait ? 0.77 : 0.785),
      sunY: height * (portrait ? 0.15 : 0.155)
    };
  }

  function makeCanopyBlobs(rng, count, spreadX, spreadY, minRadius, maxRadius) {
    const blobs = [];
    for (let i = 0; i < count; i += 1) {
      const angle = rng() * TAU;
      const radius = Math.sqrt(rng());
      blobs.push({
        x: Math.cos(angle) * radius * spreadX,
        y: Math.sin(angle) * radius * spreadY - (rng() - 0.5) * spreadY * 0.25,
        rx: lerp(minRadius, maxRadius, rng()),
        ry: lerp(minRadius * 0.58, maxRadius * 0.8, rng()),
        rotation: rng() * TAU,
        phase: rng() * TAU
      });
    }
    return blobs;
  }

  function buildScene() {
    const width = S.width;
    const height = S.height;
    const layout = S.layout;
    const span = Math.max(width * 1.65, 1500);
    const rng = mulberry32(95173 + Math.round(width * 1.37) + Math.round(height * 0.41));
    S.span = span;

    S.trees = [];
    const treeCount = Math.max(6, Math.ceil(span / 300));
    for (let i = 0; i < treeCount; i += 1) {
      const x = (i + 0.12 + rng() * 0.64) * (span / treeCount);
      const palette = PALETTES[Math.floor(rng() * PALETTES.length)];
      const canopyR = 92 + rng() * 52;
      S.trees.push({
        x,
        factor: 0.3 + rng() * 0.06,
        phase: rng() * TAU,
        palette,
        trunkH: 168 + rng() * 104,
        canopyR,
        baseOffset: 18 + rng() * 40,
        back: makeCanopyBlobs(rng, 17, canopyR * 0.92, canopyR * 0.5, canopyR * 0.3, canopyR * 0.47),
        mid: makeCanopyBlobs(rng, 18, canopyR * 0.82, canopyR * 0.45, canopyR * 0.24, canopyR * 0.4),
        light: makeCanopyBlobs(rng, 10, canopyR * 0.68, canopyR * 0.39, canopyR * 0.17, canopyR * 0.29)
      });
    }

    S.farTrees = [];
    for (let i = 0; i < 34; i += 1) {
      S.farTrees.push({
        x: rng() * span,
        factor: 0.1 + rng() * 0.04,
        size: 0.55 + rng() * 0.7,
        phase: rng() * TAU,
        tone: rng()
      });
    }

    S.clouds = [];
    for (let i = 0; i < 5; i += 1) {
      S.clouds.push({
        x: rng() * (width + 500),
        y: height * (0.08 + rng() * 0.2),
        scale: 0.55 + rng() * 1.1,
        speed: 2.2 + rng() * 4,
        alpha: 0.1 + rng() * 0.09,
        puffs: Array.from({ length: 4 + Math.floor(rng() * 3) }, () => ({
          x: (rng() - 0.5) * 150,
          y: (rng() - 0.5) * 25,
          rx: 34 + rng() * 55,
          ry: 10 + rng() * 17
        }))
      });
    }

    S.edgePlants = [];
    for (let i = 0; i < 86; i += 1) {
      S.edgePlants.push({
        x: rng() * span,
        height: 9 + rng() * 33,
        width: 0.7 + rng() * 1.5,
        phase: rng() * TAU,
        tone: rng()
      });
    }

    S.edgeFlowers = [];
    for (let i = 0; i < 30; i += 1) {
      S.edgeFlowers.push({
        x: rng() * span,
        height: 12 + rng() * 25,
        size: 1.8 + rng() * 2.7,
        phase: rng() * TAU,
        petal: rng() > 0.58 ? '#f7e6b8' : (rng() > 0.45 ? '#f0b45b' : '#ec9172')
      });
    }

    S.foregroundLeaves = [];
    const leafRng = mulberry32(48271 + Math.round(width));
    const topClusters = [
      { startX: -0.06, endX: 0.37, startY: -0.02, endY: 0.18, count: 27, side: -1 },
      { startX: 0.69, endX: 1.05, startY: -0.02, endY: 0.17, count: 22, side: 1 }
    ];

    topClusters.forEach((cluster) => {
      for (let i = 0; i < cluster.count; i += 1) {
        const t = leafRng();
        const x = lerp(cluster.startX, cluster.endX, t) * width + (leafRng() - 0.5) * width * 0.04;
        const y = lerp(cluster.startY, cluster.endY, t) * height + (leafRng() - 0.5) * height * 0.055;
        S.foregroundLeaves.push({
          x,
          y,
          size: height * (0.024 + leafRng() * 0.035),
          angle: (leafRng() - 0.5) * 2.7 + cluster.side * 0.32,
          phase: leafRng() * TAU,
          tone: leafRng(),
          alpha: 0.78 + leafRng() * 0.22,
          region: 'top'
        });
      }
    });

    const bottomClusters = [
      { center: 0.06, spread: 0.18, count: 17 },
      { center: 0.93, spread: 0.2, count: 18 }
    ];
    bottomClusters.forEach((cluster) => {
      for (let i = 0; i < cluster.count; i += 1) {
        const x = (cluster.center + (leafRng() - 0.5) * cluster.spread) * width;
        const y = height * (0.82 + leafRng() * 0.2);
        S.foregroundLeaves.push({
          x,
          y,
          size: height * (0.03 + leafRng() * 0.045),
          angle: -Math.PI / 2 + (leafRng() - 0.5) * 1.45,
          phase: leafRng() * TAU,
          tone: leafRng(),
          alpha: 0.7 + leafRng() * 0.25,
          region: 'bottom'
        });
      }
    });

    S.foregroundTufts = [];
    const tuftRng = mulberry32(77123 + Math.round(width * 0.77));
    for (let i = 0; i < 38; i += 1) {
      const side = i % 2 === 0;
      const x = side
        ? tuftRng() * width * 0.22
        : width - tuftRng() * width * 0.24;
      S.foregroundTufts.push({
        x,
        baseY: height + 5 + tuftRng() * 18,
        height: height * (0.055 + tuftRng() * 0.13),
        blades: 3 + Math.floor(tuftRng() * 4),
        phase: tuftRng() * TAU,
        tone: tuftRng()
      });
    }

    S.pathPebbles = [];
    for (let i = 0; i < 120; i += 1) {
      S.pathPebbles.push({
        x: rng() * span,
        y: 0.08 + rng() * 0.86,
        size: 0.8 + rng() * 2.5,
        stretch: 0.7 + rng() * 1.6,
        alpha: 0.08 + rng() * 0.16,
        tone: rng()
      });
    }

    S.pathSpots = [];
    for (let i = 0; i < 34; i += 1) {
      S.pathSpots.push({
        x: rng() * span,
        y: 0.05 + rng() * 0.82,
        size: 32 + rng() * 78,
        alpha: 0.22 + rng() * 0.42,
        phase: rng() * TAU,
        stretch: 0.5 + rng() * 0.95
      });
    }

    S.pathShadows = [];
    for (let i = 0; i < 22; i += 1) {
      S.pathShadows.push({
        x: rng() * span,
        y: 0.06 + rng() * 0.88,
        size: 18 + rng() * 55,
        alpha: 0.035 + rng() * 0.075,
        stretch: 0.45 + rng() * 1.2,
        rotation: rng() * TAU
      });
    }

    S.bench = {
      x: span * (0.14 + rng() * 0.12),
      scale: 0.76 + rng() * 0.24,
      phase: rng() * TAU
    };

    S.lamp = {
      x: span * (0.56 + rng() * 0.12),
      scale: 0.8 + rng() * 0.18
    };

    S.butterflies = [
      { x: width * 0.18, y: height * 0.72, ax: width * 0.025, ay: 22, phase: 1.2, speed: 0.33, wing: 5.6, color: '#f8e3ac' },
      { x: width * 0.82, y: height * 0.77, ax: width * 0.035, ay: 28, phase: 4.3, speed: 0.27, wing: 6.8, color: '#f3b279' }
    ];

    S.motes = [];
    const moteCount = reduceMotion ? 22 : 42;
    for (let i = 0; i < moteCount; i += 1) {
      S.motes.push({
        x: rng(),
        y: 0.28 + rng() * 0.62,
        size: 0.9 + rng() * 2.6,
        speed: 2 + rng() * 8,
        amplitude: 7 + rng() * 25,
        phase: rng() * TAU,
        twinkle: 0.4 + rng() * 1.2,
        alpha: 0.18 + rng() * 0.36
      });
    }

    S.leaves = [];
    for (let i = 0; i < (reduceMotion ? 9 : 16); i += 1) {
      S.leaves.push(makeLeaf(true));
    }

    if (S.birds.length === 0 || S.birds[0].builtFor !== width) {
      buildBirds();
    }
  }

  function buildBirds() {
    const width = S.width;
    const height = S.height;
    const rng = mulberry32(31271 + Math.floor(width));
    S.birds = [];
    const flocks = [
      { count: 7, y: height * 0.15, scale: 3.8, speed: -11, alpha: 0.5 },
      { count: 5, y: height * 0.255, scale: 5.1, speed: -7.5, alpha: 0.42 },
      { count: 3, y: height * 0.1, scale: 6.1, speed: -5.2, alpha: 0.28 },
      { count: 4, y: height * 0.31, scale: 5.6, speed: -8.8, alpha: 0.34 }
    ];

    flocks.forEach((flock, flockIndex) => {
      const members = [];
      for (let i = 0; i < flock.count; i += 1) {
        members.push({
          x: (i - flock.count / 2) * (36 + rng() * 24) + (rng() - 0.5) * 20,
          y: (rng() - 0.5) * (24 + rng() * 22),
          phase: rng() * TAU,
          flap: 5.2 + rng() * 3.6,
          scale: 0.72 + rng() * 0.5
        });
      }
      S.birds.push({
        x: width * (0.25 + rng() * 0.65),
        y: flock.y,
        speed: flock.speed * (0.85 + rng() * 0.32),
        scale: flock.scale,
        alpha: flock.alpha,
        members,
        phase: rng() * TAU,
        builtFor: width,
        seed: flockIndex
      });
    });
  }

  function makeLeaf(initial = false) {
    const palette = ['#dfae45', '#cb8639', '#d9c45f', '#b97737', '#e8c978'];
    const rng = Math.random;
    return {
      x: initial ? rng() * S.width : S.width + 30 + rng() * 120,
      y: initial ? rng() * S.height * 0.8 : -40 + rng() * S.height * 0.65,
      size: 3.5 + rng() * 7,
      rotation: rng() * TAU,
      spin: (rng() - 0.5) * 1.1,
      vx: -11 - rng() * 22,
      vy: 8 + rng() * 18,
      sway: 10 + rng() * 25,
      phase: rng() * TAU,
      life: null,
      maxLife: null,
      color: palette[Math.floor(rng() * palette.length)],
      alpha: 0.42 + rng() * 0.4
    };
  }

  function spawnGustLeaves(x, y) {
    const amount = reduceMotion ? 12 : 28;
    for (let i = 0; i < amount; i += 1) {
      const angle = Math.random() * TAU;
      const force = 45 + Math.random() * 220;
      const palette = ['#dfae45', '#cb8639', '#d9c45f', '#b97737', '#e8c978', '#8fae53'];
      S.leaves.push({
        x: x + (Math.random() - 0.5) * 26,
        y: y + (Math.random() - 0.5) * 26,
        size: 2.8 + Math.random() * 7,
        rotation: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 4,
        vx: Math.cos(angle) * force - 40,
        vy: Math.sin(angle) * force + 20,
        sway: 8 + Math.random() * 22,
        phase: Math.random() * TAU,
        life: 2.4 + Math.random() * 2.4,
        maxLife: 4.8,
        color: palette[Math.floor(Math.random() * palette.length)],
        alpha: 0.6 + Math.random() * 0.35
      });
    }
    if (S.leaves.length > 120) {
      S.leaves.splice(0, S.leaves.length - 120);
    }
  }

  function resize() {
    const width = Math.max(320, stage.clientWidth);
    const height = Math.max(300, stage.clientHeight);
    S.width = width;
    S.height = height;
    S.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * S.dpr);
    canvas.height = Math.round(height * S.dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    S.layout = computeLayout(width, height);
    buildScene();
  }

  function wrapX(baseX, factor, margin) {
    const x = mod(baseX - S.scroll * factor, S.span);
    return x - margin;
  }

  function windAmount(t) {
    return 1 + S.windBoost * 1.9 + Math.sin(t * 0.37) * 0.14 + Math.sin(t * 0.91 + 1.4) * 0.06;
  }

  function windBend(t, phase, strength = 1) {
    const wind = windAmount(t);
    return (
      Math.sin(t * 1.22 + phase) * 0.72 +
      Math.sin(t * 0.56 + phase * 1.71 + 1.8) * 0.28
    ) * wind * strength;
  }

  function drawSky(t) {
    const { width, height, horizon } = S.layout;
    const gradient = ctx.createLinearGradient(0, 0, 0, horizon + height * 0.13);
    gradient.addColorStop(0, '#5baecf');
    gradient.addColorStop(0.26, '#87c6da');
    gradient.addColorStop(0.54, '#bee0df');
    gradient.addColorStop(0.76, '#e8e7c8');
    gradient.addColorStop(1, '#f8e3ae');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    const haze = ctx.createLinearGradient(0, horizon - height * 0.18, 0, horizon + height * 0.06);
    haze.addColorStop(0, 'rgba(255, 244, 207, 0)');
    haze.addColorStop(0.66, 'rgba(255, 240, 194, 0.18)');
    haze.addColorStop(1, 'rgba(255, 232, 174, 0.3)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, horizon - height * 0.2, width, height * 0.27);

    const topVignette = ctx.createRadialGradient(
      width * 0.6, height * 0.02, 0,
      width * 0.6, height * 0.02, height * 0.82
    );
    topVignette.addColorStop(0, 'rgba(255, 253, 230, 0.18)');
    topVignette.addColorStop(1, 'rgba(255, 253, 230, 0)');
    ctx.fillStyle = topVignette;
    ctx.fillRect(0, 0, width, height * 0.7);
  }

  function drawSun(t) {
    const { sunX, sunY, width, height } = S.layout;
    const base = Math.min(width, height);
    const radius = base * 0.043;
    const glowRadius = radius * 8.6;
    const pulse = 1 + Math.sin(t * 0.8) * 0.025;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const halo = ctx.createRadialGradient(sunX, sunY, radius * 0.25, sunX, sunY, glowRadius * pulse);
    halo.addColorStop(0, 'rgba(255, 253, 230, 0.97)');
    halo.addColorStop(0.09, 'rgba(255, 247, 197, 0.76)');
    halo.addColorStop(0.27, 'rgba(255, 226, 139, 0.28)');
    halo.addColorStop(0.58, 'rgba(255, 213, 112, 0.09)');
    halo.addColorStop(1, 'rgba(255, 207, 105, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, glowRadius * pulse, 0, TAU);
    ctx.fill();

    const core = ctx.createRadialGradient(
      sunX - radius * 0.25, sunY - radius * 0.25, radius * 0.05,
      sunX, sunY, radius
    );
    core.addColorStop(0, 'rgba(255, 255, 249, 1)');
    core.addColorStop(0.55, 'rgba(255, 248, 209, 0.96)');
    core.addColorStop(1, 'rgba(255, 230, 154, 0.2)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(sunX, sunY, radius, 0, TAU);
    ctx.fill();

    ctx.globalAlpha = 0.14;
    const flare = [
      { x: sunX - width * 0.18, y: sunY + height * 0.13, r: radius * 0.8 },
      { x: sunX - width * 0.31, y: sunY + height * 0.23, r: radius * 0.37 },
      { x: sunX - width * 0.43, y: sunY + height * 0.32, r: radius * 0.58 }
    ];
    flare.forEach((item) => {
      const fg = ctx.createRadialGradient(item.x, item.y, 0, item.x, item.y, item.r);
      fg.addColorStop(0, 'rgba(255, 244, 196, 0.6)');
      fg.addColorStop(0.4, 'rgba(255, 235, 172, 0.2)');
      fg.addColorStop(1, 'rgba(255, 228, 160, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.r, 0, TAU);
      ctx.fill();
    });
    ctx.restore();
  }

  function drawClouds(t) {
    const { width } = S.layout;
    ctx.save();
    S.clouds.forEach((cloud) => {
      const drift = mod(cloud.x - t * cloud.speed, width + 560) - 280;
      const y = cloud.y + Math.sin(t * 0.08 + cloud.speed) * 2;
      ctx.save();
      ctx.translate(drift, y);
      ctx.scale(cloud.scale, cloud.scale * 0.72);
      ctx.fillStyle = `rgba(255, 249, 230, ${cloud.alpha})`;
      cloud.puffs.forEach((puff) => {
        ctx.beginPath();
        ctx.ellipse(puff.x, puff.y, puff.rx, puff.ry, 0, 0, TAU);
        ctx.fill();
      });
      ctx.restore();
    });
    ctx.restore();
  }

  function drawRays(t, strength = 1) {
    const { sunX, sunY, width, height } = S.layout;
    const length = Math.hypot(width, height) * 1.34;
    const base = Math.min(width, height);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.translate(sunX, sunY);

    for (let i = 0; i < 7; i += 1) {
      const angle = Math.PI * (0.56 + i * 0.038 + Math.sin(t * 0.09 + i * 1.7) * 0.004);
      const widthAtEnd = base * (0.08 + (i % 3) * 0.042);
      const alpha = strength * (0.062 + (i === 2 || i === 4 ? 0.058 : 0.014)) * (0.84 + Math.sin(t * 0.32 + i) * 0.16);

      ctx.save();
      ctx.rotate(angle);
      const gradient = ctx.createLinearGradient(0, 0, length, 0);
      gradient.addColorStop(0, `rgba(255, 253, 229, ${alpha * 1.35})`);
      gradient.addColorStop(0.13, `rgba(255, 249, 208, ${alpha * 1.08})`);
      gradient.addColorStop(0.42, `rgba(255, 240, 177, ${alpha * 0.58})`);
      gradient.addColorStop(0.76, `rgba(255, 232, 158, ${alpha * 0.19})`);
      gradient.addColorStop(1, 'rgba(255, 226, 142, 0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(0, -base * 0.005);
      ctx.lineTo(length, -widthAtEnd);
      ctx.lineTo(length, widthAtEnd);
      ctx.lineTo(0, base * 0.005);
      ctx.closePath();
      ctx.fill();

      if (i === 2 || i === 4) {
        ctx.strokeStyle = `rgba(255, 253, 228, ${alpha * 0.55})`;
        ctx.lineWidth = Math.max(1.2, base * 0.0022);
        ctx.beginPath();
        ctx.moveTo(base * 0.04, 0);
        ctx.lineTo(length, 0);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawHills(t) {
    const { width, height, horizon } = S.layout;
    const layers = [
      { base: horizon + height * 0.055, amp: height * 0.085, color: '#b4c99e', phase: 1.4, factor: 0.035, freq: 0.0038 },
      { base: horizon + height * 0.1, amp: height * 0.056, color: '#8eae7b', phase: 5.2, factor: 0.06, freq: 0.0052 }
    ];

    layers.forEach((layer, layerIndex) => {
      ctx.beginPath();
      ctx.moveTo(-30, height);
      ctx.lineTo(-30, layer.base);
      for (let x = -30; x <= width + 30; x += 18) {
        const xx = x + S.scroll * layer.factor;
        const y =
          layer.base -
          (Math.sin(xx * layer.freq + layer.phase) * 0.5 + 0.5) * layer.amp -
          Math.sin(xx * layer.freq * 2.7 + layer.phase * 1.8) * layer.amp * 0.16;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width + 30, height);
      ctx.closePath();
      ctx.fillStyle = layer.color;
      ctx.fill();

      ctx.globalAlpha = layerIndex === 0 ? 0.2 : 0.16;
      ctx.fillStyle = '#f6efcf';
      ctx.fillRect(0, layer.base - layer.amp, width, layer.amp * 1.5);
      ctx.globalAlpha = 1;
    });
  }

  function drawFarTrees(t) {
    const { horizon, height } = S.layout;
    const baseSize = Math.max(0.7, height / 900);

    S.farTrees.forEach((tree) => {
      const x = wrapX(tree.x, tree.factor, 90);
      if (x < -80 || x > S.width + 80) return;
      const scale = tree.size * baseSize;
      const sway = windBend(t, tree.phase, 0.55) * 1.8 * scale;
      const baseY = horizon + height * 0.028;
      const color = tree.tone > 0.55 ? 'rgba(91, 121, 87, 0.7)' : 'rgba(105, 133, 96, 0.6)';

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x + sway, baseY - 21 * scale, 18 * scale, 13 * scale, 0, 0, TAU);
      ctx.ellipse(x - 14 * scale + sway * 0.7, baseY - 12 * scale, 13 * scale, 10 * scale, 0, 0, TAU);
      ctx.ellipse(x + 14 * scale + sway * 0.8, baseY - 14 * scale, 14 * scale, 11 * scale, 0, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = 'rgba(91, 101, 72, 0.35)';
      ctx.lineWidth = Math.max(1, 2.3 * scale);
      ctx.beginPath();
      ctx.moveTo(x, baseY + 2);
      ctx.lineTo(x + sway * 0.42, baseY - 23 * scale);
      ctx.stroke();
    });
  }

  function drawTree(tree, t) {
    const { height } = S.layout;
    const baseY = S.layout.pathTop + 20 + tree.baseOffset;
    const x = wrapX(tree.x, tree.factor, 190);
    if (x < -210 || x > S.width + 210) return;

    const sizeScale = height / 900;
    const trunkH = tree.trunkH * sizeScale;
    const canopyR = tree.canopyR * sizeScale;
    const sway = windBend(t, tree.phase, 8.5) * sizeScale;
    const palette = tree.palette;

    ctx.save();
    ctx.translate(x, baseY);

    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = '#294531';
    ctx.beginPath();
    ctx.ellipse(8, 3, canopyR * 0.28, canopyR * 0.055, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    const trunkTopX = sway * 0.55;
    const trunkTopY = -trunkH;
    const trunkGradient = ctx.createLinearGradient(-14, 0, 18, 0);
    trunkGradient.addColorStop(0, '#4d3b2f');
    trunkGradient.addColorStop(0.45, '#72543b');
    trunkGradient.addColorStop(0.7, '#8c6a47');
    trunkGradient.addColorStop(1, '#4e3b2e');

    ctx.strokeStyle = trunkGradient;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(7, 13 * sizeScale);
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(-5 * sizeScale, -trunkH * 0.3, sway * 0.14 - 2, -trunkH * 0.7, trunkTopX, trunkTopY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(209, 163, 98, 0.25)';
    ctx.lineWidth = Math.max(1.2, 2.4 * sizeScale);
    ctx.beginPath();
    ctx.moveTo(2 * sizeScale, 0);
    ctx.bezierCurveTo(-1, -trunkH * 0.34, sway * 0.16 + 2, -trunkH * 0.72, trunkTopX + 1.5, trunkTopY + 8);
    ctx.stroke();

    const branches = [
      { x1: trunkTopX * 0.72, y1: -trunkH * 0.63, x2: trunkTopX - canopyR * 0.45, y2: -trunkH - canopyR * 0.24, w: 0.34 },
      { x1: trunkTopX * 0.84, y1: -trunkH * 0.7, x2: trunkTopX + canopyR * 0.58, y2: -trunkH - canopyR * 0.36, w: 0.42 },
      { x1: trunkTopX * 0.92, y1: -trunkH * 0.78, x2: trunkTopX + canopyR * 0.12, y2: -trunkH - canopyR * 0.72, w: 0.3 }
    ];

    ctx.strokeStyle = '#5c4633';
    branches.forEach((branch) => {
      ctx.lineWidth = Math.max(2.4, 7.5 * sizeScale * branch.w);
      ctx.beginPath();
      ctx.moveTo(branch.x1, branch.y1);
      ctx.quadraticCurveTo(
        (branch.x1 + branch.x2) * 0.5 + sway * 0.16,
        (branch.y1 + branch.y2) * 0.5,
        branch.x2,
        branch.y2
      );
      ctx.stroke();
    });

    const canopyCenterX = trunkTopX;
    const canopyCenterY = -trunkH - canopyR * 0.52;
    const windScale = 0.58 + windAmount(t) * 0.22;

    const drawBlobs = (blobs, color, alpha, offsetX, offsetY) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      blobs.forEach((blob) => {
        const localSway =
          Math.sin(t * 1.75 + blob.phase + tree.phase) * 2.2 * sizeScale * windScale +
          sway * (0.45 + (blob.y / canopyR + 0.4) * 0.5);
        ctx.beginPath();
        ctx.ellipse(
          canopyCenterX + blob.x + localSway + offsetX,
          canopyCenterY + blob.y + Math.cos(t * 1.22 + blob.phase) * 1.3 * sizeScale + offsetY,
          blob.rx * sizeScale,
          blob.ry * sizeScale,
          blob.rotation,
          0,
          TAU
        );
        ctx.fill();
      });
    };

    drawBlobs(tree.back, palette.back, 0.96, -canopyR * 0.04, canopyR * 0.08);
    drawBlobs(tree.mid, palette.mid, 0.96, canopyR * 0.035, 0);
    drawBlobs(tree.light, palette.light, 0.9, canopyR * 0.09, -canopyR * 0.08);

    ctx.globalAlpha = 0.5;
    ctx.fillStyle = palette.glow;
    tree.light.slice(0, 6).forEach((blob, index) => {
      const px = canopyCenterX + blob.x * 1.06 + sway * 0.7 + canopyR * 0.12;
      const py = canopyCenterY + blob.y - canopyR * 0.1 + Math.sin(t * 1.6 + index) * 1.2;
      ctx.beginPath();
      ctx.ellipse(px, py, blob.rx * 0.48 * sizeScale, blob.ry * 0.3 * sizeScale, blob.rotation - 0.4, 0, TAU);
      ctx.fill();
    });

    ctx.globalAlpha = 0.36;
    ctx.strokeStyle = 'rgba(223, 227, 151, 0.8)';
    ctx.lineWidth = Math.max(1, 1.3 * sizeScale);
    for (let i = 0; i < 14; i += 1) {
      const angle = -0.25 + i * 0.43;
      const radius = canopyR * (0.65 + (i % 3) * 0.13);
      const px = canopyCenterX + Math.cos(angle) * radius + sway * 0.58;
      const py = canopyCenterY + Math.sin(angle) * radius * 0.58 - canopyR * 0.15;
      ctx.beginPath();
      ctx.ellipse(px, py, 5 * sizeScale, 2.2 * sizeScale, angle, 0, TAU);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawMeadow(t) {
    const { width, height, horizon } = S.layout;
    const gradient = ctx.createLinearGradient(0, horizon, 0, height);
    gradient.addColorStop(0, '#91b171');
    gradient.addColorStop(0.18, '#7ea163');
    gradient.addColorStop(0.6, '#587d4e');
    gradient.addColorStop(1, '#36593d');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, horizon, width, height - horizon);

    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#e8e1a9';
    for (let i = 0; i < 4; i += 1) {
      const y = horizon + height * (0.035 + i * 0.03);
      ctx.beginPath();
      ctx.moveTo(-20, y);
      for (let x = 0; x <= width + 20; x += 26) {
        ctx.lineTo(x, y + Math.sin((x + S.scroll * (0.2 + i * 0.06)) * 0.006 + i) * 4);
      }
      ctx.lineTo(width + 20, y + 2);
      ctx.lineTo(width + 20, y + height * 0.01);
      ctx.lineTo(-20, y + height * 0.01);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.15;
    ctx.strokeStyle = '#d3d69b';
    ctx.lineWidth = 1;
    for (let i = 0; i < 48; i += 1) {
      const x = wrapX((i * 173.3) % S.span, 0.42, 60);
      const y = horizon + height * (0.02 + ((i * 37) % 70) / 700);
      ctx.beginPath();
      ctx.moveTo(x, y + 3);
      ctx.lineTo(x + 1.5, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function pathEdgeAt(x) {
    const { pathTop } = S.layout;
    return pathTop + Math.sin(x * 0.006 + 1.3) * 4.2 + Math.sin(x * 0.017 + 0.4) * 2.1;
  }

  function tracePath() {
    const { width, height } = S.layout;
    ctx.beginPath();
    ctx.moveTo(-30, height + 30);
    ctx.lineTo(-30, pathEdgeAt(-30));
    for (let x = -30; x <= width + 30; x += 18) {
      ctx.lineTo(x, pathEdgeAt(x));
    }
    ctx.lineTo(width + 30, height + 30);
    ctx.closePath();
  }

  function drawEdgePlants(t) {
    const wind = windAmount(t);

    S.edgePlants.forEach((plant) => {
      const x = wrapX(plant.x, 0.97, 30);
      if (x < -20 || x > S.width + 20) return;
      const baseY = pathEdgeAt(x) + 9;
      const bend = windBend(t, plant.phase, 3.5 * plant.height * 0.08) * wind;
      const color = plant.tone > 0.55 ? 'rgba(73, 107, 57, 0.88)' : 'rgba(91, 124, 66, 0.8)';
      ctx.strokeStyle = color;
      ctx.lineWidth = plant.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.quadraticCurveTo(
        x + bend * 0.18,
        baseY - plant.height * 0.58,
        x + bend,
        baseY - plant.height
      );
      ctx.stroke();
    });

    S.edgeFlowers.forEach((flower) => {
      const x = wrapX(flower.x, 0.94, 30);
      if (x < -20 || x > S.width + 20) return;
      const baseY = pathEdgeAt(x) + 11;
      const bend = windBend(t, flower.phase, 3) * 1.7;
      ctx.strokeStyle = 'rgba(89, 121, 64, 0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.quadraticCurveTo(x + bend * 0.4, baseY - flower.height * 0.6, x + bend, baseY - flower.height);
      ctx.stroke();

      const headX = x + bend;
      const headY = baseY - flower.height;
      ctx.fillStyle = flower.petal;
      ctx.globalAlpha = 0.9;
      for (let i = 0; i < 5; i += 1) {
        const angle = (i / 5) * TAU + flower.phase;
        ctx.beginPath();
        ctx.ellipse(
          headX + Math.cos(angle) * flower.size,
          headY + Math.sin(angle) * flower.size * 0.72,
          flower.size * 0.78,
          flower.size * 0.48,
          angle,
          0,
          TAU
        );
        ctx.fill();
      }
      ctx.fillStyle = '#f5ca62';
      ctx.beginPath();
      ctx.arc(headX, headY, flower.size * 0.62, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  function drawBench(t) {
    if (!S.bench) return;
    const { height } = S.layout;
    const x = wrapX(S.bench.x, 0.48, 180);
    if (x < -160 || x > S.width + 160) return;
    const baseY = S.layout.pathTop + 4;
    const scale = S.bench.scale * (height / 900);
    ctx.save();
    ctx.translate(x, baseY);
    ctx.scale(scale, scale);

    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#2b442e';
    ctx.beginPath();
    ctx.ellipse(0, 4, 58, 7, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#5b4634';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-38, 0);
    ctx.lineTo(-31, -35);
    ctx.moveTo(37, 0);
    ctx.lineTo(30, -35);
    ctx.stroke();

    const wood = '#a77545';
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.roundRect(-50, -45, 100, 10, 3);
    ctx.fill();
    ctx.fillStyle = '#bd8b55';
    ctx.beginPath();
    ctx.roundRect(-47, -43, 94, 3, 2);
    ctx.fill();

    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.roundRect(-47, -95, 8, 52, 3);
    ctx.roundRect(38, -95, 8, 52, 3);
    ctx.fill();

    ctx.fillStyle = '#b2814c';
    ctx.beginPath();
    ctx.roundRect(-47, -92, 94, 7, 2);
    ctx.roundRect(-47, -79, 94, 7, 2);
    ctx.fill();

    ctx.strokeStyle = '#624a35';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-45, -40);
    ctx.lineTo(-45, -88);
    ctx.moveTo(43, -40);
    ctx.lineTo(43, -88);
    ctx.stroke();

    ctx.fillStyle = '#7a573b';
    ctx.beginPath();
    ctx.arc(-44, -44, 3, 0, TAU);
    ctx.arc(42, -44, 3, 0, TAU);
    ctx.fill();

    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#f2d18d';
    ctx.beginPath();
    ctx.roundRect(-48, -93, 92, 2, 1);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawLamp(t) {
    if (!S.lamp) return;
    const { height } = S.layout;
    const x = wrapX(S.lamp.x, 0.46, 180);
    if (x < -120 || x > S.width + 120) return;
    const baseY = S.layout.pathTop + 8;
    const scale = S.lamp.scale * (height / 900);
    const sway = Math.sin(t * 0.42) * 0.004;

    ctx.save();
    ctx.translate(x, baseY);
    ctx.scale(scale, scale);
    ctx.rotate(sway);

    ctx.save();
    ctx.globalAlpha = 0.17;
    ctx.fillStyle = '#263e2c';
    ctx.beginPath();
    ctx.ellipse(0, 3, 18, 4, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = '#314f42';
    ctx.lineWidth = 4.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -140);
    ctx.quadraticCurveTo(0, -158, 18, -158);
    ctx.lineTo(29, -158);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(220, 210, 167, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-2, -3);
    ctx.lineTo(-2, -137);
    ctx.stroke();

    ctx.fillStyle = '#335243';
    ctx.beginPath();
    ctx.roundRect(-9, -14, 18, 14, 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 230, 158, 0.9)';
    ctx.beginPath();
    ctx.roundRect(24, -163, 14, 18, 3);
    ctx.fill();
    ctx.strokeStyle = '#314f42';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(21, -166, 20, 25, 4);
    ctx.stroke();
    ctx.fillStyle = '#314f42';
    ctx.beginPath();
    ctx.moveTo(30, -172);
    ctx.lineTo(35, -166);
    ctx.lineTo(25, -166);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#ffe8a7';
    ctx.beginPath();
    ctx.arc(31, -155, 24, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawPath(t) {
    const { width, height } = S.layout;
    const gradient = ctx.createLinearGradient(0, S.layout.pathTop, 0, height);
    gradient.addColorStop(0, '#d8b981');
    gradient.addColorStop(0.25, '#d2b17b');
    gradient.addColorStop(0.72, '#c7a36d');
    gradient.addColorStop(1, '#b78e5d');

    tracePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.save();
    tracePath();
    ctx.clip();

    const lightBand = ctx.createLinearGradient(0, S.layout.pathTop, 0, height);
    lightBand.addColorStop(0, 'rgba(255, 242, 193, 0.35)');
    lightBand.addColorStop(0.45, 'rgba(255, 239, 187, 0.09)');
    lightBand.addColorStop(1, 'rgba(89, 66, 39, 0.08)');
    ctx.fillStyle = lightBand;
    ctx.fillRect(0, S.layout.pathTop - 10, width, height);

    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 4; i += 1) {
      const offset = mod(S.scroll * 0.14 + i * width * 0.29, width + width * 0.45) - width * 0.22;
      ctx.save();
      ctx.translate(offset, S.layout.pathTop);
      ctx.rotate(-0.36);
      const band = ctx.createLinearGradient(0, 0, width * 0.16, 0);
      band.addColorStop(0, 'rgba(255, 240, 184, 0)');
      band.addColorStop(0.45, `rgba(255, 240, 185, ${0.045 + i * 0.005})`);
      band.addColorStop(1, 'rgba(255, 240, 184, 0)');
      ctx.fillStyle = band;
      ctx.fillRect(0, -height * 0.2, width * 0.16, height * 0.7);
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';

    S.pathShadows.forEach((shadow) => {
      const x = wrapX(shadow.x, 0.9, 80);
      if (x < -80 || x > width + 80) return;
      const y = S.layout.pathTop + (height - S.layout.pathTop) * shadow.y;
      ctx.fillStyle = `rgba(87, 73, 48, ${shadow.alpha})`;
      ctx.beginPath();
      ctx.ellipse(
        x,
        y,
        shadow.size,
        shadow.size * 0.24 * shadow.stretch,
        shadow.rotation,
        0,
        TAU
      );
      ctx.fill();
    });

    S.pathPebbles.forEach((pebble) => {
      const x = wrapX(pebble.x, 0.98, 20);
      if (x < -10 || x > width + 10) return;
      const y = S.layout.pathTop + (height - S.layout.pathTop) * pebble.y;
      ctx.fillStyle = pebble.tone > 0.5
        ? `rgba(100, 78, 48, ${pebble.alpha})`
        : `rgba(245, 224, 179, ${pebble.alpha * 0.7})`;
      ctx.beginPath();
      ctx.ellipse(x, y, pebble.size * pebble.stretch, pebble.size * 0.46, 1.2, 0, TAU);
      ctx.fill();
    });

    S.pathSpots.forEach((spot) => {
      const x = wrapX(spot.x, 0.92, 110);
      if (x < -110 || x > width + 110) return;
      const y = S.layout.pathTop + (height - S.layout.pathTop) * spot.y;
      const alpha = spot.alpha * (0.78 + Math.sin(t * 0.26 + spot.phase) * 0.22);
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        glowSprite,
        x - spot.size,
        y - spot.size * 0.34 * spot.stretch,
        spot.size * 2,
        spot.size * 0.68 * spot.stretch
      );
    });
    ctx.globalAlpha = 1;
    ctx.restore();

    ctx.strokeStyle = 'rgba(94, 80, 51, 0.2)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-30, pathEdgeAt(-30));
    for (let x = -30; x <= width + 30; x += 18) {
      ctx.lineTo(x, pathEdgeAt(x));
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 240, 195, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-30, pathEdgeAt(-30) + 4);
    for (let x = -30; x <= width + 30; x += 18) {
      ctx.lineTo(x, pathEdgeAt(x) + 4);
    }
    ctx.stroke();
  }

  function drawBird(x, y, size, flap, alpha, color) {
    const wingSpan = size * 2.15;
    const lift = size * (0.24 + flap * 0.9);
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = Math.max(1.1, size * 0.3);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(-wingSpan, size * 0.12);
    ctx.quadraticCurveTo(-wingSpan * 0.42, -lift, 0, 0);
    ctx.quadraticCurveTo(wingSpan * 0.42, -lift, wingSpan, size * 0.12);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(0, size * 0.05, size * 0.46, size * 0.18, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawBirds(t) {
    const { width, height } = S.layout;
    S.birds.forEach((flock) => {
      const flockX = mod(flock.x, width + 400) - 200;
      const verticalDrift = Math.sin(t * 0.22 + flock.phase) * 12;
      flock.members.forEach((bird) => {
        const flap = Math.sin(t * bird.flap + bird.phase) * 0.5 + 0.5;
        const x = flockX + bird.x + Math.sin(t * 0.6 + bird.phase) * 4;
        const y = flock.y + verticalDrift + bird.y + Math.sin(t * 0.8 + bird.phase) * 2.5;
        drawBird(
          x,
          y,
          flock.scale * bird.scale,
          flap,
          flock.alpha,
          'rgba(47, 66, 52, 0.8)'
        );
      });
    });

    const x = mod(width * 0.9 - t * 4.4, width + 560) - 280;
    const y = height * 0.22 + Math.sin(t * 0.25) * 10;
    const flap = Math.sin(t * 2.1) * 0.5 + 0.5;
    drawBird(x, y, 8.5, flap, 0.22, 'rgba(38, 55, 42, 0.9)');
  }

  function drawButterflies(t) {
    S.butterflies.forEach((butterfly, index) => {
      const x = butterfly.x + Math.sin(t * butterfly.speed + butterfly.phase) * butterfly.ax + Math.sin(t * 0.8 + index) * 8;
      const y = butterfly.y + Math.sin(t * butterfly.speed * 1.7 + butterfly.phase) * butterfly.ay + Math.cos(t * 0.5 + index) * 9;
      const flap = 0.18 + Math.abs(Math.sin(t * butterfly.wing + butterfly.phase)) * 0.82;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 0.7 + butterfly.phase) * 0.25);
      ctx.fillStyle = butterfly.color;
      ctx.globalAlpha = 0.72;

      ctx.save();
      ctx.scale(flap, 1);
      ctx.beginPath();
      ctx.ellipse(-3.2, -2.2, 5.2, 3.2, -0.55, 0, TAU);
      ctx.ellipse(3.2, -2.2, 5.2, 3.2, 0.55, 0, TAU);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = 'rgba(51, 58, 39, 0.82)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 1.1, 3.8, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    });
  }

  function drawMotes(t) {
    const { width, height } = S.layout;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    S.motes.forEach((mote) => {
      const x = mod(mote.x * width - t * mote.speed - S.scroll * 0.015, width + 80) - 40;
      const y = mote.y * height + Math.sin(t * 0.6 + mote.phase) * mote.amplitude;
      const alpha = mote.alpha * (0.55 + Math.sin(t * mote.twinkle + mote.phase) * 0.45);
      const size = mote.size * (2.2 + Math.sin(t * 0.9 + mote.phase) * 0.3);
      ctx.globalAlpha = clamp(alpha, 0, 0.6);
      ctx.drawImage(glowSprite, x - size, y - size, size * 2, size * 2);
      ctx.fillStyle = 'rgba(255, 250, 220, 0.58)';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.45, mote.size * 0.38), 0, TAU);
      ctx.fill();
    });
    ctx.restore();
  }

  function drawLeafShape(x, y, size, angle, color, alpha, veinAlpha = 0.24) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.quadraticCurveTo(-size * 0.2, -size * 0.58, size, 0);
    ctx.quadraticCurveTo(-size * 0.2, size * 0.58, -size, 0);
    ctx.closePath();
    ctx.fill();

    ctx.globalAlpha = veinAlpha;
    ctx.strokeStyle = '#f6e4b0';
    ctx.lineWidth = Math.max(0.6, size * 0.045);
    ctx.beginPath();
    ctx.moveTo(-size * 0.78, 0);
    ctx.lineTo(size * 0.78, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawTopBoughs(t) {
    const { width, height } = S.layout;
    const wind = windBend(t, 1.2, 4.2);

    ctx.save();
    ctx.strokeStyle = 'rgba(48, 63, 38, 0.9)';
    ctx.lineWidth = Math.max(4, height * 0.006);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-30, -10);
    ctx.bezierCurveTo(width * 0.08, height * 0.075, width * 0.22, height * 0.008, width * 0.38, height * 0.12);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(116, 101, 64, 0.24)';
    ctx.lineWidth = Math.max(1, height * 0.0015);
    ctx.beginPath();
    ctx.moveTo(-20, -9);
    ctx.bezierCurveTo(width * 0.09, height * 0.068, width * 0.22, height * 0.012, width * 0.375, height * 0.117);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(46, 67, 43, 0.9)';
    ctx.lineWidth = Math.max(2, height * 0.0034);
    ctx.beginPath();
    ctx.moveTo(width * 0.07, height * 0.012);
    ctx.quadraticCurveTo(width * 0.12, height * 0.06, width * 0.18, height * 0.12);
    ctx.moveTo(width * 0.2, height * 0.038);
    ctx.quadraticCurveTo(width * 0.22, height * 0.08, width * 0.27, height * 0.13);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(46, 66, 43, 0.88)';
    ctx.lineWidth = Math.max(3.2, height * 0.005);
    ctx.beginPath();
    ctx.moveTo(width + 30, -20);
    ctx.bezierCurveTo(width * 0.94, height * 0.06, width * 0.82, height * 0.015, width * 0.7, height * 0.14);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(50, 70, 44, 0.74)';
    ctx.lineWidth = Math.max(1.6, height * 0.0024);
    ctx.beginPath();
    ctx.moveTo(width * 0.9, height * 0.02);
    ctx.quadraticCurveTo(width * 0.84, height * 0.08, width * 0.78, height * 0.15);
    ctx.moveTo(width * 0.82, height * 0.035);
    ctx.quadraticCurveTo(width * 0.76, height * 0.075, width * 0.73, height * 0.12);
    ctx.stroke();
    ctx.restore();

    S.foregroundLeaves.forEach((leaf) => {
      if (leaf.region !== 'top') return;
      const sway = Math.sin(t * 1.15 + leaf.phase) * 3.5 + wind * 0.55;
      const angle = leaf.angle + Math.sin(t * 0.9 + leaf.phase) * 0.055;
      const dark = leaf.tone > 0.52;
      const color = dark
        ? `rgba(35, 61, 38, ${leaf.alpha})`
        : `rgba(57, 84, 46, ${leaf.alpha * 0.96})`;
      drawLeafShape(leaf.x + sway, leaf.y + Math.cos(t * 0.8 + leaf.phase) * 2, leaf.size, angle, color, 1, 0.18);
      if (!dark) {
        ctx.save();
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = '#d3d07b';
        ctx.beginPath();
        ctx.ellipse(leaf.x + sway + leaf.size * 0.22, leaf.y - leaf.size * 0.12, leaf.size * 0.5, leaf.size * 0.2, angle, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    });
  }

  function drawGrassTuft(tuft, t) {
    const bend = windBend(t, tuft.phase, tuft.height * 0.1);
    const color = tuft.tone > 0.55 ? 'rgba(33, 61, 37, 0.92)' : 'rgba(47, 78, 43, 0.9)';
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';

    for (let i = 0; i < tuft.blades; i += 1) {
      const offset = (i - tuft.blades / 2) * 4.5;
      const height = tuft.height * (0.58 + ((i * 37) % 50) / 100);
      const lean = bend * (0.5 + i * 0.13);
      ctx.lineWidth = Math.max(1, 1.1 + tuft.tone * 1.8);
      ctx.beginPath();
      ctx.moveTo(tuft.x + offset * 0.35, tuft.baseY);
      ctx.quadraticCurveTo(
        tuft.x + offset * 0.8 + lean * 0.35,
        tuft.baseY - height * 0.58,
        tuft.x + offset + lean,
        tuft.baseY - height
      );
      ctx.stroke();
    }
  }

  function drawForeground(t) {
    drawTopBoughs(t);

    const { width, height } = S.layout;

    S.foregroundTufts.forEach((tuft) => drawGrassTuft(tuft, t));

    S.foregroundLeaves.forEach((leaf) => {
      if (leaf.region !== 'bottom') return;
      const sway = Math.sin(t * 1.3 + leaf.phase) * 3 + windBend(t, leaf.phase, 2.4);
      const angle = leaf.angle + Math.sin(t * 0.7 + leaf.phase) * 0.035;
      const dark = leaf.tone > 0.45;
      const color = dark ? `rgba(28, 55, 35, ${leaf.alpha})` : `rgba(48, 76, 42, ${leaf.alpha})`;
      drawLeafShape(leaf.x + sway, leaf.y, leaf.size, angle, color, 1, 0.16);
    });

    const corners = [
      { x: width * 0.015, y: height * 1.02, direction: -0.8, scale: 1.2 },
      { x: width * 0.985, y: height * 1.03, direction: -2.35, scale: 1.15 }
    ];
    corners.forEach((corner, cornerIndex) => {
      for (let i = 0; i < 5; i += 1) {
        const sway = windBend(t, i * 0.9 + cornerIndex, 3);
        drawLeafShape(
          corner.x + Math.cos(corner.direction + i * 0.22) * (20 + i * 10) + sway,
          corner.y + Math.sin(corner.direction + i * 0.22) * (40 + i * 17),
          height * (0.023 + i * 0.0035) * corner.scale,
          corner.direction + i * 0.22,
          `rgba(25, 52, 34, ${0.8 - i * 0.07})`,
          1,
          0.12
        );
      }
    });

    const flowerSpots = [
      { x: width * 0.08, y: height * 0.93, s: 1.15, phase: 0.4 },
      { x: width * 0.13, y: height * 0.97, s: 0.78, phase: 2.2 },
      { x: width * 0.9, y: height * 0.94, s: 1.05, phase: 3.7 },
      { x: width * 0.95, y: height * 0.975, s: 0.72, phase: 5.1 }
    ];

    flowerSpots.forEach((flower) => {
      const sway = Math.sin(t * 1.1 + flower.phase) * 2 + windBend(t, flower.phase, 2);
      const x = flower.x + sway;
      const y = flower.y;
      const size = height * 0.009 * flower.s;
      ctx.strokeStyle = 'rgba(39, 75, 38, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y + size * 8);
      ctx.quadraticCurveTo(x - 2, y + size * 3, x, y + size);
      ctx.stroke();
      ctx.fillStyle = 'rgba(250, 239, 200, 0.9)';
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * TAU + flower.phase;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(angle) * size * 1.2, y + Math.sin(angle) * size * 0.95, size * 0.9, size * 0.42, angle, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#e9b84f';
      ctx.beginPath();
      ctx.arc(x, y, size * 0.65, 0, TAU);
      ctx.fill();
    });
  }

  function drawLeaves(t, dt) {
    const { width, height } = S.layout;
    const wind = windAmount(t);

    for (let i = S.leaves.length - 1; i >= 0; i -= 1) {
      const leaf = S.leaves[i];
      leaf.x += (leaf.vx - wind * 15) * dt;
      leaf.y += (leaf.vy + Math.sin(t * 1.2 + leaf.phase) * leaf.sway * 0.08) * dt;
      leaf.rotation += leaf.spin * dt;

      if (leaf.life !== null) {
        leaf.life -= dt;
      }

      if (
        leaf.x < -50 || leaf.y > height + 50 || leaf.x > width + 150 ||
        (leaf.life !== null && leaf.life <= 0)
      ) {
        if (leaf.life !== null) {
          S.leaves.splice(i, 1);
          continue;
        }
        Object.assign(leaf, makeLeaf());
      }

      ctx.save();
      ctx.translate(leaf.x, leaf.y);
      ctx.rotate(leaf.rotation);
      ctx.globalAlpha = leaf.alpha * (leaf.life !== null ? clamp(leaf.life / 0.5, 0, 1) : 1);
      ctx.fillStyle = leaf.color;
      ctx.beginPath();
      ctx.moveTo(-leaf.size, 0);
      ctx.quadraticCurveTo(0, -leaf.size * 0.66, leaf.size, 0);
      ctx.quadraticCurveTo(0, leaf.size * 0.66, -leaf.size, 0);
      ctx.fill();
      ctx.globalAlpha *= 0.28;
      ctx.strokeStyle = '#fff2c8';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(-leaf.size * 0.75, 0);
      ctx.lineTo(leaf.size * 0.72, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawGustRings(t) {
    for (let i = S.gustRings.length - 1; i >= 0; i -= 1) {
      const ring = S.gustRings[i];
      const age = t - ring.start;
      if (age > ring.duration) {
        S.gustRings.splice(i, 1);
        continue;
      }
      const progress = age / ring.duration;
      const radius = 20 + easeOutCubic(progress) * 150;
      const alpha = Math.sin(progress * Math.PI) * 0.2;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.strokeStyle = `rgba(255, 248, 214, ${alpha})`;
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      for (let arc = 0; arc < 3; arc += 1) {
        const start = -Math.PI * 0.72 + arc * 0.72 + progress * 0.45;
        ctx.beginPath();
        ctx.ellipse(
          ring.x + arc * 8,
          ring.y + arc * 5 - progress * 8,
          radius + arc * 28,
          (radius + arc * 18) * 0.3,
          -0.18,
          start,
          start + Math.PI * (0.54 + arc * 0.06)
        );
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawBikeWheel(x, y, radius, angle) {
    ctx.save();
    ctx.translate(x, y);

    ctx.strokeStyle = '#252c28';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.stroke();

    ctx.strokeStyle = '#414940';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, radius - 4.2, 0, TAU);
    ctx.stroke();

    ctx.strokeStyle = '#f1dfb9';
    ctx.lineWidth = 2.7;
    ctx.beginPath();
    ctx.arc(0, 0, radius - 9, 0, TAU);
    ctx.stroke();

    ctx.save();
    ctx.rotate(angle);
    ctx.strokeStyle = 'rgba(248, 231, 196, 0.72)';
    ctx.lineWidth = 1.05;
    for (let i = 0; i < 12; i += 1) {
      const spokeAngle = (i / 12) * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(spokeAngle) * 4.5, Math.sin(spokeAngle) * 4.5);
      ctx.lineTo(Math.cos(spokeAngle) * (radius - 10), Math.sin(spokeAngle) * (radius - 10));
      ctx.stroke();
    }
    ctx.fillStyle = '#d7a35b';
    ctx.beginPath();
    ctx.arc(radius - 14, 0, 1.8, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#4b4235';
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#f0d8a8';
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function solveKnee(hip, foot, thigh, shin, bendDirection = -1) {
    const dx = foot.x - hip.x;
    const dy = foot.y - hip.y;
    const rawDistance = Math.hypot(dx, dy);
    const distance = clamp(rawDistance, 1, thigh + shin - 0.6);
    const baseAngle = Math.atan2(dy, dx);
    const cosine = clamp((distance * distance + thigh * thigh - shin * shin) / (2 * distance * thigh), -1, 1);
    const offset = Math.acos(cosine) * bendDirection;
    return {
      x: hip.x + Math.cos(baseAngle + offset) * thigh,
      y: hip.y + Math.sin(baseAngle + offset) * thigh
    };
  }

  function drawLeg(hip, foot, near, crankAngle) {
    const thigh = 62;
    const shin = 61;
    const knee = solveKnee(hip, foot, thigh, shin, -1);
    const shortsColor = near ? '#304956' : '#253a45';
    const skinColor = near ? '#d39a6e' : '#b87c56';
    const shoeColor = near ? '#f0dfbe' : '#d1bfa1';

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = shortsColor;
    ctx.lineWidth = near ? 17 : 15;
    ctx.beginPath();
    ctx.moveTo(hip.x, hip.y);
    ctx.quadraticCurveTo(
      (hip.x + knee.x) * 0.5 + (near ? 2 : 0),
      (hip.y + knee.y) * 0.5,
      knee.x,
      knee.y
    );
    ctx.stroke();

    ctx.strokeStyle = skinColor;
    ctx.lineWidth = near ? 11.5 : 10;
    ctx.beginPath();
    ctx.moveTo(knee.x, knee.y);
    ctx.quadraticCurveTo(
      (knee.x + foot.x) * 0.5 + 1,
      (knee.y + foot.y) * 0.5,
      foot.x,
      foot.y
    );
    ctx.stroke();

    ctx.save();
    ctx.translate(foot.x + 4, foot.y - 2);
    ctx.rotate(0.08 + Math.sin(crankAngle) * 0.05);
    ctx.fillStyle = shoeColor;
    ctx.beginPath();
    ctx.roundRect(-9, -4, 22, 8, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(58, 68, 58, 0.35)';
    ctx.beginPath();
    ctx.roundRect(1, -4, 12, 6, 3);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function drawBikeFrame(t, crankAngle) {
    const rear = { x: -78, y: -56 };
    const front = { x: 78, y: -56 };
    const bb = { x: -8, y: -58 };
    const seat = { x: -26, y: -148 };
    const headTop = { x: 55, y: -134 };
    const headBottom = { x: 63, y: -112 };
    const frameColor = '#dd6749';
    const frameDark = '#1f3b36';

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = frameDark;
    ctx.lineWidth = 8.5;
    ctx.beginPath();
    ctx.moveTo(seat.x, seat.y);
    ctx.lineTo(bb.x, bb.y);
    ctx.lineTo(rear.x, rear.y);
    ctx.moveTo(seat.x, seat.y);
    ctx.lineTo(rear.x, rear.y);
    ctx.moveTo(seat.x, seat.y);
    ctx.lineTo(headTop.x, headTop.y);
    ctx.lineTo(headBottom.x, headBottom.y);
    ctx.lineTo(bb.x, bb.y);
    ctx.moveTo(headBottom.x, headBottom.y);
    ctx.lineTo(front.x, front.y);
    ctx.stroke();

    ctx.strokeStyle = frameColor;
    ctx.lineWidth = 5.2;
    ctx.beginPath();
    ctx.moveTo(seat.x, seat.y);
    ctx.lineTo(bb.x, bb.y);
    ctx.lineTo(rear.x, rear.y);
    ctx.moveTo(seat.x, seat.y);
    ctx.lineTo(rear.x, rear.y);
    ctx.moveTo(seat.x, seat.y);
    ctx.lineTo(headTop.x, headTop.y);
    ctx.lineTo(headBottom.x, headBottom.y);
    ctx.lineTo(bb.x, bb.y);
    ctx.moveTo(headBottom.x, headBottom.y);
    ctx.lineTo(front.x, front.y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 218, 178, 0.5)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(seat.x + 3, seat.y + 3);
    ctx.lineTo(headTop.x - 1, headTop.y + 3);
    ctx.stroke();

    ctx.fillStyle = '#f1ddb8';
    [
      { x: seat.x, y: seat.y, r: 3.3 },
      { x: bb.x, y: bb.y, r: 3.2 },
      { x: headTop.x, y: headTop.y, r: 3 }
    ].forEach((lug) => {
      ctx.beginPath();
      ctx.arc(lug.x, lug.y, lug.r, 0, TAU);
      ctx.fill();
    });

    ctx.strokeStyle = '#f0dcb8';
    ctx.lineWidth = 4.5;
    for (const wheel of [rear, front]) {
      ctx.beginPath();
      ctx.arc(wheel.x, wheel.y, 63, Math.PI * 1.04, Math.PI * 1.96);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(121, 80, 49, 0.34)';
    ctx.lineWidth = 1.2;
    for (const wheel of [rear, front]) {
      ctx.beginPath();
      ctx.arc(wheel.x, wheel.y, 65.4, Math.PI * 1.06, Math.PI * 1.94);
      ctx.stroke();
    }

    ctx.strokeStyle = '#3b3d34';
    ctx.lineWidth = 4.3;
    ctx.beginPath();
    ctx.moveTo(headTop.x + 2, headTop.y - 2);
    ctx.quadraticCurveTo(66, -153, 73, -156);
    ctx.stroke();
    ctx.strokeStyle = '#8b5a3d';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(64, -156);
    ctx.quadraticCurveTo(70, -157, 78, -153);
    ctx.stroke();

    ctx.fillStyle = '#584332';
    ctx.beginPath();
    ctx.ellipse(-25, -148, 20, 5.6, -0.06, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#795b3f';
    ctx.beginPath();
    ctx.ellipse(-25, -150, 17, 3.8, -0.06, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#2e342d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(bb.x, bb.y);
    ctx.lineTo(rear.x, rear.y + 3);
    ctx.moveTo(bb.x, bb.y - 6);
    ctx.lineTo(rear.x, rear.y - 6);
    ctx.stroke();

    ctx.fillStyle = '#e6c475';
    ctx.beginPath();
    ctx.arc(bb.x, bb.y, 12.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#a8793e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(bb.x, bb.y, 8.4, 0, TAU);
    ctx.stroke();

    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * TAU;
      ctx.fillStyle = '#9e713a';
      ctx.beginPath();
      ctx.arc(bb.x + Math.cos(angle) * 13.8, bb.y + Math.sin(angle) * 13.8, 1.1, 0, TAU);
      ctx.fill();
    }

    const pedalFar = {
      x: bb.x + Math.cos(crankAngle + Math.PI) * 18,
      y: bb.y + Math.sin(crankAngle + Math.PI) * 18
    };
    const pedalNear = {
      x: bb.x + Math.cos(crankAngle) * 18,
      y: bb.y + Math.sin(crankAngle) * 18
    };

    ctx.strokeStyle = '#343b32';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(bb.x, bb.y);
    ctx.lineTo(pedalFar.x, pedalFar.y);
    ctx.moveTo(bb.x, bb.y);
    ctx.lineTo(pedalNear.x, pedalNear.y);
    ctx.stroke();

    ctx.fillStyle = '#3d453a';
    ctx.beginPath();
    ctx.ellipse(pedalFar.x, pedalFar.y, 7.5, 2.8, -0.18, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#5a5140';
    ctx.beginPath();
    ctx.ellipse(pedalNear.x, pedalNear.y, 8, 3, -0.1, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#f2d790';
    ctx.beginPath();
    ctx.arc(61, -123, 3.1, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(80, 59, 41, 0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(61, -120);
    ctx.lineTo(58, -114);
    ctx.stroke();

    ctx.restore();
    return { pedalFar, pedalNear, bb };
  }

  function drawBag() {
    ctx.save();
    ctx.translate(-31, -174);
    ctx.rotate(-0.22);
    ctx.fillStyle = '#9d754b';
    ctx.beginPath();
    ctx.roundRect(-17, -17, 35, 37, 7);
    ctx.fill();
    ctx.fillStyle = '#b68d5c';
    ctx.beginPath();
    ctx.roundRect(-14, -13, 29, 19, 5);
    ctx.fill();
    ctx.strokeStyle = '#6e4e31';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-15, -1);
    ctx.quadraticCurveTo(0, 4, 15, -1);
    ctx.stroke();
    ctx.restore();
  }

  function drawScarf(t, lookValue) {
    const neck = { x: 36, y: -238 };
    const sway = Math.sin(t * 4.7) * 4 + windBend(t, 2.1, 9);
    ctx.save();
    ctx.translate(neck.x, neck.y);
    ctx.rotate(-0.05 + lookValue * 0.08);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.fillStyle = '#e7b64b';
    ctx.beginPath();
    ctx.moveTo(-1, -4);
    ctx.quadraticCurveTo(-28, 1 + sway * 0.18, -45, 14 + sway * 0.4);
    ctx.quadraticCurveTo(-27, 18 + sway * 0.12, -1, 7);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d99a32';
    ctx.beginPath();
    ctx.moveTo(-1, 0);
    ctx.quadraticCurveTo(-31, 3, -53, -10 + sway * 0.5);
    ctx.quadraticCurveTo(-29, 14, -1, 9);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(122, 78, 27, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-4, 5);
    ctx.quadraticCurveTo(-24, 7, -43, 14 + sway * 0.35);
    ctx.stroke();

    ctx.fillStyle = '#f0c45e';
    ctx.beginPath();
    ctx.ellipse(0, 1, 10, 7, -0.15, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(126, 83, 29, 0.36)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-3, 5);
    ctx.quadraticCurveTo(0, 7.5, 3.5, 4.5);
    ctx.stroke();
    ctx.restore();
  }

  function drawRiderHead(t, bob, lookValue) {
    const neckX = 37;
    const neckY = -238 + bob;
    const headAngle = -0.1 + lookValue * 0.66;
    const blink = S.blink.value;
    const pitch = S.look.pitch;

    ctx.save();
    ctx.strokeStyle = '#c98f64';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(neckX - 2, neckY + 5);
    ctx.lineTo(neckX + 7, neckY - 8);
    ctx.stroke();

    ctx.translate(neckX, neckY);
    ctx.rotate(headAngle);
    ctx.translate(0, pitch * 1.6);

    ctx.fillStyle = '#4d382d';
    ctx.beginPath();
    ctx.ellipse(3, -21, 18, 18, -0.18, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#d59b6e';
    ctx.beginPath();
    ctx.ellipse(11, -23, 18, 20, 0.03, 0, TAU);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(26, -27);
    ctx.quadraticCurveTo(34, -22, 28.5, -16.5);
    ctx.quadraticCurveTo(28, -21, 24.5, -23.6);
    ctx.fillStyle = '#d59b6e';
    ctx.fill();

    ctx.strokeStyle = 'rgba(159, 100, 65, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(29.5, -20.2);
    ctx.quadraticCurveTo(31.2, -19.3, 29.2, -18.4);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(159, 100, 65, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(11, -23, 17.4, -0.65, 0.65);
    ctx.stroke();

    ctx.fillStyle = '#b97e57';
    ctx.beginPath();
    ctx.ellipse(-0.5, -20, 4.5, 6.7, -0.16, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#4b3527';
    ctx.beginPath();
    ctx.ellipse(-2.5, -13, 8.5, 5.8, -0.3, 0, TAU);
    ctx.fill();

    // The helmet is drawn before the face details so the eyes stay readable.
    ctx.fillStyle = '#f4e5c4';
    ctx.beginPath();
    ctx.ellipse(10, -40.5, 21.2, 12.8, -0.1, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#e8d4ab';
    ctx.beginPath();
    ctx.ellipse(11, -37.7, 20.2, 6.1, -0.08, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#d4684a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(10.5, -41.5, 16.2, 8.4, -0.1, Math.PI * 1.04, Math.PI * 1.93);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(99, 76, 48, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(2, -44.5);
    ctx.quadraticCurveTo(3.5, -48, 7, -50);
    ctx.moveTo(12, -46);
    ctx.quadraticCurveTo(13, -49.5, 16, -50.5);
    ctx.stroke();

    ctx.fillStyle = '#f8eac9';
    ctx.beginPath();
    ctx.moveTo(25, -39.5);
    ctx.quadraticCurveTo(37, -38.5, 39.3, -34.8);
    ctx.quadraticCurveTo(33, -33.8, 24, -35.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(132, 95, 58, 0.34)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(25, -35.3);
    ctx.quadraticCurveTo(32, -34.6, 38.4, -35.4);
    ctx.stroke();

    const eyeX = 18.7;
    const eyeY = -28.2;
    if (blink > 0.62) {
      ctx.strokeStyle = '#5b4030';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(eyeX - 2.8, eyeY);
      ctx.quadraticCurveTo(eyeX, eyeY + 1.5, eyeX + 2.8, eyeY);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#fdf4db';
      ctx.beginPath();
      ctx.ellipse(eyeX, eyeY, 3.2, 2.75 * (1 - blink * 0.65), 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#3d3024';
      ctx.beginPath();
      ctx.arc(eyeX + 0.8, eyeY + 0.1, 1.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 240, 0.85)';
      ctx.beginPath();
      ctx.arc(eyeX + 1.3, eyeY - 0.75, 0.48, 0, TAU);
      ctx.fill();
    }

    ctx.strokeStyle = '#6e4c35';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(eyeX - 3.4, eyeY - 4.1);
    ctx.quadraticCurveTo(eyeX + 0.5, eyeY - 5.4, eyeX + 4.1, eyeY - 3.9);
    ctx.stroke();

    ctx.strokeStyle = '#9f6047';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(22.3, -15.7);
    ctx.quadraticCurveTo(25.1, -14.2, 27.1, -16.1);
    ctx.stroke();

    ctx.fillStyle = 'rgba(226, 139, 112, 0.17)';
    ctx.beginPath();
    ctx.ellipse(17.5, -17.4, 7, 4.8, 0.2, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = 'rgba(77, 60, 40, 0.52)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(1, -30.5);
    ctx.quadraticCurveTo(-2, -22, 3, -13);
    ctx.moveTo(21.5, -30);
    ctx.quadraticCurveTo(22, -19, 17.2, -11);
    ctx.stroke();

    ctx.fillStyle = '#f7e8c5';
    ctx.beginPath();
    ctx.roundRect(29.8, -35.8, 4.6, 8, 2.1);
    ctx.fill();

    ctx.restore();
  }

  function drawRiderUpper(t, bob, crankAngle, lookValue) {
    void crankAngle;
    const hip = { x: -13, y: -157 + bob };
    const shoulder = { x: 29, y: -225 + bob };
    const farShoulder = { x: 25, y: -222 + bob };
    const hand = { x: 72, y: -158 };

    drawBag();

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = '#a87450';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(farShoulder.x + 1, farShoulder.y + 3);
    ctx.quadraticCurveTo(45, -186 + bob, 65, -158);
    ctx.stroke();

    ctx.strokeStyle = '#1f403e';
    ctx.lineWidth = 38;
    ctx.beginPath();
    ctx.moveTo(hip.x, hip.y);
    ctx.quadraticCurveTo(7, -190 + bob, shoulder.x, shoulder.y);
    ctx.stroke();

    ctx.strokeStyle = '#2f8078';
    ctx.lineWidth = 33;
    ctx.beginPath();
    ctx.moveTo(hip.x, hip.y);
    ctx.quadraticCurveTo(8, -189 + bob, shoulder.x, shoulder.y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(137, 200, 174, 0.3)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(shoulder.x - 2, shoulder.y + 11);
    ctx.quadraticCurveTo(13, -190 + bob, hip.x + 1, hip.y - 3);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(24, 62, 58, 0.34)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(2, -170 + bob);
    ctx.quadraticCurveTo(14, -179 + bob, 22, -206 + bob);
    ctx.stroke();

    ctx.fillStyle = '#2e4954';
    ctx.beginPath();
    ctx.ellipse(-8, -155 + bob, 16, 9.5, -0.24, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#c58a61';
    ctx.lineWidth = 10.5;
    ctx.beginPath();
    ctx.moveTo(27, -218 + bob);
    ctx.lineTo(34, -210 + bob);
    ctx.stroke();

    ctx.strokeStyle = '#2f8078';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(28, -219 + bob);
    ctx.quadraticCurveTo(37, -209 + bob, 41, -201 + bob);
    ctx.stroke();

    ctx.strokeStyle = '#c98f64';
    ctx.lineWidth = 7.8;
    ctx.beginPath();
    ctx.moveTo(41, -201 + bob);
    ctx.quadraticCurveTo(55, -181 + bob, hand.x, hand.y);
    ctx.stroke();

    ctx.fillStyle = '#d59b6e';
    ctx.beginPath();
    ctx.arc(hand.x, hand.y, 4.6, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#b47d56';
    ctx.lineWidth = 2.7;
    ctx.beginPath();
    ctx.moveTo(hand.x - 1, hand.y + 1);
    ctx.lineTo(hand.x + 4, hand.y + 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 231, 186, 0.25)';
    ctx.beginPath();
    ctx.ellipse(shoulder.x + 7, shoulder.y + 9, 4.4, 2.2, -0.6, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = 'rgba(157, 104, 58, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(shoulder.x - 8, shoulder.y + 12);
    ctx.lineTo(hip.x + 7, hip.y - 5);
    ctx.stroke();

    ctx.restore();

    drawScarf(t, lookValue);
    drawRiderHead(t, bob, lookValue);
  }

  function drawCyclist(t) {
    const { cyclistX, pathY, scale } = S.layout;
    const crankAngle = t * 4.4;
    const wheelAngle = S.scroll / (56 * scale);
    const bob = Math.sin(crankAngle * 2 + 0.4) * 1.15 + Math.sin(t * 4.5) * 0.25;
    const lookValue = S.look.value;

    ctx.save();
    ctx.translate(cyclistX, pathY);
    ctx.scale(scale, scale);
    ctx.translate(0, bob * 0.12);

    ctx.save();
    ctx.globalAlpha = 0.23;
    ctx.fillStyle = '#25351f';
    ctx.beginPath();
    ctx.ellipse(0, 5, 142, 12.5, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.1;
    ctx.beginPath();
    ctx.ellipse(-2, 8, 180, 18, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    const bb = { x: -8, y: -58 };
    const pedalFar = {
      x: bb.x + Math.cos(crankAngle + Math.PI) * 18,
      y: bb.y + Math.sin(crankAngle + Math.PI) * 18
    };
    const pedalNear = {
      x: bb.x + Math.cos(crankAngle) * 18,
      y: bb.y + Math.sin(crankAngle) * 18
    };

    const hipFar = { x: -12, y: -155 + bob };
    const hipNear = { x: -9, y: -158 + bob };

    drawLeg(hipFar, pedalFar, false, crankAngle + Math.PI);
    drawBikeWheel(-78, -56, 56, wheelAngle);
    drawBikeWheel(78, -56, 56, wheelAngle);

    const pedals = drawBikeFrame(t, crankAngle);

    drawLeg(hipNear, pedals.pedalNear, true, crankAngle);
    drawRiderUpper(t, bob, crankAngle, lookValue);

    ctx.restore();
  }

  function updateLook(dt, t) {
    const look = S.look;
    if (!look.active && t >= look.next) {
      const targets = [-0.98, -0.78, -0.58, 0.42, -0.88, 0.32];
      look.active = true;
      look.start = t;
      look.duration = 1.55 + Math.random() * 1.15;
      look.target = targets[Math.floor(Math.random() * targets.length)];
      look.pitch = (Math.random() - 0.5) * 0.55;
      look.next = t + 4.1 + Math.random() * 3.4;
    }

    if (look.active) {
      const progress = (t - look.start) / look.duration;
      if (progress >= 1) {
        look.active = false;
        look.value = 0;
        look.pitch = 0;
      } else {
        let envelope;
        if (progress < 0.24) {
          envelope = smoothstep(progress / 0.24);
        } else if (progress > 0.7) {
          envelope = 1 - smoothstep((progress - 0.7) / 0.3);
        } else {
          envelope = 1;
        }
        look.value = look.target * envelope;
        look.value += Math.sin(t * 2.2) * 0.012 * envelope;
      }
    } else {
      look.value += (0 - look.value) * Math.min(1, dt * 5);
    }

    if (t >= S.blink.next) {
      S.blink.start = t;
      S.blink.next = t + 2.6 + Math.random() * 4.8;
    }
    const blinkProgress = (t - S.blink.start) / 0.18;
    S.blink.value = blinkProgress >= 0 && blinkProgress <= 1
      ? Math.sin(blinkProgress * Math.PI)
      : 0;
  }

  function updateBirds(dt) {
    const { width } = S.layout;
    S.birds.forEach((flock) => {
      flock.x += flock.speed * dt;
      if (flock.x < -500) flock.x += width + 760;
      if (flock.x > width + 500) flock.x -= width + 760;
    });
  }

  function update(dt) {
    const t = S.time;
    S.windBoost *= Math.exp(-dt * 0.72);
    if (S.windBoost < 0.002) S.windBoost = 0;
    S.scroll += dt * 72 * S.speed;
    S.pointer.sx += (S.pointer.nx - S.pointer.sx) * Math.min(1, dt * 2.8);
    S.pointer.sy += (S.pointer.ny - S.pointer.sy) * Math.min(1, dt * 2.8);

    updateLook(dt, t);
    updateBirds(dt);

    S.speedTimer += dt;
    if (S.speedTimer > 0.18) {
      S.speedTimer = 0;
      const speed = 12.2 + Math.sin(t * 0.43) * 0.38 + Math.sin(t * 1.17 + 1.2) * 0.16;
      S.displaySpeed = speed;
      if (speedValue) speedValue.textContent = speed.toFixed(1).replace('.', ',');
    }
  }

  function draw() {
    const { width, height } = S.layout;
    const t = S.time;
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const parallaxX = (S.pointer.sx - 0.5) * 12;
    const parallaxY = (S.pointer.sy - 0.5) * 7;

    drawSky(t);
    drawSun(t);
    drawClouds(t);
    drawRays(t, 1);
    drawBirds(t);

    ctx.save();
    ctx.translate(parallaxX * 0.2, parallaxY * 0.1);
    drawHills(t);
    ctx.restore();

    ctx.save();
    ctx.translate(parallaxX * 0.4, parallaxY * 0.18);
    drawFarTrees(t);
    ctx.restore();

    ctx.save();
    ctx.translate(parallaxX * 0.7, parallaxY * 0.3);
    S.trees.forEach((tree) => drawTree(tree, t));
    ctx.restore();

    ctx.save();
    ctx.translate(parallaxX * 0.32, 0);
    drawMeadow(t);
    drawEdgePlants(t);
    drawBench(t);
    drawLamp(t);
    ctx.restore();

    drawPath(t);
    drawCyclist(t);
    drawButterflies(t);
    drawForeground(t);
    drawMotes(t);
    drawLeaves(t, S.paused ? 0 : clamp(S.lastDt, 0, 0.05));
    drawGustRings(t);
  }

  function gustAt(x, y) {
    S.windBoost = Math.min(2.4, S.windBoost + 1.45);
    S.gustRings.push({ x, y, start: S.time, duration: 1.1 });
    spawnGustLeaves(x, y);
    if (hint) hint.classList.add('is-dim');
  }

  let lastFrame = performance.now();
  let resizeQueued = false;

  function frame(now) {
    const rawDt = (now - lastFrame) / 1000;
    lastFrame = now;
    const dt = clamp(rawDt, 0, 0.05);
    S.lastDt = dt;

    if (!S.paused) {
      S.time += dt;
      update(dt);
    } else {
      S.pointer.sx += (S.pointer.nx - S.pointer.sx) * Math.min(1, dt * 2.8);
      S.pointer.sy += (S.pointer.ny - S.pointer.sy) * Math.min(1, dt * 2.8);
    }

    draw();
    requestAnimationFrame(frame);
  }

  function queueResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      resize();
      draw();
    });
  }

  function setPaused(paused) {
    S.paused = paused;
    stage.classList.toggle('is-paused', paused);
    pauseBtn.setAttribute('aria-pressed', String(paused));
    pauseBtn.setAttribute('aria-label', paused ? 'Продолжить анимацию' : 'Поставить анимацию на паузу');
    if (liveStatus) {
      liveStatus.textContent = paused ? 'Анимация на паузе' : 'Анимация продолжается';
    }
    lastFrame = performance.now();
  }

  function togglePause() {
    setPaused(!S.paused);
    if (hint) hint.classList.add('is-dim');
  }

  function hideHint() {
    if (hint) hint.classList.add('is-dim');
  }

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    S.pointer.x = event.clientX - rect.left;
    S.pointer.y = event.clientY - rect.top;
    S.pointer.nx = clamp(S.pointer.x / rect.width, 0, 1);
    S.pointer.ny = clamp(S.pointer.y / rect.height, 0, 1);
    S.pointer.inside = true;
  });

  canvas.addEventListener('pointerleave', () => {
    S.pointer.inside = false;
    S.pointer.nx = 0.5;
    S.pointer.ny = 0.5;
  });

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    gustAt(x, y);
  });

  pauseBtn.addEventListener('click', togglePause);
  windBtn.addEventListener('click', () => {
    gustAt(S.width * 0.56, S.height * 0.56);
  });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) togglePause();
    } else if (event.code === 'KeyW') {
      if (!event.repeat) {
        gustAt(S.width * 0.54, S.height * 0.58);
        hideHint();
      }
    } else if (event.code === 'Escape') {
      setPaused(true);
    }
  });

  window.addEventListener('resize', queueResize);
  window.addEventListener('orientationchange', queueResize);
  document.addEventListener('visibilitychange', () => {
    lastFrame = performance.now();
  });

  setTimeout(hideHint, 9500);

  resize();
  requestAnimationFrame(() => {
    document.body.classList.add('is-ready');
    stage.classList.add('is-ready');
    draw();
    requestAnimationFrame(frame);
  });
})();
