// ════════════════════════════════════════════════════════
// crossFindings.ts — 공간을 넘나드는 발견 (결산의 "함께 보면")
//  한 주로는 표본이 모자라니 기간 끝에서 거슬러 12주를 본다.
//  날마다 두 묶음(예: 운동한 날, 안 한 날)으로 나눠 평균을 비교하고,
//  표본이 넉넉하고, 우연히 섞어서는 잘 안 나오는 차이이고(순열검정),
//  차이가 실제로 의미 있을 만큼 클 때만 말한다. 원인이 아니라 "함께 움직였다"고만 한다.
// ════════════════════════════════════════════════════════
import type { LedgerData } from './types';
import type { HealthForReview } from './yearReview';
import type { GrowthData } from './growth/model';
import { NON_SPENDING, isGymSpend, isTreatSpend, permutationP } from './insights';
import { rangeDays } from './monthReview';

export const FINDING_RULES = {
  /** 거슬러 보는 날 수 (12주) */
  windowDays: 84,
  /** 두 묶음 각각 최소 날 수 */
  minGroup: 8,
  /** 순열검정 p값 상한. 다섯 가지를 한꺼번에 보니 0.05를 다섯으로 나눈 값 (본페로니) */
  maxP: 0.01,
  /** 순열검정 반복 수 */
  runs: 2000,
  /** 큰 쪽 대비 최소 차이 비율 */
  minRel: 0.2,
  /** 하루 최소 차이: 배달과 술, 하루 지출(원), 공부(분) */
  minTreat: 3000,
  minSpend: 5000,
  minStudy: 15,
  /** 이 시간 이상이면 "잘 잔 날" */
  sleepCut: 7,
} as const;

export interface Finding {
  id: 'workout-treat' | 'workout-spend' | 'sleep-study' | 'workout-study' | 'sleep-treat';
  /** 어느 두 공간을 이었는지 */
  marks: ['體' | '智' | '金', '體' | '智' | '金'];
  /** 한 문장 (돈 액수 없이 비율로) */
  text: string;
  /** 돈 액수가 들어간 자세한 설명 (금액을 숨길 땐 쓰지 않는다) */
  amountDetail?: string;
  /** 표본 설명 (예: 운동한 날 24일, 안 한 날 51일) */
  basis: string;
  p: number;
  /** 큰 쪽 대비 차이 비율 */
  rel: number;
  /** 두 묶음의 하루 평균 (앞 묶음, 뒤 묶음). 주간 한 문장이 금액이나 분으로 다시 말할 때 쓴다 */
  ma: number;
  mb: number;
}

/** 하루를 두 묶음으로 나눌 때 쓰는 그날의 사실 */
export interface FindingDay {
  workout: boolean;
  /** 이 날 가계부나 건강 기록이 하나라도 있나 */
  any: boolean;
  hasLedger: boolean;
  treat: number;
  spend: number;
  sleep: number | null;
  study: number;
}

const won = (n: number) => `${(Math.round(n / 100) * 100).toLocaleString('ko-KR')}원`;
const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;

/** 날마다 운동했는지, 배달과 술, 지출, 수면, 공부를 모은다 */
export function findingDays(ledger: LedgerData | null, health: HealthForReview | null, growth: GrowthData | null, days: string[]): FindingDay[] {
  return days.map((d) => {
    const items = ledger?.[d] || [];
    let treat = 0, spend = 0;
    for (const it of items) {
      if (it.type !== 'expense' || NON_SPENDING.has(it.category)) continue;
      const a = Number(it.amount) || 0;
      if (isTreatSpend(it)) treat += a;
      if (!isGymSpend(it)) spend += a;
    }
    const lifts = health?.lifts?.[d] || [];
    const workout = lifts.length > 0 || Object.values(health?.logs?.[d] || {}).some((l) => l?.done);
    const sl = health?.sleep?.[d];
    const sleep = typeof sl === 'number' && sl > 0 ? sl : null;
    const healthAny = workout || !!health?.logs?.[d] || typeof health?.weights?.[d] === 'number' || sleep != null;
    const study = (growth?.sessions?.[d] || []).reduce((s, x) => s + (x.minutes || 0), 0);
    return { workout, any: items.length > 0 || healthAny, hasLedger: items.length > 0, treat, spend, sleep, study };
  });
}

interface Test { a: number[]; b: number[]; minAbs: number }

function judge(t: Test): { ma: number; mb: number; p: number; rel: number } | null {
  const R = FINDING_RULES;
  if (t.a.length < R.minGroup || t.b.length < R.minGroup) return null;
  const ma = mean(t.a), mb = mean(t.b);
  const big = Math.max(ma, mb);
  if (big <= 0) return null;
  const gap = Math.abs(ma - mb), rel = gap / big;
  if (gap < t.minAbs || rel < R.minRel) return null;
  const p = permutationP(t.a, t.b, R.runs, 11);
  if (p >= R.maxP) return null;
  return { ma, mb, p, rel };
}

/** a 쪽이 b 쪽보다 몇 % 덜, 더 썼는지 (b 기준). b가 0이면 null */
function pctVs(ma: number, mb: number) {
  return mb > 0 ? Math.round((Math.abs(ma - mb) / mb) * 100) : null;
}

/**
 * end 날짜까지 거슬러 12주 기록으로 찾은 발견. 표본이 모자라거나 차이가 작거나
 * 우연일 수 있으면 아무것도 돌려주지 않는다. 우연일 가능성이 낮은 순으로 3개까지.
 */
