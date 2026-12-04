// ════════════════════════════════════════════════════════
// loans.ts — 대출 상환 계산 (순수 함수)
//
// 규칙
// - 금액은 원 단위 정수. 이자는 매달 남은 원금 × 월 이율을 반올림한다.
// - 원리금균등 월 상환액 = B × r / (1 − (1+r)^−n), 반올림. 마지막 달에 남은 원금을 모두 갚아 끝전을 맞춘다.
// - 원금균등은 원금 몫(B ÷ n, 반올림)이 매달 같고 이자가 줄어든다.
// - 만기일시는 매달 이자만 내고 마지막 달에 원금을 한 번에 갚는다.
// - 상환일은 매월 payDay. 30일까지인 달이나 2월은 그달 말일 (fixedSync.effectiveDay).
// - 첫 상환은 시작일 다음 달, 마지막 상환은 만기월 (기간 n개월이면 n번 갚는다).
// - balance 는 balanceDate 기준 남은 원금. 그날까지의 상환은 이미 반영된 것으로 보고,
//   그 뒤 상환일마다 일정대로 갚았다고 가정해 오늘의 남은 원금을 계산한다.
// - 중도상환수수료: 수수료율 × 갚는 금액 × (면제까지 남은 기간 ÷ 면제 기간).
//   면제 기간은 대출 기간과 3년(36개월) 중 짧은 쪽. 3년이 지나면 0원.
// - 변동금리(rateChanges): from 날부터 연 rate %. 회차마다 그 회차의 이자 기간이 시작하는 날
//   (앞 상환일, 첫 회차는 남은 원금을 적은 날)의 금리를 쓴다. 바뀐 날 뒤 첫 상환까지는 예전 금리,
//   그다음 회차부터 새 금리다. 원리금균등은 금리가 바뀌는 회차에 남은 원금을 남은 기간으로 다시 나눈다.
//   rateChanges 가 없으면 예전과 똑같이 계산한다.
// ════════════════════════════════════════════════════════
import { effectiveDay } from './fixedSync';
import type { Entry, LedgerData } from './types';

export type LoanMethod = '원리금균등' | '원금균등' | '만기일시';
export const LOAN_METHODS: LoanMethod[] = ['원리금균등', '원금균등', '만기일시'];

export interface Loan {
  id: string;
  name: string;
  /** 처음 빌린 원금 */
  principal: number;
  /** balanceDate 기준 남은 원금 */
  balance: number;
  /** 남은 원금을 적은 날 'YYYY-MM-DD' (없으면 오늘로 본다) */
  balanceDate?: string;
  /** 연 이율 % */
  rate: number;
  method: LoanMethod;
  /** 대출 시작일 'YYYY-MM-DD' */
  startDate: string;
  /** 만기일 'YYYY-MM-DD' (있으면 months 보다 우선) */
  endDate?: string;
  /** 대출 기간 (개월) */
  months?: number;
  /** 매월 상환일 */
  payDay: number;
  /** 중도상환수수료율 % */
  prepayFeeRate?: number;
  /** 잔고 예측에 상환액을 넣을지 (기본 true). 고정 지출로 따로 관리하면 false */
  inForecast?: boolean;
  memo?: string;
  /** 변동금리: from 날부터 연 rate %. 날짜순, 같은 날은 하나만 */
  rateChanges?: RateChange[];
}

export interface RateChange {
  /** 'YYYY-MM-DD' */
  from: string;
  /** 연 이율 % */
  rate: number;
}

export interface ScheduleRow {
  /** 1부터 시작하는 회차 */
  k: number;
  /** 이번 달 정기 상환액 (이자 + 원금) */
  payment: number;
  interest: number;
  principal: number;
  /** 정기 상환과 별도로 더 갚은 원금 */
  extra: number;
  /** 이번 달 상환 후 남은 원금 */
  remaining: number;
}

export interface DatedRow extends ScheduleRow {
  date: Date;
  dk: string;
}

const p2 = (n: number) => String(n).padStart(2, '0');
const dk = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const monthIdx = (d: Date) => d.getFullYear() * 12 + d.getMonth();

/** 'YYYY-MM-DD' → 로컬 Date (시간대 밀림 없이) */
export function parseDate(s: string | undefined | null): Date | null {
  const m = String(s || '').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return isNaN(d.getTime()) ? null : d;
}

const mRate = (annual: number) => Math.max(0, Number(annual) || 0) / 100 / 12;

/** 원리금균등 월 상환액 (원) */
export function annuityPayment(balance: number, annualRate: number, n: number): number {
  if (n <= 0 || balance <= 0) return 0;
  const r = mRate(annualRate);
  if (r === 0) return Math.round(balance / n);
  return Math.round((balance * r) / (1 - Math.pow(1 + r, -n)));
}

