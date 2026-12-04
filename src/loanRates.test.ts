import { describe, it, expect } from 'vitest';
import {
  annuityPayment, amortize, sumInterest, loanTimeline, loanStatus, simulatePrepay, compareStrategies, toPayoffLoan,
  normalizeRateChanges, rateOn, currentRate, upcomingRates, rateSensitivity, loanBalanceAt, totalDebtAt,
  upcomingLoanPayments, loanPaymentNote, spareCashAdvice, depositInterest, normalizeLoan, normalizeLoans,
  type Loan, type PayoffLoan,
} from './loans';

const mk = (o: Partial<Loan> = {}): Loan => ({
  id: 'l1', name: '전세대출', principal: 100_000_000, balance: 100_000_000, rate: 4, method: '원리금균등',
  startDate: '2025-12-26', balanceDate: '2025-12-26', months: 360, payDay: 25, ...o,
});

describe('loans without rate changes behave exactly as before', () => {
  it('empty or invalid rateChanges give the same timeline', () => {
    const base = loanTimeline(mk(), new Date(2026, 5, 1));
    expect(loanTimeline(mk({ rateChanges: [] }), new Date(2026, 5, 1))).toEqual(base);
    expect(loanTimeline(mk({ rateChanges: [{ from: 'nope', rate: 9 }] as never }), new Date(2026, 5, 1))).toEqual(base);
    expect(base[0].payment).toBe(477_415);
    expect(upcomingRates(mk(), new Date(2026, 5, 1))).toBeUndefined();
  });
  it('amortize with constant rates equals amortize without', () => {
    for (const m of ['원리금균등', '원금균등', '만기일시'] as const) {
      expect(amortize(30_000_000, 5, m, 24, { rates: Array(24).fill(5) })).toEqual(amortize(30_000_000, 5, m, 24));
    }
  });
  it('simulatePrepay and toPayoffLoan are unchanged', () => {
    const inp = { balance: 100_000_000, rate: 4, method: '원리금균등' as const, n: 360, feeRate: 1.2, elapsed: 12, total: 372 };
    expect(simulatePrepay({ ...inp, rates: [] }, 10_000_000, 0, 'shorten')).toEqual(simulatePrepay(inp, 10_000_000, 0, 'shorten'));
    const p = toPayoffLoan(mk(), new Date(2026, 3, 1));
    expect(p.rate).toBe(4);
    expect('rates' in p).toBe(false);
  });
});

