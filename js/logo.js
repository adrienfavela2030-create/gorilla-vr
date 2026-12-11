// Hand-drawn chalk wordmark. Single irregular strokes, not a UI font.
const GLYPHS = {
  B: [
    [[0.16, 0.06], [0.14, 0.96]],
    [[0.16, 0.08], [0.62, 0.02], [0.84, 0.2], [0.7, 0.4], [0.18, 0.46]],
    [[0.18, 0.48], [0.72, 0.5], [0.92, 0.7], [0.66, 0.98], [0.14, 0.94]],
  ],
  E: [
    [[0.18, 0.04], [0.16, 0.97]],
    [[0.16, 0.08], [0.86, 0.02]],
    [[0.18, 0.48], [0.7, 0.52]],
    [[0.14, 0.94], [0.9, 0.98]],
  ],
  T: [
    [[0.02, 0.12], [0.96, 0.04]],
    [[0.52, 0.08], [0.4, 0.98]],
  ],
  H: [
    [[0.16, 0.02], [0.14, 0.98]],
    [[0.82, 0.04], [0.86, 0.97]],
    [[0.14, 0.5], [0.84, 0.46]],
  ],
  M: [
    [[0.06, 0.98], [0.14, 0.04]],
    [[0.14, 0.04], [0.5, 0.66], [0.84, 0.02]],
    [[0.84, 0.02], [0.96, 0.98]],
  ],
  O: [
    [[0.5, 0.06], [0.16, 0.2], [0.06, 0.52], [0.18, 0.86], [0.52, 0.98], [0.84, 0.82], [0.96, 0.48], [0.82, 0.16], [0.56, 0.04]],
  ],
  N: [
    [[0.14, 0.98], [0.2, 0.04]],
    [[0.2, 0.06], [0.78, 0.94]],
    [[0.74, 0.06], [0.88, 0.98]],
  ],
  S: [
    [[0.86, 0.16], [0.58, 0.02], [0.22, 0.1], [0.1, 0.3], [0.28, 0.46], [0.7, 0.54], [0.9, 0.72], [0.7, 0.96], [0.28, 0.98], [0.08, 0.82]],
  ],
  R: [
    [[0.16, 0.98], [0.18, 0.04]],
    [[0.18, 0.08], [0.62, 0.02], [0.88, 0.2], [0.62, 0.42], [0.18, 0.46]],
    [[0.4, 0.46], [0.92, 0.98]],
  ],
};

const WIDE = { M: 1.05, O: 0.86, T: 0.82, W: 1.05 };

function rng(seed) {
  let s = seed || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function stroke(ctx, pts, x, y, w, h, width, seed) {
  const rnd = rng(seed);
  ctx.fillStyle = '#f3f0e7';
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = x + pts[i][0] * w;
    const ay = y + pts[i][1] * h;
    const bx = x + pts[i + 1][0] * w;
    const by = y + pts[i + 1][1] * h;
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, (len / 2.4) | 0);
    for (let k = 0; k <= steps; k++) {
      if (rnd() < 0.07) continue;
      const t = k / steps;
      const px = ax + (bx - ax) * t + (rnd() - 0.5) * width * 0.85;
      const py = ay + (by - ay) * t + (rnd() - 0.5) * width * 0.85;
      const rad = width * (0.25 + rnd() * 0.62);
      ctx.globalAlpha = 0.15 + rnd() * 0.32;
      ctx.beginPath();
      ctx.ellipse(px, py, rad, rad * (0.42 + rnd() * 0.45), rnd() * 6.28, 0, 6.283);
      ctx.fill();
    }
  }
}

function letter(ctx, ch, x, y, w, h, seed) {
  const g = GLYPHS[ch];
  if (!g) return;
  const rnd = rng(seed);
  ctx.save();
  const rot = (rnd() - 0.5) * 0.05;
  const dy = (rnd() - 0.5) * h * 0.05;
  ctx.translate(x + w * 0.5, y + h * 0.5 + dy);
  ctx.rotate(rot);
  ctx.translate(-(x + w * 0.5), -(y + h * 0.5));
  g.forEach((pts, i) => {
    stroke(ctx, pts, x, y, w, h, h * 0.085, seed + 19 + i * 13);
    stroke(ctx, pts, x, y, w, h, h * 0.045, seed + 90 + i * 7);
  });
  ctx.restore();
}

function wordWidth(word, h, gap) {
  let w = 0;
  for (const ch of word) {
    if (ch === ' ') { w += h * 0.34; continue; }
    w += h * 0.62 * (WIDE[ch] || 1) + gap;
  }
  return Math.max(0, w - gap);
}

function fitWord(word, maxW, maxH, gapRatio) {
  let h = maxH;
  let gap = h * gapRatio;
  let width = wordWidth(word, h, gap);
  if (width > maxW) {
    const s = maxW / width;
    h *= s;
    gap *= s;
  }
  return { h, gap };
}

function drawWord(ctx, word, cx, y, h, gap, seed) {
  let x = cx - wordWidth(word, h, gap) / 2;
  let i = 0;
  for (const ch of word) {
    if (ch === ' ') { x += h * 0.34; i++; continue; }
    const lw = h * 0.62 * (WIDE[ch] || 1);
    letter(ctx, ch, x, y, lw, h, seed + i * 41);
    x += lw + gap;
    i++;
  }
}

export function drawLogo(canvas) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
  const top = fitWord('BE THE', w * 0.72, h * 0.2, 0.18);
  drawWord(ctx, 'BE THE', w / 2, h * 0.07, top.h, top.gap, 4);
  const bot = fitWord('MONSTER', w * 0.8, h * 0.5, 0.03);
  const y2 = Math.min(h * 0.34, h - bot.h - h * 0.06);
  drawWord(ctx, 'MONSTER', w / 2, y2, bot.h, bot.gap, 21);
  // stray chalk dust
  const rnd = rng(99);
  ctx.fillStyle = '#f3f0e7';
  for (let i = 0; i < 220; i++) {
    ctx.globalAlpha = 0.05 + rnd() * 0.18;
    const x = w * 0.08 + rnd() * w * 0.84;
    const y = h * 0.08 + rnd() * h * 0.84;
    ctx.fillRect(x, y, 1 + rnd() * 2.2, 1 + rnd() * 1.4);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(rnd() * w, rnd() * h);
    ctx.lineTo(rnd() * w, rnd() * h);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
}

export function logoTexture() {
  const c = document.createElement('canvas');
  c.width = 1400;
  c.height = 780;
  drawLogo(c);
  const tex = new window.THREE.CanvasTexture(c);
  tex.encoding = window.THREE.sRGBEncoding;
  tex.anisotropy = 4;
  return tex;
}
