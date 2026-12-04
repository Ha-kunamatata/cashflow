import { describe, it, expect } from 'vitest';
import { summaryLine, backTarget, launchView, cachedForDay, hubDate } from './hub';

describe('summaryLine', () => {
  it('counts every remaining todo', () => {
    expect(summaryLine([{}, {}, { tone: 'warn' }], false)).toEqual({ text: '오늘 챙길 일이 3개 남았어요', tone: 'todo' });
  });
  it('calls out urgent ones', () => {
    expect(summaryLine([{ tone: 'danger' }, {}], true)).toEqual({ text: '챙길 일 2개 중 1개가 급해요', tone: 'urgent' });
    expect(summaryLine([{ tone: 'danger' }], false)).toEqual({ text: '먼저 챙길 일이 1개 있어요', tone: 'urgent' });
  });
  it('is calm or praising when nothing is left', () => {
    expect(summaryLine([], true)).toEqual({ text: '오늘 챙길 일을 다 했어요', tone: 'done' });
    expect(summaryLine([], false)).toEqual({ text: '지금 급한 일은 없어요', tone: 'calm' });
  });
  it('never lists words with a middle dot', () => {
    for (const s of [summaryLine([{}], false), summaryLine([], true), summaryLine([{ tone: 'danger' }, {}], false)]) {
      expect(s.text).not.toContain('·');
    }
  });
});

describe('backTarget', () => {
  it('exits from the hub', () => {
    expect(backTarget({ view: 'hub', atRoot: true, fromHub: false })).toBe('exit');
  });
  it('goes up to the hub from a space root', () => {
    expect(backTarget({ view: 'money', atRoot: true, fromHub: false })).toBe('hub');
    expect(backTarget({ view: 'health', atRoot: true, fromHub: true })).toBe('hub');
  });
  it('goes back to the hub from a page entered straight from the hub', () => {
    expect(backTarget({ view: 'money', atRoot: false, fromHub: true })).toBe('hub');
  });
  it('goes to the space root from a deeper tab first', () => {
    expect(backTarget({ view: 'growth', atRoot: false, fromHub: false })).toBe('root');
  });
});

describe('launchView', () => {
  it('opens the hub on a plain cold launch', () => {
    expect(launchView(null)).toBe('hub');
    expect(launchView('')).toBe('hub');
    expect(launchView('unknown')).toBe('hub');
  });
  it('sends shortcuts and notifications straight to their space', () => {
    expect(launchView('forecast')).toBe('money');
    expect(launchView('loans')).toBe('money');
    expect(launchView('weight')).toBe('health');
    expect(launchView('water')).toBe('health');
  });
  it('keeps sheet-only shortcuts on the hub', () => {
    expect(launchView('add-expense')).toBe('hub');
    expect(launchView('import')).toBe('hub');
  });
});

describe('cachedForDay', () => {
  it('reuses a value only on the same day', () => {
    const c = { day: '2026-12-04', value: 3 };
    expect(cachedForDay(c, '2026-12-04')).toBe(3);
    expect(cachedForDay(c, '2026-12-05')).toBeUndefined();
    expect(cachedForDay(null, '2026-12-04')).toBeUndefined();
  });
  it('keeps a cached empty result', () => {
    expect(cachedForDay({ day: 'd', value: null }, 'd')).toBeNull();
  });
});

describe('hubDate', () => {
  it('formats month, day and weekday', () => {
    expect(hubDate(new Date(2026, 11, 4))).toBe('12월 4일 금요일');
  });
});
