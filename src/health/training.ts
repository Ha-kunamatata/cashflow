// 근력 운동 심화 — 루틴, 휴식 시간, 부위별 주간 세트, 날짜별 요약. 순수 함수만 둔다 (테스트 대상)
import * as D from './date';
import { e1rm, moveKey, volumeOf } from './lifts';
import type { HealthData, LiftSet, MuscleGroup, Routine, RoutineItem } from './model';
import { REST_LIMITS } from './model';

// ---------- 루틴 ----------

/** 한 번에 추가할 수 있는 추천 루틴 */
export const ROUTINE_TEMPLATES: { key: string; name: string; desc: string; items: RoutineItem[] }[] = [
  {
    key: 'upper-a', name: '상체 A', desc: '가슴과 등, 어깨, 팔',
    items: [
      { move: '벤치프레스', sets: 4, reps: 8 },
      { move: '바벨로우', sets: 4, reps: 8 },
      { move: '오버헤드프레스', sets: 3, reps: 10 },
      { move: '랫풀다운', sets: 3, reps: 10 },
      { move: '덤벨컬', sets: 2, reps: 12 },
      { move: '케이블 푸시다운', sets: 2, reps: 12 },
    ],
  },
  {
    key: 'lower-a', name: '하체 A', desc: '앞뒤 허벅지와 엉덩이, 종아리',
    items: [
      { move: '스쿼트', sets: 4, reps: 6 },
      { move: '루마니안 데드리프트', sets: 3, reps: 8 },
      { move: '레그프레스', sets: 3, reps: 10 },
      { move: '레그컬', sets: 3, reps: 12 },
      { move: '카프레이즈', sets: 3, reps: 15 },
    ],
  },
  {
    key: 'full', name: '전신 기본', desc: '주 3번 하기 좋은 전신 루틴',
    items: [
      { move: '스쿼트', sets: 3, reps: 8 },
      { move: '벤치프레스', sets: 3, reps: 8 },
      { move: '바벨로우', sets: 3, reps: 8 },
      { move: '오버헤드프레스', sets: 2, reps: 10 },
      { move: '행잉 레그레이즈', sets: 2, reps: 12 },
    ],
  },
];

export interface ItemProgress { item: RoutineItem; done: number; complete: boolean }

/**
 * 그날 기록과 루틴을 맞춰 종목별 진행 상황을 낸다.
 * 같은 종목이 루틴에 두 번 있으면 앞쪽부터 세트를 채운다.
 */
export function routineProgress(r: Routine, day: LiftSet[]): ItemProgress[] {
  const left = new Map<string, number>();
  for (const s of day) left.set(moveKey(s.move), (left.get(moveKey(s.move)) || 0) + 1);
  return r.items.map((item) => {
    const k = moveKey(item.move);
    const have = left.get(k) || 0;
    const done = Math.min(have, item.sets);
    left.set(k, have - done);
    return { item, done, complete: done >= item.sets };
  });
}

/** 다음에 할 종목 위치: from부터 앞으로 보고, 없으면 처음부터. 모두 끝났으면 -1 */
export function nextOpenItem(progress: ItemProgress[], from = 0): number {
  const n = progress.length;
  for (let i = 0; i < n; i++) {
    const j = (from + i) % n;
    if (!progress[j].complete) return j;
  }
  return -1;
}

/** 루틴 전체 세트 수 */
export const routineSetCount = (r: Routine): number => r.items.reduce((a, it) => a + it.sets, 0);

// ---------- 휴식 시간 ----------

export type RestKind = 'heavy' | 'compound' | 'isolation';

const HEAVY = ['스쿼트', '데드리프트', '레그프레스', '핵스쿼트', 'squat', 'deadlift', 'legpress'];
const ISOLATION = ['컬', '레이즈', '플라이', '익스텐션', '푸시다운', '킥백', '크런치', '플랭크', '카프', '페이스풀', '펙덱', '슈러그',
  'curl', 'raise', 'fly', 'extension', 'pushdown', 'kickback', 'crunch', 'plank', 'calf'];

