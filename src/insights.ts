// ════════════════════════════════════════════════════════
// insights.ts — 지출 속도 알림, 돈과 건강을 잇는 인사이트 (순수 함수)
// ════════════════════════════════════════════════════════
import type { LedgerData, LedgerItem } from './types';

const pad = (n: number) => String(n).padStart(2, '0');
const key = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const dim = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** 예산과 지출 비교에서 빼는 항목: 돈이 내 계좌 안에서 움직이는 것들 */
export const NON_SPENDING = new Set(['이체', '저축, 투자', '카드대금']);

function monthShift(y: number, m: number, n: number) {
  const d = new Date(y, m + n, 1);
  return { y: d.getFullYear(), m: d.getMonth() };
}

/** y년 m월(0부터) 1일부터 upTo일까지 카테고리별 지출 합계 */
function spendUpTo(ledger: LedgerData, y: number, m: number, upTo: number) {
  const out: Record<string, number> = {};
  let any = false;
  const last = Math.min(upTo, dim(y, m));
  for (let d = 1; d <= last; d++) {
    for (const it of ledger?.[key(y, m, d)] || []) {
      if (it.type !== 'expense' || NON_SPENDING.has(it.category)) continue;
      out[it.category] = (out[it.category] || 0) + (Number(it.amount) || 0);
      any = true;
    }
  }
  return { out, any };
}

/** 지난 n개월 중 기록이 있는 달 수 */
function monthsWithData(ledger: LedgerData, y: number, m: number, n: number) {
  let c = 0;
  for (let i = 1; i <= n; i++) {
    const p = monthShift(y, m, -i);
    const prefix = `${p.y}-${pad(p.m + 1)}-`;
    if (Object.keys(ledger || {}).some((k) => k.startsWith(prefix) && (ledger[k] || []).some((it) => it.type === 'expense'))) c++;
  }
  return c;
}

/**
 * 지난 3개월(기록이 있는 달만) 평균으로 카테고리별 예산을 추천한다.
 * 만원 단위로 올리고, 평균 1만원 미만인 카테고리는 뺀다.
 */
export function suggestBudgetFromHistory(ledger: LedgerData, year: number, month: number) {
  const totals: Record<string, number> = {};
  let months = 0;
  for (let i = 1; i <= 3; i++) {
    const p = monthShift(year, month, -i);
    const { out, any } = spendUpTo(ledger, p.y, p.m, 31);
    if (!any) continue;
    months++;
    for (const [c, v] of Object.entries(out)) totals[c] = (totals[c] || 0) + v;
  }
  const suggestion: Record<string, number> = {};
  if (!months) return { suggestion, months };
  for (const [c, t] of Object.entries(totals)) {
    const avg = t / months;
    if (avg < 10000) continue;
    suggestion[c] = Math.ceil(avg / 10000) * 10000;
  }
  return { suggestion, months };
}

export interface PaceAlert {
  category: string;
  spent: number;      // 이번 달 오늘까지
  usual: number;      // 지난달들의 같은 날짜까지 평균
  ratio: number;      // spent / usual
  monthAvg: number;   // 지난달들의 한 달 전체 평균
}

/**
 * 이번 달 오늘까지 쓴 돈을, 지난 3개월의 같은 날짜까지 쓴 평균과 비교한다.
 * 평소보다 30% 넘게, 그리고 3만원 넘게 빨리 쓰고 있는 카테고리를 큰 차이 순으로 돌려준다.
 * 비교할 달이 2개월 미만이면 빈 배열.
 */
