// Paper tones. A page is first rendered by PDF.js as black ink on white, then
// recoloured with canvas composite operations (GPU-fast, works for scanned
// images too). Night mode inverts brightness but keeps hue, so photos don't
// turn into negatives.

export const TONES = {
  white: { paper: '#fbfaf6', ink: '#1c1a17', night: false, label: 'White' },
  cream: { paper: '#f3ead6', ink: '#2a2219', night: false, label: 'Cream' },
  sepia: { paper: '#e7d3ae', ink: '#3a2a1a', night: false, label: 'Sepia' },
  night: { paper: '#1f1d1a', ink: '#d3cab9', night: true, label: 'Night' },
};

export const toneOf = (name) => TONES[name] || TONES.cream;

let grainTile = null;
// A small tile of paper fibre noise, multiplied over every page.
export function paperGrain() {
  if (grainTile) return grainTile;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < size * size; i++) {
    const v = 255 - Math.floor(rnd() * rnd() * 22);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = v - 2;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // a few faint fibres
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = '#6b5a40';
  for (let i = 0; i < 70; i++) {
    ctx.lineWidth = 0.4 + rnd() * 0.6;
    ctx.beginPath();
    const x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9 + 3, x + Math.cos(a) * 18, y + Math.sin(a) * 18);
    ctx.stroke();
  }
  grainTile = c;
  return c;
}

// Draws `src` (ink on white) into ctx, recoloured to the tone.
export function drawToned(ctx, src, w, h, toneName) {
  const t = toneOf(toneName);
  ctx.save();
  ctx.globalCompositeOperation = 'copy';
  ctx.filter = t.night ? 'invert(1) hue-rotate(180deg)' : 'none';
  ctx.drawImage(src, 0, 0, w, h);
  ctx.filter = 'none';
  if (t.night) {
    // white ink on black -> ink colour on black -> ink on night paper
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = t.ink;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = t.paper;
    ctx.fillRect(0, 0, w, h);
  } else {
    // black ink on white -> soft ink on white -> soft ink on paper colour
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = t.ink;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = t.paper;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalCompositeOperation = t.night ? 'soft-light' : 'multiply';
  ctx.globalAlpha = t.night ? 0.35 : 1;
  ctx.fillStyle = ctx.createPattern(paperGrain(), 'repeat');
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
