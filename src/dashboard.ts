// ════════════════════════════════════════════════════════
// dashboard.ts — 잘살자 홈(허브)의 지금체(智金體) 계산 (순수 함수, 테스트 대상)
//  · 오늘 할 일: 세 공간에서 지금 챙길 일을 모아 급한 순으로 몇 줄만
//  · 공간 문: 공간마다 숫자 하나, 작은 추이, 한두 줄 설명. 누르면 그 공간의 오늘로 들어간다
//  화면 그리기와 이동은 hubPage.ts가 맡는다.
// ════════════════════════════════════════════════════════
import * as D from './health/date';
import * as GA from './growth/analytics';
import * as C from './growth/cards';
import { examPace } from './growth/pace';
import type { GrowthData } from './growth/model';
import * as HA from './health/analytics';
import type { HealthData } from './health/model';
import type { CardBill } from './cardBills';
import type { UpcomingLoanPayment } from './loans';
import type { PaceAlert } from './insights';
import { fmtShort } from './utils';

export type SpaceKey = 'growth' | 'money' | 'health';

/** 줄이나 카드를 눌렀을 때 갈 곳 (hubPage.ts가 실제 이동으로 바꾼다) */
export type DashAction =
  | 'g:review' | 'g:today' | 'g:goals'
  | 'h:today' | 'h:exercise' | 'h:weight'
  | 'm:home' | 'm:loans' | 'm:forecast' | 'm:budget';

export interface Todo {
  id: string;
  space: SpaceKey;
  /** 클수록 위에 */
  priority: number;
  title: string;
  sub?: string;
  tone?: 'warn' | 'danger';
  action: DashAction;
}

/** 우선순위: 돈이 빠져나가는 날짜가 정해진 일 > 그날 끝내야 하는 일 > 미뤄도 되는 일 */
export const PRIORITY = {
  loanSoon: 95, // 오늘, 내일 대출 상환
  cardSoon: 94, // 오늘, 내일 카드 결제
  fixedTomorrow: 85, // 내일 큰 고정 지출
  review: 80, // 복습 카드
  examBehind: 75, // 시험 준비가 밀림
  exercise: 72, // 오늘 운동
  loanLater: 70, // 2~3일 뒤 대출 상환
  plans: 65, // 오늘 할 공부
  budgetPace: 55, // 예산 페이스
  weight: 40, // 체중 기록
} as const;

/** 내일 이만큼 넘게 나가는 고정 지출만 알린다 */
export const BIG_FIXED = 100_000;
export const MAX_TODOS = 5;

const whenText = (n: number) => (n <= 0 ? '오늘' : n === 1 ? '내일' : `${n}일 뒤`);
const money = (n: number, hidden: boolean) => (hidden ? '' : fmtShort(n));
/** 받침에 맞춰 이/가 */
export function iGa(w: string): string {
  const c = w.trim().slice(-1).charCodeAt(0);
  const has = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : /[0-9lmnrLMNR]$/.test(w.trim());
  return `${w}${has ? '이' : '가'}`;
}

// ───────── 오늘 할 일: 성장 ─────────

export function growthTodos(g: GrowthData, today: string): Todo[] {
  const out: Todo[] = [];
  // 복습: 새 카드 하루 한도를 지킨 오늘 몫
  const queue = C.reviewQueue(g, today);
  if (queue.length) {
    const overdue = queue.filter((c) => c.due < today).length;
    const min = Math.max(1, Math.round((queue.length * 8) / 60));
    out.push({
      id: 'g-review', space: 'growth', priority: PRIORITY.review, action: 'g:review',
      title: `복습 카드 ${queue.length}장이 기다려요`,
      sub: overdue ? `밀린 카드 ${overdue}장 포함, 약 ${min}분` : `약 ${min}분이면 끝나요`,
    });
  }
  // 시험 준비 페이스가 밀린 목표 (시험일이 가까운 것 하나)
  const exams = g.goals
    .filter((x) => x.status === 'active' && x.kind === 'exam' && x.date && x.date > today)
    .sort((a, b) => (a.date! < b.date! ? -1 : 1));
  for (const x of exams) {
    const p = examPace(g, x, today);
    if (!p || p.status !== 'behind' || p.weekTargetMin == null) continue;
    const left = Math.max(0, p.weekTargetMin - p.weekMin);
    out.push({
      id: `g-exam-${x.id}`, space: 'growth', priority: PRIORITY.examBehind, action: 'g:goals', tone: 'warn',
      title: `${x.name} 준비가 밀리고 있어요`,
      sub: `D-${p.daysLeft}, 이번 주 목표까지 ${GA.fmtMin(left)} 남았어요`,
    });
    break;
  }
  // 오늘 할 공부 (반복 할 일 포함)
  const left = GA.todayPlans(g, today).filter((x) => !x.done);
  if (left.length) {
    out.push({
      id: 'g-plans', space: 'growth', priority: PRIORITY.plans, action: 'g:today',
      title: `오늘 할 공부 ${left.length}개가 남았어요`,
      sub: left.length > 1 ? `${left[0].text} 외 ${left.length - 1}개` : left[0].text,
    });
  }
  return out;
}