export function paceAlerts(ledger: LedgerData, now: Date, opts: { minRatio?: number; minDiff?: number } = {}): PaceAlert[] {
  const minRatio = opts.minRatio ?? 1.3;
  const minDiff = opts.minDiff ?? 30000;
  const y = now.getFullYear(), m = now.getMonth(), day = now.getDate();
  if (monthsWithData(ledger, y, m, 3) < 2) return [];
  const cur = spendUpTo(ledger, y, m, day).out;
  const past: Record<string, number>[] = [];
  const pastFull: Record<string, number>[] = [];
  for (let i = 1; i <= 3; i++) {
    const p = monthShift(y, m, -i);
    const full = spendUpTo(ledger, p.y, p.m, 31);
    if (!full.any) continue;
    // 달 길이가 달라도 같은 진행률 지점까지 비교
    const upTo = Math.round((day / dim(y, m)) * dim(p.y, p.m));
    past.push(spendUpTo(ledger, p.y, p.m, upTo).out);
    pastFull.push(full.out);
  }
  const out: PaceAlert[] = [];
  for (const [c, spent] of Object.entries(cur)) {
    const usual = past.reduce((s, o) => s + (o[c] || 0), 0) / past.length;
    const monthAvg = pastFull.reduce((s, o) => s + (o[c] || 0), 0) / pastFull.length;
    if (spent - usual < minDiff) continue;
    if (usual > 0 && spent / usual < minRatio) continue;
    // 평소에 거의 안 쓰던 카테고리는 한 달 평균도 넘었을 때만
    if (usual <= 0 && spent < Math.max(minDiff, monthAvg)) continue;
    out.push({ category: c, spent, usual: Math.round(usual / 100) * 100, ratio: usual > 0 ? spent / usual : Infinity, monthAvg: Math.round(monthAvg) });
  }
  return out.sort((a, b) => (b.spent - b.usual) - (a.spent - a.usual));
}

// ── 돈과 건강 ───────────────────────────────────────────

const GYM_RE = /헬스|피트니스|필라테스|요가|크로스핏|수영|클라이밍|PT|짐\b|gym|fitness|pilates|yoga|스포애니|에이블짐/i;
const DELIVERY_RE = /배달의민족|배민|요기요|쿠팡이츠|땡겨요|배달/;
const ALCOHOL_RE = /술집|호프|맥주|포차|이자카야|주점|와인|bar\b|펍|pub/i;

export function isGymSpend(it: LedgerItem) {
  return it.type === 'expense' && (it.category === '운동, 헬스' || GYM_RE.test(it.memo || ''));
}
export function isTreatSpend(it: LedgerItem) {
  return it.type === 'expense' && (it.category === '배달' || it.category === '술' || DELIVERY_RE.test(it.memo || '') || ALCOHOL_RE.test(it.memo || ''));
}

/** 건강 데이터 중 이 계산에 필요한 부분만 */
export interface HealthLite {
  weights: Record<string, number>;
  logs: Record<string, Record<string, { done?: boolean }>>;
}

export interface LinkInsight {
  id: 'gym-cost' | 'treat-weight' | 'workout-spend';
  icon: string;
  title: string;
  text: string;
  tone?: 'good' | 'warn';
}

const workedOut = (h: HealthLite, d: string) => Object.values(h.logs?.[d] || {}).some((l) => l?.done);
const won = (n: number) => `${(Math.round(n / 100) * 100).toLocaleString('ko-KR')}원`;

function addDays(s: string, n: number) {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(y, m - 1, d + n);
  return key(t.getFullYear(), t.getMonth(), t.getDate());
}

/**
 * 가계부와 건강 기록을 함께 보고 인사이트를 만든다.
 * 1) 운동 1회당 비용: 최근 30일 운동비 / 운동한 날
 * 2) 배달과 술 지출이 많은 주 vs 적은 주의 체중 변화 (최근 12주)
 * 3) 운동한 날과 안 한 날의 하루 평균 지출 (최근 60일)
 */
/**
 * 순열검정: 두 묶음의 평균 차이가 우연히 섞어도 이만큼 나오는 비율 (양쪽).
 * 날마다 지출처럼 한쪽으로 치우친 값에도 정규분포를 가정하지 않아도 된다.
 */
export function permutationP(a: number[], b: number[], runs = 600, seed = 7): number {
  if (!a.length || !b.length) return 1;
  const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
  const obs = Math.abs(mean(a) - mean(b));
  const all = [...a, ...b];
  let st = seed >>> 0;
  const rand = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
  let hit = 0;
  for (let r = 0; r < runs; r++) {
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    const d = Math.abs(mean(all.slice(0, a.length)) - mean(all.slice(a.length)));
    if (d >= obs - 1e-9) hit++;
  }
  return (hit + 1) / (runs + 1);
}

