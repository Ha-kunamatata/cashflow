// 건강 코치 — 기록에서 나만의 패턴을 찾고, 운동 목표와 체중 목표를 현실에 맞춘다 (순수 함수)
import * as D from './date';
import type { Exercise, HealthData } from './model';
import { dayCompletion, isScheduled, slopeFit, weightSeries, fmtHours } from './analytics';
import { permutationP } from '../insights';
import { normCdf } from '../goalMath';

export interface Pattern {
  id: string;
  icon: string;
  title: string;
  text: string;
  tone?: 'good' | 'warn';
  /** 순열검정 p값 (작을수록 우연이 아닐 가능성이 크다) */
  p: number;
  /** 여러 비교를 함께 보정한 q값 (벤자미니-호크버그) */
  q: number;
  n: number;
  /** '뚜렷' (q<0.05) 또는 '경향' (q<0.2) */
  strength: '뚜렷' | '경향';
  /** 차이의 80% 범위 (예: "차이 0.4점~1.1점") */
  range: string;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const MIN_GROUP = 6;

interface Judged { p: number; ma: number; mb: number; n: number; lo: number; hi: number }

/** 두 묶음 비교: 순열검정 p값과 평균 차이의 80% 범위 (웰치 근사) */
function judge(a: number[], b: number[], seed: number): Judged | null {
  if (a.length < MIN_GROUP || b.length < MIN_GROUP) return null;
  const p = permutationP(a, b, 800, seed);
  const ma = mean(a), mb = mean(b);
  const v = (xs: number[], m: number) => xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1);
  const se = Math.sqrt(v(a, ma) / a.length + v(b, mb) / b.length);
  return { p, ma, mb, n: a.length + b.length, lo: ma - mb - 1.2816 * se, hi: ma - mb + 1.2816 * se };
}

/**
 * 벤자미니-호크버그: 여러 비교를 한꺼번에 하면 우연히 하나쯤 걸리기 쉽다.
 * p값을 순위로 보정한 q값(거짓 발견 비율의 상한)을 돌려준다.
 */
export function bhQ(ps: number[]): number[] {
  const m = ps.length;
  const order = ps.map((p, i) => [p, i] as const).sort((x, y) => x[0] - y[0]);
  const q = Array(m).fill(1);
  let run = 1;
  for (let r = m - 1; r >= 0; r--) {
    const [p, i] = order[r];
    run = Math.min(run, (p * m) / (r + 1));
    q[i] = run;
  }
  return q;
}

/**
 * 최근 90일 기록 안에서 두 묶음을 여러 번 비교한다.
 * 순열검정 p값을 벤자미니-호크버그로 보정해 우연히 걸린 비교를 걸러내고 (q<0.2),
 * 차이가 작으면 통계로 뚜렷해도 버린다. 차이의 80% 범위도 함께 알려준다.
 */
