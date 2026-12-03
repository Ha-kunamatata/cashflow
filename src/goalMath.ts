// ════════════════════════════════════════════════════════
// goalMath.ts — 목표 달성 확률 (순수 함수)
//  달마다 모은 돈이 평균 μ, 표준편차 σ로 흔들린다고 보면
//  n개월 뒤 합계는 평균 nμ, 표준편차 σ√n 인 정규분포에 가깝다.
//  기록한 달이 적으면 평균 자체도 불확실하니 σ를 √(1 + 1/k) 만큼 넓힌다.
// ════════════════════════════════════════════════════════

/** 표준정규분포 누적확률 (Abramowitz-Stegun 근사, 오차 1e-7 수준) */
export function normCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

export interface GoalOdds {
  /** 기한 안에 달성할 확률 (0~1) */
  p: number;
  mean: number;
  sd: number;
  /** 80% 확률로 맞추려면 한 달에 모아야 할 돈 */
  for80: number;
  months: number;
}

/**
 * @param monthly 지난 달들에 실제로 모은 돈 (수입 − 지출), 최소 3개월
 * @param remaining 남은 목표 금액
 * @param monthsLeft 남은 달 수
 */
export function goalOdds(monthly: number[], remaining: number, monthsLeft: number): GoalOdds | null {
  const k = monthly.length;
  if (k < 3 || monthsLeft <= 0) return null;
  const mean = monthly.reduce((s, v) => s + v, 0) / k;
  const sd0 = Math.sqrt(monthly.reduce((s, v) => s + (v - mean) ** 2, 0) / (k - 1));
  // 너무 고르게 모은 기록도 앞으로는 조금은 흔들린다고 본다 (평균의 10%)
  const sd = Math.max(sd0, Math.abs(mean) * 0.1, 1) * Math.sqrt(1 + 1 / k);
  const n = monthsLeft;
  if (remaining <= 0) return { p: 1, mean, sd, for80: 0, months: n };
  const z = (n * mean - remaining) / (sd * Math.sqrt(n));
  const for80 = Math.max(0, (remaining + 0.8416 * sd * Math.sqrt(n)) / n);
  return { p: normCdf(z), mean, sd, for80: Math.ceil(for80 / 1000) * 1000, months: n };
}