export interface AmortizeOpts {
  /** 매달 더 갚는 원금 */
  extraMonthly?: number;
  /** 원리금균등에서 쓸 월 상환액 (기간 단축: 예전 상환액 유지) */
  payment?: number;
  /** 원금균등에서 쓸 매달 원금 몫 */
  principalPart?: number;
  /** 회차별 연 이율 % (k번째 = rates[k-1]). 없거나 모자라면 annualRate */
  rates?: number[];
}

/**
 * 금리가 바뀐 회차의 원리금균등 상환액.
 * keepTerm 이면 남은 약정 회차(left)로 다시 나눈다. 아니면(기간 단축 중) 예전 상환액으로
 * 갚을 때 남았을 회차를 구해 그 기간으로 다시 나눈다.
 */
function repricePayment(bal: number, oldRate: number, newRate: number, oldPay: number, left: number, keepTerm: boolean): number {
  let m = left;
  if (!keepTerm && oldPay > 0) {
    const r = mRate(oldRate);
    if (r === 0) m = Math.ceil(bal / oldPay);
    else {
      const x = 1 - (bal * r) / oldPay;
      if (x > 0) m = Math.ceil(-Math.log(x) / Math.log(1 + r) - 1e-9);
    }
  }
  return annuityPayment(bal, newRate, Math.min(left, Math.max(1, m)));
}

/** 남은 원금 balance 를 n번에 나눠 갚는 일정. 더 갚으면 그만큼 일찍 끝난다 */
export function amortize(balance: number, annualRate: number, method: LoanMethod, n: number, opts: AmortizeOpts = {}): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  let bal = Math.max(0, Math.round(Number(balance) || 0));
  n = Math.max(0, Math.floor(n));
  if (!bal || !n) return rows;
  const rates = opts.rates;
  const rateAtK = (k: number) => (rates && Number.isFinite(rates[k - 1]) ? rates[k - 1] : annualRate);
  let rate = rateAtK(1);
  let r = mRate(rate);
  let pay = opts.payment ?? annuityPayment(bal, rate, n);
  const part = opts.principalPart ?? Math.round(bal / n);
  const extraM = Math.max(0, Math.round(opts.extraMonthly || 0));
  const keepTerm = opts.payment === undefined && !extraM;
  for (let k = 1; k <= n && bal > 0; k++) {
    if (rates && k > 1) {
      const nr = rateAtK(k);
      if (nr !== rate) {
        if (method === '원리금균등') pay = repricePayment(bal, rate, nr, pay, n - k + 1, keepTerm);
        rate = nr;
        r = mRate(rate);
      }
    }
    const interest = Math.round(bal * r);
    let principal: number;
    if (method === '원리금균등') principal = Math.max(0, pay - interest);
    else if (method === '원금균등') principal = part;
    else principal = 0;
    if (k === n) principal = bal;
    principal = Math.min(bal, principal);
    const extra = Math.min(bal - principal, extraM);
    bal -= principal + extra;
    rows.push({ k, payment: interest + principal, interest, principal, extra, remaining: bal });
  }
  return rows;
}

export const sumInterest = (rows: ScheduleRow[]) => rows.reduce((s, r) => s + r.interest, 0);

/** 만기 달 (월 인덱스 = 연×12 + 월0) */
export function endMonthIdx(loan: Loan): number | null {
  const end = parseDate(loan.endDate);
  if (end) return monthIdx(end);
  const start = parseDate(loan.startDate);
  const m = Math.floor(Number(loan.months) || 0);
  if (!start || m <= 0) return null;
  return monthIdx(start) + m;
}

/** 전체 상환 횟수 (시작 다음 달부터 만기월까지) */
export function totalMonths(loan: Loan): number {
  const start = parseDate(loan.startDate);
  const end = endMonthIdx(loan);
  if (!start || end === null) return 0;
  return Math.max(0, end - monthIdx(start));
}

/** after 보다 늦은 상환일들 (만기월까지) */
export function payDatesAfter(loan: Loan, after: Date): Date[] {
  const start = parseDate(loan.startDate);
  const end = endMonthIdx(loan);
  if (!start || end === null) return [];
  const out: Date[] = [];
  const first = Math.max(monthIdx(start) + 1, monthIdx(after));
  for (let mi = first; mi <= end; mi++) {
    const y = Math.floor(mi / 12), m0 = mi % 12;
    const d = new Date(y, m0, effectiveDay(Number(loan.payDay) || 1, y, m0));
    if (d.getTime() > after.getTime()) out.push(d);
  }
  return out;
}

