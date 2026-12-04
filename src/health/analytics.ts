// 건강 모듈 통계 계산 — 순수 함수만 둔다 (테스트 대상)
import * as D from './date';
import type { Exercise, HealthData } from './model';

export interface WPoint { date: string; w: number; trend?: number }

/** 날짜순 체중 기록 */
export function weightSeries(h: HealthData): WPoint[] {
  return Object.entries(h.weights)
    .filter(([, w]) => Number.isFinite(+w))
    .map(([date, w]) => ({ date, w: +w }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/**
 * 추세 체중: 지수이동평균(EMA). 하루하루의 수분·식사 변동을 걸러
 * 실제 지방 변화 방향을 보여준다. 기록 사이 공백이 길면 그만큼 새 값의 비중을 키운다.
 */
export function withTrend(series: WPoint[], alpha = 0.1): WPoint[] {
  let trend: number | null = null;
  let prev: string | null = null;
  return series.map((p) => {
    if (trend == null) trend = p.w;
    else {
      const gap = Math.max(1, D.diff(prev as string, p.date));
      const a = 1 - (1 - alpha) ** gap;
      trend = trend + a * (p.w - trend);
    }
    prev = p.date;
    return { ...p, trend };
  });
}

export function prevRecord(series: WPoint[], date: string): WPoint | null {
  let r: WPoint | null = null;
  for (const p of series) {
    if (p.date < date) r = p;
    else break;
  }
  return r;
}

export function isScheduled(ex: Exercise, date: string): boolean {
  if (ex.createdOn && date < ex.createdOn) return false;
  if (ex.archivedOn && date >= ex.archivedOn) return false;
  return ex.days.includes(D.dow(date));
}

export const scheduledFor = (h: HealthData, date: string): Exercise[] => h.exercises.filter((e) => isScheduled(e, date));

export function dayCompletion(h: HealthData, date: string): { scheduled: number; done: number } {
  const list = scheduledFor(h, date);
  const log = h.logs[date] || {};
  return { scheduled: list.length, done: list.filter((e) => log[e.id]?.done).length };
}

function firstExerciseDay(h: HealthData): string | null {
  return h.exercises.map((e) => e.createdOn).filter(Boolean).sort()[0] || null;
}

/** 예정 운동을 모두 끝낸 연속 일수 (오늘이 미완료면 어제부터) */
export function exerciseStreak(h: HealthData, todayStr = D.today()): number {
  const first = firstExerciseDay(h);
  if (!first) return 0;
  let d = todayStr;
  const t = dayCompletion(h, d);
  if (!(t.scheduled > 0 && t.done === t.scheduled)) d = D.add(d, -1);
  let n = 0;
  while (d >= first) {
    const c = dayCompletion(h, d);
    if (c.scheduled > 0) {
      if (c.done === c.scheduled) n++;
      else break;
    }
    d = D.add(d, -1);
  }
  return n;
}

/** 체중을 매일 기록한 연속 일수 (오늘 미기록이면 어제부터) */
export function weighStreak(h: HealthData, todayStr = D.today()): number {
  let d = h.weights[todayStr] != null ? todayStr : D.add(todayStr, -1);
  let n = 0;
  while (h.weights[d] != null) { n++; d = D.add(d, -1); }
  return n;
}

export function completionRate(h: HealthData, start: string, end: string) {
  let s = 0, d = 0;
  for (const date of D.range(start, end)) {
    const c = dayCompletion(h, date);
    s += c.scheduled;
    d += c.done;
  }
  return { scheduled: s, done: d, rate: s ? d / s : null };
}

export function perExercise(h: HealthData, start: string, end: string) {
  return h.exercises
    .map((ex) => {
      let s = 0, d = 0, total = 0;
      for (const date of D.range(start, end)) {
        if (!isScheduled(ex, date)) continue;
        s++;
        const l = h.logs[date]?.[ex.id];
        if (l?.done) {
          d++;
          total += Number.isFinite(Number(l.value)) ? Number(l.value) : ex.target;
        }
      }
      return { ex, scheduled: s, done: d, total, rate: s ? d / s : null };
    })
    .filter((r) => r.scheduled > 0);
}

/** 최소제곱 기울기 (kg/일) */
export function slope(points: WPoint[]): number | null {
  if (points.length < 2) return null;
  const xs = points.map((p) => D.toNum(p.date));
  const ys = points.map((p) => p.w);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return den ? num / den : null;
}

export interface Projection {
  insufficient?: boolean;
  perWeek?: number;
  /** 주당 변화의 80% 범위 */
  perWeekLo?: number;
  perWeekHi?: number;
  reached?: boolean;
  wrongWay?: boolean;
  date?: string;
  days?: number;
  /** 도달일 80% 범위 (늦은 쪽은 추세가 꺾일 수도 있어 없을 수 있다) */
  dateEarly?: string;
  dateLate?: string | null;
  /** 최근 3주 변화가 오차 범위 안: 정체기 */
  plateau?: boolean;
}

/** 단순회귀 기울기와 그 표준오차 (하루당 kg) */
export function slopeFit(points: WPoint[]): { k: number; se: number; n: number } | null {
  if (points.length < 3) return null;
  const fit = (pts: WPoint[]) => {
    const xs = pts.map((p) => D.toNum(p.date));
    const ys = pts.map((p) => p.w);
    const n = xs.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
    if (!sxx) return null;
    const k = sxy / sxx;
    const b0 = my - k * mx;
    const res = ys.map((y, i) => y - (b0 + k * xs[i]));
    return { k, sxx, res, n };
  };
  let f = fit(points);
  if (!f) return null;
  // 잘못 적은 값(70을 7.0으로) 하나가 기울기를 끌고 가지 않게: 잔차가 중앙절대편차의 4배(최소 1.5kg)를 넘는 점은 빼고 다시 맞춘다
  if (f.n >= 6) {
    const absR = f.res.map(Math.abs).sort((a, b) => a - b);
    const mad = absR[absR.length >> 1] * 1.4826;
    const cut = Math.max(1.5, 4 * mad);
    const kept = points.filter((_, i) => Math.abs(f!.res[i]) <= cut);
    if (kept.length >= 3 && kept.length < points.length) {
      const g = fit(kept);
      if (g) f = g;
    }
  }
  const { k, sxx, res, n } = f;
  const sse = res.reduce((a, r) => a + r * r, 0);
  // 몸무게는 하루에도 0.3kg쯤 오르내리니 잔차가 0이어도 그 정도는 흔들린다고 본다
  const s2 = Math.max(sse / (n - 2), 0.09);
  // 붓기는 며칠씩 이어져 잔차가 서로 닮는다 (자기상관). 그만큼 실제 정보가 적으니
  // 1차 자기상관 ρ로 표준오차를 √((1+ρ)/(1-ρ))배 넓힌다
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { den += res[i] ** 2; if (i) num += res[i] * res[i - 1]; }
  const rho = den > 0 ? Math.max(0, Math.min(0.8, num / den)) : 0;
  return { k, se: Math.sqrt(s2 / sxx) * Math.sqrt((1 + rho) / (1 - rho)), n };
}

/** t분포 90% 분위수 (양쪽 80% 구간) */
export function t80(df: number): number {
  const T = [0, 3.078, 1.886, 1.638, 1.533, 1.476, 1.44, 1.415, 1.397, 1.383, 1.372];
  if (df <= 10) return T[Math.max(1, df)];
  if (df <= 15) return 1.341;
  if (df <= 20) return 1.325;
  if (df <= 30) return 1.31;
  return 1.282;
}

/** 최근 28일 추세로 목표 도달 예상일과 그 범위 */
export function projection(series: WPoint[], goal: number | null): Projection | null {
  if (!series.length) return null;
  const last = series[series.length - 1];
  const recent = series.filter((p) => D.diff(p.date, last.date) <= 27);
  if (recent.length < 3 || D.diff(recent[0].date, last.date) < 6) return { insufficient: true };
  const fit = slopeFit(recent);
  if (!fit) return { insufficient: true };
  const { k, se, n } = fit;
  const half = t80(n - 2) * se;
  const res: Projection = { perWeek: k * 7, perWeekLo: (k - half) * 7, perWeekHi: (k + half) * 7 };

  // 정체기: 최근 3주 기울기의 80% 범위가 0을 품고, 주 0.15kg보다 작게 움직임
  const r3 = series.filter((p) => D.diff(p.date, last.date) <= 20);
  if (r3.length >= 5 && D.diff(r3[0].date, last.date) >= 14) {
    const f3 = slopeFit(r3);
    if (f3) {
      const h3 = t80(f3.n - 2) * f3.se;
      if (Math.abs(f3.k * 7) < 0.15 && f3.k - h3 <= 0 && f3.k + h3 >= 0) res.plateau = true;
    }
  }

  if (goal == null) return res;
  const remain = goal - last.w;
  if (Math.abs(remain) < 0.05) return { ...res, reached: true };
  if (!k || Math.sign(k) !== Math.sign(remain)) return { ...res, wrongWay: true };
  const days = Math.ceil(remain / k);
  const out: Projection = { ...res, date: D.add(last.date, days), days };
  // 목표 방향으로 더 빠른 기울기 → 이른 날, 더 느린 기울기 → 늦은 날
  const fast = k + Math.sign(remain) * half;
  const slow = k - Math.sign(remain) * half;
  out.dateEarly = D.add(last.date, Math.ceil(remain / fast));
  out.dateLate = Math.sign(slow) === Math.sign(remain) && Math.abs(slow) > 1e-4 && remain / slow < 3650
    ? D.add(last.date, Math.ceil(remain / slow)) : null;
  return out;
}

/** 최근 7일 수면 빚: 목표보다 덜 잔 시간의 합 (더 잔 날은 갚은 걸로 치지 않는다) */
export function sleepDebt(h: HealthData, todayStr = D.today(), days = 7) {
  const goal = h.profile.sleepGoal || 7;
  let debt = 0, recorded = 0, sum = 0;
  for (const d of D.range(D.add(todayStr, -(days - 1)), todayStr)) {
    const v = h.sleep?.[d];
    if (v == null) continue;
    recorded++;
    sum += v;
    debt += Math.max(0, goal - v);
  }
  return { debt, recorded, avg: recorded ? sum / recorded : null, goal };
}

/**
 * 운동 습관 점수 (0~100): 최근 4주 예정일의 완료율을 가까운 날일수록 크게 쳐서 평균.
 * 반감기 7일이라 일주일 전 하루는 오늘 하루의 절반만 반영된다.
 * 연속 기록과 달리 하루 빠져도 0이 되지 않는다.
 */
export function habitScore(h: HealthData, todayStr = D.today()): { score: number; days: number } | null {
  let wSum = 0, sSum = 0, n = 0;
  for (let i = 0; i < 28; i++) {
    const d = D.add(todayStr, -i);
    const c = dayCompletion(h, d);
    if (!c.scheduled) continue;
    // 오늘은 아직 안 끝났을 수 있으니 다 했을 때만 센다
    if (i === 0 && c.done < c.scheduled) continue;
    const w = Math.pow(0.5, i / 7);
    wSum += w;
    sSum += w * (c.done / c.scheduled);
    n++;
  }
  if (n < 3) return null;
  return { score: Math.round((sSum / wSum) * 100), days: n };
}

/** BMI (대한비만학회 기준 분류) */
export function bmi(w: number | null | undefined, h: number | null | undefined) {
  if (!w || !h) return null;
  const v = w / (h / 100) ** 2;
  const cat = v < 18.5 ? '저체중' : v < 23 ? '정상' : v < 25 ? '비만 전단계' : v < 30 ? '1단계 비만' : v < 35 ? '2단계 비만' : '3단계 비만';
  return { v, cat };
}

export function startPoint(h: HealthData, series: WPoint[]) {
  return {
    w: h.profile.startWeight ?? series[0]?.w ?? null,
    date: h.profile.startDate ?? series[0]?.date ?? null,
  };
}

export function goalProgress(h: HealthData, series: WPoint[]) {
  const g = h.profile.goalWeight;
  const cur = series[series.length - 1]?.w ?? null;
  const s = startPoint(h, series).w;
  if (g == null || cur == null || s == null || s === g) return null;
  const ratio = Math.min(1, Math.max(0, (s - cur) / (s - g)));
  return { ratio, remain: cur - g, cur, start: s, goal: g };
}

/**
 * 중간 목표(마일스톤): 시작→목표를 step kg 간격으로 나눈다.
 * 달성 여부는 시작일 이후 가장 좋았던 기록(감량이면 최저) 기준.
 */
export function milestones(h: HealthData, series: WPoint[]) {
  const sp = startPoint(h, series);
  const goal = h.profile.goalWeight;
  const step = Math.max(0.5, h.profile.milestoneStep || 2);
  if (sp.w == null || goal == null || Math.abs(sp.w - goal) < 0.1) return [];
  const dir = goal < sp.w ? -1 : 1;
  const after = series.filter((p) => !sp.date || p.date >= sp.date);
  const best = after.length
    ? (dir < 0 ? Math.min(...after.map((p) => p.w)) : Math.max(...after.map((p) => p.w)))
    : sp.w;
  const out: { value: number; reached: boolean; isGoal: boolean }[] = [];
  for (let v = sp.w + dir * step; dir < 0 ? v > goal + 0.05 : v < goal - 0.05; v += dir * step) {
    out.push({ value: Math.round(v * 10) / 10, reached: dir < 0 ? best <= v : best >= v, isGoal: false });
  }
  out.push({ value: goal, reached: dir < 0 ? best <= goal : best >= goal, isGoal: true });
  return out;
}

/** 주간 요약 (월요일 시작), 최근 주가 앞 */
export function weekly(h: HealthData, series: WPoint[], start: string, end: string) {
  const weeks = new Map<string, { ws: number[]; s: number; d: number; water: number; days: number; sleep: number[] }>();
  for (const date of D.range(start, end)) {
    const wk = D.weekStart(date);
    if (!weeks.has(wk)) weeks.set(wk, { ws: [], s: 0, d: 0, water: 0, days: 0, sleep: [] });
    const g = weeks.get(wk)!;
    const c = dayCompletion(h, date);
    g.s += c.scheduled;
    g.d += c.done;
    g.water += h.water[date] || 0;
    if (h.sleep?.[date] != null) g.sleep.push(h.sleep[date]);
    g.days++;
  }
  for (const p of series) {
    if (p.date < start || p.date > end) continue;
    weeks.get(D.weekStart(p.date))?.ws.push(p.w);
  }
  const rows = [...weeks.entries()].map(([week, g]) => ({
    week,
    avg: g.ws.length ? g.ws.reduce((a, b) => a + b, 0) / g.ws.length : null,
    count: g.ws.length,
    rate: g.s ? g.d / g.s : null,
    waterAvg: g.days ? g.water / g.days : 0,
    sleepAvg: g.sleep.length ? g.sleep.reduce((a, b) => a + b, 0) / g.sleep.length : null,
    change: null as number | null,
  }));
  let prev: number | null = null;
  for (const r of rows) {
    r.change = r.avg != null && prev != null ? r.avg - prev : null;
    if (r.avg != null) prev = r.avg;
  }
  return rows.reverse();
}

/** 7.5 → '7시간 30분' */
export function fmtHours(v: number): string {
  const m = Math.round(v * 60);
  const hh = Math.floor(m / 60), mm = m % 60;
  return hh && mm ? `${hh}시간 ${mm}분` : hh ? `${hh}시간` : `${mm}분`;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** 자동 인사이트 문장 (최대 n개) */
export function insights(h: HealthData, todayStr = D.today(), n = 4): { icon: string; text: string; tone?: 'good' | 'warn' }[] {
  const out: { icon: string; text: string; tone?: 'good' | 'warn' }[] = [];
  const series = weightSeries(h);
  const proj = projection(series, h.profile.goalWeight);
  if (proj && !proj.insufficient && proj.perWeek != null) {
    const pw = proj.perWeek;
    if (Math.abs(pw) < 0.05) out.push({ icon: 'scale', text: '최근 4주 동안 체중이 거의 그대로예요.' });
    else {
      const losing = pw < 0;
      const wantLoss = h.profile.goalWeight != null && series.length && h.profile.goalWeight < series[series.length - 1].w;
      out.push({
        icon: losing ? 'down' : 'up',
        text: `최근 4주 추세로 주당 ${Math.abs(pw).toFixed(2)}kg씩 ${losing ? '줄고' : '늘고'} 있어요.`,
        tone: h.profile.goalWeight == null ? undefined : losing === wantLoss ? 'good' : 'warn',
      });
      if (losing && pw < -1) out.push({ icon: 'alert', text: '주 1kg 넘게 빠지고 있어요. 근손실을 막으려면 단백질과 근력 운동을 챙기세요.', tone: 'warn' });
    }
  }
  const thisWk = D.weekStart(todayStr);
  const lastWk = D.add(thisWk, -7);
  const a1 = avg(series.filter((p) => p.date >= thisWk).map((p) => p.w));
  const a0 = avg(series.filter((p) => p.date >= lastWk && p.date < thisWk).map((p) => p.w));
  if (a1 != null && a0 != null) {
    const d = Math.round((a1 - a0) * 10) / 10;
    out.push({ icon: 'calendar', text: d === 0 ? '이번 주 평균 체중은 지난주와 같아요.' : `이번 주 평균 체중은 지난주보다 ${Math.abs(d).toFixed(1)}kg ${d < 0 ? '낮아요' : '높아요'}.` });
  }
  // 요일별 운동 달성률
  const byDow = Array.from({ length: 7 }, () => ({ s: 0, d: 0 }));
  for (const date of D.range(D.add(todayStr, -55), D.add(todayStr, -1))) {
    const c = dayCompletion(h, date);
    byDow[D.dow(date)].s += c.scheduled;
    byDow[D.dow(date)].d += c.done;
  }
  const rated = byDow.map((x, i) => ({ i, r: x.s >= 3 ? x.d / x.s : null })).filter((x) => x.r != null) as { i: number; r: number }[];
  if (rated.length >= 3) {
    const worst = rated.reduce((a, b) => (b.r < a.r ? b : a));
    const best = rated.reduce((a, b) => (b.r > a.r ? b : a));
    if (best.r - worst.r >= 0.25) {
      out.push({ icon: 'dumbbell', text: `${D.DOW[worst.i]}요일 운동 달성률이 ${Math.round(worst.r * 100)}%로 가장 낮아요. ${D.DOW[best.i]}요일(${Math.round(best.r * 100)}%)처럼 시간을 미리 정해두세요.`, tone: 'warn' });
    }
  }
  const last7 = D.range(D.add(todayStr, -6), todayStr);
  const recorded = last7.filter((d) => h.water[d] != null);
  if (recorded.length >= 3) {
    const wa = avg(recorded.map((d) => h.water[d]))!;
    const goal = h.profile.waterGoal || 8;
    out.push({
      icon: 'drop',
      text: `최근 7일 하루 평균 물 ${wa.toFixed(1)}잔(약 ${(wa * 0.25).toFixed(1)}L)을 마셨어요${wa >= goal ? ' — 목표 달성!' : `. 목표까지 ${(goal - wa).toFixed(1)}잔 부족해요.`}`,
      tone: wa >= goal ? 'good' : undefined,
    });
  }
  // 수면: 최근 7일 평균과 운동과의 관계
  const sleepDays = last7.filter((d) => h.sleep?.[d] != null);
  if (sleepDays.length >= 3) {
    const sa = avg(sleepDays.map((d) => h.sleep[d]))!;
    const sg = h.profile.sleepGoal || 7;
    out.push({
      icon: 'moon',
      text: `최근 7일 평균 ${fmtHours(sa)} 잤어요${sa >= sg ? '. 충분해요.' : `. 목표보다 ${fmtHours(sg - sa)} 부족해요.`}`,
      tone: sa >= sg ? 'good' : 'warn',
    });
  }
  const last30 = D.range(D.add(todayStr, -29), todayStr).filter((d) => h.weights[d] != null).length;
  if (series.length && last30 > 0) {
    out.push({ icon: 'edit', text: `지난 30일 중 ${last30}일 체중을 기록했어요.${last30 >= 25 ? ' 아주 꾸준해요!' : last30 < 12 ? ' 매일 기록할수록 추세가 정확해져요.' : ''}`, tone: last30 >= 25 ? 'good' : undefined });
  }
  return out.slice(0, n);
}

export interface Badge { id: string; icon: string; name: string; desc: string; earned: boolean }

/** 업적 배지 */
export function badges(h: HealthData, todayStr = D.today()): Badge[] {
  const series = weightSeries(h);
  const ms = milestones(h, series);
  const ws = weighStreak(h, todayStr);
  const es = exerciseStreak(h, todayStr);
  const waterDays = Object.entries(h.water).filter(([, c]) => c >= (h.profile.waterGoal || 8)).length;
  const exDone = Object.values(h.logs).reduce((n, l) => n + Object.values(l).filter((x) => x.done).length, 0);
  const journalDays = Object.values(h.journal).filter((j) => j.mood != null || j.note).length;
  const list: Omit<Badge, 'earned'>[] = [];
  const earned: Record<string, boolean> = {};
  const def = (id: string, icon: string, name: string, desc: string, ok: boolean) => { list.push({ id, icon, name, desc }); earned[id] = ok; };
  def('first-weight', '⚖️', '첫 기록', '체중을 처음 기록했어요', series.length > 0);
  def('weigh-7', '📅', '7일 연속 기록', '7일 연속 체중 기록', ws >= 7 || longestWeighRun(series) >= 7);
  def('weigh-30', '🗓️', '30일 연속 기록', '30일 연속 체중 기록', longestWeighRun(series) >= 30);
  def('ex-first', '👟', '첫 운동', '운동을 처음 완료했어요', exDone > 0);
  def('ex-7', '🔥', '운동 7일 연속', '예정 운동을 7일 연속 완료', es >= 7);
  def('ex-100', '💪', '운동 100회', '운동을 100번 완료', exDone >= 100);
  def('water-7', '💧', '수분 충전', '물 목표를 7일 달성', waterDays >= 7);
  def('journal-7', '📓', '마음 일기', '컨디션 기록 7일', journalDays >= 7);
  def('sleep-7', '🌙', '꿀잠 일주일', `${h.profile.sleepGoal || 7}시간 이상 7일 수면`, Object.values(h.sleep || {}).filter((v) => v >= (h.profile.sleepGoal || 7)).length >= 7);
  def('milestone-1', '🚩', '첫 중간 목표', '첫 마일스톤 달성', ms.some((m) => m.reached));
  def('goal', '🏆', '목표 달성', '목표 체중에 도달', ms.length > 0 && ms[ms.length - 1].reached);
  return list.map((b) => ({ ...b, earned: earned[b.id] }));
}

function longestWeighRun(series: WPoint[]): number {
  let best = 0, run = 0;
  for (let i = 0; i < series.length; i++) {
    run = i > 0 && D.diff(series[i - 1].date, series[i].date) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}
