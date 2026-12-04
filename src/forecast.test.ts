import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { buildForecast, simulateWishPurchase } from './forecast';
import { state, resetState } from './state';
import type { Entry } from './types';
import type { Loan } from './loans';

describe('buildForecast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1)); // 2026-01-01
    resetState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the requested number of days starting from today', () => {
    state.balance = 100000;
    const fc = buildForecast(5);
    expect(fc).toHaveLength(5);
    expect(fc[0].dk).toBe('2026-01-01');
    expect(fc[4].dk).toBe('2026-01-05');
  });

  it('carries the starting balance forward when there are no entries', () => {
    state.balance = 100000;
    const fc = buildForecast(10);
    expect(fc.every((d) => d.balance === 100000)).toBe(true);
  });

  it('adds card bills found in the bank statement on their usual day', () => {
    state.balance = 5_000_000;
    state.ledgerData = {};
    for (let d = new Date(2025, 6, 1); d < new Date(2026, 0, 1); d.setDate(d.getDate() + 1)) {
      const dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      state.ledgerData[dk] = [{ id: dk, type: 'expense', category: '식비', amount: 10000 }];
      if (d.getDate() === 15) state.ledgerData[dk].push({ id: `c${dk}`, type: 'expense', category: '이체', amount: 800000, memo: '삼성카드 결제' });
    }
    const fc = buildForecast(60);
    const bills = fc.filter((d) => d.events.some((e) => e.name === '삼성카드값 예상'));
    expect(bills.map((d) => d.dk)).toEqual(['2026-01-15', '2026-02-15']);
    expect(bills[0].expense).toBeGreaterThan(800000);
  });

  it('puts a day-31 entry on the last day of shorter months', () => {
    state.balance = 0;
    state.forecastEstimate = false;
    state.entries = [{ id: 'r', type: 'expense', name: '적금', category: '기타지출', amount: 100000, repeat: '매월', day: 31 } as Entry];
    const fc = buildForecast(90); // 1/1 ~ 3/31
    const hits = fc.filter((d) => d.expense > 0).map((d) => d.dk);
    expect(hits).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('does not add this month\'s salary again when it already came in early', () => {
    state.balance = 3_000_000; // 1/1에 들어온 월급이 이미 잔고에 있다
    state.forecastEstimate = false;
    state.entries = [{ id: 's', type: 'income', name: '월급', category: '월급', amount: 3_000_000, repeat: '매월', day: 2 } as Entry];
    state.ledgerData = { '2026-01-01': [{ id: 'l', type: 'income', category: '월급', amount: 3_000_000, memo: '급여' }] };
    const fc = buildForecast(40);
    expect(fc.find((d) => d.dk === '2026-01-02')!.income).toBe(0);
    expect(fc.find((d) => d.dk === '2026-02-02')!.income).toBe(3_000_000);
  });

  it('applies a monthly (매월) recurring entry only on its day, cumulatively', () => {
    state.balance = 0;
    state.entries = [
      { id: '1', type: 'income', name: '월급', category: '월급', amount: 3_000_000, repeat: '매월', day: 15 } as Entry,
    ];
    const fc = buildForecast(31);
    const beforePay = fc.find((d) => d.dom === 14)!;
    const payDay = fc.find((d) => d.dom === 15)!;
    const afterPay = fc.find((d) => d.dom === 16)!;

    expect(beforePay.balance).toBe(0);
    expect(payDay.income).toBe(3_000_000);
    expect(payDay.balance).toBe(3_000_000);
    expect(afterPay.balance).toBe(3_000_000);
  });

  it('stops applying a recurring entry once its endMonth has passed', () => {
    state.balance = 0;
    state.entries = [
      {
        id: '1', type: 'expense', name: '할부', category: '할부', amount: 50000,
        repeat: '매월', day: 10, endMonth: '202601',
      } as Entry,
    ];
    const fc = buildForecast(60); // covers Jan 10 and Feb 10
    const janPay = fc.find((d) => d.dk === '2026-01-10')!;
    const febPay = fc.find((d) => d.dk === '2026-02-10')!;

    expect(janPay.expense).toBe(50000);
    expect(febPay.expense).toBe(0); // 202602 > endMonth 202601 → no longer applied
  });

  it('applies a one-time (1회성) entry only on its exact date', () => {
    state.balance = 0;
    state.entries = [
      { id: '1', type: 'expense', name: '가전구매', category: '쇼핑', amount: 200000, repeat: '1회성', date: '2026-01-10' } as Entry,
    ];
    const fc = buildForecast(20);
    expect(fc.find((d) => d.dk === '2026-01-10')!.expense).toBe(200000);
    expect(fc.find((d) => d.dk === '2026-01-09')!.expense).toBe(0);
    expect(fc.find((d) => d.dk === '2026-01-11')!.expense).toBe(0);
  });

  it('applies a biweekly (격주) entry every 14 days from its anchor date', () => {
    state.balance = 0;
    state.entries = [
      { id: '1', type: 'expense', name: '격주 지출', category: '기타', amount: 10000, repeat: '격주', date: '2026-01-01' } as Entry,
    ];
    const fc = buildForecast(30);
    expect(fc.find((d) => d.dk === '2026-01-01')!.expense).toBe(10000); // diff=0
    expect(fc.find((d) => d.dk === '2026-01-08')!.expense).toBe(0);     // diff=7
    expect(fc.find((d) => d.dk === '2026-01-15')!.expense).toBe(10000); // diff=14
    expect(fc.find((d) => d.dk === '2026-01-29')!.expense).toBe(10000); // diff=28
  });
});