// ── 변동금리 ─────────────────────────────────────────
/** 저장된 금리 변동 목록을 정리: 날짜와 금리(0~30%)가 맞는 것만, 날짜순, 같은 날은 마지막 값. 없으면 undefined */
export function normalizeRateChanges(v: unknown): RateChange[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const byDate = new Map<string, number>();
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const d = parseDate(typeof o.from === 'string' ? o.from : '');
    const rate = typeof o.rate === 'number' ? o.rate : typeof o.rate === 'string' && o.rate.trim() !== '' ? Number(o.rate) : NaN;
    if (!d || !Number.isFinite(rate) || rate < 0 || rate > 30) continue;
    byDate.set(dk(d), Math.round(rate * 1000) / 1000);
  }
  const out = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([from, rate]) => ({ from, rate }));
  return out.length ? out : undefined;
}

/** 'YYYY-MM-DD' 날의 연 이율 % */
export function rateOn(loan: Loan, day: string): number {
  let rate = Number(loan.rate) || 0;
  for (const c of normalizeRateChanges(loan.rateChanges) || []) {
    if (c.from <= day) rate = c.rate;
    else break;
  }
  return rate;
}

/** 오늘(asOf) 금리 */
export const currentRate = (loan: Loan, asOf: Date): number => rateOn(loan, dk(asOf));

/** 회차별 금리 (금리 변동이 없으면 undefined: 예전 계산 그대로) */
function periodRates(loan: Loan, anchor: Date, dates: Date[]): number[] | undefined {
  if (!normalizeRateChanges(loan.rateChanges)) return undefined;
  return dates.map((_, i) => rateOn(loan, dk(i === 0 ? anchor : dates[i - 1])));
}

/** 남은 원금을 적은 날부터의 상환 일정 (날짜 붙임). 더 갚기 옵션을 줄 수 있다 */
export function loanTimeline(loan: Loan, asOf: Date, opts: AmortizeOpts = {}): DatedRow[] {
  const anchor = parseDate(loan.balanceDate) || asOf;
  const dates = payDatesAfter(loan, anchor);
  const rates = periodRates(loan, anchor, dates);
  const rows = amortize(loan.balance, Number(loan.rate) || 0, loan.method, dates.length, rates ? { ...opts, rates } : opts);
  return rows.map((r, i) => ({ ...r, date: dates[i], dk: dk(dates[i]) }));
}

/** 오늘 이후 남은 회차들의 금리 (금리 변동이 없으면 undefined) */
export function upcomingRates(loan: Loan, asOf: Date): number[] | undefined {
  const anchor = parseDate(loan.balanceDate) || asOf;
  const dates = payDatesAfter(loan, anchor);
  const rates = periodRates(loan, anchor, dates);
  if (!rates) return undefined;
  const t = asOf.getTime();
  return rates.filter((_, i) => dates[i].getTime() >= t);
}

export interface LoanStatus {
  /** 오늘 기준 남은 원금 (적은 날 이후 일정대로 갚았다고 본 값) */
  balance: number;
  /** 오늘 이후 남은 상환 횟수 */
  remainingMonths: number;
  /** 앞으로 남은 일정 */
  upcoming: DatedRow[];
  next: DatedRow | null;
  /** 마지막 상환일 */
  payoff: Date | null;
  remainingInterest: number;
  /** 상환률 (원금 대비 갚은 비율, 0~1) */
  paidRatio: number;
  /** 대출 시작 후 지난 달 수 */
  elapsedMonths: number;
}

export function loanStatus(loan: Loan, asOf: Date): LoanStatus {
  const tl = loanTimeline(loan, asOf);
  const t = asOf.getTime();
  const past = tl.filter((r) => r.date.getTime() < t);
  const upcoming = tl.filter((r) => r.date.getTime() >= t);
  const balance = past.length ? past[past.length - 1].remaining : Math.max(0, Math.round(Number(loan.balance) || 0));
  const principal = Math.max(Number(loan.principal) || 0, balance, 1);
  const start = parseDate(loan.startDate);
  return {
    balance,
    remainingMonths: upcoming.length,
    upcoming,
    next: upcoming[0] || null,
    payoff: upcoming.length ? upcoming[upcoming.length - 1].date : null,
    remainingInterest: sumInterest(upcoming),
    paidRatio: Math.min(1, Math.max(0, 1 - balance / principal)),
    elapsedMonths: start ? Math.max(0, monthIdx(asOf) - monthIdx(start)) : 0,
  };
}

/** 지금 1원을 미리 갚을 때 내는 수수료 비율 (0~1). elapsed = 시작 후 지난 달 수 */
export function feeFactor(feeRatePct: number | undefined, elapsed: number, total: number): number {
  const rate = Math.max(0, Number(feeRatePct) || 0) / 100;
  if (!rate) return 0;
  const window = Math.min(total > 0 ? total : 36, 36);
  if (window <= 0) return 0;
  return (rate * Math.max(0, window - elapsed)) / window;
}

export function prepayFee(amount: number, feeRatePct: number | undefined, elapsed: number, total: number): number {
  return Math.round(Math.max(0, amount) * feeFactor(feeRatePct, elapsed, total));
}

export type PrepayMode = 'shorten' | 'reduce';