export function crossFindings(
  ledger: LedgerData | null,
  health: HealthForReview | null,
  growth: GrowthData | null,
  end: string,
  max = 3,
): Finding[] {
  const R = FINDING_RULES;
  const w = findingWindow(end);
  const days = findingDays(ledger, health, growth, rangeDays(w.first, w.last));
  const out: Finding[] = [];

  const active = days.filter((x) => x.any);
  const wk = active.filter((x) => x.workout), rest = active.filter((x) => !x.workout);
  const usesTreat = days.some((x) => x.treat > 0);
  const usesLedger = days.filter((x) => x.hasLedger).length >= R.minGroup * 2;
  const usesStudy = days.filter((x) => x.study > 0).length >= 5;
  const slept = days.filter((x) => x.sleep != null);
  const good = slept.filter((x) => x.sleep! >= R.sleepCut), short = slept.filter((x) => x.sleep! < R.sleepCut);
  const basisW = `운동한 날 ${wk.length}일, 안 한 날 ${rest.length}일`;
  const basisS = `${R.sleepCut}시간 이상 잔 날 ${good.length}일, 덜 잔 날 ${short.length}일`;

  // 1) 운동한 날과 배달, 술
  if (usesTreat && usesLedger) {
    const r = judge({ a: wk.map((x) => x.treat), b: rest.map((x) => x.treat), minAbs: R.minTreat });
    const pct = r && pctVs(r.ma, r.mb);
    if (r && pct) {
      out.push({
        id: 'workout-treat', marks: ['體', '金'],
        text: r.ma === 0 ? '운동한 날은 배달과 술에 거의 안 썼어요' : `운동한 날은 배달과 술에 평균 ${pct}% ${r.ma < r.mb ? '덜' : '더'} 썼어요`,
        amountDetail: `하루 평균 ${won(r.ma)}, 안 한 날은 ${won(r.mb)}`,
        basis: basisW, p: r.p, rel: r.rel, ma: r.ma, mb: r.mb,
      });
    }
  }
  // 2) 운동한 날과 하루 지출 (운동비는 뺀다)
  if (usesLedger) {
    const r = judge({ a: wk.map((x) => x.spend), b: rest.map((x) => x.spend), minAbs: R.minSpend });
    const pct = r && pctVs(r.ma, r.mb);
    if (r && pct) {
      out.push({
        id: 'workout-spend', marks: ['體', '金'],
        text: `운동한 날은 하루 지출이 평균 ${pct}% ${r.ma < r.mb ? '적었어요' : '많았어요'}`,
        amountDetail: `하루 평균 ${won(r.ma)}, 안 한 날은 ${won(r.mb)} (운동비 빼고)`,
        basis: basisW, p: r.p, rel: r.rel, ma: r.ma, mb: r.mb,
      });
    }
  }
  // 3) 잘 잔 날과 공부 시간
  if (usesStudy) {
    const r = judge({ a: good.map((x) => x.study), b: short.map((x) => x.study), minAbs: R.minStudy });
    if (r) {
      out.push({
        id: 'sleep-study', marks: ['體', '智'],
        text: `${R.sleepCut}시간 이상 잔 날은 공부를 평균 ${Math.round(Math.abs(r.ma - r.mb))}분 ${r.ma > r.mb ? '더' : '덜'} 했어요`,
        basis: basisS, p: r.p, rel: r.rel, ma: r.ma, mb: r.mb,
      });
    }
  }
  // 4) 운동한 날과 공부 시간
  if (usesStudy) {
    const r = judge({ a: wk.map((x) => x.study), b: rest.map((x) => x.study), minAbs: R.minStudy });
    if (r) {
      out.push({
        id: 'workout-study', marks: ['體', '智'],
        text: r.ma > r.mb ? `운동한 날은 공부도 평균 ${Math.round(r.ma - r.mb)}분 더 했어요` : `운동한 날은 공부를 평균 ${Math.round(r.mb - r.ma)}분 덜 했어요`,
        basis: basisW, p: r.p, rel: r.rel, ma: r.ma, mb: r.mb,
      });
    }
  }
  // 5) 잘 잔 날과 배달, 술 (가계부를 쓴 날만)
  if (usesTreat && usesLedger) {
    const g2 = good.filter((x) => x.hasLedger), s2 = short.filter((x) => x.hasLedger);
    const r = judge({ a: g2.map((x) => x.treat), b: s2.map((x) => x.treat), minAbs: R.minTreat });
    const pct = r && pctVs(r.ma, r.mb);
    if (r && pct) {
      out.push({
        id: 'sleep-treat', marks: ['體', '金'],
        text: r.ma === 0 ? `${R.sleepCut}시간 이상 잔 날은 배달과 술에 거의 안 썼어요` : `${R.sleepCut}시간 이상 잔 날은 배달과 술에 평균 ${pct}% ${r.ma < r.mb ? '덜' : '더'} 썼어요`,
        amountDetail: `하루 평균 ${won(r.ma)}, 덜 잔 날은 ${won(r.mb)}`,
        basis: `${R.sleepCut}시간 이상 잔 날 ${g2.length}일, 덜 잔 날 ${s2.length}일`, p: r.p, rel: r.rel, ma: r.ma, mb: r.mb,
      });
    }
  }
  return out.sort((a, b) => a.p - b.p || b.rel - a.rel).slice(0, max);
}

/** 발견을 찾은 12주의 첫날과 끝날 */
export function findingWindow(end: string): { first: string; last: string } {
  const [y, m, d] = end.split('-').map(Number);
  const s = new Date(y, m - 1, d - (FINDING_RULES.windowDays - 1));
  return { first: `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`, last: end };
}
