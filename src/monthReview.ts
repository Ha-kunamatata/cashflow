// ════════════════════════════════════════════════════════
// monthReview.ts — 한 달 결산 (순수 함수). 돈, 몸, 머리를 한 장에 담는다.
// ════════════════════════════════════════════════════════
import type { LedgerData } from './types';
import type { HealthForReview } from './yearReview';
import type { GrowthData } from './growth/model';
import { e1rm } from './health/lifts';

export interface MonthMoney {
  income: number;
  expense: number;
  savingsRate: number | null;
  /** 지난달 대비 지출 변화 비율 (-0.12 = 12% 덜 씀). 지난달 기록이 없으면 null */
  expenseChange: number | null;
  topCat: { category: string; amount: number; share: number } | null;
  recordDays: number;
}

export interface MonthReview {
  year: number;
  /** 0..11 */
  month: number;
  money: MonthMoney | null;
  health: {
    workoutDays: number;
    weightStart: number | null;
    weightEnd: number | null;
    weightDays: number;
    sleepAvg: number | null;
    /** 근력 운동을 기록한 날 */
    liftDays: number;
    /** 이번 달 들어 올린 무게 합계 (kg × 횟수) */
    liftVolume: number;
    /** 추정 1RM 최고 기록을 넘은 종목 (전에 기록이 있던 종목만) */
    prMoves: string[];
  } | null;
  growth: {
    minutes: number;
    studyDays: number;
    booksDone: number;
    /** 이번 달 복습한 카드 수 (채점 횟수) */
    reviews: number;
    /** 복습에서 기억한 비율 (애매, 알아 / 전체). 10번 미만이면 null */
    recall: number | null;
    /** 이번 달 모의고사 점수가 있는 시험 목표 하나 (최근 것) */
    exam: { name: string; score: number; max: number; change: number | null } | null;
  } | null;
}

/** 결산에 쓰는 근력 세트 (건강 기록의 lifts와 같은 모양) */
type LiftLite = { move: string; kg: number; reps: number };