export interface PrepayInput {
  balance: number;
  rate: number;
  method: LoanMethod;
  /** 남은 상환 횟수 */
  n: number;
  feeRate?: number;
  /** 시작 후 지난 달 수 */
  elapsed?: number;
  /** 전체 기간 (개월) */
  total?: number;
  /** 남은 회차별 금리 (변동금리). 없으면 rate */
  rates?: number[];
}

export interface PrepayResult {
  lump: number;
  extraMonthly: number;
  mode: PrepayMode;
  baseInterest: number;
  newInterest: number;
  interestSaved: number;
  baseMonths: number;
  newMonths: number;
  monthsSaved: number;
  basePayment: number;
  newPayment: number;
  fee: number;
  net: number;
  /** 수수료가 아낀 이자보다 많음 */
  feeExceeds: boolean;
  rows: ScheduleRow[];
}

/**
 * 중도상환 시뮬레이션. lump 는 다음 상환 전에 바로 갚는 돈, extraMonthly 는 매달 더 갚는 원금.
 * shorten: 월 상환액(원금균등은 원금 몫)을 그대로 두고 기간을 줄인다.
 * reduce: 기간을 그대로 두고 줄어든 원금으로 월 상환액을 다시 계산한다.
 * 매달 더 갚는 돈은 어느 쪽이든 기간을 줄인다.
 */
export function simulatePrepay(inp: PrepayInput, lump: number, extraMonthly: number, mode: PrepayMode): PrepayResult {
  const B = Math.max(0, Math.round(inp.balance));
  const n = Math.max(0, Math.floor(inp.n));
  const L = Math.min(B, Math.max(0, Math.round(lump || 0)));
  const X = Math.max(0, Math.round(extraMonthly || 0));
  const rates = inp.rates && inp.rates.length ? inp.rates : undefined;
  const base = amortize(B, inp.rate, inp.method, n, rates ? { rates } : {});
  const B2 = B - L;
  const opts: AmortizeOpts = { extraMonthly: X, ...(rates ? { rates } : {}) };
  if (mode === 'shorten') {
    opts.payment = annuityPayment(B, rates ? rates[0] : inp.rate, n);
    opts.principalPart = Math.round(B / Math.max(1, n));
  }
  const rows = amortize(B2, inp.rate, inp.method, n, opts);
  const elapsed = Math.max(0, inp.elapsed || 0);
  const total = inp.total || n + elapsed;
  let fee = prepayFee(L, inp.feeRate, elapsed, total);
  for (const r of rows) if (r.extra) fee += prepayFee(r.extra, inp.feeRate, elapsed + r.k, total);
  const baseInterest = sumInterest(base);
  const newInterest = sumInterest(rows);
  const interestSaved = baseInterest - newInterest;
  return {
    lump: L,
    extraMonthly: X,
    mode,
    baseInterest,
    newInterest,
    interestSaved,
    baseMonths: base.length,
    newMonths: rows.length,
    monthsSaved: base.length - rows.length,
    basePayment: base[0]?.payment || 0,
    newPayment: rows[0]?.payment || 0,
    fee,
    net: interestSaved - fee,
    feeExceeds: fee > interestSaved,
    rows,
  };
}

/** 12 → '1년', 27 → '2년 3개월', 5 → '5개월' */
export function fmtMonths(m: number): string {
  m = Math.max(0, Math.round(m));
  const y = Math.floor(m / 12), r = m % 12;
  if (!y) return `${r}개월`;
  return r ? `${y}년 ${r}개월` : `${y}년`;
}

// ── 여러 대출: 어느 것부터 갚을까 ──────────────────────
export interface PayoffLoan {
  id: string;
  name: string;
  balance: number;
  rate: number;
  method: LoanMethod;
  /** 남은 상환 횟수 */
  n: number;
  feeRate?: number;
  elapsed?: number;
  total?: number;
  /** 남은 회차별 금리 (변동금리). 없으면 rate */
  rates?: number[];
}

/** k번째(1부터) 회차 금리 */
const payoffRate = (l: PayoffLoan, k: number) => (l.rates && Number.isFinite(l.rates[k - 1]) ? l.rates[k - 1] : l.rate);

export interface StrategyResult {
  order: string[];
  totalInterest: number;
  totalFee: number;
  /** 모든 대출이 끝나는 달 수 (지금부터) */
  months: number;
  payoffMonth: Record<string, number>;
}

/** 미리 갚을 때 따지는 실질 금리: 금리 − 지금 수수료율 ÷ 남은 기간(년, 최소 1년) */
export function effectiveRate(l: PayoffLoan): number {
  const f = feeFactor(l.feeRate, l.elapsed || 0, l.total || l.n) * 100;
  return l.rate - f / Math.max(1, l.n / 12);
}

