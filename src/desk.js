// A procedurally generated dark wood desk (blurred and vignetted in CSS).
export function makeWood(w = 900, h = 560) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  // smooth 1D value noise
  const rnd = (i) => {
    const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const vnoise = (x) => {
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    return rnd(i) * (1 - u) + rnd(i + 1) * u;
  };
  const plankH = h / 4;
  for (let y = 0; y < h; y++) {
    const plank = Math.floor(y / plankH);
    const py = y - plank * plankH;
    const tone = 0.85 + rnd(plank + 3) * 0.3;
    for (let x = 0; x < w; x++) {
      const xx = x + plank * 397;
      const warp = vnoise(xx * 0.004 + plank * 9) * 18 + vnoise(xx * 0.02) * 2.5;
      const ring = Math.sin((py + warp) * 0.55 + vnoise(xx * 0.01 + 50) * 6);
      const fine = vnoise(xx * 0.9 + py * 7.3) * 0.12;
      let v = (0.5 + 0.5 * ring) * 0.35 + 0.65 + fine;
      if (py < 1.5) v *= 0.45; // seam between planks
      v *= tone;
      const k = (y * w + x) * 4;
      img.data[k] = 92 * v;
      img.data[k + 1] = 56 * v;
      img.data[k + 2] = 34 * v;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.85);
}
