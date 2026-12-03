import { describe, it, expect } from 'vitest';
import { suggestBudgetFromHistory, paceAlerts, linkInsights } from './insights';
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