/** 종목 종류: 큰 하체 복합 운동, 그 밖의 복합 운동, 고립 운동 */
export function restKind(move: string): RestKind {
  const k = moveKey(move);
  // 레그컬, 레그익스텐션은 하체여도 고립 운동
  if (ISOLATION.some((w) => k.includes(w))) return 'isolation';
  if (HEAVY.some((w) => k.includes(w))) return 'heavy';
  return 'compound';
}

export const REST_DEFAULT: Record<RestKind, number> = { heavy: 180, compound: 120, isolation: 60 };

/** 종목별 휴식 시간(초): 사용자가 맞춘 값이 있으면 그 값 */
export function restFor(h: Pick<HealthData, 'liftRest'>, move: string): number {
  const own = h.liftRest?.[moveKey(move)];
  return own != null ? own : REST_DEFAULT[restKind(move)];
}

export const clampRest = (sec: number): number => Math.max(REST_LIMITS.min, Math.min(REST_LIMITS.max, Math.round(sec)));

export interface RestTimer { move: string; start: number; dur: number }

/** 남은 시간(초, 올림). 끝났으면 0 이하 (지난 시간만큼 음수) */
export function restLeft(t: RestTimer, now: number): number {
  const ms = t.start + t.dur * 1000 - now;
  return ms > 0 ? Math.ceil(ms / 1000) : Math.floor(ms / 1000);
}

/** 저장된 타이머 검증. 끝난 지 오래됐거나 이상하면 null */
export function normalizeRest(raw: unknown, now: number, keepMs = 5 * 60_000): RestTimer | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const start = Number(r.start), dur = Number(r.dur);
  const move = typeof r.move === 'string' ? r.move.slice(0, 30) : '';
  if (!Number.isFinite(start) || !Number.isFinite(dur) || dur < REST_LIMITS.min || dur > REST_LIMITS.max) return null;
  if (start > now + 60_000) return null; // 미래 시각은 시계가 틀린 것
  if (now - (start + dur * 1000) > keepMs) return null;
  return { move, start, dur: Math.round(dur) };
}