describe('simulateWishPurchase', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1));
    resetState();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports no safe date when balance never covers the price within 365 days', () => {
    state.balance = 0;
    state.entries = [];
    const result = simulateWishPurchase({ price: 100_000_000 });
    expect(result.canAfford).toBe(false);
    expect(result.safeDate).toBeNull();
    expect(result.impactSummary).toContain('잔고가 부족');
  });

  it('finds today as the safe date when balance already covers the price', () => {
    state.balance = 500000;
    const result = simulateWishPurchase({ price: 100000 });
    expect(result.safeDate).toBe('2026-01-01');
    expect(result.balanceAfter).toBe(400000);
    expect(result.canAfford).toBe(true);
  });

  it('warns when a target-date purchase would breach the danger line', () => {
    state.balance = 150000;
    state.dangerLine = 100000;
    const result = simulateWishPurchase({ price: 100000, targetDate: '2026-01-01' });
    expect(result.impactSummary).toContain('위험 기준선');
    expect(result.balanceAfter).toBe(50000);
  });

  it('confirms safety when a target-date purchase stays above the danger line', () => {
    state.balance = 300000;
    state.dangerLine = 100000;
    const result = simulateWishPurchase({ price: 100000, targetDate: '2026-01-01' });
    expect(result.impactSummary).toContain('남아요');
    expect(result.canAfford).toBe(true);
  });

  it('returns a "no amount" result when price is missing', () => {
    const result = simulateWishPurchase({});
    expect(result.impactSummary).toBe('금액 없음');
    expect(result.canAfford).toBe(false);
  });
});

