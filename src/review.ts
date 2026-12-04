// ════════════════════════════════════════════════════════
// review.ts — 주간, 월간 결산 화면에 쓰는 순수 함수
//  기간 계산, 지난 기간과 비교한 숫자, 한 줄 요약, 주간 공유 칸.
//  기간 안의 숫자 자체는 monthReview.ts의 buildPeriodReview가 만든다.
// ════════════════════════════════════════════════════════
import type { LedgerData } from './types';
import { NON_SPENDING } from './insights';
import { rangeDays, type CashflowLite, type PeriodReview, type ShareTile } from './monthReview';

export type ReviewKind = 'week' | 'month';

export interface Period {
  kind: ReviewKind;
  first: string;
  last: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (t: Date) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s: string, n: number) => { const t = parse(s); t.setDate(t.getDate() + n); return keyOf(t); };

/** date가 들어 있는 주(월요일 시작) 또는 달 */
export function periodOf(kind: ReviewKind, date: string): Period {
  const t = parse(date);
  if (kind === 'week') {
    const first = addDays(date, -((t.getDay() + 6) % 7));
    return { kind, first, last: addDays(first, 6) };
  }
  const first = keyOf(new Date(t.getFullYear(), t.getMonth(), 1));
  return { kind, first, last: keyOf(new Date(t.getFullYear(), t.getMonth() + 1, 0)) };
}

/** n칸 앞뒤 기간 */
export function shiftPeriod(p: Period, n: number): Period {
  if (p.kind === 'week') return periodOf('week', addDays(p.first, 7 * n));
  const t = parse(p.first);
  return periodOf('month', keyOf(new Date(t.getFullYear(), t.getMonth() + n, 1)));
}

/** 아직 끝나지 않은 기간이면 오늘까지 지난 날 수, 끝났으면 null */
export function elapsedDays(p: Period, today: string): number | null {
  if (today >= p.last) return null;
  if (today < p.first) return 0;
  return rangeDays(p.first, today).length;
}

/**
 * 비교할 지난 기간. 이번 기간이 진행 중이면 지난 기간도 같은 날 수만큼만 본다
 * (월요일부터 목요일까지면 지난주도 월요일부터 목요일까지).
 */
export function comparePeriod(p: Period, today: string): { first: string; last: string; partial: boolean } {
  const prev = shiftPeriod(p, -1);
  const n = elapsedDays(p, today);
  if (n == null) return { first: prev.first, last: prev.last, partial: false };
  const last = addDays(prev.first, Math.max(0, n - 1));
  return { first: prev.first, last: last < prev.last ? last : prev.last, partial: true };
}

export function periodTitle(p: Period, today: string): string {
  const a = parse(p.first), b = parse(p.last);
  if (p.kind === 'month') {
    const thisYear = today.slice(0, 4) === p.first.slice(0, 4);
    return `${thisYear ? '' : `${a.getFullYear()}년 `}${a.getMonth() + 1}월`;
  }
  const cur = periodOf('week', today);
  if (cur.first === p.first) return '이번 주';
  if (shiftPeriod(cur, -1).first === p.first) return '지난주';
  return `${a.getMonth() + 1}월 ${a.getDate()}일 ~ ${b.getMonth() + 1}월 ${b.getDate()}일`;
}

export function periodRange(p: Period): string {
  const a = parse(p.first), b = parse(p.last);
  return `${a.getMonth() + 1}월 ${a.getDate()}일 ~ ${b.getMonth() + 1}월 ${b.getDate()}일`;
}

/**
 * 가계부만으로 본 기간 수입과 지출 (주간 결산용).
 * 이체, 저축, 카드대금은 내 돈이 옮겨 간 것이라 지출에서 뺀다.
 * 주급이 아니면 한 주의 저축률은 뜻이 없어 null로 둔다.
 */