export function patterns(h: HealthData, todayStr = D.today(), days = 90): Pattern[] {
  const dates = D.range(D.add(todayStr, -(days - 1)), todayStr);
  const sg = h.profile.sleepGoal || 7;
  const wg = h.profile.waterGoal || 8;
  const mood = (d: string) => h.journal?.[d]?.mood ?? null;
  type Cand = { r: Judged; pass: boolean; make: (r: Judged) => Omit<Pattern, 'p' | 'q' | 'n' | 'strength' | 'range'>; unit: (x: number) => string };
  const cands: Cand[] = [];
  const add = (r: Judged | null, pass: (r: Judged) => boolean, unit: Cand['unit'], make: Cand['make']) => {
    if (r) cands.push({ r, pass: pass(r), make, unit });
  };
  const pt = (x: number) => `${x.toFixed(1)}점`;
  const pc = (x: number) => `${Math.round(x * 100)}%p`;
  const kgU = (x: number) => `${x.toFixed(1)}kg`;
  const hU = (x: number) => fmtHours(x);

  // 1) 잠과 그날 컨디션 (수면 기록은 그날 아침 기준으로 적는다)
  {
    const a: number[] = [], b: number[] = [];
    for (const d of dates) {
      const s = h.sleep?.[d], m = mood(d);
      if (s == null || m == null) continue;
      (s >= sg ? a : b).push(m);
    }
    add(judge(a, b, 11), (r) => Math.abs(r.ma - r.mb) >= 0.4, pt, (r) => {
      const up = r.ma > r.mb;
      return {
        id: 'sleep-mood', icon: 'moon', tone: up ? 'good' : undefined,
        title: `${sg}시간 넘게 잔 날 컨디션이 ${up ? '좋아요' : '오히려 낮아요'}`,
        text: `5점 만점에 평균 ${r.ma.toFixed(1)}점, 덜 잔 날은 ${r.mb.toFixed(1)}점이에요.`,
      };
    });
  }

  // 2) 운동한 날과 예정이었는데 못 한 날의 컨디션
  {
    const a: number[] = [], b: number[] = [];
    for (const d of dates) {
      const c = dayCompletion(h, d), m = mood(d);
      if (!c.scheduled || m == null) continue;
      if (c.done === c.scheduled) a.push(m);
      else if (c.done === 0) b.push(m);
    }
    add(judge(a, b, 13), (r) => r.ma - r.mb >= 0.4, pt, (r) => ({
      id: 'ex-mood', icon: 'dumbbell', tone: 'good',
      title: '운동을 다 한 날 컨디션이 좋아요',
      text: `평균 ${r.ma.toFixed(1)}점으로, 건너뛴 날(${r.mb.toFixed(1)}점)보다 ${(r.ma - r.mb).toFixed(1)}점 높아요.`,
    }));
  }

  // 3) 잠을 충분히 잔 날 운동을 해내는 비율
  {
    const a: number[] = [], b: number[] = [];
    for (const d of dates) {
      const s = h.sleep?.[d], c = dayCompletion(h, d);
      if (s == null || !c.scheduled) continue;
      (s >= sg ? a : b).push(c.done / c.scheduled);
    }
    add(judge(a, b, 17), (r) => r.ma - r.mb >= 0.15, pc, (r) => ({
      id: 'sleep-ex', icon: 'moon', tone: 'good',
      title: '잘 잔 날 운동을 더 잘 해내요',
      text: `${sg}시간 넘게 잔 날 달성률 ${Math.round(r.ma * 100)}%, 덜 잔 날 ${Math.round(r.mb * 100)}%예요. 운동 전날은 일찍 자 보세요.`,
    }));
  }

  // 4) 운동한 날 밤 잠 (다음 날 아침에 적은 수면)
  {
    const a: number[] = [], b: number[] = [];
    for (const d of dates) {
      const c = dayCompletion(h, d), s = h.sleep?.[D.add(d, 1)];
      if (!c.scheduled || s == null) continue;
      if (c.done === c.scheduled) a.push(s);
      else if (c.done === 0) b.push(s);
    }
    add(judge(a, b, 31), (r) => Math.abs(r.ma - r.mb) >= 0.3, hU, (r) => {
      const up = r.ma > r.mb;
      return {
        id: 'ex-sleep', icon: 'moon', tone: up ? 'good' : undefined,
        title: up ? '운동한 날 밤 더 오래 자요' : '운동한 날 밤 오히려 덜 자요',
        text: up
          ? `평균 ${fmtHours(r.ma)}, 건너뛴 날은 ${fmtHours(r.mb)}이에요.`
          : `평균 ${fmtHours(r.ma)}로 건너뛴 날(${fmtHours(r.mb)})보다 짧아요. 늦은 시간 운동이 잠을 미루는지 살펴보세요.`,
      };
    });
  }

  // 5) 물을 목표만큼 마신 날 컨디션
  {
    const a: number[] = [], b: number[] = [];
    for (const d of dates) {
      const w = h.water?.[d], m = mood(d);
      if (w == null || m == null) continue;
      (w >= wg ? a : b).push(m);
    }
    add(judge(a, b, 19), (r) => r.ma - r.mb >= 0.4, pt, (r) => ({
      id: 'water-mood', icon: 'drop', tone: 'good',
      title: '물을 충분히 마신 날 컨디션이 좋아요',
      text: `목표(${wg}잔)를 채운 날 평균 ${r.ma.toFixed(1)}점, 못 채운 날 ${r.mb.toFixed(1)}점이에요.`,
    }));
  }

  // 6) 운동한 다음 날 체중 변화 (수분 때문에 오르는 사람이 많아 불안해하지 않게 알려준다)
  {
    const a: number[] = [], b: number[] = [];
    for (const d of dates) {
      const w0 = h.weights[d], w1 = h.weights[D.add(d, 1)];
      const c = dayCompletion(h, d);
      if (w0 == null || w1 == null || !c.scheduled) continue;
      (c.done === c.scheduled ? a : c.done === 0 ? b : []).push(w1 - w0);
    }
    add(judge(a, b, 23), (r) => r.ma - r.mb >= 0.15, kgU, (r) => ({
      id: 'ex-weight', icon: 'scale',
      title: '운동한 다음 날 체중이 조금 올라요',
      text: `평균 ${(r.ma - r.mb).toFixed(1)}kg쯤이에요. 근육이 회복하며 물을 머금는 거라 살이 찐 게 아니에요.`,
    }));
  }

  // 7) 주말 몰아 자기 (사회적 시차)
  {
    const we: number[] = [], wd: number[] = [];
    for (const d of dates.slice(-42)) {
      const s = h.sleep?.[d];
      if (s == null) continue;
      const k = D.dow(d);
      (k === 0 || k === 6 ? we : wd).push(s);
    }
    if (we.length >= 4 && wd.length >= 8) {
      const ma = mean(we), mb = mean(wd);
      const v = (xs: number[], m: number) => xs.reduce((t, x) => t + (x - m) ** 2, 0) / (xs.length - 1);
      const se = Math.sqrt(v(we, ma) / we.length + v(wd, mb) / wd.length);
      const r: Judged = { p: permutationP(we, wd, 800, 29), ma, mb, n: we.length + wd.length, lo: ma - mb - 1.2816 * se, hi: ma - mb + 1.2816 * se };
      add(r, (x) => x.ma - x.mb >= 1, hU, (x) => ({
        id: 'weekend-sleep', icon: 'moon', tone: 'warn',
        title: `주말에 ${fmtHours(x.ma - x.mb)} 더 자요`,
        text: '평일 잠이 모자라 주말에 몰아 자는 모습이에요. 평일 30분만 일찍 자도 월요일이 덜 피곤해요.',
      }));
    }
  }

  // 실제로 해 본 비교 전부를 함께 보정한다 (차이가 작아 버린 비교도 횟수에 넣는다)
  const qs = bhQ(cands.map((c) => c.r.p));
  const out: Pattern[] = [];
  cands.forEach((c, i) => {
    if (!c.pass || qs[i] >= 0.2 || c.r.p >= 0.15) return;
    const lo = Math.min(Math.abs(c.r.lo), Math.abs(c.r.hi)), hi = Math.max(Math.abs(c.r.lo), Math.abs(c.r.hi));
    // 범위가 0을 넘나들면 아래쪽은 0으로 본다
    const crosses = c.r.lo < 0 && c.r.hi > 0;
    out.push({
      ...c.make(c.r),
      p: c.r.p, q: qs[i], n: c.r.n,
      strength: qs[i] < 0.05 ? '뚜렷' : '경향',
      range: `차이 ${crosses ? c.unit(0) : c.unit(lo)}~${c.unit(hi)}`,
    });
  });
  return out.sort((x, y) => x.q - y.q);
}

