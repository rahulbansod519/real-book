// One light setup for the whole scene: a soft room lamp above the top-left of
// the desk, plus light from the room around (the "sky"). The turning page is
// shaded by it and casts its shadow from it, so the two always agree.
// Screen space: x right, y down, z up towards the reader. Directions point from
// the paper towards the light.

const norm = ([x, y, z]) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

export const KEY_DIR = norm([-0.28, -0.38, 1]); // the lamp
export const KEY = 0.55; // lamp strength
export const SKY = 0.45; // light from the room around, arriving from the whole upper hemisphere
export const GROUND = 0.35; // light bounced back up off the open book (reaches surfaces facing down)
export const TRANSMIT = 0.2; // share of light that passes through a sheet of paper
export const KEY_SIZE = 0.12; // angular radius of the lamp (radians): sets how soft its shadow is
export const SKY_MAX = (70 * Math.PI) / 180; // sky directions sampled for shadows, from overhead to this far down

const FLAT = SKY + KEY * KEY_DIR[2]; // light reaching paper lying flat

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Light on the paper as seen from its normal n (unit, visible side), relative to flat paper (= 1). */
export function paperLight(n) {
  const nz = n[2];
  const lamp = dot(n, KEY_DIR);
  const direct = SKY * ((1 + nz) / 2 + GROUND * ((1 - nz) / 2)) + KEY * Math.max(0, lamp);
  const through = TRANSMIT * (KEY * Math.max(0, -lamp) + SKY * ((1 - nz) / 2));
  return { light: (direct + through) / FLAT, through: through / FLAT };
}

/**
 * Light directions for soft shadows. Each sample covers an equal share of the
 * light that reaches flat paper; `w` is that share, (ox, oy) how far a point at
 * height z lands from its own position when projected along it (multiply by z).
 */
export function shadowSamples(nKey = 24, nSky = 40) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const out = [];
  // lamp: a small disc of directions around KEY_DIR, each weighted by how squarely it hits flat paper
  const t1 = norm([KEY_DIR[2], 0, -KEY_DIR[0]]);
  const t2 = [KEY_DIR[1] * t1[2] - KEY_DIR[2] * t1[1], KEY_DIR[2] * t1[0] - KEY_DIR[0] * t1[2], KEY_DIR[0] * t1[1] - KEY_DIR[1] * t1[0]];
  const keys = [];
  for (let i = 0; i < nKey; i++) {
    const r = KEY_SIZE * Math.sqrt((i + 0.5) / nKey), a = i * golden;
    keys.push(norm([0, 1, 2].map((k) => KEY_DIR[k] + r * (Math.cos(a) * t1[k] + Math.sin(a) * t2[k]))));
  }
  const keyCos = keys.reduce((s, d) => s + d[2], 0);
  for (const d of keys) out.push({ ox: -d[0] / d[2], oy: -d[1] / d[2], w: (KEY * KEY_DIR[2] * (d[2] / keyCos)) / FLAT });
  // room light: cosine-weighted directions over the upper hemisphere, equal shares
  const sMax = Math.sin(SKY_MAX);
  for (let i = 0; i < nSky; i++) {
    const r = sMax * Math.sqrt((i + 0.5) / nSky), a = i * golden + 0.5;
    const d = [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
    out.push({ ox: -d[0] / d[2], oy: -d[1] / d[2], w: SKY / nSky / FLAT });
  }
  return out;
}
