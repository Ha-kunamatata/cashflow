import { describe, it, expect } from 'vitest';
import {
  annuityPayment, amortize, sumInterest, totalMonths, payDatesAfter, loanTimeline, loanStatus,
  feeFactor, prepayFee, simulatePrepay, fmtMonths, compareStrategies, simulatePayoff, effectiveRate,
  monthlyFixedIncome, debtRatio, similarFixedEntries, loanPaymentsBetween, paidThisMonth, type Loan, type PayoffLoan,
} from './loans';
import type { Entry } from './types';

const mk = (o: Partial<Loan> = {}): Loan => ({
  id: 'l1', name: '전세대출', principal: 100_000_000, balance: 100_000_000, rate: 4, method: '원리금균등',
  startDate: '2025-12-26', balanceDate: '2025-12-26', months: 360, payDay: 25, ...o,
});

describe('annuityPayment', () => {
  it('matches the textbook value: 1억, 연 4%, 30년 ≈ 477,415원', () => {
    expect(annuityPayment(100_000_000, 4, 360)).toBe(477_415);
    // 직접 공식으로 확인
    const r = 0.04 / 12;
    expect(Math.round((1e8 * r) / (1 - Math.pow(1 + r, -360)))).toBe(477_415);
  });
  it('splits evenly at 0%', () => {
    expect(annuityPayment(1_200_000, 0, 12)).toBe(100_000);
  });
  it('3억, 연 3.5%, 20년 ≈ 1,739,879원', () => {
    expect(annuityPayment(300_000_000, 3.5, 240)).toBe(1_739_879);
  });
});

describe('amortize', () => {
  it('원리금균등: constant payment, pays off exactly in n months', () => {
    const rows = amortize(100_000_000, 4, '원리금균등', 360);
    expect(rows).toHaveLength(360);
    expect(rows[0]).toMatchObject({ payment: 477_415, interest: 333_333, principal: 144_082, remaining: 99_855_918 });
    expect(rows.slice(0, 359).every((r) => r.payment === 477_415)).toBe(true);
    expect(Math.abs(rows[359].payment - 477_415)).toBeLessThan(1000); // 끝전 맞춤
    expect(rows[359].remaining).toBe(0);
    const interest = sumInterest(rows);
    // 총 이자 = 총 상환액 − 원금 ≈ 71,869,400원
    expect(Math.abs(interest - (477_415 * 360 - 1e8))).toBeLessThan(1000);
  });
  it('원금균등: principal part constant, payment shrinks', () => {
    const rows = amortize(12_000_000, 6, '원금균등', 12);
    expect(rows[0]).toMatchObject({ principal: 1_000_000, interest: 60_000, payment: 1_060_000 });
    expect(rows[1]).toMatchObject({ principal: 1_000_000, interest: 55_000, payment: 1_055_000 });
    expect(rows[11]).toMatchObject({ interest: 5_000, payment: 1_005_000, remaining: 0 });
    expect(sumInterest(rows)).toBe(390_000);
  });
  it('만기일시: interest only, balloon in the last month', () => {
    const rows = amortize(10_000_000, 4.8, '만기일시', 24);
    expect(rows[0]).toMatchObject({ payment: 40_000, principal: 0, remaining: 10_000_000 });
    expect(rows[23]).toMatchObject({ payment: 10_040_000, principal: 10_000_000, remaining: 0 });
    expect(sumInterest(rows)).toBe(960_000);
  });
  it('extra monthly principal ends the loan early', () => {
    const rows = amortize(12_000_000, 6, '원금균등', 12, { extraMonthly: 1_000_000 });
    expect(rows).toHaveLength(6);
    expect(rows[5].remaining).toBe(0);
  });
  it('returns nothing for zero balance or term', () => {
    expect(amortize(0, 4, '원리금균등', 12)).toEqual([]);
    expect(amortize(1000, 4, '원리금균등', 0)).toEqual([]);
  });
});

describe('dates', () => {
  it('counts payments from the month after start through maturity', () => {
    expect(totalMonths(mk())).toBe(360);
    expect(totalMonths(mk({ months: undefined, endDate: '2027-12-26' }))).toBe(24);
  });
  it('uses the last day of short months for payDay 31', () => {
    const l = mk({ startDate: '2026-12-31', balanceDate: '2026-12-31', months: 3, payDay: 31 });
    expect(payDatesAfter(l, new Date(2026, 11, 31)).map((d) => d.getDate())).toEqual([31, 28, 31]);
  });
  it('rolls the balance forward past payments since it was written', () => {
    const l = mk();
    const st = loanStatus(l, new Date(2026, 3, 1)); // 1/25, 2/25, 3/25 지남
    const rows = amortize(1e8, 4, '원리금균등', 360);
    expect(st.balance).toBe(rows[2].remaining);
    expect(st.remainingMonths).toBe(357);
    expect(st.next!.dk).toBe('2026-04-25');
    expect(st.payoff!.getFullYear()).toBe(2055);
    expect(st.elapsedMonths).toBe(4);
    expect(st.paidRatio).toBeGreaterThan(0);
  });
  it('a payment due today is still upcoming', () => {
    const st = loanStatus(mk(), new Date(2026, 0, 25));
    expect(st.next!.dk).toBe('2026-01-25');
  });
  it('timeline uses the balance written for the remaining term', () => {
    const l = mk({ balance: 50_000_000, balanceDate: '2036-01-25' }); // 121번 갚은 뒤
    const tl = loanTimeline(l, new Date(2036, 0, 25));
    expect(tl).toHaveLength(239);
    expect(tl[0].payment).toBe(annuityPayment(50_000_000, 4, 239));
  });
});

