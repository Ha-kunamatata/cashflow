import { describe, it, expect } from 'vitest';
import { buildSpendModel, simulateBalance, median, fixedMatcher, kendallP, type SimDayInput } from './spendModel';
import type { Card, Entry, LedgerData } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
const k = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function ledgerFor(from: Date, to: Date, fn: (d: Date) => { amount: number; category?: string; memo?: string; cardId?: string }[]): LedgerData {
  const out: LedgerData = {};
  for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
    const items = fn(new Date(d));
    if (items.length) out[k(d)] = items.map((x, i) => ({ id: `${k(d)}-${i}`, type: 'expense', category: x.category || '식비', amount: x.amount, memo: x.memo, cardId: x.cardId }));
  }
  return out;
}

const today = new Date(2026, 11, 3);
const cards: Card[] = [{ id: 'c1', name: '현대', payDay: 15, type: 'credit' }, { id: 'd1', name: '체크', payDay: 1, type: 'debit' }];

describe('median', () => {
  it('handles odd and even', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBe(0);
  });
});

describe('buildSpendModel', () => {
  it('needs at least four weeks of records', () => {
    const l = ledgerFor(new Date(2026, 10, 20), new Date(2026, 11, 2), () => [{ amount: 10000 }]);
    expect(buildSpendModel(l, [], cards, today).ok).toBe(false);
  });

  it('learns the daily level and the weekend bump', () => {
    // 6월부터: 평일 1만원, 주말 3만원
    const l = ledgerFor(new Date(2026, 5, 1), new Date(2026, 11, 2), (d) => [{ amount: d.getDay() % 6 === 0 ? 30000 : 10000 }]);
    const m = buildSpendModel(l, [], cards, today);
    expect(m.ok).toBe(true);
    const expected = (5 * 10000 + 2 * 30000) / 7;
    expect(m.daily).toBeGreaterThan(expected * 0.95);
    expect(m.daily).toBeLessThan(expected * 1.05);
    // 주말 비중이 평일보다 크다 (당겨지긴 해도 순서는 유지)
    expect(m.weekday[6]).toBeGreaterThan(m.weekday[3] * 2);
    const avg = m.weekday.reduce((s, v) => s + v, 0) / 7;
    expect(avg).toBeCloseTo(1, 6);
  });

  it('does not count fixed items, transfers or savings', () => {
    const entries: Entry[] = [{ id: 'e', type: 'expense', category: '구독', name: '넷플릭스', amount: 17000, repeat: '매월', day: 12 }];
    const l = ledgerFor(new Date(2026, 6, 1), new Date(2026, 11, 2), (d) => {
      const out: { amount: number; category?: string; memo?: string }[] = [{ amount: 10000 }];
      if (d.getDate() === 12) out.push({ amount: 17000, category: '구독', memo: '넷플릭스' });
      if (d.getDate() === 25) out.push({ amount: 500000, category: '저축, 투자', memo: '적금' });
      return out;
    });
    const m = buildSpendModel(l, entries, cards, today);
    expect(m.daily).toBeCloseTo(10000, 0);
  });

  it('a single huge purchase barely moves the level', () => {
    const l = ledgerFor(new Date(2026, 5, 1), new Date(2026, 11, 2), (d) => {
      const out = [{ amount: 10000 }];
      if (k(d) === '2026-08-10') out.push({ amount: 2500000 });
      return out;
    });
    const m = buildSpendModel(l, [], cards, today);
    // 평소 수준은 그대로, 큰 지출은 따로 절반 무게로 나눠 넣는다
    expect(m.daily - (m.lumpy || 0)).toBeLessThan(10600);
    expect(m.lumpy).toBeGreaterThan(2500000 / 185 / 2 - 500);
    expect(m.lumpy).toBeLessThan(2500000 / 185 / 2 + 500);
  });

  it('follows a lasting change in the recent six weeks', () => {
    // 6월부터 하루 1만원, 10월 20일부터 2만원
    const l = ledgerFor(new Date(2026, 5, 1), new Date(2026, 11, 2), (d) => [{ amount: d >= new Date(2026, 9, 20) ? 20000 : 10000 }]);
    const m = buildSpendModel(l, [], cards, today);
    expect(m.shift!).toBeGreaterThan(0.5);
    expect(m.daily).toBeGreaterThan(17000);
  });

  it('follows a steady monthly climb', () => {
    // 6개월 동안 달마다 8%씩 늘어난다 (계단이 아니라 비탈)
    const l = ledgerFor(new Date(2026, 5, 1), new Date(2026, 11, 2), (d) => {
      const m = (d.getFullYear() - 2026) * 12 + d.getMonth() - 5;
      return [{ amount: Math.round(20000 * 1.08 ** m * (0.8 + ((d.getDate() * 7) % 5) / 10)) }];
    });
    const m = buildSpendModel(l, [], [], today);
    // 최근 6주가 뚜렷이 높으면 수준 변화가, 아니면 추세가 맡는다
    expect((m.shift || 0) + (m.trend || 0)).toBeGreaterThan(0.05);
    // 가장 최근 달(11월) 수준 근처까지 따라온다
    expect(m.daily).toBeGreaterThan(20000 * 1.08 ** 4.5);
  });

  it('leaves a flat spender without a trend and with a narrow level spread', () => {
    const l = ledgerFor(new Date(2026, 5, 1), new Date(2026, 11, 2), (d) => [{ amount: 15000 + ((d.getDate() * 13) % 7) * 1000 }]);
    const m = buildSpendModel(l, [], [], today);
    expect(m.trend).toBe(0);
    expect(m.levelSigma).toBeGreaterThan(0);
    expect(m.levelSigma).toBeLessThan(0.15);
  });

  it('does not chase one big week', () => {
    const l = ledgerFor(new Date(2026, 5, 1), new Date(2026, 11, 2), (d) => [{ amount: d >= new Date(2026, 10, 20) && d < new Date(2026, 10, 25) ? 200000 : 10000 }]);
    const m = buildSpendModel(l, [], cards, today);
    expect(m.shift || 0).toBe(0);
  });

  it('splits out credit card spending and ignores debit cards there', () => {
    const l = ledgerFor(new Date(2026, 6, 1), new Date(2026, 11, 2), (d) => [
      { amount: 10000, cardId: 'c1' },
      { amount: 5000, cardId: d.getDate() % 2 ? 'd1' : undefined },
    ]);
    const m = buildSpendModel(l, [], cards, today);
    expect(m.daily).toBeCloseTo(15000, 0);
    expect(m.cardMonthly.c1).toBeGreaterThan(300000);
    expect(m.cardMonthly.d1).toBeUndefined();
  });

  it('falls back to typed card bills when the card is never used in the ledger', () => {
    const l = ledgerFor(new Date(2026, 6, 1), new Date(2026, 11, 2), () => [{ amount: 10000 }]);
    const cardData = { '202609': { c1: 400000 }, '202610': { c1: 500000 }, '202611': { c1: 450000 } };
    const m = buildSpendModel(l, [], cards, today, { cardData });
    expect(m.cardBill.c1).toBe(450000);
  });
});

