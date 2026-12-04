// ════════════════════════════════════════════════════════
// yearStory.ts — 잘살자 결산 스토리 (순수 함수, 테스트 대상)
//  한 해를 넘겨 보는 카드 7~10장. 카드마다 숫자 하나와 짧은 한 줄.
//  기록이 모자란 카드는 아예 만들지 않는다 (빈 카드, 탓하는 카드 없음).
//  마지막 카드는 "올해의 잘살자" 칭호: 정해진 규칙으로만 고른다 (STORY_TITLES).
//  화면은 storyView.ts가 그린다.
// ════════════════════════════════════════════════════════
import type { LedgerData } from './types';
import type { GrowthData } from './growth/model';
import { buildYearReview, type HealthForReview } from './yearReview';
import { NON_SPENDING } from './insights';
import { crossFindings, findingWindow, type Finding } from './crossFindings';
import { e1rm } from './health/lifts';

/** 카드마다 넘어야 하는 기준 */
export const STORY_RULES = {
  /** 공부 시간 카드: 한 해 공부 600분(10시간), 공부한 날 5일 이상 */
  studyMinutes: 600,
  studyDays: 5,
  /** 과목 카드: 가장 많이 한 과목이 300분(5시간) 이상 */
  subjectMinutes: 300,
  /** 운동 카드: 운동한 날 12일 이상 */
  workoutDays: 12,
  /** 체중 카드: 목표 체중이 있고, 올해 4번 이상 재고, 목표 쪽으로 0.5kg 이상 */
  weightDays: 4,
  weightMove: 0.5,
  /** 목표가 "유지"(시작과 0.5kg 안)일 때 이만큼 안에 있으면 지켰다고 본다 */
  weightKeep: 1,
  /** 링 카드: 세 링을 모두 채운 날 3일 이상 */
  ringDays: 3,
  /** 카테고리 카드: 지출 30건 이상 */
  categoryCount: 30,
  /** 아낀 달 카드: 가계부를 8일 이상 쓴 끝난 달이 3개 이상, 다른 달 평균보다 10% 이상 덜 씀 */
  monthRecordDays: 8,
  bestMonthMonths: 3,
  bestMonthGap: 0.1,
  /** 저축률 카드: 수입이 있는 끝난 달 3개 이상, 저축률 5% 이상 */
  savingsMonths: 3,
  savingsRate: 5,
  /** 사실 카드는 8장까지 (표지와 칭호 카드를 더해 10장) */
  maxFacts: 8,
  /** 사실 카드가 이만큼은 있어야 스토리를 연다 */
  minFacts: 2,
} as const;

/** 칭호를 고르는 "잘한 공간" 기준 */
export const TITLE_RULES = {
  /** 智: 공부 100시간 이상이거나 120일 이상 */
  studyMinutes: 6000,
  studyDays: 120,
  /** 꾸준한 공부러: 180일 이상 */
  steadyStudyDays: 180,
  /** 體: 운동 100일 이상 */
  workoutDays: 100,
  /** 기록 깨는 운동러: 최고 기록 3종목 이상 */
  prMoves: 3,
  /** 멈추지 않는 운동러: 14일 연속 */
  streak: 14,
  /** 金: 저축률 20% 이상이거나 가계부 200일 이상 */
  savingsRate: 20,
  recordDays: 200,
  /** 셋 다 아닐 때: 링 10일, 기록한 날 100일 */
  ringDays: 10,
  activeDays: 100,
} as const;

export type StorySpace = 'growth' | 'money' | 'health' | 'all';
export type StoryCardId =
  | 'cover' | 'study' | 'subject' | 'workout' | 'weight' | 'rings'
  | 'category' | 'bestMonth' | 'savings' | 'finding' | 'summary';

export interface StoryCard {
  id: StoryCardId;
  space: StorySpace;
  /** 한자 표시 (智, 金, 體 하나 또는 둘, 표지와 칭호는 셋) */
  seal: string;
  /** 위의 작은 제목 */
  kicker: string;
  /** 큰 글자 (숫자나 이름, 발견은 한 문장) */
  big: string;
  /** 큰 글자 옆의 단위 (시간, 일, %) */
  unit?: string;
  /** 짧은 한 줄 */
  line: string;
  /** 아래 작은 글씨 (근거, 금액) */
  note?: string;
  /** 큰 글자가 문장이면 true (글씨를 작게) */
  sentence?: boolean;
  /** 칭호 카드의 세 줄 요약 */
  chips?: { seal: string; text: string }[];
}

