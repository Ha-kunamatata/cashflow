// ════════════════════════════════════════════════════════
// spendModel.ts — 가계부로 앞으로의 생활비를 추정하는 모델 (순수 함수)
//  잔고 예측은 고정 항목과 입력된 카드값만 알고 있어서, 카드값을 아직 안 넣은
//  달부터는 생활비가 0원으로 잡혀 잔고가 부풀었다. 지난 기록으로 그 빈자리를 채운다.
// ════════════════════════════════════════════════════════
import type { Card, Entry, LedgerData, LedgerItem } from './types';
import { NON_SPENDING } from './insights';
import { merchantKey } from './bankImport';

export interface SpendModel {
  ok: boolean;
  /** 관측한 날 수 */
  days: number;
  /** 관측한 달 수 (근사, 표시용) */
  months: number;
  /** 하루에 나가는 생활비 기대값 (현금, 체크카드, 신용카드 모두) */
  daily: number;
  /** 요일별 비중 (일요일=0, 평균 1) */
  weekday: number[];
  /** 신용카드별 한 달 사용액 기대값 (daily 안에 포함) */
  cardMonthly: Record<string, number>;
  /** 가계부엔 안 적고 카드값만 직접 넣는 카드: 결제일에 나갈 예상액 (daily와 별개) */
  cardBill: Record<string, number>;
  /** 요일별 하루 지출 관측값 (시뮬레이션용) */
  pool: number[][];
  /** 달마다의 수준 차이 (중앙값 대비 비율, 시뮬레이션용) */
  levelPool: number[];
  /** 카드값만 넣는 카드의 월 금액 관측값 (시뮬레이션용) */
  billPool: Record<string, number[]>;
  /** 최근 6주 수준이 바뀌어 옮긴 비율 (0이면 그대로, 0.3이면 30% 올림) */
  shift?: number;
  /** 1년에 한두 번 나가는 큰 지출을 하루로 나눈 몫 (daily 안에 포함) */
  lumpy?: number;
  /** 은행 내역에서 찾은 카드값 흐름 (예측에 결제일마다 넣는다) */
  billStreams?: BillStream[];
  /** 서서히 늘거나 주는 추세로 옮긴 비율 */
  trend?: number;
  /** 한 달 앞 수준 예측의 로그 오차 폭 (있으면 levelPool 대신 로그정규로 뽑는다) */
  levelSigma?: number;
}

export interface BillStream { id: string; name: string; day: number; amount: number; lastPaid: string }

const CARD_ISSUER = /(신한|삼성|현대|국민|KB|롯데|하나|우리|BC|비씨|NH|농협|씨티|카카오뱅크|토스)\s*카드/i;
/** 카드값 결제로 보이는 출금이면 카드사 이름 (아니면 null) */
export function cardPaymentIssuer(it: LedgerItem): string | null {
  const memo = String(it.memo || '');
  if (it.category !== '이체' && it.category !== '카드대금') return null;
  const m = memo.toUpperCase().match(CARD_ISSUER);
  if (m) return `${m[1].replace('비씨', 'BC').replace('KB', '국민')}카드`;
  if (/카드\s*(대금|결제)/.test(memo) || it.category === '카드대금') return '카드';
  return null;
}

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const AVG_MONTH = 365.25 / 12;