/**
 * 매달 extra 를 더 갚을 때의 결과. 순서대로 한 대출에 몰아 넣고,
 * 다 갚은 대출의 첫 달 상환액은 다음 대출로 넘긴다 (굴리기).
 */
export function simulatePayoff(loans: PayoffLoan[], extra: number, order: string[], rollover = true): StrategyResult {
  type S = { l: PayoffLoan; bal: number; k: number; pay: number; part: number; first: number; done: number; rate: number };
  const ss: S[] = loans.filter((l) => l.balance > 0 && l.n > 0).map((l) => {
    const rate = payoffRate(l, 1);
    const pay = annuityPayment(l.balance, rate, l.n);
    const part = Math.round(l.balance / l.n);
    const first = amortize(l.balance, l.rate, l.method, l.n, l.rates ? { rates: l.rates } : {})[0]?.payment || 0;
    return { l, bal: Math.round(l.balance), k: 0, pay, part, first, done: 0, rate };
  });
  const byId = new Map(ss.map((s) => [s.l.id, s]));
  const seq = order.map((id) => byId.get(id)).filter(Boolean) as S[];
  let totalInterest = 0, totalFee = 0, month = 0;
  const X = Math.max(0, Math.round(extra || 0));
  while (ss.some((s) => s.bal > 0) && month < 1200) {
    month++;
    for (const s of ss) {
      if (s.bal <= 0) continue;
      s.k++;
      const nr = payoffRate(s.l, s.k);
      if (nr !== s.rate) {
        if (s.l.method === '원리금균등') s.pay = repricePayment(s.bal, s.rate, nr, s.pay, Math.max(1, s.l.n - s.k + 1), X === 0 && !rollover);
        s.rate = nr;
      }
      const r = mRate(s.rate);
      const interest = Math.round(s.bal * r);
      let principal = s.l.method === '원리금균등' ? Math.max(0, s.pay - interest) : s.l.method === '원금균등' ? s.part : 0;
      if (s.k >= s.l.n) principal = s.bal;
      principal = Math.min(s.bal, principal);
      totalInterest += interest;
      s.bal -= principal;
    }
    let pool = X;
    if (rollover) for (const s of ss) if (s.done && s.done < month) pool += s.first;
    for (const s of seq) {
      if (pool <= 0) break;
      if (s.bal <= 0) continue;
      const amt = Math.min(pool, s.bal);
      totalFee += prepayFee(amt, s.l.feeRate, (s.l.elapsed || 0) + s.k, s.l.total || s.l.n);
      s.bal -= amt;
      pool -= amt;
    }
    for (const s of ss) if (s.bal <= 0 && !s.done) s.done = month;
  }
  const payoffMonth: Record<string, number> = {};
  for (const s of ss) payoffMonth[s.l.id] = s.done;
  return { order: seq.map((s) => s.l.name), totalInterest, totalFee, months: month, payoffMonth };
}

export interface StrategyCompare {
  base: StrategyResult;
  avalanche: StrategyResult;
  snowball: StrategyResult;
  /** 이자와 수수료를 합쳐 덜 내는 쪽 */
  better: 'avalanche' | 'snowball' | 'same';
}

export function compareStrategies(loans: PayoffLoan[], extra: number): StrategyCompare {
  const ids = loans.map((l) => l.id);
  const aOrder = [...loans].sort((a, b) => effectiveRate(b) - effectiveRate(a) || a.balance - b.balance).map((l) => l.id);
  const sOrder = [...loans].sort((a, b) => a.balance - b.balance || b.rate - a.rate).map((l) => l.id);
  const base = simulatePayoff(loans, 0, ids, false);
  const avalanche = simulatePayoff(loans, extra, aOrder);
  const snowball = simulatePayoff(loans, extra, sOrder);
  const ca = avalanche.totalInterest + avalanche.totalFee;
  const cs = snowball.totalInterest + snowball.totalFee;
  return { base, avalanche, snowball, better: ca < cs ? 'avalanche' : cs < ca ? 'snowball' : 'same' };
}

/** 대출을 시뮬레이션 입력으로 */
export function toPayoffLoan(loan: Loan, asOf: Date): PayoffLoan {
  const st = loanStatus(loan, asOf);
  const rates = upcomingRates(loan, asOf);
  return {
    id: loan.id, name: loan.name, balance: st.balance, rate: rates?.[0] ?? currentRate(loan, asOf), method: loan.method,
    n: st.remainingMonths, feeRate: loan.prepayFeeRate, elapsed: st.elapsedMonths, total: totalMonths(loan),
    ...(rates ? { rates } : {}),
  };
}

// ── 소득 대비 상환 비율 (참고용) ─────────────────────────
/** 고정 수입 항목의 한 달 합계 (매월 + 격주 × 26/12). ym = YYYYMM */
export function monthlyFixedIncome(entries: Entry[], ym: number): number {
  let s = 0;
  for (const e of entries || []) {
    if (e.type !== 'income') continue;
    if (e.endMonth && ym > parseInt(e.endMonth, 10)) continue;
    const a = Number(e.amount) || 0;
    if (e.repeat === '매월') s += a;
    else if (e.repeat === '격주') s += (a * 26) / 12;
  }
  return Math.round(s);
}