// ───────── 오늘 할 일: 건강 ─────────

/** 오늘 진행 중인 근력 루틴 (기기에 저장된 진행 상태로 계산해 넘겨 준다) */
export interface RunInfo { name: string; done: number; total: number }

export function healthTodos(h: HealthData, today: string, run: RunInfo | null = null): Todo[] {
  const out: Todo[] = [];
  if (run && run.total > 0 && run.done < run.total) {
    out.push({
      id: 'h-run', space: 'health', priority: PRIORITY.exercise, action: 'h:exercise',
      title: `${run.name} 루틴을 마저 해요`,
      sub: `${run.total}세트 중 ${run.done}세트 했어요`,
    });
  }
  const todo = HA.scheduledFor(h, today).filter((e) => !h.logs[today]?.[e.id]?.done);
  if (todo.length) {
    out.push({
      id: 'h-exercise', space: 'health', priority: PRIORITY.exercise - 1, action: 'h:today',
      title: `오늘 운동 ${todo.length}개가 남았어요`,
      sub: todo.slice(0, 2).map((e) => e.name).join(', ') + (todo.length > 2 ? ` 외 ${todo.length - 2}개` : ''),
    });
  }
  // 체중: 최근 2주 안에 잰 적이 있는 사람에게만 (안 재는 사람을 조르지 않는다)
  if (h.weights[today] == null) {
    const recent = Object.keys(h.weights).some((d) => d < today && d >= D.add(today, -14));
    if (recent) {
      const streak = HA.weighStreak(h, today);
      out.push({
        id: 'h-weight', space: 'health', priority: PRIORITY.weight, action: 'h:weight',
        title: '오늘 체중을 아직 안 적었어요',
        sub: streak >= 2 ? `${streak}일째 이어 온 기록을 지켜요` : '같은 시간에 재면 추세가 정확해요',
      });
    }
  }
  return out;
}

// ───────── 오늘 할 일: 자금 ─────────

export interface MoneyTodoInput {
  /** 3일 안의 대출 상환 (upcomingLoanPayments) */
  loans: UpcomingLoanPayment[];
  /** 가까운 카드 결제 (upcomingCardBills) */
  bills: CardBill[];
  /** 내일 나가는 고정 지출 (카드값, 대출 제외) */
  tomorrow: { name: string; amt: number }[];
  /** 내일 저녁 예상 잔고 */
  tomorrowBalance: number | null;
  dangerLine: number;
  /** 평소보다 빨리 쓰는 카테고리 (paceAlerts) */
  pace: PaceAlert[];
  /** 잔고 숨기기: 금액을 감춘다 */
  hidden: boolean;
}