export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function quantile(sorted: ArrayLike<number>, q: number): number {
  const n = sorted.length;
  if (!n) return 0;
  const pos = (n - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** 고정 항목으로 이미 예측에 들어간 지출인지 (이름이 같으면 이중으로 세지 않는다) */
export function fixedMatcher(entries: Entry[], type: 'expense' | 'income' = 'expense') {
  const keys = new Set<string>();
  const byCatAmt: { cat: string; amt: number }[] = [];
  for (const e of entries || []) {
    if (e.type !== type || e.repeat === '1회성') continue;
    const k = merchantKey(e.name || '');
    if (k.length >= 2) keys.add(k);
    byCatAmt.push({ cat: e.category, amt: Number(e.amount) || 0 });
  }
  return (it: LedgerItem) => {
    const k = merchantKey(it.memo || '');
    if (k.length >= 2) {
      for (const f of keys) if (k === f || (f.length >= 3 && k.includes(f)) || (k.length >= 3 && f.includes(k))) return true;
    }
    const a = Number(it.amount) || 0;
    return byCatAmt.some((f) => f.cat === it.category && f.amt > 0 && Math.abs(a - f.amt) <= f.amt * 0.03);
  };
}

/** 이 지출이 생활비 추정에 들어가는가 */
export function isVariable(it: LedgerItem, isFixed: (it: LedgerItem) => boolean) {
  return it.type === 'expense' && !NON_SPENDING.has(it.category) && !isFixed(it);
}

export function buildSpendModel(
  ledger: LedgerData,
  entries: Entry[],
  cards: Card[],
  today: Date,
  opts: { lookback?: number; cardData?: Record<string, Record<string, number>> } = {},
): SpendModel {
  // 올린 내역 1년치를 다 본다: 수준은 최근 6개월로, 흔들림과 추세는 1년으로
  const lookback = opts.lookback ?? 365;
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const end = new Date(t0.getTime() - DAY); // 어제까지 (오늘은 아직 진행 중)
  const empty: SpendModel = { ok: false, days: 0, months: 0, daily: 0, weekday: [1, 1, 1, 1, 1, 1, 1], cardMonthly: {}, cardBill: {}, pool: [[], [], [], [], [], [], []], levelPool: [], billPool: {} };

  const credit = new Set(cards.filter((c) => c.type !== 'debit').map((c) => c.id));
  const isFixed = fixedMatcher(entries);

  // 기록이 시작된 날부터 센다 (기록 전 날을 0원으로 치면 생활비가 줄어 보인다)
  const minKey = key(new Date(end.getTime() - (lookback - 1) * DAY));
  const endKey = key(end);
  let firstKey: string | null = null;
  for (const [dk, items] of Object.entries(ledger || {})) {
    if (dk < minKey || dk > endKey || !items?.some((i) => i.type === 'expense')) continue;
    if (!firstKey || dk < firstKey) firstKey = dk;
  }
  if (!firstKey) return empty;
  const [fy, fm, fd] = firstKey.split('-').map(Number);
  const start = new Date(fy, fm - 1, fd);
  const days = Math.round((end.getTime() - start.getTime()) / DAY) + 1;
  if (days < 28) return { ...empty, days };

  // 1년에 한두 번 나가는 큰 지출 (보험료, 세금, 가전 등): 하루 생활비 흐름과 따로 센다.
  // 먼저 기간 전체의 하루 평균을 보고 그 6배(최소 20만원) 넘는 한 건을 '큰 지출'로 본다.
  let rawSum = 0;
  for (const [dk, items] of Object.entries(ledger || {})) {
    if (dk < key(start) || dk > endKey) continue;
    for (const it of items || []) if (isVariable(it, isFixed)) rawSum += Number(it.amount) || 0;
  }
  const bigLine = Math.max(200000, (rawSum / days) * 6);
  const isBig = (it: LedgerItem) => (Number(it.amount) || 0) >= bigLine;

  const byDay: number[] = [];
  const bigDay: number[] = []; // 그날 큰 지출 (시뮬레이션에서 다시 섞어 뽑는다)
  const wdOf: number[] = [];
  const monthTotal = new Map<string, number>();
  const monthBig = new Map<string, number>();
  const monthCard = new Map<string, Map<string, number>>();
  const monthDays = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const dk = key(d);
    const mk = dk.slice(0, 7);
    monthDays.set(mk, (monthDays.get(mk) || 0) + 1);
    let sum = 0;
    let big = 0;
    for (const it of ledger[dk] || []) {
      if (!isVariable(it, isFixed)) continue;
      if (isBig(it)) { big += Number(it.amount) || 0; continue; }
      const amt = Number(it.amount) || 0;
      sum += amt;
      if (it.cardId && credit.has(it.cardId)) {
        const m = monthCard.get(mk) || new Map<string, number>();
        m.set(it.cardId, (m.get(it.cardId) || 0) + amt);
        monthCard.set(mk, m);
      }
    }
    byDay.push(sum);
    bigDay.push(big);
    monthBig.set(mk, (monthBig.get(mk) || 0) + big);
    wdOf.push(d.getDay());
    monthTotal.set(mk, (monthTotal.get(mk) || 0) + sum);
  }

  // 수준: 다 채운 달이 2개 이상이면 월 합계의 중앙값 (큰 한 번의 지출에 덜 흔들린다)
  const fullMonths = [...monthDays].filter(([mk, n]) => {
    const [y, m] = mk.split('-').map(Number);
    return n === new Date(y, m, 0).getDate();
  }).map(([mk]) => mk);
  const meanDaily = byDay.reduce((s, v) => s + v, 0) / days;
  let daily = meanDaily;
  let levelPool: number[] = [];
  let levelSigma = 0;
  if (fullMonths.length >= 2) {
    const perDay = fullMonths.map((mk) => (monthTotal.get(mk) || 0) / (monthDays.get(mk) || 1));
    const med = median(perDay.slice(-6));
    daily = med;
    if (med > 0) levelPool = perDay.map((v) => v / med);
    // 실제로 앞을 맞혀 본 오차로 흔들림을 잡는다: 각 달을 그 전 달들의 중앙값으로 예측했을 때의 비율.
    // 같은 달을 자기 자신과 비교하면 퍼짐이 작게 나와 (특히 꾸준히 늘거나 계절을 타면) 범위가 너무 좁았다.
    // 흔들림은 큰 지출까지 넣은 달 합계로 본다 (큰 지출이 낀 달도 범위 안에 들어오게)
    const allPerDay = fullMonths.map((mk) => ((monthTotal.get(mk) || 0) + (monthBig.get(mk) || 0)) / (monthDays.get(mk) || 1));
    const ahead: number[] = [];
    for (let j = 1; j < allPerDay.length; j++) {
      const p = median(allPerDay.slice(0, j));
      if (p > 0) ahead.push(allPerDay[j] / p);
    }
    // 몇 개 안 되는 비율을 그대로 뽑으면 들쭉날쭉하니, 로그 오차의 제곱평균으로 매끄러운 로그정규 폭을 만든다.
    // (치우침까지 폭에 넣고, 표본이 적은 만큼 √(1+1/k)로 넓힌다)
    if (ahead.length >= 2) {
      const ms = ahead.reduce((s2, r) => s2 + Math.log(r) ** 2, 0) / ahead.length;
      levelSigma = Math.min(0.8, Math.sqrt(ms * (1 + 1 / ahead.length)));
    }
  }

  // 최근 수준 변화: 최근 6주가 그 전과 뚜렷이 다르면 (이사, 이직, 생활 변화) 최근 쪽으로 옮긴다.
  // 한 번 크게 쓴 날에 흔들리지 않게 상위 5%를 잘라 비교하고, 웰치 t가 충분히 클 때만 움직인다.
  const R = 42;
  let shift = 0, shiftSe = 0;
  if (days >= R + 28) {
    const cap = quantile([...byDay].sort((x, y) => x - y), 0.95);
    const clip = byDay.map((v) => Math.min(v, cap));
    const rec = clip.slice(-R), old = clip.slice(0, -R);
    const mv = (xs: number[]) => {
      const m = xs.reduce((s2, v) => s2 + v, 0) / xs.length;
      return { m, v: xs.reduce((s2, x) => s2 + (x - m) ** 2, 0) / Math.max(1, xs.length - 1) };
    };
    const a = mv(rec), b = mv(old);
    const t = (a.m - b.m) / Math.sqrt(a.v / rec.length + b.v / old.length || 1);
    if (Math.abs(t) >= 3 && b.m > 0) {
      // 잘라낸 평균의 비율만큼 수준을 옮긴다 (큰 지출이 섞인 원래 수준은 그대로 둔다)
      const ratio = a.m / b.m;
      shift = ratio - 1;
      daily *= ratio;
      // 6주로 잡은 새 수준도 확실하지 않다: 로그 비율의 표준오차(델타법)만큼 폭을 더 넓힌다
      shiftSe = Math.sqrt(a.v / (rec.length * a.m ** 2) + b.v / (old.length * b.m ** 2));
    }
  }

  if (shiftSe) levelSigma = Math.min(0.8, Math.sqrt(levelSigma ** 2 + shiftSe ** 2));

  // 서서히 늘거나 주는 추세: 달마다 수준의 로그 기울기를 테일-센(쌍별 기울기의 중앙값)으로 잡는다.
  // 석 달짜리 무작위 값도 셋 중 하나는 한 방향으로 줄 서기 때문에, 4개월 이상에서
  // 켄달 순위검정의 정확한 p값이 0.1 아래일 때만 다음 달로 감쇠(0.6)해 늘린다.
  // 계단처럼 한 번에 바뀐 경우는 위 수준 변화가 이미 맡으니 겹쳐 쓰지 않는다.
  let trend = 0;
  if (!shift && fullMonths.length >= 4 && daily > 0) {
    const lv = fullMonths.map((mk) => Math.log(Math.max(1, (monthTotal.get(mk) || 0) / (monthDays.get(mk) || 1))));
    const k = lv.length;
    const slopes: number[] = [];
    let inv = 0, up = 0;
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) {
      const sl = (lv[j] - lv[i]) / (j - i);
      slopes.push(sl);
      if (sl > 0) up++; else if (sl < 0) inv++;
    }
    if (kendallP(k, Math.min(inv, up)) <= 0.1) {
      const b = median(slopes);
      // 중앙값은 가운데 달 수준이니, 다음 달까지 (k-1)/2+1 달을 감쇠 0.6으로 늘린다
      const t = Math.max(-0.4, Math.min(0.6, Math.exp(b * ((k - 1) / 2 + 1) * 0.6) - 1));
      // 3%도 안 되는 움직임은 순서만 맞았을 뿐 의미가 없다
      if (Math.abs(t) >= 0.03) { trend = t; daily *= 1 + t; }
    }
  }

  // 요일 비중: 관측이 적은 요일은 평균(1) 쪽으로 당긴다
  const wdSum = Array(7).fill(0), wdN = Array(7).fill(0);
  const pool: number[][] = [[], [], [], [], [], [], []];
  // 요일 비중은 평소 지출로, 뽑기 주머니는 큰 지출까지 넣은 실제 하루로 (가끔 크게 나가는 날도 그대로 나오게)
  // 뽑기 주머니는 최근 반년 (요즘 쓰는 모습에 가깝게)
  byDay.forEach((v, i) => { wdSum[wdOf[i]] += v; wdN[wdOf[i]]++; if (i >= days - 183) pool[wdOf[i]].push(v + bigDay[i]); });
  const K = 4;
  let weekday = wdSum.map((s, i) => {
    const raw = meanDaily > 0 && wdN[i] ? s / wdN[i] / meanDaily : 1;
    return (raw * wdN[i] + K) / (wdN[i] + K);
  });
  const wAvg = weekday.reduce((s, v) => s + v, 0) / 7;
  weekday = weekday.map((w) => w / wAvg);

  // 큰 지출은 최근 1년(기록이 그보다 짧으면 그 기간, 최소 90일)에 나간 총액을 하루로 나눠 더한다
  let lumpy = 0;
  {
    const yFrom = new Date(end.getTime() - 364 * DAY);
    let first: string | null = null, total = 0, n = 0;
    for (const [dk, items] of Object.entries(ledger || {})) {
      if (dk < key(yFrom) || dk > endKey) continue;
      for (const it of items || []) {
        if (it.type !== 'expense') continue;
        if (!first || dk < first) first = dk;
        if (isVariable(it, isFixed) && isBig(it)) { total += Number(it.amount) || 0; n++; }
      }
    }
    if (first && total > 0) {
      const span = Math.round((end.getTime() - new Date(+first.slice(0, 4), +first.slice(5, 7) - 1, +first.slice(8, 10)).getTime()) / DAY) + 1;
      // 한두 번 본 것만으로 앞으로도 똑같이 나간다고 보긴 이르다: n/(n+1)로 줄인다 (한 번이면 절반)
      if (span >= 90) lumpy = (total / span) * (n / (n + 1));
    }
  }
  daily += lumpy;

  // 신용카드: 가계부에 적힌 사용액 (생활비 안에서 카드가 차지하는 몫)
  const cardMonthly: Record<string, number> = {};
  const cardBill: Record<string, number> = {};
  const billPool: Record<string, number[]> = {};
  for (const id of credit) {
    const full = fullMonths.map((mk) => monthCard.get(mk)?.get(id) || 0);
    let total = 0;
    for (const m of monthCard.values()) total += m.get(id) || 0;
    const est = full.length >= 1 ? median(full) : (total / days) * AVG_MONTH;
    if (est > 0) { cardMonthly[id] = Math.round(est); continue; }
    // 가계부엔 안 적고 카드값만 넣는 카드: 직접 넣은 값의 중앙값
    if (!opts.cardData) continue;
    const typed: number[] = [];
    const ty = today.getFullYear(), tm = today.getMonth();
    for (let i = 1; i <= 6; i++) {
      const d = new Date(ty, tm - i, 1);
      const v = Number(opts.cardData[`${d.getFullYear()}${pad(d.getMonth() + 1)}`]?.[id]) || 0;
      if (v > 0) typed.push(v);
    }
    if (typed.length) { cardBill[id] = Math.round(median(typed)); billPool[id] = typed; }
  }

  // 은행 내역에 찍힌 카드값 (현대카드 결제 등): 가계부엔 '이체'로 들어와 생활비에서 빠지므로
  // 따로 모아 매달 결제일에 나갈 돈으로 넣는다. 고정 항목이나 카드 관리에서 이미 다루면 건너뛴다.
  const billStreams: BillStream[] = [];
  {
    const yFrom = key(new Date(t0.getTime() - 364 * DAY));
    const todayKey = key(t0);
    const groups = new Map<string, { dk: string; amt: number }[]>();
    for (const [dk, items] of Object.entries(ledger || {})) {
      if (dk < yFrom || dk > todayKey) continue;
      for (const it of items || []) {
        if (it.type !== 'expense') continue;
        const issuer = cardPaymentIssuer(it);
        if (!issuer) continue;
        if (!groups.has(issuer)) groups.set(issuer, []);
        groups.get(issuer)!.push({ dk, amt: Number(it.amount) || 0 });
      }
    }
    for (const [issuer, list] of groups) {
      const byMonth = new Map<string, number>();
      for (const x of list) byMonth.set(x.dk.slice(0, 7), (byMonth.get(x.dk.slice(0, 7)) || 0) + x.amt);
      if (byMonth.size < 2) continue;
      const lastDk = list.reduce((a, b) => (b.dk > a ? b.dk : a), '');
      const age = (t0.getTime() - new Date(+lastDk.slice(0, 4), +lastDk.slice(5, 7) - 1, +lastDk.slice(8, 10)).getTime()) / DAY;
      if (age > 45) continue; // 끊긴 카드
      const months = [...byMonth.keys()].sort().slice(-6);
      const amounts = months.map((m) => byMonth.get(m) || 0);
      const amount = Math.round(median(amounts));
      // 가장 흔한 결제일 (±2일 묶음)
      const ds = list.map((x) => +x.dk.slice(8, 10));
      const day = ds.slice().sort((a, b) => ds.filter((x) => Math.abs(x - b) <= 2).length - ds.filter((x) => Math.abs(x - a) <= 2).length)[0];
      const ik = merchantKey(issuer);
      const coveredByEntry = entries.some((e) => e.type === 'expense' && e.repeat === '매월' &&
        (e.category === '카드' || /카드/.test(e.name || '')) &&
        (merchantKey(e.name || '').includes(ik.replace('카드', '')) || Math.abs((Number(e.amount) || 0) - amount) <= amount * 0.35));
      const coveredByCard = cards.some((c) => c.type !== 'debit' && ik.includes(merchantKey(c.name || '').replace('카드', '') || '#') &&
        ((cardBill[c.id] || 0) > 0 || (cardMonthly[c.id] || 0) > 0));
      if (coveredByEntry || coveredByCard) continue;
      const id = `bill:${issuer}`;
      cardBill[id] = amount;
      billPool[id] = amounts;
      billStreams.push({ id, name: issuer, day, amount, lastPaid: lastDk });
    }
  }

  return {
    billStreams,
    lumpy,
    ok: daily > 0 || Object.keys(cardBill).length > 0,
    days,
    months: Math.max(1, Math.round(days / AVG_MONTH)),
    daily,
    weekday,
    cardMonthly,
    cardBill,
    pool,
    levelPool,
    billPool,
    shift,
    trend,
    levelSigma,
  };
}

