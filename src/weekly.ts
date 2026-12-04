// ════════════════════════════════════════════════════════
// weekly.ts — 주간 잘살자 한 문장 (순수 함수, 테스트 대상)
//  한 주에 한 번, 세 공간을 통틀어 가장 눈여겨볼 한 문장을 고른다.
//  고르는 순서
//   1) 12주 기록에서 확인된 "함께 움직인 것" (crossFindings, 순열검정 통과).
//      이번 주 기록이 반대로 갔으면 쓰지 않는다. 좋은 쪽으로 함께 간 것만 쓴다
//   2) 지난주보다 눈에 띄게 나아진 것 (공부, 운동, 잠, 덜 쓴 돈, 근력, 책, 시험)
//   3) 세 링을 다 채운 날과 연속 기록
//  나빠진 것은 고르지 않는다 (탓하지 않는다). 잔고를 숨겼으면 금액을 말하지 않는다.
//  지난주에 고른 것과 같은 이야기는 이번 주에 다시 고르지 않는다.
//  기록이 모자라면(주의 4일이 안 지났거나, 기록한 날이 3일이 안 되면) 아무것도 보내지 않는다.
//  화면과 알림 예약은 weeklyView.ts가 한다.
// ════════════════════════════════════════════════════════
import type { LedgerData } from './types';
import type { GrowthData } from './growth/model';
import type { HealthForReview } from './yearReview';
import type { ScheduledNote } from './notifySchedule';
import { crossFindings, findingDays, FINDING_RULES, type Finding, type FindingDay } from './crossFindings';
import { buildPeriodReview, rangeDays, type PeriodReview } from './monthReview';
import { addDays, changeOf, comparePeriod, hm, periodOf, rangeCashflow, SPEND_FLOOR } from './review';

export type Mark = '智' | '金' | '體';

// ───────── 설정 ─────────

export interface WeeklyPrefs {
  on: boolean;
  /** 보내는 요일 (0 일요일 ~ 6 토요일) */
  dow: number;
  /** 보내는 시각 HH:MM */
  time: string;
}

export const WEEKLY_DEFAULT: WeeklyPrefs = { on: true, dow: 0, time: '21:00' };

export function normalizePrefs(v: unknown): WeeklyPrefs {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<WeeklyPrefs>;
  const dow = Number.isInteger(o.dow) && (o.dow as number) >= 0 && (o.dow as number) <= 6 ? (o.dow as number) : WEEKLY_DEFAULT.dow;
  const time = typeof o.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.time) ? o.time : WEEKLY_DEFAULT.time;
  return { on: o.on !== false, dow, time };
}

const DOW_NAME = '일월화수목금토';

