import { describe, it, expect } from 'vitest';
import { effectiveDay, dayDist, matchEntries, reviewEntries, findNewRecurring, settledThisMonth, nextDue } from './fixedSync';
import type { Card, Entry, LedgerData, LedgerItem } from './types';

const today = new Date(2026, 11, 4); // 12/4
let n = 0;
function add(l: LedgerData, dk: string, it: Partial<LedgerItem>) {
  (l[dk] ||= []).push({ id: `i${n++}`, type: 'expense', category: '식비', amount: 0, ...it } as LedgerItem);
}
/** 매일 잡다한 지출 (가계부를 쓰고 있다는 표시이자 잡음) */
function noise(l: LedgerData) {
  for (let d = new Date(2026, 5, 1); d < today; d.setDate(d.getDate() + 1)) {
    const dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    add(l, dk, { memo: ['김밥천국', '스타벅스', 'GS25'][d.getDate() % 3], amount: 4000 + (d.getDate() % 7) * 1000, category: '외식' });
  }
}
const salary: Entry = { id: 'sal', type: 'income', category: '월급', name: '월급', amount: 3200000, repeat: '매월', day: 25 };

describe('helpers', () => {
  it('clamps day 31 to the end of short months', () => {
    expect(effectiveDay(31, 2026, 10)).toBe(30); // 11월
    expect(effectiveDay(31, 2027, 1)).toBe(28); // 2월
    expect(effectiveDay(15, 2026, 10)).toBe(15);
  });
  it('treats month end and start as close', () => {
    expect(dayDist(31, 1)).toBe(1);
    expect(dayDist(10, 15)).toBe(5);
  });
  it('finds the next due date, skipping a month already settled', () => {
    expect(nextDue(salary, today).getDate()).toBe(25);
    expect(nextDue(salary, today, true).getMonth()).toBe(0);
    expect(nextDue({ ...salary, day: 31 }, new Date(2026, 10, 3)).getDate()).toBe(30);
  });
});

describe('reviewEntries', () => {
  it('suggests the new salary after one raised payday', () => {
    const l: LedgerData = {};
    noise(l);
    add(l, '2026-09-25', { type: 'income', category: '월급', memo: '(주)잘살자 급여', amount: 3200000 });
    add(l, '2026-10-24', { type: 'income', category: '월급', memo: '(주)잘살자 급여', amount: 3200000 });
    add(l, '2026-11-25', { type: 'income', category: '월급', memo: '(주)잘살자 급여', amount: 3350000 });
    const tips = reviewEntries(l, [salary], today);
    expect(tips).toHaveLength(1);
    expect(tips[0]).toMatchObject({ kind: 'update', entryId: 'sal', to: { amount: 3350000, day: 25 } });
  });

  it('needs two changed months before touching an expense', () => {
    const rent: Entry = { id: 'r', type: 'expense', category: '기타지출', name: '월세', amount: 600000, repeat: '매월', day: 1 };
    const l: LedgerData = {};
    noise(l);
    add(l, '2026-10-01', { memo: '월세', amount: 600000, category: '주거' });
    add(l, '2026-11-01', { memo: '월세', amount: 650000, category: '주거' });
    expect(reviewEntries(l, [rent], today)).toHaveLength(0);
    add(l, '2026-12-01', { memo: '월세', amount: 650000, category: '주거' });
    expect(reviewEntries(l, [rent], today)[0]).toMatchObject({ kind: 'update', to: { amount: 650000, day: 1 } });
  });

  it('moves the day when it keeps arriving on another day', () => {
    const l: LedgerData = {};
    noise(l);
    for (const dk of ['2026-09-21', '2026-10-21', '2026-11-21']) add(l, dk, { type: 'income', category: '월급', memo: '급여', amount: 3200000 });
    expect(reviewEntries(l, [salary], today)[0]).toMatchObject({ kind: 'update', to: { amount: 3200000, day: 21 } });
  });

  it('asks whether a vanished item has ended', () => {
    const gym: Entry = { id: 'g', type: 'expense', category: '기타지출', name: '스포애니', amount: 89000, repeat: '매월', day: 3 };
    const l: LedgerData = {};
    noise(l);
    for (const dk of ['2026-07-03', '2026-08-03', '2026-09-03']) add(l, dk, { memo: '스포애니 강남점', amount: 89000, category: '운동, 헬스' });
    const t = reviewEntries(l, [gym], today);
    expect(t[0]).toMatchObject({ kind: 'end', endMonth: '202609' });
  });

  it('does not match random spending by amount alone', () => {
    const ins: Entry = { id: 'x', type: 'expense', category: '보험', name: '실손보험', amount: 38000, repeat: '매월', day: 5 };
    const l: LedgerData = {};
    add(l, '2026-11-05', { memo: '이마트', amount: 38000, category: '식료품' });
    expect(matchEntries(l, [ins], today).get('x')).toHaveLength(0);
  });
});