describe('bill streams from bank statements', () => {
  function bank() {
    const l = ledgerFor(new Date(2026, 0, 1), new Date(2026, 11, 2), () => [{ amount: 12000 }]);
    for (let m = 0; m < 12; m++) {
      const dk = k(new Date(2026, m, 14));
      if (dk > '2026-12-03') continue;
      (l[dk] ||= []).push({ id: `b${m}`, type: 'expense', category: '이체', amount: 900000 + (m % 3) * 150000, memo: '현대카드(주) 결제' });
    }
    return l;
  }
  it('turns monthly card payments into a forecast bill', () => {
    const m = buildSpendModel(bank(), [], [], today);
    expect(m.billStreams).toHaveLength(1);
    expect(m.billStreams![0]).toMatchObject({ name: '현대카드', day: 14 });
    expect(m.billStreams![0].amount).toBeGreaterThan(900000);
    // 카드값은 생활비(하루 평균)에 섞이지 않는다
    expect(m.daily).toBeLessThan(13000);
  });
  it('skips them when a fixed card entry already covers them', () => {
    const e = [{ id: 'c', type: 'expense', category: '카드', name: '신용카드 대금', amount: 1000000, repeat: '매월', day: 14 }] as Entry[];
    expect(buildSpendModel(bank(), e, [], today).billStreams).toHaveLength(0);
  });
  it('drops a card that stopped being paid', () => {
    const l = bank();
    for (const dk of Object.keys(l)) if (dk >= '2026-10-01') l[dk] = l[dk].filter((x) => x.category !== '이체');
    expect(buildSpendModel(l, [], [], today).billStreams).toHaveLength(0);
  });
});

