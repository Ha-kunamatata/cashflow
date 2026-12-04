// ════════════════════════════════════════════════════════
// rings.ts — 오늘의 잘살자 링 (순수 함수, 테스트 대상)
//  세 링(智 공부, 金 돈 기록, 體 몸)이 하루 동안 좋은 행동으로만 찬다.
//  · 智: 오늘 공부한 시간 ÷ 하루 목표. 복습 카드 2장은 1분으로 치되, 복습만으로는 절반까지
//  · 金: 오늘 지출을 적으면(또는 "오늘 지출 없음") 절반, 하루 예산 안이면 나머지 절반.
//        이번 달 예산이 없으면 적기만으로 다 찬다. 쓴 돈이 많다고 더 차지 않는다
//  · 體: 운동 70%(오늘 예정 운동 또는 근력 6세트), 몸 돌보기 30%(체중, 물, 수면).
//        계획된 쉬는 날에는 몸 돌보기만으로 찬다
//  저장하는 것은 "오늘 지출 없음" 날짜 목록(state.noSpendDays)뿐이고 나머지는 기존 기록에서 계산한다.
//  화면은 ringsView.ts가 그린다.
// ════════════════════════════════════════════════════════
import * as D from './health/date';
import { minutesOn } from './growth/analytics';
import { scheduledFor } from './health/analytics';
import type { GrowthData } from './growth/model';
import type { HealthData } from './health/model';
import type { BudgetMap, Entry, LedgerData, LedgerItem } from './types';
import { fixedMatcher } from './spendModel';
import { fmtShort } from './utils';

export type RingKey = 'growth' | 'money' | 'health';
export const RING_ORDER: RingKey[] = ['growth', 'money', 'health'];
export const RING_SEAL: Record<RingKey, string> = { growth: '智', money: '金', health: '體' };
export const RING_NAME: Record<RingKey, string> = { growth: '공부', money: '돈 기록', health: '몸' };

/** 하루 공부 목표가 없을 때 (성장 공간의 기본값과 같다) */
export const DEFAULT_STUDY_MIN = 60;
/** 복습 카드 한 장을 몇 분으로 칠까 (2장에 1분) */
export const REVIEW_CARD_MIN = 0.5;
/** 복습만으로 채울 수 있는 몫 (공부 목표의 절반) */
export const REVIEW_CAP = 0.5;
/** 예정 운동이 없을 때 근력 세트 몇 개면 운동 몫이 다 찰까 */
export const LIFT_SETS_FOR_MOVE = 6;
/** 體 링에서 운동이 차지하는 몫 (나머지는 체중, 물, 수면) */
export const MOVE_SHARE = 0.7;
/** "오늘 지출 없음" 표시는 이만큼만 남긴다 */
export const NO_SPEND_MAX = 400;

export interface RingPart {
  label: string;
  /** 이 부분이 얼마나 찼나 (0~1) */
  done: number;
  /** 링 전체에서 차지하는 몫 (합 1) */
  weight: number;
}

export interface RingAction {
  id: 'study' | 'review' | 'spend' | 'nospend' | 'budget' | 'exercise' | 'workout' | 'weight' | 'water';
  label: string;
}

export interface Ring {
  key: RingKey;
  /** 화면에 그릴 비율 (0~1) */
  progress: number;
  /** 목표를 넘으면 1보다 크다 (넘친 빛만 보여 준다) */
  raw: number;
  closed: boolean;
  /** 큰 숫자 한 줄 (예: 25분 / 1시간) */
  value: string;
  /** 좁은 자리(링 옆 범례)에 쓰는 아주 짧은 값 (예: 25/60분) */
  short: string;
  /** 지금 상태 한 줄 */
  status: string;
  /** 어떻게 차는지 한 줄 */
  rule: string;
  /** 아직이면 무엇을 하면 되는지 짧게 (요약 줄과 공유 이미지) */
  hint: string;
  parts: RingPart[];
  actions: RingAction[];
}