describe('findNewRecurring', () => {
  const cards: Card[] = [{ id: 'c1', name: '현대', payDay: 15, type: 'credit' }];
  it('finds unregistered income and expenses but not card charges or subscriptions', () => {
    const l: LedgerData = {};
    noise(l);
    for (const m of ['09', '10', '11']) {
      add(l, `2026-${m}-25`, { memo: '아파트관리비', amount: 182000 + +m * 1000, category: '관리비' });
      add(l, `2026-${m}-10`, { type: 'income', memo: '과외비', amount: 400000, category: '부수입' });
      add(l, `2026-${m}-12`, { memo: '넷플릭스', amount: 13500, category: '구독' });
      add(l, `2026-${m}-07`, { memo: 'SKT 통신요금', amount: 55000, category: '인터넷, 통신', cardId: 'c1' });
    }
    const t = findNewRecurring(l, [], today, cards);
    const names = t.map((x) => x.name);
    expect(names).toContain('아파트관리비');
    expect(names).toContain('과외비');
    expect(names).not.toContain('넷플릭스');
    expect(names.some((x) => x.includes('SKT'))).toBe(false);
    const mg = t.find((x) => x.name === '아파트관리비')!;
    expect(mg).toMatchObject({ type: 'expense', category: '공과금', day: 25, months: 3, confidence: 'high' });
    expect(t[0].type).toBe('income');
  });

  it('skips what is already registered and what stopped long ago', () => {
    const l: LedgerData = {};
    for (const m of ['06', '07']) add(l, `2026-${m}-15`, { memo: '필라테스', amount: 150000, category: '운동, 헬스' });
    for (const m of ['10', '11']) add(l, `2026-${m}-25`, { type: 'income', category: '월급', memo: '급여', amount: 3200000 });
    expect(findNewRecurring(l, [salary], today)).toHaveLength(0);
  });

  it('reads the whole year and tolerates an old price change', () => {
    const l: LedgerData = {};
    noise(l);
    for (let m = 1; m <= 11; m++) {
      const mm = String(m).padStart(2, '0');
      add(l, `2026-${mm}-20`, { memo: 'KT 인터넷', amount: m <= 5 ? 33000 : 38500, category: '인터넷, 통신' });
    }
    const t = findNewRecurring(l, [], today).find((x) => x.name === 'KT 인터넷')!;
    expect(t.months).toBe(11);
    expect(t.amount).toBe(38500);
  });

  it('handles payments that slide across month end', () => {
    const l: LedgerData = {};
    for (const dk of ['2026-08-31', '2026-10-01', '2026-10-31', '2026-11-30']) add(l, dk, { memo: '어머니 용돈', amount: 300000, category: '이체' });
    const t = findNewRecurring(l, [], today);
    expect(t).toHaveLength(1);
  });
});

describe('settledThisMonth', () => {
  it('flags a salary that came in early so the forecast does not add it again', () => {
    const e = { ...salary, day: 5 };
    const l: LedgerData = {};
    add(l, '2026-11-05', { type: 'income', category: '월급', memo: '급여', amount: 3200000 });
    expect(settledThisMonth(l, [e], today).has('sal')).toBe(false);
    add(l, '2026-12-03', { type: 'income', category: '월급', memo: '급여', amount: 3200000 });
    expect(settledThisMonth(l, [e], today).has('sal')).toBe(true);
  });
  it('ignores items whose due day already passed', () => {
    const e = { ...salary, day: 2 };
    const l: LedgerData = {};
    add(l, '2026-12-02', { type: 'income', category: '월급', memo: '급여', amount: 3200000 });
    expect(settledThisMonth(l, [e], today).has('sal')).toBe(false);
  });
});
