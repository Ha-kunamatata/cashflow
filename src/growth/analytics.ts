// 성장 계산 (순수 함수): 공부 시간, 연속 기록, 시험 대비 달성 확률, 독서 속도
import * as D from '../health/date';
import { permutationP } from '../insights';
import type { Book, Goal, GrowthData, PlanItem, Routine } from './model';
import type { LedgerData } from '../types';

/** 하루 공부 시간(분). subjectId를 주면 그 과목만 */
export function minutesOn(g: GrowthData, date: string, subjectId?: string | null): number {
  let s = 0;
  for (const x of g.sessions[date] || []) if (subjectId == null || x.subjectId === subjectId) s += x.minutes;
  return s;
}

export function minutesBetween(g: GrowthData, start: string, end: string, subjectId?: string | null): number {
  let s = 0;
  for (const [d, list] of Object.entries(g.sessions)) {
    if (d < start || d > end) continue;
    for (const x of list) if (subjectId == null || x.subjectId === subjectId) s += x.minutes;
  }
  return s;
}

export function firstStudyDay(g: GrowthData, subjectId?: string | null): string | null {
  let first: string | null = null;
  for (const [d, list] of Object.entries(g.sessions)) {
    if (subjectId != null && !list.some((x) => x.subjectId === subjectId)) continue;
    if (!first || d < first) first = d;
  }
  return first;
}

