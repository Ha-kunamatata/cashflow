import { describe, it, expect } from 'vitest';
import * as S from './scores';
import * as C from './cards';
import { emptyGrowth, normalizeGrowth, type Goal, type ScoreEntry } from './model';
import * as D from '../health/date';

const today = '2026-12-04';
const goal = (p: Partial<Goal> = {}): Goal => ({
  id: 'g1', kind: 'exam', name: '정보처리기사', subjectId: 's1', date: '2026-12-31', targetHours: null,
  createdOn: '2026-09-01', status: 'active', closedOn: null, steps: [], passScore: 60, ...p,
});
const sc = (date: string, score: number, max?: number): ScoreEntry => ({ id: date + score, date, score, ...(max ? { max } : {}) });

describe('scoreTrend', () => {
  it('waits for three scores', () => {
    const x = goal({ scores: [sc('2026-11-01', 50), sc('2026-11-15', 55)] });
    expect(S.scoreTrend(x, '2026-12-31')).toBeNull();
    const s = S.scoreSummary(x, today);
    expect(s.trend).toBeNull();
    expect(s.p).toBeNull();
    expect(s.change).toBe(5);
    expect(s.toPass).toBe(5);
    expect(s.best).toBe(55);
  });

  it('projects a rising line to the exam date with a widening interval', () => {
    const x = goal({ scores: [sc('2026-10-01', 40), sc('2026-10-15', 46), sc('2026-10-29', 51), sc('2026-11-12', 57), sc('2026-11-26', 61)] });
    const t = S.scoreTrend(x, '2026-12-31')!;
    // 2주에 약 5점: 하루 0.37점쯤
    expect(t.perDay).toBeGreaterThan(0.3);
    expect(t.perDay).toBeLessThan(0.45);
    // 마지막 점수(약 61점) 뒤 35일은 추세의 60%만: 약 69점 (곧은 선이면 74점)
    expect(t.projected).toBeGreaterThan(67);
    expect(t.projected).toBeLessThan(72);
    expect(t.projected).toBeLessThan(t.a + t.b * 91);
    expect(t.band[0]).toBeLessThan(t.projected);
    expect(t.band[1]).toBeGreaterThan(t.projected);
    const near = S.scoreTrend(x, '2026-11-26')!;
    expect(near.band[1] - near.band[0]).toBeLessThan(t.band[1] - t.band[0]);
    // 방금 합격선을 넘긴 정도라 꽤 높지만 확실하진 않다
    const p = S.passProbability(x, t)!;
    expect(p).toBeGreaterThan(0.7);
    expect(p).toBeLessThan(0.95);
    expect(S.passProbability(goal({ ...x, passScore: 90 }), t)!).toBeLessThan(0.1);
  });

  it('weights recent scores more than old ones', () => {
    // 예전에는 오르다가 최근에 꺾였으면, 가중치 덕분에 기울기가 단순 회귀보다 낮다
    const x = goal({ scores: [sc('2026-06-01', 30), sc('2026-07-01', 50), sc('2026-08-01', 70), sc('2026-11-20', 62), sc('2026-11-27', 60), sc('2026-12-03', 61)] });
    const t = S.scoreTrend(x, '2026-12-31')!;
    const xs = x.scores!.map((s) => D.diff('2026-06-01', s.date)), ys = x.scores!.map((s) => s.score);
    const mx = xs.reduce((a, b) => a + b) / 6, my = ys.reduce((a, b) => a + b) / 6;
    const olsB = xs.reduce((a, v, i) => a + (v - mx) * (ys[i] - my), 0) / xs.reduce((a, v) => a + (v - mx) ** 2, 0);
    expect(t.b).toBeLessThan(olsB);
  });

  it('does not become certain when scores sit on a straight line', () => {
    const x = goal({ passScore: 66, scores: [sc('2026-11-01', 60), sc('2026-11-08', 61), sc('2026-11-15', 62), sc('2026-11-22', 63)] });
    const t = S.scoreTrend(x, '2026-12-31')!;
    // 63점에서 39일 동안 주 1점의 60%: 약 66.3점
    expect(t.projected).toBeCloseTo(66.3, 0);
    expect(t.band[1] - t.band[0]).toBeGreaterThan(8);
    const p = S.passProbability(x, t)!;
    expect(p).toBeGreaterThan(0.5);
    expect(p).toBeLessThan(0.99);
  });

  it('scales scores out of a different max and clamps the projection', () => {
    const x = goal({ maxScore: 990, passScore: 850, scores: [sc('2026-11-01', 40, 50), sc('2026-11-10', 45, 50), sc('2026-11-20', 49, 50)] });
    const t = S.scoreTrend(x, '2027-06-01')!;
    expect(S.scaled(x, x.scores![0])).toBeCloseTo(792, 5);
    expect(t.projected).toBeLessThanOrEqual(990);
    expect(t.band[1]).toBeLessThanOrEqual(990);
  });

  it('only gives odds while the exam is ahead', () => {
    const x = goal({ date: '2026-11-30', scores: [sc('2026-11-01', 50), sc('2026-11-10', 55), sc('2026-11-20', 58)] });
    const s = S.scoreSummary(x, today);
    expect(s.atExam).toBe(false);
    expect(s.p).toBeNull();
    expect(s.trend!.at).toBe(today);
  });
});