export interface DayRings {
  date: string;
  growth: Ring;
  money: Ring;
  health: Ring;
  closed: number;
  allClosed: boolean;
}

export interface RingSource {
  growth: GrowthData | null;
  health: HealthData | null;
  ledger: LedgerData;
  entries: Entry[];
  budgets: BudgetMap;
  noSpendDays: string[];
  /** 잔고 숨기기: 문구에서 금액을 뺀다 */
  hidden: boolean;
}

/** 여러 날을 계산할 때 한 번만 만드는 것들 */
export interface RingContext {
  src: RingSource;
  reviews: Map<string, number>;
  noSpend: Set<string>;
  isFixed: (it: LedgerItem) => boolean;
}

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const sum = (parts: RingPart[]) => parts.reduce((s, p) => s + clamp01(p.done) * p.weight, 0);
/** 부동소수 오차로 0.9999…가 되어 링이 안 닫히는 일이 없게 */
const settle = (n: number) => Math.round(n * 1000) / 1000;
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export function makeRingContext(src: RingSource): RingContext {
  const reviews = new Map<string, number>();
  for (const r of src.growth?.reviewLog || []) if (r && isDate(r.d)) reviews.set(r.d, (reviews.get(r.d) || 0) + 1);
  return {
    src,
    reviews,
    noSpend: new Set(normalizeNoSpendDays(src.noSpendDays)),
    isFixed: fixedMatcher(src.entries || []),
  };
}

/** 로컬 시각 기준 하루 키. 자정을 넘기면 다음 날이다 */
export const ringDayKey = (d: Date): string => D.fmt(d);

// ───────── 智 ─────────

export function studyGoal(g: GrowthData | null): number {
  const v = Number(g?.profile?.dailyMin);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : DEFAULT_STUDY_MIN;
}

const fmtMin = (m: number) => {
  const r = Math.round(m);
  if (r < 60) return `${r}분`;
  const h = Math.floor(r / 60), mm = r % 60;
  return mm ? `${h}시간 ${mm}분` : `${h}시간`;
};

export function growthRing(ctx: RingContext, dk: string): Ring {
  const g = ctx.src.growth;
  const goal = studyGoal(g);
  const minutes = g ? Math.max(0, minutesOn(g, dk)) : 0;
  const cards = ctx.reviews.get(dk) || 0;
  const reviewMin = Math.min(cards * REVIEW_CARD_MIN, goal * REVIEW_CAP);
  const total = minutes + reviewMin;
  const raw = settle(total / goal);
  const left = Math.max(0, goal - total);
  const status = total <= 0
    ? '오늘은 아직 공부를 안 했어요'
    : cards > 0
      ? `공부 ${fmtMin(minutes)}, 복습 카드 ${cards}장(${fmtMin(reviewMin)})을 했어요`
      : `오늘 ${fmtMin(minutes)} 공부했어요`;
  return {
    key: 'growth',
    progress: clamp01(raw),
    raw,
    closed: raw >= 1,
    value: `${fmtMin(total)} / ${fmtMin(goal)}`,
    short: `${Math.round(total)}/${goal}분`,
    status,
    rule: `하루 목표 ${fmtMin(goal)}만큼 공부하면 차요. 복습 카드 2장은 1분으로 치고, 복습만으로는 절반까지 차요`,
    hint: raw >= 1 ? (raw >= 1.2 ? `목표보다 ${fmtMin(total - goal)} 더 했어요` : '오늘 목표를 채웠어요') : `공부 ${fmtMin(left)} 남았어요`,
    parts: [{ label: cards > 0 ? `공부 ${fmtMin(goal)} (복습 포함)` : `공부 ${fmtMin(goal)}`, done: clamp01(raw), weight: 1 }],
    actions: [
      { id: 'study', label: '공부 타이머 시작' },
      ...(g && g.cards.length ? [{ id: 'review' as const, label: '복습 카드 넘기기' }] : []),
    ],
  };
}