/** 한 달 대출 상환액 ÷ 한 달 고정 수입. 수입이 없으면 null */
export function debtRatio(monthlyDebt: number, monthlyIncome: number): number | null {
  if (!(monthlyIncome > 0)) return null;
  return monthlyDebt / monthlyIncome;
}

// ── 고정 지출과 겹치는지 ───────────────────────────────
const norm = (s: string) => String(s || '').replace(/\s+/g, '').toLowerCase();

/** 이 대출과 같은 돈으로 보이는 매월 고정 지출 (카테고리 '대출', 이름이 겹치거나 금액이 거의 같은 대출성 항목) */
export function similarFixedEntries(loan: Loan, entries: Entry[], payment: number): Entry[] {
  const ln = norm(loan.name);
  return (entries || []).filter((e) => {
    if (e.type !== 'expense' || e.repeat !== '매월') return false;
    const en = norm(e.name);
    if (e.category === '대출') return true;
    if (ln.length >= 2 && en.length >= 2 && (en.includes(ln) || ln.includes(en))) return true;
    const loanish = /대출|이자|원리금|상환|담보|전세|모기지/.test(en);
    const a = Number(e.amount) || 0;
    return loanish && payment > 0 && Math.abs(a - payment) <= payment * 0.05;
  });
}

/** 잔고 예측용: from ~ to 사이의 상환 (원금균등은 달마다 줄어든 금액) */
export function loanPaymentsBetween(loan: Loan, from: Date, to: Date): DatedRow[] {
  if (loan.inForecast === false) return [];
  const f = from.getTime(), t = to.getTime();
  return loanTimeline(loan, from).filter((r) => r.date.getTime() >= f && r.date.getTime() <= t);
}

/**
 * 이번 달 상환을 가계부에 이미 적었나 (상환일 전에 미리 낸 경우).
 * 오늘까지 이번 달 지출 중 금액이 상환액과 3% 안쪽이고, 메모에 대출 이름이나 대출 관련 말이 있으면 낸 것으로 본다.
 */
export function paidThisMonth(loan: Loan, ledger: LedgerData, asOf: Date, payment: number): boolean {
  if (!(payment > 0)) return false;
  const prefix = `${asOf.getFullYear()}-${p2(asOf.getMonth() + 1)}-`;
  const todayKey = dk(asOf);
  const ln = norm(loan.name);
  for (const [day, items] of Object.entries(ledger || {})) {
    if (!day.startsWith(prefix) || day > todayKey) continue;
    for (const it of items || []) {
      if (it.type !== 'expense') continue;
      const a = Number(it.amount) || 0;
      if (Math.abs(a - payment) > payment * 0.03) continue;
      const memo = norm(it.memo || '');
      if ((ln.length >= 2 && memo.includes(ln)) || /대출|이자|원리금|상환/.test(memo)) return true;
    }
  }
  return false;
}

// ── 금리 민감도 ─────────────────────────────────────────
export interface RateSensitivity {
  /** 지금 금리로 다음 회차 상환액 */
  basePayment: number;
  /** 금리가 delta 만큼 오를 때 다음 회차 상환액 */
  upPayment: number;
  /** 한 달 상환액 차이 */
  monthly: number;
  /** 남은 이자 차이 */
  interest: number;
}

/** 오늘부터 금리가 delta %p 오르면 (예정된 변동에도 똑같이 더한다). 남은 원금이 없으면 null */
export function rateSensitivity(loan: Loan, asOf: Date, delta = 1): RateSensitivity | null {
  const st = loanStatus(loan, asOf);
  if (!(st.balance > 0) || !st.remainingMonths) return null;
  const rates = upcomingRates(loan, asOf);
  const cur = rates?.[0] ?? currentRate(loan, asOf);
  const base = amortize(st.balance, cur, loan.method, st.remainingMonths, rates ? { rates } : {});
  const up = amortize(st.balance, cur + delta, loan.method, st.remainingMonths, rates ? { rates: rates.map((r) => r + delta) } : {});
  const basePayment = base[0]?.payment || 0;
  const upPayment = up[0]?.payment || 0;
  return { basePayment, upPayment, monthly: upPayment - basePayment, interest: sumInterest(up) - sumInterest(base) };
}

// ── 순자산: 그날의 남은 원금 ─────────────────────────────
/**
 * date 시점 남은 원금. 빌리기 전이면 0.
 * 남은 원금을 적은 날보다 앞이면 빌린 돈에서 일정대로 갚아 왔다고 추정하되, 적어 둔 남은 원금보다 작게 보지 않는다.
 */
