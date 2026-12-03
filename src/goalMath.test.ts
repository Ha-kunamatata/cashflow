import { describe, it, expect } from 'vitest';
import { normCdf, goalOdds } from './goalMath';

describe('normCdf', () => {
  it('matches known values', () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 6);
    expect(normCdf(1.2816)).toBeCloseTo(0.9, 3);
    expect(normCdf(-1.96)).toBeCloseTo(0.025, 3);
  });
});

describe('goalOdds', () => {
  it('needs three months of history', () => {
    expect(goalOdds([100, 100], 1000, 10)).toBeNull();
  });
  it('is about half when the average just meets the target', () => {
    const r = goalOdds([400000, 600000, 500000, 450000, 550000], 5000000, 10)!;
    expect(r.p).toBeGreaterThan(0.45);
    expect(r.p).toBeLessThan(0.55);
    expect(r.for80).toBeGreaterThan(500000);
  });
  it('is high when saving comfortably and low when far behind', () => {
    expect(goalOdds([800000, 900000, 850000], 3000000, 6)!.p).toBeGreaterThan(0.95);
    expect(goalOdds([100000, 50000, 150000], 3000000, 6)!.p).toBeLessThan(0.05);
  });
  it('more volatile saving widens the odds toward the middle', () => {
    const steady = goalOdds([300000, 310000, 290000, 300000], 2400000, 10)!.p;
    const shaky = goalOdds([0, 600000, 0, 600000], 2400000, 10)!.p;
    expect(steady).toBeGreaterThan(shaky);
  });
});