describe('studyScoreLink', () => {
  it('reports a link only with enough pairs', () => {
    const g = emptyGrowth();
    const scores: ScoreEntry[] = [];
    let score = 40;
    let d = '2026-08-01';
    scores.push(sc(d, score));
    const weekly = [60, 600, 120, 540, 90, 480, 30, 420];
    for (const w of weekly) {
      for (let i = 1; i <= 7; i++) (g.sessions[D.add(d, i)] ||= []).push({ id: d + i, subjectId: 's1', minutes: w / 7 });
      d = D.add(d, 7);
      score += w / 100 + (w % 7) / 10;
      scores.push(sc(d, Math.round(score)));
    }
    const x = goal({ scores });
    const link = S.studyScoreLink(g, x)!;
    expect(link.pairs).toBe(8);
    expect(link.r).toBeGreaterThan(0.8);
    expect(S.studyScoreLink(g, goal({ scores: scores.slice(0, 5) }))).toBeNull();
  });
});

describe('cards', () => {
  const c0 = C.newCard('c', '정규화란?', '중복을 줄이는 설계', null, today);

  it('starts due today', () => {
    expect(C.dueCards([c0], today)).toHaveLength(1);
    expect(C.dueCards([c0], D.add(today, -1))).toHaveLength(0);
  });

  it('good goes 1, 3, then interval × ease', () => {
    const a = C.grade(c0, 'good', today);
    expect(a).toMatchObject({ interval: 1, due: '2026-12-05', reps: 1, ease: 2.5 });
    const b = C.grade(a, 'good', '2026-12-05');
    expect(b).toMatchObject({ interval: 3, due: '2026-12-08', reps: 2 });
    const c = C.grade(b, 'good', '2026-12-08');
    expect(c).toMatchObject({ interval: 8, due: '2026-12-16', reps: 3 });
    expect(c.history!.map((h) => h.g)).toEqual(['g', 'g', 'g']);
    expect(c0.reps).toBe(0);
  });

  it('again resets to tomorrow and lowers ease to a floor', () => {
    let c = { ...c0, interval: 20, reps: 4, ease: 1.4, due: today };
    c = C.grade(c, 'again', today);
    expect(c).toMatchObject({ interval: 1, due: '2026-12-05', reps: 0, lapses: 1, ease: 1.3 });
    c = C.grade(c, 'again', '2026-12-05');
    expect(c.ease).toBe(1.3);
  });

  it('hard grows by 1.2 with a minimum of one day', () => {
    expect(C.grade(c0, 'hard', today)).toMatchObject({ interval: 1, ease: 2.35, due: '2026-12-05' });
    expect(C.grade({ ...c0, interval: 10, reps: 3 }, 'hard', today)).toMatchObject({ interval: 12, due: '2026-12-16', reps: 4 });
  });

  it('never stalls when ease is at the floor', () => {
    const c = C.grade({ ...c0, interval: 1, reps: 2, ease: 1.3 }, 'good', today);
    expect(c.interval).toBe(2);
  });

  it('counts due cards by subject', () => {
    const g = emptyGrowth();
    g.cards = [c0, { ...c0, id: 'd', subjectId: 's1' }, { ...c0, id: 'e', subjectId: 's1', due: '2026-12-09' }];
    expect(C.dueBySubject(g, today)).toEqual([{ subjectId: 's1', due: 1, total: 2 }, { subjectId: null, due: 1, total: 1 }]);
    expect(C.nextDue(g.cards, today)).toEqual({ date: '2026-12-09', count: 1 });
  });
});

describe('normalize scores and cards', () => {
  it('loads old data without the new fields unchanged', () => {
    const old = { goals: [{ id: 'g', name: '토익', kind: 'exam', createdOn: '2026-01-01', steps: [] }] };
    const g = normalizeGrowth(old);
    expect(g.cards).toEqual([]);
    expect(g.goals[0]).not.toHaveProperty('scores');
    expect(g.goals[0]).not.toHaveProperty('passScore');
    expect(g.goals[0]).not.toHaveProperty('maxScore');
  });
  it('keeps valid scores sorted and repairs cards', () => {
    const g = normalizeGrowth({
      goals: [{ id: 'g', name: '토익', kind: 'exam', passScore: '700', maxScore: 990, scores: [
        { id: 'b', date: '2026-11-10', score: 720 }, { id: 'a', date: '2026-11-01', score: '650', max: 990, note: '1회' },
        { id: 'x', date: 'bad', score: 1 }, { id: 'y', date: '2026-11-02', score: -3 },
      ] }],
      cards: [{ id: 'c', front: 'Q', ease: 0.5, interval: -2, createdOn: '2026-11-01' }, { id: 'd' }],
    });
    expect(g.goals[0]).toMatchObject({ passScore: 700, maxScore: 990 });
    expect(g.goals[0].scores!.map((s) => s.id)).toEqual(['a', 'b']);
    expect(g.goals[0].scores![0]).toMatchObject({ score: 650, max: 990, note: '1회' });
    expect(g.cards).toHaveLength(1);
    expect(g.cards[0]).toMatchObject({ ease: 1.3, interval: 0, due: '2026-11-01', subjectId: null, reps: 0, lapses: 0 });
  });
});
