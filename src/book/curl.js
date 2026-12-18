// Page-curl geometry. Page-local coordinates: the spine is x = 0, the outer
// edge x = W, top y = 0, bottom y = H. Across the fold line the paper bends
// around a cylinder of radius r for an angle a, then carries on straight.
// a = π is the classic peel: the turned part lies face-down on top. Later in a
// turn the fold moves onto the spine and a < π: the leaf rises from the
// binding and leans over, as a bound page does, instead of leaving a strip of
// itself flat beside the spine and creasing there.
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

// progress over which the fold slides onto the spine (the page becomes hinged)
export const HINGE_FROM = 0.3, HINGE_TO = 0.72;
export const HINGE_R_FRAC = 0.09; // bend radius at the binding, as a fraction of the page width

export function computeFold(corner, mouse, W, H) {
  const m = clampMouse(corner, mouse, W, H);
  const dx = corner.x - m.x, dy = corner.y - m.y;
  const D = Math.hypot(dx, dy);
  if (D < 1e-6) return { nx: 1, ny: 0, px: corner.x + 1, py: corner.y, r: 0, a: Math.PI, progress: 0, mx: m.x, my: m.y };
  const nx = dx / D, ny = dy / D;
  const progress = Math.min(1, D / (2 * W));
  // furthest the fold can sit from the corner with the whole spine still on the flat side
  const reach = Math.max(0, Math.min(...[0, H].map((qy) => -((0 - corner.x) * nx + (qy - corner.y) * ny))));
  // a bend of radius `fill` at the spine lets the turned part lie flat exactly under the mouse
  const fill = Math.max(0, (2 * reach - D) / Math.PI);
  const w = smoothstep(HINGE_FROM, HINGE_TO, progress);
  // a loose curl while peeling; once hinged, a bound page bends tightly at its root
  const curl = R_MAX_FRAC * W * Math.sin(Math.PI * progress) ** 1.6;
  const bend = curl + (Math.min(curl, HINGE_R_FRAC * W) - curl) * w;
  // as the page comes down, the bend at the spine eases open to `fill`, so the leaf settles instead of dropping
  const r = Math.min(fill, Math.max(bend, fill * smoothstep(0.55, 1, progress)));
  const peel = foldDistance(D, r);
  let d0 = peel, a = Math.PI;
  if (w > 0 && reach > peel) {
    // blend the wrap angle from the peel (π) towards the hinged pose, then place the fold to match
    a = Math.PI - (Math.PI - wrapAngle(reach, D, r)) * w;
    const fit = (D + r * Math.sin(a) - r * a * Math.cos(a)) / (1 - Math.cos(a));
    if (fit >= r * a && fit >= peel) d0 = Math.min(reach, fit);
    else a = Math.PI;
  }
  return { nx, ny, px: corner.x - nx * d0, py: corner.y - ny * d0, r, a, progress, mx: m.x, my: m.y };
}

/**
 * How far round the cylinder the paper goes (0..π) so that, with the fold d0
 * from the corner, the corner is seen D away from where it started.
 */
export function wrapAngle(d0, D, r) {
  const target = d0 - D; // where the corner must appear, measured from the fold along n
  const seen = (a) => (r > 0 && a * r > d0 ? r * Math.sin(d0 / r) : r * Math.sin(a) + (d0 - a * r) * Math.cos(a));
  if (seen(Math.PI) >= target - 1e-9) return Math.PI;
  let lo = 0, hi = Math.PI; // seen() falls as a grows
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (seen(mid) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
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
  const a = f.a ?? Math.PI;
  let along, z;
  if (f.r > 0 && d < a * f.r) {
    const t = d / f.r;
    along = f.r * Math.sin(t);
    z = f.r * (1 - Math.cos(t));
  } else {
    const s = d - a * f.r; // straight on past the bend
    along = f.r * Math.sin(a) + s * Math.cos(a);
    z = f.r * (1 - Math.cos(a)) + s * Math.sin(a);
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
