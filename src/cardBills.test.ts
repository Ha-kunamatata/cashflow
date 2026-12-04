import { describe, it, expect } from 'vitest';
import { upcomingCardBills, cardLabel, billNote, groupByDay, ddayText } from './cardBills';
import type { ForecastDay } from './types';

const day = (i: number, balance: number, events: ForecastDay['events'] = []): ForecastDay => ({
  date: new Date(2026, 11, 4 + i), income: 0, expense: 0, balance, events, ym: 202612,
} as ForecastDay);
const fmt = (n: number) => `${Math.round(n / 10000)}만`;

describe('cardBills', () => {
  it('names cards the way people say them', () => {
    expect(cardLabel('현대 변동지출')).toBe('현대카드');
    expect(cardLabel('현대카드값 예상')).toBe('현대카드');
    expect(cardLabel('삼성카드 예상')).toBe('삼성카드');
  });

  it('picks only card bills within the window', () => {
    const fc = [
      day(0, 1_000_000),
      day(1, 600_000, [{ name: '현대 변동지출', amt: 400_000, type: 'expense', cardId: 'c1' }, { name: '월세', amt: 500_000, type: 'expense' }]),
      day(2, 600_000),
      day(5, 300_000, [{ name: '삼성 예상', amt: 300_000, type: 'expense', estimate: true, cardId: 'c2' }]),
    ];
    const b = upcomingCardBills(fc, 2);
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ daysUntil: 1, name: '현대카드', amt: 400_000, balanceAfter: 600_000, estimate: false });
    expect(upcomingCardBills(fc, 5)).toHaveLength(2);
  });

  it('writes a note that says whether the balance holds', () => {
    const base = { daysUntil: 1, date: new Date(), cardId: 'c1', name: '현대카드', estimate: false };
    expect(billNote([{ ...base, amt: 400_000, balanceAfter: 2_000_000 }], 500_000, fmt).body).toBe('40만 빠져나가요. 빠져나가도 잔고 200만 남아요');
    expect(billNote([{ ...base, amt: 400_000, balanceAfter: 300_000 }], 500_000, fmt).body).toContain('위험선 아래');
    const two = billNote([{ ...base, amt: 400_000, balanceAfter: -100_000 }, { ...base, name: '삼성카드', amt: 100_000, estimate: true, balanceAfter: -100_000 }], 0, fmt);
    expect(two.title).toBe('내일 현대카드 외 1장 결제일이에요');
    expect(two.body).toBe('약 50만 빠져나가요. 통장에 10만 더 채워 두세요');
  });

  it('groups by day and labels d-day', () => {
    const b = (d: number) => ({ daysUntil: d, date: new Date(), cardId: 'x', name: 'x', amt: 1, estimate: false, balanceAfter: 0 });
    expect(groupByDay([b(1), b(1), b(3)]).map((g) => g.length)).toEqual([2, 1]);
    expect([0, 1, 4].map(ddayText)).toEqual(['오늘', '내일', 'D-4']);
  });
});
