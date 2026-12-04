import { describe, it, expect } from 'vitest';
import * as P from './pace';
import * as A from './analytics';
import * as D from '../health/date';
import { emptyGrowth, normalizeGrowth, type Goal, type GrowthData } from './model';

// 2026-12-04는 금요일 (주 시작 11/30 월요일)
const today = '2026-12-04';
let n = 0;
function study(g: GrowthData, date: string, minutes: number, subjectId: string | null = 's1') {
  (g.sessions[date] ||= []).push({ id: `x${n++}`, subjectId, minutes, at: null });
}
const goal = (p: Partial<Goal> = {}): Goal => ({
  id: 'g1', kind: 'exam', name: '정보처리기사', subjectId: 's1', date: '2027-01-01', targetHours: null,
  createdOn: '2026-10-01', status: 'active', closedOn: null, steps: [], ...p,
});

describe('examPace', () => {
  it('needs a future exam date', () => {
    expect(P.examPace(emptyGrowth(), goal({ date: null }), today)).toBeNull();
    expect(P.examPace(emptyGrowth(), goal({ date: today }), today)).toBeNull();
  });

  it('compares this week with a pro-rated weekly target', () => {
    const g = emptyGrowth();
    study(g, '2026-11-30', 120); study(g, '2026-12-01', 60); study(g, '2026-12-02', 30, 's2');
    const p = P.examPace(g, goal({ weeklyHours: 10 }), today)!;
    expect(p.weekMin).toBe(180);
    expect(p.weekTargetMin).toBe(600);
    // 월~목 4일 + 금요일 반나절 = 4.5/7
    expect(p.dueByNowMin).toBeCloseTo(600 * 4.5 / 7);
    expect(p.status).toBe('behind');
    study(g, today, 150);
    expect(P.examPace(g, goal({ weeklyHours: 10 }), today)!.status).toBe('tight');
    study(g, today, 80);
    expect(P.examPace(g, goal({ weeklyHours: 10 }), today)!.status).toBe('on');
  });

  it('shrinks the week when the exam falls inside it', () => {
    const p = P.examPace(emptyGrowth(), goal({ date: '2026-12-05', weeklyHours: 7 }), today)!;
    // 시험 전날(금)까지 5일
    expect(p.weekTargetMin).toBeCloseTo(300);
    expect(p.daysLeft).toBe(1);
  });

  it('projects the remaining study from the last four weeks', () => {
    const g = emptyGrowth();
    for (let i = 1; i <= 28; i++) study(g, D.add(today, -i), 60);
    const x = goal({ targetHours: 60, date: '2026-12-18' });
    const p = P.examPace(g, x, today)!;
    expect(p.avgWeekMin).toBeCloseTo(420);
    // 오늘 포함 14일, 하루 60분
    expect(p.moreMin).toBeCloseTo(14 * 60);
    expect(p.studiedMin).toBe(28 * 60);
    // 남은 32시간을 14일에: 한 주 16시간
    expect(p.needWeekMin).toBeCloseTo(32 * 60 / 2);
    expect(p.suggest).toEqual({ hours: 16, why: 'need' });
    study(g, today, 45);
    expect(P.examPace(g, x, today)!.moreMin).toBeCloseTo(13 * 60 + 15);
  });

  it('suggests the recent average when there is no hour target, and waits for a week of data', () => {
    const g = emptyGrowth();
    for (let i = 1; i <= 3; i++) study(g, D.add(today, -i), 100);
    expect(P.examPace(g, goal(), today)).toMatchObject({ avgWeekMin: null, moreMin: null, suggest: null });
    for (let i = 4; i <= 14; i++) study(g, D.add(today, -i), 100);
    const p = P.examPace(g, goal(), today)!;
    expect(p.avgWeekMin).toBeCloseTo(700);
    expect(p.suggest).toEqual({ hours: 12, why: 'avg' });
  });
});

describe('roughHours', () => {
  it('rounds coarser as numbers grow', () => {
    expect(P.roughHours(24)).toBe('20분');
    expect(P.roughHours(57)).toBe('1시간');
    expect(P.roughHours(200)).toBe('3시간');
    expect(P.roughHours(23 * 60)).toBe('25시간');
    expect(P.roughHours(87 * 60)).toBe('90시간');
  });
});