describe('kendallP', () => {
  it('matches the exact rank test', () => {
    // 4개가 완전히 한 방향: 24가지 중 양쪽 2가지
    expect(kendallP(4, 0)).toBeCloseTo(2 / 24);
    // 3개는 완전히 한 방향이어도 1/3이라 근거가 못 된다
    expect(kendallP(3, 0)).toBeCloseTo(1 / 3);
    // 6개에서 뒤집힌 쌍 2개 이하: (1+5+14)/720 × 2
    expect(kendallP(6, 2)).toBeCloseTo(40 / 720);
  });
});

describe('fixedMatcher', () => {
  it('matches by name or by same category and amount', () => {
    const is = fixedMatcher([{ id: 'a', type: 'expense', category: '주거', name: '월세', amount: 500000, repeat: '매월', day: 1 }]);
    expect(is({ id: '1', type: 'expense', category: '주거', amount: 500000, memo: '' })).toBe(true);
    expect(is({ id: '2', type: 'expense', category: '식비', amount: 9000, memo: '월세' })).toBe(true);
    expect(is({ id: '3', type: 'expense', category: '식비', amount: 9000, memo: '김밥천국' })).toBe(false);
  });
});

describe('simulateBalance', () => {
  const l = ledgerFor(new Date(2026, 5, 1), new Date(2026, 11, 2), (d) => [{ amount: d.getDate() % 5 === 0 ? 50000 : 8000 }]);
  const m = buildSpendModel(l, [], cards, today);
  const days: SimDayInput[] = Array.from({ length: 60 }, (_, i) => ({
    fixedDelta: i === 20 ? 2000000 : 0,
    weekday: (today.getDay() + i) % 7,
    est: i === 0 ? 0 : m.daily * m.weekday[(today.getDay() + i) % 7],
    bills: [],
  }));

  it('is repeatable and ordered', () => {
    const a = simulateBalance(1000000, days, m, 300000);
    const b = simulateBalance(1000000, days, m, 300000);
    expect(a.p50).toEqual(b.p50);
    for (let i = 0; i < days.length; i++) {
      expect(a.p10[i]).toBeLessThanOrEqual(a.p50[i]);
      expect(a.p50[i]).toBeLessThanOrEqual(a.p90[i]);
    }
    // 시간이 갈수록 범위가 넓어진다
    expect(a.p90[59] - a.p10[59]).toBeGreaterThan(a.p90[5] - a.p10[5]);
  });

  it('median tracks the expected path', () => {
    const r = simulateBalance(1000000, days, m, 300000);
    const expected = days.reduce((s, d) => s + d.fixedDelta - d.est, 1000000);
    expect(Math.abs(r.p50[59] - expected)).toBeLessThan(Math.abs(expected) * 0.05 + 60000);
  });

  it('gives a danger probability between 0 and 1 that rises with the line', () => {
    const low = simulateBalance(1000000, days, m, 0).pBelow;
    const high = simulateBalance(1000000, days, m, 800000).pBelow;
    expect(low).toBeGreaterThanOrEqual(0);
    expect(high).toBeLessThanOrEqual(1);
    expect(high).toBeGreaterThan(low);
  });
});