// ───────── 金 ─────────

const pad = (n: number) => String(n).padStart(2, '0');

/** 이번 달 예산 (카테고리 → 금액, 0보다 큰 것만) */
function monthBudget(budgets: BudgetMap, dk: string): Record<string, number> {
  const raw = budgets?.[dk.slice(0, 7)] || {};
  const out: Record<string, number> = {};
  for (const [c, v] of Object.entries(raw)) if (Number(v) > 0) out[c] = Number(v);
  return out;
}

/**
 * 그날 하루 예산: (이달 예산 − 어제까지 예산 카테고리에 쓴 돈) ÷ 그날 포함 남은 날.
 * 예산 화면의 "남은 날 하루 얼마면 맞춰요"(projection.ts perDay)와 같은 식이지만,
 * 그날 아침 기준이라 오늘 쓰는 돈이 오늘 한도를 바꾸지 않는다. 예산이 없으면 null.
 */
export function dayAllowance(ledger: LedgerData, budgets: BudgetMap, dk: string): number | null {
  const b = monthBudget(budgets, dk);
  const total = Object.values(b).reduce((s, v) => s + v, 0);
  if (total <= 0) return null;
  const [y, m, d] = dk.split('-').map(Number);
  const dim = new Date(y, m, 0).getDate();
  let spent = 0;
  for (let i = 1; i < d; i++) {
    for (const it of ledger?.[`${y}-${pad(m)}-${pad(i)}`] || []) {
      if (it?.type === 'expense' && b[it.category]) spent += Number(it.amount) || 0;
    }
  }
  const daysLeft = dim - d + 1;
  return Math.max(0, Math.floor((total - spent) / daysLeft / 100) * 100);
}

/** 오늘 하루 예산과 견줄 돈: 예산을 잡은 카테고리의 지출, 월세 같은 고정 지출은 뺀다 */
export function daySpendForAllowance(ctx: RingContext, dk: string): number {
  const b = monthBudget(ctx.src.budgets, dk);
  return (ctx.src.ledger?.[dk] || [])
    .filter((it) => it?.type === 'expense' && b[it.category] && !ctx.isFixed(it))
    .reduce((s, it) => s + (Number(it.amount) || 0), 0);
}