export const fmtClock = (sec: number): string => {
  const s = Math.abs(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// ---------- 부위 ----------

export const GROUP_LABEL: Record<MuscleGroup, string> = {
  chest: '가슴', back: '등', shoulders: '어깨', biceps: '이두', triceps: '삼두',
  quads: '앞허벅지', glutes: '엉덩이와 뒷허벅지', calves: '종아리', core: '코어',
};

/** 주간 세트 가이드를 적용하는 큰 부위 (종아리, 코어는 참고만) */
export const MAIN_GROUPS: MuscleGroup[] = ['chest', 'back', 'shoulders', 'quads', 'glutes', 'biceps', 'triceps'];
export const PUSH: MuscleGroup[] = ['chest', 'shoulders', 'triceps'];
export const PULL: MuscleGroup[] = ['back', 'biceps'];
export const WEEKLY_GUIDE = { min: 10, max: 20 };

export type Contrib = Partial<Record<MuscleGroup, number>>;

/**
 * 키워드 → 부위 기여도. 위에서부터 처음 맞는 규칙을 쓴다 (구체적인 것을 먼저).
 * 주동근은 1세트, 함께 쓰는 근육은 0.5세트로 센다.
 */
const RULES: [string[], Contrib][] = [
  [['레그레이즈', '행잉', '크런치', '싯업', '윗몸', '플랭크', '복근', '앱롤', 'crunch', 'plank', 'situp'], { core: 1 }],
  [['카프', 'calf'], { calves: 1 }],
  [['레그컬', 'legcurl', '루마니안', 'rdl', '스티프', '굿모닝', '힙쓰러스트', '힙스러스트', '힙thrust', 'hipthrust', '글루트', 'glute', '백익스텐션', '하이퍼'], { glutes: 1 }],
  [['데드리프트', 'deadlift'], { glutes: 1, back: 0.5 }],
  [['레그익스텐션', 'legextension'], { quads: 1 }],
  [['스쿼트', 'squat', '레그프레스', 'legpress', '런지', 'lunge', '스플릿', '스텝업'], { quads: 1, glutes: 0.5 }],
  [['업라이트로우', 'uprightrow', '리어', 'rear', '리버스플라이', '페이스풀', 'facepull', '레이즈', 'raise'], { shoulders: 1 }],
  [['클로즈그립', 'closegrip', '딥스', 'dip'], { triceps: 1, chest: 0.5 }],
  [['푸시다운', 'pushdown', '익스텐션', 'extension', '스컬', 'skull', '킥백', 'kickback', '삼두', 'tricep'], { triceps: 1 }],
  [['오버헤드', 'overhead', '밀리터리', 'military', '숄더프레스', 'shoulderpress', '아놀드', 'ohp'], { shoulders: 1, triceps: 0.5 }],
  [['플라이', 'fly', '펙덱', '크로스오버', 'crossover'], { chest: 1 }],
  [['벤치', 'bench', '체스트', 'chest', '푸시업', 'pushup', '팔굽혀', '인클라인', '디클라인'], { chest: 1, triceps: 0.5, shoulders: 0.5 }],
  [['풀업', 'pullup', '턱걸이', '친업', 'chinup', '랫풀', 'latpull', '풀다운', 'pulldown', '로우', 'row', '풀오버', 'pullover'], { back: 1, biceps: 0.5 }],
  [['슈러그', 'shrug'], { back: 1 }],
  [['컬', 'curl', '이두', 'bicep'], { biceps: 1 }],
];

/** 종목 이름으로 짐작한 부위. 모르면 null */
export function guessContrib(move: string): Contrib | null {
  const k = moveKey(move);
  if (!k) return null;
  for (const [words, c] of RULES) if (words.some((w) => k.includes(w))) return c;
  return null;
}

/** 종목의 부위 기여도: 사용자가 고른 부위가 있으면 그 부위 1세트 */
export function contribOf(h: Pick<HealthData, 'moveGroups'>, move: string): Contrib | null {
  const own = h.moveGroups?.[moveKey(move)];
  if (own) return { [own]: 1 };
  return guessContrib(move);
}

/** 종목의 주동 부위 (기여도가 가장 큰 부위) */
export function primaryGroup(h: Pick<HealthData, 'moveGroups'>, move: string): MuscleGroup | null {
  const c = contribOf(h, move);
  if (!c) return null;
  let best: MuscleGroup | null = null;
  for (const [g, v] of Object.entries(c) as [MuscleGroup, number][]) if (best == null || v > (c[best] ?? 0)) best = g;
  return best;
}

/**
 * 본 세트만 고른다: 그날 같은 종목 최고 무게의 60% 미만인 세트는 워밍업으로 보고 뺀다.
 * 맨몸 세트(0kg)는 모두 본 세트.
 */
export function workingSets(day: LiftSet[]): LiftSet[] {
  const top = new Map<string, number>();
  for (const s of day) top.set(moveKey(s.move), Math.max(top.get(moveKey(s.move)) || 0, s.kg));
  return day.filter((s) => s.kg <= 0 || s.kg >= (top.get(moveKey(s.move)) || 0) * 0.6 - 1e-9);
}

export interface GroupWeek {
  week: string; // 월요일
  sets: Record<MuscleGroup, number>;
  unknown: { move: string; sets: number }[]; // 부위를 모르는 종목
  total: number; // 본 세트 수 (부위 모르는 종목 포함)
}

/** 한 주(월요일 시작) 부위별 본 세트 수. end 이후 날짜는 세지 않는다 */
export function groupSetsForWeek(h: HealthData, date: string, end = date): GroupWeek {
  const week = D.weekStart(date);
  const sets = Object.fromEntries(([] as MuscleGroup[]).concat(MAIN_GROUPS, ['calves', 'core']).map((g) => [g, 0])) as Record<MuscleGroup, number>;
  const unknown = new Map<string, { move: string; sets: number }>();
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const d = D.add(week, i);
    if (d > end) break;
    for (const s of workingSets(h.lifts?.[d] || [])) {
      total++;
      const c = contribOf(h, s.move);
      if (!c) {
        const k = moveKey(s.move);
        const u = unknown.get(k) || { move: s.move, sets: 0 };
        u.sets++;
        unknown.set(k, u);
        continue;
      }
      for (const [g, v] of Object.entries(c) as [MuscleGroup, number][]) sets[g] += v;
    }
  }
  return { week, sets, unknown: [...unknown.values()], total };
}

export type GroupStatus = 'none' | 'low' | 'ok' | 'high';
export const groupStatus = (n: number): GroupStatus =>
  n <= 0 ? 'none' : n < WEEKLY_GUIDE.min ? 'low' : n > WEEKLY_GUIDE.max ? 'high' : 'ok';

/** 가이드보다 적게 한 큰 부위 (적은 순) */
export function underTrained(w: GroupWeek): { group: MuscleGroup; sets: number; need: number }[] {
  return MAIN_GROUPS.filter((g) => w.sets[g] < WEEKLY_GUIDE.min)
    .map((g) => ({ group: g, sets: w.sets[g], need: Math.ceil(WEEKLY_GUIDE.min - w.sets[g]) }))
    .sort((a, b) => a.sets - b.sets);
}

export interface Balance { push: number; pull: number; ratio: number | null; verdict: 'none' | 'ok' | 'push' | 'pull' }

/** 미는 운동(가슴, 어깨, 삼두)과 당기는 운동(등, 이두) 세트 비율. 1.5배 넘게 차이 나면 치우침 */
export function pushPull(w: GroupWeek): Balance {
  const push = PUSH.reduce((a, g) => a + w.sets[g], 0);
  const pull = PULL.reduce((a, g) => a + w.sets[g], 0);
  if (push + pull < 4) return { push, pull, ratio: pull > 0 ? push / pull : null, verdict: 'none' };
  if (pull <= 0) return { push, pull, ratio: null, verdict: 'push' };
  const ratio = push / pull;
  return { push, pull, ratio, verdict: ratio > 1.5 ? 'push' : ratio < 1 / 1.5 ? 'pull' : 'ok' };
}

/** 세트 수 표시: 0.5 단위까지 */
export const fmtSets = (n: number): string => String(Math.round(n * 2) / 2);

// ---------- 날짜별 요약 (기록 화면) ----------

export interface DaySummary { sets: number; volume: number; prs: number; moves: number }

/**
 * 모든 날짜의 근력 운동 요약을 한 번에 계산한다.
 * PR 판단은 lifts.checkPR과 같다 (이전 최고 e1RM 또는 같은 횟수 이상 최고 무게를 넘으면, 이전 기록이 있을 때만).
 */
export function liftDaySummaries(h: HealthData): Map<string, DaySummary> {
  const out = new Map<string, DaySummary>();
  const best = new Map<string, { e: number | null; kgAt: number[] }>(); // kgAt[r] = r회 이상 해낸 세트 중 최고 무게
  for (const date of Object.keys(h.lifts || {}).sort()) {
    const day = h.lifts[date];
    if (!day.length) continue;
    let prs = 0;
    for (const s of day) {
      const k = moveKey(s.move);
      let b = best.get(k);
      if (!b) { b = { e: null, kgAt: [] }; best.set(k, b); }
      const e = e1rm(s.kg, s.reps);
      const prevKg = b.kgAt[s.reps];
      const isE = e != null && b.e != null && e > b.e + 1e-9;
      const isRm = s.kg > 0 && prevKg != null && s.kg > prevKg + 1e-9;
      if (isE || isRm) prs++;
      if (e != null && (b.e == null || e > b.e)) b.e = e;
      for (let r = 1; r <= s.reps; r++) if (b.kgAt[r] == null || s.kg > b.kgAt[r]) b.kgAt[r] = s.kg;
    }
    out.set(date, { sets: day.length, volume: volumeOf(day), prs, moves: new Set(day.map((s) => moveKey(s.move))).size });
  }
  return out;
}