describe('weeklyHours normalization', () => {
  it('keeps a sane weekly target and drops the rest', () => {
    const base = { id: 'g', name: '토익', kind: 'exam', createdOn: '2026-01-01', steps: [] };
    expect(normalizeGrowth({ goals: [{ ...base, weeklyHours: '7.3' }] }).goals[0].weeklyHours).toBe(7.5);
    expect(normalizeGrowth({ goals: [{ ...base, weeklyHours: 0.1 }] }).goals[0].weeklyHours).toBe(0.5);
    for (const bad of [0, -2, 200, 'x', null]) expect(normalizeGrowth({ goals: [{ ...base, weeklyHours: bad }] }).goals[0]).not.toHaveProperty('weeklyHours');
  });
});

describe('routines', () => {
  const r = { id: 'r1', text: '영단어 50개', subjectId: null, days: [1, 2, 3, 4, 5], createdOn: '2026-11-20' };

  it('adds untouched routines to today and keeps saved ones', () => {
    const g = emptyGrowth();
    g.routines = [r, { ...r, id: 'r2', text: '주말 모의고사', days: [0, 6] }];
    g.plans[today] = [{ id: 'p', text: '오답 정리', done: false }];
    expect(A.todayPlans(g, today).map((x) => [x.id, x.rid])).toEqual([['r:r1', 'r1'], ['p', undefined]]);
    g.plans[today].push({ id: 'q', text: '영단어 50개', done: true, rid: 'r1' });
    expect(A.todayPlans(g, today).map((x) => x.id)).toEqual(['q', 'p']);
    expect(A.todayPlans(g, '2026-12-05').map((x) => x.id)).toEqual(['r:r2']);
  });

  it('does not carry routine items over', () => {
    const g = emptyGrowth();
    g.routines = [r];
    g.plans['2026-12-03'] = [{ id: 'a', text: '영단어 50개', done: false, rid: 'r1' }, { id: 'b', text: '오답 정리', done: false }];
    expect(A.carryOver(g, today)!.items.map((x) => x.id)).toEqual(['b']);
    g.plans['2026-12-03'] = [{ id: 'a', text: '영단어 50개', done: false, rid: 'r1' }];
    expect(A.carryOver(g, today)).toBeNull();
  });

  it('counts a streak over the routine days only', () => {
    const g = emptyGrowth();
    g.routines = [r];
    // 금 12/4 아직, 목 12/3, 수 12/2 했고 화 12/1 안 함. 주말은 건너뜀
    for (const d of ['2026-12-02', '2026-12-03']) g.plans[d] = [{ id: d, text: r.text, done: true, rid: 'r1' }];
    expect(A.routineStreak(g, r, today)).toBe(2);
    g.plans['2026-12-01'] = [{ id: 'x', text: r.text, done: true, rid: 'r1' }];
    g.plans['2026-11-30'] = [{ id: 'y', text: r.text, done: true, rid: 'r1' }];
    g.plans['2026-11-27'] = [{ id: 'z', text: r.text, done: true, rid: 'r1' }];
    expect(A.routineStreak(g, r, today)).toBe(5);
  });

  it('normalizes routines and routine links on plans', () => {
    const g = normalizeGrowth({
      routines: [{ id: 'r', text: ' 단어 ', days: [1, 1, 9, '2'] }, { id: 'e', text: '' }, { id: 'f', text: '매일', days: 'x' }],
      plans: { [today]: [{ id: 'p', text: '단어', rid: 'r' }, { id: 'q', text: 'x', rid: 5 }] },
    });
    expect(g.routines).toEqual([
      { id: 'r', text: '단어', subjectId: null, days: [1, 2], createdOn: '2000-01-01' },
      { id: 'f', text: '매일', subjectId: null, days: [0, 1, 2, 3, 4, 5, 6], createdOn: '2000-01-01' },
    ]);
    expect(g.plans[today][0].rid).toBe('r');
    expect(g.plans[today][1]).not.toHaveProperty('rid');
  });
});