export function moneyRing(ctx: RingContext, dk: string): Ring {
  const items = (ctx.src.ledger?.[dk] || []).filter((it) => it?.type === 'expense');
  const noSpend = !items.length && ctx.noSpend.has(dk);
  const logged = items.length > 0 || noSpend;
  const allowance = dayAllowance(ctx.src.ledger, ctx.src.budgets, dk);
  const spent = daySpendForAllowance(ctx, dk);
  const hidden = ctx.src.hidden;
  const within = logged && allowance != null && spent <= allowance;
  const amt = (n: number) => (hidden ? '' : fmtShort(n));

  const actions: RingAction[] = [{ id: 'spend', label: items.length ? '지출 더 적기' : '오늘 지출 적기' }];
  if (!items.length) actions.push({ id: 'nospend', label: noSpend ? '지출 없음 표시 지우기' : '오늘 지출 없음' });

  if (allowance == null) {
    actions.push({ id: 'budget', label: '예산 정하기' });
    return {
      key: 'money',
      progress: logged ? 1 : 0,
      raw: logged ? 1 : 0,
      closed: logged,
      value: logged ? (noSpend ? '지출 없음' : `${items.length}건 적었어요`) : '아직 안 적었어요',
      short: logged ? (noSpend ? '지출 없음' : `${items.length}건 적음`) : '아직',
      status: logged
        ? (noSpend ? '오늘은 쓴 돈이 없다고 표시했어요' : `오늘 지출 ${items.length}건을 적었어요`)
        : '오늘 지출을 아직 안 적었어요',
      rule: '오늘 지출을 적거나 "오늘 지출 없음"을 누르면 차요. 예산을 정하면 절반은 하루 예산을 지키는 몫이 돼요',
      hint: logged ? '오늘 기록을 마쳤어요' : '지출만 적으면 차요',
      parts: [{ label: '오늘 지출 적기', done: logged ? 1 : 0, weight: 1 }],
      actions,
    };
  }

  const raw = (logged ? 0.5 : 0) + (within ? 0.5 : 0);
  const over = logged && spent > allowance;
  const allowTxt = amt(allowance);
  let status: string;
  if (!logged) status = allowTxt ? `오늘 하루 예산은 ${allowTxt}이에요` : '오늘 지출을 아직 안 적었어요';
  else if (noSpend) status = '오늘은 쓴 돈이 없다고 표시했어요';
  else if (over) status = hidden ? '오늘은 하루 예산을 넘었어요' : `${amt(spent)} 써서 하루 예산 ${allowTxt}을 넘었어요`;
  else status = hidden ? '하루 예산 안에서 쓰고 있어요' : `${amt(spent)} 썼어요, 하루 예산 ${allowTxt} 안이에요`;
  return {
    key: 'money',
    progress: raw,
    raw,
    closed: raw >= 1,
    value: !logged ? '아직 안 적었어요' : over ? '예산 넘음' : '예산 안',
    short: !logged ? '아직' : noSpend ? '지출 없음' : over ? '예산 넘음' : '예산 안',
    status,
    rule: '오늘 지출을 적으면(쓴 게 없으면 "오늘 지출 없음") 절반, 하루 예산 안이면 나머지 절반이 차요. 고정 지출은 빼고 봐요',
    hint: !logged ? '지출을 적으면 절반이 차요' : over ? '내일 다시 예산 안에서 써 봐요' : '오늘 기록을 마쳤어요',
    parts: [
      { label: noSpend ? '오늘 지출 없음' : '오늘 지출 적기', done: logged ? 1 : 0, weight: 0.5 },
      { label: '하루 예산 안', done: within ? 1 : 0, weight: 0.5 },
    ],
    actions,
  };
}

// ───────── 體 ─────────

/** 운동 계획(보관 안 한 운동)이 그날 기준으로 있나 */
function hasPlan(h: HealthData, dk: string): boolean {
  return h.exercises.some((e) => (!e.createdOn || e.createdOn <= dk) && (!e.archivedOn || e.archivedOn > dk) && e.days.length > 0);
}