/**
 * 켄달 순위검정의 정확한 양쪽 p값: 무작위 순서 k개에서 뒤집힌 쌍이 inv개 이하로 나올 확률 × 2.
 * (마호니안 수로 뒤집힌 쌍 개수의 분포를 센다)
 */
export function kendallP(k: number, inv: number): number {
  let dist = [1];
  for (let n = 2; n <= k; n++) {
    const next = Array(dist.length + n - 1).fill(0);
    for (let i = 0; i < dist.length; i++) for (let j = 0; j < n; j++) next[i + j] += dist[i];
    dist = next;
  }
  const total = dist.reduce((a, b) => a + b, 0);
  let tail = 0;
  for (let i = 0; i <= inv && i < dist.length; i++) tail += dist[i];
  return Math.min(1, (2 * tail) / total);
}

/** 같은 입력이면 같은 결과가 나오는 난수 (차트가 그릴 때마다 흔들리지 않게) */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimDayInput {
  /** 추정치를 뺀 확정 증감 (수입 - 고정 지출) */
  fixedDelta: number;
  weekday: number;
  /** 이 날 추정 생활비 (0이면 뽑지 않는다) */
  est: number;
  /** 이 날 결제될 카드 예상액 */
  bills: { id: string; amt: number }[];
}

export interface SimResult {
  p10: number[];
  p50: number[];
  p90: number[];
  /** 기간 안에 한 번이라도 기준선 아래로 내려갈 확률 */
  pBelow: number;
  /** 기간 안에 마이너스가 될 확률 */
  pNegative: number;
  runs: number;
  /** 각 시행에서 window 안 가장 낮았던 잔고 (작은 순) */
  mins: number[];
}

