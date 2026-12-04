import { describe, it, expect } from 'vitest';
import { monthSpendLines, monthCategoryTotals, CARD_EXTRA_CAT } from './monthSpend';
import type { Entry, LedgerData } from './types';

const entries: Entry[] = [
  { id: 'r', type: 'expense', category: '주거', name: '월세', amount: 550000, repeat: '매월', day: 5 },
  { id: 'p', type: 'expense', category: '통신', name: '휴대폰', amount: 55000, repeat: '매월', day: 20 },
  { id: 's', type: 'income', category: '월급', name: '월급', amount: 3000000, repeat: '매월', day: 25 },
  { id: 'h', type: 'expense', category: '할부', name: '노트북', amount: 100000, repeat: '매월', day: 1, endMonth: '202611' },
  { id: 'o', type: 'expense', category: '여행', name: '항공권', amount: 400000, repeat: '1회성', date: '2026-12-02' },
];
const ledger: LedgerData = {
  '2026-12-01': [{ id: 'a', type: 'expense', category: '식비', amount: 12000, memo: '김밥' }],
  '2026-12-03': [
    { id: 'b', type: 'expense', category: '식비', amount: 260000, memo: '회식' },
    { id: 'c', type: 'income', category: '용돈', amount: 50000 },
  ],
  '2026-11-30': [{ id: 'z', type: 'expense', category: '식비', amount: 99999 }],
};

describe('monthSpendLines', () => {
  it('counts ledger spending, not only fixed entries', () => {
    const lines = monthSpendLines(entries, ledger, 2026, 11);
    expect(lines.map((l) => l.name)).toEqual(['월세', '회식', '휴대폰', '김밥']);
    expect(lines[1]).toMatchObject({ kind: 'L', dk: '2026-12-03', id: 'b' });
  });

  it('skips ended installments, one-off entries, income and other months', () => {
    const names = monthSpendLines(entries, ledger, 2026, 11).map((l) => l.name);
    expect(names).not.toContain('노트북');
    expect(names).not.toContain('항공권');
    expect(names).not.toContain('월급');
    expect(monthSpendLines(entries, ledger, 2026, 10).map((l) => l.name)).toContain('노트북');
  });

  it('adds card extra spending as its own line', () => {
    const lines = monthSpendLines([], {}, 2026, 11, { '202612': { hyundai: 30000, kookmin: 20000 } });
    expect(lines).toEqual([{ kind: 'C', name: CARD_EXTRA_CAT, category: CARD_EXTRA_CAT, amount: 50000 }]);
  });

  it('falls back to the category when there is no memo', () => {
    const lines = monthSpendLines([], { '2026-12-09': [{ id: 'q', type: 'expense', category: '카페', amount: 4500, memo: '  ' }] }, 2026, 11);
    expect(lines[0].name).toBe('카페');
  });
});

describe('monthCategoryTotals', () => {
  it('sums by category, biggest first, and keeps the total', () => {
    const { cats, total } = monthCategoryTotals(monthSpendLines(entries, ledger, 2026, 11));
    expect(cats).toEqual([['주거', 550000], ['식비', 272000], ['통신', 55000]]);
    expect(total).toBe(877000);
  });

  it('is empty for an empty month', () => {
    expect(monthCategoryTotals([])).toEqual({ cats: [], total: 0 });
  });
});
