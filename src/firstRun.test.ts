import { describe, it, expect } from 'vitest';
import * as FR from './firstRun';

const base: FR.FirstRunCtx = { demo: false, record: null, onboard: 'on', hasMoney: false, hasHealth: false, hasGrowth: false };

describe('shouldShowFirstRun', () => {
  it('새 계정(시작 안내 on, 기록 없음)에만 보인다', () => {
    expect(FR.shouldShowFirstRun(base)).toBe(true);
  });
  it('끝냈거나 건너뛴 계정, 둘러보기, 기존 사용자는 보지 않는다', () => {
    expect(FR.shouldShowFirstRun({ ...base, record: { done: true } })).toBe(false);
    expect(FR.shouldShowFirstRun({ ...base, demo: true })).toBe(false);
    expect(FR.shouldShowFirstRun({ ...base, onboard: 'off' })).toBe(false);
    expect(FR.shouldShowFirstRun({ ...base, onboard: null })).toBe(false);
    expect(FR.shouldShowFirstRun({ ...base, hasMoney: true })).toBe(false);
    expect(FR.shouldShowFirstRun({ ...base, hasHealth: true })).toBe(false);
    expect(FR.shouldShowFirstRun({ ...base, hasGrowth: true })).toBe(false);
  });
});

describe('parseFirstRun', () => {
  it('깨진 값은 버리고 쓸 수 있는 것만 읽는다', () => {
    expect(FR.parseFirstRun(null)).toBeNull();
    expect(FR.parseFirstRun('{oops')).toBeNull();
    expect(FR.parseFirstRun(JSON.stringify({ done: true, spaces: ['money', 'x', 'money', 'health'], payday: 40, at: 'bad' })))
      .toEqual({ done: true, spaces: ['money', 'health'] });
    expect(FR.parseFirstRun(JSON.stringify({ done: true, payday: 25, at: '2026-12-04', hideInsight: true })))
      .toEqual({ done: true, payday: 25, at: '2026-12-04', hideInsight: true });
  });
});

describe('orderSpaces', () => {
  const ORDER: FR.SpaceKey[] = ['growth', 'money', 'health'];
  it('고른 공간을 고른 순서대로 앞에', () => {
    expect(FR.orderSpaces(ORDER, ['health', 'money'])).toEqual(['health', 'money', 'growth']);
    expect(FR.orderSpaces(ORDER, ['money'])).toEqual(['money', 'growth', 'health']);
  });
  it('고른 게 없으면 원래 순서', () => {
    expect(FR.orderSpaces(ORDER, undefined)).toEqual(ORDER);
    expect(FR.orderSpaces(ORDER, [])).toEqual(ORDER);
  });
});

describe('moneyInsight', () => {
  const today = new Date(2026, 11, 4); // 12월 4일
  it('월급날까지 하루에 쓸 돈 (100원 단위로 내림)', () => {
    const i = FR.moneyInsight({ balance: 1_000_000, payday: 25, fixed: [], today })!;
    expect(i.text).toBe('월급날까지 하루 47,600원 쓸 수 있어요'); // 21일
    expect(i.sub).toContain('21일 남았어요');
  });
  it('월급날 전에 나갈 고정 지출은 빼고 계산한다', () => {
    const i = FR.moneyInsight({ balance: 1_000_000, payday: 25, fixed: [{ day: 10, amount: 300_000 }, { day: 1, amount: 500_000 }], today })!;
    expect(i.text).toBe('월급날까지 하루 33,300원 쓸 수 있어요');
    expect(i.sub).toContain('고정 지출 300,000원 빼고');
  });
  it('월급날이 지났으면 다음 달, 말일은 그달 말일로', () => {
    expect(FR.nextPayday(new Date(2026, 11, 26), 25)).toEqual(new Date(2027, 0, 25));
    expect(FR.nextPayday(new Date(2027, 1, 3), 31)).toEqual(new Date(2027, 1, 28));
  });
  it('오늘이 월급날이면 그렇게 말한다', () => {
    expect(FR.moneyInsight({ balance: 500_000, payday: 4, fixed: [], today })!.text).toBe('오늘은 월급날이에요');
  });
  it('잔고가 모자라면 빠듯하다고', () => {
    expect(FR.moneyInsight({ balance: 100_000, payday: 25, fixed: [{ day: 20, amount: 200_000 }], today })!.text).toBe('월급날까지 21일, 잔고가 빠듯해요');
  });
  it('잔고나 월급날이 없으면 없음', () => {
    expect(FR.moneyInsight({ balance: 0, payday: 25, fixed: [], today })).toBeNull();
    expect(FR.moneyInsight({ balance: 10, payday: null, fixed: [], today })).toBeNull();
  });
});

describe('weightInsight', () => {
  it('추세를 모르면 주 0.5kg로 걸리는 주를 알려 준다', () => {
    expect(FR.weightInsight({ current: 72, goal: 68, perWeek: null })!.text).toBe('목표까지 4kg, 주 0.5kg씩이면 8주');
  });
  it('내 추세가 목표 쪽이면 그 속도로', () => {
    const i = FR.weightInsight({ current: 72.4, goal: 69, perWeek: -0.4 })!;
    expect(i.text).toBe('목표까지 3.4kg, 이 속도면 9주');
    expect(i.sub).toContain('0.4kg씩 빠지고');
  });
  it('추세가 반대 방향이면 기본 속도로', () => {
    expect(FR.weightInsight({ current: 72, goal: 70, perWeek: 0.3 })!.text).toBe('목표까지 2kg, 주 0.5kg씩이면 4주');
  });
  it('늘리는 목표는 주 0.25kg', () => {
    expect(FR.weightInsight({ current: 55, goal: 57, perWeek: null })!.text).toBe('목표까지 2kg, 주 0.25kg씩이면 8주');
  });
  it('이미 목표면, 값이 없으면', () => {
    expect(FR.weightInsight({ current: 65, goal: 65, perWeek: null })!.text).toBe('목표 체중이에요');
    expect(FR.weightInsight({ current: null, goal: 65, perWeek: null })).toBeNull();
  });
});

describe('studyInsight', () => {
  it('하루 목표를 1년 시간으로', () => {
    const i = FR.studyInsight(60, 0)!;
    expect(i.text).toBe('하루 1시간이면 1년에 365시간이에요');
    expect(i.sub).toBe('오늘 첫 타이머를 켜 볼까요');
  });
  it('오늘 한 만큼 남은 시간', () => {
    expect(FR.studyInsight(90, 30)!.sub).toBe('오늘 30분 했어요, 1시간 남았어요');
    expect(FR.studyInsight(30, 45)!.sub).toBe('오늘 목표를 채웠어요 (45분)');
    expect(FR.studyInsight(0, 0)).toBeNull();
  });
});

describe('showInsightCard', () => {
  it('끝낸 뒤 2주 동안, 닫기 전까지', () => {
    const rec: FR.FirstRunRecord = { done: true, spaces: ['money'], at: '2026-12-04' };
    expect(FR.showInsightCard(rec, '2026-12-04')).toBe(true);
    expect(FR.showInsightCard(rec, '2026-12-18')).toBe(true);
    expect(FR.showInsightCard(rec, '2026-12-19')).toBe(false);
    expect(FR.showInsightCard({ ...rec, hideInsight: true }, '2026-12-05')).toBe(false);
    expect(FR.showInsightCard({ ...rec, spaces: [] }, '2026-12-05')).toBe(false);
    expect(FR.showInsightCard(null, '2026-12-05')).toBe(false);
  });
});
