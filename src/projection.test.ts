import { describe, it, expect } from 'vitest';
import { monthEndProjection } from './projection';
import type { Entry, LedgerData } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
function add(l: LedgerData, y: number, m: number, d: number, amount: number, category = '식비', memo = '') {
  const k = `${y}-${pad(m + 1)}-${pad(d)}`;
  (l[k] ||= []).push({ id: k + amount + category, type: 'expense', category, amount, memo });
}
function steady(l: LedgerData, y: number, m: number, upTo: number, f: (wd: number) => number, category = '식비') {
  for (let d = 1; d <= upTo; d++) add(l, y, m, d, f(new Date(y, m, d).getDay()), category);
}

describe('monthEndProjection', () => {
  it('matches a flat spender', () => {
    const l: LedgerData = {};
    for (const m of [8, 9, 10]) steady(l, 2026, m, new Date(2026, m + 1, 0).getDate(), () => 10000);
    steady(l, 2026, 11, 10, () => 10000);
    const p = monthEndProjection(l, [], new Date(2026, 11, 10));
    expect(p.projected).toBeGreaterThan(300000);
    expect(p.projected).toBeLessThan(320000);
    expect(p.low).toBeLessThanOrEqual(p.projected);
    expect(p.high).toBeGreaterThanOrEqual(p.projected);
  });

  it('does not blow up a rent paid on the 1st', () => {
    const l: LedgerData = {};
    const entries: Entry[] = [{ id: 'r', type: 'expense', category: '주거', name: '월세', amount: 600000, repeat: '매월', day: 1 }];
    for (const m of [8, 9, 10]) {
      add(l, 2026, m, 1, 600000, '주거', '월세');
      steady(l, 2026, m, new Date(2026, m + 1, 0).getDate(), () => 10000);
    }
    add(l, 2026, 11, 1, 600000, '주거', '월세');
    steady(l, 2026, 11, 2, () => 10000);
    const p = monthEndProjection(l, entries, new Date(2026, 11, 2));
    const rent = p.cats.find((c) => c.category === '주거')!;
    expect(rent.projected).toBe(600000);
    // 이 방식(쓴 돈 ÷ 2일 × 31일)이면 900만원 넘게 나온다
    expect(p.projected).toBeLessThan(1000000);
  });

  it('treats an unusually big one-off as one-off', () => {
    const l: LedgerData = {};
    for (const m of [8, 9, 10]) steady(l, 2026, m, new Date(2026, m + 1, 0).getDate(), () => 12000, '쇼핑');
    steady(l, 2026, 11, 5, () => 12000, '쇼핑');
    add(l, 2026, 11, 5, 1500000, '쇼핑', '노트북');
    const c = monthEndProjection(l, [], new Date(2026, 11, 5)).cats.find((x) => x.category === '쇼핑')!;
    expect(c.projected).toBeLessThan(1500000 + 31 * 12000 * 1.1);
  });

  it('expects more on remaining weekends', () => {
    const l: LedgerData = {};
    const f = (wd: number) => (wd === 0 || wd === 6 ? 40000 : 5000);
    for (const m of [8, 9, 10]) steady(l, 2026, m, new Date(2026, m + 1, 0).getDate(), f);
    steady(l, 2026, 11, 3, f);
    const p = monthEndProjection(l, [], new Date(2026, 11, 3));
    let truth = 0;
    for (let d = 1; d <= 31; d++) truth += f(new Date(2026, 11, d).getDay());
    expect(Math.abs(p.projected - truth) / truth).toBeLessThan(0.08);
  });

  it('gives a daily allowance from the budget', () => {
    const l: LedgerData = {};
    steady(l, 2026, 11, 11, () => 20000);
    const p = monthEndProjection(l, [], new Date(2026, 11, 11), { 식비: 500000 });
    // 남은 21일(오늘 포함)에 28만원
    expect(p.daysLeft).toBe(21);
    expect(p.cats.find((c) => c.category === '식비')!.perDay).toBe(13300);
  });

  it('works with no history', () => {
    const l: LedgerData = {};
    steady(l, 2026, 11, 10, () => 10000);
    const p = monthEndProjection(l, [], new Date(2026, 11, 10));
    expect(p.projected).toBeGreaterThan(280000);
    expect(p.projected).toBeLessThan(330000);
  });
});
