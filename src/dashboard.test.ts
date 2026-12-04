import { describe, it, expect } from 'vitest';
import * as DB from './dashboard';
import * as D from './health/date';
import { newCard } from './growth/cards';
import { emptyGrowth, type Goal, type GrowthData } from './growth/model';
import { emptyHealth, type HealthData } from './health/model';
import type { CardBill } from './cardBills';
import type { UpcomingLoanPayment } from './loans';

// 2026-12-04는 금요일 (주 시작 11/30 월요일)
const today = '2026-12-04';
const at = (dk: string) => new Date(`${dk}T00:00:00`);

const noMoney = (p: Partial<DB.MoneyTodoInput> = {}): DB.MoneyTodoInput => ({
  loans: [], bills: [], tomorrow: [], tomorrowBalance: null, dangerLine: 0, pace: [], hidden: false, ...p,
});
const loan = (daysUntil: number, payment = 477_415, name = '전세대출'): UpcomingLoanPayment => {
  const dk = D.add(today, daysUntil);
  return { loanId: 'l1', name, date: at(dk), dk, payment, daysUntil };
};
const bill = (daysUntil: number, amt: number, balanceAfter = 1_000_000): CardBill =>
  ({ daysUntil, date: at(D.add(today, daysUntil)), cardId: 'c1', name: '신한카드', amt, estimate: false, balanceAfter });

let n = 0;
function study(g: GrowthData, date: string, minutes: number) {
  (g.sessions[date] ||= []).push({ id: `s${n++}`, subjectId: null, minutes, at: null });
}
function withCards(count: number, perDay = 20): GrowthData {
  const g = emptyGrowth();
  g.profile.newPerDay = perDay;
  for (let i = 0; i < count; i++) g.cards.push(newCard(`c${i}`, `앞 ${i}`, '', null, '2026-12-01'));
  return g;
}
function healthWith(fn: (h: HealthData) => void): HealthData {
  const h = emptyHealth();
  fn(h);
  return h;
}

