// Model contours over the reference photo: the silhouette and the strongest inner edges of the
// rendered 3D view, drawn in the 1000x668 pixel space of the photos so they line up exactly.
const W = 1000, H = 668;
const SIL_THRESHOLD = 150;    // Sobel sum (up to ~1020) on the alpha channel
const INNER_THRESHOLD = 210;  // Sobel sum on brightness, only well inside the model

export function createContours(canvas) {
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const snap = document.createElement('canvas'); snap.width = W; snap.height = H;
  const sctx = snap.getContext('2d', { willReadFrequently: true });
  const edge = document.createElement('canvas'); edge.width = W; edge.height = H;
  const ectx = edge.getContext('2d');
  const img = ectx.createImageData(W, H);
  const alpha = new Uint8Array(W * H), lum = new Float32Array(W * H);
  const sil = new Uint8Array(W * H), inner = new Uint8Array(W * H);

  return {
    draw(source) {
      sctx.clearRect(0, 0, W, H);
      sctx.drawImage(source, 0, 0, W, H);
      const d = sctx.getImageData(0, 0, W, H).data;
      for (let p = 0, i = 0; p < W * H; p++, i += 4) {
        alpha[p] = d[i + 3];
        lum[p] = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
      }
      sil.fill(0); inner.fill(0);
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          const a00 = alpha[i - W - 1], a01 = alpha[i - W], a02 = alpha[i - W + 1];
          const a10 = alpha[i - 1], a12 = alpha[i + 1];
          const a20 = alpha[i + W - 1], a21 = alpha[i + W], a22 = alpha[i + W + 1];
          if (!(a00 | a01 | a02 | a10 | alpha[i] | a12 | a20 | a21 | a22)) continue;
          const ga = Math.abs(a02 + 2 * a12 + a22 - a00 - 2 * a10 - a20)
                   + Math.abs(a20 + 2 * a21 + a22 - a00 - 2 * a01 - a02);
          if (ga > SIL_THRESHOLD) { sil[i] = 1; continue; }
          if (alpha[i] < 250 || a00 < 250 || a01 < 250 || a02 < 250 || a10 < 250
            || a12 < 250 || a20 < 250 || a21 < 250 || a22 < 250) continue;
          const l00 = lum[i - W - 1], l01 = lum[i - W], l02 = lum[i - W + 1];
          const l10 = lum[i - 1], l12 = lum[i + 1];
          const l20 = lum[i + W - 1], l21 = lum[i + W], l22 = lum[i + W + 1];
          const gx = l02 + 2 * l12 + l22 - l00 - 2 * l10 - l20;
          const gy = l20 + 2 * l21 + l22 - l00 - 2 * l01 - l02;
          if (Math.abs(gx) + Math.abs(gy) > INNER_THRESHOLD) inner[i] = 1;
        }
      }
      const out = img.data;
      out.fill(0);
      for (let p = 0, i = 0; p < W * H; p++, i += 4) {
        if (sil[p]) { out[i] = 40; out[i + 1] = 240; out[i + 2] = 255; out[i + 3] = 255; }
        else if (inner[p]) { out[i] = 40; out[i + 1] = 225; out[i + 2] = 255; out[i + 3] = 165; }
      }
      ectx.clearRect(0, 0, W, H);
      ectx.putImageData(img, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.shadowColor = 'rgba(0, 14, 24, .9)';
      ctx.shadowBlur = 3;
      ctx.drawImage(edge, 0, 0);
      ctx.restore();
      ctx.drawImage(edge, 0, 0);
    },
    clear() { ctx.clearRect(0, 0, W, H); },
  };
}
