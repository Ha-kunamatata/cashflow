// 건강 모듈 데이터 모델
export interface Exercise {
  id: string;
  name: string;
  target: number;
  unit: string;
  days: number[]; // 0=일 … 6=토
  createdOn: string | null;
  archivedOn: string | null;
}

export interface ExerciseLog {
  done: boolean;
  value?: number;
}

export interface BodyMeasure {
  fat?: number | null; // 체지방률 %
  muscle?: number | null; // 골격근량 kg
  waist?: number | null; // 허리둘레 cm
}

export interface JournalEntry {
  mood?: number | null; // 1~5
  note?: string;
}

/** 근력 운동 한 세트 */
export interface LiftSet {
  id: string;
  move: string; // 종목 이름 (예: 벤치프레스)
  kg: number; // 0이면 맨몸
  reps: number; // 1~100
  rpe?: number; // 체감 강도 5~10 (0.5 단위)
  note?: string;
}

export const LIFT_LIMITS = { kg: 1000, reps: 100, move: 30, note: 100, setsPerDay: 200 };

export interface HealthProfile {
  height: number | null;
  startWeight: number | null;
  startDate: string | null;
  goalWeight: number | null;
  goalDate: string | null;
  waterGoal: number; // 하루 목표 잔 수 (1잔=250ml)
  sleepGoal: number; // 하루 목표 수면 시간
  milestoneStep: number; // 중간 목표 간격 kg
}

export interface HealthData {
  version: 2;
  updatedAt: number;
  profile: HealthProfile;
  exercises: Exercise[];
  weights: Record<string, number>;
  logs: Record<string, Record<string, ExerciseLog>>;
  body: Record<string, BodyMeasure>;
  water: Record<string, number>;
  sleep: Record<string, number>; // 잠잔 시간 (시간, 0.5 단위)
  journal: Record<string, JournalEntry>;
  lifts: Record<string, LiftSet[]>; // 날짜별 근력 운동 세트 (기록 순서대로)
  prefs: { onboardingDismissed: boolean; seenBadges: string[] };
}

export function emptyHealth(): HealthData {
  return {
    version: 2,
    updatedAt: 0,
    profile: {
      height: null, startWeight: null, startDate: null, goalWeight: null, goalDate: null,
      waterGoal: 8, sleepGoal: 7, milestoneStep: 2,
    },
    exercises: [],
    weights: {},
    logs: {},
    body: {},
    water: {},
    sleep: {},
    journal: {},
    lifts: {},
    prefs: { onboardingDismissed: false, seenBadges: [] },
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 종목 이름 정리: 앞뒤 공백 제거, 연속 공백 하나로, 길이 제한 */
export const cleanMove = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, LIFT_LIMITS.move);

/** 세트 하나를 검증하고 범위를 맞춘다. 쓸 수 없으면 null */
export function normalizeLiftSet(raw: unknown): LiftSet | null {
  if (!isObj(raw)) return null;
  const move = cleanMove(raw.move);
  const kg = Number(raw.kg);
  const reps = Math.round(Number(raw.reps));
  if (!move || !Number.isFinite(kg) || !Number.isFinite(reps)) return null;
  if (kg < 0 || kg > LIFT_LIMITS.kg || reps < 1 || reps > LIFT_LIMITS.reps) return null;
  const set: LiftSet = {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : uid(),
    move,
    kg: Math.round(kg * 100) / 100,
    reps,
  };
  const rpe = Number(raw.rpe);
  if (raw.rpe != null && Number.isFinite(rpe) && rpe >= 5 && rpe <= 10) set.rpe = Math.round(rpe * 2) / 2;
  if (typeof raw.note === 'string' && raw.note.trim()) set.note = raw.note.trim().slice(0, LIFT_LIMITS.note);
  return set;
}

function normalizeLifts(raw: unknown): HealthData['lifts'] {
  const out: HealthData['lifts'] = {};
  if (!isObj(raw)) return out;
  for (const [date, list] of Object.entries(raw)) {
    if (!DATE_RE.test(date) || !Array.isArray(list)) continue;
    const sets = list.slice(0, LIFT_LIMITS.setsPerDay).map(normalizeLiftSet).filter((x): x is LiftSet => !!x);
    if (sets.length) out[date] = sets;
  }
  return out;
}

/** 저장/클라우드/백업 데이터를 현재 형식으로 맞춤 (체중 관리 v1 백업도 허용) */
export function normalizeHealth(raw: unknown): HealthData {
  const base = emptyHealth();
  if (!isObj(raw)) return base;
  const r = raw as Partial<HealthData> & Record<string, unknown>;
  const weights: Record<string, number> = {};
  if (isObj(r.weights)) {
    for (const [k, v] of Object.entries(r.weights)) {
      const n = Number(v);
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(n)) weights[k] = n;
    }
  }
  const exercises = Array.isArray(r.exercises)
    ? r.exercises.filter((e) => isObj(e) && typeof e.id === 'string' && typeof e.name === 'string').map((e) => ({
      id: e.id,
      name: e.name,
      target: Number(e.target) || 1,
      unit: typeof e.unit === 'string' ? e.unit : '회',
      days: Array.isArray(e.days) ? e.days.map(Number).filter((d) => d >= 0 && d <= 6) : [0, 1, 2, 3, 4, 5, 6],
      createdOn: e.createdOn ?? null,
      archivedOn: e.archivedOn ?? null,
    }))
    : [];
  return {
    ...base,
    updatedAt: Number(r.updatedAt) || 0,
    profile: { ...base.profile, ...(isObj(r.profile) ? r.profile : {}) },
    exercises,
    weights,
    logs: isObj(r.logs) ? (r.logs as HealthData['logs']) : {},
    body: isObj(r.body) ? (r.body as HealthData['body']) : {},
    water: isObj(r.water) ? (r.water as HealthData['water']) : {},
    sleep: isObj(r.sleep)
      ? Object.fromEntries(Object.entries(r.sleep).filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 24).map(([k, v]) => [k, Number(v)]))
      : {},
    journal: isObj(r.journal) ? (r.journal as HealthData['journal']) : {},
    lifts: normalizeLifts(r.lifts),
    prefs: {
      ...base.prefs,
      ...(isObj(r.prefs) ? r.prefs : {}),
      seenBadges: isObj(r.prefs) && Array.isArray(r.prefs.seenBadges) ? (r.prefs.seenBadges as string[]) : [],
    },
  };
}

export function hasContent(d: HealthData): boolean {
  return Object.keys(d.weights).length > 0 || d.exercises.length > 0 || Object.keys(d.water).length > 0 || Object.keys(d.sleep || {}).length > 0
    || Object.keys(d.journal).length > 0 || Object.keys(d.lifts || {}).length > 0 || d.profile.goalWeight != null;
}

export const uid = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
