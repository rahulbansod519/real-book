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

describe('hinge at the spine', () => {
  // a keyboard turn: the corner travels straight across to its mirror position, lifted a little mid-way
  const path = (k) => ({ x: W - 2 * W * k, y: H - 0.025 * H * Math.sin(Math.PI * k) });
  // distance between the spine and the fold line: the strip of the old page still lying flat by the spine
  const spineGap = (f) => -Math.max(...[0, H].map((qy) => (0 - f.px) * f.nx + (qy - f.py) * f.ny));

  it('leaves no strip of the old page lying flat beside the spine late in a turn', () => {
    for (const k of [0.75, 0.8, 0.85, 0.9, 0.95, 0.98]) {
      const f = computeFold(BR, path(k), W, H);
      expect(spineGap(f)).toBeLessThan(0.5);
    }
  });

  it('still puts the corner under the mouse while the page stands up', () => {
    for (let k = 0.02; k < 1; k += 0.02) {
      const f = computeFold(BR, path(k), W, H);
      const p = curlPoint(W, H, f);
      expect(Math.hypot(p.x - f.mx, p.y - f.my)).toBeLessThan(1e-3);
    }
  });

  it('lifts the page off the left page while it is still turning', () => {
    const f = computeFold(BR, path(0.8), W, H);
    expect(curlPoint(W / 2, H / 2, f).z).toBeGreaterThan(2 * f.r + 5);
  });

  it('keeps the spine edge attached all the way through', () => {
    for (let k = 0; k <= 1; k += 0.01) {
      const f = computeFold(BR, path(k), W, H);
      for (const y of [0, H / 2, H]) expect(Math.abs(curlPoint(0, y, f).z)).toBeLessThan(1e-6);
    }
  });

  it('moves smoothly: no point of the paper jumps between neighbouring frames', () => {
    let prev = null, worst = 0;
    for (let k = 0; k <= 1.0000001; k += 0.002) {
      const f = computeFold(BR, path(k), W, H);
      const pts = [];
      for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) pts.push(curlPoint((W * i) / 10, (H * j) / 10, f));
      if (prev) pts.forEach((p, i) => (worst = Math.max(worst, Math.hypot(p.x - prev[i].x, p.y - prev[i].y, p.z - prev[i].z))));
      prev = pts;
    }
    // the mouse moves 2 px per step; paper may move a few times that, never a leap
    expect(worst).toBeLessThan(8);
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