export function loanBalanceAt(loan: Loan, date: Date): number {
  const start = parseDate(loan.startDate);
  if (start && date.getTime() < start.getTime()) return 0;
  const anchor = parseDate(loan.balanceDate);
  const recorded = Math.max(0, Math.round(Number(loan.balance) || 0));
  if (anchor && date.getTime() < anchor.getTime()) {
    if (!start) return recorded;
    const est = loanStatus({ ...loan, balance: Math.max(Number(loan.principal) || 0, recorded), balanceDate: loan.startDate }, date).balance;
    return Math.max(est, recorded);
  }
  return loanStatus(loan, date).balance;
}

/** 여러 대출의 date 시점 남은 원금 합 */
export function totalDebtAt(loans: Loan[] | null | undefined, date: Date): number {
  return (loans || []).reduce((s, l) => s + loanBalanceAt(l, date), 0);
}

// ── 상환일 알림 ─────────────────────────────────────────
export interface UpcomingLoanPayment {
  loanId: string;
  name: string;
  date: Date;
  dk: string;
  payment: number;
  /** asOf 로부터 며칠 뒤 (오늘 0) */
  daysUntil: number;
}

const dayDiff = (a: Date, b: Date) =>
  Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() - new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / 86400000);

/**
 * 오늘부터 days 일 안의 대출 상환 (날짜순). inForecast 와 상관없이 실제로 나갈 돈이다.
 * 이번 달 상환을 가계부에 미리 적었으면(paidThisMonth) 이번 달 몫은 뺀다.
 */
export function upcomingLoanPayments(loans: Loan[] | null | undefined, ledger: LedgerData | null | undefined, asOf: Date, days: number): UpcomingLoanPayment[] {
  const out: UpcomingLoanPayment[] = [];
  const from = new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate());
  const curMi = monthIdx(from);
  for (const loan of loans || []) {
    if (!loan || !loan.id) continue;
    for (const r of loanStatus(loan, from).upcoming) {
      const d = dayDiff(from, r.date);
      if (d > days) break;
      if (d < 0 || !(r.payment > 0)) continue;
      if (monthIdx(r.date) === curMi && paidThisMonth(loan, ledger || {}, from, r.payment)) continue;
      out.push({ loanId: loan.id, name: String(loan.name || '대출'), date: r.date, dk: r.dk, payment: r.payment, daysUntil: d });
    }
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime() || a.name.localeCompare(b.name));
}

/** 같은 날 상환을 묶어 알림 문구로. 예: 내일 대출 상환일이에요 / 전세대출 477,415원이 나가요 */
export function loanPaymentNote(group: UpcomingLoanPayment[], fmt: (n: number) => string): { title: string; body: string } {
  const title = '내일 대출 상환일이에요';
  if (group.length === 1) return { title, body: `${group[0].name} ${fmt(group[0].payment)}이 나가요` };
  const total = group.reduce((s, g) => s + g.payment, 0);
  const names = group.slice(0, 2).map((g) => `${g.name} ${fmt(g.payment)}`).join(', ');
  return { title, body: `${names}${group.length > 2 ? ` 외 ${group.length - 2}건` : ''}, 모두 ${fmt(total)}이 나가요` };
}

// ── 여윳돈: 갚을까, 예금에 둘까 ─────────────────────────
export interface SpareAdvice {
  /** 갚을 대상 (금리가 가장 높은 대출) */
  loanId: string;
  name: string;
  rate: number;
  /** 비교에 쓴 돈 (남은 원금을 넘지 않게) */
  amount: number;
  /** 남은 원금을 넘어 비교에서 뺀 돈 */
  leftover: number;
  /** 비교 기간 (개월): 남은 기간과 3년 중 짧은 쪽 */
  horizon: number;
  depositRate: number;
  /** 지금 갚을 때 기간 안에 아끼는 이자 */
  interestSaved: number;
  fee: number;
  /** 아끼는 이자 − 수수료 */
  prepayGain: number;
  /** 예금에 둘 때 세후 이자 (단리) */
  depositGain: number;
  /** 수수료가 없어질 때까지 예금에 두었다가 갚을 때 (수수료가 있고 기간 안에 없어질 때만) */
  wait: { months: number; gain: number } | null;
  best: 'prepay' | 'deposit' | 'wait' | 'same';
  /** 가장 나은 쪽과 그다음의 차이 */
  diff: number;
}

/** 세후 연 ratePct % 단리로 months 개월 */
export const depositInterest = (amount: number, ratePct: number, months: number): number =>
  Math.round(Math.max(0, amount) * (Math.max(0, Number(ratePct) || 0) / 100) * (Math.max(0, months) / 12));

