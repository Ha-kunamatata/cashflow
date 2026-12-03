import { describe, it, expect } from 'vitest';
import { suggestBudgetFromHistory, paceAlerts, linkInsights, unusualPayments, permutationP } from './insights';
import type { LedgerData } from './types';

const add = (l: LedgerData, dk: string, category: string, amount: number, memo = '') => {
  (l[dk] ||= []).push({ id: `${dk}-${category}-${amount}-${(l[dk] || []).length}`, type: 'expense', category, amount, memo });
};
const p = (n: number) => String(n).padStart(2, '0');
const dk = (y: number, m: number, d: number) => `${y}-${p(m)}-${p(d)}`;

describe('suggestBudgetFromHistory', () => {
  it('averages only months that have records and rounds up to 10,000', () => {
    const l: LedgerData = {};
    add(l, '2026-10-05', '식비', 300000);
    add(l, '2026-11-05', '식비', 420000);
    add(l, '2026-11-06', '이체', 1000000); // 이체는 제외
    add(l, '2026-11-07', '카페', 5000); // 1만원 미만 제외
    const { suggestion, months } = suggestBudgetFromHistory(l, 2026, 11);
    expect(months).toBe(2);
    expect(suggestion).toEqual({ 식비: 360000 });
  });
  it('returns nothing without history', () => {
    expect(suggestBudgetFromHistory({}, 2026, 11)).toEqual({ suggestion: {}, months: 0 });
  });
});

describe('paceAlerts', () => {
  const base = () => {
    const l: LedgerData = {};
    for (const m of [9, 10, 11]) {
      for (let d = 1; d <= 28; d += 3) add(l, dk(2026, m, d), '외식', 20000);
      add(l, dk(2026, m, 20), '쇼핑', 50000);
    }
    return l;
  };
  it('flags a category spent much faster than usual', () => {
    const l = base();
    for (let d = 1; d <= 10; d++) add(l, dk(2026, 12, d), '외식', 25000);
    const a = paceAlerts(l, new Date(2026, 11, 10));
    expect(a.map((x) => x.category)).toEqual(['외식']);
    expect(a[0].ratio).toBeGreaterThan(3);
  });
  it('stays quiet at a normal pace', () => {
    const l = base();
    for (let d = 1; d <= 10; d += 3) add(l, dk(2026, 12, d), '외식', 20000);
    expect(paceAlerts(l, new Date(2026, 11, 10))).toEqual([]);
  });
  it('needs at least two past months', () => {
    const l: LedgerData = {};
    add(l, '2026-11-02', '외식', 10000);
    add(l, '2026-12-02', '외식', 500000);
    expect(paceAlerts(l, new Date(2026, 11, 10))).toEqual([]);
  });
});

describe('linkInsights', () => {
  const today = '2026-12-03';
  const back = (n: number) => { const t = new Date(2026, 11, 3 - n); return dk(t.getFullYear(), t.getMonth() + 1, t.getDate()); };

  it('computes cost per workout from gym spending', () => {
    const l: LedgerData = {};
    add(l, back(3), '기타', 120000, '스포애니 강남점');
    const logs: Record<string, Record<string, { done: boolean }>> = {};
    for (const i of [0, 2, 4, 6, 8, 10]) logs[back(i)] = { ex1: { done: true } };
    const r = linkInsights(l, { weights: {}, logs }, today);
    const g = r.find((x) => x.id === 'gym-cost');
    expect(g?.text).toContain('20,000원');
  });

  it('links heavy delivery weeks to weight gain', () => {
    const l: LedgerData = {};
    const weights: Record<string, number> = {};
    let w = 70;
    for (let k = 12; k >= 1; k--) {
      const heavy = k % 2 === 0;
      for (let i = 0; i < 7; i++) {
        const d = back(7 * k - i);
        if (heavy && i === 2) add(l, d, '배달', 60000, '배달의민족');
        weights[d] = +w.toFixed(2);
      }
      w += heavy ? 0.4 : -0.2;
    }
    for (let i = 0; i < 7; i++) weights[back(i)] = w;
    const r = linkInsights(l, { weights, logs: {} }, today);
    const t = r.find((x) => x.id === 'treat-weight');
    expect(t?.tone).toBe('warn');
  });

  it('returns nothing without data', () => {
    expect(linkInsights({}, { weights: {}, logs: {} }, today)).toEqual([]);
  });
});

describe('unusualPayments', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date(2026, 11, 10);
  function base() {
    const l: Record<string, { id: string; type: 'expense'; category: string; amount: number; memo?: string }[]> = {};
    for (let i = 10; i < 120; i += 2) {
      const d = new Date(2026, 11, 10 - i);
      const k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      l[k] = [{ id: k, type: 'expense', category: '외식', amount: 12000 + (i % 7) * 1000 }];
    }
    return l;
  }
  it('flags a payment far above the usual', () => {
    const l = base();
    l['2026-12-08'] = [{ id: 'x', type: 'expense', category: '외식', amount: 96000, memo: '오마카세' }];
    const r = unusualPayments(l, now);
    expect(r).toHaveLength(1);
    expect(r[0].memo).toBe('오마카세');
    expect(r[0].ratio).toBeGreaterThan(5);
  });
  it('ignores normal amounts and old payments', () => {
    const l = base();
    l['2026-12-08'] = [{ id: 'x', type: 'expense', category: '외식', amount: 19000 }];
    l['2026-11-20'] = [{ id: 'y', type: 'expense', category: '외식', amount: 150000 }];
    expect(unusualPayments(l, now)).toHaveLength(0);
  });
  it('needs enough history in the category', () => {
    const l: Record<string, { id: string; type: 'expense'; category: string; amount: number }[]> = {
      '2026-11-01': [{ id: 'a', type: 'expense', category: '쇼핑', amount: 10000 }],
      '2026-12-09': [{ id: 'b', type: 'expense', category: '쇼핑', amount: 300000 }],
    };
    expect(unusualPayments(l, now)).toHaveLength(0);
  });
});

describe('permutationP', () => {
  it('is small for clearly different groups and large for the same', () => {
    expect(permutationP([10, 11, 12, 13, 12, 11, 10, 12], [30, 31, 29, 33, 30, 32, 31, 30])).toBeLessThan(0.01);
    expect(permutationP([10, 30, 12, 28, 11, 31], [29, 11, 30, 13, 12, 30])).toBeGreaterThan(0.5);
  });
});
