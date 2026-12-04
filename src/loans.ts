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
}

/** 남은 원금 balance 를 n번에 나눠 갚는 일정. 더 갚으면 그만큼 일찍 끝난다 */
export function amortize(balance: number, annualRate: number, method: LoanMethod, n: number, opts: AmortizeOpts = {}): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  let bal = Math.max(0, Math.round(Number(balance) || 0));
  n = Math.max(0, Math.floor(n));
  if (!bal || !n) return rows;
  const r = mRate(annualRate);
  const pay = opts.payment ?? annuityPayment(bal, annualRate, n);
  const part = opts.principalPart ?? Math.round(bal / n);
  const extraM = Math.max(0, Math.round(opts.extraMonthly || 0));
  for (let k = 1; k <= n && bal > 0; k++) {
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

/** 남은 원금을 적은 날부터의 상환 일정 (날짜 붙임). 더 갚기 옵션을 줄 수 있다 */
export function loanTimeline(loan: Loan, asOf: Date, opts: AmortizeOpts = {}): DatedRow[] {
  const anchor = parseDate(loan.balanceDate) || asOf;
  const dates = payDatesAfter(loan, anchor);
  const rows = amortize(loan.balance, loan.rate, loan.method, dates.length, opts);
  return rows.map((r, i) => ({ ...r, date: dates[i], dk: dk(dates[i]) }));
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
  const base = amortize(B, inp.rate, inp.method, n);
  const B2 = B - L;
  const opts: AmortizeOpts = { extraMonthly: X };
  if (mode === 'shorten') {
    opts.payment = annuityPayment(B, inp.rate, n);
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
}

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
  type S = { l: PayoffLoan; bal: number; k: number; pay: number; part: number; first: number; done: number };
  const ss: S[] = loans.filter((l) => l.balance > 0 && l.n > 0).map((l) => {
    const pay = annuityPayment(l.balance, l.rate, l.n);
    const part = Math.round(l.balance / l.n);
    const first = amortize(l.balance, l.rate, l.method, l.n)[0]?.payment || 0;
    return { l, bal: Math.round(l.balance), k: 0, pay, part, first, done: 0 };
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
      const r = mRate(s.l.rate);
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
  return {
    id: loan.id, name: loan.name, balance: st.balance, rate: Number(loan.rate) || 0, method: loan.method,
    n: st.remainingMonths, feeRate: loan.prepayFeeRate, elapsed: st.elapsedMonths, total: totalMonths(loan),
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
