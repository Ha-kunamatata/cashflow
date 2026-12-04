import { describe, it, expect } from 'vitest';
import { getTotalAssets, getUsableMoney, runway, monthlyFixedExpense, liquidAssets, negativeAssets, upsertNetWorth, netWorthSeries } from './assets';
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

describe('net worth with loans', () => {
  const loan = {
    id: 'l', name: '전세대출', principal: 100_000_000, balance: 100_000_000, rate: 4, method: '원리금균등' as const,
    startDate: '2025-12-26', balanceDate: '2025-12-26', months: 360, payDay: 25,
  };
  it('finds assets written as negative amounts', () => {
    const a = [makeAsset({ id: '1', amount: 1000 }), makeAsset({ id: '2', name: '마통', amount: -500 })];
    expect(negativeAssets(a).map((x) => x.id)).toEqual(['2']);
    expect(negativeAssets(undefined)).toEqual([]);
  });
  it('upserts this month with assets and debt and keeps 24 months', () => {
    const h = Array.from({ length: 24 }, (_, i) => ({ ym: 202401 + (i % 12) + Math.floor(i / 12) * 100, total: i }));
    const out = upsertNetWorth(h, 202601, 5_000_000, 3_000_000);
    expect(out).toHaveLength(24);
    expect(out[out.length - 1]).toEqual({ ym: 202601, total: 2_000_000, assets: 5_000_000, debt: 3_000_000 });
    expect(h).toHaveLength(24);
    expect(upsertNetWorth(out, 202601, 6_000_000, 0).filter((p) => p.ym === 202601)).toEqual([{ ym: 202601, total: 6_000_000, assets: 6_000_000, debt: 0 }]);
  });
  it('subtracts estimated debt from old records only', () => {
    const now = new Date(2026, 3, 15);
    const s = netWorthSeries([
      { ym: 202511, total: 50_000_000 },
      { ym: 202602, total: 52_000_000 },
      { ym: 202604, total: -40_000_000, assets: 55_000_000, debt: 95_000_000 },
    ], [loan], now);
    expect(s[0]).toEqual({ ym: 202511, net: 50_000_000, estimated: false }); // 빌리기 전
    expect(s[1].estimated).toBe(true);
    expect(s[1].net).toBeLessThan(52_000_000 - 99_000_000);
    expect(s[2]).toEqual({ ym: 202604, net: -40_000_000, estimated: false });
    expect(netWorthSeries([{ ym: 202602, total: 1 }], [], now)).toEqual([{ ym: 202602, net: 1, estimated: false }]);
  });
});