/** 설정 화면의 한 줄: "일요일 밤 9시에" */
export function whenText(p: WeeklyPrefs): string {
  const [h, m] = p.time.split(':').map(Number);
  const part = h < 6 ? '새벽' : h < 12 ? '아침' : h < 18 ? '오후' : '밤';
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${DOW_NAME[p.dow]}요일 ${part} ${h12}시${m ? ` ${m}분` : ''}에`;
}

// ───────── 날짜 ─────────

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (t: Date) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
const dowOf = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };

export interface Week { first: string; last: string }

/**
 * 그날 보내는 한 문장이 말하는 주 (월요일 시작).
 * 금, 토, 일요일에 보내면 그 주, 월요일부터 목요일까지는 막 끝난 지난주.
 */
export function weekForSend(send: string): Week {
  const dw = dowOf(send);
  const p = periodOf('week', dw === 0 || dw >= 5 ? send : addDays(send, -7));
  return { first: p.first, last: p.last };
}

/** 오늘(보낼 요일이면 오늘) 또는 다음 보낼 날 */
export function nextSendDate(p: WeeklyPrefs, now: Date): string {
  const today = keyOf(now);
  return addDays(today, (p.dow - now.getDay() + 7) % 7);
}

/** 오늘보다 앞선 마지막 보낼 날 (어제까지) */
export function prevSendDate(p: WeeklyPrefs, now: Date): string {
  const today = keyOf(now);
  const back = (now.getDay() - p.dow + 7) % 7 || 7;
  return addDays(today, -back);
}

// ───────── 문장 후보 ─────────

export const WEEKLY_RULES = {
  /** 주가 시작하고 적어도 이만큼 지나야 말한다 (목요일까지) */
  minElapsed: 4,
  /** 세 공간 중 한 곳이라도 기록한 날 */
  minActiveDays: 3,
  /** 공부: 지난주보다 이만큼(분), 이 비율 이상 늘었을 때, 이번 주 공부한 날 */
  studyMin: 30,
  studyRel: 0.2,
  studyDays: 2,
  /** 운동한 날: 이번 주 최소 */
  workoutDays: 2,
  /** 잠: 두 주 모두 이만큼 잰 밤, 평균이 이만큼(시간) 늘고, 지난주 평균이 이보다 짧았을 때 */
  sleepNights: 3,
  sleepGain: 0.5,
  sleepPrevMax: 7.5,
  /** 덜 쓴 돈: 두 주 모두 가계부를 이만큼 쓴 날, 이 % 이상 덜 */
  spendDays: 3,
  spendPct: 10,
  /** 근력 볼륨: 근력 운동한 날, 늘어난 % */
  liftDays: 2,
  liftPct: 15,
  /** 가계부를 매일 적었다고 말하려면 지난 날이 이만큼 */
  ledgerAllDays: 5,
  /** 세 링: 다 채운 날, 연속 */
  ringDays: 3,
  ringStreak: 3,
  /** 함께 본 것을 이번 주에 비춰 볼 때 두 묶음 각각 최소 날 */
  echoMin: 1,
} as const;

export interface Candidate {
  id: string;
  /** 1 함께 본 것, 2 지난주보다, 3 링 */
  tier: 1 | 2 | 3;
  /** 같은 단계 안에서 높을수록 먼저 */
  score: number;
  marks: Mark[];
  /** 금액을 넣어도 될 때의 문장 */
  text: string;
  /** 금액 없는 문장 (잔고를 숨겼을 때) */
  plain: string;
  /** 문장 아래 작게 붙이는 근거 (예: 최근 12주, 운동한 날 24일과 안 한 날 51일) */
  basis?: string;
  /** 같은 갈래(예: 운동한 날로 나눈 발견들)는 한 번만 말한다. 배달과 술, 하루 지출은 거의 같은 이야기다 */
  family?: string;
}

export interface WeeklyData {
  ledger: LedgerData | null;
  health: HealthForReview | null;
  growth: GrowthData | null;
  /** 그날 세 링을 다 채웠는지 */
  allClosed: (date: string) => boolean;
}

/** 계산에 쓴 것들 (화면의 사실 줄에도 쓴다) */
export interface WeekView {
  week: Week;
  /** 이번 주에서 센 마지막 날 (오늘이나 주의 끝) */
  cut: string;
  elapsed: number;
  activeDays: number;
  cur: PeriodReview;
  prev: PeriodReview;
  /** 링을 다 채운 날 (이번 주, 지난주 같은 날까지) */
  rings: number;
  prevRings: number;
  streak: number;
  findings: Finding[];
}

const won = (n: number) => `${(Math.round(Math.abs(n) / 100) * 100).toLocaleString('ko-KR')}원`;
const num1 = (n: number) => (Math.round(n * 10) / 10).toString();

function sleepNights(h: HealthForReview | null, first: string, last: string): number {
  if (!h?.sleep || !first) return 0;
  return rangeDays(first, last).filter((d) => typeof h.sleep?.[d] === 'number' && (h.sleep[d] as number) > 0).length;
}

/** 이번 주를 계산한다. cut은 오늘(주가 안 끝났으면)이나 주의 마지막 날 */
export function weekView(data: WeeklyData, week: Week, cut: string): WeekView {
  const last = cut < week.last ? cut : week.last;
  const days = rangeDays(week.first, last);
  const cmp = comparePeriod({ kind: 'week', first: week.first, last: week.last }, last < week.last ? last : week.last);
  const ledger = data.ledger || {};
  const curCf = rangeCashflow(ledger, week.first, last);
  const prevCf = rangeCashflow(ledger, cmp.first, cmp.last);
  const cur = buildPeriodReview(week.first, last, curCf, prevCf, ledger, data.health, data.growth);
  const prev = buildPeriodReview(cmp.first, cmp.last, prevCf, null, ledger, data.health, data.growth);
  const facts = findingDays(data.ledger, data.health, data.growth, days);
  const growthAny = (d: string) => (data.growth?.sessions?.[d] || []).length > 0 || (data.growth?.reviewLog || []).some((r) => r?.d === d);
  const activeDays = days.filter((d, i) => facts[i].any || growthAny(d)).length;
  const safeClosed = (d: string) => { try { return !!data.allClosed(d); } catch { return false; } };
  const rings = days.filter(safeClosed).length;
  const prevRings = rangeDays(cmp.first, cmp.last).filter(safeClosed).length;
  let streak = 0;
  for (let d = last; streak < 60 && safeClosed(d); d = addDays(d, -1)) streak++;
  let findings: Finding[] = [];
  try { findings = crossFindings(data.ledger, data.health, data.growth, last, 5); } catch { findings = []; }
  return { week, cut: last, elapsed: days.length, activeDays, cur, prev, rings, prevRings, streak, findings };
}

/** 발견의 갈래: 무엇으로 나눴는지(운동, 잠)와 무엇을 봤는지(돈, 공부). 다른 후보는 없음 */
export function familyOf(id: string): string | undefined {
  const m = /^find-(workout|sleep)-(\w+)$/.exec(id);
  return m ? `find-${m[1]}-${m[2] === 'study' ? 'study' : 'money'}` : undefined;
}

/** 좋은 쪽으로 함께 간 것만: 앞 묶음이 덜 쓰거나 공부를 더 한 경우 */
const GOOD_WAY: Record<Finding['id'], 'less' | 'more'> = {
  'workout-treat': 'less', 'workout-spend': 'less', 'sleep-treat': 'less', 'sleep-study': 'more', 'workout-study': 'more',
};

/** 이번 주에도 그랬는지: yes, no(반대), unknown(한쪽 묶음이 비었다) */
export function weekEcho(f: Finding, days: FindingDay[]): 'yes' | 'no' | 'unknown' {
  const bySleep = f.id.startsWith('sleep');
  const pool = bySleep
    ? days.filter((d) => d.sleep != null && (f.id !== 'sleep-treat' || d.hasLedger))
    : days.filter((d) => d.any && (f.id === 'workout-study' || d.hasLedger));
  const inA = (d: FindingDay) => (bySleep ? (d.sleep as number) >= FINDING_RULES.sleepCut : d.workout);
  const val = (d: FindingDay) => (f.id.endsWith('treat') ? d.treat : f.id.endsWith('spend') ? d.spend : d.study);
  const a = pool.filter(inA), b = pool.filter((d) => !inA(d));
  if (a.length < WEEKLY_RULES.echoMin || b.length < WEEKLY_RULES.echoMin) return 'unknown';
  const mean = (x: FindingDay[]) => x.reduce((s, d) => s + val(d), 0) / x.length;
  const ma = mean(a), mb = mean(b);
  if (ma === mb) return 'unknown';
  return (ma < mb) === (f.ma < f.mb) ? 'yes' : 'no';
}

function findingCandidate(f: Finding, echo: 'yes' | 'no' | 'unknown'): Candidate | null {
  const way = GOOD_WAY[f.id];
  if (!way || echo === 'no') return null;
  if (way === 'less' ? !(f.ma < f.mb) : !(f.ma > f.mb)) return null;
  const gap = Math.abs(f.ma - f.mb);
  const pct = f.mb > 0 ? Math.round((gap / f.mb) * 100) : null;
  const sleepWho = `${FINDING_RULES.sleepCut}시간 이상 잔 날엔`;
  // 한쪽이 거의 0이면 "100% 덜"보다 "거의 안 썼어요"가 자연스럽다
  const almostNone = pct != null && pct >= 95;
  let text: string, plain: string, marks: Mark[];
  switch (f.id) {
    case 'workout-treat':
      marks = ['體', '金'];
      text = `운동한 날엔 배달과 술에 평균 ${won(gap)} 덜 썼어요`;
      plain = almostNone ? '운동한 날엔 배달과 술에 거의 안 썼어요' : `운동한 날엔 배달과 술에 평균 ${pct}% 덜 썼어요`;
      break;
    case 'workout-spend':
      marks = ['體', '金'];
      text = `운동한 날엔 하루 지출이 평균 ${won(gap)} 적었어요`;
      plain = `운동한 날엔 하루 지출이 평균 ${pct}% 적었어요`;
      break;
    case 'sleep-treat':
      marks = ['體', '金'];
      text = `${sleepWho} 배달과 술에 평균 ${won(gap)} 덜 썼어요`;
      plain = almostNone ? `${sleepWho} 배달과 술에 거의 안 썼어요` : `${sleepWho} 배달과 술에 평균 ${pct}% 덜 썼어요`;
      break;
    case 'sleep-study':
      marks = ['體', '智'];
      text = plain = `${sleepWho} 공부를 평균 ${hm(gap)} 더 했어요`;
      break;
    case 'workout-study':
      marks = ['體', '智'];
      text = plain = `운동한 날엔 공부도 평균 ${hm(gap)} 더 했어요`;
      break;
    default:
      return null;
  }
  return {
    id: `find-${f.id}`, tier: 1, marks, text, plain, family: familyOf(`find-${f.id}`),
    score: f.rel + (echo === 'yes' ? 1 : 0),
    basis: `최근 12주, ${f.basis}${echo === 'yes' ? '. 이번 주에도 그랬어요' : ''}`,
  };
}

function changeCandidates(v: WeekView): Candidate[] {
  const R = WEEKLY_RULES;
  const out: Candidate[] = [];
  const { cur, prev } = v;
  const one = (c: Omit<Candidate, 'tier' | 'plain'> & { plain?: string }) => out.push({ tier: 2, plain: c.text, ...c });

  // 智 공부 시간
  const min = cur.growth?.minutes || 0, pMin = prev.growth?.minutes || 0, dMin = min - pMin;
  if (dMin >= R.studyMin && dMin / Math.max(min, 1) >= R.studyRel && (cur.growth?.studyDays || 0) >= R.studyDays) {
    one({ id: 'study-up', marks: ['智'], score: Math.min(1, dMin / Math.max(pMin, 60)), text: `공부를 지난주보다 ${hm(dMin)} 더 했어요` });
  }
  // 智 책, 시험
  if (cur.growth?.booksDone) one({ id: 'book-done', marks: ['智'], score: 0.5, text: `책을 ${cur.growth.booksDone}권 다 읽었어요` });
  const ex = cur.growth?.exam;
  if (ex && ex.change != null && ex.change > 0) {
    one({ id: 'exam-up', marks: ['智'], score: 0.7, text: `${ex.name} 점수가 지난번보다 ${num1(ex.change)}점 올랐어요` });
  }

  // 體 운동한 날
  const wd = cur.health?.workoutDays || 0, pwd = prev.health?.workoutDays || 0;
  if (wd >= R.workoutDays && wd > pwd) {
    one({ id: 'workout-up', marks: ['體'], score: (wd - pwd) / Math.max(wd, 1), text: `운동한 날이 ${wd}일이에요. 지난주보다 ${wd - pwd}일 늘었어요` });
  }
  // 體 근력 볼륨
  const lv = cur.health?.liftVolume || 0, plv = prev.health?.liftVolume || 0;
  if ((cur.health?.liftDays || 0) >= R.liftDays && plv > 0) {
    const ch = changeOf(lv, plv);
    if (ch?.kind === 'pct' && ch.up && ch.p >= R.liftPct) {
      one({ id: 'lift-up', marks: ['體'], score: Math.min(1, ch.p / 100), text: `근력 운동으로 든 무게가 지난주보다 ${ch.p}% 늘었어요` });
    } else if (ch?.kind === 'times') {
      one({ id: 'lift-up', marks: ['體'], score: 1, text: `근력 운동으로 든 무게가 지난주의 ${ch.x}배예요` });
    }
  }
  // 金 덜 쓴 돈 (가계부를 두 주 모두 꾸준히 쓴 때만)
  const m = cur.money, pm = prev.money;
  if (m && pm && m.recordDays >= R.spendDays && pm.recordDays >= R.spendDays) {
    const ch = changeOf(m.expense, pm.expense, SPEND_FLOOR.week);
    if (ch?.kind === 'pct' && !ch.up && ch.p >= R.spendPct) {
      one({
        id: 'spend-down', marks: ['金'], score: Math.min(1, ch.p / 100) + 0.1,
        text: `지난주보다 돈을 ${won(pm.expense - m.expense)} 덜 썼어요`,
        plain: `지난주보다 돈을 ${ch.p}% 덜 썼어요`,
      });
    }
  }
  // 金 가계부를 하루도 빠짐없이
  if (m && v.elapsed >= R.ledgerAllDays && m.recordDays >= v.elapsed) {
    one({
      id: 'ledger-all', marks: ['金'], score: 0.3,
      text: v.elapsed >= 7 ? '가계부를 일주일 내내 빠짐없이 적었어요' : `가계부를 ${v.elapsed}일 모두 적었어요`,
    });
  }
  return out;
}

function ringCandidates(v: WeekView): Candidate[] {
  const R = WEEKLY_RULES;
  const out: Candidate[] = [];
  const n = v.rings, pn = v.prevRings;
  if (n >= 7) {
    out.push({ id: 'rings-week', tier: 3, marks: ['智', '金', '體'], score: 1, text: '일주일 내내 세 링을 다 채웠어요', plain: '일주일 내내 세 링을 다 채웠어요' });
  } else if (n >= 2 && n > pn) {
    const t = `세 링을 다 채운 날이 ${n}일이에요. 지난주보다 ${n - pn}일 늘었어요`;
    out.push({ id: 'rings-week', tier: 3, marks: ['智', '金', '體'], score: 0.5 + (n - pn) / 7, text: t, plain: t });
  } else if (n >= R.ringDays) {
    const t = `세 링을 다 채운 날이 ${n}일이에요`;
    out.push({ id: 'rings-week', tier: 3, marks: ['智', '金', '體'], score: n / 7, text: t, plain: t });
  }
  if (v.streak >= R.ringStreak) {
    const t = `세 링을 ${v.streak}일 연속 다 채웠어요`;
    out.push({ id: 'rings-streak', tier: 3, marks: ['智', '金', '體'], score: 0.4 + Math.min(1, v.streak / 14), text: t, plain: t });
  }
  return out;
}

/** 이번 주 한 문장 후보 전부. 고르는 순서대로 정렬해 돌려준다 */
export function weeklyCandidates(data: WeeklyData, v: WeekView): Candidate[] {
  const R = WEEKLY_RULES;
  const days = findingDays(data.ledger, data.health, data.growth, rangeDays(v.week.first, v.cut));
  const out: Candidate[] = [];
  for (const f of v.findings) {
    const c = findingCandidate(f, weekEcho(f, days));
    if (c) out.push(c);
  }
  out.push(...changeCandidates(v));
  // 잠은 두 주 모두 잰 밤이 넉넉할 때만
  const s = v.cur.health?.sleepAvg, ps = v.prev.health?.sleepAvg;
  if (s != null && ps != null && ps < R.sleepPrevMax && s - ps >= R.sleepGain
    && sleepNights(data.health, v.week.first, v.cut) >= R.sleepNights
    && sleepNights(data.health, v.prev.first, v.prev.last) >= R.sleepNights) {
    out.push({ id: 'sleep-up', tier: 2, marks: ['體'], score: Math.min(1, (s - ps) / 1.5), text: `잠을 지난주보다 평균 ${hm((s - ps) * 60)} 더 잤어요`, plain: `잠을 지난주보다 평균 ${hm((s - ps) * 60)} 더 잤어요` });
  }
  out.push(...ringCandidates(v));
  return rank(out);
}

/** 단계(함께 본 것, 지난주보다, 링) 먼저, 같은 단계에서는 점수, 같으면 이름 순 */
export function rank(list: Candidate[]): Candidate[] {
  return list.slice().sort((a, b) => a.tier - b.tier || b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export interface WeeklyPick {
  head: Candidate;
  /** 아래에 붙이는 다른 후보들 (공간이 겹치지 않게 먼저) */
  more: Candidate[];
}

/**
 * 한 문장을 고른다. lastId는 지난주에 고른 후보 (같은 이야기를 두 주 연속 하지 않는다).
 * 후보가 없으면 null (약한 문장을 보내느니 조용히 있는다).
 */
export function pickWeekly(cands: Candidate[], lastId: string | null): WeeklyPick | null {
  const ranked = rank(cands);
  const lastFam = lastId ? familyOf(lastId) : undefined;
  const head = ranked.find((c) => c.id !== lastId && (!lastFam || c.family !== lastFam));
  if (!head) return null;
  const fam = new Set(head.family ? [head.family] : []);
  const rest = ranked.filter((c) => {
    if (c === head) return false;
    if (!c.family) return true;
    if (fam.has(c.family)) return false;
    fam.add(c.family);
    return true;
  });
  const seen = new Set<Mark>(head.marks);
  const more: Candidate[] = [];
  for (const c of rest) if (c.marks.some((m) => !seen.has(m))) { more.push(c); c.marks.forEach((m) => seen.add(m)); }
  for (const c of rest) if (!more.includes(c)) more.push(c);
  return { head, more: more.slice(0, 4) };
}

export interface WeeklyLine { mark: Mark | '링'; text: string }

export interface WeeklyResult {
  week: Week;
  cut: string;
  /** 고른 후보. 기록이 모자라면 null */
  head: Candidate | null;
  /** 보여 줄 한 문장 (잔고를 숨겼으면 금액 없이) */
  text: string | null;
  basis: string | null;
  /** 아래 3~5줄 */
  lines: WeeklyLine[];
  /** 기록이 모자란 이유 (화면 안내용) */
  quiet: null | 'early' | 'sparse' | 'none';
}

/** 다른 후보가 모자랄 때 채우는 담담한 사실 줄 (금액 없이) */
function factLines(v: WeekView): WeeklyLine[] {
  const out: WeeklyLine[] = [];
  const g = v.cur.growth, h = v.cur.health, m = v.cur.money;
  if (g?.minutes) out.push({ mark: '智', text: `공부 ${hm(g.minutes)}, ${g.studyDays}일 했어요` });
  else if (g?.reviews) out.push({ mark: '智', text: `복습 카드 ${g.reviews}장을 넘겼어요` });
  if (m?.recordDays) out.push({ mark: '金', text: `가계부를 ${m.recordDays}일 적었어요` });
  if (h?.workoutDays) out.push({ mark: '體', text: `운동한 날 ${h.workoutDays}일` });
  if (h?.sleepAvg != null) out.push({ mark: '體', text: `평균 ${num1(h.sleepAvg)}시간 잤어요` });
  if (v.rings) out.push({ mark: '링', text: `세 링을 다 채운 날 ${v.rings}일` });
  return out;
}

/** 주 하나의 한 문장과 아래 줄들 */
export function weeklyResult(data: WeeklyData, week: Week, today: string, opts: { hidden: boolean; lastId: string | null }): WeeklyResult {
  const R = WEEKLY_RULES;
  const empty = (quiet: WeeklyResult['quiet'], v?: WeekView): WeeklyResult => ({
    week, cut: v?.cut || (today < week.last ? today : week.last), head: null, text: null, basis: null,
    lines: v ? factLines(v).slice(0, 5) : [], quiet,
  });
  if (today < week.first) return empty('early');
  const v = weekView(data, week, today);
  if (v.elapsed < R.minElapsed) return empty('early', v);
  if (v.activeDays < R.minActiveDays) return empty(v.activeDays ? 'sparse' : 'none', v);
  const pick = pickWeekly(weeklyCandidates(data, v), opts.lastId);
  if (!pick) return empty('sparse', v);
  const say = (c: Candidate) => (opts.hidden ? c.plain : c.text);
  const lines: WeeklyLine[] = pick.more.map((c) => ({ mark: c.marks.length > 1 ? (c.marks.length === 3 ? '링' : c.marks[1]) : c.marks[0], text: say(c) }));
  for (const f of factLines(v)) {
    if (lines.length >= 5) break;
    if (lines.length >= 3 && lines.some((l) => l.mark === f.mark)) continue;
    if (!lines.some((l) => l.mark === f.mark && l.text === f.text)) lines.push(f);
  }
  return { week, cut: v.cut, head: pick.head, text: say(pick.head), basis: pick.head.basis || null, lines: lines.slice(0, 5), quiet: null };
}

// ───────── 알림 ─────────

export const WEEKLY_TITLE = '이번 주 잘살자';

/** 예약 목록에 넣을 알림. 다음 날 낮까지 늦게라도 보낸다 */
export function weeklyNote(r: WeeklyResult, send: string, p: WeeklyPrefs): ScheduledNote | null {
  if (!r.text) return null;
  return {
    key: `weekly_${r.week.first}`,
    at: send,
    time: p.time,
    until: addDays(send, 1),
    title: WEEKLY_TITLE,
    body: r.text,
    url: `/?action=weekly&w=${r.week.first}`,
    group: 'weekly',
  };
}

/** 고른 후보 기록 (주의 첫날 → 후보 id). 최근 8주만 */
export function rememberPick(log: Record<string, string>, weekFirst: string, id: string | null): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(log || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'string') next[k] = v;
  if (id) next[weekFirst] = id; else delete next[weekFirst];
  return Object.fromEntries(Object.entries(next).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 8));
}

/** 지난주에 고른 후보 id */
export const lastPick = (log: Record<string, string>, weekFirst: string): string | null => (log || {})[addDays(weekFirst, -7)] || null;

/** 허브 카드를 보여 줄 때: 일요일 18시부터 월요일 끝까지. 보여 줄 주도 함께 */
export function hubCardWeek(now: Date): Week | null {
  const d = now.getDay();
  if (!((d === 0 && now.getHours() >= 18) || d === 1)) return null;
  const t = keyOf(now);
  const p = periodOf('week', d === 1 ? addDays(t, -1) : t);
  return { first: p.first, last: p.last };
}