describe('rate changes', () => {
  it('normalizes: valid only, sorted, one per day, 0~30%', () => {
    expect(normalizeRateChanges([
      { from: '2027-03-01', rate: 5 }, { from: '2026-09-01', rate: '4.5' }, { from: '2027-03-01', rate: 5.5 },
      { from: 'x', rate: 3 }, { from: '2027-01-01', rate: -1 }, { from: '2027-01-01', rate: 31 }, null, 'a',
    ])).toEqual([{ from: '2026-09-01', rate: 4.5 }, { from: '2027-03-01', rate: 5.5 }]);
    expect(normalizeRateChanges([])).toBeUndefined();
    expect(normalizeRateChanges('x')).toBeUndefined();
  });
  it('rateOn picks the latest change on or before the day', () => {
    const l = mk({ rateChanges: [{ from: '2026-07-01', rate: 5 }, { from: '2027-01-01', rate: 3 }] });
    expect(rateOn(l, '2026-06-30')).toBe(4);
    expect(rateOn(l, '2026-07-01')).toBe(5);
    expect(rateOn(l, '2027-02-01')).toBe(3);
    expect(currentRate(l, new Date(2026, 7, 1))).toBe(5);
  });
  it('원리금균등 re-amortizes the remaining balance over the remaining term from the next period', () => {
    // 2026-06-25 상환 뒤부터 연 5%. 6/25 회차(6번째)까지는 4%, 7/25 회차부터 5%
    const l = mk({ rateChanges: [{ from: '2026-06-25', rate: 5 }] });
    const tl = loanTimeline(l, new Date(2026, 0, 1));
    const fixed = loanTimeline(mk(), new Date(2026, 0, 1));
    expect(tl.slice(0, 6)).toEqual(fixed.slice(0, 6));
    const bal6 = fixed[5].remaining;
    expect(tl[6].payment).toBe(annuityPayment(bal6, 5, 354));
    expect(tl[6].interest).toBe(Math.round(bal6 * 0.05 / 12));
    expect(tl).toHaveLength(360);
    expect(tl[359].remaining).toBe(0);
    expect(sumInterest(tl)).toBeGreaterThan(sumInterest(fixed));
  });
  it('a change between pay days applies from the period that starts after it', () => {
    const l = mk({ rateChanges: [{ from: '2026-06-10', rate: 5 }] });
    const tl = loanTimeline(l, new Date(2026, 0, 1));
    expect(tl[5].dk).toBe('2026-06-25');
    expect(tl[5].interest).toBe(Math.round(loanTimeline(mk(), new Date(2026, 0, 1))[4].remaining * 0.04 / 12));
    expect(tl[6].interest).toBe(Math.round(tl[5].remaining * 0.05 / 12));
  });
  it('원금균등 keeps the principal part and only interest changes', () => {
    const l = mk({ method: '원금균등', principal: 12_000_000, balance: 12_000_000, rate: 6, months: 12, rateChanges: [{ from: '2026-03-25', rate: 12 }] });
    const tl = loanTimeline(l, new Date(2026, 0, 1));
    expect(tl.every((r) => r.principal === 1_000_000)).toBe(true);
    expect(tl[2].interest).toBe(50_000); // 3/25 회차: 1천만 × 6% / 12
    expect(tl[3].interest).toBe(90_000); // 4/25 회차: 9백만 × 12% / 12
  });
  it('만기일시 pays only the new interest', () => {
    const l = mk({ method: '만기일시', principal: 12_000_000, balance: 12_000_000, rate: 6, months: 6, rateChanges: [{ from: '2026-02-25', rate: 3 }] });
    const tl = loanTimeline(l, new Date(2026, 0, 1));
    expect(tl.map((r) => r.interest)).toEqual([60_000, 60_000, 30_000, 30_000, 30_000, 30_000]);
    expect(tl[5].principal).toBe(12_000_000);
  });
  it('a balance written after a change starts at the changed rate', () => {
    const l = mk({ balance: 90_000_000, balanceDate: '2027-01-25', rateChanges: [{ from: '2026-07-01', rate: 5 }] });
    const tl = loanTimeline(l, new Date(2027, 1, 1));
    expect(tl[0].payment).toBe(annuityPayment(90_000_000, 5, tl.length));
  });
  it('upcoming rates and payoff simulations follow the plan', () => {
    const l = mk({ rateChanges: [{ from: '2026-06-25', rate: 6 }] });
    const asOf = new Date(2026, 3, 1);
    const rates = upcomingRates(l, asOf)!;
    expect(rates.slice(0, 4)).toEqual([4, 4, 4, 6]);
    const p = toPayoffLoan(l, asOf);
    expect(p.rates).toEqual(rates);
    const sim = simulatePrepay({ balance: p.balance, rate: p.rate, method: p.method, n: p.n, rates }, 0, 0, 'reduce');
    expect(sim.rows.map((r) => r.payment)).toEqual(loanStatus(l, asOf).upcoming.map((r) => r.payment));
    const c = compareStrategies([p, toPayoffLoan(mk({ id: 'l2', name: '신용', balance: 10_000_000, principal: 10_000_000, rate: 5, months: 60 }), asOf)], 300_000);
    expect(c.avalanche.totalInterest).toBeLessThan(c.base.totalInterest);
  });
  it('shorten mode with a later hike still pays off', () => {
    const rates = [...Array(12).fill(4), ...Array(348).fill(7)];
    const r = simulatePrepay({ balance: 100_000_000, rate: 4, method: '원리금균등', n: 360, rates }, 10_000_000, 0, 'shorten');
    expect(r.rows[r.rows.length - 1].remaining).toBe(0);
    expect(r.newMonths).toBeLessThan(360);
    expect(r.interestSaved).toBeGreaterThan(0);
  });
});

