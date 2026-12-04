import { describe, it, expect } from 'vitest';
import { weightSummary } from './charts';

describe('weightSummary', () => {
  it('describes the trend change and goal for screen readers', () => {
    const s = weightSummary([
      { date: '2026-11-01', w: 75.4, trend: 75.0 },
      { date: '2026-11-30', w: 73.8, trend: 74.1 },
    ], 72);
    expect(s).toBe('체중 추이 그래프, 11월 1일 (일)부터 11월 30일 (월)까지 추세 체중 75.0kg에서 74.1kg, 0.9kg 감소, 목표 72kg');
  });

  it('says no change and skips a missing goal', () => {
    const s = weightSummary([
      { date: '2026-11-01', w: 70, trend: 70 },
      { date: '2026-11-02', w: 70.4, trend: 70.02 },
    ], null);
    expect(s).toMatch(/변화 없음$/);
  });

  it('falls back to a plain label without points', () => {
    expect(weightSummary([], 70)).toBe('체중 추이 그래프');
  });
});
