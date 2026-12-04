import { describe, it, expect } from 'vitest';
import * as R from './rings';
import * as D from './health/date';
import { emptyGrowth, type GrowthData } from './growth/model';
import { emptyHealth, type HealthData } from './health/model';
import type { BudgetMap, Entry, LedgerData, LedgerItem } from './types';

// 2026-12-04는 금요일 (주 시작 11/30 월요일, 12월은 31일)
const today = '2026-12-04';
const DOW = D.dow(today);

let n = 0;
const exp = (amount: number, category = '식비', memo = ''): LedgerItem => ({ id: `i${n++}`, type: 'expense', category, amount, memo });
const inc = (amount: number): LedgerItem => ({ id: `i${n++}`, type: 'income', category: '월급', amount, memo: '' });

function src(p: Partial<R.RingSource> = {}): R.RingSource {
  return { growth: null, health: null, ledger: {}, entries: [], budgets: {}, noSpendDays: [], hidden: false, ...p };
}
const ctx = (p: Partial<R.RingSource> = {}) => R.makeRingContext(src(p));

function study(g: GrowthData, date: string, minutes: number) {
  (g.sessions[date] ||= []).push({ id: `s${n++}`, subjectId: null, minutes, at: null });
}
function reviewed(g: GrowthData, date: string, count: number) {
  for (let i = 0; i < count; i++) g.reviewLog.push({ d: date, g: 'g' });
}
function planned(h: HealthData, days = [DOW], ids = ['ex1', 'ex2']) {
  for (const id of ids) h.exercises.push({ id, name: id, target: 10, unit: '회', days, createdOn: '2026-01-01', archivedOn: null });
}

describe('no data', () => {
  it('starts every ring empty without errors', () => {
    const d = R.dayRings(ctx(), today);
    for (const k of R.RING_ORDER) {
      expect(d[k].progress).toBe(0);
      expect(d[k].closed).toBe(false);
      expect(d[k].actions.length).toBeGreaterThan(0);
    }
    expect(d.closed).toBe(0);
    expect(R.ringsSummary(d).title).toBe('오늘의 세 링을 채워 봐요');
    expect(R.allClosedStreak(ctx(), today)).toEqual({ count: 0, alive: false });
  });
  it('tolerates broken pieces of data', () => {
    const g = emptyGrowth();
    g.profile.dailyMin = NaN as unknown as number;
    const c = ctx({ growth: g, ledger: { [today]: [null as unknown as LedgerItem] }, noSpendDays: 'x' as unknown as string[] });
    expect(() => R.dayRings(c, today)).not.toThrow();
    expect(R.growthRing(c, today).value).toBe('0분 / 1시간');
  });
});

describe('智 growth ring', () => {
  it('uses the daily goal, default 60 minutes', () => {
    const g = emptyGrowth();
    g.profile.dailyMin = 0;
    study(g, today, 30);
    expect(R.growthRing(ctx({ growth: g }), today).progress).toBe(0.5);
    g.profile.dailyMin = 120;
    expect(R.growthRing(ctx({ growth: g }), today).progress).toBe(0.25);
  });
  it('counts review cards as half a minute each, capped at half the goal', () => {
    const g = emptyGrowth();
    reviewed(g, today, 20); // 10분
    expect(R.growthRing(ctx({ growth: g }), today).progress).toBeCloseTo(10 / 60);
    reviewed(g, today, 200); // 110분이지만 30분까지만
    const r = R.growthRing(ctx({ growth: g }), today);
    expect(r.progress).toBe(0.5);
    expect(r.closed).toBe(false);
    reviewed(g, D.add(today, -1), 50); // 어제 복습은 오늘 링에 안 들어간다
    expect(R.growthRing(ctx({ growth: g }), today).progress).toBe(0.5);
  });
  it('clamps the drawn ring but keeps the overflow', () => {
    const g = emptyGrowth();
    study(g, today, 90);
    const r = R.growthRing(ctx({ growth: g }), today);
    expect(r.progress).toBe(1);
    expect(r.raw).toBe(1.5);
    expect(r.closed).toBe(true);
    expect(r.hint).toContain('30분 더');
  });
  it('explains itself in one line', () => {
    const g = emptyGrowth();
    study(g, today, 25);
    reviewed(g, today, 10);
    const r = R.growthRing(ctx({ growth: g }), today);
    expect(r.status).toBe('공부 25분, 복습 카드 10장(5분)을 했어요');
    expect(r.value).toBe('30분 / 1시간');
    expect(r.hint).toBe('공부 30분 남았어요');
    expect(r.short).toBe('30/60분');
  });
});

