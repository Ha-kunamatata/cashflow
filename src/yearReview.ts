// ════════════════════════════════════════════════════════
// yearReview.ts — 한 해 결산 계산 (순수 함수)
//  가계부와 건강 기록만 본다. 고정 항목은 실제로 나갔는지 알 수 없어 넣지 않는다.
// ════════════════════════════════════════════════════════
import type { LedgerData } from './types';
import { NON_SPENDING } from './insights';
import { merchantKey } from './bankImport';

export interface HealthForReview {
  weights: Record<string, number>;
  logs: Record<string, Record<string, { done?: boolean }>>;
  water?: Record<string, number>;
  sleep?: Record<string, number>;
  /** 근력 운동 세트 (월 결산에서 씀) */
  lifts?: Record<string, { move: string; kg: number; reps: number }[]>;
}

export interface YearReview {
  year: number;
  upTo: string;               // 마지막으로 센 날 (YYYY-MM-DD)
  partial: boolean;           // 아직 해가 안 끝났으면 true
  money: {
    spend: number;
    income: number;
    recordDays: number;
    count: number;
    months: { month: number; spend: number }[]; // 1..12
    topCats: { category: string; amount: number; share: number }[];
    topPlace: { name: string; count: number; amount: number } | null;
    biggest: { name: string; category: string; amount: number; date: string } | null;
    bestMonth: { month: number; spend: number } | null;  // 가장 적게 쓴 달
    worstMonth: { month: number; spend: number } | null; // 가장 많이 쓴 달
    cafe: { count: number; amount: number };
    delivery: { count: number; amount: number };
  } | null;
  health: {
    workoutDays: number;
    longestStreak: number;
    weightStart: number | null;
    weightEnd: number | null;
    weightDays: number;
    sleepAvg: number | null;
    waterCups: number;
  } | null;
}

const PLACE_SKIP = new Set(['대중교통', '택시', '주유', '주차', '공과금', '관리비', '인터넷, 통신', '보험', '세금']);
const pad = (n: number) => String(n).padStart(2, '0');

function addDay(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(y, m - 1, d + 1);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

/** 오늘이 1월이면 작년, 아니면 올해 결산 */
export function reviewYearFor(today: Date) {
  return today.getMonth() === 0 ? today.getFullYear() - 1 : today.getFullYear();
}

export function buildYearReview(ledger: LedgerData, health: HealthForReview | null, year: number, today: Date): YearReview {
  const todayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const yearEnd = `${year}-12-31`;
  const upTo = todayKey < yearEnd ? todayKey : yearEnd;
  const prefix = `${year}-`;

  // ── 돈 ──
  const monthSpend = Array.from({ length: 12 }, () => 0);
  const monthHas = Array.from({ length: 12 }, () => false);
  const cats = new Map<string, number>();
  const places = new Map<string, { name: string; count: number; amount: number }>();
  let spend = 0, income = 0, count = 0, recordDays = 0;
  let biggest: NonNullable<YearReview['money']>['biggest'] = null;
  const cafe = { count: 0, amount: 0 }, delivery = { count: 0, amount: 0 };

  for (const [dk, items] of Object.entries(ledger || {})) {
    if (!dk.startsWith(prefix) || dk > upTo || !items?.length) continue;
    recordDays++;
    const mi = +dk.slice(5, 7) - 1;
    for (const it of items) {
      const amt = Number(it.amount) || 0;
      if (it.type === 'income') { income += amt; continue; }
      if (it.type !== 'expense' || NON_SPENDING.has(it.category)) continue;
      spend += amt; count++;
      monthSpend[mi] += amt; monthHas[mi] = true;
      cats.set(it.category, (cats.get(it.category) || 0) + amt);
      const name = (it.memo || '').trim();
      // 교통비는 '자주 간 곳'으로 보기 어렵다
      if (name && !PLACE_SKIP.has(it.category)) {
        const k = merchantKey(name);
        if (k.length >= 2) {
          const p = places.get(k) || { name: name.slice(0, 16), count: 0, amount: 0 };
          p.count++; p.amount += amt;
          places.set(k, p);
        }
      }
      if (!biggest || amt > biggest.amount) biggest = { name: name || it.category, category: it.category, amount: amt, date: dk };
      if (it.category === '카페') { cafe.count++; cafe.amount += amt; }
      if (it.category === '배달') { delivery.count++; delivery.amount += amt; }
    }
  }

  let money: YearReview['money'] = null;
  if (count > 0) {
    const months = monthSpend.map((s, i) => ({ month: i + 1, spend: s }));
    // 기록이 있고 끝난 달만 비교 (이번 달은 아직 진행 중)
    const curMonth = today.getFullYear() === year ? today.getMonth() : 12;
    const full = months.filter((m, i) => monthHas[i] && i < curMonth);
    const sortedFull = [...full].sort((a, b) => a.spend - b.spend);
    const topCats = [...cats].sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([category, amount]) => ({ category, amount, share: amount / spend }));
    const topPlace = [...places.values()].sort((a, b) => b.count - a.count || b.amount - a.amount)[0] || null;
    money = {
      spend, income, recordDays, count, months, topCats,
      topPlace: topPlace && topPlace.count >= 3 ? topPlace : null,
      biggest,
      bestMonth: sortedFull.length >= 2 ? sortedFull[0] : null,
      worstMonth: sortedFull.length >= 2 ? sortedFull[sortedFull.length - 1] : null,
      cafe, delivery,
    };
  }

  // ── 건강 ──
  let healthOut: YearReview['health'] = null;
  if (health) {
    let workoutDays = 0, longest = 0, run = 0;
    let d = `${year}-01-01`;
    const wDates: string[] = [];
    let sleepSum = 0, sleepN = 0, water = 0;
    while (d <= upTo) {
      const done = Object.values(health.logs?.[d] || {}).some((l) => l?.done);
      if (done) { workoutDays++; run++; longest = Math.max(longest, run); } else run = 0;
      if (typeof health.weights?.[d] === 'number') wDates.push(d);
      const sl = health.sleep?.[d];
      if (typeof sl === 'number' && sl > 0) { sleepSum += sl; sleepN++; }
      water += Number(health.water?.[d]) || 0;
      d = addDay(d);
    }
    if (workoutDays || wDates.length || sleepN || water) {
      healthOut = {
        workoutDays, longestStreak: longest,
        weightStart: wDates.length ? health.weights[wDates[0]] : null,
        weightEnd: wDates.length ? health.weights[wDates[wDates.length - 1]] : null,
        weightDays: wDates.length,
        sleepAvg: sleepN ? sleepSum / sleepN : null,
        waterCups: water,
      };
    }
  }

  return { year, upTo, partial: upTo < yearEnd, money, health: healthOut };
}
