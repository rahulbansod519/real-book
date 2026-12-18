import { describe, it, expect } from 'vitest';
import { paperLight, shadowSamples, KEY_DIR } from '../src/book/light.js';

const unit = (x, y, z) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

describe('paperLight', () => {
  it('leaves flat paper exactly as the static pages show it', () => {
    expect(paperLight([0, 0, 1]).light).toBeCloseTo(1, 10);
    expect(paperLight([0, 0, 1]).through).toBe(0);
  });

  it('brightens paper tipped towards the lamp and darkens paper tipped away', () => {
    expect(paperLight(unit(-0.4, -0.3, 1)).light).toBeGreaterThan(1);
    expect(paperLight(unit(0.6, 0.3, 1)).light).toBeLessThan(0.95);
  });

  it('a page standing up with its back to the lamp is dim but glows a little through the paper', () => {
    const { light, through } = paperLight([1, 0, 0]);
    expect(light).toBeLessThan(0.7);
    expect(light).toBeGreaterThan(0.25);
    expect(through).toBeGreaterThan(0.05);
  });

  it('a page facing the lamp gets almost no light through from behind', () => {
    expect(paperLight(KEY_DIR).through).toBeLessThan(0.01);
  });
});

describe('shadowSamples', () => {
  const s = shadowSamples();
  it('shares out exactly the light that reaches flat paper', () => {
    expect(s.reduce((a, x) => a + x.w, 0)).toBeCloseTo(1, 10);
  });

  it('throws the lamp shadow away from the lamp: down and to the right', () => {
    const lamp = s.slice(0, 24);
    const ox = lamp.reduce((a, x) => a + x.ox, 0) / lamp.length;
    const oy = lamp.reduce((a, x) => a + x.oy, 0) / lamp.length;
    expect(ox).toBeCloseTo(-KEY_DIR[0] / KEY_DIR[2], 2);
    expect(oy).toBeCloseTo(-KEY_DIR[1] / KEY_DIR[2], 2);
    expect(ox).toBeGreaterThan(0);
    expect(oy).toBeGreaterThan(0);
  });

  it('spreads the room light all around, centred overhead', () => {
    const sky = s.slice(24);
    expect(Math.abs(sky.reduce((a, x) => a + x.ox, 0) / sky.length)).toBeLessThan(0.1);
    expect(Math.abs(sky.reduce((a, x) => a + x.oy, 0) / sky.length)).toBeLessThan(0.1);
    expect(Math.max(...sky.map((x) => Math.hypot(x.ox, x.oy)))).toBeLessThan(3);
  });
});