describe('prepayment fee', () => {
  it('slides down to zero over 3 years', () => {
    expect(feeFactor(1.2, 0, 360)).toBeCloseTo(0.012);
    expect(feeFactor(1.2, 18, 360)).toBeCloseTo(0.006);
    expect(feeFactor(1.2, 36, 360)).toBe(0);
    expect(feeFactor(1.2, 50, 360)).toBe(0);
    expect(prepayFee(5_000_000, 1.2, 12, 360)).toBe(40_000);
  });
  it('uses the loan term when shorter than 3 years', () => {
    expect(feeFactor(2, 12, 24)).toBeCloseTo(0.01);
  });
  it('is zero without a rate', () => {
    expect(prepayFee(5_000_000, undefined, 0, 360)).toBe(0);
  });
});

describe('simulatePrepay', () => {
  const inp = { balance: 100_000_000, rate: 4, method: '원리금균등' as const, n: 360, feeRate: 1.2, elapsed: 12, total: 372 };
  it('shorten keeps the payment and ends earlier', () => {
    const r = simulatePrepay(inp, 10_000_000, 0, 'shorten');
    expect(r.newPayment).toBe(477_415);
    expect(r.monthsSaved).toBeGreaterThan(40);
    expect(r.interestSaved).toBeGreaterThan(15_000_000);
    expect(r.fee).toBe(80_000); // 1천만 × 1.2% × 24/36
    expect(r.net).toBe(r.interestSaved - r.fee);
    expect(r.feeExceeds).toBe(false);
  });
  it('reduce keeps the term and lowers the payment', () => {
    const r = simulatePrepay(inp, 10_000_000, 0, 'reduce');
    expect(r.newMonths).toBe(360);
    expect(r.newPayment).toBe(annuityPayment(90_000_000, 4, 360));
    expect(r.basePayment - r.newPayment).toBe(477_415 - 429_674);
    const shorten = simulatePrepay(inp, 10_000_000, 0, 'shorten');
    expect(r.interestSaved).toBeLessThan(shorten.interestSaved);
    expect(r.interestSaved).toBeGreaterThan(0);
  });
  it('monthly extra also shortens and charges a fee each month', () => {
    const r = simulatePrepay(inp, 0, 200_000, 'shorten');
    expect(r.monthsSaved).toBeGreaterThan(100);
    expect(r.fee).toBeGreaterThan(0);
  });
  it('paying it all off removes all remaining interest', () => {
    const r = simulatePrepay(inp, 200_000_000, 0, 'shorten');
    expect(r.lump).toBe(100_000_000);
    expect(r.newInterest).toBe(0);
    expect(r.newMonths).toBe(0);
  });
  it('flags when the fee is larger than the savings', () => {
    const r = simulatePrepay({ balance: 10_000_000, rate: 3, method: '만기일시', n: 1, feeRate: 2, elapsed: 0, total: 12 }, 5_000_000, 0, 'shorten');
    // 한 달치 이자 12,500원 < 수수료 100,000원
    expect(r.interestSaved).toBe(12_500);
    expect(r.fee).toBe(100_000);
    expect(r.feeExceeds).toBe(true);
    expect(r.net).toBeLessThan(0);
  });
  it('원금균등 shorten keeps the principal part', () => {
    const r = simulatePrepay({ balance: 12_000_000, rate: 6, method: '원금균등', n: 12 }, 3_000_000, 0, 'shorten');
    expect(r.newMonths).toBe(9);
    expect(r.rows[0].principal).toBe(1_000_000);
  });
});

describe('fmtMonths', () => {
  it('formats years and months', () => {
    expect(fmtMonths(27)).toBe('2년 3개월');
    expect(fmtMonths(12)).toBe('1년');
    expect(fmtMonths(5)).toBe('5개월');
  });
});

