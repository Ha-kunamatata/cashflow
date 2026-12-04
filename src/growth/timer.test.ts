import { describe, expect, it } from 'vitest';
import { clockText, focusProgress, lastSubject, parseTimer, timerMs, type Timer } from './timer';
import { shortMin, wantsWeeklyNudge } from './view';
import { emptyGrowth } from './model';

const base: Timer = { subjectId: 's1', startedAt: 1_000_000, acc: 0, date: '2026-12-04', clock: '09:00' };

describe('timerMs', () => {
  it('adds the running stretch to earlier stretches', () => {
    expect(timerMs({ ...base, acc: 60_000 }, 1_000_000 + 30_000)).toBe(90_000);
  });
  it('counts only acc while paused', () => {
    expect(timerMs({ ...base, startedAt: null, acc: 5_000 }, 9_999_999)).toBe(5_000);
  });
  it('never goes negative when the device clock moves back', () => {
    expect(timerMs({ ...base, acc: 10_000 }, 1_000_000 - 60_000)).toBe(10_000);
    expect(timerMs(null)).toBe(0);
  });
});

describe('clockText', () => {
  it('shows mm:ss under an hour and h:mm:ss above', () => {
    expect(clockText(65_000)).toBe('01:05');
    expect(clockText(3_725_000)).toBe('1:02:05');
    expect(clockText(-5)).toBe('00:00');
  });
});

describe('parseTimer', () => {
  it('reads a stored timer', () => {
    expect(parseTimer(JSON.stringify(base))).toEqual(base);
  });
  it('rejects broken or partial values', () => {
    expect(parseTimer(null)).toBeNull();
    expect(parseTimer('{"startedAt":')).toBeNull();
    expect(parseTimer('"x"')).toBeNull();
    expect(parseTimer(JSON.stringify({ ...base, startedAt: 'soon' }))).toBeNull();
    expect(parseTimer(JSON.stringify({ ...base, date: 'today' }))).toBeNull();
  });
  it('fills safe defaults for missing optional fields', () => {
    const t = parseTimer(JSON.stringify({ startedAt: null, acc: -3, date: '2026-12-04' }));
    expect(t).toEqual({ subjectId: null, startedAt: null, acc: 0, date: '2026-12-04', clock: '' });
  });
});

describe('lastSubject', () => {
  it('picks the subject of the latest session, skipping archived ones', () => {
    const g = emptyGrowth();
    g.subjects = [
      { id: 'a', name: '영어', color: 0, archivedOn: null },
      { id: 'b', name: '수학', color: 1, archivedOn: '2026-11-01' },
    ];
    g.sessions = {
      '2026-12-01': [{ id: '1', subjectId: 'a', minutes: 30 }],
      '2026-12-03': [{ id: '2', subjectId: 'a', minutes: 10 }, { id: '3', subjectId: 'b', minutes: 10 }, { id: '4', subjectId: null, minutes: 5 }],
    };
    expect(lastSubject(g)).toBe('a');
    g.subjects[1].archivedOn = null;
    expect(lastSubject(g)).toBe('b');
  });
  it('is null with no sessions', () => {
    expect(lastSubject(emptyGrowth())).toBeNull();
  });
});

describe('focusProgress', () => {
  it('adds whole running minutes to today and compares with the goal', () => {
    expect(focusProgress(30, 20 * 60_000 + 59_000, 60)).toEqual({ total: 50, left: 10, ratio: 50 / 60 });
    expect(focusProgress(70, 0, 60)).toEqual({ total: 70, left: 0, ratio: 1 });
  });
});

describe('shortMin', () => {
  it('uses hours from 60 minutes and rounds', () => {
    expect(shortMin(45.4)).toBe('45m');
    expect(shortMin(59.6)).toBe('1h');
    expect(shortMin(126)).toBe('2.1h');
  });
});

describe('wantsWeeklyNudge', () => {
  const g = emptyGrowth();
  g.sessions = { '2026-12-01': [{ id: '1', subjectId: null, minutes: 30 }] };
  it('asks on Friday to Sunday when this week has study but no reflection', () => {
    expect(wantsWeeklyNudge(g, '2026-12-04')).toBe(true); // 금
    expect(wantsWeeklyNudge(g, '2026-12-06')).toBe(true); // 일
    expect(wantsWeeklyNudge(g, '2026-12-03')).toBe(false); // 목
  });
  it('stays quiet once written or with no study this week', () => {
    expect(wantsWeeklyNudge({ ...g, reviews: { '2026-11-30': '잘했어요' } }, '2026-12-05')).toBe(false);
    expect(wantsWeeklyNudge(emptyGrowth(), '2026-12-05')).toBe(false);
  });
});