describe('pickTodos priority', () => {
  it('puts money due soon first, then review, exercise, plans and weight last', () => {
    const g = withCards(3);
    g.routines.push({ id: 'r1', text: '영단어 30개', subjectId: null, days: [0, 1, 2, 3, 4, 5, 6], createdOn: '2026-11-01' });
    const h = healthWith((x) => {
      x.exercises.push({ id: 'e1', name: '스쿼트', target: 30, unit: '회', days: [5], createdOn: '2026-11-01', archivedOn: null });
      x.weights['2026-12-03'] = 72.4;
    });
    const all = [
      ...DB.growthTodos(g, today),
      ...DB.moneyTodos(noMoney({
        loans: [loan(1)],
        pace: [{ category: '식비', spent: 400_000, usual: 200_000, ratio: 2, monthAvg: 500_000 }],
      })),
      ...DB.healthTodos(h, today),
    ];
    const { rows, more } = DB.pickTodos(all);
    expect(rows.map((r) => r.id)).toEqual(['m-loan', 'g-review', 'h-exercise', 'g-plans', 'm-pace']);
    expect(more).toBe(1);
    const wide = DB.pickTodos(all, 10).rows;
    expect(wide[wide.length - 1].id).toBe('h-weight');
  });

  it('keeps insertion order for equal priority', () => {
    const a: DB.Todo = { id: 'a', space: 'growth', priority: 50, title: 'a', action: 'g:today' };
    const b: DB.Todo = { id: 'b', space: 'health', priority: 50, title: 'b', action: 'h:today' };
    expect(DB.pickTodos([a, b]).rows.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('lifts a card bill above everything when the balance runs short', () => {
    const todos = DB.moneyTodos(noMoney({ loans: [loan(0)], bills: [bill(1, 900_000, -50_000)] }));
    const { rows } = DB.pickTodos(todos);
    expect(rows[0].id).toBe('m-card');
    expect(rows[0].tone).toBe('danger');
    expect(rows[0].title).toBe('내일 신한카드 결제일이에요');
  });

  it('ranks a loan three days away below today’s study', () => {
    const later = DB.moneyTodos(noMoney({ loans: [loan(3)] }))[0];
    expect(later.priority).toBe(DB.PRIORITY.loanLater);
    expect(later.title).toBe('3일 뒤 전세대출 상환일이에요');
    expect(later.priority).toBeLessThan(DB.PRIORITY.review);
  });
});

describe('growthTodos', () => {
  it('counts only today’s share of new cards', () => {
    const g = withCards(30, 20);
    g.reviewLog = Array.from({ length: 5 }, () => ({ d: today, g: 'g' as const, n: 1 as const }));
    const [r] = DB.growthTodos(g, today);
    expect(r.title).toBe('복습 카드 15장이 기다려요');
    expect(r.action).toBe('g:review');
  });

  it('flags an exam only when the week is behind', () => {
    const g = emptyGrowth();
    const x: Goal = {
      id: 'x', kind: 'exam', name: '정보처리기사', subjectId: null, date: '2027-01-10', targetHours: null,
      createdOn: '2026-10-01', status: 'active', closedOn: null, steps: [], weeklyHours: 10,
    };
    g.goals.push(x);
    expect(DB.growthTodos(g, today).map((t) => t.id)).toEqual(['g-exam-x']);
    for (const d of D.range('2026-11-30', today)) study(g, d, 120);
    expect(DB.growthTodos(g, today)).toEqual([]);
  });

  it('is empty without anything to do', () => {
    expect(DB.growthTodos(emptyGrowth(), today)).toEqual([]);
  });
});

describe('healthTodos', () => {
  it('asks for weight only from people who weigh in', () => {
    expect(DB.healthTodos(emptyHealth(), today)).toEqual([]);
    const old = healthWith((h) => { h.weights['2026-10-01'] = 70; });
    expect(DB.healthTodos(old, today)).toEqual([]);
    const recent = healthWith((h) => { h.weights['2026-12-02'] = 70; h.weights['2026-12-03'] = 70.2; });
    const [w] = DB.healthTodos(recent, today);
    expect(w.action).toBe('h:weight');
    expect(w.sub).toContain('2일째');
    recent.weights[today] = 70.1;
    expect(DB.healthTodos(recent, today)).toEqual([]);
  });

  it('skips exercise that is done or not scheduled today', () => {
    const h = healthWith((x) => {
      x.exercises.push({ id: 'e1', name: '스쿼트', target: 30, unit: '회', days: [5], createdOn: null, archivedOn: null });
      x.exercises.push({ id: 'e2', name: '플랭크', target: 1, unit: '분', days: [1], createdOn: null, archivedOn: null });
    });
    expect(DB.healthTodos(h, today).map((t) => t.title)).toEqual(['오늘 운동 1개가 남았어요']);
    h.logs[today] = { e1: { done: true } };
    expect(DB.healthTodos(h, today)).toEqual([]);
  });

  it('shows an unfinished routine run', () => {
    const [r] = DB.healthTodos(emptyHealth(), today, { name: '상체 A', done: 4, total: 12 });
    expect(r.title).toBe('상체 A 루틴을 마저 해요');
    expect(DB.healthTodos(emptyHealth(), today, { name: '상체 A', done: 12, total: 12 })).toEqual([]);
  });
});

describe('moneyTodos', () => {
  it('only warns about big fixed expenses tomorrow', () => {
    expect(DB.moneyTodos(noMoney({ tomorrow: [{ name: '넷플릭스', amt: 17_000 }] }))).toEqual([]);
    const [f] = DB.moneyTodos(noMoney({ tomorrow: [{ name: '월세', amt: 500_000 }, { name: '관리비', amt: 150_000 }] }));
    expect(f.title).toBe('내일 월세 외 1건이 나가요');
    expect(f.sub).toBe('모두 65만원이에요');
  });

  it('ignores card bills further than tomorrow', () => {
    expect(DB.moneyTodos(noMoney({ bills: [bill(2, 300_000)] }))).toEqual([]);
  });

  it('is empty with nothing coming up', () => {
    expect(DB.moneyTodos(noMoney())).toEqual([]);
  });
});

describe('masked balance', () => {
  it('hides amounts in money rows', () => {
    const rows = DB.moneyTodos(noMoney({
      hidden: true, loans: [loan(1)], bills: [bill(0, 320_000)], tomorrow: [{ name: '월세', amt: 500_000 }],
    }));
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(`${r.title} ${r.sub}`).not.toMatch(/\d+(\.\d+)?만?원/);
  });

  it('hides the money card number but keeps the savings rate', () => {
    const input: DB.MoneyCardInput = { hasData: true, income: 3_000_000, expense: 1_800_000, savingsRate: 40, daily: [0, 1, 2], todayExpense: 12_000, todayCount: 2, hidden: true };
    const c = DB.moneyCard(input);
    expect(c.value).toBe('●●●');
    expect(c.unit).toBe('');
    expect(c.sub).toBe('저축률 40%');
    const shown = DB.moneyCard({ ...input, hidden: false });
    expect(`${shown.value}${shown.unit}`).toBe('120만원');
    // 숨김이면 오늘 쓴 돈 대신 건수만
    expect(c.fact).toBe('오늘 2건 적었어요');
    expect(shown.fact).toBe('오늘 1.2만원 썼어요');
  });

  it('picks the money door fact: setup progress first, then today', () => {
    const base: DB.MoneyCardInput = { hasData: true, income: 0, expense: 0, savingsRate: null, daily: [], todayExpense: 0, todayCount: 0, hidden: false };
    expect(DB.moneyFact(base)).toBe('오늘은 아직 안 적었어요');
    expect(DB.moneyFact({ ...base, todayCount: 1 })).toBe('오늘은 무지출이에요');
    expect(DB.moneyFact({ ...base, setup: { done: 2, total: 5 } })).toBe('시작하기 2/5 했어요');
    expect(DB.moneyFact({ ...base, setup: { done: 5, total: 5 }, todayCount: 1, todayExpense: 5000 })).toBe('오늘 5,000원 썼어요');
  });

  it('shows spending when there is no income', () => {
    const c = DB.moneyCard({ hasData: true, income: 0, expense: 230_000, savingsRate: null, daily: [], todayExpense: 0, todayCount: 0, hidden: false });
    expect(c.label).toBe('이달 지출');
    expect(c.value).toBe('23만');
  });
});

describe('space cards', () => {
  it('turns into a start hint without data', () => {
    expect(DB.growthCard(emptyGrowth(), today).state).toBe('empty');
    expect(DB.healthCard(emptyHealth(), today).state).toBe('empty');
    const m = DB.moneyCard({ hasData: false, income: 0, expense: 0, savingsRate: null, daily: [], todayExpense: 0, todayCount: 0, hidden: true });
    expect(m.state).toBe('empty');
    // 빈 자금 문은 시작하기 체크리스트가 있는 자금 오늘로
    expect(m.action).toBe('m:home');
  });

  it('compares this week of study with the same days last week', () => {
    const g = emptyGrowth();
    study(g, '2026-11-24', 60); // 지난주 화
    study(g, '2026-11-28', 600); // 지난주 토: 비교 구간 밖
    study(g, '2026-12-01', 90);
    study(g, today, 60);
    const c = DB.growthCard(g, today);
    expect(c.label).toBe('이번 주 공부');
    expect(`${c.value}${c.unit}`).toBe('2.5시간');
    expect(c.sub).toBe('지난주보다 1시간 30분 더');
    expect(c.spark).toHaveLength(14);
    // 문은 그 공간의 오늘로 들어간다
    expect(c.action).toBe('g:today');
    expect(c.fact).toBe('오늘 1시간 했어요');
  });

  it('shows the nearest exam D-day as the growth fact', () => {
    const g = emptyGrowth();
    study(g, today, 30);
    const exam = (id: string, name: string, date: string): Goal => ({ id, kind: 'exam', name, subjectId: null, date, targetHours: null, createdOn: '2026-10-01', status: 'active', closedOn: null, steps: [] } as unknown as Goal);
    g.goals.push(exam('a', '토익', '2027-01-20'), exam('b', '정보처리기사', '2026-12-14'));
    expect(DB.growthFact(g, today)).toBe('정보처리기사 D-10');
    g.goals[1].date = today;
    expect(DB.growthFact(g, today)).toBe('정보처리기사 D-day');
  });

  it('shows today\'s workout progress as the health fact', () => {
    const h = healthWith((x) => {
      x.exercises.push({ id: 'e1', name: '스쿼트', target: 30, unit: '회', days: [5], createdOn: '2026-11-01', archivedOn: null });
      x.exercises.push({ id: 'e2', name: '플랭크', target: 3, unit: '분', days: [5], createdOn: '2026-11-01', archivedOn: null });
      x.logs[today] = { e1: { done: true } };
    });
    expect(DB.healthFact(h, today)).toBe('오늘 운동 1/2개 했어요');
    h.logs[today].e2 = { done: true };
    expect(DB.healthFact(h, today)).toBe('오늘 운동을 다 했어요');
    const water = healthWith((x) => { x.water[today] = 4; });
    expect(DB.healthFact(water, today)).toBe('오늘 물 4잔 마셨어요');
    expect(DB.healthFact(emptyHealth(), today)).toBe('');
  });

  it('uses the 7-day weight average, or workout days without recent weights', () => {
    const h = healthWith((x) => {
      x.weights['2026-11-25'] = 73; x.weights['2026-11-27'] = 73.2;
      x.weights['2026-12-01'] = 72.6; x.weights['2026-12-03'] = 72.4;
    });
    const c = DB.healthCard(h, today);
    expect(c.label).toBe('체중 7일 평균');
    expect(c.value).toBe('72.5');
    expect(c.sub).toBe('지난주보다 −0.6kg');
    expect(c.spark).toEqual([73, 73.2, 72.6, 72.4]);
    expect(c.action).toBe('h:today');

    const w = healthWith((x) => {
      x.weights['2026-10-01'] = 70;
      x.lifts['2026-12-01'] = [{ id: 'a', move: '스쿼트', kg: 60, reps: 5 }];
      x.lifts['2026-11-24'] = [{ id: 'b', move: '스쿼트', kg: 60, reps: 5 }];
      x.logs[today] = { e1: { done: true } };
    });
    const d = DB.healthCard(w, today);
    expect(d.label).toBe('이번 주 운동');
    expect(d.value).toBe('2');
    expect(d.sub).toBe('지난주 1일');
  });
});

describe('doneState and helpers', () => {
  it('praises only after doing something', () => {
    expect(DB.doneState(true).title).toBe('오늘 챙길 일을 다 했어요');
    expect(DB.doneState(false).title).toBe('지금 급한 일은 없어요');
  });

  it('picks 이/가 and rounds minutes into one unit', () => {
    expect(DB.iGa('월세')).toBe('월세가');
    expect(DB.iGa('관리비')).toBe('관리비가');
    expect(DB.iGa('보험료')).toBe('보험료가');
    expect(DB.iGa('적금')).toBe('적금이');
    expect(DB.minParts(45)).toEqual({ value: '45', unit: '분' });
    expect(DB.minParts(150)).toEqual({ value: '2.5', unit: '시간' });
  });
});