/** 연속 공부 일수. 오늘 아직 안 했으면 어제까지로 센다 */
export function streak(g: GrowthData, today: string): { current: number; best: number; alive: boolean } {
  const days = Object.keys(g.sessions).filter((d) => d <= today && minutesOn(g, d) > 0).sort();
  let best = 0, run = 0, prev: string | null = null;
  for (const d of days) {
    run = prev && D.diff(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  let current = 0;
  const studiedToday = minutesOn(g, today) > 0;
  for (let d = studiedToday ? today : D.add(today, -1); minutesOn(g, d) > 0; d = D.add(d, -1)) current++;
  return { current, best, alive: studiedToday };
}

/** 히트맵 단계 0~4 (하루 목표 대비) */
export function heatLevel(min: number, goal: number): number {
  if (min <= 0) return 0;
  const r = min / Math.max(1, goal);
  return r < 0.34 ? 1 : r < 0.67 ? 2 : r < 1 ? 3 : 4;
}

/** 시드 고정 난수 (같은 기록이면 같은 확률을 보여준다) */
export function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const quantile = (sorted: number[], q: number) => {
  if (!sorted.length) return 0;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
};

export interface GoalForecast {
  studiedMin: number;
  targetMin: number | null;
  remainingMin: number | null;
  /** 오늘부터 시험 전날까지 남은 날 (시험일 없으면 null) */
  daysLeft: number | null;
  /** 남은 날 동안 하루에 필요한 분 */
  needPerDay: number | null;
  /** 최근 4주 하루 평균 (분), 기록이 1주 미만이면 null */
  pace: number | null;
  /** 지금처럼 하면 목표 시간을 채울 확률 */
  p: number | null;
  /** 시험일까지 예상 누적 시간의 80% 범위 (분) */
  band: [number, number] | null;
  /** 지금 속도로 목표 시간을 채우는 날 */
  eta: string | null;
  status: 'done' | 'good' | 'tight' | 'behind' | 'over' | 'none';
}

/**
 * 시험, 공부 시간 목표 예측.
 * 최근 28일(이 과목을 처음 기록한 날 이후)의 하루 공부 시간을 7일 묶음째 다시 뽑아 남은 날을 채우는 블록 부트스트랩을 1500번 돌린다.
 * 요일 패턴(주말에 몰아서 하는 습관 등)이 묶음 안에 그대로 남아서, 하루씩 뽑을 때보다 범위가 덜 낙관적이다.
 */
export function goalForecast(g: GrowthData, goal: Goal, today: string, runs = 1500): GoalForecast {
  const subj = goal.subjectId;
  const studiedMin = minutesBetween(g, goal.createdOn, today, subj);
  const targetMin = goal.targetHours ? Math.round(goal.targetHours * 60) : null;
  const remainingMin = targetMin != null ? Math.max(0, targetMin - studiedMin) : null;
  const daysLeft = goal.date ? Math.max(0, D.diff(today, goal.date)) : null;

  // 최근 기록: 어제까지 최대 28일, 처음 기록한 날 이전은 빼고
  const first = firstStudyDay(g, subj);
  const hist: number[] = [];
  if (first) {
    const start = [D.add(today, -28), first].sort()[1];
    for (let d = start; d < today; d = D.add(d, 1)) hist.push(minutesOn(g, d, subj));
  }
  const pace = hist.length >= 7 ? hist.reduce((a, b) => a + b, 0) / hist.length : null;

  let needPerDay: number | null = null;
  let p: number | null = null;
  let band: [number, number] | null = null;
  let eta: string | null = null;
  let status: GoalForecast['status'] = 'none';

  if (remainingMin != null) {
    if (remainingMin === 0) status = 'done';
    if (daysLeft != null && remainingMin > 0) {
      needPerDay = daysLeft > 0 ? remainingMin / daysLeft : null;
      if (daysLeft === 0) status = 'over';
    }
    if (pace != null && pace > 0 && remainingMin > 0) eta = D.add(today, Math.ceil(remainingMin / pace - 1e-9) - (minutesOn(g, today, subj) > 0 ? 0 : 1));

    if (pace != null && daysLeft != null && daysLeft > 0 && remainingMin > 0) {
      // 오늘 이미 공부했으면 오늘은 끝난 날로 본다
      const sims = daysLeft - (minutesOn(g, today, subj) > 0 ? 1 : 0);
      const rnd = mulberry32(hist.length * 7919 + Math.round(studiedMin) * 31 + sims);
      const L = Math.min(7, hist.length);
      const totals: number[] = [];
      let hit = 0;
      for (let r = 0; r < runs; r++) {
        let sum = 0;
        for (let k = 0; k < sims;) {
          const s0 = Math.floor(rnd() * hist.length);
          for (let j = 0; j < L && k < sims; j++, k++) sum += hist[(s0 + j) % hist.length];
        }
        totals.push(sum);
        if (sum >= remainingMin) hit++;
      }
      totals.sort((a, b) => a - b);
      p = hit / runs;
      band = [studiedMin + quantile(totals, 0.1), studiedMin + quantile(totals, 0.9)];
      status = p >= 0.7 ? 'good' : p >= 0.3 ? 'tight' : 'behind';
    }
  }
  return { studiedMin, targetMin, remainingMin, daysLeft, needPerDay, pace, p, band, eta, status };
}

// ───────── 독서 ─────────

/** 최근 3주 하루 평균 쪽수. 기록이 하루뿐이면 null */
export function bookRate(b: Book, today: string, window = 21): number | null {
  const pts = Object.entries(b.pageLog).filter(([d]) => d <= today).sort((x, y) => (x[0] < y[0] ? -1 : 1));
  if (!pts.length) return null;
  const wStart = D.add(today, -(window - 1));
  const before = pts.filter(([d]) => d <= wStart);
  const base = before.length ? [wStart, before[before.length - 1][1]] as const : pts[0];
  const days = D.diff(base[0], today);
  if (days < 1) return null;
  const read = b.page - base[1];
  return read > 0 ? read / days : 0;
}

/** 지금 속도로 다 읽는 날 */
export function bookEta(b: Book, today: string): string | null {
  if (!b.totalPages || b.page >= b.totalPages) return null;
  const r = bookRate(b, today);
  if (!r || r <= 0) return null;
  return D.add(today, Math.ceil((b.totalPages - b.page) / r - 1e-9));
}

/** 포아송 P(X >= k) */
function poissonAtLeast(lambda: number, k: number): number {
  if (k <= 0) return 1;
  if (lambda <= 0) return 0;
  let term = Math.exp(-lambda), cdf = term;
  for (let i = 1; i < k; i++) { term *= lambda / i; cdf += term; }
  return Math.max(0, Math.min(1, 1 - cdf));
}

export interface YearBooks {
  done: number;
  target: number;
  /** 연말까지 예상 권수 */
  expected: number | null;
  /** 목표를 채울 확률 */
  p: number | null;
  /** 남은 기간에 몇 일에 한 권씩 읽어야 하는지 */
  everyDays: number | null;
}

/**
 * 올해 독서 목표. 완독은 드문드문 일어나는 사건이라 포아송으로 본다.
 * 읽는 속도는 올해 들어(또는 처음 책을 넣은 날부터) 지금까지 완독 수로 잡고,
 * 지금 읽고 있는 책은 진도만큼 한 권의 일부로 더한다.
 */
export function yearBooks(g: GrowthData, today: string): YearBooks {
  const y = today.slice(0, 4);
  const target = g.profile.yearBooks;
  const done = g.books.filter((b) => b.status === 'done' && b.finishedOn?.startsWith(y)).length;
  const jan1 = `${y}-01-01`;
  const firstAdd = g.books.map((b) => b.addedOn).filter((d) => d >= jan1).sort()[0];
  const since = firstAdd && firstAdd > jan1 ? firstAdd : jan1;
  const elapsed = D.diff(since, today) + 1;
  const left = D.diff(today, `${y}-12-31`);
  const partial = g.books.filter((b) => b.status === 'reading' && b.totalPages).reduce((s, b) => s + Math.min(0.95, b.page / b.totalPages!), 0);
  const everyDays = target > done && left > 0 ? left / (target - done) : null;
  if (elapsed < 14 || done + partial === 0) return { done, target, expected: null, p: null, everyDays };
  const rate = (done + partial) / elapsed;
  const lambda = rate * left;
  return { done, target, expected: done + lambda, p: target ? poissonAtLeast(lambda + partial, target - done) : null, everyDays };
}

// ───────── 계획 ─────────

/** 가장 최근에 계획을 세운 날의 못 끝낸 일. 반복 할 일은 어차피 다시 나오니 빼고 */
export function carryOver(g: GrowthData, today: string): { from: string; items: PlanItem[] } | null {
  const prev = Object.keys(g.plans).filter((d) => d < today && g.plans[d].some((x) => !x.rid)).sort().pop();
  if (!prev) return null;
  const todayTexts = new Set([...(g.plans[today] || []).map((x) => x.text), ...g.routines.map((r) => r.text)]);
  const items = g.plans[prev].filter((x) => !x.done && !x.rid && !todayTexts.has(x.text));
  return items.length ? { from: prev, items } : null;
}

/** 그 요일에 나오는 반복 할 일 */
export const routinesOn = (g: GrowthData, date: string): Routine[] => g.routines.filter((r) => r.days.includes(D.dow(date)));

/**
 * 오늘 할 공부: 저장된 할 일에, 아직 손대지 않은 반복 할 일을 덧붙인다.
 * 덧붙인 항목은 id가 'r:반복id'이고 저장돼 있지 않다 (체크하면 그때 저장).
 */
export function todayPlans(g: GrowthData, today: string): PlanItem[] {
  const saved = g.plans[today] || [];
  const have = new Set(saved.map((x) => x.rid).filter(Boolean));
  const virtual = routinesOn(g, today).filter((r) => !have.has(r.id))
    .map((r) => ({ id: `r:${r.id}`, text: r.text, done: false, subjectId: r.subjectId, rid: r.id }));
  // 반복 할 일을 먼저, 그 다음 오늘 넣은 일
  const fromRoutine = [...saved.filter((x) => x.rid), ...virtual].sort((a, b) => g.routines.findIndex((r) => r.id === a.rid) - g.routines.findIndex((r) => r.id === b.rid));
  return [...fromRoutine, ...saved.filter((x) => !x.rid)];
}

/** 반복 할 일을 해당 요일마다 연달아 끝낸 횟수. 오늘 아직 안 했으면 어제까지로 센다 */
export function routineStreak(g: GrowthData, r: Routine, today: string): number {
  const doneOn = (d: string) => (g.plans[d] || []).some((x) => x.rid === r.id && x.done);
  let n = 0;
  let d = doneOn(today) ? today : D.add(today, -1);
  for (let k = 0; k < 400 && d >= r.createdOn; k++, d = D.add(d, -1)) {
    if (!r.days.includes(D.dow(d))) continue;
    if (!doneOn(d)) break;
    n++;
  }
  return n;
}

// ───────── 통계 ─────────

export function subjectBreakdown(g: GrowthData, start: string, end: string): { subjectId: string | null; minutes: number }[] {
  const m = new Map<string | null, number>();
  for (const [d, list] of Object.entries(g.sessions)) {
    if (d < start || d > end) continue;
    for (const x of list) m.set(x.subjectId, (m.get(x.subjectId) || 0) + x.minutes);
  }
  return [...m].map(([subjectId, minutes]) => ({ subjectId, minutes })).sort((a, b) => b.minutes - a.minutes);
}

/** 시작 시각대별 공부 시간 (타이머로 잰 기록만). 기록이 5번 미만이면 null */
export function bestHours(g: GrowthData, start: string, end: string): { hour: number; share: number } | null {
  const by = Array(24).fill(0);
  let n = 0, total = 0;
  for (const [d, list] of Object.entries(g.sessions)) {
    if (d < start || d > end) continue;
    for (const x of list) {
      if (!x.at) continue;
      const h = Number(x.at.slice(0, 2));
      by[h] += x.minutes; total += x.minutes; n++;
    }
  }
  if (n < 5 || !total) return null;
  // 두 시간 묶음으로 가장 많이 한 때
  let best = 0, bestV = -1;
  for (let h = 0; h < 24; h++) {
    const v = by[h] + by[(h + 1) % 24];
    if (v > bestV || (v === bestV && by[h] > by[best])) { bestV = v; best = h; }
  }
  return { hour: best, share: bestV / total };
}

/** 요일별 하루 평균 (분), 월요일부터 */
export function weekdayAvg(g: GrowthData, start: string, end: string): number[] {
  const sum = Array(7).fill(0), cnt = Array(7).fill(0);
  for (const d of D.range(start, end)) {
    const i = (D.dow(d) + 6) % 7;
    sum[i] += minutesOn(g, d);
    cnt[i]++;
  }
  return sum.map((s, i) => (cnt[i] ? s / cnt[i] : 0));
}

export const fmtMin = (m: number): string => {
  const r = Math.round(m);
  if (r < 60) return `${r}분`;
  const h = Math.floor(r / 60), mm = r % 60;
  return mm ? `${h}시간 ${mm}분` : `${h}시간`;
};

// ───────── 다른 공간과 잇기 ─────────

export interface GrowthLink { id: string; title: string; text: string; tone?: 'good' | 'warn' }

const STUDY_SPEND = /학원|인강|강의|교재|응시|시험|자격|토익|토플|오픽|텝스|클래스101|패스트캠퍼스|인프런|유데미|해커스|에듀윌|시원스쿨|야나두|스터디/;

interface SleepLite { sleep?: Record<string, number>; profile?: { sleepGoal?: number } }

/**
 * 잠과 공부, 돈과 공부.
 *  1) 푹 잔 날과 덜 잔 날의 공부 시간 비교 (순열검정 p<0.1, 차이 20% 이상일 때만)
 *  2) 최근 30일 교육비(도서, 학원, 인강, 응시료)를 공부 시간으로 나눈 시간당 비용
 */
export function growthLinks(g: GrowthData, h: SleepLite | null, ledger: LedgerData | null, today: string): GrowthLink[] {
  const out: GrowthLink[] = [];
  const first = firstStudyDay(g);
  if (h?.sleep && first) {
    const goal = h.profile?.sleepGoal || 7;
    const good: number[] = [], bad: number[] = [];
    const start = [D.add(today, -89), first].sort()[1];
    for (let d = start; d < today; d = D.add(d, 1)) {
      const s = h.sleep[d];
      if (s == null) continue;
      (s >= goal ? good : bad).push(minutesOn(g, d));
    }
    if (good.length >= 6 && bad.length >= 6) {
      const mg = good.reduce((a, b) => a + b, 0) / good.length;
      const mb = bad.reduce((a, b) => a + b, 0) / bad.length;
      const p = permutationP(good, bad, 800, 11);
      if (p < 0.1 && mb > 0 && mg / mb >= 1.2) {
        out.push({ id: 'sleep', title: '잘 잔 날 공부가 늘어요', tone: 'good', text: `${goal}시간 이상 잔 날 평균 ${fmtMin(mg)}, 덜 잔 날 ${fmtMin(mb)} 공부했어요. ${(mg / mb).toFixed(1)}배예요.` });
      } else if (p < 0.1 && mg > 0 && mb / mg >= 1.2) {
        out.push({ id: 'sleep', title: '덜 자고 공부하고 있어요', tone: 'warn', text: `덜 잔 날 공부가 더 많아요 (평균 ${fmtMin(mb)}, 잘 잔 날 ${fmtMin(mg)}). 잠을 줄이면 다음 날 집중이 떨어지기 쉬워요.` });
      }
    }
  }
  if (ledger) {
    let cost = 0;
    for (let i = 0; i < 30; i++) {
      for (const it of ledger[D.add(today, -i)] || []) {
        if (it.type !== 'expense') continue;
        if (it.category === '도서' || STUDY_SPEND.test(it.memo || '')) cost += Number(it.amount) || 0;
      }
    }
    const min = minutesBetween(g, D.add(today, -29), today);
    if (cost > 0 && min >= 60) {
      const perHour = cost / (min / 60);
      out.push({ id: 'cost', title: '공부 1시간에 든 돈', text: `최근 30일 교육비 ${won(cost)}, 공부 ${fmtMin(min)}라 1시간에 ${won(perHour)}꼴이에요. 많이 할수록 내려가요.` });
    } else if (cost > 0) {
      out.push({ id: 'cost', title: '교육비는 썼는데', tone: 'warn', text: `최근 30일 교육비로 ${won(cost)}을 썼는데 공부 기록이 ${min ? fmtMin(min) : '없어요'}. 오늘 30분부터 시작해볼까요?` });
    }
  }
  return out;
}

function won(n: number) {
  if (n >= 10000) return `${(n / 10000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '')}만원`;
  return `${Math.round(n).toLocaleString('ko-KR')}원`;
}
