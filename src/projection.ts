// ════════════════════════════════════════════════════════
// projection.ts — 이번 달 월말 지출 예상 (순수 함수)
//  "지금까지 쓴 돈 ÷ 지난 날 × 한 달"은 월초 월세 한 번에도 크게 튀고,
//  주말에 더 쓰는 습관도 모른다. 그래서
//   1) 월세처럼 한 번 나가는 큰 돈은 그대로 두고 늘려 잡지 않는다
//   2) 이번 달 속도와 지난 3개월 속도를 날짜가 지날수록 이번 달 쪽으로 섞는다
//   3) 남은 날마다 요일 비중을 곱해 더한다
// ════════════════════════════════════════════════════════
import type { Entry, LedgerData, LedgerItem } from './types';
import { NON_SPENDING } from './insights';
import { fixedMatcher, quantile } from './spendModel';

export interface CatProjection {
  category: string;
  spent: number;
  /** 월말까지 더 쓸 것으로 보이는 돈 */
  more: number;
  projected: number;
  budget: number;
  /** 예산을 맞추려면 남은 날 하루에 써도 되는 돈 (예산 없으면 null) */
  perDay: number | null;
}

export interface MonthProjection {
  /** 남은 날 (오늘 포함) */
  daysLeft: number;
  spent: number;
  projected: number;
  /** 아래로 10%, 위로 90% (대략적인 범위) */
  low: number;
  high: number;
  budget: number;
  perDay: number | null;
  cats: CatProjection[];
  /** 이번 달 속도에 둔 비중 (0~1) */
  weightNow: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dkOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
/** 이번 달 기록을 이 정도 날 수만큼 믿으면 지난 기록과 반반 */
const HALF = 15;

export function monthEndProjection(
  ledger: LedgerData,
  entries: Entry[],
  now: Date,
  budget: Record<string, number> = {},
): MonthProjection {
  const y = now.getFullYear(), m = now.getMonth(), today = now.getDate();
  const dim = new Date(y, m + 1, 0).getDate();
  const isFixed = fixedMatcher(entries);
  // 이체, 저축은 빼되 그 카테고리에 예산을 잡아뒀으면 센다
  const counts = (it: LedgerItem) => it.type === 'expense' && (!NON_SPENDING.has(it.category) || (budget[it.category] || 0) > 0);

  // ── 지난 3개월: 카테고리별 하루 속도, 요일 비중, 한 건 금액 분포 ──
  const histCat = new Map<string, number>();
  const histItems = new Map<string, number[]>();
  const wdSum = Array(7).fill(0), wdN = Array(7).fill(0);
  let histDays = 0, histTotal = 0, histMonths = 0;
  const monthTotals: number[] = [];
  for (let k = 1; k <= 3; k++) {
    const p = new Date(y, m - k, 1);
    const py = p.getFullYear(), pm = p.getMonth();
    const pdim = new Date(py, pm + 1, 0).getDate();
    let any = false, mt = 0;
    const days: number[] = [];
    for (let d = 1; d <= pdim; d++) {
      let sum = 0;
      for (const it of ledger[dkOf(py, pm, d)] || []) {
        if (!counts(it)) continue;
        any = true;
        const a = Number(it.amount) || 0;
        if (isFixed(it)) continue;
        sum += a;
        histCat.set(it.category, (histCat.get(it.category) || 0) + a);
        const arr = histItems.get(it.category) || [];
        arr.push(a);
        histItems.set(it.category, arr);
      }
      days.push(sum);
      mt += sum;
    }
    if (!any) continue;
    histMonths++;
    histDays += pdim;
    histTotal += mt;
    monthTotals.push(mt);
    days.forEach((v, i) => { const wd = new Date(py, pm, i + 1).getDay(); wdSum[wd] += v; wdN[wd]++; });
  }
  const histMean = histDays ? histTotal / histDays : 0;
  let wdW = wdSum.map((s, i) => {
    const raw = histMean > 0 && wdN[i] ? s / wdN[i] / histMean : 1;
    return (raw * wdN[i] + 4) / (wdN[i] + 4);
  });
  const avgW = wdW.reduce((s, v) => s + v, 0) / 7;
  wdW = wdW.map((w) => w / avgW);

  // 오늘까지는 쓴 날, 내일부터는 남은 날로 본다 (요일 비중 합)
  let restWeight = 0, pastWeight = 0;
  for (let d = 1; d <= dim; d++) {
    const w = wdW[new Date(y, m, d).getDay()];
    if (d <= today) pastWeight += w; else restWeight += w;
  }

  // ── 이번 달 ──
  const spentCat = new Map<string, number>();
  const flowCat = new Map<string, number>(); // 늘려 잡을 돈 (한 번짜리 큰 돈과 고정 지출 제외)
  for (let d = 1; d <= today; d++) {
    for (const it of ledger[dkOf(y, m, d)] || []) {
      if (!counts(it)) continue;
      const a = Number(it.amount) || 0;
      spentCat.set(it.category, (spentCat.get(it.category) || 0) + a);
      if (isFixed(it)) continue;
      const hist = histItems.get(it.category);
      // 평소 한 건 금액의 상위 10%보다 훨씬 크면 한 번짜리로 본다
      if (hist && hist.length >= 5) {
        const s = [...hist].sort((p, q) => p - q);
        if (a > Math.max(quantile(s, 0.9) * 2, 50000)) continue;
      }
      flowCat.set(it.category, (flowCat.get(it.category) || 0) + a);
    }
  }

  const weightNow = today / (today + HALF);
  const cats: CatProjection[] = [];
  const allCats = new Set([...spentCat.keys(), ...histCat.keys(), ...Object.keys(budget)]);
  const daysLeft = dim - today + 1;
  for (const c of allCats) {
    const spent = spentCat.get(c) || 0;
    const rateNow = pastWeight > 0 ? (flowCat.get(c) || 0) / pastWeight : 0;
    const rateHist = histDays ? (histCat.get(c) || 0) / histDays : null;
    const rate = rateHist == null ? rateNow : weightNow * rateNow + (1 - weightNow) * rateHist;
    let more = Math.max(0, Math.round(rate * restWeight));
    // 한 달에 한두 번 몰아서 나가는 카테고리(헬스장, 학원 등)는 속도로 늘리지 않고
    // 평소 한 달 금액까지만 본다
    const nHist = histItems.get(c)?.length || 0;
    if (histMonths > 0 && nHist > 0 && nHist / histMonths < 2.5) {
      const usual = ((histCat.get(c) || 0) / histDays) * dim;
      more = Math.max(0, Math.round(usual - spent));
    }
    const b = budget[c] || 0;
    cats.push({
      category: c, spent, more, projected: spent + more, budget: b,
      perDay: b > 0 ? Math.max(0, Math.floor((b - spent) / daysLeft / 100) * 100) : null,
    });
  }
  cats.sort((a, b) => b.projected - a.projected);

  const spent = cats.reduce((s, c) => s + c.spent, 0);
  const more = cats.reduce((s, c) => s + c.more, 0);
  const totalBudget = Object.values(budget).reduce((s, v) => s + (v || 0), 0);

  // 범위: 지난 달들의 월 합계가 흔들린 정도를 남은 기간 비율만큼 적용
  let spread = 0.25;
  if (monthTotals.length >= 2) {
    const mean = monthTotals.reduce((s, v) => s + v, 0) / monthTotals.length;
    const sd = Math.sqrt(monthTotals.reduce((s, v) => s + (v - mean) ** 2, 0) / (monthTotals.length - 1));
    if (mean > 0) spread = Math.min(0.6, Math.max(0.08, sd / mean));
  }
  const z = 1.2816; // 정규분포 10%, 90%
  // 남은 기간이 짧을수록 그 기간 합계는 상대적으로 더 흔들린다 (하루하루가 독립이면 1/√비율)
  const restShare = Math.max(restWeight / (restWeight + pastWeight || 1), 0.05);
  const width = Math.min(more, (more * spread * z) / Math.sqrt(restShare));

  return {
    daysLeft,
    spent,
    projected: spent + more,
    low: Math.round(spent + Math.max(0, more - width)),
    high: Math.round(spent + more + width),
    budget: totalBudget,
    perDay: totalBudget > 0 ? Math.max(0, Math.floor((totalBudget - spent) / daysLeft / 100) * 100) : null,
    cats,
    weightNow,
  };
}
