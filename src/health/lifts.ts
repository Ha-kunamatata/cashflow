// 근력 운동 계산 — 순수 함수만 둔다 (테스트 대상)
//
// 추정 1RM(e1RM)은 Epley 공식 무게 × (1 + 횟수 / 30)을 쓴다.
//  - 1회는 들어 올린 무게 그대로
//  - 13회 이상은 오차가 커서 e1RM과 e1RM 기록(PR)에서 뺀다 (볼륨에는 그대로 넣는다)
//  - 맨몸(0kg) 세트도 e1RM이 없다
import * as D from './date';
import type { HealthData, LiftSet } from './model';

export const E1RM_MAX_REPS = 12;

/** 종목 비교용 키: 공백과 대소문자 차이를 무시 */
export const moveKey = (s: string): string => s.replace(/\s+/g, '').toLowerCase();

/** 하체 종목 키워드 (증량 폭을 크게) */
export const LOWER_KEYWORDS = ['스쿼트', '데드리프트', '레그프레스', '런지', '힙쓰러스트', '레그컬', '레그익스텐션', '카프', 'squat', 'deadlift', 'legpress', 'lunge'];
export const isLower = (move: string): boolean => {
  const k = moveKey(move);
  return LOWER_KEYWORDS.some((w) => k.includes(w));
};

/** 자주 하는 종목 (기록이 없을 때 고르기 쉽게) */
export const COMMON_MOVES = ['벤치프레스', '스쿼트', '데드리프트', '오버헤드프레스', '바벨로우', '랫풀다운', '레그프레스', '덤벨컬', '풀업', '런지'];

/** Epley 추정 1RM. 계산하지 않는 경우 null */
export function e1rm(kg: number, reps: number): number | null {
  if (!(kg > 0) || !(reps >= 1) || reps > E1RM_MAX_REPS) return null;
  return reps === 1 ? kg : kg * (1 + reps / 30);
}

/** 원판 단위로 반올림. 20kg 미만(덤벨 등)은 1.25kg, 그 이상은 2.5kg */
export function roundLoad(v: number, mode: 'nearest' | 'down' = 'nearest', step = v < 20 ? 1.25 : 2.5): number {
  if (!(v > 0)) return 0;
  const n = v / step;
  const r = mode === 'down' ? Math.floor(n + 1e-9) : Math.round(n);
  return +(r * step).toFixed(2);
}

/** 무게 표시: 불필요한 소수점 없이 */
export const fmtKg = (v: number): string => String(+v.toFixed(2));

export interface Session { date: string; sets: LiftSet[] }

/** 한 종목의 세션 목록 (날짜 오름차순) */
export function sessions(h: HealthData, move: string): Session[] {
  const key = moveKey(move);
  return Object.keys(h.lifts || {}).sort()
    .map((date) => ({ date, sets: h.lifts[date].filter((s) => moveKey(s.move) === key) }))
    .filter((s) => s.sets.length > 0);
}

export const volumeOf = (sets: LiftSet[]): number => sets.reduce((a, s) => a + s.kg * s.reps, 0);

export interface SessionStats {
  volume: number;
  sets: number;
  reps: number;
  topKg: number;
  bestE1rm: number | null;
}

export function sessionStats(sets: LiftSet[]): SessionStats {
  let best: number | null = null;
  for (const s of sets) {
    const e = e1rm(s.kg, s.reps);
    if (e != null && (best == null || e > best)) best = e;
  }
  return {
    volume: volumeOf(sets),
    sets: sets.length,
    reps: sets.reduce((a, s) => a + s.reps, 0),
    topKg: sets.reduce((a, s) => Math.max(a, s.kg), 0),
    bestE1rm: best,
  };
}

export interface E1rmPoint { date: string; e1rm: number; best: number }

/** 세션별 최고 e1RM과 그때까지의 최고 기록 */
export function e1rmSeries(h: HealthData, move: string): E1rmPoint[] {
  const out: E1rmPoint[] = [];
  let best = 0;
  for (const s of sessions(h, move)) {
    const e = sessionStats(s.sets).bestE1rm;
    if (e == null) continue;
    best = Math.max(best, e);
    out.push({ date: s.date, e1rm: e, best });
  }
  return out;
}

export interface PR { e1rm: boolean; repMax: boolean; prevE1rm: number | null; prevKg: number | null }

/**
 * 새 세트가 기록을 깼는지 판단. 이전 기록이 있을 때만 PR로 본다 (첫 세트는 축하하지 않음).
 *  - e1RM: 이전 모든 세트의 최고 e1RM보다 높으면
 *  - 횟수별 최고 무게: 같은 횟수 이상 해낸 이전 세트들의 최고 무게보다 무거우면
 */
