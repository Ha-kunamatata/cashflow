// ════════════════════════════════════════════════════════
// monthReview.ts — 한 달 결산 (순수 함수). 돈, 몸, 머리를 한 장에 담는다.
// ════════════════════════════════════════════════════════
import type { LedgerData } from './types';
import type { HealthForReview } from './yearReview';
import type { GrowthData } from './growth/model';

export interface MonthMoney {
  income: number;
  expense: number;
  savingsRate: number | null;
  /** 지난달 대비 지출 변화 비율 (-0.12 = 12% 덜 씀). 지난달 기록이 없으면 null */
  expenseChange: number | null;
  topCat: { category: string; amount: number; share: number } | null;
  recordDays: number;
}

export interface MonthReview {
  year: number;
  /** 0..11 */
  month: number;
  money: MonthMoney | null;
  health: {
    workoutDays: number;
    weightStart: number | null;
    weightEnd: number | null;
    weightDays: number;
    sleepAvg: number | null;
  } | null;
  growth: {
    minutes: number;
    studyDays: number;
    booksDone: number;
  } | null;
}

/** 돈 쪽 숫자는 앱의 월 결산(getMonthCashflow)과 같은 값을 받아 쓴다 */
export interface CashflowLite {
  income: number;
  expense: number;
  savingsRate: number | null;
  catTotals: Record<string, number>;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function monthDays(year: number, month: number): string[] {
  const n = new Date(year, month + 1, 0).getDate();
  return Array.from({ length: n }, (_, i) => `${year}-${pad(month + 1)}-${pad(i + 1)}`);
}

export function buildMonthReview(
  year: number,
  month: number,
  cf: CashflowLite | null,
  prevCf: CashflowLite | null,
  ledger: LedgerData | null,
  health: HealthForReview | null,
  growth: GrowthData | null,
): MonthReview {
  const days = monthDays(year, month);

  let money: MonthMoney | null = null;
  if (cf && (cf.income > 0 || cf.expense > 0)) {
    const cats = Object.entries(cf.catTotals || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const catSum = cats.reduce((s, [, v]) => s + v, 0);
    const recordDays = days.filter((d) => (ledger?.[d] || []).length > 0).length;
    money = {
      income: cf.income,
      expense: cf.expense,
      savingsRate: cf.savingsRate,
      expenseChange: prevCf && prevCf.expense > 0 ? (cf.expense - prevCf.expense) / prevCf.expense : null,
      topCat: cats[0] && catSum > 0 ? { category: cats[0][0], amount: cats[0][1], share: cats[0][1] / catSum } : null,
      recordDays,
    };
  }

  let healthOut: MonthReview['health'] = null;
  if (health) {
    let workoutDays = 0, sleepSum = 0, sleepN = 0;
    const wDates: string[] = [];
    for (const d of days) {
      if (Object.values(health.logs?.[d] || {}).some((l) => l?.done)) workoutDays++;
      if (typeof health.weights?.[d] === 'number') wDates.push(d);
      const sl = health.sleep?.[d];
      if (typeof sl === 'number' && sl > 0) { sleepSum += sl; sleepN++; }
    }
    if (workoutDays || wDates.length || sleepN) {
      healthOut = {
        workoutDays,
        weightStart: wDates.length ? health.weights[wDates[0]] : null,
        weightEnd: wDates.length ? health.weights[wDates[wDates.length - 1]] : null,
        weightDays: wDates.length,
        sleepAvg: sleepN ? sleepSum / sleepN : null,
      };
    }
  }

  let growthOut: MonthReview['growth'] = null;
  if (growth) {
    let minutes = 0, studyDays = 0;
    for (const d of days) {
      const m = (growth.sessions?.[d] || []).reduce((s, x) => s + (x.minutes || 0), 0);
      minutes += m;
      if (m > 0) studyDays++;
    }
    const first = days[0], last = days[days.length - 1];
    const booksDone = (growth.books || []).filter((b) => b.status === 'done' && b.finishedOn && b.finishedOn >= first && b.finishedOn <= last).length;
    if (minutes || booksDone) growthOut = { minutes, studyDays, booksDone };
  }

  return { year, month, money, health: healthOut, growth: growthOut };
}

export interface ShareTile {
  /** 어느 공간 기록인지: 智 성장, 金 자금, 體 건강 */
  mark: '智' | '金' | '體';
  label: string;
  value: string;
  sub: string;
}

const kg = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
const hm = (min: number) => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`;
};

/** 공유 이미지에 넣을 칸. showAmounts가 false면 돈 액수 대신 비율만 쓴다. */
export function monthTiles(r: MonthReview, showAmounts: boolean, fmt: (n: number) => string): ShareTile[] {
  const t: ShareTile[] = [];
  const m = r.money;
  if (m) {
    if (m.savingsRate != null) {
      t.push({ mark: '金', label: '저축률', value: `${m.savingsRate}%`, sub: showAmounts ? `${fmt(Math.max(0, m.income - m.expense))} 남김` : '수입 대비' });
    }
    if (showAmounts) t.push({ mark: '金', label: '쓴 돈', value: fmt(m.expense), sub: m.expenseChange == null ? '고정 지출 포함' : changeText(m.expenseChange) });
    else if (m.expenseChange != null) t.push({ mark: '金', label: '지출', value: changeShort(m.expenseChange), sub: '지난달과 비교' });
    if (m.topCat) t.push({ mark: '金', label: '가장 많이 쓴 곳', value: m.topCat.category, sub: showAmounts ? `${Math.round(m.topCat.share * 100)}%, ${fmt(m.topCat.amount)}` : `가계부의 ${Math.round(m.topCat.share * 100)}%` });
  }
  const g = r.growth;
  if (g) {
    if (g.minutes) t.push({ mark: '智', label: '공부한 시간', value: hm(g.minutes), sub: `${g.studyDays}일 공부` });
    if (g.booksDone) t.push({ mark: '智', label: '다 읽은 책', value: `${g.booksDone}권`, sub: '이번 달' });
  }
  const h = r.health;
  if (h) {
    if (h.workoutDays) t.push({ mark: '體', label: '운동한 날', value: `${h.workoutDays}일`, sub: `한 달 ${monthDays(r.year, r.month).length}일 중` });
    if (h.weightStart != null && h.weightEnd != null && h.weightDays >= 2) {
      const d = h.weightEnd - h.weightStart;
      t.push({ mark: '體', label: '체중 변화', value: `${d > 0 ? '+' : ''}${kg(d)}kg`, sub: `${h.weightDays}번 기록` });
    }
    if (h.sleepAvg != null) t.push({ mark: '體', label: '평균 수면', value: `${h.sleepAvg.toFixed(1)}시간`, sub: '하룻밤 기준' });
  }
  if (m && m.recordDays && t.length < 8) t.push({ mark: '金', label: '가계부 쓴 날', value: `${m.recordDays}일`, sub: '꾸준함도 실력' });
  return t.slice(0, 8);
}

function changeShort(c: number): string {
  const p = Math.round(Math.abs(c) * 100);
  if (p === 0) return '지난달만큼';
  return c < 0 ? `${p}% 덜 씀` : `${p}% 더 씀`;
}

function changeText(c: number): string {
  const p = Math.round(Math.abs(c) * 100);
  if (p === 0) return '지난달과 비슷해요';
  return c < 0 ? `지난달보다 ${p}% 덜 썼어요` : `지난달보다 ${p}% 더 썼어요`;
}