/**
 * 목돈 lump 를 금리가 가장 높은 대출에 지금 갚을지, 세후 depositRate % 예금에 둘지 비교한다.
 * 같은 기간(남은 기간과 maxHorizon 중 짧은 쪽) 동안 아끼는 이자 − 수수료 와 예금 이자를 견준다.
 * 갚을 때는 월 상환액을 그대로 두고 기간을 줄인다고 본다. 수수료가 기간 안에 없어지면
 * 그때까지 예금에 두었다가 갚는 경우도 본다. 차이가 1만원과 이득의 1% 중 큰 값보다 작으면 'same'.
 */
export function spareCashAdvice(loans: PayoffLoan[], lump: number, depositRate: number, maxHorizon = 36): SpareAdvice | null {
  const L0 = Math.max(0, Math.round(Number(lump) || 0));
  const cand = loans.filter((l) => l.balance > 0 && l.n > 0);
  if (!L0 || !cand.length) return null;
  const t = [...cand].sort((a, b) => b.rate - a.rate || effectiveRate(b) - effectiveRate(a) || b.balance - a.balance)[0];
  const B = Math.round(t.balance);
  const n = Math.floor(t.n);
  const L = Math.min(L0, B);
  const H = Math.max(1, Math.min(n, maxHorizon));
  const rates = t.rates && t.rates.length ? t.rates : undefined;
  const elapsed = Math.max(0, t.elapsed || 0);
  const total = t.total || n + elapsed;
  const sumTo = (rows: ScheduleRow[], from: number, to: number) => rows.slice(from, to).reduce((s, r) => s + r.interest, 0);
  const base = amortize(B, t.rate, t.method, n, rates ? { rates } : {});

  // 지금 갚기 (기간 단축)
  const sim = simulatePrepay({ balance: B, rate: t.rate, method: t.method, n, feeRate: t.feeRate, elapsed, total, rates }, L, 0, 'shorten');
  const interestSaved = sumTo(base, 0, H) - sumTo(sim.rows, 0, H);
  const fee = sim.fee;
  const prepayGain = interestSaved - fee;
  const depositGain = depositInterest(L, depositRate, H);

  // 수수료가 없어질 때까지 예금에 두었다가 갚기
  let wait: SpareAdvice['wait'] = null;
  if (fee > 0) {
    const window = Math.min(total > 0 ? total : 36, 36);
    const W = Math.ceil(window - elapsed);
    const balW = W >= 1 ? base[W - 1]?.remaining ?? 0 : 0;
    if (W >= 1 && W < H && balW >= L) {
      const rW = rates ? rates[W] ?? t.rate : t.rate;
      const later = amortize(balW - L, rW, t.method, n - W, {
        payment: base[W]?.payment ?? annuityPayment(balW, rW, n - W),
        principalPart: Math.round(B / Math.max(1, n)),
        ...(rates ? { rates: rates.slice(W) } : {}),
      });
      const saved = sumTo(base, W, H) - sumTo(later, 0, H - W);
      wait = { months: W, gain: depositInterest(L, depositRate, W) + saved };
    }
  }

  const ranked: [SpareAdvice['best'], number][] = [['prepay', prepayGain], ['deposit', depositGain]];
  if (wait) ranked.push(['wait', wait.gain]);
  ranked.sort((a, b) => b[1] - a[1]);
  const diff = ranked[0][1] - ranked[1][1];
  const tol = Math.max(10000, Math.round(Math.max(Math.abs(prepayGain), depositGain) * 0.01));
  return {
    loanId: t.id, name: t.name, rate: t.rate, amount: L, leftover: L0 - L, horizon: H,
    depositRate: Math.max(0, Number(depositRate) || 0),
    interestSaved, fee, prepayGain, depositGain, wait, best: diff < tol ? 'same' : ranked[0][0], diff,
  };
}

// ── 저장 데이터 정리 ─────────────────────────────────────
/** 예전에 저장된 대출 하나를 정리한다. 객체가 아니거나 id 가 없으면 null */
export function normalizeLoan(raw: unknown): Loan | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) return null;
  const num = (v: unknown) => {
    const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    return Number.isFinite(x) ? x : 0;
  };
  const loan = { ...o } as unknown as Loan;
  loan.name = typeof o.name === 'string' ? o.name : String(o.name ?? '');
  loan.principal = num(o.principal);
  loan.balance = num(o.balance);
  loan.rate = num(o.rate);
  if (!LOAN_METHODS.includes(o.method as LoanMethod)) loan.method = '원리금균등';
  const rc = normalizeRateChanges(o.rateChanges);
  if (rc) loan.rateChanges = rc;
  else delete loan.rateChanges;
  if ('inForecast' in o && o.inForecast !== false) delete loan.inForecast;
  return loan;
}

/** 대출 목록 정리: 배열이 아니면 빈 목록, 못 쓰는 항목은 뺀다 */
export function normalizeLoans(v: unknown): Loan[] {
  if (!Array.isArray(v)) return [];
  return v.map(normalizeLoan).filter((l): l is Loan => !!l);
}
