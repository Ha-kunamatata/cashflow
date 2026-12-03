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
  reached?: boolean;
  wrongWay?: boolean;
  date?: string;
  days?: number;
}

/** 최근 28일 추세로 목표 도달 예상일 */
export function projection(series: WPoint[], goal: number | null): Projection | null {
  if (!series.length) return null;
  const last = series[series.length - 1];
  const recent = series.filter((p) => D.diff(p.date, last.date) <= 27);
  if (recent.length < 3 || D.diff(recent[0].date, last.date) < 6) return { insufficient: true };
  const k = slope(recent);
  if (k == null) return { insufficient: true };
  const res: Projection = { perWeek: k * 7 };
  if (goal == null) return res;
  const remain = goal - last.w;
  if (Math.abs(remain) < 0.05) return { ...res, reached: true };
  if (!k || Math.sign(k) !== Math.sign(remain)) return { ...res, wrongWay: true };
  const days = Math.ceil(remain / k);
  return { ...res, date: D.add(last.date, days), days };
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
  const pairs = D.range(D.add(todayStr, -59), todayStr)
    .map((d) => ({ s: h.sleep?.[d], c: dayCompletion(h, d) }))
    .filter((x) => x.s != null && x.c.scheduled > 0) as { s: number; c: { scheduled: number; done: number } }[];
  if (pairs.length >= 8) {
    const sg = h.profile.sleepGoal || 7;
    const rate = (xs: typeof pairs) => { const s = xs.reduce((n, x) => n + x.c.scheduled, 0); return s ? xs.reduce((n, x) => n + x.c.done, 0) / s : null; };
    const good = rate(pairs.filter((x) => x.s >= sg));
    const bad = rate(pairs.filter((x) => x.s < sg));
    if (good != null && bad != null && good - bad >= 0.15) {
      out.push({ icon: 'moon', text: `${sg}시간 넘게 잔 날은 운동 달성률이 ${Math.round((good - bad) * 100)}%p 높았어요.`, tone: 'good' });
    }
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
