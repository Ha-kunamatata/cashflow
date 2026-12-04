// 복습 카드 간격 반복 (순수 함수): SM-2를 줄인 3단계 채점
import * as D from '../health/date';
import type { Card, Grade, GrowthData } from './model';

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

/** 오늘까지 복습할 카드 (밀린 것부터) */
export function dueCards(cards: Card[], today: string): Card[] {
  return cards.filter((c) => c.due <= today).sort((a, b) => (a.due !== b.due ? (a.due < b.due ? -1 : 1) : a.createdOn < b.createdOn ? -1 : a.createdOn > b.createdOn ? 1 : 0));
}

/** 과목별 오늘 복습할 장수와 전체 장수. 할 게 많은 과목부터 */
export function dueBySubject(g: GrowthData, today: string): { subjectId: string | null; due: number; total: number }[] {
  const m = new Map<string | null, { due: number; total: number }>();
  for (const c of g.cards) {
    const v = m.get(c.subjectId) || { due: 0, total: 0 };
    v.total++;
    if (c.due <= today) v.due++;
    m.set(c.subjectId, v);
  }
  return [...m].map(([subjectId, v]) => ({ subjectId, ...v })).sort((a, b) => b.due - a.due || b.total - a.total);
}

/** 오늘 이후 가장 가까운 복습일과 그날 장수 */
export function nextDue(cards: Card[], today: string): { date: string; count: number } | null {
  const later = cards.filter((c) => c.due > today).map((c) => c.due).sort();
  if (!later.length) return null;
  return { date: later[0], count: later.filter((d) => d === later[0]).length };
}