// ───────────────────────── 운동 목표 조정 ─────────────────────────

export interface TargetTip {
  id: string;
  exId: string;
  name: string;
  unit: string;
  kind: 'up' | 'down';
  from: number;
  to: number;
  reason: string;
}

/** 사람이 고르기 쉬운 숫자로 (5 단위, 작으면 1 단위) */
export function niceStep(v: number, dir: 1 | -1): number {
  const step = v >= 50 ? 5 : v >= 20 ? 2 : 1;
  const r = dir > 0 ? Math.ceil(v / step - 1e-9) * step : Math.floor(v / step + 1e-9) * step;
  return Math.max(step, r);
}

/**
 * 최근 3주를 보고 목표를 조정해 보자고 제안한다.
 *  꾸준히 해내고 실제 기록도 목표 이상이면 10% 올리기 (점진적 과부하)
 *  절반도 못 해내면 20% 낮춰서 다시 습관부터
 */
export function targetTips(h: HealthData, todayStr = D.today()): TargetTip[] {
  const from = D.add(todayStr, -21);
  const to = D.add(todayStr, -1);
  const out: TargetTip[] = [];
  for (const ex of h.exercises as Exercise[]) {
    if (ex.archivedOn || !ex.target) continue;
    if (ex.createdOn && ex.createdOn > D.add(todayStr, -14)) continue;
    let sched = 0, done = 0;
    const vals: number[] = [];
    for (const d of D.range(from, to)) {
      if (!isScheduled(ex, d)) continue;
      sched++;
      const l = h.logs[d]?.[ex.id];
      if (l?.done) {
        done++;
        if (l.value != null && Number.isFinite(+l.value)) vals.push(+l.value);
      }
    }
    if (sched < 6) continue;
    const rate = done / sched;
    const sorted = [...vals].sort((a, b) => a - b);
    const med = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
    if (rate >= 0.85 && (med == null || med >= ex.target)) {
      const next = niceStep(ex.target * 1.1, 1);
      const nv = next > ex.target ? next : ex.target + (ex.target >= 50 ? 5 : 1);
      out.push({
        id: `${ex.id}:${nv}`, exId: ex.id, name: ex.name, unit: ex.unit, kind: 'up', from: ex.target, to: nv,
        reason: `3주 동안 ${Math.round(rate * 100)}% 해냈어요. 조금 올려야 계속 늘어요.`,
      });
    } else if (rate <= 0.4) {
      const nv = niceStep(ex.target * 0.8, -1);
      if (nv < ex.target) {
        out.push({
          id: `${ex.id}:${nv}`, exId: ex.id, name: ex.name, unit: ex.unit, kind: 'down', from: ex.target, to: nv,
          reason: `3주 동안 ${done}/${sched}번 했어요. 쉽게 낮춰서 습관부터 다시 붙여요.`,
        });
      }
    }
  }
  return out;
}

