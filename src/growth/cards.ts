// 복습 카드 간격 반복 (순수 함수): SM-2를 줄인 3단계 채점
import * as D from '../health/date';
import { NEW_PER_DAY, REVIEW_LOG_MAX, type Card, type Grade, type GrowthData, type ReviewLog } from './model';

export const MIN_EASE = 1.3;
const START_EASE = 2.5;

export function newCard(id: string, front: string, back: string, subjectId: string | null, today: string): Card {
  return {
    id, subjectId, front, ...(back ? { back } : {}),
    createdOn: today, due: today, interval: 0, ease: START_EASE, reps: 0, lapses: 0,
  };
}

/** 이 채점을 하면 다음 간격 (일) */
export function nextInterval(c: Card, g: Grade): number {
  if (g === 'again') return 1;
  if (g === 'hard') return Math.max(1, Math.round(c.interval * 1.2));
  if (c.reps === 0) return 1;
  if (c.reps === 1) return Math.max(3, c.interval + 1);
  // 쉬움이 낮아도 간격이 줄거나 멈추지 않게 최소 하루는 늘린다
  return Math.max(c.interval + 1, Math.round(c.interval * c.ease));
}

/**
 * 채점한 새 카드를 돌려준다 (원본은 그대로).
 *  다시: 내일 다시, 쉬움 −0.2, 연속 맞힘 0으로
 *  애매: 간격 ×1.2, 쉬움 −0.15
 *  알아: 1일, 3일, 그 다음부터 간격 × 쉬움
 */
export function grade(c: Card, g: Grade, today: string): Card {
  const interval = nextInterval(c, g);
  const ease = g === 'again' ? c.ease - 0.2 : g === 'hard' ? c.ease - 0.15 : c.ease;
  const history = [...(c.history || []), { d: today, g: g[0] as 'a' | 'h' | 'g' }].slice(-30);
  return {
    ...c,
    interval,
    ease: Math.max(MIN_EASE, Math.round(ease * 100) / 100),
    reps: g === 'again' ? 0 : c.reps + 1,
    lapses: c.lapses + (g === 'again' ? 1 : 0),
    due: D.add(today, interval),
    history,
  };
}

/** 오늘까지 복습할 카드 (밀린 것부터). 멈춘 카드는 빼고, 새 카드 하루 한도는 보지 않는다 */
export function dueCards(cards: Card[], today: string): Card[] {
  return cards.filter((c) => !c.suspended && c.due <= today).sort((a, b) => (a.due !== b.due ? (a.due < b.due ? -1 : 1) : a.createdOn < b.createdOn ? -1 : a.createdOn > b.createdOn ? 1 : 0));
}

/** 한 번도 채점하지 않은 카드 */
export const isNew = (c: Card): boolean => !c.history?.length && c.reps === 0 && c.lapses === 0 && c.interval === 0;

export const newPerDay = (g: GrowthData): number => g.profile.newPerDay ?? NEW_PER_DAY;

/** 그날 처음 본 새 카드 수 */
export const newSeenOn = (log: ReviewLog[], day: string): number => log.filter((x) => x.d === day && x.n).length;

/**
 * 오늘 복습할 카드: 밀린 복습 먼저, 그 다음 새 카드를 하루 한도까지 (만든 순서대로).
 * 한꺼번에 많이 넣어도 하루에 몰리지 않는다.
 */
export function reviewQueue(g: GrowthData, today: string): Card[] {
  const due = dueCards(g.cards, today);
  const quota = Math.max(0, newPerDay(g) - newSeenOn(g.reviewLog, today));
  const fresh = g.cards.filter((c) => !c.suspended && c.due <= today && isNew(c)).slice(0, quota);
  return [...due.filter((c) => !isNew(c)), ...fresh];
}

/** 한도 때문에 오늘 꺼내지 않고 기다리는 새 카드 수 */
export function waitingNew(g: GrowthData, today: string): number {
  const all = g.cards.filter((c) => !c.suspended && c.due <= today && isNew(c)).length;
  return Math.max(0, all - Math.max(0, newPerDay(g) - newSeenOn(g.reviewLog, today)));
}

/** 과목별 오늘 복습할 장수와 전체 장수(멈춘 카드 빼고). 할 게 많은 과목부터 */
export function dueBySubject(g: GrowthData, today: string): { subjectId: string | null; due: number; total: number }[] {
  const m = new Map<string | null, { due: number; total: number }>();
  for (const c of g.cards) {
    if (c.suspended) continue;
    const v = m.get(c.subjectId) || { due: 0, total: 0 };
    v.total++;
    m.set(c.subjectId, v);
  }
  for (const c of reviewQueue(g, today)) m.get(c.subjectId)!.due++;
  return [...m].map(([subjectId, v]) => ({ subjectId, ...v })).sort((a, b) => b.due - a.due || b.total - a.total);
}

/** 오늘 이후 가장 가까운 복습일과 그날 장수 */
export function nextDue(cards: Card[], today: string): { date: string; count: number } | null {
  const later = cards.filter((c) => !c.suspended && c.due > today).map((c) => c.due).sort();
  if (!later.length) return null;
  return { date: later[0], count: later.filter((d) => d === later[0]).length };
}

