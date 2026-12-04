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
  /** 반복 할 일에서 온 항목이면 그 반복 id */
  rid?: string;
}

/** 반복 할 일: 정한 요일마다 오늘 할 공부에 저절로 나온다 */
export interface Routine {
  id: string;
  text: string;
  subjectId: string | null;
  /** 요일 (0 일요일 ~ 6 토요일) */
  days: number[];
  createdOn: string;
}

export type GoalKind = 'exam' | 'hours' | 'custom';
export type GoalStatus = 'active' | 'passed' | 'failed' | 'done' | 'dropped';

export interface Step { id: string; text: string; done: boolean }

/** 모의고사, 연습 시험 점수 */
export interface ScoreEntry {
  id: string;
  date: string;
  score: number;
  /** 이 시험의 만점 (없으면 목표의 만점) */
  max?: number;
  note?: string;
}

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
  /** 합격선 (시험 목표만) */
  passScore?: number;
  /** 만점, 없으면 100 */
  maxScore?: number;
  scores?: ScoreEntry[];
  /** 주간 목표 공부 시간 (시간, 시험 목표만) */
  weeklyHours?: number;
}

/** 복습 카드 한 번 넘긴 기록: a 다시, h 애매, g 알아 */
export type Grade = 'again' | 'hard' | 'good';
export interface CardLog { d: string; g: 'a' | 'h' | 'g' }
/** 전체 복습 기록 한 줄. n은 새 카드를 처음 본 채점 */
export interface ReviewLog { d: string; g: 'a' | 'h' | 'g'; n?: 1 }
/** 복습 기록은 이만큼만 남긴다 (오래된 것부터 지움) */
export const REVIEW_LOG_MAX = 3000;

/** 복습 카드 (오답노트, 간격 반복) */
export interface Card {
  id: string;
  subjectId: string | null;
  front: string;
  back?: string;
  createdOn: string;
  /** 다음 복습일 */
  due: string;
  /** 지금 간격 (일), 새 카드는 0 */
  interval: number;
  ease: number;
  /** 연속으로 맞힌 횟수 */
  reps: number;
  /** 다시(틀림) 누른 횟수 */
  lapses: number;
  history?: CardLog[];
  /** 잠시 멈춘 카드는 복습에 나오지 않는다 */
  suspended?: true;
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
  /** 하루에 새로 꺼낼 복습 카드 수 (없으면 20) */
  newPerDay?: number;
}

export const NEW_PER_DAY = 20;

