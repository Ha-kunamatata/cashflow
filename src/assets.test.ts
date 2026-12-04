import { describe, it, expect } from 'vitest';
import { getTotalAssets, getUsableMoney, runway, monthlyFixedExpense, liquidAssets } from './assets';
import type { Asset, Entry } from './types';

function makeAsset(overrides: Partial<Asset>): Asset {
  return {
    id: '1',
    type: 'bank',
    purpose: '생활비',
    name: '테스트',
    amount: 0,
    ...overrides,
  };
}

describe('getTotalAssets', () => {
  it('returns 0 for empty array', () => expect(getTotalAssets([])).toBe(0));
  it('returns 0 for null', () => expect(getTotalAssets(null)).toBe(0));
  it('sums all asset amounts', () => {
    const assets = [
      makeAsset({ amount: 500000 }),
      makeAsset({ amount: 1000000 }),
      makeAsset({ amount: 250000 }),
    ];
    expect(getTotalAssets(assets)).toBe(1750000);
  });
});

describe('getUsableMoney', () => {
  it('excludes 비상금 and 투자금', () => {
    const assets = [
      makeAsset({ purpose: '생활비', amount: 500000 }),
      makeAsset({ purpose: '비상금', amount: 1000000 }),
      makeAsset({ purpose: '투자금', amount: 2000000 }),
      makeAsset({ purpose: '저축', amount: 300000 }),
    ];
    expect(getUsableMoney(assets)).toBe(800000); // 500000 + 300000
  });

  it('returns full amount if all are usable', () => {
    const assets = [
      makeAsset({ purpose: '생활비', amount: 100000 }),
      makeAsset({ purpose: '자유', amount: 200000 }),
    ];
    expect(getUsableMoney(assets)).toBe(300000);
  });
});

describe('runway', () => {
  it('counts months and levels', () => {
    expect(runway(600, 0)).toBeNull();
    expect(runway(500, 200)!.level).toBe('low');
    expect(runway(1000, 200)!.months).toBe(5);
    expect(runway(1000, 200)!.level).toBe('ok');
    expect(runway(1400, 200)!.level).toBe('good');
  });
  it('monthly fixed expense converts biweekly and drops ended items', () => {
    const entries = [
      { id: '1', type: 'expense', category: '주거', name: '월세', amount: 500000, repeat: '매월', day: 1 },
      { id: '2', type: 'expense', category: '교육', name: '레슨', amount: 60000, repeat: '격주', date: '2026-01-01' },
      { id: '3', type: 'expense', category: '할부', name: '폰', amount: 50000, repeat: '매월', day: 5, endMonth: '202611' },
      { id: '4', type: 'income', category: '월급', name: '월급', amount: 3000000, repeat: '매월', day: 25 },
    ] as Entry[];
    expect(monthlyFixedExpense(entries, 202612)).toBe(630000);
  });
  it('liquid assets skip stocks and real estate', () => {
    expect(liquidAssets([
      { id: 'a', type: 'bank', purpose: '생활비', name: '', amount: 100 },
      { id: 'b', type: 'investment', purpose: '투자금', name: '', amount: 900 },
      { id: 'c', type: 'savings', purpose: '저축', name: '', amount: 50 },
    ] as Asset[])).toBe(150);
  });
});