/** 돈 쪽 숫자는 앱의 월 결산(getMonthCashflow)과 같은 값을 받아 쓴다 */
export interface CashflowLite {
  income: number;
  expense: number;
  savingsRate: number | null;
  catTotals: Record<string, number>;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function monthDays(year: number, month: number): string[] {
  const n = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: n }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`);
}

/** 첫날부터 끝날까지 (둘 다 포함) 날짜 목록 */
export function rangeDays(first: string, last: string): string[] {
  const out: string[] = [];
  const [y, m, d] = first.split('-').map(Number);
  for (let i = 0; ; i++) {
    const t = new Date(y, m - 1, d + i);
    const k = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
    if (k > last) break;
    out.push(k);
  }
  return out;
}

/** 기간 결산: 돈, 몸, 머리. 달이든 주든 날짜 범위만 주면 된다 */
export type PeriodReview = Pick<MonthReview, 'money' | 'health' | 'growth'> & { first: string; last: string };

export function buildMonthReview(
  year: number,
  month: number,
  cf: CashflowLite | null,
  prevCf: CashflowLite | null,
  ledger: LedgerData | null,
  health: HealthForReview | null,
  growth: GrowthData | null,
): MonthReview {
  const days = monthDays(year, month);
  const { money, health: h, growth: g } = buildPeriodReview(days[0], days[days.length - 1], cf, prevCf, ledger, health, growth);
  return { year, month, money, health: h, growth: g };
}

export function buildPeriodReview(
  first: string,
  last: string,
  cf: CashflowLite | null,
  prevCf: CashflowLite | null,
  ledger: LedgerData | null,
  health: HealthForReview | null,
  growth: GrowthData | null,
): PeriodReview {
  const days = rangeDays(first, last);

  let money: MonthMoney | null = null;
  if (cf && (cf.income > 0 || cf.expense > 0)) {
    const cats = Object.entries(cf.catTotals || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const catSum = cats.reduce((s, [, v]) => s + v, 0);
    const recordDays = days.filter((d) => (ledger?.[d] || []).length > 0).length;
    money = {
      income: cf.income,
      expense: cf.expense,
      savingsRate: cf.savingsRate,
      expenseChange: prevCf && prevCf.expense > 0 ? (cf.expense - prevCf.expense) / prevCf.expense : null,
      topCat: cats[0] && catSum > 0 ? { category: cats[0][0], amount: cats[0][1], share: cats[0][1] / catSum } : null,
      recordDays,
    };
  }

  let healthOut: MonthReview['health'] = null;
  if (health) {
    let workoutDays = 0, sleepSum = 0, sleepN = 0, liftDays = 0, liftVolume = 0;
    const wDates: string[] = [];
    const lifts = health.lifts || {};
    for (const d of days) {
      const ls = lifts[d] || [];
      if (ls.length) {
        liftDays++;
        for (const x of ls) liftVolume += (x.kg || 0) * (x.reps || 0);
      }
      if (ls.length || Object.values(health.logs?.[d] || {}).some((l) => l?.done)) workoutDays++;
      if (typeof health.weights?.[d] === 'number') wDates.push(d);
      const sl = health.sleep?.[d];
      if (typeof sl === 'number' && sl > 0) { sleepSum += sl; sleepN++; }
    }
    if (workoutDays || wDates.length || sleepN) {
      healthOut = {
        workoutDays,
        weightStart: wDates.length ? health.weights[wDates[0]] : null,
        weightEnd: wDates.length ? health.weights[wDates[wDates.length - 1]] : null,
        weightDays: wDates.length,
        sleepAvg: sleepN ? sleepSum / sleepN : null,
        liftDays,
        liftVolume: Math.round(liftVolume),
        prMoves: prMovesIn(lifts, first, last),
      };
    }
  }

  let growthOut: MonthReview['growth'] = null;
  if (growth) {
    let minutes = 0, studyDays = 0;
    for (const d of days) {
      const m = (growth.sessions?.[d] || []).reduce((s, x) => s + (x.minutes || 0), 0);
      minutes += m;
      if (m > 0) studyDays++;
    }
    const booksDone = (growth.books || []).filter((b) => b.status === 'done' && b.finishedOn && b.finishedOn >= first && b.finishedOn <= last).length;
    let reviews = 0, kept = 0;
    // 복습 기록(reviewLog)이 있으면 그걸, 없으면 카드마다 남은 최근 채점을 센다
    const logs = growth.reviewLog?.length ? growth.reviewLog : (growth.cards || []).flatMap((c) => c.history || []);
    for (const l of logs) {
      if (l.d >= first && l.d <= last) { reviews++; if (l.g !== 'a') kept++; }
    }
    const exam = examIn(growth, first, last);
    if (minutes || booksDone || reviews || exam) {
      growthOut = { minutes, studyDays, booksDone, reviews, recall: reviews >= 10 ? kept / reviews : null, exam };
    }
  }

  return { first, last, money, health: healthOut, growth: growthOut };
}

/** 기간 안의 추정 1RM이 그 전 최고보다 높은 종목 */
function prMovesIn(lifts: Record<string, LiftLite[]>, first: string, last: string): string[] {
  const before = new Map<string, number>(), during = new Map<string, number>();
  for (const [d, ls] of Object.entries(lifts)) {
    if (d > last) continue;
    const into = d < first ? before : during;
    for (const x of ls || []) {
      const v = e1rm(x.kg, x.reps);
      if (v == null || !x.move) continue;
      into.set(x.move, Math.max(into.get(x.move) || 0, v));
    }
  }
  return [...during].filter(([m, v]) => before.has(m) && v > before.get(m)! + 1e-9).map(([m]) => m);
}

/** 이달 점수를 남긴 시험 목표 중 가장 최근 것. 변화는 그 전 마지막 점수와 비교 (만점 기준) */
function examIn(g: GrowthData, first: string, last: string): NonNullable<MonthReview['growth']>['exam'] {
  let best: { name: string; score: number; max: number; change: number | null; date: string } | null = null;
  for (const x of g.goals || []) {
    const list = (x.scores || []).slice().sort((p, q) => (p.date < q.date ? -1 : p.date > q.date ? 1 : 0));
    const inMonth = list.filter((s) => s.date >= first && s.date <= last);
    if (!inMonth.length) continue;
    const M = x.maxScore || 100;
    const sc = (s: (typeof list)[number]) => (s.max && s.max !== M ? (s.score / s.max) * M : s.score);
    const end = inMonth[inMonth.length - 1];
    const prior = list.filter((s) => s.date < first);
    const base = prior.length ? prior[prior.length - 1] : inMonth.length >= 2 ? inMonth[0] : null;
    if (!best || end.date > best.date) {
      best = { name: x.name, score: Math.round(sc(end) * 10) / 10, max: M, change: base ? Math.round((sc(end) - sc(base)) * 10) / 10 : null, date: end.date };
    }
  }
  if (!best) return null;
  const { date: _d, ...rest } = best;
  void _d;
  return rest;
}

export interface ShareTile {
  /** 어느 공간 기록인지: 智 성장, 金 자금, 體 건강 */
  mark: '智' | '金' | '體';
  label: string;
  value: string;
  sub: string;
}

const kg = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const hm = (min: number) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`;
};

/** 공유 이미지에 넣을 칸. showAmounts가 false면 돈 액수 대신 비율만 쓴다.
 *  칸은 8개까지라, 넘치면 공간마다 중요한 것부터 고르게 돌아가며 뽑는다. */