describe('rateSensitivity', () => {
  it('1%p up raises the 원리금균등 payment', () => {
    const s = rateSensitivity(mk(), new Date(2025, 11, 27))!;
    expect(s.basePayment).toBe(477_415);
    expect(s.upPayment).toBe(annuityPayment(1e8, 5, 360));
    expect(s.monthly).toBe(annuityPayment(1e8, 5, 360) - 477_415);
    expect(s.interest).toBeGreaterThan(0);
  });
  it('만기일시: balance × 1% ÷ 12', () => {
    const s = rateSensitivity(mk({ method: '만기일시', principal: 120_000_000, balance: 120_000_000, months: 24 }), new Date(2025, 11, 27))!;
    expect(s.monthly).toBe(100_000);
  });
  it('null when paid off', () => {
    expect(rateSensitivity(mk({ months: 1 }), new Date(2026, 5, 1))).toBeNull();
  });
});

describe('net worth debt', () => {
  it('0 before the loan starts, rolled forward after the balance date', () => {
    const l = mk();
    expect(loanBalanceAt(l, new Date(2025, 10, 1))).toBe(0);
    expect(loanBalanceAt(l, new Date(2026, 3, 1))).toBe(loanStatus(l, new Date(2026, 3, 1)).balance);
  });
  it('before the written balance date, estimates from the principal but never below the written balance', () => {
    const l = mk({ balance: 95_000_000, balanceDate: '2027-01-01' });
    const v = loanBalanceAt(l, new Date(2026, 3, 1));
    expect(v).toBe(loanStatus(mk(), new Date(2026, 3, 1)).balance);
    const prepaid = mk({ balance: 99_999_000, balanceDate: '2026-12-01' });
    expect(loanBalanceAt(prepaid, new Date(2026, 3, 1))).toBeGreaterThanOrEqual(99_999_000);
  });
  it('sums loans', () => {
    const d = new Date(2026, 3, 1);
    expect(totalDebtAt([mk(), mk({ id: 'b', startDate: '2030-01-01', balanceDate: '2030-01-01' })], d)).toBe(loanBalanceAt(mk(), d));
    expect(totalDebtAt(undefined, d)).toBe(0);
  });
});

describe('loan payment reminders', () => {
  it('lists payments within the window, sorted, with days until', () => {
    const a = mk();
    const b = mk({ id: 'b', name: '신용대출', principal: 12_000_000, balance: 12_000_000, rate: 6, method: '원금균등', months: 12, payDay: 10 });
    const ups = upcomingLoanPayments([a, b], {}, new Date(2026, 2, 5), 40);
    expect(ups.map((u) => [u.name, u.dk, u.daysUntil])).toEqual([
      ['신용대출', '2026-03-10', 5], ['전세대출', '2026-03-25', 20], ['신용대출', '2026-04-10', 36],
    ]);
  });
  it('skips this month when already paid in the ledger', () => {
    const ledger = { '2026-03-03': [{ id: 'x', type: 'expense' as const, category: '이체', amount: 477_415, memo: '전세대출' }] };
    const ups = upcomingLoanPayments([mk()], ledger, new Date(2026, 2, 5), 60);
    expect(ups.map((u) => u.dk)).toEqual(['2026-04-25']);
  });
  it('builds a note with name and amount', () => {
    const fmt = (n: number) => `${n.toLocaleString('ko-KR')}원`;
    const one = upcomingLoanPayments([mk()], {}, new Date(2026, 2, 24), 1);
    expect(loanPaymentNote(one, fmt)).toEqual({ title: '내일 대출 상환일이에요', body: '전세대출 477,415원이 나가요' });
    const two = [...one, { ...one[0], name: '신용대출', payment: 100_000 }];
    expect(loanPaymentNote(two, fmt).body).toBe('전세대출 477,415원, 신용대출 100,000원, 모두 577,415원이 나가요');
    expect(loanPaymentNote(two, fmt).body).not.toContain('·');
  });
});

