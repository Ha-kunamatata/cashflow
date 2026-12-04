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
    expect(r.growth).toEqual({ minutes: 120, studyDays: 2, booksDone: 1 });
    expect(r.health).toMatchObject({ workoutDays: 1, weightStart: 70, weightEnd: 68.5, sleepAvg: 6.5 });

    const hidden = monthTiles(r, false, fmt);
    expect(hidden.map((t) => t.value)).toEqual(['33%', '20% 덜 씀', '식비', '2시간', '1권', '1일', '-1.5kg', '6.5시간']);
    expect(hidden.some((t) => /만원/.test(t.value + t.sub))).toBe(false);
    const shown = monthTiles(r, true, fmt);
    expect(shown[1]).toMatchObject({ label: '쓴 돈', value: '200만원', sub: '지난달보다 20% 덜 썼어요' });
    expect(shown.map((t) => t.mark)).toContain('智');
  });

  it('leaves out spaces with nothing recorded', () => {
    const r = buildMonthReview(2026, 10, cf(0, 0), null, {}, null, null);
    expect(r).toMatchObject({ money: null, health: null, growth: null });
    expect(monthTiles(r, true, fmt)).toEqual([]);
  });
});
