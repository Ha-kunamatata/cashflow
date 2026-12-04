// 모의고사 점수 계산 (순수 함수): 추세, 시험일 예상 점수, 합격 확률, 공부 시간과의 관계
import * as D from '../health/date';
import { minutesBetween, mulberry32 } from './analytics';
import type { Goal, GrowthData, ScoreEntry } from './model';

export const goalMax = (x: Goal): number => x.maxScore || 100;

/** 점수를 목표의 만점 기준으로 바꾼다 (예: 50점 만점 40점 → 100점 만점 80점) */
export const scaled = (x: Goal, s: ScoreEntry): number => (s.max && s.max !== goalMax(x) ? (s.score / s.max) * goalMax(x) : s.score);

const byDate = (x: Goal) => (x.scores || []).slice().sort((p, q) => (p.date < q.date ? -1 : p.date > q.date ? 1 : 0));

/** 최근 점수를 더 크게 본다: 반감기 (일) */
const HALF_LIFE = 45;
/** 시험마다 생기는 흔들림의 최소치 (만점 대비 %p). 같은 실력이어도 시험 날마다 5점쯤은 오르내린다 */
const MIN_SD_PCT = 5;
/** 80% 구간의 정규 분위수 */
const Z80 = 1.2816;
/** 자유도별 t분포 90% 분위수 (80% 양쪽 구간) */
const T90 = [0, 3.078, 1.886, 1.638, 1.533, 1.476, 1.44, 1.415, 1.397, 1.383, 1.372, 1.363, 1.356, 1.35, 1.345, 1.341];
const t90 = (df: number) => (df < T90.length ? T90[Math.max(1, df)] : df < 30 ? 1.32 : Z80);

/** 표준정규 누적분포 (Abramowitz-Stegun 26.2.17) */
export function normCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

export interface ScoreTrend {
  n: number;
  /** 하루에 오르는 점수 (만점 기준) */
  perDay: number;
  /** 예측한 날의 예상 점수 (만점 기준, 0~만점으로 자름) */
  projected: number;
  /** 80% 예측 구간 */
  band: [number, number];
  /** 정규 근사용 예측 표준편차 (만점 기준) */
  sd: number;
  /** 예측한 날 */
  at: string;
  /** 회귀선: 점수 = a + b × (첫 점수일부터 지난 날), 만점 기준 */
  a: number;
  b: number;
  start: string;
  /** 마지막 점수 날. 이 뒤로는 추세를 DAMP만큼만 잇는다 */
  last: string;
}

/** 공부 효과는 갈수록 줄어드는 편이라, 마지막 점수 뒤로는 추세의 이만큼만 이어 간다 */
export const DAMP = 0.6;

/** 추세선 위의 점수 (만점 기준). 마지막 점수 날 뒤로는 기울기를 DAMP만큼 줄인다 */
export function trendAt(t: Pick<ScoreTrend, 'a' | 'b' | 'start' | 'last'>, d: string): number {
  const xl = D.diff(t.start, t.last);
  const x = D.diff(t.start, d);
  return x <= xl ? t.a + t.b * x : t.a + t.b * xl + DAMP * t.b * (x - xl);
}

/**
 * 가중 선형회귀로 점수 추세를 잡아 target 날짜의 점수를 예측한다.
 * 최근 점수에 무게를 더 주고(반감기 45일), 잔차의 흩어짐으로 예측 구간을 만든다.
 * 점수가 적을수록 t분포 꼬리만큼 구간이 넓어진다. 점수가 3번 미만이면 null.
 */
export function scoreTrend(x: Goal, target: string): ScoreTrend | null {
  const list = byDate(x);
  const n = list.length;
  if (n < 3) return null;
  const M = goalMax(x);
  const start = list[0].date;
  const last = list[n - 1].date;
  const xs = list.map((s) => D.diff(start, s.date));
  const ys = list.map((s) => (scaled(x, s) / M) * 100);
  const raw = list.map((s) => Math.pow(0.5, D.diff(s.date, last) / HALF_LIFE));
  const sw = raw.reduce((p, q) => p + q, 0);
  const w = raw.map((v) => (v * n) / sw); // 평균 1
  const xb = xs.reduce((p, v, i) => p + w[i] * v, 0) / n;
  const yb = ys.reduce((p, v, i) => p + w[i] * v, 0) / n;
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += w[i] * (xs[i] - xb) ** 2; sxy += w[i] * (xs[i] - xb) * (ys[i] - yb); }
  const b = sxx > 0 ? sxy / sxx : 0;
  const a = yb - b * xb;
  let sse = 0;
  for (let i = 0; i < n; i++) sse += w[i] * (ys[i] - a - b * xs[i]) ** 2;
  const s = Math.max(MIN_SD_PCT, Math.sqrt(sse / (n - 2)));
  const nEff = (n * n) / w.reduce((p, v) => p + v * v, 0);
  const x0 = D.diff(start, target);
  const se = s * Math.sqrt(1 + 1 / nEff + (sxx > 0 ? (x0 - xb) ** 2 / sxx : 0));
  const half = t90(n - 2) * se;
  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  const toM = (v: number) => (v / 100) * M;
  const xl = D.diff(start, last);
  const proj = x0 <= xl ? a + b * x0 : a + b * xl + DAMP * b * (x0 - xl);
  return {
    n,
    perDay: toM(b),
    projected: toM(clamp(proj)),
    band: [toM(clamp(proj - half)), toM(clamp(proj + half))],
    sd: toM(half / Z80),
    at: target,
    a: toM(a),
    b: toM(b),
    start,
    last,
  };
}

