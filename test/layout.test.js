import { describe, it, expect } from 'vitest';
import { spreadFor, spreadStart, nextPage, prevPage, chooseMode, fitBook } from '../src/book/layout.js';

describe('spreadFor (double)', () => {
  it('shows the cover alone on the right', () => {
    expect(spreadFor(1, 10, 'double')).toEqual({ left: null, right: 1 });
  });
  it('pairs even-left / odd-right', () => {
    expect(spreadFor(2, 10, 'double')).toEqual({ left: 2, right: 3 });
    expect(spreadFor(3, 10, 'double')).toEqual({ left: 2, right: 3 });
  });
  it('leaves the last even page alone on the left', () => {
    expect(spreadFor(10, 10, 'double')).toEqual({ left: 10, right: null });
  });
  it('handles a one-page document', () => {
    expect(spreadFor(1, 1, 'double')).toEqual({ left: null, right: 1 });
  });
  it('clamps out-of-range pages', () => {
    expect(spreadFor(99, 9, 'double')).toEqual({ left: 8, right: 9 });
    expect(spreadFor(0, 9, 'double')).toEqual({ left: null, right: 1 });
  });
});

describe('spreadFor (single)', () => {
  it('shows one page on the right', () => {
    expect(spreadFor(4, 10, 'single')).toEqual({ left: null, right: 4 });
  });
});

describe('navigation', () => {
  it('spreadStart is the first page of a spread', () => {
    expect(spreadStart(3, 'double')).toBe(2);
    expect(spreadStart(1, 'double')).toBe(1);
    expect(spreadStart(3, 'single')).toBe(3);
  });
  it('steps through spreads', () => {
    expect(nextPage(1, 10, 'double')).toBe(2);
    expect(nextPage(3, 10, 'double')).toBe(4);
    expect(prevPage(4, 10, 'double')).toBe(2);
    expect(prevPage(2, 10, 'double')).toBe(1);
    expect(nextPage(5, 10, 'single')).toBe(6);
  });
  it('returns null at the ends', () => {
    expect(nextPage(1, 1, 'double')).toBeNull();
    expect(nextPage(10, 10, 'double')).toBeNull();
    expect(nextPage(8, 9, 'double')).toBeNull();
    expect(prevPage(1, 10, 'double')).toBeNull();
    expect(nextPage(10, 10, 'single')).toBeNull();
    expect(prevPage(1, 10, 'single')).toBeNull();
  });
});

describe('chooseMode', () => {
  it('uses single page on portrait or narrow windows', () => {
    expect(chooseMode(800, 1200, 0.7)).toBe('single');
    expect(chooseMode(600, 400, 0.7)).toBe('single');
  });
  it('uses a spread on a normal laptop screen', () => {
    expect(chooseMode(1512, 982, 0.7)).toBe('double');
  });
});

describe('fitBook', () => {
  it('returns whole pixels and fits the viewport', () => {
    const f = fitBook(1512, 982, 0.707, 'double', 1);
    for (const v of Object.values(f)) expect(Number.isInteger(v)).toBe(true);
    expect(f.pageW * 2).toBeLessThanOrEqual(1512);
    expect(f.pageH).toBeLessThanOrEqual(982);
    expect(Math.abs(f.pageW / f.pageH - 0.707)).toBeLessThan(0.01);
    expect(f.x).toBe(Math.round((1512 - 2 * f.pageW) / 2));
  });
  it('zoom scales the page', () => {
    const a = fitBook(1512, 982, 0.707, 'double', 1);
    const b = fitBook(1512, 982, 0.707, 'double', 2);
    expect(Math.abs(b.pageH - 2 * a.pageH)).toBeLessThanOrEqual(1);
  });
});
