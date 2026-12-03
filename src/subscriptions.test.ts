import { describe, it, expect } from 'vitest';
import { analyzeSubscriptions, looksLikeSubscription } from './subscriptions';
import type { Entry, LedgerData } from './types';

const L = (rows: [string, string, number, string?][]): LedgerData => {
  const l: LedgerData = {};
  rows.forEach(([dk, memo, amount, category = '기타'], i) => (l[dk] ||= []).push({ id: 'i' + i, type: 'expense', category, amount, memo }));
  return l;
};
const today = new Date(2026, 11, 20);

describe('looksLikeSubscription', () => {
  it('recognizes services by name', () => {
    expect(looksLikeSubscription('NETFLIX.COM')).toBe(true);
    expect(looksLikeSubscription('유튜브 프리미엄')).toBe(true);
    expect(looksLikeSubscription('애플망고 주스')).toBe(false);
    expect(looksLikeSubscription('동네 김밥')).toBe(false);
  });
});

describe('analyzeSubscriptions', () => {
  it('finds unregistered monthly payments and price increases', () => {
    const ledger = L([
      ['2026-09-12', '넷플릭스', 13500], ['2026-10-12', '넷플릭스', 13500], ['2026-11-12', '넷플릭스', 17000],
      ['2026-10-03', '동네 헬스장', 50000], ['2026-11-03', '동네 헬스장', 50000], ['2026-12-03', '동네 헬스장', 50000],
      ['2026-11-05', '스타벅스', 5000], ['2026-11-09', '스타벅스', 5000], ['2026-12-05', '스타벅스', 5600],
    ]);
    const r = analyzeSubscriptions([], ledger, today);
    expect(r.detected.map((d) => d.name)).toEqual(['넷플릭스']); // 헬스장은 구독 서비스가 아님
    const nf = r.increased.find((x) => x.name === '넷플릭스');
    expect(nf?.prevAmount).toBe(13500);
    expect(nf?.paidThisMonth).toBe(false);
  });

  it('links registered entries to ledger history', () => {
    const entries: Entry[] = [{ id: 'e1', type: 'expense', category: '구독', name: '유튜브 프리미엄', amount: 14900, repeat: '매월', day: 5 }];
    const ledger = L([['2026-10-05', '유튜브 프리미엄', 10450], ['2026-11-05', '유튜브 프리미엄', 14900]]);
    const r = analyzeSubscriptions(entries, ledger, today);
    expect(r.registered).toHaveLength(1);
    expect(r.registered[0].prevAmount).toBe(10450);
    expect(r.registered[0].paidThisMonth).toBe(false);
    expect(r.detected).toHaveLength(0);
    expect(r.yearly).toBe(14900 * 12);
  });

  it('skips non-subscription fixed entries like rent', () => {
    const entries: Entry[] = [{ id: 'e1', type: 'expense', category: '기타지출', name: '월세', amount: 650000, repeat: '매월', day: 1 }];
    expect(analyzeSubscriptions(entries, {}, today).registered).toHaveLength(0);
  });
});