/** 예측한 날 합격선을 넘을 확률 (80% 구간에 맞춘 정규 근사). 합격선이 없으면 null */
export function passProbability(x: Goal, t: ScoreTrend | null): number | null {
  if (!t || x.passScore == null) return null;
  const mean = trendAt(t, t.at);
  const p = 1 - normCdf((x.passScore - mean) / Math.max(1e-9, t.sd));
  return Math.max(0, Math.min(1, p));
}

export interface ScoreSummary {
  n: number;
  last: ScoreEntry | null;
  lastScaled: number | null;
  /** 직전 점수 대비 변화 (만점 기준) */
  change: number | null;
  best: number | null;
  /** 합격선 - 최근 점수. 0 이하면 이미 넘음 */
  toPass: number | null;
  /** 시험일(지났거나 없으면 오늘) 기준 추세 */
  trend: ScoreTrend | null;
  /** 시험일 합격 확률 (시험일이 남아 있을 때만) */
  p: number | null;
  atExam: boolean;
}

export function scoreSummary(x: Goal, today: string): ScoreSummary {
  const list = byDate(x);
  const n = list.length;
  const last = list[n - 1] || null;
  const lastScaled = last ? scaled(x, last) : null;
  const prev = n >= 2 ? scaled(x, list[n - 2]) : null;
  const atExam = !!x.date && x.date >= today;
  const trend = scoreTrend(x, atExam ? x.date! : today);
  return {
    n,
    last,
    lastScaled,
    change: lastScaled != null && prev != null ? lastScaled - prev : null,
    best: n ? Math.max(...list.map((s) => scaled(x, s))) : null,
    toPass: x.passScore != null && lastScaled != null ? x.passScore - lastScaled : null,
    trend,
    p: atExam ? passProbability(x, trend) : null,
    atExam,
  };
}

export function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 3) return null;
  const mx = xs.reduce((p, v) => p + v, 0) / n, my = ys.reduce((p, v) => p + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}

export interface StudyScoreLink {
  /** 피어슨 상관계수 */
  r: number;
  /** 비교한 구간 수 */
  pairs: number;
  /** 순열검정 p값 */
  pValue: number;
}

/**
 * 점수와 점수 사이 구간마다, 그 구간의 한 주 평균 공부 시간과 점수 변화가 함께 움직이는지 본다.
 * 구간이 6개 이상이고 순열검정 p<0.1, |r|≥0.4일 때만 돌려준다. 함께 움직였다는 뜻이지 원인이라는 뜻은 아니다.
 */
export function studyScoreLink(g: GrowthData, x: Goal): StudyScoreLink | null {
  const list = byDate(x);
  const xs: number[] = [], ys: number[] = [];
  for (let i = 1; i < list.length; i++) {
    const days = D.diff(list[i - 1].date, list[i].date);
    if (days < 1) continue;
    const min = minutesBetween(g, D.add(list[i - 1].date, 1), list[i].date, x.subjectId);
    xs.push((min / days) * 7);
    ys.push(scaled(x, list[i]) - scaled(x, list[i - 1]));
  }
  if (xs.length < 6) return null;
  const r = pearson(xs, ys);
  if (r == null) return null;
  const rnd = mulberry32(xs.length * 131 + Math.round(xs.reduce((p, v) => p + v, 0)));
  const runs = 1000;
  const perm = ys.slice();
  let hit = 0;
  for (let k = 0; k < runs; k++) {
    for (let i = perm.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    const rr = pearson(xs, perm);
    if (rr != null && Math.abs(rr) >= Math.abs(r) - 1e-12) hit++;
  }
  const pValue = (hit + 1) / (runs + 1);
  return pValue < 0.1 && Math.abs(r) >= 0.4 ? { r, pairs: xs.length, pValue } : null;
}