export function healthRing(ctx: RingContext, dk: string): Ring {
  const h = ctx.src.health;
  const list = h ? scheduledFor(h, dk) : [];
  const logs = h?.logs?.[dk] || {};
  const done = list.filter((e) => logs[e.id]?.done).length;
  const sets = (h?.lifts?.[dk] || []).length;
  const liftFrac = clamp01(sets / LIFT_SETS_FOR_MOVE);
  const restDay = !!h && !list.length && hasPlan(h, dk) && sets === 0;

  const weight = h?.weights?.[dk] != null ? 1 : 0;
  const waterGoal = Math.max(1, Number(h?.profile?.waterGoal) || 8);
  const cups = Math.max(0, Number(h?.water?.[dk]) || 0);
  const water = clamp01(cups / waterGoal);
  const sleep = h?.sleep?.[dk] != null ? 1 : 0;

  const careShare = restDay ? 1 : 1 - MOVE_SHARE;
  const care: RingPart[] = [
    { label: '체중 적기', done: weight, weight: careShare / 3 },
    { label: `물 ${waterGoal}잔`, done: water, weight: careShare / 3 },
    { label: '수면 적기', done: sleep, weight: careShare / 3 },
  ];
  const move = list.length ? Math.max(done / list.length, liftFrac) : liftFrac;
  const parts: RingPart[] = restDay
    ? care
    : [{ label: list.length ? `예정 운동 ${list.length}개` : `근력 ${LIFT_SETS_FOR_MOVE}세트`, done: move, weight: MOVE_SHARE }, ...care];
  const raw = settle(sum(parts));

  const moveTxt = list.length
    ? (done === list.length ? '오늘 운동을 다 했어요' : done ? `운동 ${done}/${list.length}개 했어요` : `오늘 운동 ${list.length}개가 기다려요`)
    : sets ? `근력 ${sets}세트 했어요` : '';
  const careBits = [weight ? '체중' : '', cups ? `물 ${cups}잔` : '', sleep ? '수면' : ''].filter(Boolean);
  const careTxt = careBits.length ? `${careBits.join(', ')}을 적었어요` : '';
  const status = restDay
    ? `오늘은 쉬는 날이에요${careTxt ? `, ${careTxt}` : ''}`
    : [moveTxt, careTxt].filter(Boolean).join(', ') || '오늘은 아직 몸 기록이 없어요';

  const careLeft = [weight ? '' : '체중', water >= 1 ? '' : '물', sleep ? '' : '수면'].filter(Boolean);
  let hint = '오늘 몸을 잘 챙겼어요';
  if (raw < 1) {
    if (!restDay && move < 1) hint = list.length ? `운동 ${list.length - done}개 남았어요` : `근력 ${Math.max(1, LIFT_SETS_FOR_MOVE - sets)}세트 남았어요`;
    else if (careLeft.length) hint = `${careLeft.join(', ')} 기록이 남았어요`;
  }

  const actions: RingAction[] = [];
  if (!restDay && list.length && done < list.length) actions.push({ id: 'exercise', label: '운동 체크하기' });
  else if (!restDay && move < 1) actions.push({ id: 'workout', label: '운동 기록하기' });
  if (!weight) actions.push({ id: 'weight', label: '체중 적기' });
  if (water < 1) actions.push({ id: 'water', label: '물 한 잔 더하기' });
  if (!actions.length) actions.push({ id: 'workout', label: '운동 기록하기' });

  return {
    key: 'health',
    progress: clamp01(raw),
    raw,
    closed: raw >= 1,
    value: `${Math.round(clamp01(raw) * 100)}%`,
    short: restDay ? '쉬는 날' : list.length ? `운동 ${done}/${list.length}` : sets ? `근력 ${sets}세트` : '아직',
    status,
    rule: restDay
      ? '오늘은 계획한 쉬는 날이라 체중, 물, 수면 기록으로 차요'
      : `운동이 70%(오늘 예정 운동, 없으면 근력 ${LIFT_SETS_FOR_MOVE}세트), 체중과 물과 수면 기록이 30%예요`,
    hint,
    parts,
    actions: actions.slice(0, 3),
  };
}

// ───────── 하루, 한 주, 연속 ─────────

export function dayRings(ctx: RingContext, dk: string): DayRings {
  const growth = growthRing(ctx, dk);
  const money = moneyRing(ctx, dk);
  const health = healthRing(ctx, dk);
  const closed = [growth, money, health].filter((r) => r.closed).length;
  return { date: dk, growth, money, health, closed, allClosed: closed === 3 };
}

export interface WeekDay {
  date: string;
  /** 0 월요일 ~ 6 일요일 */
  index: number;
  isToday: boolean;
  /** 오늘 뒤의 날은 null */
  rings: DayRings | null;
}

/** 이번 주(월요일부터) 일곱 날 */
export function weekRings(ctx: RingContext, today: string): WeekDay[] {
  const ws = D.weekStart(today);
  return D.range(ws, D.add(ws, 6)).map((date, index) => ({
    date, index, isToday: date === today, rings: date > today ? null : dayRings(ctx, date),
  }));
}

