import { describe, it, expect } from 'vitest';
import { periodOf, shiftPeriod, comparePeriod, elapsedDays, periodTitle, rangeCashflow, spaceStats, headline, weekTiles, changeOf, SPEND_FLOOR } from './review';
import { buildPeriodReview, buildMonthReview, monthDays, type PeriodReview } from './monthReview';
import { crossFindings, FINDING_RULES } from './crossFindings';
import type { LedgerData } from './types';
import type { GrowthData } from './growth/model';
import type { HealthForReview } from './yearReview';

const fmt = (n: number) => `${Math.round(n / 10000)}만원`;
const add = (l: LedgerData, dk: string, category: string, amount: number, type: 'expense' | 'income' = 'expense') => {
  (l[dk] ||= []).push({ id: `${dk}-${category}-${(l[dk] || []).length}`, type, category, amount } as never);
};
const p2 = (n: number) => String(n).padStart(2, '0');
const day = (start: string, i: number) => {
  const [y, m, d] = start.split('-').map(Number);
  const t = new Date(y, m - 1, d + i);
  return `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
};

describe('periods', () => {
  it('weeks start on Monday and months cover the whole month', () => {
    expect(periodOf('week', '2026-12-06')).toEqual({ kind: 'week', first: '2026-11-30', last: '2026-12-06' }); // 일요일
    expect(periodOf('week', '2026-11-30')).toMatchObject({ first: '2026-11-30' }); // 월요일
    expect(periodOf('month', '2026-02-14')).toMatchObject({ first: '2026-02-01', last: '2026-02-28' });
    expect(shiftPeriod(periodOf('week', '2026-01-01'), -1)).toMatchObject({ first: '2025-12-22', last: '2025-12-28' });
    expect(shiftPeriod(periodOf('month', '2026-01-31'), -1)).toMatchObject({ first: '2025-12-01', last: '2025-12-31' });
  });

  it('compares an unfinished period with the same number of days before it', () => {
    const w = periodOf('week', '2026-12-03'); // 목요일
    expect(elapsedDays(w, '2026-12-03')).toBe(4);
    expect(comparePeriod(w, '2026-12-03')).toEqual({ first: '2026-11-23', last: '2026-11-26', partial: true });
    expect(comparePeriod(w, '2026-12-10')).toEqual({ first: '2026-11-23', last: '2026-11-29', partial: false });
    const m = periodOf('month', '2026-03-30');
    expect(comparePeriod(m, '2026-03-31').partial).toBe(false);
    expect(comparePeriod(m, '2026-03-30')).toMatchObject({ first: '2026-02-01', last: '2026-02-28', partial: true });
  });

  it('names the period', () => {
    expect(periodTitle(periodOf('week', '2026-12-04'), '2026-12-04')).toBe('이번 주');
    expect(periodTitle(periodOf('week', '2026-11-25'), '2026-12-04')).toBe('지난주');
    expect(periodTitle(periodOf('month', '2025-11-02'), '2026-12-04')).toBe('2025년 11월');
  });
});

describe('buildPeriodReview', () => {
  it('gives the month review the same numbers', () => {
    const health = { weights: { '2026-11-01': 70, '2026-11-28': 68.5 }, logs: { '2026-11-02': { a: { done: true } } }, sleep: { '2026-11-02': 7 } };
    const days = monthDays(2026, 10);
    const a = buildMonthReview(2026, 10, null, null, null, health, null);
    const b = buildPeriodReview(days[0], days[days.length - 1], null, null, null, health, null);
    expect({ money: b.money, health: b.health, growth: b.growth }).toEqual({ money: a.money, health: a.health, growth: a.growth });
  });

  it('builds a week from the ledger alone, leaving out transfers', () => {
    const l: LedgerData = {};
    add(l, '2026-11-30', '식비', 30000);
    add(l, '2026-12-01', '이체', 500000);
    add(l, '2026-12-02', '카페', 10000);
    add(l, '2026-12-07', '식비', 99999); // 다음 주
    const cf = rangeCashflow(l, '2026-11-30', '2026-12-06');
    expect(cf).toEqual({ income: 0, expense: 40000, savingsRate: null, catTotals: { 식비: 30000, 카페: 10000 } });
    const r = buildPeriodReview('2026-11-30', '2026-12-06', cf, { income: 0, expense: 50000, savingsRate: null, catTotals: {} }, l, null, null);
    expect(r.money).toMatchObject({ expense: 40000, expenseChange: -0.2, recordDays: 3, topCat: { category: '식비', share: 0.75 } });
  });
});

const pr = (o: Partial<PeriodReview>): PeriodReview => ({ first: '2026-11-30', last: '2026-12-06', money: null, health: null, growth: null, ...o });
const G = (minutes: number, extra: object = {}) => ({ minutes, studyDays: 3, booksDone: 0, reviews: 0, recall: null, exam: null, ...extra });
const H = (workoutDays: number, extra: object = {}) => ({ workoutDays, weightStart: null, weightEnd: null, weightDays: 0, sleepAvg: null, liftDays: 0, liftVolume: 0, prMoves: [], ...extra });
const M = (expense: number, expenseChange: number | null, extra: object = {}) => ({ income: 0, expense, savingsRate: null, expenseChange, topCat: { category: '식비', amount: expense / 2, share: 0.5 }, recordDays: 5, ...extra });

describe('spaceStats', () => {
  it('compares each space with the period before and hides amounts', () => {
    const cur = pr({ growth: G(300, { reviews: 40, recall: 0.8 }), money: M(200000, -0.2), health: H(4, { sleepAvg: 7.25, liftVolume: 6000, liftDays: 3 }) });
    const prev = pr({ growth: G(240, { reviews: 30, recall: 0.7 }), money: M(250000, null), health: H(2, { sleepAvg: 6.5, liftVolume: 5000, liftDays: 2 }) });
    const hid = spaceStats(cur, prev, 'week', false, fmt);
    expect(hid.growth[0]).toMatchObject({ label: '공부 시간', value: '5시간', delta: '+1시간', tone: 'good' });
    expect(hid.growth[1]).toMatchObject({ label: '복습한 카드', value: '40장', sub: '기억률 80%', delta: '+10%p' });
    expect(hid.money[0]).toMatchObject({ label: '쓴 돈', value: '●●●', delta: '20% 덜', tone: 'good' });
    expect(JSON.stringify(hid.money)).not.toMatch(/만원/);
    expect(hid.health.map((s) => s.label)).toEqual(['운동한 날', '근력 볼륨', '평균 수면']);
    expect(hid.health[0]).toMatchObject({ value: '4일', delta: '+2일', tone: 'good' });
    expect(hid.health[1]).toMatchObject({ value: '6.0톤', delta: '20% 더' });
    const shown = spaceStats(cur, prev, 'week', true, fmt);
    expect(shown.money[0].value).toBe('20만원');
  });

  it('keeps month savings rate and works without a previous period', () => {
    const s = spaceStats(pr({ money: M(2_000_000, null, { income: 3_000_000, savingsRate: 33 }) }), null, 'month', true, fmt);
    expect(s.money.map((x) => x.label)).toEqual(['쓴 돈', '저축률', '가장 많이 쓴 곳']);
    expect(s.money[1]).toMatchObject({ value: '33%', sub: '100만원 남김' });
    expect(s.money[0].delta).toBeUndefined();
  });
});

describe('headline', () => {
  it('names the two biggest changes, good or bad', () => {
    const cur = pr({ growth: G(300), money: M(200000, 0.25), health: H(3) });
    const prev = pr({ growth: G(120), money: M(160000, null), health: H(3) });
    expect(headline(cur, prev, 'week', false)).toBe('지난주보다 공부를 3시간 더 했고 돈은 25% 더 썼어요');
    expect(headline(cur, prev, 'week', true)).toMatch(/^지난주 같은 때보다/);
  });
  it('says it was similar when nothing moved, and says when nothing was recorded', () => {
    const cur = pr({ growth: G(100), health: H(3) });
    expect(headline(cur, pr({ growth: G(95), health: H(3) }), 'month', false)).toBe('지난달과 비슷하게 보냈어요. 운동 3일, 공부 1시간 40분을 기록했어요');
    expect(headline(pr({}), null, 'month', true)).toBe('이번 달은 아직 기록이 없어요');
  });
});

describe('small baselines', () => {
  it('turns big jumps into multiples and tiny baselines into a plain difference', () => {
    expect(changeOf(120, 100)).toEqual({ kind: 'pct', p: 20, up: true });
    expect(changeOf(80, 100)).toEqual({ kind: 'pct', p: 20, up: false });
    expect(changeOf(100.2, 100)).toEqual({ kind: 'same' });
    expect(changeOf(377, 100)).toEqual({ kind: 'times', x: '3.8' });
    expect(changeOf(200, 100)).toEqual({ kind: 'times', x: '2' });
    expect(changeOf(1500, 100)).toEqual({ kind: 'times', x: '15' });
    expect(changeOf(50000, 12000, SPEND_FLOOR.week)).toEqual({ kind: 'small', diff: 38000 });
    expect(changeOf(50000, 0, SPEND_FLOOR.week)).toEqual({ kind: 'small', diff: 50000 });
    expect(changeOf(5, 0)).toBeNull();
    expect(changeOf(5, null, 100)).toBeNull();
  });

  it('never says hundreds of percent in the headline when last week was tiny', () => {
    // 지난주 1만 2천 원 → 이번 주 4만 5천 원 (예전에는 '275% 더 썼어요')
    const cur = pr({ money: M(45000, 2.75) });
    const prev = pr({ money: M(12000, null) });
    const shown = headline(cur, prev, 'week', false, { showAmounts: true, fmt: (n) => `${n.toLocaleString('en-US')}원` });
    expect(shown).toBe('지난주보다 돈은 33,000원 더 썼어요');
    expect(shown).not.toMatch(/%/);
    // 금액을 숨겼으면 방향만
    expect(headline(cur, prev, 'week', false, { showAmounts: false, fmt })).toBe('지난주보다 돈은 더 썼어요');
    expect(headline(cur, prev, 'week', false)).toBe('지난주보다 돈은 더 썼어요');
    // 작은 차이는 이야기하지 않는다
    expect(headline(pr({ money: M(20000, 0.6) }), pr({ money: M(12500, null) }), 'week', false)).not.toMatch(/돈/);
  });

  it('uses multiples above double when the baseline is real', () => {
    const cur = pr({ money: M(1_130_000, 2.77) });
    const prev = pr({ money: M(300_000, null) });
    expect(headline(cur, prev, 'month', false)).toBe('지난달보다 돈은 3.8배 썼어요');
    const s = spaceStats(cur, prev, 'month', false, fmt);
    expect(s.money[0]).toMatchObject({ delta: '3.8배', tone: 'bad' });
  });

  it('shows the plain difference on the stat tile only when amounts are visible', () => {
    const cur = pr({ money: M(45000, 2.75) });
    const prev = pr({ money: M(12000, null) });
    expect(spaceStats(cur, prev, 'week', true, fmt).money[0]).toMatchObject({ delta: '+3만원', tone: 'bad' });
    expect(spaceStats(cur, prev, 'week', false, fmt).money[0].delta).toBeUndefined();
    const hidden = weekTiles(cur, prev, false, fmt);
    expect(hidden.some((t) => /% (더|덜)/.test(`${t.value} ${t.sub}`))).toBe(false);
    expect(hidden.find((t) => t.label === '지출')).toBeUndefined();
    expect(weekTiles(cur, prev, true, fmt)[0]).toMatchObject({ sub: '지난주보다 3만원 더' });
    expect(weekTiles(pr({ money: M(113000, 2.77) }), pr({ money: M(30000, null) }), false, fmt)[0]).toMatchObject({ value: '3.8배 씀' });
  });
});

describe('weekTiles', () => {
  it('makes week tiles without amounts when hidden', () => {
    const t = weekTiles(pr({ growth: G(90), money: M(100000, -0.1), health: H(2) }), pr({ growth: G(60) }), false, fmt);
    expect(t.map((x) => x.value)).toEqual(['10% 덜 씀', '식비', '5일', '1시간 30분', '2일']);
    expect(t.find((x) => x.label === '공부한 시간')!.sub).toBe('지난주보다 30분 더');
    expect(JSON.stringify(t)).not.toMatch(/만원/);
  });
});

// ── 함께 보면 ────────────────────────────────────────────

const END = '2026-12-06';
const START = day(END, -(FINDING_RULES.windowDays - 1));
let seed = 3;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function build(signal: boolean) {
  seed = 3;
  const ledger: LedgerData = {};
  const health: HealthForReview & { lifts: Record<string, never[]> } = { weights: {}, logs: {}, sleep: {}, lifts: {} };
  const sessions: Record<string, { id: string; subjectId: null; minutes: number }[]> = {};
  for (let i = 0; i < FINDING_RULES.windowDays; i++) {
    const d = day(START, i);
    const workout = rnd() < 0.45;
    if (workout) health.logs[d] = { a: { done: true } };
    const sleep = 5.5 + Math.round(rnd() * 6) / 2; // 5.5 ~ 8.5
    health.sleep![d] = sleep;
    // 신호 있음: 운동한 날 배달이 적고, 잘 잔 날 공부를 더 한다
    const treat = signal ? (workout ? 4000 : 16000) + Math.round(rnd() * 6000) : Math.round(rnd() * 20000);
    add(ledger, d, '배달', treat);
    add(ledger, d, '식비', 8000 + Math.round(rnd() * 4000));
    const study = signal ? (sleep >= 7 ? 70 : 30) + Math.round(rnd() * 20) : Math.round(rnd() * 90);
    sessions[d] = [{ id: d, subjectId: null, minutes: study }];
  }
  return { ledger, health, growth: { sessions } as unknown as GrowthData };
}

describe('crossFindings', () => {
  it('finds a real link and says it moved together, not why', () => {
    const { ledger, health, growth } = build(true);
    const f = crossFindings(ledger, health, growth, END);
    const ids = f.map((x) => x.id);
    expect(ids).toContain('workout-treat');
    expect(ids).toContain('sleep-study');
    const wt = f.find((x) => x.id === 'workout-treat')!;
    expect(wt.text).toMatch(/^운동한 날은 배달과 술에 평균 \d+% 덜 썼어요$/);
    expect(wt.p).toBeLessThan(FINDING_RULES.maxP);
    expect(wt.text).not.toMatch(/원/);
    expect(f.find((x) => x.id === 'sleep-study')!.text).toMatch(/^7시간 이상 잔 날은 공부를 평균 \d+분 더 했어요$/);
    expect(f.length).toBeLessThanOrEqual(3);
  });

  it('says nothing when there is no signal', () => {
    const { ledger, health, growth } = build(false);
    expect(crossFindings(ledger, health, growth, END)).toEqual([]);
  });

  it('says nothing with too few days, even with a big gap', () => {
    const { ledger, health } = build(true);
    const short: LedgerData = {};
    for (const k of Object.keys(ledger).sort().slice(-10)) short[k] = ledger[k];
    const h = { ...health, logs: Object.fromEntries(Object.entries(health.logs).filter(([k]) => k in short)), sleep: {} };
    expect(crossFindings(short, h, null, END)).toEqual([]);
  });

  it('ignores data outside the 12 weeks', () => {
    const { ledger, health, growth } = build(true);
    expect(crossFindings(ledger, health, growth, day(END, 200))).toEqual([]);
  });
});