export function checkPR(prior: LiftSet[], set: Pick<LiftSet, 'kg' | 'reps'>): PR {
  let prevE: number | null = null;
  let prevKg: number | null = null;
  for (const p of prior) {
    const e = e1rm(p.kg, p.reps);
    if (e != null && (prevE == null || e > prevE)) prevE = e;
    if (p.reps >= set.reps && (prevKg == null || p.kg > prevKg)) prevKg = p.kg;
  }
  const e = e1rm(set.kg, set.reps);
  return {
    e1rm: e != null && prevE != null && e > prevE + 1e-9,
    repMax: set.kg > 0 && prevKg != null && set.kg > prevKg + 1e-9,
    prevE1rm: prevE,
    prevKg,
  };
}

/** 한 종목에서 이 세트보다 앞선 세트들 (이전 날짜 전부와 같은 날 앞 순서) */
export function priorSets(h: HealthData, move: string, date: string, beforeId?: string): LiftSet[] {
  const key = moveKey(move);
  const out: LiftSet[] = [];
  for (const d of Object.keys(h.lifts || {}).sort()) {
    if (d > date) break;
    for (const s of h.lifts[d]) {
      if (d === date && beforeId != null && s.id === beforeId) return out;
      if (moveKey(s.move) === key) out.push(s);
    }
  }
  return out;
}

/** 그날 세트 중 기록을 깬 세트 id */
export function prIdsOn(h: HealthData, date: string): Set<string> {
  const ids = new Set<string>();
  for (const s of h.lifts?.[date] || []) {
    const pr = checkPR(priorSets(h, s.move, date, s.id), s);
    if (pr.e1rm || pr.repMax) ids.add(s.id);
  }
  return ids;
}

export interface Bests {
  e1rm: { value: number; date: string; kg: number; reps: number } | null;
  heaviest: { kg: number; reps: number; date: string } | null;
  volume: { value: number; date: string } | null;
  repMax: { reps: number; kg: number; date: string }[]; // 1, 3, 5, 8, 10회 최고 무게
}

export function bests(h: HealthData, move: string): Bests {
  const r: Bests = { e1rm: null, heaviest: null, volume: null, repMax: [] };
  const rm = new Map<number, { kg: number; date: string }>();
  const REPS = [1, 3, 5, 8, 10];
  for (const s of sessions(h, move)) {
    const vol = volumeOf(s.sets);
    if (vol > 0 && (!r.volume || vol > r.volume.value)) r.volume = { value: vol, date: s.date };
    for (const x of s.sets) {
      const e = e1rm(x.kg, x.reps);
      if (e != null && (!r.e1rm || e > r.e1rm.value)) r.e1rm = { value: e, date: s.date, kg: x.kg, reps: x.reps };
      if (x.kg > 0 && (!r.heaviest || x.kg > r.heaviest.kg)) r.heaviest = { kg: x.kg, reps: x.reps, date: s.date };
      for (const n of REPS) {
        if (x.kg > 0 && x.reps >= n && (!rm.has(n) || x.kg > rm.get(n)!.kg)) rm.set(n, { kg: x.kg, date: s.date });
      }
    }
  }
  r.repMax = REPS.filter((n) => rm.has(n)).map((n) => ({ reps: n, ...rm.get(n)! }));
  return r;
}

/** 기록에 있는 종목들: 최근에 한 순서, 같은 날이면 세트가 많은 순 */
export function movesFromHistory(h: HealthData): { name: string; last: string; sessions: number }[] {
  const m = new Map<string, { name: string; last: string; sessions: number }>();
  for (const date of Object.keys(h.lifts || {}).sort()) {
    const seen = new Set<string>();
    for (const s of h.lifts[date]) {
      const k = moveKey(s.move);
      const cur = m.get(k) || { name: s.move, last: date, sessions: 0 };
      cur.name = s.move; // 가장 최근 표기를 쓴다
      cur.last = date;
      if (!seen.has(k)) { cur.sessions++; seen.add(k); }
      m.set(k, cur);
    }
  }
  return [...m.values()].sort((a, b) => (a.last !== b.last ? (a.last < b.last ? 1 : -1) : b.sessions - a.sessions));
}

export interface WeekVolume { week: string; volume: number; sets: number; byMove: Record<string, number> }

/** 최근 n주(월요일 시작) 주간 볼륨. move를 주면 그 종목만 */
export function weeklyVolume(h: HealthData, end: string, weeks = 8, move?: string): WeekVolume[] {
  const last = D.weekStart(end);
  const first = D.add(last, -7 * (weeks - 1));
  const out: WeekVolume[] = Array.from({ length: weeks }, (_, i) => ({ week: D.add(first, 7 * i), volume: 0, sets: 0, byMove: {} }));
  const key = move != null ? moveKey(move) : null;
  for (const [date, list] of Object.entries(h.lifts || {})) {
    if (date < first || date > D.add(last, 6) || date > end) continue;
    const w = out[Math.floor(D.diff(first, D.weekStart(date)) / 7)];
    if (!w) continue;
    for (const s of list) {
      if (key != null && moveKey(s.move) !== key) continue;
      const v = s.kg * s.reps;
      w.volume += v;
      w.sets++;
      w.byMove[s.move] = (w.byMove[s.move] || 0) + v;
    }
  }
  return out;
}