export function monthTiles(r: MonthReview, showAmounts: boolean, fmt: (n: number) => string): ShareTile[] {
  const money: ShareTile[] = [], growth: ShareTile[] = [], health: ShareTile[] = [];
  const m = r.money;
  if (m) {
    if (m.savingsRate != null) {
      money.push({ mark: '金', label: '저축률', value: `${m.savingsRate}%`, sub: showAmounts ? `${fmt(Math.max(0, m.income - m.expense))} 남김` : '수입 대비' });
    }
    if (showAmounts) money.push({ mark: '金', label: '쓴 돈', value: fmt(m.expense), sub: m.expenseChange == null ? '고정 지출 포함' : changeText(m.expenseChange) });
    else if (m.expenseChange != null) money.push({ mark: '金', label: '지출', value: changeShort(m.expenseChange), sub: '지난달과 비교' });
    if (m.topCat) money.push({ mark: '金', label: '가장 많이 쓴 곳', value: m.topCat.category, sub: showAmounts ? `${Math.round(m.topCat.share * 100)}%, ${fmt(m.topCat.amount)}` : `가계부의 ${Math.round(m.topCat.share * 100)}%` });
    if (m.recordDays) money.push({ mark: '金', label: '가계부 쓴 날', value: `${m.recordDays}일`, sub: '꾸준함도 실력' });
  }
  const g = r.growth;
  if (g) {
    if (g.minutes) growth.push({ mark: '智', label: '공부한 시간', value: hm(g.minutes), sub: `${g.studyDays}일 공부` });
    if (g.exam) {
      const c = g.exam.change;
      const sub = c == null || c === 0 ? `${g.exam.max}점 만점` : c > 0 ? `${num(c)}점 올랐어요` : `${num(-c)}점 내렸어요`;
      growth.push({ mark: '智', label: '모의고사', value: `${num(g.exam.score)}점`, sub });
    }
    if (g.booksDone) growth.push({ mark: '智', label: '다 읽은 책', value: `${g.booksDone}권`, sub: '이번 달' });
    if (g.reviews) growth.push({ mark: '智', label: '복습한 카드', value: `${g.reviews}장`, sub: g.recall != null ? `${Math.round(g.recall * 100)}% 기억` : '간격 반복' });
  }
  const h = r.health;
  if (h) {
    if (h.workoutDays) health.push({ mark: '體', label: '운동한 날', value: `${h.workoutDays}일`, sub: `한 달 ${monthDays(r.year, r.month).length}일 중` });
    if (h.prMoves?.length) health.push({ mark: '體', label: '최고 기록', value: `${h.prMoves.length}종목`, sub: h.prMoves.slice(0, 2).join(', ') + (h.prMoves.length > 2 ? ' 등' : '') });
    if (h.weightStart != null && h.weightEnd != null && h.weightDays >= 2) {
      const d = h.weightEnd - h.weightStart;
      health.push({ mark: '體', label: '체중 변화', value: `${d >= 0.05 ? '+' : d <= -0.05 ? '\u2212' : ''}${kg(Math.abs(d))}kg`, sub: `${h.weightDays}번 기록` });
    }
    if (h.sleepAvg != null) health.push({ mark: '體', label: '평균 수면', value: `${h.sleepAvg.toFixed(1)}시간`, sub: '하룻밤 기준' });
    if (h.liftVolume) health.push({ mark: '體', label: '들어 올린 무게', value: tons(h.liftVolume), sub: `근력 운동 ${h.liftDays}일` });
  }
  // 공간마다 몇 칸씩 쓸지 돌아가며 정한다
  const lists = [money, growth, health];
  const take = [0, 0, 0];
  for (let left = 8, moved = true; left > 0 && moved;) {
    moved = false;
    for (let i = 0; i < 3 && left > 0; i++) if (take[i] < lists[i].length) { take[i]++; left--; moved = true; }
  }
  return lists.flatMap((l, i) => l.slice(0, take[i]));
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const tons = (v: number) => (v >= 1000 ? `${(Math.round(v / 100) / 10).toFixed(1)}톤` : `${Math.round(v)}kg`);

function changeShort(c: number): string {
  const p = Math.round(Math.abs(c) * 100);
  if (p === 0) return '지난달만큼';
  return c < 0 ? `${p}% 덜 씀` : `${p}% 더 씀`;
}

function changeText(c: number): string {
  const p = Math.round(Math.abs(c) * 100);
  if (p === 0) return '지난달과 비슷해요';
  return c < 0 ? `지난달보다 ${p}% 덜 썼어요` : `지난달보다 ${p}% 더 썼어요`;
}