describe('payoff strategies', () => {
  const loans: PayoffLoan[] = [
    { id: 'a', name: '신용대출', balance: 20_000_000, rate: 7, method: '원리금균등', n: 60 },
    { id: 'b', name: '학자금', balance: 5_000_000, rate: 2, method: '원리금균등', n: 60 },
    { id: 'c', name: '전세대출', balance: 100_000_000, rate: 4, method: '만기일시', n: 24 },
  ];
  it('avalanche pays less interest than snowball', () => {
    const c = compareStrategies(loans, 500_000);
    expect(c.avalanche.order[0]).toBe('신용대출');
    expect(c.snowball.order[0]).toBe('학자금');
    expect(c.avalanche.totalInterest).toBeLessThan(c.snowball.totalInterest);
    expect(c.better).toBe('avalanche');
    expect(c.avalanche.totalInterest).toBeLessThan(c.base.totalInterest);
  });
  it('baseline equals the sum of each schedule', () => {
    const c = compareStrategies(loans, 0);
    const sum = loans.reduce((s, l) => s + sumInterest(amortize(l.balance, l.rate, l.method, l.n)), 0);
    expect(c.base.totalInterest).toBe(sum);
    expect(c.base.months).toBe(60);
  });
  it('a high prepayment fee lowers the effective rate', () => {
    const fee: PayoffLoan = { id: 'f', name: 'f', balance: 1e7, rate: 5, method: '원리금균등', n: 12, feeRate: 3, elapsed: 0, total: 12 };
    expect(effectiveRate(fee)).toBeCloseTo(2);
  });
  it('rolls freed payments into the next loan', () => {
    const two = loans.slice(0, 2);
    const withRoll = simulatePayoff(two, 300_000, ['b', 'a']);
    const noRoll = simulatePayoff(two, 300_000, ['b', 'a'], false);
    expect(withRoll.months).toBeLessThan(noRoll.months);
    expect(withRoll.payoffMonth.b).toBeLessThan(withRoll.payoffMonth.a);
  });
});

describe('debt ratio', () => {
  it('sums monthly and biweekly income', () => {
    const entries = [
      { id: '1', type: 'income', name: '월급', category: '월급', amount: 3_000_000, repeat: '매월', day: 25 },
      { id: '2', type: 'income', name: '알바', category: '수당', amount: 120_000, repeat: '격주', date: '2026-01-02' },
      { id: '3', type: 'income', name: '끝남', category: '수당', amount: 500_000, repeat: '매월', endMonth: '202512' },
      { id: '4', type: 'expense', name: '월세', category: '기타지출', amount: 500_000, repeat: '매월' },
    ] as Entry[];
    expect(monthlyFixedIncome(entries, 202601)).toBe(3_260_000);
    expect(debtRatio(815_000, 3_260_000)).toBeCloseTo(0.25);
    expect(debtRatio(100, 0)).toBeNull();
  });
});

describe('similarFixedEntries', () => {
  it('finds a fixed entry for the same loan', () => {
    const entries = [
      { id: 'a', type: 'expense', name: '전세대출 이자', category: '기타지출', amount: 333_000, repeat: '매월', day: 25 },
      { id: 'b', type: 'expense', name: '주담대 상환', category: '기타지출', amount: 478_000, repeat: '매월', day: 25 },
      { id: 'c', type: 'expense', name: '넷플릭스', category: '공과금', amount: 477_000, repeat: '매월', day: 25 },
      { id: 'd', type: 'expense', name: '전세대출', category: '기타지출', amount: 1, repeat: '1회성' },
    ] as Entry[];
    expect(similarFixedEntries(mk(), entries, 477_415).map((e) => e.id)).toEqual(['a', 'b']);
  });
});

describe('loanPaymentsBetween', () => {
  it('lists payments in range and skips loans kept out of the forecast', () => {
    const l = mk({ method: '원금균등', principal: 12_000_000, balance: 12_000_000, rate: 6, months: 12 });
    const rows = loanPaymentsBetween(l, new Date(2026, 0, 11), new Date(2026, 3, 30));
    expect(rows.map((r) => [r.dk, r.payment])).toEqual([
      ['2026-01-25', 1_060_000], ['2026-02-25', 1_055_000], ['2026-03-25', 1_050_000], ['2026-04-25', 1_045_000],
    ]);
    expect(loanPaymentsBetween({ ...l, inForecast: false }, new Date(2026, 0, 11), new Date(2026, 3, 30))).toEqual([]);
  });
});

describe('paidThisMonth', () => {
  it('detects this month\'s payment written in the ledger before the pay day', () => {
    const l = mk();
    const asOf = new Date(2026, 2, 20);
    expect(paidThisMonth(l, { '2026-03-18': [{ id: 'x', type: 'expense', category: '이체', amount: 477_415, memo: '전세대출 원리금' }] }, asOf, 477_415)).toBe(true);
    expect(paidThisMonth(l, { '2026-02-25': [{ id: 'x', type: 'expense', category: '이체', amount: 477_415, memo: '전세대출' }] }, asOf, 477_415)).toBe(false);
    expect(paidThisMonth(l, { '2026-03-18': [{ id: 'x', type: 'expense', category: '쇼핑', amount: 477_000, memo: '가방' }] }, asOf, 477_415)).toBe(false);
  });
});
