// Drawing: freehand lines over the stage, one drawing for each view. The link keeps each line as
// <colour>=x,y,x,y…, so the agent gets the exact points of the user.
// frame() gives the visible part of the stage as [x, y, width, height] in the pixels of the lines.
export const PENS = { yellow: '#ffd60a', red: '#e5232b', green: '#12a84a', blue: '#1769ff', black: '#000000' };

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

// Cut a circle out of a line. The result is the list of the parts that stay.
function cut(points, cx, cy, r) {
  const parts = [];
  let part = null;
  const add = (x0, y0, x1, y1) => { if (part) part.push(x1, y1); else parts.push(part = [x0, y0, x1, y1]); };
  for (let i = 0; i + 3 < points.length; i += 2) {
    const [ax, ay, bx, by] = points.slice(i, i + 4), dx = bx - ax, dy = by - ay, fx = ax - cx, fy = ay - cy;
    // The segment is in the circle between the two roots of |a + t (b - a) - c| = r.
    const a = dx * dx + dy * dy, b = fx * dx + fy * dy, c = fx * fx + fy * fy - r * r, d = b * b - a * c;
    let from = 1, to = 1;
    if (!a) from = c < 0 ? 0 : 1;
    else if (d > 0) [from, to] = [(-b - Math.sqrt(d)) / a, (-b + Math.sqrt(d)) / a];
    if (from >= 1 || to <= 0) { add(ax, ay, bx, by); continue; }
    if (from > 0) add(ax, ay, ax + dx * from, ay + dy * from);
    part = null;
    if (to < 1) add(ax + dx * to, ay + dy * to, bx, by);
  }
  return parts;
}

// key(): the name of the current view. pose(): the free camera as six numbers, or null over a photo.
export function makeSketch({ canvas, frame, key, pose, onPen, onChange, onCopy }) {
  const $ = id => document.getElementById(id);
  const svg = $('sketch'), drawings = {};
  let pen = null, line = null, rub = null;

  // A drawing over the free camera is correct only from the camera it was made with.
  // `past` keeps the lines before each change, for the undo.
  function current() {
    const d = drawings[key()], now = pose();
    return d && (!now || now.every((v, i) => Math.abs(v - d.pose[i]) < .002)) ? d : null;
  }
  const lines = () => current()?.lines ?? [];
  function draw() {
    svg.setAttribute('viewBox', frame().join(' '));
    svg.replaceChildren(...lines().map(l => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      // One point twice makes a visible dot.
      el.setAttribute('points', (l.points.length === 2 ? [...l.points, ...l.points] : l.points).join(' '));
      el.setAttribute('stroke', PENS[l.colour]);
      return el;
    }));
    $('sketch-tools').hidden = !lines().length && !current()?.past.length;
    $('erase').hidden = $('copy').hidden = !lines().length;
  }
  const change = () => { draw(); onChange(); };
  function setPen(next) {
    pen = next;
    $('stage').classList.toggle('drawing', !!pen);
    $('stage').classList.toggle('rubbing', pen === 'eraser');
    for (const b of $('pens').children) b.setAttribute('aria-pressed', b.dataset.pen === pen);
    onPen();
  }
  function point(e) {
    const r = canvas.getBoundingClientRect(), [x, y, w, h] = frame();
    const part = (v, from, size) => Math.min(Math.max((v - from) / size, 0), 1);
    return [x + part(e.clientX, r.left, r.width) * w, y + part(e.clientY, r.top, r.height) * h];
  }
  function undo() {
    const d = current();
    if (line || rub || !d?.past.length) return;
    d.lines = d.past.pop();
    change();
  }
  // Rub from the last point to this one in small steps, so a fast move leaves no gaps. The radius is 12 screen pixels.
  function erase(e) {
    const d = drawings[key()], to = point(e), r = 12 * frame()[2] / canvas.getBoundingClientRect().width;
    const steps = Math.ceil(Math.hypot(to[0] - rub[0], to[1] - rub[1]) / (r / 2)) || 1;
    for (let i = 1; i <= steps; i++) {
      const [x, y] = [0, 1].map(k => rub[k] + (to[k] - rub[k]) * i / steps);
      d.lines = d.lines.flatMap(l => cut(l.points, x, y, r).map(points => ({ colour: l.colour, points })));
    }
    rub = to;
    draw();
  }

  for (const [colour, hex] of Object.entries(PENS)) {
    const b = document.createElement('button');
    const name = { yellow: 'Жёлтый', red: 'Красный', green: 'Зелёный', blue: 'Синий', black: 'Чёрный' }[colour];
    b.dataset.pen = colour;
    b.title = `${name}: рисуй по модели. Второе нажатие выключает`;
    b.setAttribute('aria-label', name);
    b.setAttribute('aria-pressed', false);
    b.style.setProperty('--pen', hex);
    b.onclick = () => setPen(pen === colour ? null : colour);
    $('pens').append(b);
  }
  const eraser = document.createElement('button');
  eraser.dataset.pen = 'eraser';
  eraser.textContent = 'Ластик';
  eraser.title = 'Веди по линии: ластик сотрёт только этот кусок. Второе нажатие выключает';
  eraser.setAttribute('aria-pressed', false);
  eraser.onclick = () => setPen(pen === 'eraser' ? null : 'eraser');
  $('pens').append(eraser);
  $('undo').onclick = undo;
  $('erase').onclick = () => { const d = current(); d.past.push(d.lines); d.lines = []; change(); };
  $('copy').onclick = onCopy;
  addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.code === 'KeyZ') { e.preventDefault(); undo(); }
  });

  canvas.addEventListener('pointerdown', e => {
    if (!pen || line || rub || e.button) return;
    if (pen === 'eraser') {
      if (!lines().length) return;
      current().past.push(lines());
      rub = point(e);
      erase(e);
    } else {
      if (!current()) drawings[key()] = { lines: [], past: [], pose: pose() };
      const d = current();
      line = { colour: pen, points: point(e) };
      d.past.push(d.lines);
      d.lines = [...d.lines, line];
      draw();
    }
    try { canvas.setPointerCapture(e.pointerId); } catch { /* a synthetic event has no pointer */ }
  });
  canvas.addEventListener('pointermove', e => {
    if (rub) erase(e);
    if (!line) return;
    line.points.push(...point(e));
    draw();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => {
    if (rub) {
      const d = drawings[key()], before = d.past.at(-1);
      rub = null;
      // A rub that touched no line is not a step of the undo.
      if (JSON.stringify(before) === JSON.stringify(d.lines)) d.lines = d.past.pop();
      change();
    }
    if (!line) return;
    line.points = simplify(line.points, .4);
    line = null;
    change();
  });

  return {
    draw, setPen,
    get pen() { return pen; },
    // The camera of the drawing in this view, for the return to it.
    get pose() { return drawings[key()]?.lines.length ? drawings[key()].pose : null; },
    // Read the lines from a link into the current view.
    load(params) {
      const list = [...params].filter(([colour]) => colour in PENS)
        .map(([colour, text]) => ({ colour, points: text.split(',').map(Number) }))
        .filter(l => l.points.length >= 4 && l.points.length % 2 === 0 && l.points.every(Number.isFinite));
      if (list.length) { drawings[key()] = { lines: list, past: [], pose: pose() }; change(); }
    },
    query: () => lines().map(l => `${l.colour}=${l.points.map(v => +v.toFixed(1)).join(',')}`),
  };
}
