import { describe, it, expect } from 'vitest';
import { buildMonthReview, monthTiles, monthDays } from './monthReview';
import type { GrowthData } from './growth/model';

const fmt = (n: number) => `${Math.round(n / 10000)}만원`;
const cf = (income: number, expense: number, cats: Record<string, number> = {}) => ({
  income, expense, savingsRate: income > 0 ? Math.round(((income - expense) / income) * 100) : null, catTotals: cats,
});

describe('monthReview', () => {
  it('counts the days of the month', () => {
    expect(monthDays(2026, 1)).toHaveLength(28);
    expect(monthDays(2026, 10)[29]).toBe('2026-11-30');
  });

  it('puts money, study and health into one month', () => {
    const growth = {
      sessions: { '2026-11-03': [{ id: 'a', subjectId: null, minutes: 90 }], '2026-11-04': [{ id: 'b', subjectId: null, minutes: 30 }], '2026-10-30': [{ id: 'c', subjectId: null, minutes: 500 }] },
      books: [{ status: 'done', finishedOn: '2026-11-20' }, { status: 'done', finishedOn: '2026-10-20' }],
    } as unknown as GrowthData;
    const health = {
      weights: { '2026-11-01': 70, '2026-11-28': 68.5 },
      logs: { '2026-11-02': { a: { done: true } }, '2026-11-05': { a: { done: false } } },
      sleep: { '2026-11-02': 7, '2026-11-03': 6 },
    };
    const r = buildMonthReview(2026, 10, cf(3_000_000, 2_000_000, { 식비: 600_000, 쇼핑: 200_000 }), cf(3_000_000, 2_500_000), { '2026-11-02': [{ id: 'x', type: 'expense', category: '식비', amount: 1 }] } as never, health, growth);
    expect(r.money).toMatchObject({ savingsRate: 33, expenseChange: -0.2, recordDays: 1 });
    expect(r.money!.topCat).toMatchObject({ category: '식비', share: 0.75 });
    expect(r.growth).toEqual({ minutes: 120, studyDays: 2, booksDone: 1, reviews: 0, recall: null, exam: null });
    expect(r.health).toMatchObject({ workoutDays: 1, weightStart: 70, weightEnd: 68.5, sleepAvg: 6.5 });

    const hidden = monthTiles(r, false, fmt);
    expect(hidden.map((t) => t.value)).toEqual(['33%', '20% 덜 씀', '식비', '2시간', '1권', '1일', '\u22121.5kg', '6.5시간']);
    expect(hidden.some((t) => /만원/.test(t.value + t.sub))).toBe(false);
    const shown = monthTiles(r, true, fmt);
    expect(shown[1]).toMatchObject({ label: '쓴 돈', value: '200만원', sub: '지난달보다 20% 덜 썼어요' });
    expect(shown.map((t) => t.mark)).toContain('智');
  });

  it('adds strength lifts, review cards and mock exams', () => {
    const health = {
      weights: {}, logs: {},
      lifts: {
        '2026-10-20': [{ move: '스쿼트', kg: 80, reps: 5 }, { move: '벤치프레스', kg: 60, reps: 5 }],
        '2026-11-03': [{ move: '스쿼트', kg: 85, reps: 5 }, { move: '스쿼트', kg: 85, reps: 5 }],
        '2026-11-10': [{ move: '벤치프레스', kg: 55, reps: 5 }, { move: '데드리프트', kg: 100, reps: 5 }],
      },
    };
    const cards = [
      { history: [...Array(8)].map(() => ({ d: '2026-11-05', g: 'g' })).concat([{ d: '2026-11-06', g: 'a' }, { d: '2026-11-07', g: 'h' }, { d: '2026-10-30', g: 'a' }]) },
    ];
    const growth = {
      sessions: {}, books: [], cards,
      goals: [{ name: '토익', maxScore: 990, scores: [{ date: '2026-10-10', score: 700 }, { date: '2026-11-15', score: 760 }] }],
    } as unknown as GrowthData;
    const r = buildMonthReview(2026, 10, null, null, null, health, growth);
    const withLog = buildMonthReview(2026, 10, null, null, null, null, { ...growth, reviewLog: [{ d: '2026-11-01', g: 'g' }, { d: '2026-11-02', g: 'a' }] } as GrowthData);
    expect(withLog.growth).toMatchObject({ reviews: 2, recall: null });
    expect(r.health).toMatchObject({ workoutDays: 2, liftDays: 2, liftVolume: 1625, prMoves: ['스쿼트'] });
    expect(r.growth).toMatchObject({ reviews: 10, recall: 0.9, exam: { name: '토익', score: 760, max: 990, change: 60 } });
    const t = monthTiles(r, false, fmt);
    expect(t.map((x) => x.label)).toEqual(['모의고사', '복습한 카드', '운동한 날', '최고 기록', '들어 올린 무게']);
    expect(t.find((x) => x.label === '모의고사')!.sub).toBe('60점 올랐어요');
    expect(t.find((x) => x.label === '복습한 카드')!.sub).toBe('90% 기억');
    expect(t.find((x) => x.label === '들어 올린 무게')!.value).toBe('1.6톤');
  });

  it('shares the 8 tiles fairly between spaces', () => {
    const r = {
      year: 2026, month: 10,
      money: { income: 3, expense: 2, savingsRate: 30, expenseChange: -0.1, topCat: { category: '식비', amount: 1, share: 0.5 }, recordDays: 20 },
      growth: { minutes: 60, studyDays: 1, booksDone: 1, reviews: 12, recall: 0.8, exam: { name: 'a', score: 70, max: 100, change: -5 } },
      health: { workoutDays: 3, weightStart: 70, weightEnd: 69, weightDays: 3, sleepAvg: 7, liftDays: 2, liftVolume: 500, prMoves: ['a', 'b', 'c'] },
    };
    const t = monthTiles(r, false, fmt);
    expect(t).toHaveLength(8);
    expect(t.filter((x) => x.mark === '金')).toHaveLength(3);
    expect(t.filter((x) => x.mark === '智')).toHaveLength(3);
    expect(t.filter((x) => x.mark === '體')).toHaveLength(2);
    expect(t.find((x) => x.label === '모의고사')!.sub).toBe('5점 내렸어요');
    expect(t.find((x) => x.label === '최고 기록')!.sub).toBe('a, b 등');
  });

  it('leaves out spaces with nothing recorded', () => {
    const r = buildMonthReview(2026, 10, cf(0, 0), null, {}, null, null);
    expect(r).toMatchObject({ money: null, health: null, growth: null });
    expect(monthTiles(r, true, fmt)).toEqual([]);
  });
});