export interface StoryHealth extends HealthForReview {
  profile?: { goalWeight?: number | null } | null;
}

export interface StoryInput {
  year: number;
  today: Date;
  ledger: LedgerData | null;
  health: StoryHealth | null;
  growth: GrowthData | null;
  /** 달마다 수입과 지출 (고정 항목 포함, 0..11). 없으면 저축률 카드는 없다 */
  cashflow?: ({ income: number; expense: number } | null)[] | null;
  /** 세 링을 모두 채운 날 (YYYY-MM-DD) */
  ringDays?: string[] | null;
  /** 금액을 보여도 되나 (공유 금액 보이기가 켜져 있고 잔고 숨기기가 꺼져 있을 때) */
  showAmounts: boolean;
  fmt: (n: number) => string;
  /** false면 함께 보면(발견)을 계산하지 않는다 (배너처럼 빨리 알아야 할 때) */
  findings?: boolean;
}

export interface StoryStats {
  activeDays: number;
  studyMinutes: number;
  studyDays: number;
  booksDone: number;
  topSubject: { name: string; minutes: number; share: number; count: number } | null;
  workoutDays: number;
  longestWorkout: number;
  prCount: number;
  pr: { move: string; kg: number; reps: number } | null;
  ringDays: number;
  ringStreak: number;
  recordDays: number;
  spendCount: number;
  savingsRate: number | null;
  savingsMonths: number;
}

export interface StoryTitle {
  key: string;
  title: string;
  line: string;
}

export interface YearStory {
  year: number;
  upTo: string;
  partial: boolean;
  stats: StoryStats;
  title: StoryTitle;
  /** 표지, 사실 카드들, 칭호 카드 순서 */
  cards: StoryCard[];
  /** 사실 카드 수 (표지와 칭호 빼고) */
  facts: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const md = (s: string) => `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`;
const kg1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '');
const fmtNum = (n: number) => Math.round(n).toLocaleString('ko-KR');

function addDay(s: string, n = 1) {
  const [y, m, d] = s.split('-').map(Number);
  return keyOf(new Date(y, m - 1, d + n));
}

function daysOf(first: string, last: string): string[] {
  const out: string[] = [];
  for (let d = first; d <= last; d = addDay(d)) out.push(d);
  return out;
}

/** 오늘 기준으로 그 해를 어디까지 셀지 */
export function storyRange(year: number, today: Date): { first: string; upTo: string; partial: boolean } {
  const end = `${year}-12-31`;
  const t = keyOf(today);
  const upTo = t < end ? t : end;
  return { first: `${year}-01-01`, upTo, partial: upTo < end };
}

