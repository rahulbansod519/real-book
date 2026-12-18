// Page-curl geometry. Page-local coordinates: the spine is x = 0, the outer
// edge x = W, top y = 0, bottom y = H. A page bends around a cylinder of radius
// r whose axis lies along the fold line. Points on the far side of the line
// (direction n) wrap around the cylinder and land face-down on top.
// The vertex shader in gl.js implements exactly the same maths.

export const R_MAX_FRAC = 0.22;

/** The corner can't travel further from the spine than the paper allows. */
export function clampMouse(corner, mouse, W, H) {
  let { x, y } = mouse;
  const near = { x: 0, y: corner.y }; // spine point on the corner's row
  const far = { x: 0, y: H - corner.y }; // other end of the spine
  const lim = (cx, cy, R) => {
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
    if (d > R) {
      x = cx + (dx / d) * R;
      y = cy + (dy / d) * R;
    }
  };
  lim(near.x, near.y, W);
  lim(far.x, far.y, Math.hypot(W, H));
  return { x, y };
}

export function computeFold(corner, mouse, W, H) {
  const m = clampMouse(corner, mouse, W, H);
  const dx = corner.x - m.x, dy = corner.y - m.y;
  const D = Math.hypot(dx, dy);
  if (D < 1e-6) return { nx: 1, ny: 0, px: corner.x + 1, py: corner.y, r: 0, progress: 0, mx: m.x, my: m.y };
  const nx = dx / D, ny = dy / D;
  const progress = Math.min(1, D / (2 * W));
  // the spine (both ends) must stay on the flat side: (q - c)·n + (D + πr)/2 <= 0
  const room = Math.min(...[0, H].map((qy) => -2 * ((0 - corner.x) * nx + (qy - corner.y) * ny) - D));
  const r = Math.max(0, Math.min(R_MAX_FRAC * W * Math.sin(Math.PI * progress) ** 1.6, room / Math.PI));
  const d0 = foldDistance(D, r);
  return { nx, ny, px: corner.x - nx * d0, py: corner.y - ny * d0, r, progress, mx: m.x, my: m.y };
}

/**
 * Distance d0 from the fold line to the corner such that the curled corner
 * lands exactly D away from where it started (i.e. under the finger).
 * On the flat flipped part: 2·d0 − πr = D. On the cylinder: d0 − r·sin(d0/r) = D.
 */
export function foldDistance(D, r) {
  if (r <= 0 || D >= Math.PI * r) return (D + Math.PI * r) / 2;
  let lo = 0, hi = Math.PI * r;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (mid - r * Math.sin(mid / r) < D) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function curlPoint(x, y, f) {
  const d = (x - f.px) * f.nx + (y - f.py) * f.ny;
  if (d <= 0) return { x, y, z: 0 };
  const bx = x - f.nx * d, by = y - f.ny * d;
  let along, z;
  if (f.r > 0 && d < Math.PI * f.r) {
    const t = d / f.r;
    along = f.r * Math.sin(t);
    z = f.r * (1 - Math.cos(t));
  } else {
    along = -(d - Math.PI * f.r);
    z = 2 * f.r;
  }
  return { x: bx + f.nx * along, y: by + f.ny * along, z };
}

/** Darkening of the paper near the spine. s = distance from spine / page width. */
export function gutterShade(s) {
  return 1 - 0.2 * Math.exp(-s / 0.025) - 0.07 * Math.exp(-s / 0.12);
}

/** CSS gradient that matches gutterShade, for the static pages. side: 'left'|'right' */
export function gutterGradient(side) {
  const dir = side === 'right' ? 'to right' : 'to left';
  const stops = [];
  for (const s of [0, 0.01, 0.025, 0.05, 0.08, 0.12, 0.18, 0.26, 0.36, 0.5]) {
    const a = (1 - gutterShade(s)).toFixed(4);
    stops.push(`rgba(0,0,0,${a}) ${(s * 100).toFixed(1)}%`);
  }
  return `linear-gradient(${dir}, ${stops.join(', ')})`;
}
