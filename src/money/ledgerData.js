// ════════════════════════════════════════════════════════
// money/ledgerData.js — 가계부 데이터 집계 (일, 월, 연)
// ════════════════════════════════════════════════════════
import { p2 } from '../utils';
import { state } from '../state';

// ── 가계부 헬퍼 ──────────────────────────────────────
export function getLedgerDay(dk) {
  const items   = state.ledgerData?.[dk] || [];
  const expense = items.filter(i => i.type === 'expense').reduce((s, i) => s + i.amount, 0);
  const income  = items.filter(i => i.type === 'income' ).reduce((s, i) => s + i.amount, 0);
  return { expense, income, items };
}

export function getLedgerMonth(year, month) {
  const prefix   = `${year}-${p2(month + 1)}`;
  let expense = 0, income = 0;
  const catTotals = {};
  const dayMap    = {};

  for (const [dk, items] of Object.entries(state.ledgerData || {})) {
    if (!dk.startsWith(prefix)) continue;
    for (const item of items) {
      if (item.type === 'expense') {
        expense += item.amount;
        catTotals[item.category] = (catTotals[item.category] || 0) + item.amount;
        const day = parseInt(dk.split('-')[2], 10);
        dayMap[day] = (dayMap[day] || 0) + item.amount;
      } else {
        income += item.amount;
      }
    }
  }
  return { expense, income, net: income - expense, catTotals, dayMap };
}

export function getLedgerYear(year) {
  let expense = 0, income = 0;
  const monthMap = {}; // {month: {expense, income}}
  for (const [dk, items] of Object.entries(state.ledgerData || {})) {
    if (!dk.startsWith(String(year))) continue;
    const m = parseInt(dk.split('-')[1], 10);
    if (!monthMap[m]) monthMap[m] = { expense: 0, income: 0 };
    for (const item of items) {
      if (item.type === 'expense') { expense += item.amount; monthMap[m].expense += item.amount; }
      else                         { income  += item.amount; monthMap[m].income  += item.amount; }
    }
  }
  return { expense, income, net: income - expense, monthMap };
}

/**
 * 한 달의 수입과 지출 (앱 전체에서 같은 기준으로 쓴다)
 * = 그 달에 해당하는 고정 수입과 지출(매월 반복, 종료월 전) + 가계부 기록
 */
export function getMonthCashflow(year, month) {
  const ym = year * 100 + month + 1;
  const active = (e) => e.repeat === '매월' && (!e.endMonth || parseInt(e.endMonth, 10) >= ym);
  const fixedIncome = (state.entries || []).filter((e) => e.type === 'income' && active(e)).reduce((s, e) => s + e.amount, 0);
  const fixedExpense = (state.entries || []).filter((e) => e.type === 'expense' && active(e)).reduce((s, e) => s + e.amount, 0);
  const cd = (state.cardData || {})[String(ym)] || {};
  const cardExtra = (cd.hyundai || 0) + (cd.kookmin || 0);
  const led = getLedgerMonth(year, month);
  const income = fixedIncome + led.income;
  const expense = fixedExpense + cardExtra + led.expense;
  const savingsRate = income > 0 ? Math.round(((income - expense) / income) * 100) : null;
  return { income, expense, net: income - expense, savingsRate, fixedIncome, fixedExpense, ledgerIncome: led.income, ledgerExpense: led.expense, catTotals: led.catTotals, ym };
}
