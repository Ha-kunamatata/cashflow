import { describe, it, expect } from 'vitest';
import * as C from './cards';
import * as D from '../health/date';
import { emptyGrowth, normalizeGrowth, REVIEW_LOG_MAX, type Card, type GrowthData, type ReviewLog } from './model';

const today = '2026-12-04';
const card = (id: string, p: Partial<Card> = {}): Card => ({ ...C.newCard(id, `Q${id}`, `A${id}`, null, today), ...p });
const seen = (id: string, p: Partial<Card> = {}): Card => card(id, { interval: 3, reps: 2, history: [{ d: '2026-12-01', g: 'g' }], ...p });

function withCards(cards: Card[], log: ReviewLog[] = [], newPerDay?: number): GrowthData {
  const g = emptyGrowth();
  g.cards = cards;
  g.reviewLog = log;
  if (newPerDay != null) g.profile.newPerDay = newPerDay;
  return g;
}

describe('daily new-card limit', () => {
  it('puts reviews first, then new cards up to the limit in creation order', () => {
    const fresh = Array.from({ length: 30 }, (_, i) => card(`n${i}`));
    const g = withCards([...fresh, seen('r1', { due: '2026-12-02' }), seen('r2', { due: today })]);
    const q = C.reviewQueue(g, today);
    expect(q).toHaveLength(22);
    expect(q.slice(0, 2).map((c) => c.id)).toEqual(['r1', 'r2']);
    expect(q[2].id).toBe('n0');
    expect(q[21].id).toBe('n19');
    expect(C.waitingNew(g, today)).toBe(10);
  });

  it('counts new cards already seen today against the limit', () => {
    const fresh = Array.from({ length: 10 }, (_, i) => card(`n${i}`));
    const log: ReviewLog[] = [{ d: today, g: 'g', n: 1 }, { d: today, g: 'a', n: 1 }, { d: today, g: 'g' }, { d: '2026-12-03', g: 'g', n: 1 }];
    const g = withCards(fresh, log, 5);
    expect(C.newSeenOn(log, today)).toBe(2);
    expect(C.reviewQueue(g, today)).toHaveLength(3);
    expect(C.newPerDay(withCards([]))).toBe(20);
    expect(C.reviewQueue(withCards(fresh, [], 0), today)).toHaveLength(0);
  });

  it('skips suspended cards everywhere', () => {
    const g = withCards([card('a', { suspended: true }), seen('b', { due: today, suspended: true }), seen('c', { due: '2026-12-06', suspended: true }), card('d')]);
    expect(C.reviewQueue(g, today).map((c) => c.id)).toEqual(['d']);
    expect(C.dueCards(g.cards, today).map((c) => c.id)).toEqual(['d']);
    expect(C.dueBySubject(g, today)).toEqual([{ subjectId: null, due: 1, total: 1 }]);
    expect(C.nextDue(g.cards, today)).toBeNull();
  });

  it('spreads a big import over the coming days', () => {
    const fresh = Array.from({ length: 45 }, (_, i) => card(`n${i}`));
    const g = withCards([...fresh, seen('r', { due: '2026-12-05' })]);
    const up = C.upcoming(g, today, 7);
    expect(up.map((x) => x.fresh)).toEqual([20, 20, 5, 0, 0, 0, 0]);
    expect(up[1]).toMatchObject({ date: '2026-12-05', review: 1 });
    expect(C.nextDay(g, today)).toEqual({ date: '2026-12-05', count: 21 });
  });
});

describe('review log', () => {
  it('caps its size by dropping the oldest', () => {
    let log: ReviewLog[] = [];
    for (let i = 0; i < 5; i++) log = C.appendLog(log, { d: D.add(today, i), g: 'g' }, 3);
    expect(log.map((x) => x.d)).toEqual(['2026-12-06', '2026-12-07', '2026-12-08']);
  });

  it('measures retention over 30 days without first looks at new cards', () => {
    const log: ReviewLog[] = [
      { d: '2026-10-01', g: 'a' }, // 기간 밖
      { d: '2026-11-10', g: 'g' }, { d: '2026-11-20', g: 'h' }, { d: '2026-12-01', g: 'a' }, { d: today, g: 'g' },
      { d: today, g: 'a', n: 1 },
    ];
    const r = C.retention(log, today, 30);
    expect(r).toMatchObject({ n: 4, good: 2, hard: 1, again: 1, fresh: 1, rate: 0.75, prev: null });
    expect(C.retention([], today).rate).toBeNull();
  });

  it('compares with the previous 30 days only when there is enough data', () => {
    const log: ReviewLog[] = [];
    for (let i = 0; i < 20; i++) log.push({ d: D.add(today, -40 - (i % 10)), g: i < 10 ? 'g' : 'a' });
    log.push({ d: today, g: 'g' });
    expect(C.retention(log, today).prev).toBe(0.5);
  });

  it('lists the most forgotten cards', () => {
    const cards = [seen('a', { lapses: 1 }), seen('b', { lapses: 4 }), seen('c', { lapses: 2, ease: 1.3 }), seen('d', { lapses: 2, ease: 2 })];
    expect(C.leeches(cards).map((c) => c.id)).toEqual(['b', 'c', 'd']);
  });
});

