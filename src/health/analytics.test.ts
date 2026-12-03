import { describe, it, expect } from 'vitest';
import * as A from './analytics';
import * as D from './date';
import { emptyHealth, normalizeHealth, type HealthData } from './model';

function withWeights(entries: [string, number][], patch: Partial<HealthData['profile']> = {}): HealthData {
  const h = emptyHealth();
  for (const [d, w] of entries) h.weights[d] = w;
  Object.assign(h.profile, patch);
  return h;
}

describe('date utils', () => {
  it('handles month and week boundaries', () => {
    expect(D.add('2026-02-28', 1)).toBe('2026-03-01');
    expect(D.weekStart('2026-12-06')).toBe('2026-11-30'); // 일요일 → 그 주 월요일
    expect(D.shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(D.monthBounds('2024-02')).toEqual({ first: '2024-02-01', last: '2024-02-29' });
  });
});

describe('withTrend', () => {
  it('starts at the first weight and moves toward new values', () => {
    const t = A.withTrend([{ date: '2026-01-01', w: 80 }, { date: '2026-01-02', w: 70 }]);
    expect(t[0].trend).toBe(80);
    expect(t[1].trend).toBeCloseTo(79, 5); // 0.1 비중
  });
  it('gives more weight to a value after a long gap', () => {
    const one = A.withTrend([{ date: '2026-01-01', w: 80 }, { date: '2026-01-02', w: 70 }])[1].trend!;
    const gap = A.withTrend([{ date: '2026-01-01', w: 80 }, { date: '2026-01-11', w: 70 }])[1].trend!;
    expect(gap).toBeLessThan(one);
  });
});

describe('streaks', () => {
  it('counts consecutive weigh-in days ending today or yesterday', () => {
    const h = withWeights([['2026-12-01', 70], ['2026-12-02', 70], ['2026-12-03', 70]]);
    expect(A.weighStreak(h, '2026-12-03')).toBe(3);
    expect(A.weighStreak(h, '2026-12-04')).toBe(3); // 오늘 미기록 → 어제부터
    expect(A.weighStreak(h, '2026-12-06')).toBe(0);
  });
  it('skips rest days in the exercise streak', () => {
    const h = emptyHealth();
    h.exercises.push({ id: 'a', name: 'x', target: 1, unit: '회', days: [1, 3, 5], createdOn: '2026-11-30', archivedOn: null });
    for (const d of ['2026-11-30', '2026-12-02', '2026-12-04']) h.logs[d] = { a: { done: true } };
    expect(A.exerciseStreak(h, '2026-12-05')).toBe(3); // 12/5(토)는 예정 없음
  });
});

describe('milestones', () => {
  it('splits a loss goal into steps and marks reached ones by best weight', () => {
    const h = withWeights([['2026-01-01', 80], ['2026-02-01', 77.5]], { goalWeight: 74, milestoneStep: 2 });
    const ms = A.milestones(h, A.weightSeries(h));
    expect(ms.map((m) => m.value)).toEqual([78, 76, 74]);
    expect(ms.map((m) => m.reached)).toEqual([true, false, false]);
    expect(ms[2].isGoal).toBe(true);
  });
  it('works for a gain goal', () => {
    const h = withWeights([['2026-01-01', 50], ['2026-01-10', 51.2]], { goalWeight: 53, milestoneStep: 1 });
    const ms = A.milestones(h, A.weightSeries(h));
    expect(ms.map((m) => m.value)).toEqual([51, 52, 53]);
    expect(ms[0].reached).toBe(true);
  });
});

describe('projection', () => {
  it('needs enough recent data', () => {
    const h = withWeights([['2026-01-01', 80], ['2026-01-02', 79.9]]);
    expect(A.projection(A.weightSeries(h), 70)?.insufficient).toBe(true);
  });
  it('estimates a reach date on a steady loss', () => {
    const entries: [string, number][] = [];
    for (let i = 0; i < 15; i++) entries.push([D.add('2026-01-01', i), 80 - i * 0.1]);
    const p = A.projection(A.weightSeries(withWeights(entries)), 75)!;
    expect(p.perWeek).toBeCloseTo(-0.7, 5);
    expect(p.days).toBe(36); // 남은 3.6kg ÷ 0.1kg/일
  });
});

describe('badges and insights', () => {
  it('awards first-record and water badges', () => {
    const h = withWeights([['2026-12-01', 70]]);
    for (let i = 0; i < 7; i++) h.water[D.add('2026-11-20', i)] = 8;
    const b = Object.fromEntries(A.badges(h, '2026-12-01').map((x) => [x.id, x.earned]));
    expect(b['first-weight']).toBe(true);
    expect(b['water-7']).toBe(true);
    expect(b.goal).toBe(false);
  });
  it('reports weekly average change', () => {
    const h = withWeights([['2026-11-24', 71], ['2026-11-26', 71], ['2026-12-01', 70], ['2026-12-02', 70]]);
    const texts = A.insights(h, '2026-12-02').map((i) => i.text).join(' ');
    expect(texts).toContain('지난주보다 1.0kg 낮아요');
  });
});

describe('normalizeHealth', () => {
  it('accepts a v1 weight-app backup and drops bad values', () => {
    const v1 = {
      version: 1,
      profile: { height: 170, goalWeight: 65 },
      exercises: [{ id: 'a', name: '스쿼트', target: 50, unit: '회', days: [1, 2], createdOn: '2026-12-01', archivedOn: null }],
      weights: { '2026-12-01': 70.2, bad: 1, '2026-12-02': 'x' },
      logs: { '2026-12-01': { a: { done: true, value: 50 } } },
      prefs: { onboardingDismissed: true },
    };
    const h = normalizeHealth(v1);
    expect(h.weights).toEqual({ '2026-12-01': 70.2 });
    expect(h.profile.waterGoal).toBe(8);
    expect(h.profile.goalWeight).toBe(65);
    expect(h.exercises[0].name).toBe('스쿼트');
    expect(h.prefs.onboardingDismissed).toBe(true);
    expect(h.prefs.seenBadges).toEqual([]);
  });
});

describe('수면', () => {
  it('시간 표기', async () => {
    const { fmtHours } = await import('./analytics');
    expect(fmtHours(7.5)).toBe('7시간 30분');
    expect(fmtHours(8)).toBe('8시간');
    expect(fmtHours(0.5)).toBe('30분');
  });
  it('잘못된 수면 값은 버린다', async () => {
    const { normalizeHealth } = await import('./model');
    const h = normalizeHealth({ sleep: { '2026-12-01': 7.5, '2026-12-02': 'x', bad: 6, '2026-12-03': 30 } });
    expect(h.sleep).toEqual({ '2026-12-01': 7.5 });
    expect(h.profile.sleepGoal).toBe(7);
  });
});
