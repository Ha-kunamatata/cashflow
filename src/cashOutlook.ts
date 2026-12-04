// ════════════════════════════════════════════════════════
// cashOutlook.ts — 잔고 부족 진단 (순수 함수)
//  "언제 얼마까지 내려가나", "얼마나 위험한가", "그럼 하루에 얼마까지 써도 되나",
//  "이걸 사면 어떻게 되나"를 한 번에 답한다.
//  확률은 spendModel의 몬테카를로로 구하고, 같은 시드를 써서 배율을 바꿔도
//  결과가 매끄럽게(단조롭게) 움직이게 한다.
// ════════════════════════════════════════════════════════
import type { ForecastDay } from './types';
import { simulateBalance, quantile, type SimDayInput, type SpendModel } from './spendModel';

export type OutlookLevel = 'ok' | 'warn' | 'danger';

export interface OutlookDriver { name: string; amt: number; dk: string }

export interface CashOutlook {
  level: OutlookLevel;
  /** 확률을 계산했는지 (생활비 모델이 없으면 고정 항목만 본 단순 계산) */
  probabilistic: boolean;
  /** 기간 안에 기준선 아래로 한 번이라도 갈 확률 */
  pBelow: number | null;
  /** 가장 낮아지는 날 (중앙값 경로 기준) */
  low: { i: number; dk: string; date: Date; mid: number; bad: number | null };
  /** 처음 기준선 아래로 내려가는 날 (중앙값 경로 기준, 없으면 null) */
  firstBelow: { i: number; dk: string; date: Date } | null;
  /** 다음 고정 수입 (없으면 null) */
  nextIncome: { i: number; dk: string; date: Date; amt: number; name: string } | null;
  /** 다음 수입 전날까지 하루 평균 써도 되는 생활비 (90% 확률로 기준선 위) */
  safeDaily: number | null;
  /** 평소 하루 생활비 (비교용) */
  usualDaily: number | null;
  /** 90% 확률로 기준선 위에 있으려면 더 있어야 하는 돈 (0이면 충분) */
  need: number;
  /** 최저점까지 잔고를 끌어내리는 큰 지출 */
  drivers: OutlookDriver[];
  horizon: number;
}

/** 예측 하루 → 시뮬레이션 입력 (확정 증감과 추정치를 나눈다) */
export function simDays(fc: ForecastDay[], extra: Record<number, number> = {}): SimDayInput[] {
  return fc.map((f, i) => {
    const bills = f.events.filter((e) => e.estimate && e.cardId).map((e) => ({ id: e.cardId as string, amt: e.amt }));
    const billSum = bills.reduce((s, b) => s + b.amt, 0);
    return {
      fixedDelta: f.income - (f.expense - (f.est || 0) - billSum) - (extra[i] || 0),
      weekday: f.date.getDay(),
      est: f.est || 0,
      bills,
    };
  });
}

const RUNS = 400;

function seedOf(start: number, n: number, model: SpendModel) {
  return (Math.round(start) ^ (n * 2654435761) ^ Math.round(model.daily * 7)) >>> 0;
}

export function cashOutlook(
  fc: ForecastDay[],
  model: SpendModel | null,
  start: number,
  line: number,
  opts: { extra?: Record<number, number>; horizon?: number } = {},
): CashOutlook {
  const horizon = Math.min(fc.length, opts.horizon ?? 90);
  const days = fc.slice(0, horizon);
  const extra = opts.extra || {};

  // 다음 고정 수입 (오늘 들어온 건 이미 잔고에 있다)
  let nextIncome: CashOutlook['nextIncome'] = null;
  for (let i = 1; i < days.length; i++) {
    const inc = days[i].events.filter((e) => e.type === 'income');
    if (inc.length) {
      const top = inc.reduce((a, b) => (b.amt > a.amt ? b : a));
      nextIncome = { i, dk: days[i].dk, date: days[i].date, amt: inc.reduce((s, e) => s + e.amt, 0), name: top.name };
      break;
    }
  }

  const ok = !!model?.ok;
  let mid: number[], bad: number[] | null = null, pBelow: number | null = null, need = 0;
  let safeDaily: number | null = null;

  if (ok && model) {
    const input = simDays(days, extra);
    const seed = seedOf(start, horizon, model);
    const sim = simulateBalance(start, input, model, line, { runs: RUNS, seed });
    mid = sim.p50;
    bad = sim.p10;
    pBelow = sim.pBelow;
    // 90% 시행에서 기준선 위: 최저 잔고의 10% 분위가 기준선에 닿으면 된다
    need = Math.max(0, Math.round(line - quantile(sim.mins, 0.1)));

    // 다음 수입 전날까지(없으면 30일) 생활비 배율을 이분 탐색
    const win = Math.max(2, nextIncome ? nextIncome.i : Math.min(30, horizon));
    const pAt = (scale: number) =>
      simulateBalance(start, input, model, line, { runs: 300, seed, scale, window: win, paths: false }).pBelow;
    const restEst = days.slice(1, win).reduce((s, f) => s + (f.est || 0), 0);
    if (restEst > 0) {
      if (pAt(0) > 0.1) safeDaily = 0;
      else {
        let lo = 0, hi = 1;
        while (pAt(hi) <= 0.1 && hi < 8) { lo = hi; hi *= 2; }
        for (let k = 0; k < 12; k++) {
          const m = (lo + hi) / 2;
          if (pAt(m) <= 0.1) lo = m; else hi = m;
        }
        safeDaily = Math.floor((restEst * lo) / Math.max(1, win - 1) / 100) * 100;
      }
    }
  } else {
    mid = days.map((f, i) => f.balance - sumExtra(extra, i));
    const lowest = Math.min(...mid);
    need = Math.max(0, Math.round(line - lowest));
  }

  let li = 0;
  for (let i = 1; i < mid.length; i++) if (mid[i] < mid[li]) li = i;
  let fb = -1;
  for (let i = 0; i < mid.length; i++) if (mid[i] < line) { fb = i; break; }

  // 최저점 직전까지 나가는 큰 고정 지출 (추정 생활비, 들어오는 돈 제외)
  const drivers: OutlookDriver[] = [];
  for (let i = 1; i <= li; i++) {
    for (const e of days[i].events) if (e.type === 'expense') drivers.push({ name: e.name, amt: e.amt, dk: days[i].dk });
  }
  drivers.sort((a, b) => b.amt - a.amt);

  const minMid = mid[li];
  let level: OutlookLevel = 'ok';
  if (pBelow != null) level = pBelow >= 0.5 || minMid < 0 ? 'danger' : pBelow >= 0.15 ? 'warn' : 'ok';
  else level = minMid < 0 ? 'danger' : minMid < line ? 'warn' : 'ok';

  return {
    level,
    probabilistic: ok,
    pBelow,
    low: { i: li, dk: days[li].dk, date: days[li].date, mid: Math.round(minMid), bad: bad ? Math.round(bad[li]) : null },
    firstBelow: fb >= 0 ? { i: fb, dk: days[fb].dk, date: days[fb].date } : null,
    nextIncome,
    safeDaily,
    usualDaily: ok && model ? Math.round(model.daily) : null,
    need,
    drivers: drivers.slice(0, 3),
    horizon,
  };
}

function sumExtra(extra: Record<number, number>, i: number) {
  let s = 0;
  for (const [k, v] of Object.entries(extra)) if (+k <= i) s += v;
  return s;
}