describe('金 money ring', () => {
  it('without a budget, logging alone closes it', () => {
    const c0 = ctx();
    expect(R.moneyRing(c0, today).progress).toBe(0);
    const r = R.moneyRing(ctx({ ledger: { [today]: [exp(12000)] } }), today);
    expect(r.closed).toBe(true);
    expect(r.parts).toHaveLength(1);
    expect(r.actions.map((a) => a.id)).toContain('budget');
  });
  it('does not reward spending more', () => {
    const small = R.moneyRing(ctx({ ledger: { [today]: [exp(1000)] } }), today);
    const big = R.moneyRing(ctx({ ledger: { [today]: [exp(900000)] } }), today);
    expect(big.raw).toBe(small.raw);
  });
  it('an explicit no-spend mark counts as logging', () => {
    const r = R.moneyRing(ctx({ noSpendDays: [today] }), today);
    expect(r.closed).toBe(true);
    expect(r.actions.find((a) => a.id === 'nospend')?.label).toBe('지출 없음 표시 지우기');
    // 어제 표시는 오늘에 안 들어간다
    expect(R.moneyRing(ctx({ noSpendDays: [D.add(today, -1)] }), today).progress).toBe(0);
  });
  it('income alone is not logging spending', () => {
    expect(R.moneyRing(ctx({ ledger: { [today]: [inc(3_000_000)] } }), today).progress).toBe(0);
  });

  const budgets: BudgetMap = { '2026-12': { 식비: 310_000, 교통: 0 } };
  it('daily allowance is the rest of the month budget split over the days left, as of the morning', () => {
    // 12/4: 남은 날 28일, 어제까지 식비 30,000 → (310,000 − 30,000) / 28 = 10,000
    const ledger: LedgerData = { '2026-12-01': [exp(30000), exp(99999, '교통')], [today]: [exp(50000)] };
    expect(R.dayAllowance(ledger, budgets, today)).toBe(10000);
    // 오늘 쓴 돈은 오늘 한도를 바꾸지 않는다
    expect(R.dayAllowance({ ...ledger, [today]: [] }, budgets, today)).toBe(10000);
    expect(R.dayAllowance(ledger, {}, today)).toBeNull();
    expect(R.dayAllowance(ledger, { '2026-11': { 식비: 1 } }, today)).toBeNull();
  });
  it('allowance never goes negative', () => {
    expect(R.dayAllowance({ '2026-12-01': [exp(900000)] }, budgets, today)).toBe(0);
  });
  it('with a budget: half for logging, half for staying within', () => {
    const within = R.moneyRing(ctx({ budgets, ledger: { [today]: [exp(8000)] } }), today);
    expect(within.progress).toBe(1);
    expect(within.status).toMatch(/썼어요, 하루 예산 .+ 안이에요$/);
    const over = R.moneyRing(ctx({ budgets, ledger: { [today]: [exp(80000)] } }), today);
    expect(over.progress).toBe(0.5);
    expect(over.closed).toBe(false);
    expect(over.status).toContain('넘었어요');
  });
  it('not logging is not rewarded by the allowance half', () => {
    expect(R.moneyRing(ctx({ budgets }), today).progress).toBe(0);
  });
  it('a no-spend day with a budget closes the ring', () => {
    expect(R.moneyRing(ctx({ budgets, noSpendDays: [today] }), today).progress).toBe(1);
  });
  it('a real expense overrides a stale no-spend mark', () => {
    const r = R.moneyRing(ctx({ budgets, noSpendDays: [today], ledger: { [today]: [exp(500000)] } }), today);
    expect(r.progress).toBe(0.5);
    expect(r.actions.some((a) => a.id === 'nospend')).toBe(false);
  });
  it('fixed bills and unbudgeted categories do not break the allowance', () => {
    const entries: Entry[] = [{ id: 'e', type: 'expense', category: '식비', name: '급식비', amount: 200000, repeat: '매월', day: 4 }];
    const ledger = { [today]: [exp(200000, '식비', '급식비'), exp(70000, '쇼핑'), exp(5000)] };
    expect(R.moneyRing(ctx({ budgets, entries, ledger }), today).progress).toBe(1);
  });
  it('hides amounts when the balance is hidden', () => {
    const r = R.moneyRing(ctx({ budgets, hidden: true, ledger: { [today]: [exp(8000)] } }), today);
    expect(r.status).not.toMatch(/\d/);
  });
  it('a new month starts a fresh allowance', () => {
    const ledger: LedgerData = { '2026-11-29': [exp(300000)] };
    const b: BudgetMap = { '2026-11': { 식비: 300000 }, '2026-12': { 식비: 310000 } };
    expect(R.dayAllowance(ledger, b, '2026-11-30')).toBe(0);
    expect(R.dayAllowance(ledger, b, '2026-12-01')).toBe(10000);
  });
});

