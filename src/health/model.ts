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
    prefs: { onboardingDismissed: false, seenBadges: [] },
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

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
    prefs: {
      ...base.prefs,
      ...(isObj(r.prefs) ? r.prefs : {}),
      seenBadges: isObj(r.prefs) && Array.isArray(r.prefs.seenBadges) ? (r.prefs.seenBadges as string[]) : [],
    },
  };
}

export function hasContent(d: HealthData): boolean {
  return Object.keys(d.weights).length > 0 || d.exercises.length > 0 || Object.keys(d.water).length > 0 || Object.keys(d.sleep || {}).length > 0
    || Object.keys(d.journal).length > 0 || d.profile.goalWeight != null;
}

export const uid = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
