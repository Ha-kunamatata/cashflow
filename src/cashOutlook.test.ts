import { describe, it, expect } from 'vitest';
import { cashOutlook } from './cashOutlook';
import { buildSpendModel } from './spendModel';
import type { ForecastDay, LedgerData } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = new Date(2026, 11, 4);

// 지난 6개월 하루 2만원 안팎 생활비
const ledger: LedgerData = {};
for (let d = new Date(2026, 5, 1); d < today; d.setDate(d.getDate() + 1)) {
  const a = 12000 + ((d.getDate() * 7919) % 17) * 1000;
  ledger[key(d)] = [{ id: key(d), type: 'expense', category: '식비', amount: a }];
}
const model = buildSpendModel(ledger, [], [], today);

/** 25일 월급, 14일 카드값이 있는 60일 예측 */
function forecast(start: number, salary = 3000000, card = 800000): ForecastDay[] {
  const out: ForecastDay[] = [];
  let bal = start;
  for (let i = 0; i < 60; i++) {
    const date = new Date(2026, 11, 4 + i);
    const dom = date.getDate();
    const events: ForecastDay['events'] = [];
    let income = 0, expense = 0;
    if (dom === 25) { income += salary; events.push({ name: '월급', amt: salary, type: 'income' }); }
    if (dom === 14) { expense += card; events.push({ name: '카드값', amt: card, type: 'expense' }); }
    const est = i === 0 ? 0 : Math.round(model.daily * model.weekday[date.getDay()]);
    expense += est;
    bal += income - expense;
    out.push({ date, income, expense, balance: bal, events, est, ym: date.getFullYear() * 100 + date.getMonth() + 1, dom, dk: key(date) });
  }
  return out;
}

describe('cashOutlook', () => {
  it('finds the low point before payday and the card bill that causes it', () => {
    const o = cashOutlook(forecast(1500000), model, 1500000, 300000);
    expect(o.probabilistic).toBe(true);
    expect(o.low.dk).toBe('2026-12-24');
    expect(o.nextIncome?.dk).toBe('2026-12-25');
    expect(o.drivers[0]).toMatchObject({ name: '카드값', amt: 800000 });
    expect(o.low.bad!).toBeLessThanOrEqual(o.low.mid);
  });

  it('rises in risk as the start balance falls', () => {
    const rich = cashOutlook(forecast(3000000), model, 3000000, 300000);
    const poor = cashOutlook(forecast(1100000), model, 1100000, 300000);
    expect(rich.level).toBe('ok');
    expect(rich.need).toBe(0);
    expect(poor.pBelow!).toBeGreaterThan(rich.pBelow!);
    expect(poor.level).not.toBe('ok');
    expect(poor.need).toBeGreaterThan(0);
  });

  it('gives a smaller safe daily allowance when money is tight', () => {
    const rich = cashOutlook(forecast(3000000), model, 3000000, 300000);
    const tight = cashOutlook(forecast(1400000), model, 1400000, 300000);
    expect(rich.safeDaily!).toBeGreaterThan(tight.safeDaily!);
    // 넉넉하면 평소보다 더 써도 되고, 빠듯하면 평소보다 덜 써야 한다
    expect(rich.safeDaily!).toBeGreaterThan(rich.usualDaily!);
    expect(tight.safeDaily!).toBeLessThan(tight.usualDaily!);
  });

  it('a what-if purchase makes things worse', () => {
    const fc = forecast(1600000);
    const base = cashOutlook(fc, model, 1600000, 300000);
    const buy = cashOutlook(fc, model, 1600000, 300000, { extra: { 1: 500000 } });
    expect(buy.pBelow!).toBeGreaterThan(base.pBelow!);
    expect(buy.low.mid).toBeLessThan(base.low.mid - 400000);
  });

  it('falls back to the plain forecast without a spending model', () => {
    const fc = forecast(600000);
    const o = cashOutlook(fc, null, 600000, 300000);
    expect(o.probabilistic).toBe(false);
    expect(o.pBelow).toBeNull();
    expect(o.low.mid).toBe(Math.min(...fc.slice(0, 60).map((f) => f.balance)));
    expect(o.level).not.toBe('ok');
  });
});
