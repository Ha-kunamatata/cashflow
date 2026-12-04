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
    // 10/5부터 두 배로 쓴다. 10/5에 한 예측은 그 뒤를 몰라 크게 빗나가고,
    // 한 달 뒤 예측은 바뀐 수준을 따라가 오차가 줄어든다
    const bt = backtestSpend(ledger((d) => (d >= new Date(2026, 9, 5) ? 40000 : 20000)), [], [], today)!;
    const [later, atShift] = bt.windows;
    expect(atShift.from).toBe('2026-10-05');
    expect(atShift.error).toBeLessThan(-0.3);
    expect(Math.abs(later.error)).toBeLessThan(Math.abs(atShift.error));
  });

  it('needs enough history', () => {
    expect(backtestSpend(ledger(() => 10000, 1), [], [], today)).toBeNull();
  });
});