describe('體 health ring', () => {
  it('scheduled exercise is 70%, care logs are 30%', () => {
    const h = emptyHealth();
    planned(h);
    h.logs[today] = { ex1: { done: true } };
    expect(R.healthRing(ctx({ health: h }), today).progress).toBeCloseTo(0.35);
    h.logs[today].ex2 = { done: true };
    expect(R.healthRing(ctx({ health: h }), today).progress).toBeCloseTo(0.7);
    h.weights[today] = 70;
    h.sleep[today] = 7;
    h.water[today] = 4; // 8잔 중 4잔
    const r = R.healthRing(ctx({ health: h }), today);
    expect(r.progress).toBeCloseTo(0.95);
    h.water[today] = 12;
    expect(R.healthRing(ctx({ health: h }), today).closed).toBe(true);
    expect(R.healthRing(ctx({ health: h }), today).progress).toBe(1);
  });
  it('lifting six sets counts as moving when nothing is scheduled', () => {
    const h = emptyHealth();
    h.lifts[today] = Array.from({ length: 3 }, (_, i) => ({ id: `l${i}`, move: '벤치', kg: 40, reps: 10 }));
    expect(R.healthRing(ctx({ health: h }), today).progress).toBeCloseTo(0.35);
    h.lifts[today].push(...Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, move: '벤치', kg: 40, reps: 10 })));
    expect(R.healthRing(ctx({ health: h }), today).progress).toBeCloseTo(0.7);
  });
  it('a planned rest day fills from care logs only', () => {
    const h = emptyHealth();
    planned(h, [(DOW + 1) % 7]);
    const r0 = R.healthRing(ctx({ health: h }), today);
    expect(r0.status.startsWith('오늘은 쉬는 날이에요')).toBe(true);
    expect(r0.progress).toBe(0);
    h.weights[today] = 70;
    h.sleep[today] = 7;
    h.water[today] = 8;
    expect(R.healthRing(ctx({ health: h }), today).closed).toBe(true);
  });
  it('no plan and no records stays empty and offers actions', () => {
    const r = R.healthRing(ctx({ health: emptyHealth() }), today);
    expect(r.progress).toBe(0);
    expect(r.actions.map((a) => a.id)).toEqual(['workout', 'weight', 'water']);
  });
  it('archived exercises are not scheduled', () => {
    const h = emptyHealth();
    planned(h);
    h.exercises.forEach((e) => { e.archivedOn = '2026-11-01'; });
    const r = R.healthRing(ctx({ health: h }), today);
    expect(r.parts[0].label).toBe('근력 6세트');
  });
});

