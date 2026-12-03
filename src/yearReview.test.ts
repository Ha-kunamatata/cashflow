import { describe, it, expect } from 'vitest';
import { buildYearReview, reviewYearFor } from './yearReview';
import type { LedgerData } from './types';

const add = (l: LedgerData, dk: string, category: string, amount: number, memo = '', type: 'expense' | 'income' = 'expense') =>
  (l[dk] ||= []).push({ id: `${dk}${(l[dk] || []).length}`, type, category, amount, memo });

describe('reviewYearFor', () => {
  it('shows last year in January', () => {
    expect(reviewYearFor(new Date(2027, 0, 10))).toBe(2026);
    expect(reviewYearFor(new Date(2026, 11, 3))).toBe(2026);
  });
});

describe('buildYearReview', () => {
  it('sums the year and finds top category, place and months', () => {
    const l: LedgerData = {};
    for (let m = 1; m <= 11; m++) {
      for (const d of [3, 10, 17]) add(l, `2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, '카페', 5000, '스타벅스 역삼점');
      add(l, `2026-${String(m).padStart(2, '0')}-20`, '외식', m === 4 ? 10000 : 50000, '김밥천국');
    }
    add(l, '2026-07-01', '이체', 1000000, '내 적금');      // 제외
    add(l, '2026-07-02', '쇼핑', 300000, '노트북 거치대');
    add(l, '2026-07-25', '월급', 3000000, '', 'income');
    add(l, '2025-12-31', '외식', 99999, '작년');          // 다른 해
    const r = buildYearReview(l, null, 2026, new Date(2026, 11, 3));
    expect(r.partial).toBe(true);
    const m = r.money!;
    expect(m.spend).toBe(11 * 15000 + 10 * 50000 + 10000 + 300000);
    expect(m.income).toBe(3000000);
    expect(m.topPlace?.name).toBe('스타벅스 역삼점');
    expect(m.topPlace?.count).toBe(33);
    expect(m.biggest?.amount).toBe(300000);
    expect(m.bestMonth?.month).toBe(4);
    expect(m.worstMonth?.month).toBe(7);
    expect(m.cafe.count).toBe(33);
  });

  it('summarizes health for the year', () => {
    const logs: Record<string, Record<string, { done: boolean }>> = {
      '2026-03-01': { a: { done: true } }, '2026-03-02': { a: { done: true } }, '2026-03-03': { a: { done: true } },
      '2026-03-05': { a: { done: true } }, '2026-03-06': { a: { done: false } },
    };
    const r = buildYearReview({}, { weights: { '2026-01-02': 78, '2026-11-30': 74.5 }, logs, sleep: { '2026-05-01': 7, '2026-05-02': 6 }, water: { '2026-05-01': 8 } }, 2026, new Date(2026, 11, 3));
    expect(r.money).toBeNull();
    expect(r.health).toEqual({ workoutDays: 4, longestStreak: 3, weightStart: 78, weightEnd: 74.5, weightDays: 2, sleepAvg: 6.5, waterCups: 8 });
  });
});