/** 세 링을 모두 채운 연속 일수. 오늘 아직이면 어제까지로 센다 */
export function allClosedStreak(ctx: RingContext, today: string, max = 400): { count: number; alive: boolean } {
  const alive = dayRings(ctx, today).allClosed;
  let count = 0;
  for (let d = alive ? today : D.add(today, -1); count < max && dayRings(ctx, d).allClosed; d = D.add(d, -1)) count++;
  return { count, alive };
}

/** 링 위의 한 줄 요약 */
export function ringsSummary(day: DayRings): { title: string; sub: string; mark: RingKey | null } {
  if (day.allClosed) return { title: '세 링을 모두 채웠어요', sub: '오늘 잘 살았어요', mark: null };
  const next = RING_ORDER.map((k) => day[k]).find((r) => !r.closed)!;
  // 한자 도장은 화면에서 따로 그린다 (화면 읽기가 "지"로 읽지 않게 글에는 넣지 않는다)
  const sub = next.hint;
  const mark = next.key;
  if (day.closed === 0) {
    const started = RING_ORDER.some((k) => day[k].progress > 0);
    return { title: started ? '세 링이 차오르고 있어요' : '오늘의 세 링을 채워 봐요', sub, mark };
  }
  return { title: `링 ${day.closed}개를 채웠어요`, sub, mark };
}

/** 화면 읽기 프로그램용 한 줄 (그림 대신) */
export function ringsA11y(day: DayRings): string {
  const pct = (r: Ring) => `${Math.round(r.progress * 100)}%`;
  return `오늘의 잘살자 링: 공부 ${pct(day.growth)}, 돈 기록 ${pct(day.money)}, 몸 ${pct(day.health)}. ${day.allClosed ? '세 링을 모두 채웠어요' : `${day.closed}개 채웠어요`}`;
}

/** 공유 이미지의 세 줄. 금액은 showAmounts일 때만 */
export function shareLines(ctx: RingContext, day: DayRings, showAmounts: boolean): string[] {
  const g = day.growth;
  const goal = studyGoal(ctx.src.growth);
  const studied = Math.round(g.raw * goal);
  const gLine = studied > 0 ? `공부 ${fmtMin(studied)}, 목표의 ${Math.round(g.raw * 100)}%` : '공부는 내일 채워요';

  const m = day.money;
  const logged = m.parts[0].done >= 1;
  let mLine: string;
  if (!logged) mLine = '지출 기록은 아직이에요';
  else if (m.parts.length < 2) mLine = ctx.noSpend.has(day.date) && !(ctx.src.ledger?.[day.date] || []).some((it) => it?.type === 'expense') ? '오늘은 쓴 돈이 없어요' : '오늘 지출을 다 적었어요';
  else {
    const within = m.parts[1].done >= 1;
    if (showAmounts) {
      const spent = daySpendForAllowance(ctx, day.date);
      const allow = dayAllowance(ctx.src.ledger, ctx.src.budgets, day.date) || 0;
      mLine = `${fmtShort(spent)} 써서 하루 예산 ${fmtShort(allow)} ${within ? '안' : '넘음'}`;
    } else mLine = within ? '지출을 적고 하루 예산을 지켰어요' : '지출을 적었어요, 예산은 내일 다시';
  }

  const hLine = day.health.closed ? '몸도 잘 챙겼어요' : day.health.status;
  return [gLine, mLine, hLine];
}

// ───────── 저장: 오늘 지출 없음 ─────────

/** 예전 데이터엔 없다. 날짜 모양만 남기고 중복 없이 정렬, 최근 NO_SPEND_MAX개 */
export function normalizeNoSpendDays(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter(isDate))].sort().slice(-NO_SPEND_MAX);
}

/** "오늘 지출 없음"을 켜고 끈다 (새 배열을 돌려준다) */
export function toggleNoSpend(days: unknown, dk: string): string[] {
  const list = normalizeNoSpendDays(days);
  return list.includes(dk) ? list.filter((d) => d !== dk) : normalizeNoSpendDays([...list, dk]);
}
