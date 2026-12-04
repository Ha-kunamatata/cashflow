import { describe, it, expect } from 'vitest';
import {
  normalizePrefs, whenText, weekForSend, nextSendDate, prevSendDate, hubCardWeek,
  weeklyResult, weeklyCandidates, weekView, pickWeekly, rank, weeklyNote, rememberPick, lastPick,
  WEEKLY_DEFAULT, WEEKLY_RULES, type Candidate, type WeeklyData,
} from './weekly';
import { isDue, mergeGroup, type ScheduledNote } from './notifySchedule';
import type { LedgerData } from './types';
import type { GrowthData } from './growth/model';
import type { HealthForReview } from './yearReview';

const p2 = (n: number) => String(n).padStart(2, '0');
const day = (start: string, i: number) => {
  const [y, m, d] = start.split('-').map(Number);
  const t = new Date(y, m - 1, d + i);
  return `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
};
const add = (l: LedgerData, dk: string, category: string, amount: number) => {
  (l[dk] ||= []).push({ id: `${dk}-${category}-${(l[dk] || []).length}`, type: 'expense', category, amount } as never);
};
const health = (): HealthForReview => ({ weights: {}, logs: {}, sleep: {}, lifts: {} });
const growth = (): GrowthData => ({ sessions: {}, reviewLog: [], cards: [], books: [], goals: [] } as unknown as GrowthData);
const study = (g: GrowthData, dk: string, minutes: number) => { (g.sessions[dk] ||= []).push({ id: dk, subjectId: null, minutes, at: null } as never); };
const workout = (h: HealthForReview, dk: string) => { h.logs[dk] = { ex1: { done: true } }; };
const data = (o: Partial<WeeklyData> = {}): WeeklyData => ({ ledger: {}, health: null, growth: null, allClosed: () => false, ...o });

const SUN = '2026-12-06'; // 이번 주 11-30(월) ~ 12-06(일)
const WEEK = { first: '2026-11-30', last: '2026-12-06' };
const SHOWN = { hidden: false, lastId: null };
const HIDDEN = { hidden: true, lastId: null };

/**
 * 12주 동안 이틀에 한 번 운동하고, 운동한 날은 배달을 안 시키고 안 한 날은 2만 원쯤.
 * 매일 식비 1만 원을 적는다.
 */
function workoutTreatWorld(end = SUN, flipThisWeek = false) {
  const ledger: LedgerData = {};
  const h = health();
  for (let i = 0; i < 84; i++) {
    const dk = day(end, -i);
    add(ledger, dk, '식비', 10000);
    const wk = i % 2 === 0;
    const inWeek = dk >= WEEK.first && dk <= WEEK.last;
    if (wk) workout(h, dk);
    const treatOnWorkout = flipThisWeek && inWeek;
    if (wk === treatOnWorkout) add(ledger, dk, '배달', 18000 + (i % 5) * 1000)
    else add(ledger, dk, '배달', 2000);
  }
  return { ledger, h };
}

describe('prefs', () => {
  it('defaults to Sunday 21:00 and repairs bad values', () => {
    expect(normalizePrefs(null)).toEqual(WEEKLY_DEFAULT);
    expect(normalizePrefs({ on: false, dow: 6, time: '08:30' })).toEqual({ on: false, dow: 6, time: '08:30' });
    expect(normalizePrefs({ dow: 9, time: '25:00' })).toEqual({ on: true, dow: 0, time: '21:00' });
    expect(whenText(WEEKLY_DEFAULT)).toBe('일요일 밤 9시에');
    expect(whenText({ on: true, dow: 1, time: '08:30' })).toBe('월요일 아침 8시 30분에');
  });
});

describe('week boundaries', () => {
  it('Fri to Sun talk about the current Monday-start week, Mon to Thu about the week that just ended', () => {
    expect(weekForSend('2026-12-06')).toEqual(WEEK); // 일
    expect(weekForSend('2026-12-05')).toEqual(WEEK); // 토
    expect(weekForSend('2026-12-04')).toEqual(WEEK); // 금
    expect(weekForSend('2026-12-07')).toEqual(WEEK); // 월 → 막 끝난 주
    expect(weekForSend('2026-12-10')).toEqual(WEEK); // 목
    expect(weekForSend('2027-01-03')).toEqual({ first: '2026-12-28', last: '2027-01-03' }); // 해를 넘는 주
  });

  it('finds the next and previous send day in local time around midnight', () => {
    const p = WEEKLY_DEFAULT;
    const sunLate = new Date(2026, 11, 6, 23, 59);
    const monZero = new Date(2026, 11, 7, 0, 0);
    expect(nextSendDate(p, sunLate)).toBe('2026-12-06');
    expect(nextSendDate(p, monZero)).toBe('2026-12-13');
    expect(prevSendDate(p, monZero)).toBe('2026-12-06');
    expect(prevSendDate(p, sunLate)).toBe('2026-11-29');
    expect(nextSendDate({ ...p, dow: 1 }, sunLate)).toBe('2026-12-07');
  });

  it('shows the hub card from Sunday 18:00 through Monday, for the week that ends on that Sunday', () => {
    expect(hubCardWeek(new Date(2026, 11, 6, 17, 59))).toBeNull();
    expect(hubCardWeek(new Date(2026, 11, 6, 18, 0))).toEqual(WEEK);
    expect(hubCardWeek(new Date(2026, 11, 7, 0, 0))).toEqual(WEEK);
    expect(hubCardWeek(new Date(2026, 11, 7, 23, 59))).toEqual(WEEK);
    expect(hubCardWeek(new Date(2026, 11, 8, 0, 0))).toBeNull();
  });
});

describe('thresholds', () => {
  it('stays quiet with no data at all', () => {
    const r = weeklyResult(data({ ledger: null }), WEEK, SUN, SHOWN);
    expect(r.text).toBeNull();
    expect(r.quiet).toBe('none');
    expect(r.lines).toEqual([]);
  });

  it('stays quiet early in the week even with a strong pattern', () => {
    const { ledger, h } = workoutTreatWorld('2026-12-02');
    const r = weeklyResult(data({ ledger, health: h }), WEEK, '2026-12-02', SHOWN); // 수요일: 3일째
    expect(r.quiet).toBe('early');
    expect(r.text).toBeNull();
    const thu = weeklyResult(data({ ledger, health: h }), WEEK, '2026-12-03', SHOWN);
    expect(thu.text).not.toBeNull();
  });

  it('stays quiet when only a couple of days were recorded', () => {
    const g = growth();
    study(g, '2026-12-01', 120);
    study(g, '2026-12-02', 120);
    const r = weeklyResult(data({ growth: g }), WEEK, SUN, SHOWN);
    expect(r.quiet).toBe('sparse');
    expect(r.text).toBeNull();
    expect(r.lines.length).toBeGreaterThan(0); // 화면에는 담담한 사실을 보여 준다
  });

  it('stays quiet rather than saying something weak', () => {
    const g = growth();
    // 지난주와 거의 같게 공부 (30분 차이 미만)
    for (let i = 0; i < 4; i++) { study(g, day('2026-11-23', i), 40); study(g, day(WEEK.first, i), 45); }
    const r = weeklyResult(data({ growth: g }), WEEK, SUN, SHOWN);
    expect(r.text).toBeNull();
    expect(r.quiet).toBe('sparse');
  });
});

describe('ranking', () => {
  it('prefers a statistically supported cross-space finding, said with an amount when balance is shown', () => {
    const { ledger, h } = workoutTreatWorld();
    const g = growth();
    for (let i = 0; i < 5; i++) study(g, day(WEEK.first, i), 90); // 지난주 0분 → 공부도 늘었다
    const r = weeklyResult(data({ ledger, health: h, growth: g, allClosed: (d) => d >= WEEK.first }), WEEK, SUN, SHOWN);
    expect(r.head?.tier).toBe(1);
    expect(r.head?.id).toBe('find-workout-treat');
    expect(r.text).toMatch(/^운동한 날엔 배달과 술에 평균 [\d,]+원 덜 썼어요$/);
    expect(r.basis).toContain('이번 주에도 그랬어요');
    expect(r.lines.length).toBeGreaterThanOrEqual(3);
    expect(r.lines.length).toBeLessThanOrEqual(5);
    expect(r.lines.map((l) => l.text).join('\n')).toContain('공부를 지난주보다 7시간 30분 더 했어요');
  });

  it('never shows amounts when the balance is hidden', () => {
    const { ledger, h } = workoutTreatWorld();
    const r = weeklyResult(data({ ledger, health: h }), WEEK, SUN, HIDDEN);
    expect(r.text).toMatch(/^운동한 날엔 배달과 술에 평균 \d+% 덜 썼어요$/);
    // 운동한 날에 배달이 아예 없으면 "100% 덜" 대신
    const zero: LedgerData = {};
    const hz = health();
    for (let i = 0; i < 84; i++) { const dk = day(SUN, -i); add(zero, dk, '식비', 10000); if (i % 2 === 0) workout(hz, dk); else add(zero, dk, '배달', 20000 + (i % 3) * 1000); }
    expect(weeklyResult(data({ ledger: zero, health: hz }), WEEK, SUN, HIDDEN).text).toBe('운동한 날엔 배달과 술에 거의 안 썼어요');
    for (const s of [r.text!, ...r.lines.map((l) => l.text)]) expect(s).not.toMatch(/\d원|만원|만 원/);
  });

  it('drops a finding that this week went against', () => {
    const { ledger, h } = workoutTreatWorld(SUN, true);
    const v = weekView(data({ ledger, health: h }), WEEK, SUN);
    const ids = weeklyCandidates(data({ ledger, health: h }), v).map((c) => c.id);
    // 12주 전체로는 아직 남아 있지만 이번 주는 반대로 갔다
    expect(v.findings.some((f) => f.id === 'workout-treat')).toBe(true);
    expect(ids).not.toContain('find-workout-treat');
  });

  it('never picks a finding that points the unflattering way', () => {
    const ledger: LedgerData = {};
    const h = health();
    for (let i = 0; i < 84; i++) {
      const dk = day(SUN, -i);
      add(ledger, dk, '식비', 10000);
      if (i % 2 === 0) { workout(h, dk); add(ledger, dk, '배달', 20000 + (i % 3) * 1000); } else add(ledger, dk, '배달', 3000);
    }
    const v = weekView(data({ ledger, health: h }), WEEK, SUN);
    expect(v.findings.some((f) => f.id === 'workout-treat' && f.ma > f.mb)).toBe(true);
    expect(weeklyCandidates(data({ ledger, health: h }), v).some((c) => c.id.startsWith('find-'))).toBe(false);
  });

  it('falls back to week-over-week gains, then rings', () => {
    const g = growth();
    const h = health();
    for (let i = 0; i < 7; i++) {
      study(g, day('2026-11-23', i), 20);
      study(g, day(WEEK.first, i), 60);
    }
    workout(h, '2026-11-24');
    for (const i of [0, 2, 4]) workout(h, day(WEEK.first, i));
    const closed = new Set([0, 1, 2, 3].map((i) => day(WEEK.first, i)).concat(['2026-11-25']));
    const d = data({ growth: g, health: h, allClosed: (x) => closed.has(x) });
    const v = weekView(d, WEEK, SUN);
    const c = weeklyCandidates(d, v);
    expect(c.map((x) => x.tier)).toEqual([...c.map((x) => x.tier)].sort());
    const r = weeklyResult(d, WEEK, SUN, SHOWN);
    expect(r.head?.id).toBe('study-up');
    expect(r.text).toBe('공부를 지난주보다 4시간 40분 더 했어요');
    expect(r.lines.map((l) => l.text)).toEqual(expect.arrayContaining(['운동한 날이 3일이에요. 지난주보다 2일 늘었어요', '세 링을 다 채운 날이 4일이에요. 지난주보다 3일 늘었어요']));
  });

  it('says ring progress when that is all there is', () => {
    const g = growth();
    for (let i = 0; i < 7; i++) study(g, day(WEEK.first, i), 30);
    for (let i = 0; i < 7; i++) study(g, day('2026-11-23', i), 30);
    const closed = new Set([1, 2, 3, 5].map((i) => day(WEEK.first, i)).concat(['2026-11-23', '2026-11-26']));
    const r = weeklyResult(data({ growth: g, allClosed: (x) => closed.has(x) }), WEEK, SUN, SHOWN);
    expect(r.text).toBe('세 링을 다 채운 날이 4일이에요. 지난주보다 2일 늘었어요');
  });

  it('only mentions spending when it went down, as a percent when hidden', () => {
    const ledger: LedgerData = {};
    for (let i = 0; i < 7; i++) { add(ledger, day('2026-11-23', i), '식비', 30000); add(ledger, day(WEEK.first, i), '식비', 20000); }
    const shown = weeklyResult(data({ ledger }), WEEK, SUN, SHOWN);
    expect(shown.text).toBe('지난주보다 돈을 70,000원 덜 썼어요');
    const hidden = weeklyResult(data({ ledger }), WEEK, SUN, HIDDEN);
    expect(hidden.text).toBe('지난주보다 돈을 33% 덜 썼어요');

    const up: LedgerData = {};
    for (let i = 0; i < 7; i++) { add(up, day('2026-11-23', i), '식비', 20000); add(up, day(WEEK.first, i), '식비', 40000); }
    const vu = weekView(data({ ledger: up }), WEEK, SUN);
    expect(weeklyCandidates(data({ ledger: up }), vu).some((c) => c.id === 'spend-down' || /더 썼/.test(c.text))).toBe(false);
    // 매일 적은 건 칭찬한다
    expect(weeklyResult(data({ ledger: up }), WEEK, SUN, SHOWN).text).toBe('가계부를 일주일 내내 빠짐없이 적었어요');
  });
});

describe('no repeat', () => {
  const c = (id: string, tier: 1 | 2 | 3, score: number, marks: Candidate['marks'] = ['智']): Candidate => ({ id, tier, score, marks, text: id, plain: id });

  it('never picks the same story two weeks in a row', () => {
    const list = [c('find-workout-treat', 1, 0.5, ['體', '金']), c('study-up', 2, 0.9)];
    expect(pickWeekly(list, null)?.head.id).toBe('find-workout-treat');
    expect(pickWeekly(list, 'find-workout-treat')?.head.id).toBe('study-up');
    expect(pickWeekly([c('study-up', 2, 1)], 'study-up')).toBeNull();
  });

  it('remembers the last 8 weeks and reads last week', () => {
    let log: Record<string, string> = {};
    for (let i = 0; i < 10; i++) log = rememberPick(log, day('2026-10-05', i * 7), `id${i}`);
    expect(Object.keys(log)).toHaveLength(8);
    expect(lastPick(log, '2026-12-14')).toBe('id9');
    expect(rememberPick(log, '2026-12-07', null)['2026-12-07']).toBeUndefined();
  });

  it('end to end: a second week with the same top finding says something else', () => {
    const { ledger, h } = workoutTreatWorld();
    const g = growth();
    for (let i = 0; i < 5; i++) study(g, day(WEEK.first, i), 90);
    const r = weeklyResult(data({ ledger, health: h, growth: g }), WEEK, SUN, { hidden: false, lastId: 'find-workout-treat' });
    expect(r.head?.id).not.toBe('find-workout-treat');
    expect(r.text).not.toBeNull();
  });

  it('orders by tier, then score, then id', () => {
    const out = rank([c('b', 3, 1), c('a', 2, 0.1), c('z', 1, 0.1), c('y', 1, 0.1), c('x', 2, 0.9)]);
    expect(out.map((x) => x.id)).toEqual(['y', 'z', 'x', 'a', 'b']);
  });

  it('does not repeat the same family of finding below the headline', () => {
    const f = (id: string, score: number): Candidate => ({ ...c(id, 1, score, ['體', '金']), family: 'find-workout-money' });
    const p = pickWeekly([f('find-workout-treat', 1), f('find-workout-spend', 0.9), c('study-up', 2, 0.5)], null)!;
    expect(p.head.id).toBe('find-workout-treat');
    expect(p.more.map((x) => x.id)).toEqual(['study-up']);
    // 지난주에 배달 이야기를 했으면 이번 주에 하루 지출 이야기도 쉬어 간다
    expect(pickWeekly([f('find-workout-spend', 1), c('study-up', 2, 0.5)], 'find-workout-treat')?.head.id).toBe('study-up');
  });

  it('spreads supporting lines across spaces first', () => {
    const p = pickWeekly([c('h', 1, 1, ['體', '金']), c('s1', 2, 0.9, ['體']), c('s2', 2, 0.8, ['智'])], null)!;
    expect(p.more.map((x) => x.id)).toEqual(['s2', 's1']);
  });
});

describe('notification', () => {
  it('builds a Sunday note with a time and a next-day window', () => {
    const { ledger, h } = workoutTreatWorld();
    const r = weeklyResult(data({ ledger, health: h }), WEEK, '2026-12-03', HIDDEN);
    const n = weeklyNote(r, SUN, WEEKLY_DEFAULT)!;
    expect(n).toMatchObject({ key: 'weekly_2026-11-30', at: SUN, time: '21:00', until: '2026-12-07', title: '이번 주 잘살자', group: 'weekly', url: '/?action=weekly&w=2026-11-30' });
    expect(n.body).toBe(r.text);
    expect(weeklyNote({ ...r, text: null }, SUN, WEEKLY_DEFAULT)).toBeNull();
  });

  it('is due from the set time, late only in the daytime of the next day', () => {
    const n = { key: 'weekly_2026-11-30', at: SUN, time: '21:00', until: '2026-12-07' };
    expect(isDue(n, new Date(2026, 11, 6, 20, 59))).toBe(false);
    expect(isDue(n, new Date(2026, 11, 6, 21, 0))).toBe(true);
    expect(isDue(n, new Date(2026, 11, 6, 23, 59))).toBe(true);
    expect(isDue(n, new Date(2026, 11, 7, 3, 0))).toBe(false); // 새벽에는 안 울린다
    expect(isDue(n, new Date(2026, 11, 7, 9, 0))).toBe(true);
    expect(isDue(n, new Date(2026, 11, 7, 22, 0))).toBe(false);
    expect(isDue(n, new Date(2026, 11, 8, 12, 0))).toBe(false);
    expect(isDue(n, new Date(2026, 11, 6, 22, 0), { [n.key]: SUN })).toBe(false);
    // 시각 없는 예전 알림은 그날 아무 때나, 그날만
    const old = { key: 'card_x', at: SUN };
    expect(isDue(old, new Date(2026, 11, 6, 0, 1))).toBe(true);
    expect(isDue(old, new Date(2026, 11, 7, 12, 0))).toBe(false);
  });

  it('replaces only its own group in the schedule', () => {
    const cur: ScheduledNote[] = [
      { key: 'card_1', at: '2026-12-10', title: 'c', body: '' },
      { key: 'weekly_old', at: '2026-11-29', title: 'w', body: '', group: 'weekly' },
    ];
    const w = mergeGroup(cur, 'weekly', [{ key: 'weekly_2026-11-30', at: SUN, title: 'w', body: '' }]);
    expect(w.map((x) => x.key)).toEqual(['weekly_2026-11-30', 'card_1']);
    expect(w[0].group).toBe('weekly');
    const m = mergeGroup(w, 'money', [{ key: 'card_2', at: '2026-12-20', title: 'c', body: '' }]);
    expect(m.map((x) => x.key)).toEqual(['weekly_2026-11-30', 'card_2']);
  });
});

describe('rules', () => {
  it('needs at least four days and three active days', () => {
    expect(WEEKLY_RULES.minElapsed).toBe(4);
    expect(WEEKLY_RULES.minActiveDays).toBe(3);
  });
});
