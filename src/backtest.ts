// ════════════════════════════════════════════════════════
// backtest.ts — 생활비 예측이 실제로 얼마나 맞았는지 (순수 함수)
//  과거 어느 날에 서 있었다고 치고, 그날까지의 가계부만으로 다음 30일 생활비를
//  예측한 뒤 실제 쓴 돈과 비교한다. 30일씩 거슬러 올라가며 여러 번 반복한다.
//  비교 기준으로 "지난 30일만큼 또 쓴다"는 단순 예측의 오차도 함께 구한다.
// ════════════════════════════════════════════════════════
import type { Card, Entry, LedgerData } from './types';
import { buildSpendModel, fixedMatcher, isVariable, simulateBalance, median, type SimDayInput } from './spendModel';

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export interface BacktestWindow {
  /** 예측을 한 날 (이날부터 30일을 맞혀 본다) */
  from: string;
  to: string;
  predicted: number;
  /** 80% 범위 */
  lo: number;
  hi: number;
  actual: number;
  /** (예측 - 실제) / 실제 */
  error: number;
  inBand: boolean;
}

export interface Backtest {
  windows: BacktestWindow[];
  /** 오차 크기의 중앙값 (0.1 = 10%) */
  typicalError: number;
  /** 실제가 80% 범위 안에 든 비율 */
  coverage: number;
  /** 단순 예측(지난 30일과 같다)의 오차 중앙값 */
  naiveError: number | null;
}

export function backtestSpend(
  ledger: LedgerData,
  entries: Entry[],
  cards: Card[],
  today: Date,
  opts: { windows?: number; span?: number } = {},
): Backtest | null {
  const span = opts.span ?? 30;
  const maxW = opts.windows ?? 6;
  const isFixed = fixedMatcher(entries);
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const spendOn = (d: Date) => (ledger[key(d)] || []).reduce((s, it) => s + (isVariable(it, isFixed) ? Number(it.amount) || 0 : 0), 0);
  const sumRange = (from: Date, n: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += spendOn(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i));
    return s;
  };

  const windows: BacktestWindow[] = [];
  const naive: number[] = [];
  for (let k = 1; k <= maxW; k++) {
    const from = new Date(t0.getTime() - k * span * DAY);
    const m = buildSpendModel(ledger, entries, cards, from);
    if (!m.ok || m.daily <= 0) break;
    const days: SimDayInput[] = [];
    let predicted = 0;
    for (let i = 0; i < span; i++) {
      const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
      const est = m.daily * m.weekday[d.getDay()];
      predicted += est;
      days.push({ fixedDelta: 0, weekday: d.getDay(), est, bills: [] });
    }
    const sim = simulateBalance(0, days, m, -Infinity, { runs: 300, seed: 7 + k });
    const end = sim.p50.length - 1;
    // 평균(가끔 나가는 큰 지출까지 고르게 나눈 값) 대신, 보통의 30일을 뜻하는 중앙값과 비교한다
    predicted = -sim.p50[end];
    // 잔고가 0에서 출발해 생활비만큼 줄어든다: 많이 쓴 쪽이 p10
    const lo = Math.round(-sim.p90[end]);
    const hi = Math.round(-sim.p10[end]);
    const actual = Math.round(sumRange(from, span));
    if (actual <= 0) continue;
    const error = (predicted - actual) / actual;
    windows.push({ from: key(from), to: key(new Date(from.getTime() + (span - 1) * DAY)), predicted: Math.round(predicted), lo, hi, actual, error, inBand: actual >= lo && actual <= hi });
    const prev = sumRange(new Date(from.getTime() - span * DAY), span);
    if (prev > 0) naive.push(Math.abs(prev - actual) / actual);
  }
  if (windows.length < 2) return null;
  return {
    windows,
    typicalError: median(windows.map((w) => Math.abs(w.error))),
    coverage: windows.filter((w) => w.inBand).length / windows.length,
    naiveError: naive.length >= 2 ? median(naive) : null,
  };
}
