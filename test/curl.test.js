import { describe, it, expect } from 'vitest';
import { computeFold, curlPoint, clampMouse, gutterShade } from '../src/book/curl.js';

const W = 500, H = 700;
const BR = { x: W, y: H };

describe('computeFold', () => {
  it('is a no-op when the corner has not moved', () => {
    const f = computeFold(BR, { x: W, y: H }, W, H);
    expect(f.progress).toBe(0);
    const p = curlPoint(250, 300, f);
    expect(p).toEqual({ x: 250, y: 300, z: 0 });
  });

  it('puts the lifted corner where the mouse is', () => {
    const m = { x: 300, y: 620 };
    const f = computeFold(BR, m, W, H);
    const p = curlPoint(W, H, f);
    expect(Math.hypot(p.x - m.x, p.y - m.y)).toBeLessThan(1e-6);
    expect(p.z).toBeGreaterThan(0);
    expect(p.z).toBeLessThanOrEqual(2 * f.r + 1e-9);
  });

  it('tracks the mouse both on the curl and once the corner lies flat', () => {
    for (const m of [{ x: 480, y: 690 }, { x: 420, y: 650 }, { x: 100, y: 690 }, { x: -200, y: 600 }]) {
      const f = computeFold(BR, m, W, H);
      const p = curlPoint(W, H, f);
      expect(Math.hypot(p.x - f.mx, p.y - f.my)).toBeLessThan(1e-4);
    }
  });

  it('keeps points on the spine side of the fold flat', () => {
    const f = computeFold(BR, { x: 300, y: 620 }, W, H);
    expect(curlPoint(10, 10, f)).toEqual({ x: 10, y: 10, z: 0 });
  });

  it('wraps points around the cylinder', () => {
    const f = computeFold(BR, { x: 200, y: 700 }, W, H);
    expect(f.r).toBeGreaterThan(0);
    // a point just past the fold line lifts but less than 2r
    const d = 0.5 * Math.PI * f.r;
    const x = f.px + f.nx * d, y = f.py + f.ny * d;
    const p = curlPoint(x, y, f);
    expect(p.z).toBeCloseTo(f.r, 6);
  });

  it('is fully flipped onto the left page at the end', () => {
    const f = computeFold(BR, { x: -W, y: H }, W, H);
    expect(f.progress).toBeCloseTo(1, 6);
    const p = curlPoint(400, 300, f);
    expect(p.x).toBeCloseTo(-400, 4);
    expect(p.y).toBeCloseTo(300, 4);
  });

  it('never detaches the page from the spine', () => {
    for (const m of [{ x: -300, y: 650 }, { x: 0, y: 200 }, { x: 100, y: 900 }, { x: -480, y: 690 }]) {
      const f = computeFold(BR, m, W, H);
      expect(curlPoint(0, 0, f).z).toBeCloseTo(0, 6);
      expect(curlPoint(0, H, f).z).toBeCloseTo(0, 6);
    }
  });
});

describe('clampMouse', () => {
  it('keeps the corner within one page width of the spine', () => {
    const m = clampMouse(BR, { x: -2000, y: H }, W, H);
    expect(Math.hypot(m.x - 0, m.y - H)).toBeLessThanOrEqual(W + 1e-6);
  });
  it('leaves reachable positions alone', () => {
    expect(clampMouse(BR, { x: 300, y: 650 }, W, H)).toEqual({ x: 300, y: 650 });
  });
});

describe('gutterShade', () => {
  it('is darkest at the spine and fades to 1', () => {
    expect(gutterShade(0)).toBeLessThan(0.85);
    expect(gutterShade(0.6)).toBeCloseTo(1, 2);
    expect(gutterShade(0.05)).toBeGreaterThan(gutterShade(0));
  });
});