describe('spareCashAdvice', () => {
  const pl = (o: Partial<PayoffLoan> = {}): PayoffLoan => ({ id: 'a', name: '신용대출', balance: 30_000_000, rate: 6, method: '원리금균등', n: 60, ...o });
  it('picks the highest-rate loan and recommends prepaying when it beats the deposit', () => {
    const r = spareCashAdvice([pl({ id: 'low', name: '전세', rate: 3.5, balance: 100_000_000, n: 300 }), pl()], 10_000_000, 3)!;
    expect(r.loanId).toBe('a');
    expect(r.horizon).toBe(36);
    expect(r.depositGain).toBe(900_000); // 1천만 × 3% × 3년
    expect(r.fee).toBe(0);
    expect(r.interestSaved).toBeGreaterThan(1_500_000);
    expect(r.best).toBe('prepay');
    expect(r.diff).toBe(r.prepayGain - r.depositGain);
  });
  it('recommends the deposit when the loan rate is lower', () => {
    const r = spareCashAdvice([pl({ rate: 2 })], 10_000_000, 4)!;
    expect(r.best).toBe('deposit');
  });
  it('accounts for the prepayment fee and the 3-year window', () => {
    // 시작 후 30개월, 수수료 1.5%: 6개월 뒤면 0원
    const r = spareCashAdvice([pl({ rate: 4, feeRate: 1.5, elapsed: 30, total: 90 })], 10_000_000, 3.5)!;
    expect(r.fee).toBe(25_000); // 1천만 × 1.5% × 6/36
    expect(r.wait).not.toBeNull();
    expect(r.wait!.months).toBe(6);
    expect(['prepay', 'wait', 'same']).toContain(r.best);
    // 수수료 기간이 끝났으면 기다릴 이유가 없다
    expect(spareCashAdvice([pl({ rate: 4, feeRate: 1.5, elapsed: 40, total: 90 })], 10_000_000, 3.5)!.wait).toBeNull();
  });
  it('a big fee early on can make waiting best', () => {
    const r = spareCashAdvice([pl({ rate: 4, feeRate: 3, elapsed: 30, total: 120, n: 90 })], 20_000_000, 3.8)!;
    expect(r.fee).toBe(100_000);
    expect(r.wait!.months).toBe(6);
    expect(r.wait!.gain).toBeGreaterThan(r.prepayGain);
    expect(r.best).toBe('wait');
  });
  it('caps the amount at the balance and reports the leftover', () => {
    const r = spareCashAdvice([pl({ balance: 5_000_000 })], 8_000_000, 3)!;
    expect(r.amount).toBe(5_000_000);
    expect(r.leftover).toBe(3_000_000);
  });
  it('null without money or loans', () => {
    expect(spareCashAdvice([pl()], 0, 3)).toBeNull();
    expect(spareCashAdvice([], 1_000_000, 3)).toBeNull();
  });
  it('depositInterest is simple after-tax interest', () => {
    expect(depositInterest(10_000_000, 3, 12)).toBe(300_000);
    expect(depositInterest(10_000_000, -1, 12)).toBe(0);
  });
});

describe('normalizeLoan', () => {
  it('keeps old loans as they were', () => {
    const old = mk({ prepayFeeRate: 1.2, memo: 'm' });
    expect(normalizeLoan(old)).toEqual(old);
    expect(normalizeLoan({ ...old, inForecast: false })).toEqual({ ...old, inForecast: false });
  });
  it('drops invalid values and entries', () => {
    const n = normalizeLoan({ ...mk(), rate: 'abc', method: '이상한', inForecast: 'yes', rateChanges: [{ from: '2027-01-01', rate: 99 }] })!;
    expect(n.rate).toBe(0);
    expect(n.method).toBe('원리금균등');
    expect('inForecast' in n).toBe(false);
    expect('rateChanges' in n).toBe(false);
    expect(normalizeLoans([null, 3, { name: 'no id' }, mk()])).toHaveLength(1);
    expect(normalizeLoans({})).toEqual([]);
  });
});