describe('buildForecast with ledger history', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3));
    resetState();
    state.cards = [{ id: 'c1', name: '현대', payDay: 15, type: 'credit' }];
  });
  afterEach(() => vi.useRealTimers());

  const fill = (from: Date, to: Date, amount: number, cardId?: string) => {
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
      const dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      (state.ledgerData[dk] ||= []).push({ id: dk + (cardId || ''), type: 'expense', category: '식비', amount, cardId });
    }
  };

  it('does not charge card spending again on pay day when the ledger already took it', () => {
    fill(new Date(2026, 11, 1), new Date(2026, 11, 2), 50000, 'c1');
    state.cardData = { '202612': { c1: 100000 } };
    state.balance = 1000000;
    const fc = buildForecast(20, [], { estimate: false });
    expect(fc.find((d) => d.dom === 15)!.expense).toBe(0);
  });

  it('moves a 31st pay day to the last day of a short month', () => {
    vi.setSystemTime(new Date(2026, 10, 1)); // 11월은 30일까지
    state.cards = [{ id: 'c1', name: '현대', payDay: 31, type: 'credit' }];
    state.cardData = { '202611': { c1: 300000 } };
    const fc = buildForecast(31, [], { estimate: false });
    const bill = fc.find((d) => d.events.some((e) => e.cardId === 'c1'))!;
    expect(bill.dom).toBe(30);
    expect(bill.expense).toBe(300000);
  });

  it('still charges the part typed by hand beyond the ledger', () => {
    fill(new Date(2026, 11, 1), new Date(2026, 11, 2), 50000, 'c1');
    state.cardData = { '202612': { c1: 300000 } };
    const fc = buildForecast(20, [], { estimate: false });
    expect(fc.find((d) => d.dom === 15)!.expense).toBe(200000);
  });

  it('adds estimated living costs from the ledger so the future is not too rosy', () => {
    fill(new Date(2026, 6, 1), new Date(2026, 11, 2), 20000);
    state.balance = 3000000;
    const off = buildForecast(60, [], { estimate: false });
    const on = buildForecast(60, [], { estimate: true });
    expect(off[59].balance).toBe(3000000);
    expect(on[0].est).toBe(0); // 오늘은 이미 잔고에 들어갔다
    const spent = 3000000 - on[59].balance;
    expect(spent).toBeGreaterThan(59 * 20000 * 0.97);
    expect(spent).toBeLessThan(59 * 20000 * 1.03);
  });

  it('can be switched off', () => {
    fill(new Date(2026, 6, 1), new Date(2026, 11, 2), 20000);
    state.balance = 1000000;
    state.forecastEstimate = false;
    expect(buildForecast(30)[29].balance).toBe(1000000);
  });
});

describe('buildForecast with loans', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1)); // 2026-01-01
    resetState();
    state.forecastEstimate = false;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const loan = (o: Partial<Loan> = {}): Loan => ({
    id: 'L', name: '신용대출', principal: 12_000_000, balance: 12_000_000, balanceDate: '2025-12-31',
    rate: 6, method: '원금균등', startDate: '2025-12-31', months: 12, payDay: 31, ...o,
  });

  it('adds each month\'s payment on the pay day, shrinking for 원금균등 and using month ends', () => {
    state.balance = 10_000_000;
    state.loans = [loan()];
    const fc = buildForecast(90);
    const hits = fc.filter((d) => d.events.some((e) => e.loanId === 'L')).map((d) => [d.dk, d.expense]);
    expect(hits).toEqual([['2026-01-31', 1_060_000], ['2026-02-28', 1_055_000], ['2026-03-31', 1_050_000]]);
    expect(fc[89].balance).toBe(10_000_000 - 3_165_000);
    expect(fc[30].events[0].name).toBe('신용대출 상환');
  });

  it('stops after the payoff month', () => {
    state.loans = [loan({ months: 2 })];
    const fc = buildForecast(120);
    expect(fc.filter((d) => d.events.some((e) => e.loanId)).length).toBe(2);
  });

  it('skips loans managed as a fixed entry instead', () => {
    state.loans = [loan({ inForecast: false })];
    state.entries = [{ id: 'e', type: 'expense', name: '신용대출', category: '기타지출', amount: 1_060_000, repeat: '매월', day: 31 } as Entry];
    const fc = buildForecast(40);
    expect(fc.find((d) => d.dk === '2026-01-31')!.expense).toBe(1_060_000);
  });

  it('does not take this month\'s payment twice when it was already paid early', () => {
    state.loans = [loan({ startDate: '2025-11-30', balanceDate: '2025-12-31', balance: 11_000_000, months: 12, method: '원리금균등' })];
    const pay = buildForecast(40).find((d) => d.dk === '2026-01-31')!.expense;
    expect(pay).toBeGreaterThan(900_000);
    state.ledgerData = { '2026-01-01': [{ id: 'p', type: 'expense', category: '이체', amount: pay, memo: '신용대출 상환' }] };
    const fc = buildForecast(40);
    expect(fc.find((d) => d.dk === '2026-01-31')!.expense).toBe(0);
  });

  it('works with old state that has no loans field', () => {
    (state as unknown as Record<string, unknown>).loans = undefined;
    state.balance = 5;
    expect(buildForecast(3)[2].balance).toBe(5);
  });
});