export function moneyTodos(m: MoneyTodoInput): Todo[] {
  const out: Todo[] = [];
  // 대출: 가장 가까운 날 하나로 묶는다
  const loans = m.loans.filter((u) => u.daysUntil >= 0 && u.daysUntil <= 3);
  if (loans.length) {
    const first = loans[0];
    const same = loans.filter((u) => u.dk === first.dk);
    const total = same.reduce((s, u) => s + u.payment, 0);
    const who = same.length > 1 ? `대출 ${same.length}건` : first.name;
    const amt = money(total, m.hidden);
    out.push({
      id: 'm-loan', space: 'money', action: 'm:loans',
      priority: first.daysUntil <= 1 ? PRIORITY.loanSoon : PRIORITY.loanLater,
      title: `${whenText(first.daysUntil)} ${who} 상환일이에요`,
      sub: amt ? `${amt}이 나가요` : '나갈 돈이 통장에 있는지 확인해요',
    });
  }
  // 카드: 오늘, 내일 결제
  const bills = m.bills.filter((b) => b.daysUntil <= 1);
  if (bills.length) {
    const first = bills[0];
    const same = bills.filter((b) => b.daysUntil === first.daysUntil);
    const total = same.reduce((s, b) => s + b.amt, 0);
    const short = Math.min(...same.map((b) => b.balanceAfter)) < Math.max(0, m.dangerLine || 0);
    const who = same.length > 1 ? `카드 ${same.length}장` : first.name;
    const amt = money(total, m.hidden);
    const approx = same.some((b) => b.estimate) ? '약 ' : '';
    out.push({
      id: 'm-card', space: 'money', action: 'm:forecast', tone: short ? 'danger' : undefined,
      priority: PRIORITY.cardSoon + (short ? 3 : 0),
      title: `${whenText(first.daysUntil)} ${who} 결제일이에요`,
      sub: short
        ? `${amt ? `${approx}${amt}, ` : ''}잔고가 빠듯해요`
        : amt ? `${approx}${amt}이 빠져나가요` : '빠져나갈 돈을 확인해요',
    });
  }
  // 내일 큰 고정 지출
  const big = m.tomorrow.filter((e) => e.amt >= BIG_FIXED).sort((a, b) => b.amt - a.amt);
  if (big.length) {
    const total = big.reduce((s, e) => s + e.amt, 0);
    const short = m.tomorrowBalance != null && m.tomorrowBalance < Math.max(0, m.dangerLine || 0);
    const amt = money(total, m.hidden);
    out.push({
      id: 'm-fixed', space: 'money', action: 'm:forecast', tone: short ? 'danger' : undefined,
      priority: PRIORITY.fixedTomorrow + (short ? 3 : 0),
      title: big.length > 1 ? `내일 ${big[0].name} 외 ${big.length - 1}건이 나가요` : `내일 ${iGa(big[0].name)} 나가요`,
      sub: short ? '잔고가 빠듯해요, 미리 채워 두세요' : amt ? `모두 ${amt}이에요` : '고정 지출이 빠져나가는 날이에요',
    });
  }
  // 예산 페이스: 가장 많이 앞선 카테고리 하나
  if (m.pace.length) {
    const a = m.pace[0];
    const r = Math.round(a.ratio * 10) / 10;
    out.push({
      id: 'm-pace', space: 'money', action: 'm:budget', tone: 'warn', priority: PRIORITY.budgetPace,
      title: `${a.category}${m.pace.length > 1 ? ` 외 ${m.pace.length - 1}개` : ''} 지출이 평소보다 빨라요`,
      sub: a.usual > 0 && Number.isFinite(r) ? `평소 이맘때의 ${r}배예요` : '평소엔 이맘때 거의 안 쓰던 곳이에요',
    });
  }
  return out;
}

// ───────── 고르기 ─────────

/** 급한 순으로 max줄. 같은 우선순위면 넣은 순서(성장, 자금, 건강 등 부른 순서) */
export function pickTodos(all: Todo[], max = MAX_TODOS): { rows: Todo[]; more: number } {
  const sorted = all.map((t, i) => ({ t, i })).sort((a, b) => b.t.priority - a.t.priority || a.i - b.i).map((x) => x.t);
  return { rows: sorted.slice(0, max), more: Math.max(0, sorted.length - max) };
}

/** 남은 일이 없을 때 한 줄. 오늘 뭔가 했으면 칭찬, 아니면 차분하게 */
export function doneState(didSomething: boolean): { title: string; sub: string } {
  return didSomething
    ? { title: '오늘 챙길 일을 다 했어요', sub: '새로 생기면 여기에 알려 드릴게요' }
    : { title: '지금 급한 일은 없어요', sub: '여유 있는 하루 보내세요' };
}

// ───────── 공간 카드 ─────────

export interface SpaceCard {
  space: SpaceKey;
  /** 'data'는 숫자 카드, 'empty'는 시작 안내 */
  state: 'data' | 'empty';
  label: string;
  value: string;
  unit: string;
  sub: string;
  /** 두 번째 사실 한 줄 (오늘 기준). 없으면 빈 문자열 */
  fact: string;
  tone?: 'good' | 'warn';
  /** 작은 추이 (오래된 것부터). 값이 2개 미만이면 그리지 않는다 */
  spark: number[];
  sparkKind: 'line' | 'bar';
  action: DashAction;
}

