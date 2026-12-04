// 성장(智) 모듈 데이터 모델: 공부, 자격증, 독서
export interface Subject {
  id: string;
  name: string;
  /** 색 번호 0~5 */
  color: number;
  archivedOn: string | null;
}

export interface Session {
  id: string;
  subjectId: string | null;
  minutes: number;
  /** 시작 시각 'HH:MM' (타이머로 잰 경우) */
  at?: string | null;
  note?: string;
}

export interface PlanItem {
  id: string;
  text: string;
  done: boolean;
  subjectId?: string | null;
}

export type GoalKind = 'exam' | 'hours' | 'custom';
export type GoalStatus = 'active' | 'passed' | 'failed' | 'done' | 'dropped';

export interface Step { id: string; text: string; done: boolean }

export interface Goal {
  id: string;
  kind: GoalKind;
  name: string;
  /** 이 과목 공부 시간만 센다 (없으면 전체) */
  subjectId: string | null;
  /** 시험일 또는 마감일 */
  date: string | null;
  /** 목표 공부 시간 (시간) */
  targetHours: number | null;
  createdOn: string;
  status: GoalStatus;
  closedOn: string | null;
  steps: Step[];
  memo?: string;
}

export type BookStatus = 'want' | 'reading' | 'done' | 'dropped';

export interface Book {
  id: string;
  title: string;
  author?: string;
  totalPages: number | null;
  page: number;
  status: BookStatus;
  addedOn: string;
  startedOn: string | null;
  finishedOn: string | null;
  rating: number | null;
  note?: string;
  /** 날짜별 그날 읽은 마지막 쪽 */
  pageLog: Record<string, number>;
}

export interface GrowthProfile {
  /** 하루 목표 공부 시간 (분) */
  dailyMin: number;
  /** 올해 읽을 책 권수 */
  yearBooks: number;
}

export interface GrowthData {
  version: 1;
  updatedAt: number;
  profile: GrowthProfile;
  subjects: Subject[];
  sessions: Record<string, Session[]>;
  plans: Record<string, PlanItem[]>;
  goals: Goal[];
  books: Book[];
  /** 주간 회고: 주 시작일(월) → 글 */
  reviews: Record<string, string>;
  prefs: { onboardingDismissed: boolean };
}

export function emptyGrowth(): GrowthData {
  return {
    version: 1,
    updatedAt: 0,
    profile: { dailyMin: 60, yearBooks: 12 },
    subjects: [],
    sessions: {},
    plans: {},
    goals: [],
    books: [],
    reviews: {},
    prefs: { onboardingDismissed: false },
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isDate = (k: string) => /^\d{4}-\d{2}-\d{2}$/.test(k);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const numOr = (v: unknown, d: number | null) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const dateOr = (v: unknown) => (typeof v === 'string' && isDate(v) ? v : null);
const arr = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);

function dayMap<T>(raw: unknown, item: (x: Record<string, unknown>) => T | null): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!isDate(k)) continue;
    const list = arr(v).map(item).filter((x): x is T => x != null);
    if (list.length) out[k] = list;
  }
  return out;
}

const GOAL_KINDS: GoalKind[] = ['exam', 'hours', 'custom'];
const GOAL_STATUS: GoalStatus[] = ['active', 'passed', 'failed', 'done', 'dropped'];
const BOOK_STATUS: BookStatus[] = ['want', 'reading', 'done', 'dropped'];

/** 저장, 클라우드, 백업 데이터를 현재 형식으로 맞춘다 */
export function normalizeGrowth(raw: unknown): GrowthData {
  const base = emptyGrowth();
  if (!isObj(raw)) return base;
  const p = isObj(raw.profile) ? raw.profile : {};
  return {
    version: 1,
    updatedAt: Number(raw.updatedAt) || 0,
    profile: {
      dailyMin: Math.max(5, Math.min(1440, numOr(p.dailyMin, 60)!)),
      yearBooks: Math.max(0, Math.min(500, numOr(p.yearBooks, 12)!)),
    },
    subjects: arr(raw.subjects).filter((s) => str(s.id) && str(s.name)).map((s) => ({
      id: str(s.id), name: str(s.name), color: Math.abs(Math.round(Number(s.color) || 0)) % 6, archivedOn: dateOr(s.archivedOn),
    })),
    sessions: dayMap(raw.sessions, (s) => {
      const m = Number(s.minutes);
      if (!str(s.id) || !(m > 0)) return null;
      return { id: str(s.id), subjectId: str(s.subjectId) || null, minutes: Math.min(1440, Math.round(m)), at: /^\d{2}:\d{2}$/.test(str(s.at)) ? str(s.at) : null, ...(str(s.note) ? { note: str(s.note) } : {}) };
    }),
    plans: dayMap(raw.plans, (x) => (str(x.id) && str(x.text) ? { id: str(x.id), text: str(x.text), done: !!x.done, subjectId: str(x.subjectId) || null } : null)),
    goals: arr(raw.goals).filter((g) => str(g.id) && str(g.name)).map((g) => ({
      id: str(g.id),
      kind: GOAL_KINDS.includes(g.kind as GoalKind) ? (g.kind as GoalKind) : 'custom',
      name: str(g.name),
      subjectId: str(g.subjectId) || null,
      date: dateOr(g.date),
      targetHours: numOr(g.targetHours, null) != null && Number(g.targetHours) > 0 ? Number(g.targetHours) : null,
      createdOn: dateOr(g.createdOn) || '2000-01-01',
      status: GOAL_STATUS.includes(g.status as GoalStatus) ? (g.status as GoalStatus) : 'active',
      closedOn: dateOr(g.closedOn),
      steps: arr(g.steps).filter((s) => str(s.id) && str(s.text)).map((s) => ({ id: str(s.id), text: str(s.text), done: !!s.done })),
      ...(str(g.memo) ? { memo: str(g.memo) } : {}),
    })),
    books: arr(raw.books).filter((b) => str(b.id) && str(b.title)).map((b) => {
      const total = numOr(b.totalPages, null);
      const pageLog: Record<string, number> = {};
      if (isObj(b.pageLog)) for (const [k, v] of Object.entries(b.pageLog)) if (isDate(k) && Number(v) >= 0) pageLog[k] = Number(v);
      return {
        id: str(b.id),
        title: str(b.title),
        ...(str(b.author) ? { author: str(b.author) } : {}),
        totalPages: total != null && total > 0 ? Math.round(total) : null,
        page: Math.max(0, Math.round(Number(b.page) || 0)),
        status: BOOK_STATUS.includes(b.status as BookStatus) ? (b.status as BookStatus) : 'want',
        addedOn: dateOr(b.addedOn) || '2000-01-01',
        startedOn: dateOr(b.startedOn),
        finishedOn: dateOr(b.finishedOn),
        rating: numOr(b.rating, null) != null && Number(b.rating) >= 1 ? Math.min(5, Math.round(Number(b.rating))) : null,
        ...(str(b.note) ? { note: str(b.note) } : {}),
        pageLog,
      };
    }),
    reviews: isObj(raw.reviews) ? Object.fromEntries(Object.entries(raw.reviews).filter(([k, v]) => isDate(k) && typeof v === 'string' && v.trim())) as Record<string, string> : {},
    prefs: { onboardingDismissed: isObj(raw.prefs) ? !!raw.prefs.onboardingDismissed : false },
  };
}

export function hasContent(d: GrowthData): boolean {
  return d.subjects.length > 0 || Object.keys(d.sessions).length > 0 || Object.keys(d.plans).length > 0
    || d.goals.length > 0 || d.books.length > 0 || Object.keys(d.reviews).length > 0;
}

export const uid = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
