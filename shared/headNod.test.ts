import { describe, it, expect } from 'vitest';
import { HeadNodShake, PointerSmoother, clampSensitivity, HEAD_SENSITIVITY_DEFAULT } from './access.js';
const run = (g: HeadNodShake, seq: Array<[number, number]>, t0 = 0, dt = 50) => seq.map(([p, y], i) => g.update(p, y, t0 + i * dt)).filter(Boolean);
describe('Head Control: nod, shake, calm cursor', () => {
  it('a nod (down then up) fires once; a second nod inside the cooldown does not', () => {
    const g = new HeadNodShake();
    expect(run(g, [[0, 0], [0.03, 0], [0.07, 0], [0.08, 0], [0.04, 0], [0.01, 0]])).toEqual(['nod']);
    expect(run(g, [[0.08, 0], [0.01, 0]], 400)).toEqual([]); // cooldown
    expect(run(g, [[0.08, 0], [0.01, 0]], 2000)).toEqual(['nod']);
  });
  it('looking down and staying down is not a nod', () => {
    expect(run(new HeadNodShake(), Array.from({ length: 30 }, () => [0.08, 0] as [number, number]))).toEqual([]);
  });
  it('a shake (left, right, back to centre) fires once', () => {
    expect(run(new HeadNodShake(), [[0, 0], [0, -0.08], [0, 0], [0, 0.08], [0, 0.01]])).toEqual(['shake']);
  });
  it('small moves inside the dead zone do not move the cursor; big ones move it slowly', () => {
    const s = new PointerSmoother(500, 500);
    for (let i = 0; i < 10; i++) s.update(505, 503);
    expect([s.x, s.y]).toEqual([500, 500]);
    const p = s.update(900, 500);
    expect(p.x).toBeGreaterThan(500); expect(p.x).toBeLessThan(560);
  });
  it('sensitivity defaults low and is clamped', () => {
    expect(HEAD_SENSITIVITY_DEFAULT).toBeLessThan(1);
    expect(clampSensitivity('abc')).toBe(HEAD_SENSITIVITY_DEFAULT);
    expect(clampSensitivity(9)).toBe(1.5);
  });
});