/**
 * 몬테카를로: 지난 기록의 하루하루를 같은 요일끼리 다시 뽑고,
 * 달마다의 수준 차이도 한 번씩 뽑아 미래 잔고를 여러 번 굴린다.
 */
export function simulateBalance(
  start: number,
  daysIn: SimDayInput[],
  model: SpendModel,
  line: number,
  opts: {
    runs?: number;
    seed?: number;
    /** 생활비 크기 배율 (하루 써도 되는 돈을 찾을 때) */
    scale?: number;
    /** 확률과 최저 잔고를 볼 앞쪽 날 수 (기본 전체) */
    window?: number;
    /** 경로만 필요 없으면 false (빠르게) */
    paths?: boolean;
  } = {},
): SimResult {
  const runs = opts.runs ?? 400;
  const rand = rng(opts.seed ?? 12345);
  const n = daysIn.length;
  const scale = opts.scale ?? 1;
  const win = Math.min(n, opts.window ?? n);
  const wantPaths = opts.paths !== false;
  const mins: number[] = [];
  const out = new Float64Array(runs * n);
  // 요일별 평균으로 나눠, 뽑은 값의 평균이 모델 기대값과 같아지게 맞춘다
  const poolMean = model.pool.map((p) => (p.length ? p.reduce((s, v) => s + v, 0) / p.length : 0));
  const billMed: Record<string, number> = {};
  for (const [id, p] of Object.entries(model.billPool)) billMed[id] = median(p);
  let below = 0, neg = 0;
  for (let r = 0; r < runs; r++) {
    let level = 1;
    if (model.levelSigma && model.levelSigma > 0) {
      // 박스-뮬러 정규난수, 평균이 1이 되게 -σ²/2로 맞춘다
      const z = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
      level = Math.exp(model.levelSigma * z - model.levelSigma ** 2 / 2);
    } else if (model.levelPool.length >= 3) level = model.levelPool[Math.floor(rand() * model.levelPool.length)];
    let bal = start, hitBelow = false, hitNeg = false, lo = Infinity;
    for (let i = 0; i < n; i++) {
      const d = daysIn[i];
      bal += d.fixedDelta;
      if (d.est > 0) {
        const p = model.pool[d.weekday];
        const pm = poolMean[d.weekday];
        const draw = p.length && pm > 0 ? p[Math.floor(rand() * p.length)] * (d.est / pm) : d.est;
        bal -= draw * level * scale;
      }
      for (const c of d.bills) {
        const p = model.billPool[c.id];
        const pm = billMed[c.id] || 0;
        bal -= p && p.length >= 2 && pm > 0 ? p[Math.floor(rand() * p.length)] * (c.amt / pm) : c.amt;
      }
      out[r * n + i] = bal;
      if (i < win) {
        if (bal < line) hitBelow = true;
        if (bal < 0) hitNeg = true;
        if (bal < lo) lo = bal;
      }
    }
    mins.push(lo);
    if (hitBelow) below++;
    if (hitNeg) neg++;
  }
  const p10: number[] = [], p50: number[] = [], p90: number[] = [];
  const col = new Float64Array(runs);
  for (let i = 0; wantPaths && i < n; i++) {
    for (let r = 0; r < runs; r++) col[r] = out[r * n + i];
    col.sort();
    p10.push(quantile(col, 0.1));
    p50.push(quantile(col, 0.5));
    p90.push(quantile(col, 0.9));
  }
  mins.sort((a, b) => a - b);
  return { p10, p50, p90, pBelow: below / runs, pNegative: neg / runs, runs, mins };
}