const empty = (space: SpaceKey, label: string, sub: string, action: DashAction): SpaceCard =>
  ({ space, state: 'empty', label, value: '', unit: '', sub, fact: '', spark: [], sparkKind: 'line', action });

/** 분 → 큰 숫자와 단위 (카드가 좁아 한 단위로만) */
export function minParts(min: number): { value: string; unit: string } {
  const m = Math.round(min);
  if (m < 60) return { value: String(m), unit: '분' };
  const h = Math.round((m / 60) * 10) / 10;
  return { value: String(h), unit: '시간' };
}

function minDiffText(diff: number): string {
  const a = Math.abs(Math.round(diff));
  if (a < 5) return '지난주와 비슷해요';
  return `지난주보다 ${GA.fmtMin(a)} ${diff > 0 ? '더' : '덜'}`;
}

/** 智 두 번째 줄: 가장 가까운 시험 D-day, 없으면 오늘 공부한 시간 */
export function growthFact(g: GrowthData, today: string): string {
  const exam = g.goals
    .filter((x) => x.status === 'active' && x.kind === 'exam' && x.date && x.date >= today)
    .sort((a, b) => (a.date! < b.date! ? -1 : 1))[0];
  if (exam) {
    const n = D.diff(today, exam.date!);
    return `${exam.name} ${n === 0 ? 'D-day' : `D-${n}`}`;
  }
  const min = GA.minutesOn(g, today);
  return min > 0 ? `오늘 ${GA.fmtMin(min)} 했어요` : '';
}

/** 智: 이번 주(월요일부터 오늘까지) 공부 시간, 지난주 같은 기간과 비교 */
export function growthCard(g: GrowthData, today: string): SpaceCard {
  const has = g.subjects.length > 0 || Object.keys(g.sessions).length > 0 || g.goals.length > 0 || g.books.length > 0 || g.cards.length > 0;
  if (!has) return empty('growth', '성장', '공부를 적어 봐요', 'g:today');
  const ws = D.weekStart(today);
  const elapsed = D.diff(ws, today);
  const week = GA.minutesBetween(g, ws, today);
  const prevStart = D.add(ws, -7);
  const prev = GA.minutesBetween(g, prevStart, D.add(prevStart, elapsed));
  const spark = D.range(D.add(today, -13), today).map((d) => GA.minutesOn(g, d));
  const { value, unit } = minParts(week);
  return {
    space: 'growth', state: 'data', label: '이번 주 공부', value, unit,
    sub: week === 0 && prev === 0 ? '이번 주 첫 공부를 해 봐요' : minDiffText(week - prev),
    fact: growthFact(g, today),
    tone: week - prev >= 5 ? 'good' : undefined,
    spark, sparkKind: 'bar', action: 'g:today',
  };
}

/** 體 두 번째 줄: 오늘 예정 운동 진행, 없으면 오늘 마신 물 */
export function healthFact(h: HealthData, today: string): string {
  const list = HA.scheduledFor(h, today);
  if (list.length) {
    const done = list.filter((e) => h.logs[today]?.[e.id]?.done).length;
    return done === list.length ? '오늘 운동을 다 했어요' : `오늘 운동 ${done}/${list.length}개 했어요`;
  }
  const sets = (h.lifts?.[today] || []).length;
  if (sets) return `오늘 근력 ${sets}세트 했어요`;
  const water = h.water[today] || 0;
  return water > 0 ? `오늘 물 ${water}잔 마셨어요` : '';
}