export function linkInsights(ledger: LedgerData, h: HealthLite, today: string): LinkInsight[] {
  const out: LinkInsight[] = [];
  const items = (d: string) => ledger?.[d] || [];

  // 1) 운동 1회당 비용
  {
    let cost = 0, days = 0;
    for (let i = 0; i < 30; i++) {
      const d = addDays(today, -i);
      for (const it of items(d)) if (isGymSpend(it)) cost += Number(it.amount) || 0;
      if (workedOut(h, d)) days++;
    }
    if (cost > 0 && days > 0) {
      const per = cost / days;
      out.push({
        id: 'gym-cost', icon: 'dumbbell', title: '운동 1회당 비용',
        text: `최근 30일 운동비 ${won(cost)}, 운동한 날 ${days}일이라 한 번에 ${won(per)}꼴이에요.${days < 8 ? ' 더 자주 갈수록 1회당 비용이 내려가요.' : ''}`,
        tone: days >= 8 ? 'good' : 'warn',
      });
    } else if (cost > 0 && days === 0) {
      out.push({ id: 'gym-cost', icon: 'dumbbell', title: '운동 1회당 비용', text: `최근 30일 운동비로 ${won(cost)}을 썼는데 운동 기록이 없어요. 오늘 하나 체크해볼까요?`, tone: 'warn' });
    }
  }

  // 2) 배달, 술 지출과 체중 변화
  {
    const weeks: { spend: number; delta: number }[] = [];
    const weekAvg = (start: string) => {
      const ws: number[] = [];
      for (let i = 0; i < 7; i++) { const w = h.weights?.[addDays(start, i)]; if (typeof w === 'number') ws.push(w); }
      return ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : null;
    };
    for (let k = 1; k <= 12; k++) {
      const start = addDays(today, -7 * k);
      let spend = 0;
      for (let i = 0; i < 7; i++) for (const it of items(addDays(start, i))) if (isTreatSpend(it)) spend += Number(it.amount) || 0;
      const before = weekAvg(start), after = weekAvg(addDays(start, 7));
      if (before != null && after != null) weeks.push({ spend, delta: after - before });
    }
    if (weeks.length >= 6) {
      const sorted = [...weeks].sort((a, b) => a.spend - b.spend);
      const half = Math.floor(sorted.length / 2);
      const low = sorted.slice(0, half), high = sorted.slice(sorted.length - half);
      const avgD = (a: typeof weeks) => a.reduce((s, w) => s + w.delta, 0) / a.length;
      const avgS = (a: typeof weeks) => a.reduce((s, w) => s + w.spend, 0) / a.length;
      const diff = avgD(high) - avgD(low);
      // 우연히 섞어도 이 정도 차이가 15% 넘게 나오면 말하지 않는다
      const p = permutationP(high.map((w) => w.delta), low.map((w) => w.delta));
      if (avgS(high) - avgS(low) >= 10000 && Math.abs(diff) >= 0.1 && (diff <= 0 || p < 0.15)) {
        out.push({
          id: 'treat-weight', icon: 'scale', title: '배달, 술과 체중',
          text: diff > 0
            ? `배달과 술에 많이 쓴 주(평균 ${won(avgS(high))})는 다음 주 체중이 적게 쓴 주보다 ${diff.toFixed(1)}kg 더 늘었어요.`
            : `배달과 술 지출이 많은 주와 적은 주의 체중 차이는 크지 않아요. 지금 패턴을 유지해도 괜찮아요.`,
          tone: diff > 0 ? 'warn' : 'good',
        });
      }
    }
  }

  // 3) 운동한 날 vs 안 한 날의 하루 지출
  {
    let wS = 0, wN = 0, rS = 0, rN = 0;
    const wList: number[] = [], rList: number[] = [];
    for (let i = 1; i <= 60; i++) {
      const d = addDays(today, -i);
      const its = items(d);
      if (!its.length && !h.logs?.[d]) continue;
      const s = its.filter((it) => it.type === 'expense' && !NON_SPENDING.has(it.category) && !isGymSpend(it)).reduce((a, it) => a + (Number(it.amount) || 0), 0);
      if (workedOut(h, d)) { wS += s; wN++; wList.push(s); } else { rS += s; rN++; rList.push(s); }
    }
    if (wN >= 8 && rN >= 8 && permutationP(wList, rList) < 0.1) {
      const a = wS / wN, b = rS / rN;
      const gap = b - a;
      if (Math.abs(gap) >= 5000 && Math.abs(gap) / Math.max(a, b) >= 0.15) {
        out.push({
          id: 'workout-spend', icon: 'wallet', title: '운동한 날의 지출',
          text: gap > 0
            ? `운동한 날은 하루 평균 ${won(a)}, 안 한 날은 ${won(b)}을 썼어요. 운동한 날 ${won(gap)} 덜 써요.`
            : `운동한 날 하루 평균 지출이 ${won(-gap)} 더 많아요. 운동 끝나고 쓰는 돈을 한번 살펴보세요.`,
          tone: gap > 0 ? 'good' : 'warn',
        });
      }
    }
  }
  return out;
}