// ───────────────────────── 체중 목표 확률 ─────────────────────────

export interface GoalChance {
  /** 목표일까지 지금 추세로 도달할 확률 (0~1) */
  p: number;
  /** 목표일까지 필요한 주당 속도 */
  needPerWeek: number;
  /** 지금 주당 속도 */
  nowPerWeek: number;
  daysLeft: number;
}

/**
 * 최근 4주 추세 기울기의 불확실성(표준오차)을 그대로 앞으로 늘려
 * 목표일에 목표를 넘어설 확률을 정규근사로 구한다.
 * 측정 잡음(하루 ±0.3kg쯤)도 목표일 하루치 흔들림으로 더한다.
 */
export function goalChance(h: HealthData, todayStr = D.today()): GoalChance | null {
  const goal = h.profile.goalWeight, goalDate = h.profile.goalDate;
  if (goal == null || !goalDate) return null;
  const series = weightSeries(h);
  if (!series.length) return null;
  const last = series[series.length - 1];
  const daysLeft = D.diff(todayStr, goalDate);
  if (daysLeft <= 0) return null;
  const recent = series.filter((p) => D.diff(p.date, last.date) <= 27);
  if (recent.length < 4 || D.diff(recent[0].date, last.date) < 10) return null;
  const fit = slopeFit(recent);
  if (!fit) return null;
  const remain = goal - last.w;
  const t = D.diff(last.date, goalDate);
  const expected = fit.k * t;
  const sd = Math.sqrt((fit.se * t) ** 2 + 0.3 ** 2);
  // 목표 방향으로 remain 이상 움직일 확률
  const z = Math.sign(remain || -1) * (expected - remain) / sd;
  return {
    p: Math.abs(remain) < 0.05 ? 1 : normCdf(z),
    needPerWeek: (remain / Math.max(1, t)) * 7,
    nowPerWeek: fit.k * 7,
    daysLeft,
  };
}