/** 정렬된 날짜 목록에서 가장 긴 연속 일수 */
export function longestRun(dates: string[]): number {
  const list = [...new Set(dates)].sort();
  let best = 0, run = 0, prev = '';
  for (const d of list) {
    run = prev && addDay(prev) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

const isWorkout = (h: StoryHealth | null, d: string) =>
  !!h && ((h.lifts?.[d] || []).length > 0 || Object.values(h.logs?.[d] || {}).some((l) => l?.done));

/** 올해 추정 1RM이 그 전 최고를 넘은 종목. 처음 한 종목은 올해 3번 이상 하고 처음보다 늘었을 때 */
export function yearPRs(h: StoryHealth | null, first: string, last: string): { count: number; top: StoryStats['pr'] } {
  const lifts = h?.lifts || {};
  type Agg = { name: string; before: number; firstBest: number; firstDay: string; best: number; bestSet: { kg: number; reps: number } | null; days: Set<string> };
  const map = new Map<string, Agg>();
  for (const d of Object.keys(lifts).sort()) {
    if (d > last) continue;
    for (const s of lifts[d] || []) {
      const v = e1rm(Number(s?.kg), Number(s?.reps));
      if (v == null || !s.move) continue;
      const k = s.move.replace(/\s+/g, '').toLowerCase();
      const a = map.get(k) || { name: s.move, before: 0, firstBest: 0, firstDay: '', best: 0, bestSet: null, days: new Set<string>() };
      if (d < first) a.before = Math.max(a.before, v);
      else {
        if (!a.firstDay) a.firstDay = d;
        if (d === a.firstDay) a.firstBest = Math.max(a.firstBest, v);
        a.days.add(d);
        if (v > a.best) { a.best = v; a.bestSet = { kg: s.kg, reps: s.reps }; }
      }
      map.set(k, a);
    }
  }
  const prs = [...map.values()].filter((a) => a.bestSet && (a.before > 0
    ? a.best > a.before + 1e-9
    : a.days.size >= 3 && a.best > a.firstBest + 1e-9));
  prs.sort((p, q) => q.days.size - p.days.size || q.best - p.best);
  const t = prs[0];
  return { count: prs.length, top: t && t.bestSet ? { move: t.name, kg: t.bestSet.kg, reps: t.bestSet.reps } : null };
}

/** 그 해에서 가장 뚜렷한 발견 하나: 3월부터 끝난 달의 마지막 날마다 거슬러 12주를 본다 */
export function bestFinding(ledger: LedgerData | null, health: HealthForReview | null, growth: GrowthData | null, year: number, upTo: string): (Finding & { first: string; last: string }) | null {
  const ends: string[] = [];
  for (let m = 2; m < 12; m++) {
    const end = keyOf(new Date(year, m + 1, 0));
    if (end <= upTo) ends.push(end);
  }
  if (upTo >= `${year}-03-25` && !ends.includes(upTo)) ends.push(upTo);
  let best: (Finding & { first: string; last: string }) | null = null;
  for (const end of ends) {
    const w = findingWindow(end);
    if (w.first < `${year}-01-01`) continue;
    const f = crossFindings(ledger, health, growth, end, 1)[0];
    if (f && (!best || f.p < best.p || (f.p === best.p && f.rel > best.rel))) best = { ...f, ...w };
  }
  return best;
}

/** 칭호 (정해진 규칙). 공간마다 "잘했다"를 정하고 그 조합으로 고른다 */
export function storyTitle(s: StoryStats): StoryTitle {
  const R = TITLE_RULES;
  const g = s.studyMinutes >= R.studyMinutes || s.studyDays >= R.studyDays;
  const h = s.workoutDays >= R.workoutDays;
  const m = (s.savingsRate != null && s.savingsRate >= R.savingsRate) || s.recordDays >= R.recordDays;
  if (g && h && m) return { key: 'allround', title: '다 챙기는 올라운더', line: '공부도 운동도 돈도 놓치지 않았어요' };
  if (g && h) return { key: 'scholar-athlete', title: '문무를 겸비한 사람', line: '책상 앞에서도, 운동하면서도 땀 흘렸어요' };
  if (g && m) return { key: 'thrifty-learner', title: '알뜰한 공부러', line: '배움엔 시간을, 통장엔 여유를 남겼어요' };
  if (h && m) return { key: 'sturdy-saver', title: '튼튼한 저축가', line: '몸도 통장도 단단해졌어요' };
  if (g) {
    return s.studyDays >= R.steadyStudyDays
      ? { key: 'steady-learner', title: '꾸준한 공부러', line: '거의 매일 책상 앞에 앉았어요' }
      : { key: 'deep-learner', title: '몰입하는 공부러', line: '한번 앉으면 깊게 파고들었어요' };
  }
  if (h) {
    if (s.prCount >= R.prMoves) return { key: 'pr-breaker', title: '기록 깨는 운동러', line: '어제의 나를 여러 번 넘었어요' };
    if (s.longestWorkout >= R.streak) return { key: 'nonstop-mover', title: '멈추지 않는 운동러', line: '한번 시작하면 쉽게 멈추지 않았어요' };
    return { key: 'sweaty-mover', title: '땀 흘리는 운동러', line: '바빠도 몸 챙기는 걸 잊지 않았어요' };
  }
  if (m) {
    return s.savingsRate != null && s.savingsRate >= R.savingsRate
      ? { key: 'quiet-saver', title: '조용한 저축가', line: '티 내지 않고 차곡차곡 모았어요' }
      : { key: 'careful-recorder', title: '꼼꼼한 기록가', line: '돈이 어디로 가는지 다 알고 있었어요' };
  }
  if (s.ringDays >= R.ringDays) return { key: 'ring-closer', title: '링을 채우는 사람', line: '작은 하루를 여러 번 완성했어요' };
  if (s.activeDays >= R.activeDays) return { key: 'daily-builder', title: '매일 쌓는 사람', line: '기록이 쌓인 만큼 단단해졌어요' };
  return { key: 'first-page', title: '첫 페이지를 연 사람', line: '시작이 반이에요. 내년이 더 기대돼요' };
}

const hoursText = (min: number) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`;
};

export function buildYearStory(input: StoryInput): YearStory {
  const R = STORY_RULES;
  const { year, today, ledger, health, growth, showAmounts, fmt } = input;
  const { first, upTo, partial } = storyRange(year, today);
  const inYear = (d: string) => d >= first && d <= upTo;
  const yr = buildYearReview(ledger || {}, health, year, today);

  // ── 智 ──
  let studyMinutes = 0, studyDays = 0;
  const bySubject = new Map<string, number>();
  for (const [d, list] of Object.entries(growth?.sessions || {})) {
    if (!inYear(d)) continue;
    let dayMin = 0;
    for (const s of list || []) {
      const mm = Math.max(0, Number(s?.minutes) || 0);
      dayMin += mm;
      if (s?.subjectId && mm) bySubject.set(s.subjectId, (bySubject.get(s.subjectId) || 0) + mm);
    }
    studyMinutes += dayMin;
    if (dayMin > 0) studyDays++;
  }
  const booksDone = (growth?.books || []).filter((b) => b.status === 'done' && b.finishedOn && inYear(b.finishedOn)).length;
  const subjectName = (id: string) => (growth?.subjects || []).find((s) => s.id === id)?.name?.trim() || '';
  const subjects = [...bySubject].map(([id, minutes]) => ({ name: subjectName(id), minutes })).filter((s) => s.name).sort((a, b) => b.minutes - a.minutes);
  const topSubject = subjects[0] && studyMinutes > 0
    ? { name: subjects[0].name, minutes: subjects[0].minutes, share: subjects[0].minutes / studyMinutes, count: subjects.length }
    : null;

  // ── 體 ──
  const days = daysOf(first, upTo);
  const workDates = days.filter((d) => isWorkout(health, d));
  const workoutDays = workDates.length;
  const longestWorkout = longestRun(workDates);
  const prs = yearPRs(health, first, upTo);

  // ── 링 ──
  const ringList = [...new Set((input.ringDays || []).filter(inYear))];
  const ringDays = ringList.length;
  const ringStreak = longestRun(ringList);

  // ── 기록한 날 (세 공간 아무거나) ──
  const activeDays = days.filter((d) =>
    (ledger?.[d] || []).length > 0
    || (growth?.sessions?.[d] || []).some((s) => (s?.minutes || 0) > 0)
    || isWorkout(health, d)
    || typeof health?.weights?.[d] === 'number'
    || (Number(health?.sleep?.[d]) || 0) > 0
    || (Number(health?.water?.[d]) || 0) > 0,
  ).length;

  // ── 金: 저축률 (끝난 달만, 고정 항목 포함) ──
  const curMonth = today.getFullYear() === year ? today.getMonth() : 12;
  let inc = 0, exp = 0, savingsMonths = 0;
  (input.cashflow || []).forEach((cf, i) => {
    if (!cf || i >= curMonth || !(cf.income > 0)) return;
    inc += cf.income; exp += Math.max(0, cf.expense || 0); savingsMonths++;
  });
  const savingsRate = savingsMonths > 0 && inc > 0 ? Math.round(((inc - exp) / inc) * 100) : null;

  // ── 金: 가장 아낀 달 (가계부를 넉넉히 쓴 끝난 달끼리) ──
  const mSpend = Array.from({ length: 12 }, () => 0);
  const mDays = Array.from({ length: 12 }, () => 0);
  for (const [d, items] of Object.entries(ledger || {})) {
    if (!inYear(d) || !items?.length) continue;
    const i = +d.slice(5, 7) - 1;
    mDays[i]++;
    for (const it of items) if (it.type === 'expense' && !NON_SPENDING.has(it.category)) mSpend[i] += Number(it.amount) || 0;
  }
  const fullMonths = mSpend.map((spend, i) => ({ month: i + 1, spend, days: mDays[i] }))
    .filter((x, i) => i < curMonth && x.days >= R.monthRecordDays && x.spend > 0);

  const stats: StoryStats = {
    activeDays, studyMinutes, studyDays, booksDone, topSubject,
    workoutDays, longestWorkout, prCount: prs.count, pr: prs.top,
    ringDays, ringStreak,
    recordDays: yr.money?.recordDays || 0, spendCount: yr.money?.count || 0,
    savingsRate, savingsMonths,
  };

  // ── 사실 카드 (보여 주는 순서대로, prio가 낮을수록 먼저 남긴다) ──
  const facts: (StoryCard & { prio: number })[] = [];

  if (studyMinutes >= R.studyMinutes && studyDays >= R.studyDays) {
    const hours = Math.floor(studyMinutes / 60);
    const line = booksDone > 0
      ? `그사이 책도 ${booksDone}권 끝까지 읽었어요`
      : hours >= 48 ? `꼬박 ${Math.floor(hours / 24)}일을 쉬지 않고 공부한 셈이에요`
        : `${studyDays}일 동안 책상 앞에 앉았어요`;
    facts.push({
      id: 'study', space: 'growth', seal: '智', prio: 2,
      kicker: '올해 공부한 시간', big: fmtNum(hours), unit: '시간', line,
      note: `${studyDays}일 공부, 공부한 날 평균 ${hoursText(studyMinutes / studyDays)}`,
    });
  }
  if (topSubject && topSubject.minutes >= R.subjectMinutes && studyMinutes >= R.studyMinutes) {
    facts.push({
      id: 'subject', space: 'growth', seal: '智', prio: 9,
      kicker: '가장 많이 공부한 과목', big: topSubject.name,
      line: topSubject.count === 1 ? '올해는 한 우물만 깊게 팠어요' : `공부 시간의 ${Math.round(topSubject.share * 100)}%를 여기에 썼어요`,
      note: `${hoursText(topSubject.minutes)} 공부`,
    });
  }
  if (workoutDays >= R.workoutDays) {
    facts.push({
      id: 'workout', space: 'health', seal: '體', prio: 3,
      kicker: '운동한 날', big: fmtNum(workoutDays), unit: '일',
      line: longestWorkout >= 3 ? `가장 길게는 ${longestWorkout}일 연속으로 움직였어요` : '틈날 때마다 몸을 움직였어요',
      note: prs.top ? `올해 최고 기록: ${prs.top.move} ${kg1(prs.top.kg)}kg × ${prs.top.reps}회` : undefined,
    });
  }
  const goal = Number(health?.profile?.goalWeight);
  const wDates = days.filter((d) => typeof health?.weights?.[d] === 'number');
  if (health && Number.isFinite(goal) && goal > 0 && wDates.length >= R.weightDays) {
    const start = health.weights[wDates[0]], end = health.weights[wDates[wDates.length - 1]];
    const d = end - start;
    const want = goal - start;
    let card: StoryCard | null = null;
    if (Math.abs(want) < 0.5) {
      if (Math.abs(d) <= R.weightKeep) card = { id: 'weight', space: 'health', seal: '體', kicker: '체중', big: '유지', line: '목표대로 한 해 내내 잘 지켰어요', note: `${wDates.length}번 쟀어요` };
    } else if (Math.sign(d) === Math.sign(want) && Math.abs(d) >= R.weightMove) {
      const reached = want < 0 ? end <= goal : end >= goal;
      card = {
        id: 'weight', space: 'health', seal: '體', kicker: '목표 쪽으로 움직인 체중',
        big: `${d > 0 ? '+' : '−'}${kg1(Math.abs(d))}`, unit: 'kg',
        line: reached ? '목표 체중에 닿았어요' : `목표까지 ${kg1(Math.abs(goal - end))}kg 남았어요`,
        note: `${md(wDates[0])}부터 ${wDates.length}번 쟀어요`,
      };
    }
    if (card) facts.push({ ...card, prio: 8 });
  }
  if (ringDays >= R.ringDays) {
    facts.push({
      id: 'rings', space: 'all', seal: '智金體', prio: 5,
      kicker: '세 링을 모두 채운 날', big: fmtNum(ringDays), unit: '일',
      line: ringStreak >= 2 ? `가장 길게는 ${ringStreak}일 연속으로 채웠어요` : '공부, 돈 기록, 몸을 하루에 다 챙긴 날이에요',
    });
  }
  const top = yr.money?.topCats[0];
  if (top && (yr.money?.count || 0) >= R.categoryCount) {
    const pct = Math.round(top.share * 100);
    facts.push({
      id: 'category', space: 'money', seal: '金', prio: 6,
      kicker: '가장 많이 쓴 곳', big: top.category,
      line: `지출의 ${pct}%가 여기로 갔어요`,
      note: showAmounts ? `${fmt(top.amount)} 썼어요` : `가계부 ${fmtNum(yr.money!.count)}건 기준`,
    });
  }
  if (fullMonths.length >= R.bestMonthMonths) {
    const sorted = [...fullMonths].sort((a, b) => a.spend - b.spend);
    const best = sorted[0];
    const others = fullMonths.filter((x) => x !== best);
    const avg = others.reduce((s, x) => s + x.spend, 0) / others.length;
    const gap = avg > 0 ? 1 - best.spend / avg : 0;
    if (gap >= R.bestMonthGap) {
      facts.push({
        id: 'bestMonth', space: 'money', seal: '金', prio: 7,
        kicker: '가장 아낀 달', big: String(best.month), unit: '월',
        line: `다른 달 평균보다 ${Math.round(gap * 100)}% 덜 썼어요`,
        note: showAmounts ? `${fmt(best.spend)} 썼어요` : '가계부 기준',
      });
    }
  }
  if (savingsRate != null && savingsMonths >= R.savingsMonths && savingsRate >= R.savingsRate) {
    facts.push({
      id: 'savings', space: 'money', seal: '金', prio: 4,
      kicker: '올해 저축률', big: String(savingsRate), unit: '%',
      line: savingsRate >= 30 ? '단단하게 모았어요' : savingsRate >= 15 ? '차곡차곡 남겼어요' : '조금씩이라도 꾸준히 남겼어요',
      note: showAmounts ? `${savingsMonths}개월 동안 ${fmt(inc - exp)} 남겼어요` : `${savingsMonths}개월 수입 기준`,
    });
  }
  if (input.findings !== false) {
    const f = bestFinding(ledger, health, growth, year, upTo);
    if (f) {
      facts.push({
        id: 'finding', space: 'all', seal: `${f.marks[0]}${f.marks[1]}`, prio: 1,
        kicker: '함께 움직인 발견', big: f.text, sentence: true,
        line: `${md(f.first)}부터 12주 기록에서 찾았어요`,
        note: `${showAmounts && f.amountDetail ? `${f.amountDetail}. ` : ''}${f.basis}. 함께 움직였다는 뜻이지 원인은 아니에요`,
      });
    }
  }

  // 넘치면 우선순위가 낮은 것부터 뺀다 (보여 주는 순서는 그대로)
  let kept = facts;
  if (kept.length > R.maxFacts) {
    const drop = new Set([...kept].sort((a, b) => b.prio - a.prio).slice(0, kept.length - R.maxFacts));
    kept = kept.filter((c) => !drop.has(c));
  }
  const factCards: StoryCard[] = kept.map(({ prio: _p, ...c }) => { void _p; return c; });

  const title = storyTitle(stats);
  const chips: { seal: string; text: string }[] = [];
  if (studyMinutes >= 60) chips.push({ seal: '智', text: `공부 ${fmtNum(Math.floor(studyMinutes / 60))}시간` });
  if ((yr.money?.recordDays || 0) >= 7) chips.push({ seal: '金', text: savingsRate != null && savingsRate >= R.savingsRate && savingsMonths >= R.savingsMonths ? `저축률 ${savingsRate}%` : `가계부 ${fmtNum(yr.money!.recordDays)}일` });
  if (workoutDays >= 3) chips.push({ seal: '體', text: `운동 ${fmtNum(workoutDays)}일` });

  const cover: StoryCard = {
    id: 'cover', space: 'all', seal: '智金體',
    kicker: `${year}년의 잘살자`, big: fmtNum(activeDays), unit: '일',
    line: '올해 기록을 남긴 날이에요',
    note: partial ? `${md(upTo)}까지, 넘기면서 한 해를 돌아봐요` : '넘기면서 한 해를 돌아봐요',
  };
  const summary: StoryCard = {
    id: 'summary', space: 'all', seal: '智金體',
    kicker: `${year}년의 잘살자`, big: title.title, line: title.line,
    note: `${year + 1}년에도 잘 살아봐요`, chips,
  };

  return { year, upTo, partial, stats, title, cards: [cover, ...factCards, summary], facts: factCards.length };
}

/** 스토리를 열 만큼 기록이 있나 */
export const hasStoryCards = (s: YearStory) => s.facts >= STORY_RULES.minFacts;