describe('parseBulk', () => {
  it('reads front :: back lines, tabs too, and counts what it skips', () => {
    const text = [
      '2NF :: 부분 함수 종속 제거',
      '',
      '   ',
      '3NF::이행 함수 종속 제거',
      '설명 없음',
      ' :: 앞이 빔',
      'URL :: http://a.b::c',
      'BCNF\t결정자가 모두 후보키',
      '2nf :: 겹침',
      '답 없음 ::',
    ].join('\r\n');
    const r = C.parseBulk(text, [card('x', { front: 'URL' })]);
    expect(r.items).toEqual([
      { front: '2NF', back: '부분 함수 종속 제거' },
      { front: '3NF', back: '이행 함수 종속 제거' },
      { front: 'BCNF', back: '결정자가 모두 후보키' },
      { front: '답 없음', back: '' },
    ]);
    expect(r).toMatchObject({ bad: 2, dup: 2, over: 0 });
  });

  it('stops at the per-import limit', () => {
    const text = Array.from({ length: C.BULK_MAX + 3 }, (_, i) => `q${i} :: a`).join('\n');
    const r = C.parseBulk(text);
    expect(r.items).toHaveLength(C.BULK_MAX);
    expect(r.over).toBe(3);
  });
});

describe('normalize new card fields', () => {
  it('loads old data and fills the review log from card history', () => {
    const g = normalizeGrowth({
      cards: [
        { id: 'a', front: 'Q', createdOn: '2026-11-01', history: [{ d: '2026-11-01', g: 'g' }, { d: '2026-11-02', g: 'a' }] },
        { id: 'b', front: 'R', createdOn: '2026-11-01' },
      ],
    });
    expect(g.reviewLog).toEqual([{ d: '2026-11-01', g: 'g', n: 1 }, { d: '2026-11-02', g: 'a' }]);
    expect(g.cards[0]).not.toHaveProperty('suspended');
    expect(g.profile).not.toHaveProperty('newPerDay');
    expect(g.routines).toEqual([]);
  });

  it('keeps valid log rows, drops broken ones and caps the size', () => {
    const many = Array.from({ length: REVIEW_LOG_MAX + 5 }, (_, i) => ({ d: D.add('2020-01-01', i), g: 'g' }));
    const g = normalizeGrowth({
      reviewLog: [{ d: '2026-12-02', g: 'h', n: true }, { d: 'x', g: 'g' }, { d: '2026-12-01', g: 'q' }, { d: '2026-12-01', g: 'a', n: 2 }, 7],
      cards: [{ id: 'a', front: 'Q', suspended: true, history: [{ d: '2026-11-01', g: 'g' }] }, { id: 'b', front: 'R', suspended: 'yes' }],
      profile: { newPerDay: '35' },
    });
    expect(g.reviewLog).toEqual([{ d: '2026-12-01', g: 'a' }, { d: '2026-12-02', g: 'h', n: 1 }]);
    expect(g.cards[0].suspended).toBe(true);
    expect(g.cards[1]).not.toHaveProperty('suspended');
    expect(g.profile.newPerDay).toBe(35);
    expect(normalizeGrowth({ reviewLog: many }).reviewLog).toHaveLength(REVIEW_LOG_MAX);
    expect(normalizeGrowth({ reviewLog: many }).reviewLog[0].d).toBe(D.add('2020-01-01', 5));
    expect(normalizeGrowth({ profile: { newPerDay: -3 } }).profile).not.toHaveProperty('newPerDay');
    expect(normalizeGrowth({ profile: { newPerDay: 9999 } }).profile.newPerDay).toBe(500);
    expect(normalizeGrowth({ profile: { newPerDay: 0 } }).profile.newPerDay).toBe(0);
  });
});