export interface DayLoad { date: string; review: number; fresh: number }

/**
 * 앞으로 days일 동안 날마다 나올 카드: 지금 잡힌 복습과, 한도에 맞춰 꺼낼 새 카드.
 * 오늘(0번째)은 오늘 남은 복습이다. 앞으로 채점하면서 새로 잡힐 복습은 알 수 없어 넣지 않는다.
 */
export function upcoming(g: GrowthData, today: string, days = 7): DayLoad[] {
  const q = reviewQueue(g, today);
  const out: DayLoad[] = [{ date: today, review: q.filter((c) => !isNew(c)).length, fresh: q.filter(isNew).length }];
  const per = newPerDay(g);
  let pool = waitingNew(g, today);
  const live = g.cards.filter((c) => !c.suspended);
  for (let i = 1; i < days; i++) {
    const d = D.add(today, i);
    pool += live.filter((c) => c.due === d && isNew(c)).length;
    const fresh = Math.min(per, pool);
    pool -= fresh;
    out.push({ date: d, review: live.filter((c) => c.due === d && !isNew(c)).length, fresh });
  }
  return out;
}

/** 내일부터 가장 가까운, 카드가 나오는 날 (새 카드 한도까지 본다) */
export function nextDay(g: GrowthData, today: string): { date: string; count: number } | null {
  const hit = upcoming(g, today, 60).slice(1).find((x) => x.review + x.fresh > 0);
  if (hit) return { date: hit.date, count: hit.review + hit.fresh };
  return nextDue(g.cards, today);
}

/** 복습 기록에 한 줄 더한다. 오래된 것부터 지워 크기를 묶는다 */
export function appendLog(log: ReviewLog[], entry: ReviewLog, max = REVIEW_LOG_MAX): ReviewLog[] {
  const next = [...log, entry];
  return next.length > max ? next.slice(next.length - max) : next;
}

export interface Retention {
  /** 센 복습 수 (새 카드를 처음 본 채점은 뺀다) */
  n: number;
  good: number;
  hard: number;
  again: number;
  /** 알아, 애매 비율. 복습이 없으면 null */
  rate: number | null;
  /** 바로 앞 같은 기간의 비율 (복습 20번 이상일 때만) */
  prev: number | null;
  /** 이 기간에 처음 본 새 카드 수 */
  fresh: number;
}

/** 최근 days일 기억률: 다시 보기로 한 카드 중 기억한 비율 */
export function retention(log: ReviewLog[], today: string, days = 30): Retention {
  const start = D.add(today, -(days - 1));
  const pStart = D.add(start, -days);
  let good = 0, hard = 0, again = 0, fresh = 0, pn = 0, pk = 0;
  for (const x of log) {
    if (x.d > today || x.d < pStart) continue;
    if (x.d < start) {
      if (!x.n) { pn++; if (x.g !== 'a') pk++; }
      continue;
    }
    if (x.n) { fresh++; continue; }
    if (x.g === 'g') good++; else if (x.g === 'h') hard++; else again++;
  }
  const n = good + hard + again;
  return { n, good, hard, again, rate: n ? (good + hard) / n : null, prev: pn >= 20 ? pk / pn : null, fresh };
}

/** 자주 잊는 카드: 다시를 2번 이상 누른 카드, 많이 잊은 것부터 */
export function leeches(cards: Card[], limit = 5): Card[] {
  return cards.filter((c) => c.lapses >= 2)
    .sort((a, b) => b.lapses - a.lapses || a.ease - b.ease)
    .slice(0, limit);
}

export interface BulkParse {
  items: { front: string; back: string }[];
  /** 형식이 맞지 않아 건너뛴 줄 */
  bad: number;
  /** 이미 있는 카드와 같거나, 붙여 넣은 안에서 겹친 줄 */
  dup: number;
  /** 한 번에 넣을 수 있는 수를 넘어 뺀 줄 */
  over: number;
}

export const BULK_MAX = 500;
const keyOf = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * '앞 :: 뒤' 한 줄에 카드 한 장. 탭으로 나눈 줄(표에서 복사)도 받는다.
 * 빈 줄은 조용히 넘기고, 나눔표가 없거나 앞이 빈 줄은 bad로 센다.
 */
export function parseBulk(text: string, existing: Card[] = []): BulkParse {
  const seen = new Set(existing.map((c) => keyOf(c.front)));
  const items: BulkParse['items'] = [];
  let bad = 0, dup = 0, over = 0;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const i = raw.indexOf('::');
    const t = raw.indexOf('\t');
    const cut = i >= 0 ? [i, 2] : t >= 0 ? [t, 1] : null;
    if (!cut) { bad++; continue; }
    const front = raw.slice(0, cut[0]).trim().slice(0, 500);
    const back = raw.slice(cut[0] + cut[1]).trim().slice(0, 1000);
    if (!front) { bad++; continue; }
    const k = keyOf(front);
    if (seen.has(k)) { dup++; continue; }
    if (items.length >= BULK_MAX) { over++; continue; }
    seen.add(k);
    items.push({ front, back });
  }
  return { items, bad, dup, over };
}