/** 볼륨 추세: 최근 4주 합과 그 전 4주 합 비교. 비교할 수 없으면 null */
export function volumeTrend(weeks: WeekVolume[]): { recent: number; before: number; change: number } | null {
  if (weeks.length < 8) return null;
  const sum = (xs: WeekVolume[]) => xs.reduce((a, w) => a + w.volume, 0);
  const before = sum(weeks.slice(-8, -4));
  const recent = sum(weeks.slice(-4));
  if (before <= 0) return null;
  return { recent, before, change: (recent - before) / before };
}

export interface Suggestion {
  kind: 'up' | 'same' | 'deload' | 'reps' | 'none';
  kg: number;
  reps: number;
  sets: number;
  reason: string;
}

/**
 * 세션 하나가 목표 횟수를 모두 채웠는지.
 * 세트 수가 가장 많은 무게(같으면 더 무거운 쪽)를 본 세트로 본다. 그래서 워밍업이나
 * 마지막에 한 번 든 무거운 세트는 판단에서 빠진다. 본 세트 중 첫 세트의 횟수가 목표다.
 */
export function sessionHit(sets: LiftSet[]): { hit: boolean; kg: number; target: number; work: LiftSet[] } {
  const count = new Map<number, number>();
  for (const s of sets) count.set(s.kg, (count.get(s.kg) || 0) + 1);
  let top = 0, best = 0;
  for (const [kg, c] of count) if (c > best || (c === best && kg > top)) { top = kg; best = c; }
  const work = sets.filter((s) => s.kg === top);
  const target = work[0]?.reps ?? 0;
  return { hit: work.every((s) => s.reps >= target), kg: top, target, work };
}

/**
 * 다음 세션 제안 (지난 세션 기준, 단순하고 설명 가능한 규칙)
 *  1) 본 세트를 모두 목표 횟수만큼 했으면 증량: 상체 +2.5kg, 하체 +5kg (20kg 미만은 절반)
 *  2) 3번 연속 못 채웠으면 약 10% 디로드
 *  3) 그 밖에는 같은 무게로 다시
 *  맨몸 운동(0kg)은 무게 대신 횟수를 1회 늘린다.
 */
export function suggestNext(list: Session[]): Suggestion {
  const last = list[list.length - 1];
  if (!last) return { kind: 'none', kg: 0, reps: 0, sets: 0, reason: '첫 기록이에요. 편하게 할 수 있는 무게로 시작해 보세요.' };
  const cur = sessionHit(last.sets);
  const sets = cur.work.length;
  const when = D.short(last.date);
  if (cur.kg <= 0) {
    return cur.hit
      ? { kind: 'reps', kg: 0, reps: cur.target + 1, sets, reason: `${when}에 ${sets}세트 모두 ${cur.target}회를 채웠어요. 세트마다 1회씩 늘려 보세요.` }
      : { kind: 'same', kg: 0, reps: cur.target, sets, reason: `${when}에 목표 ${cur.target}회를 다 채우지 못했어요. 같은 횟수로 다시 해 봐요.` };
  }
  if (cur.hit) {
    const lower = isLower(last.sets[0].move);
    const inc = (lower ? 5 : 2.5) / (cur.kg < 20 ? 2 : 1);
    const next = roundLoad(cur.kg + inc);
    return {
      kind: 'up', kg: next, reps: cur.target, sets,
      reason: `${when}에 ${fmtKg(cur.kg)}kg으로 ${sets}세트 모두 ${cur.target}회를 채웠어요. ${lower ? '하체' : '상체'} 종목이라 ${fmtKg(next - cur.kg)}kg 올려요.`,
    };
  }
  // 연속으로 못 채운 세션 수 (최근부터)
  let miss = 0;
  for (let i = list.length - 1; i >= 0 && !sessionHit(list[i].sets).hit; i--) miss++;
  if (miss >= 3) {
    const next = Math.min(roundLoad(cur.kg * 0.9), roundLoad(cur.kg - 0.01, 'down'));
    return {
      kind: 'deload', kg: next, reps: cur.target, sets,
      reason: `${miss}번 연속 목표 횟수를 못 채웠어요. 약 10% 낮춘 ${fmtKg(next)}kg으로 자세를 다지고 다시 올려 봐요.`,
    };
  }
  const best = Math.min(...cur.work.map((s) => s.reps));
  return {
    kind: 'same', kg: cur.kg, reps: cur.target, sets,
    reason: `${when}에 ${fmtKg(cur.kg)}kg 목표 ${cur.target}회 중 가장 적게 한 세트가 ${best}회였어요. 같은 무게로 모든 세트를 채워 봐요.`,
  };
}