describe('week and streak', () => {
  function perfect(days: string[]) {
    const g = emptyGrowth();
    const h = emptyHealth();
    const ledger: LedgerData = {};
    for (const d of days) {
      study(g, d, 60);
      h.weights[d] = 70; h.sleep[d] = 7; h.water[d] = 8;
      h.lifts[d] = Array.from({ length: 6 }, (_, i) => ({ id: `${d}${i}`, move: '스쿼트', kg: 60, reps: 5 }));
      ledger[d] = [exp(5000)];
    }
    return { g, h, ledger };
  }
  it('shows this week from Monday with future days empty', () => {
    const w = R.weekRings(ctx(), today);
    expect(w.map((d) => d.date)).toEqual(D.range('2026-11-30', '2026-12-06'));
    expect(w[4].isToday).toBe(true);
    expect(w[5].rings).toBeNull();
    expect(w[0].rings?.closed).toBe(0);
  });
  it('counts consecutive all-closed days, alive when today is closed', () => {
    const { g, h, ledger } = perfect(['2026-12-01', '2026-12-02', '2026-12-03']);
    const c = ctx({ growth: g, health: h, ledger });
    expect(R.allClosedStreak(c, today)).toEqual({ count: 3, alive: false });
    const p = perfect(['2026-12-01', '2026-12-02', '2026-12-03', today]);
    const c2 = ctx({ growth: p.g, health: p.h, ledger: p.ledger });
    expect(R.allClosedStreak(c2, today)).toEqual({ count: 4, alive: true });
    expect(R.ringsSummary(R.dayRings(c2, today)).title).toBe('세 링을 모두 채웠어요');
  });
  it('a gap breaks the streak', () => {
    const { g, h, ledger } = perfect(['2026-12-01', '2026-12-03']);
    expect(R.allClosedStreak(ctx({ growth: g, health: h, ledger }), today).count).toBe(1);
  });
});

describe('day boundaries', () => {
  it('uses the local calendar day', () => {
    expect(R.ringDayKey(new Date(2026, 11, 4, 23, 59, 59))).toBe('2026-12-04');
    expect(R.ringDayKey(new Date(2026, 11, 5, 0, 0, 0))).toBe('2026-12-05');
    expect(R.ringDayKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    expect(R.ringDayKey(new Date(2027, 0, 1, 0, 1))).toBe('2027-01-01');
  });
  it('records just before midnight belong to that day only', () => {
    const g = emptyGrowth();
    study(g, '2026-12-03', 60);
    const c = ctx({ growth: g, ledger: { '2026-12-03': [exp(1000)] } });
    expect(R.growthRing(c, '2026-12-03').closed).toBe(true);
    expect(R.growthRing(c, today).progress).toBe(0);
    expect(R.moneyRing(c, today).progress).toBe(0);
  });
  it('week starts on Monday across a month boundary', () => {
    expect(R.weekRings(ctx(), '2026-12-01')[0].date).toBe('2026-11-30');
    expect(R.weekRings(ctx(), '2026-11-29')[6].date).toBe('2026-11-29');
  });
});

describe('copy', () => {
  it('summary and a11y lines stay short and never use the middle dot', () => {
    const g = emptyGrowth();
    study(g, today, 20);
    const d = R.dayRings(ctx({ growth: g }), today);
    const s = R.ringsSummary(d);
    expect(s.title).toBe('세 링이 차오르고 있어요');
    expect(s.sub).toBe('공부 40분 남았어요');
    expect(s.mark).toBe('growth');
    const a = R.ringsA11y(d);
    expect(a).toContain('공부 33%');
    for (const k of R.RING_ORDER) {
      for (const t of [d[k].status, d[k].rule, d[k].hint, d[k].value, d[k].short]) expect(t).not.toContain('·');
    }
  });
  it('share lines hide amounts unless asked', () => {
    const budgets: BudgetMap = { '2026-12': { 식비: 310_000 } };
    const c = ctx({ budgets, ledger: { [today]: [exp(8000)] } });
    const d = R.dayRings(c, today);
    const off = R.shareLines(c, d, false);
    expect(off).toHaveLength(3);
    expect(off.join(' ')).not.toMatch(/원/);
    expect(R.shareLines(c, d, true)[1]).toMatch(/원/);
  });
});

describe('no-spend storage', () => {
  it('normalizes old or broken values', () => {
    expect(R.normalizeNoSpendDays(undefined)).toEqual([]);
    expect(R.normalizeNoSpendDays({})).toEqual([]);
    expect(R.normalizeNoSpendDays(['2026-12-04', 'x', 3, '2026-12-01', '2026-12-04'])).toEqual(['2026-12-01', '2026-12-04']);
    const many = Array.from({ length: 500 }, (_, i) => D.add('2025-01-01', i));
    const out = R.normalizeNoSpendDays(many);
    expect(out).toHaveLength(R.NO_SPEND_MAX);
    expect(out[out.length - 1]).toBe(many[many.length - 1]);
  });
  it('toggles a day on and off', () => {
    const on = R.toggleNoSpend(undefined, today);
    expect(on).toEqual([today]);
    expect(R.toggleNoSpend(on, today)).toEqual([]);
  });
});
