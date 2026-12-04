import { describe, it, expect } from 'vitest';
import { backtestSpend } from './backtest';
import type { LedgerData } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = new Date(2026, 11, 4);
let s = 9;
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;

function ledger(fn: (d: Date) => number, months = 8): LedgerData {
  const l: LedgerData = {};
  for (let d = new Date(today.getFullYear(), today.getMonth() - months, 1); d < today; d.setDate(d.getDate() + 1)) {
    const a = Math.round(fn(new Date(d)));
    if (a > 0) l[key(d)] = [{ id: key(d), type: 'expense', category: '식비', amount: a }];
  }
  return l;
}

describe('backtestSpend', () => {
  it('is close for a steady spender and the band covers reality most of the time', () => {
    const bt = backtestSpend(ledger((d) => (d.getDay() % 6 === 0 ? 40000 : 15000) * (0.7 + rnd() * 0.6)), [], [], today)!;
    expect(bt.windows.length).toBeGreaterThanOrEqual(4);
    expect(bt.typicalError).toBeLessThan(0.1);
    expect(bt.coverage).toBeGreaterThanOrEqual(0.5);
    for (const w of bt.windows) expect(w.lo).toBeLessThanOrEqual(w.hi);
  });

  it('only uses records before each cutoff', () => {
    // 최근 두 달만 두 배로 쓰면, 가장 최근 창의 예측은 그 전 수준이라 크게 빗나간다
    const bt = backtestSpend(ledger((d) => (d >= new Date(2026, 9, 5) ? 40000 : 20000)), [], [], today)!;
    const first = bt.windows[0];
    expect(first.error).toBeLessThan(-0.2);
  });

  it('needs enough history', () => {
    expect(backtestSpend(ledger(() => 10000, 1), [], [], today)).toBeNull();
  });
});