export function rangeCashflow(ledger: LedgerData | null, first: string, last: string): CashflowLite {
  let income = 0, expense = 0;
  const catTotals: Record<string, number> = {};
  for (const d of rangeDays(first, last)) {
    for (const it of ledger?.[d] || []) {
      const a = Number(it.amount) || 0;
      if (it.type === 'income') income += a;
      else if (it.type === 'expense' && !NON_SPENDING.has(it.category)) {
        expense += a;
        catTotals[it.category] = (catTotals[it.category] || 0) + a;
      }
    }
  }
  return { income, expense, savingsRate: null, catTotals };
}

// ── 지난 기간과 비교한 숫자 ───────────────────────────────

export type Tone = 'good' | 'bad' | 'flat';

export interface Stat {
  label: string;
  value: string;
  sub?: string;
  /** 지난 기간 대비 (예: +1시간 20분, 12% 덜) */
  delta?: string;
  tone?: Tone;
}

export interface SpaceStats {
  growth: Stat[];
  money: Stat[];
  health: Stat[];
}

export const hm = (min: number) => {
  const v = Math.round(Math.abs(min));
  const h = Math.floor(v / 60), m = v % 60;
  return h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`;
};
const kg1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const tons = (v: number) => (v >= 1000 ? `${(Math.round(v / 100) / 10).toFixed(1)}톤` : `${Math.round(v)}kg`);
const signed = (n: number, unit: string) => `${n > 0 ? '+' : '\u2212'}${unit === '분' ? hm(n) : `${num(Math.abs(n))}${unit}`}`;

function deltaOf(cur: number, prev: number | null | undefined, unit: string, upGood: boolean | null, eps = 1e-9): Pick<Stat, 'delta' | 'tone'> {
  if (prev == null) return {};
  const d = cur - prev;
  if (Math.abs(d) < eps) return { delta: '같아요', tone: 'flat' };
  const tone: Tone = upGood == null ? 'flat' : (d > 0) === upGood ? 'good' : 'bad';
  return { delta: signed(Math.round(d * 10) / 10, unit), tone };
}

// ── 늘고 준 정도를 사람 말로 ─────────────────────────────

/** 지출 비교의 바닥: 지난 기간에 이보다 적게 썼으면 %로 비교하지 않는다 (1만 원 → 3만 원이 '200% 더'가 되지 않게) */
export const SPEND_FLOOR: Record<ReviewKind, number> = { week: 30000, month: 100000 };

export type Change =
  | { kind: 'same' }
  | { kind: 'pct'; p: number; up: boolean }
  /** 2배 넘게 늘었으면 %(예: 277% 더) 대신 배수(3.8배) */
  | { kind: 'times'; x: string }
  /** 지난 기간 값이 바닥보다 작아 비율이 부풀어 보일 때: 차이만 */
  | { kind: 'small'; diff: number };

/**
 * 이번 값과 지난 값을 비교한다. floor가 있으면 지난 값이 그보다 작을 때 차이(diff)로,
 * 2배 넘게 늘었으면 배수로, 아니면 %로. 비교할 지난 값이 없으면 null.
 */
export function changeOf(cur: number, prev: number | null | undefined, floor = 0): Change | null {
  if (prev == null || !Number.isFinite(prev)) return null;
  if (floor > 0 && prev < floor) return { kind: 'small', diff: cur - prev };
  if (prev <= 0) return null;
  const c = (cur - prev) / prev;
  const p = Math.round(Math.abs(c) * 100);
  if (p === 0) return { kind: 'same' };
  const r = cur / prev;
  if (r >= 2) return { kind: 'times', x: r >= 10 ? String(Math.round(r)) : String(Math.round(r * 10) / 10) };
  return { kind: 'pct', p, up: c > 0 };
}

/** 지난 기간에 쓴 돈. 지난 기간 기록이 있으면 그 값, 없으면 이번 값과 변화율로 되짚는다 */
function prevSpend(m: NonNullable<PeriodReview['money']>, pm: PeriodReview['money'] | undefined): number | null {
  if (pm) return pm.expense;
  const c = m.expenseChange;
  return c != null && 1 + c > 0 ? m.expense / (1 + c) : null;
}

function pctDelta(
  cur: number, prev: number | null | undefined, upGood: boolean | null,
  floor = 0, abs?: ((n: number) => string) | null,
): Pick<Stat, 'delta' | 'tone'> {
  const ch = changeOf(cur, prev, floor);
  if (!ch) return {};
  if (ch.kind === 'same') return { delta: '비슷해요', tone: 'flat' };
  const up = ch.kind === 'pct' ? ch.up : ch.kind === 'times' ? true : ch.diff > 0;
  const tone: Tone = upGood == null ? 'flat' : up === upGood ? 'good' : 'bad';
  if (ch.kind === 'times') return { delta: `${ch.x}배`, tone };
  if (ch.kind === 'pct') return { delta: ch.up ? `${ch.p}% 더` : `${ch.p}% 덜`, tone };
  // 바닥 아래: 금액을 보여도 되면 차이를, 아니면 비교하지 않는다
  if (!abs || ch.diff === 0) return {};
  return { delta: `${ch.diff > 0 ? '+' : '\u2212'}${abs(Math.abs(ch.diff))}`, tone };
}

/**
 * 공간마다 2~4개의 핵심 숫자. prev는 비교할 지난 기간 (없으면 비교 없이).
 * showAmounts가 false면 돈 액수는 가리고 비율만 남긴다.
 */
export function spaceStats(
  cur: PeriodReview,
  prev: PeriodReview | null,
  kind: ReviewKind,
  showAmounts: boolean,
  fmt: (n: number) => string,
): SpaceStats {
  const hide = (s: string) => (showAmounts ? s : '●●●');
  const out: SpaceStats = { growth: [], money: [], health: [] };

  const g = cur.growth, pg = prev?.growth ?? null;
  // prev가 있는데 그 기간 기록이 없으면 0과 비교 (공부를 새로 시작한 주도 비교가 된다)
  const pgv = <K extends keyof NonNullable<PeriodReview['growth']>>(k: K, zero: NonNullable<PeriodReview['growth']>[K]) =>
    prev ? (pg ? pg[k] : zero) : null;
  if (g || pg) {
    const minutes = g?.minutes || 0;
    out.growth.push({ label: '공부 시간', value: hm(minutes), sub: `${g?.studyDays || 0}일 공부`, ...deltaOf(minutes, pgv('minutes', 0), '분', true) });
    if (g?.reviews || pg?.reviews) {
      const rc = g?.recall, prc = pg?.recall;
      out.growth.push({
        label: '복습한 카드', value: `${g?.reviews || 0}장`,
        sub: rc != null ? `기억률 ${Math.round(rc * 100)}%` : '10장부터 기억률을 봐요',
        ...(rc != null && prc != null ? deltaOf(Math.round(rc * 100), Math.round(prc * 100), '%p', true) : deltaOf(g?.reviews || 0, pgv('reviews', 0), '장', true)),
      });
    }
    if (g?.exam) {
      const c = g.exam.change;
      out.growth.push({ label: '모의고사', value: `${num(g.exam.score)}점`, sub: `${g.exam.name}, ${g.exam.max}점 만점`, ...(c == null ? {} : c === 0 ? { delta: '같아요', tone: 'flat' as Tone } : { delta: `${c > 0 ? '+' : '\u2212'}${num(Math.abs(c))}점`, tone: (c > 0 ? 'good' : 'bad') as Tone }) });
    }
    if (g?.booksDone) out.growth.push({ label: '다 읽은 책', value: `${g.booksDone}권` });
  }

  const m = cur.money, pm = prev?.money;
  if (m || pm) {
    const exp = m?.expense || 0;
    out.money.push({
      label: '쓴 돈', value: hide(fmt(exp)),
      sub: kind === 'month' ? '고정 지출 포함' : '가계부 지출',
      ...pctDelta(exp, prev ? pm?.expense ?? 0 : null, false, SPEND_FLOOR[kind], showAmounts ? fmt : null),
    });
    if (kind === 'month' && m?.savingsRate != null) {
      out.money.push({
        label: '저축률', value: `${m.savingsRate}%`,
        sub: showAmounts ? `${fmt(Math.max(0, m.income - m.expense))} 남김` : '수입 대비',
        ...deltaOf(m.savingsRate, pm?.savingsRate ?? null, '%p', true),
      });
    }
    if (m?.topCat) {
      const share = `${Math.round(m.topCat.share * 100)}%`;
      out.money.push({ label: '가장 많이 쓴 곳', value: m.topCat.category, sub: showAmounts ? `${share}, ${fmt(m.topCat.amount)}` : `지출의 ${share}` });
    }
    if (kind === 'week' || m?.savingsRate == null) {
      out.money.push({ label: '가계부 쓴 날', value: `${m?.recordDays || 0}일`, ...deltaOf(m?.recordDays || 0, prev ? pm?.recordDays ?? 0 : null, '일', true) });
    }
  }

  const h = cur.health, ph = prev?.health;
  if (h || ph) {
    out.health.push({ label: '운동한 날', value: `${h?.workoutDays || 0}일`, ...deltaOf(h?.workoutDays || 0, prev ? ph?.workoutDays ?? 0 : null, '일', true) });
    if (h?.liftVolume || ph?.liftVolume) {
      out.health.push({
        label: '근력 볼륨', value: tons(h?.liftVolume || 0), sub: `근력 운동 ${h?.liftDays || 0}일`,
        ...pctDelta(h?.liftVolume || 0, prev ? ph?.liftVolume ?? 0 : null, true),
      });
    }
    if (h && h.weightStart != null && h.weightEnd != null && h.weightDays >= 2) {
      const d = h.weightEnd - h.weightStart;
      out.health.push({ label: '체중 변화', value: `${d > 0 ? '+' : ''}${kg1(d)}kg`, sub: `지금 ${kg1(h.weightEnd)}kg, ${h.weightDays}번 기록` });
    }
    if (h?.sleepAvg != null) {
      out.health.push({ label: '평균 수면', value: `${h.sleepAvg.toFixed(1)}시간`, ...deltaOf(Math.round(h.sleepAvg * 10) / 10, ph?.sleepAvg != null ? Math.round(ph.sleepAvg * 10) / 10 : null, '시간', null) });
    }
  }
  out.growth = out.growth.slice(0, 4);
  out.health = out.health.slice(0, 4);
  return out;
}

// ── 한 줄 요약 ───────────────────────────────────────────

interface Clause { weight: number; mid: string; end: string }

/**
 * 기간을 한 문장으로. 지난 기간과 비교해 눈에 띄게 달라진 것 두 가지까지,
 * 나빠진 것도 그대로 말한다. 달라진 게 없으면 비슷했다고, 기록이 없으면 없다고 한다.
 */
export function headline(
  cur: PeriodReview, prev: PeriodReview | null, kind: ReviewKind, partial: boolean,
  money: { showAmounts: boolean; fmt: (n: number) => string } | null = null,
): string {
  const unit = kind === 'week' ? '주' : '달';
  const prevName = kind === 'week' ? '지난주' : '지난달';
  const g = cur.growth, h = cur.health, m = cur.money;
  if (!g && !h && !m) {
    return partial ? `이번 ${kind === 'week' ? '주는' : '달은'} 아직 기록이 없어요` : `이 ${unit}에는 남긴 기록이 없어요`;
  }
  const clauses: Clause[] = [];
  if (prev) {
    const min = g?.minutes || 0, pMin = prev.growth?.minutes || 0;
    const dMin = min - pMin;
    if ((g || prev.growth) && Math.abs(dMin) >= 30 && Math.abs(dMin) / Math.max(min, pMin) >= 0.2) {
      clauses.push(dMin > 0
        ? { weight: Math.abs(dMin) / Math.max(min, pMin), mid: `공부를 ${hm(dMin)} 더 했고`, end: `공부를 ${hm(dMin)} 더 했어요` }
        : { weight: Math.abs(dMin) / Math.max(min, pMin), mid: `공부는 ${hm(dMin)} 줄었고`, end: `공부는 ${hm(dMin)} 줄었어요` });
    }
    const ch = m ? changeOf(m.expense, prevSpend(m, prev.money), SPEND_FLOOR[kind]) : null;
    if (ch?.kind === 'pct' && ch.p >= 10) {
      clauses.push(!ch.up
        ? { weight: ch.p / 100, mid: `돈은 ${ch.p}% 덜 썼고`, end: `돈은 ${ch.p}% 덜 썼어요` }
        : { weight: ch.p / 100, mid: `돈은 ${ch.p}% 더 썼고`, end: `돈은 ${ch.p}% 더 썼어요` });
    } else if (ch?.kind === 'times') {
      // 몇 배로 늘었는지만 (가장 큰 변화로 치되 다른 이야기를 다 밀어내지는 않게)
      clauses.push({ weight: 1, mid: `돈은 ${ch.x}배 썼고`, end: `돈은 ${ch.x}배 썼어요` });
    } else if (ch?.kind === 'small' && Math.abs(ch.diff) >= SPEND_FLOOR[kind] / 2) {
      // 지난 기간에 거의 안 썼으면 %가 부풀어 보인다: 금액으로 (숨겼으면 방향만)
      const amt = money?.showAmounts ? `${money.fmt(Math.abs(ch.diff))} ` : '';
      clauses.push(ch.diff > 0
        ? { weight: 0.3, mid: `돈은 ${amt}더 썼고`, end: `돈은 ${amt}더 썼어요` }
        : { weight: 0.3, mid: `돈은 ${amt}덜 썼고`, end: `돈은 ${amt}덜 썼어요` });
    }
    const wd = h?.workoutDays || 0, pwd = prev.health?.workoutDays || 0;
    if ((h || prev.health) && Math.abs(wd - pwd) >= (kind === 'week' ? 1 : 2)) {
      const n = Math.abs(wd - pwd);
      clauses.push(wd > pwd
        ? { weight: n / Math.max(wd, pwd), mid: `운동은 ${n}일 더 했고`, end: `운동은 ${n}일 더 했어요` }
        : { weight: n / Math.max(wd, pwd), mid: `운동은 ${n}일 줄었고`, end: `운동은 ${n}일 줄었어요` });
    }
    const s = h?.sleepAvg, ps = prev.health?.sleepAvg;
    if (s != null && ps != null && Math.abs(s - ps) >= 0.5) {
      const d = num(Math.round(Math.abs(s - ps) * 10) / 10);
      clauses.push(s > ps
        ? { weight: Math.abs(s - ps) / 3, mid: `잠은 ${d}시간 더 잤고`, end: `잠은 평균 ${d}시간 더 잤어요` }
        : { weight: Math.abs(s - ps) / 3, mid: `잠은 ${d}시간 덜 잤고`, end: `잠은 평균 ${d}시간 덜 잤어요` });
    }
  }
  const lead = partial ? `${prevName} 같은 때보다` : `${prevName}보다`;
  const top = clauses.sort((a, b) => b.weight - a.weight).slice(0, 2);
  if (top.length === 2) return `${lead} ${top[0].mid} ${top[1].end}`;
  if (top.length === 1) return `${lead} ${top[0].end}`;

  // 크게 달라진 게 없으면 이번 기간에 한 것만 담담하게
  const bits: string[] = [];
  if (h?.workoutDays) bits.push(`운동 ${h.workoutDays}일`);
  if (g?.minutes) bits.push(`공부 ${hm(g.minutes)}`);
  if (m?.recordDays) bits.push(`가계부 ${m.recordDays}일`);
  const what = bits.length ? `${bits.join(', ')}을 기록했어요` : '조금씩 기록을 남겼어요';
  if (prev && (prev.growth || prev.health || prev.money)) return `${prevName}${kind === 'week' ? '와' : '과'} 비슷하게 보냈어요. ${what}`;
  return `이번 ${unit}에는 ${what}`;
}

// ── 주간 공유 이미지 칸 ───────────────────────────────────

/** 주간 결산 공유 이미지 칸. 월간(monthTiles)과 같은 규칙: 공간마다 고르게, 8칸까지 */
export function weekTiles(r: PeriodReview, prev: PeriodReview | null, showAmounts: boolean, fmt: (n: number) => string): ShareTile[] {
  const money: ShareTile[] = [], growth: ShareTile[] = [], health: ShareTile[] = [];
  const m = r.money;
  if (m) {
    const ch = changeOf(m.expense, prevSpend(m, prev?.money), SPEND_FLOOR.week);
    const cTxt = !ch ? ''
      : ch.kind === 'same' ? '지난주만큼'
      : ch.kind === 'pct' ? `지난주보다 ${ch.p}% ${ch.up ? '더' : '덜'}`
      : ch.kind === 'times' ? `지난주의 ${ch.x}배`
      : ch.diff ? `지난주보다 ${fmt(Math.abs(ch.diff))} ${ch.diff > 0 ? '더' : '덜'}` : '지난주만큼';
    const short = !ch ? '' : ch.kind === 'same' ? '지난주만큼' : ch.kind === 'pct' ? `${ch.p}% ${ch.up ? '더 씀' : '덜 씀'}` : ch.kind === 'times' ? `${ch.x}배 씀` : '';
    if (showAmounts) money.push({ mark: '金', label: '쓴 돈', value: fmt(m.expense), sub: cTxt || '가계부 지출' });
    else if (short) money.push({ mark: '金', label: '지출', value: short, sub: '지난주와 비교' });
    if (m.topCat) money.push({ mark: '金', label: '가장 많이 쓴 곳', value: m.topCat.category, sub: showAmounts ? `${Math.round(m.topCat.share * 100)}%, ${fmt(m.topCat.amount)}` : `가계부의 ${Math.round(m.topCat.share * 100)}%` });
    if (m.recordDays) money.push({ mark: '金', label: '가계부 쓴 날', value: `${m.recordDays}일`, sub: '7일 중' });
  }
  const g = r.growth;
  if (g) {
    if (g.minutes) {
      const d = prev ? g.minutes - (prev.growth?.minutes || 0) : 0;
      growth.push({ mark: '智', label: '공부한 시간', value: hm(g.minutes), sub: prev && Math.abs(d) >= 1 ? `지난주보다 ${hm(d)} ${d > 0 ? '더' : '덜'}` : `${g.studyDays}일 공부` });
    }
    if (g.reviews) growth.push({ mark: '智', label: '복습한 카드', value: `${g.reviews}장`, sub: g.recall != null ? `${Math.round(g.recall * 100)}% 기억` : '간격 반복' });
    if (g.exam) {
      const c = g.exam.change;
      growth.push({ mark: '智', label: '모의고사', value: `${num(g.exam.score)}점`, sub: c == null || c === 0 ? `${g.exam.max}점 만점` : c > 0 ? `${num(c)}점 올랐어요` : `${num(-c)}점 내렸어요` });
    }
    if (g.booksDone) growth.push({ mark: '智', label: '다 읽은 책', value: `${g.booksDone}권`, sub: '이번 주' });
  }
  const h = r.health;
  if (h) {
    if (h.workoutDays) health.push({ mark: '體', label: '운동한 날', value: `${h.workoutDays}일`, sub: '7일 중' });
    if (h.liftVolume) health.push({ mark: '體', label: '들어 올린 무게', value: tons(h.liftVolume), sub: `근력 운동 ${h.liftDays}일` });
    if (h.sleepAvg != null) health.push({ mark: '體', label: '평균 수면', value: `${h.sleepAvg.toFixed(1)}시간`, sub: '하룻밤 기준' });
    if (h.weightStart != null && h.weightEnd != null && h.weightDays >= 2) {
      const d = h.weightEnd - h.weightStart;
      health.push({ mark: '體', label: '체중 변화', value: `${d > 0 ? '+' : ''}${kg1(d)}kg`, sub: `${h.weightDays}번 기록` });
    }
  }
  const lists = [money, growth, health];
  const take = [0, 0, 0];
  for (let left = 8, moved = true; left > 0 && moved;) {
    moved = false;
    for (let i = 0; i < 3 && left > 0; i++) if (take[i] < lists[i].length) { take[i]++; left--; moved = true; }
  }
  return lists.flatMap((l, i) => l.slice(0, take[i]));
}
