import { describe, it, expect } from 'vitest';
import * as A from './analytics';
import { emptyGrowth, normalizeGrowth, type Book, type Goal, type GrowthData } from './model';
import * as D from '../health/date';

const today = '2026-12-04';
let n = 0;
function study(g: GrowthData, date: string, minutes: number, subjectId: string | null = 's1', at?: string) {
  (g.sessions[date] ||= []).push({ id: `x${n++}`, subjectId, minutes, at: at ?? null });
}
const goal = (p: Partial<Goal> = {}): Goal => ({
  id: 'g1', kind: 'exam', name: '정보처리기사', subjectId: 's1', date: '2026-12-31', targetHours: 40,
  createdOn: '2026-11-01', status: 'active', closedOn: null, steps: [], ...p,
});

describe('streak', () => {
  it('counts up to yesterday when today is still empty', () => {
    const g = emptyGrowth();
    for (const d of ['2026-11-28', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03']) study(g, d, 30);
    expect(A.streak(g, today)).toEqual({ current: 4, best: 4, alive: false });
    study(g, today, 10);
    expect(A.streak(g, today)).toMatchObject({ current: 5, alive: true });
  });
});

describe('goalForecast', () => {
  it('says the goal is safe when the recent pace easily covers it', () => {
    const g = emptyGrowth();
    for (let d = '2026-11-01'; d < today; d = D.add(d, 1)) study(g, d, 90);
    const f = A.goalForecast(g, goal(), today);
    expect(f.studiedMin).toBe(33 * 90);
    expect(f.status).toBe('done');
    const f2 = A.goalForecast(g, goal({ targetHours: 100 }), today);
    // 남은 50.5시간을 27일 동안: 하루 112분 필요, 평소 90분이라 빠듯하거나 부족
    expect(f2.daysLeft).toBe(27);
    expect(Math.round(f2.needPerDay!)).toBe(112);
    expect(f2.p!).toBeLessThan(0.05);
    expect(f2.status).toBe('behind');
  });

  it('keeps weekly rhythm: weekend-only studying still projects correctly', () => {
    const g = emptyGrowth();
    for (let d = '2026-11-01'; d < today; d = D.add(d, 1)) if ([0, 6].includes(D.dow(d))) study(g, d, 240);
    const f = A.goalForecast(g, goal({ targetHours: 60 }), today);
    // 4주 평균 하루 약 68분, 27일이면 약 31시간 더: 이미 40시간이니 60시간 거의 확실
    expect(f.pace!).toBeGreaterThan(60);
    expect(f.p!).toBeGreaterThan(0.9);
    expect(f.band![0]).toBeLessThan(f.band![1]);
  });

  it('needs a week of history before giving odds', () => {
    const g = emptyGrowth();
    study(g, '2026-12-01', 60);
    const f = A.goalForecast(g, goal({ createdOn: '2026-12-01' }), today);
    expect(f.pace).toBeNull();
    expect(f.p).toBeNull();
    expect(f.needPerDay).toBeGreaterThan(0);
  });
});

describe('books', () => {
  const book = (p: Partial<Book> = {}): Book => ({
    id: 'b', title: '총균쇠', totalPages: 300, page: 150, status: 'reading', addedOn: '2026-11-20', startedOn: '2026-11-20',
    finishedOn: null, rating: null, pageLog: { '2026-11-20': 0, '2026-12-04': 150 }, ...p,
  });
  it('reads pace from the page log and projects a finish date', () => {
    const b = book();
    expect(A.bookRate(b, today)).toBeCloseTo(150 / 14, 5);
    expect(A.bookEta(b, today)).toBe(D.add(today, 14));
  });
  it('does not count pages read before the book was added', () => {
    const b = book({ page: 120, pageLog: { '2026-12-04': 120 } });
    expect(A.bookRate(b, today)).toBeNull();
  });
  it('estimates the yearly goal with a poisson model', () => {
    const g = emptyGrowth();
    g.profile.yearBooks = 12;
    for (let i = 0; i < 11; i++) g.books.push(book({ id: `d${i}`, status: 'done', addedOn: '2026-01-05', finishedOn: `2026-${String(i + 1).padStart(2, '0')}-20` }));
    const y = A.yearBooks(g, today);
    expect(y.done).toBe(11);
    expect(y.expected!).toBeGreaterThan(11);
    expect(y.p!).toBeGreaterThan(0.4);
    expect(y.p!).toBeLessThan(0.9);
  });
});

describe('plans and stats', () => {
  it('carries over unfinished plans from the last planned day', () => {
    const g = emptyGrowth();
    g.plans['2026-12-02'] = [{ id: 'a', text: '기출 1회', done: true }, { id: 'b', text: '오답 정리', done: false }];
    expect(A.carryOver(g, today)!.items.map((x) => x.text)).toEqual(['오답 정리']);
    g.plans[today] = [{ id: 'c', text: '오답 정리', done: false }];
    expect(A.carryOver(g, today)).toBeNull();
  });
  it('finds the hours you study most', () => {
    const g = emptyGrowth();
    for (let i = 0; i < 6; i++) study(g, D.add(today, -i), 60, 's1', '21:10');
    study(g, today, 30, 's1', '08:00');
    expect(A.bestHours(g, D.add(today, -29), today)).toMatchObject({ hour: 21 });
  });
  it('links sleep and education spending', () => {
    const g = emptyGrowth();
    const sleep: Record<string, number> = {};
    for (let i = 1; i <= 40; i++) {
      const d = D.add(today, -i);
      const good = i % 2 === 0;
      sleep[d] = good ? 8 : 5;
      study(g, d, good ? 120 + (i % 5) * 5 : 50 + (i % 3) * 5);
    }
    const ledger = { [D.add(today, -3)]: [{ id: 'l', type: 'expense', category: '기타', memo: '해커스 인강', amount: 120000 }] } as never;
    const links = A.growthLinks(g, { sleep, profile: { sleepGoal: 7 } }, ledger, today);
    expect(links.map((l) => l.id)).toEqual(['sleep', 'cost']);
    expect(links[0].tone).toBe('good');
  });
});

describe('normalizeGrowth', () => {
  it('drops broken rows and keeps the rest', () => {
    const g = normalizeGrowth({
      updatedAt: 5,
      subjects: [{ id: 's', name: '영어', color: 9 }, { name: 'x' }],
      sessions: { '2026-12-01': [{ id: 'a', minutes: 30, subjectId: 's' }, { id: 'b', minutes: -1 }], bad: [] },
      books: [{ id: 'b', title: '책', status: 'weird', totalPages: '200', page: 3 }],
    });
    expect(g.subjects).toHaveLength(1);
    expect(g.subjects[0].color).toBe(3);
    expect(g.sessions['2026-12-01']).toHaveLength(1);
    expect(g.books[0]).toMatchObject({ status: 'want', totalPages: 200, page: 3 });
    expect(g.profile.dailyMin).toBe(60);
  });
});