/** 體: 체중 7일 평균 (최근 일주일 기록이 없으면 이번 주 운동한 날) */
export function healthCard(h: HealthData, today: string): SpaceCard {
  const hasWorkout = h.exercises.length > 0 || Object.keys(h.lifts || {}).length > 0 || Object.keys(h.logs).length > 0;
  const series = HA.weightSeries(h).filter((p) => p.date <= today);
  if (!series.length && !hasWorkout) return empty('health', '건강', '체중을 적어 봐요', 'h:today');
  const avg = (a: { w: number }[]) => (a.length ? a.reduce((s, p) => s + p.w, 0) / a.length : null);
  const last7 = series.filter((p) => p.date > D.add(today, -7));
  if (last7.length) {
    const cur = avg(last7)!;
    const before = avg(series.filter((p) => p.date > D.add(today, -14) && p.date <= D.add(today, -7)));
    const diff = before == null ? null : Math.round((cur - before) * 10) / 10;
    const spark = series.filter((p) => p.date > D.add(today, -30)).map((p) => p.w);
    return {
      space: 'health', state: 'data', label: '체중 7일 평균', value: cur.toFixed(1), unit: 'kg',
      sub: diff == null ? `최근 7일 ${last7.length}번 쟀어요` : diff === 0 ? '지난주와 같아요' : `지난주보다 ${diff > 0 ? '+' : '−'}${Math.abs(diff).toFixed(1)}kg`,
      fact: healthFact(h, today),
      spark, sparkKind: 'line', action: 'h:today',
    };
  }
  // 운동한 날: 예정 운동을 하나라도 했거나 근력 세트를 적은 날
  const moved = (d: string) => Object.values(h.logs[d] || {}).some((l) => l.done) || (h.lifts?.[d] || []).length > 0;
  const ws = D.weekStart(today);
  const days = D.range(ws, today).filter(moved).length;
  const prevStart = D.add(ws, -7);
  const prev = D.range(prevStart, D.add(prevStart, 6)).filter(moved).length;
  return {
    space: 'health', state: 'data', label: '이번 주 운동', value: String(days), unit: '일',
    sub: `지난주 ${prev}일`, fact: healthFact(h, today), tone: days > 0 && days >= prev ? 'good' : undefined,
    spark: D.range(D.add(today, -13), today).map((d) => (moved(d) ? 1 : 0)), sparkKind: 'bar', action: 'h:today',
  };
}

export interface MoneyCardInput {
  /** 가계부, 고정 항목, 잔고 중 하나라도 있으면 true */
  hasData: boolean;
  income: number;
  expense: number;
  savingsRate: number | null;
  /** 최근 14일 하루 지출 (오래된 것부터) */
  daily: number[];
  /** 오늘 가계부: 지출 합계와 적은 건수 */
  todayExpense: number;
  todayCount: number;
  /** 시작하기 체크리스트가 남아 있으면 진행 상황 */
  setup?: { done: number; total: number } | null;
  /** 잔고 숨기기 */
  hidden: boolean;
}

/** 金 두 번째 줄: 시작하기가 남았으면 그 진행, 아니면 오늘 쓴 돈 (숨김이면 건수만) */
export function moneyFact(m: MoneyCardInput): string {
  if (m.setup && m.setup.done < m.setup.total) return `시작하기 ${m.setup.done}/${m.setup.total} 했어요`;
  if (!m.todayCount) return '오늘은 아직 안 적었어요';
  if (m.hidden) return `오늘 ${m.todayCount}건 적었어요`;
  return m.todayExpense > 0 ? `오늘 ${fmtShort(m.todayExpense)} 썼어요` : '오늘은 무지출이에요';
}

/** 金: 이번 달 남은 돈 (수입이 없으면 이번 달 지출). 잔고 숨김이면 금액을 가린다 */
export function moneyCard(m: MoneyCardInput): SpaceCard {
  if (!m.hasData) return empty('money', '자금', '지출을 적어 봐요', 'm:home');
  const base = { space: 'money' as const, state: 'data' as const, spark: m.daily, sparkKind: 'bar' as const, action: 'm:home' as const, fact: moneyFact(m) };
  if (m.income > 0) {
    const net = m.income - m.expense;
    return {
      ...base, label: '이달 남은 돈',
      value: m.hidden ? '●●●' : `${net < 0 ? '\u2212' : ''}${fmtShort(Math.abs(net)).replace(/원$/, '')}`,
      unit: m.hidden ? '' : '원',
      sub: m.savingsRate == null ? '이번 달 기록 중' : `저축률 ${m.savingsRate}%`,
      tone: net < 0 ? 'warn' : undefined,
    };
  }
  return {
    ...base, label: '이달 지출',
    value: m.hidden ? '●●●' : fmtShort(m.expense).replace(/원$/, ''),
    unit: m.hidden ? '' : '원',
    sub: '수입을 넣으면 남은 돈이 보여요',
  };
}