// ── 평소보다 큰 결제 ─────────────────────────────────────

export interface UnusualPayment {
  /** 가계부 항목 id (눌러서 고칠 때) */
  id?: string;
  date: string;
  category: string;
  memo: string;
  amount: number;
  /** 이 카테고리 한 건의 보통 금액 (중앙값) */
  usual: number;
  /** 보통보다 몇 배 */
  ratio: number;
}

function med(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * 최근 며칠 결제 중 그 카테고리 평소 금액에서 크게 벗어난 것.
 * 평균과 표준편차는 큰 결제 몇 번에 같이 커져 버리니, 중앙값과 중앙절대편차(MAD)로 본다.
 * 수정 z = 0.6745 × (금액 − 중앙값) ÷ MAD 가 3.5를 넘고, 보통의 3배 이상, 2만원 이상 차이일 때만.
 */
export function unusualPayments(
  ledger: LedgerData,
  now: Date,
  opts: { recentDays?: number; lookback?: number; isFixed?: (it: LedgerItem) => boolean } = {},
): UnusualPayment[] {
  const recentDays = opts.recentDays ?? 7;
  const lookback = opts.lookback ?? 180;
  const pad = (n: number) => String(n).padStart(2, '0');
  const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day = (n: number) => keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
  const recentFrom = day(recentDays - 1), histFrom = day(lookback), todayKey = day(0);
  const hist = new Map<string, number[]>();
  const recent: { dk: string; it: LedgerItem }[] = [];
  for (const [dk, items] of Object.entries(ledger || {})) {
    if (dk < histFrom || dk > todayKey) continue;
    for (const it of items || []) {
      if (it.type !== 'expense' || NON_SPENDING.has(it.category)) continue;
      if (opts.isFixed?.(it)) continue;
      if (dk >= recentFrom) recent.push({ dk, it });
      else {
        const a = hist.get(it.category) || [];
        a.push(Number(it.amount) || 0);
        hist.set(it.category, a);
      }
    }
  }
  const out: UnusualPayment[] = [];
  for (const { dk, it } of recent) {
    const xs = hist.get(it.category);
    if (!xs || xs.length < 8) continue;
    const m = med(xs);
    let mad = med(xs.map((x) => Math.abs(x - m)));
    if (!mad) mad = xs.reduce((s, x) => s + Math.abs(x - m), 0) / xs.length || m * 0.1 || 1;
    const amt = Number(it.amount) || 0;
    const z = (0.6745 * (amt - m)) / mad;
    if (z > 3.5 && amt >= m * 3 && amt - m >= 20000) {
      out.push({ id: it.id, date: dk, category: it.category, memo: it.memo || '', amount: amt, usual: Math.round(m / 100) * 100, ratio: m > 0 ? amt / m : Infinity });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.ratio - a.ratio);
}