export interface GrowthData {
  version: 1;
  updatedAt: number;
  profile: GrowthProfile;
  subjects: Subject[];
  sessions: Record<string, Session[]>;
  plans: Record<string, PlanItem[]>;
  goals: Goal[];
  books: Book[];
  cards: Card[];
  reviewLog: ReviewLog[];
  routines: Routine[];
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
    cards: [],
    reviewLog: [],
    routines: [],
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

const posNum = (v: unknown) => (v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

/** 시험 목표의 합격선, 만점, 점수. 없거나 깨진 값은 빼서 예전 데이터가 그대로 읽힌다 */
function scoreFields(g: Record<string, unknown>): Pick<Goal, 'passScore' | 'maxScore' | 'scores'> {
  const out: Pick<Goal, 'passScore' | 'maxScore' | 'scores'> = {};
  const max = posNum(g.maxScore);
  if (max != null && max !== 100) out.maxScore = Math.min(100000, max);
  const pass = numOr(g.passScore, null);
  if (pass != null && pass >= 0) out.passScore = pass;
  const scores = arr(g.scores).filter((x) => str(x.id) && dateOr(x.date) && numOr(x.score, null) != null && Number(x.score) >= 0).map((x) => {
    const m = posNum(x.max);
    return {
      id: str(x.id), date: str(x.date), score: Number(x.score),
      ...(m != null ? { max: m } : {}),
      ...(str(x.note) ? { note: str(x.note).slice(0, 60) } : {}),
    };
  });
  if (scores.length) out.scores = scores.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}

function normalizeCard(c: Record<string, unknown>): Card {
  const created = dateOr(c.createdOn) || '2000-01-01';
  const hist = arr(c.history).filter((h) => dateOr(h.d) && ['a', 'h', 'g'].includes(str(h.g))).map((h) => ({ d: str(h.d), g: str(h.g) as CardLog['g'] }));
  return {
    id: str(c.id),
    subjectId: str(c.subjectId) || null,
    front: str(c.front).slice(0, 500),
    ...(str(c.back) ? { back: str(c.back).slice(0, 1000) } : {}),
    createdOn: created,
    due: dateOr(c.due) || created,
    interval: Math.max(0, Math.min(36500, Math.round(Number(c.interval) || 0))),
    ease: Math.max(1.3, Math.min(5, numOr(c.ease, 2.5)!)),
    reps: Math.max(0, Math.round(Number(c.reps) || 0)),
    lapses: Math.max(0, Math.round(Number(c.lapses) || 0)),
    ...(hist.length ? { history: hist.slice(-30) } : {}),
    ...(c.suspended === true ? { suspended: true as const } : {}),
  };
}

const GRADES = ['a', 'h', 'g'];
function normalizeLog(raw: unknown): ReviewLog[] {
  const list = arr(raw).filter((x) => dateOr(x.d) && GRADES.includes(str(x.g)))
    .map((x) => ({ d: str(x.d), g: str(x.g) as ReviewLog['g'], ...(x.n === 1 || x.n === true ? { n: 1 as const } : {}) }));
  list.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  return list.slice(-REVIEW_LOG_MAX);
}

/**
 * 복습 기록이 생기기 전 데이터: 카드마다 남은 최근 채점(최대 30개)으로 기록을 채운다.
 * 30개보다 적게 남은 카드는 첫 채점이 새 카드를 처음 본 것이다.
 */
function logFromCards(cards: Card[]): ReviewLog[] {
  const out: ReviewLog[] = [];
  for (const c of cards) {
    const h = c.history || [];
    h.forEach((x, i) => out.push({ d: x.d, g: x.g, ...(i === 0 && h.length < 30 ? { n: 1 as const } : {}) }));
  }
  return normalizeLog(out);
}

function normalizeRoutine(r: Record<string, unknown>): Routine | null {
  const text = str(r.text).trim().slice(0, 60);
  if (!str(r.id) || !text) return null;
  const days = Array.isArray(r.days) ? [...new Set(r.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
  return { id: str(r.id), text, subjectId: str(r.subjectId) || null, days: days.length ? days : [0, 1, 2, 3, 4, 5, 6], createdOn: dateOr(r.createdOn) || '2000-01-01' };
}

const GOAL_KINDS: GoalKind[] = ['exam', 'hours', 'custom'];
const GOAL_STATUS: GoalStatus[] = ['active', 'passed', 'failed', 'done', 'dropped'];
const BOOK_STATUS: BookStatus[] = ['want', 'reading', 'done', 'dropped'];

/** 저장, 클라우드, 백업 데이터를 현재 형식으로 맞춘다 */
export function normalizeGrowth(raw: unknown): GrowthData {
  const base = emptyGrowth();
  if (!isObj(raw)) return base;
  const p = isObj(raw.profile) ? raw.profile : {};
  const cards = arr(raw.cards).filter((c) => str(c.id) && str(c.front)).map(normalizeCard);
  return {
    version: 1,
    updatedAt: Number(raw.updatedAt) || 0,
    profile: {
      dailyMin: Math.max(5, Math.min(1440, numOr(p.dailyMin, 60)!)),
      yearBooks: Math.max(0, Math.min(500, numOr(p.yearBooks, 12)!)),
      ...(numOr(p.newPerDay, null) != null && Number(p.newPerDay) >= 0 && Math.round(Number(p.newPerDay)) !== NEW_PER_DAY
        ? { newPerDay: Math.min(500, Math.round(Number(p.newPerDay))) } : {}),
    },
    subjects: arr(raw.subjects).filter((s) => str(s.id) && str(s.name)).map((s) => ({
      id: str(s.id), name: str(s.name), color: Math.abs(Math.round(Number(s.color) || 0)) % 6, archivedOn: dateOr(s.archivedOn),
    })),
    sessions: dayMap(raw.sessions, (s) => {
      const m = Number(s.minutes);
      if (!str(s.id) || !(m > 0)) return null;
      return { id: str(s.id), subjectId: str(s.subjectId) || null, minutes: Math.min(1440, Math.round(m)), at: /^\d{2}:\d{2}$/.test(str(s.at)) ? str(s.at) : null, ...(str(s.note) ? { note: str(s.note) } : {}) };
    }),
    plans: dayMap(raw.plans, (x) => (str(x.id) && str(x.text) ? { id: str(x.id), text: str(x.text), done: !!x.done, subjectId: str(x.subjectId) || null, ...(str(x.rid) ? { rid: str(x.rid) } : {}) } : null)),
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
      ...scoreFields(g),
      ...(posNum(g.weeklyHours) != null && Number(g.weeklyHours) <= 168 ? { weeklyHours: Math.max(0.5, Math.round(Number(g.weeklyHours) * 2) / 2) } : {}),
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
    cards,
    reviewLog: Array.isArray(raw.reviewLog) ? normalizeLog(raw.reviewLog) : logFromCards(cards),
    routines: arr(raw.routines).map(normalizeRoutine).filter((x): x is Routine => x != null),
    reviews: isObj(raw.reviews) ? Object.fromEntries(Object.entries(raw.reviews).filter(([k, v]) => isDate(k) && typeof v === 'string' && v.trim())) as Record<string, string> : {},
    prefs: { onboardingDismissed: isObj(raw.prefs) ? !!raw.prefs.onboardingDismissed : false },
  };
}

export function hasContent(d: GrowthData): boolean {
  return d.subjects.length > 0 || Object.keys(d.sessions).length > 0 || Object.keys(d.plans).length > 0
    || d.goals.length > 0 || d.books.length > 0 || d.cards.length > 0 || d.routines.length > 0 || d.reviewLog.length > 0 || Object.keys(d.reviews).length > 0;
}

export const uid = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
