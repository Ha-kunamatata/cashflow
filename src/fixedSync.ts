// ════════════════════════════════════════════════════════
// fixedSync.ts — 고정 항목을 실제 기록(가계부)과 맞춰 본다 (순수 함수)
//  1) 등록된 고정 항목이 매달 실제로 얼마에, 며칠에 들어오고 나갔는지 짝을 찾는다
//  2) 금액이나 날짜가 바뀌었으면 고치자고, 안 보이면 끝났는지 묻는다
//  3) 아직 등록 안 된 반복 수입과 지출을 찾는다
//  4) 이번 달 이미 들어온(나간) 항목은 예측에서 다시 세지 않게 알려준다
// ════════════════════════════════════════════════════════
import type { Card, Entry, EntryType, LedgerData, LedgerItem } from './types';
import { merchantKey, entryCategoryFor } from './bankImport';
import { looksLikeSubscription } from './subscriptions';

const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DAY = 86400000;
const parse = (dk: string) => { const [y, m, d] = dk.split('-').map(Number); return new Date(y, m - 1, d); };
const daysIn = (y: number, m0: number) => new Date(y, m0 + 1, 0).getDate();

/** 그 달에 실제로 오는 날 (31일 항목은 30일까지인 달엔 30일) */
export function effectiveDay(day: number, y: number, m0: number) {
  return Math.min(Math.max(1, day || 1), daysIn(y, m0));
}

/** 두 날짜(일)의 거리. 말일 근처는 달을 넘겨 본다 (31일과 1일은 1일 차이) */
export function dayDist(a: number, b: number) {
  const d = Math.abs(a - b);
  return Math.min(d, 31 - d);
}

export interface Occ { dk: string; month: string; day: number; amount: number; item: LedgerItem }

interface Flat { dk: string; it: LedgerItem; key: string; amount: number; day: number }

function flatten(ledger: LedgerData, from: string, to: string): Flat[] {
  const out: Flat[] = [];
  for (const [dk, items] of Object.entries(ledger || {})) {
    if (dk < from || dk > to) continue;
    for (const it of items || []) {
      const amount = Number(it.amount) || 0;
      if (amount <= 0) continue;
      out.push({ dk, it, key: merchantKey(it.memo || '') || merchantKey(it.category || ''), amount, day: +dk.slice(8, 10) });
    }
  }
  return out.sort((a, b) => (a.dk < b.dk ? -1 : a.dk > b.dk ? 1 : 0));
}

function nameMatch(a: string, b: string) {
  if (a.length < 2 || b.length < 2) return false;
  return a === b || (a.length >= 3 && b.includes(a)) || (b.length >= 3 && a.includes(b));
}

/** 고정 항목 카테고리와 가계부 카테고리가 같은 종류인지 */
function catFits(e: Entry, it: LedgerItem) {
  if (e.type === 'income') return e.category === '월급' ? it.category === '월급' : true;
  return entryCategoryFor(it.category, 'expense') === e.category || e.category === '기타지출';
}

/**
 * 고정 항목마다 달별로 가장 그럴듯한 실제 기록 하나를 짝짓는다.
 * 이름이 맞으면 금액이 꽤 달라도 (수입 ±40%, 지출 ±50%) 같은 것으로 보고,
 * 이름이 안 맞으면 수입은 ±30%와 ±5일, 지출은 ±8%와 ±3일 안에서 카테고리까지 맞아야 짝으로 본다.
 * 한 기록은 한 항목에만 쓴다 (큰 항목부터).
 */
export function matchEntries(ledger: LedgerData, entries: Entry[], today: Date, months = 12): Map<string, Occ[]> {
  const from = key(new Date(today.getFullYear(), today.getMonth() - (months - 1), 1));
  const flat = flatten(ledger, from, key(today));
  const used = new Set<LedgerItem>();
  const out = new Map<string, Occ[]>();
  const monthly = entries.filter((e) => e.repeat === '매월' && (Number(e.amount) || 0) > 0)
    .sort((a, b) => b.amount - a.amount);
  for (const e of monthly) {
    const ek = merchantKey(e.name || '');
    const occ: Occ[] = [];
    for (let k = months - 1; k >= 0; k--) {
      const y = today.getFullYear(), m0 = today.getMonth() - k;
      const ym = new Date(y, m0, 1);
      const mk = `${ym.getFullYear()}-${pad(ym.getMonth() + 1)}`;
      const due = effectiveDay(Number(e.day) || 1, ym.getFullYear(), ym.getMonth());
      let best: Flat | null = null, bestScore = Infinity;
      for (const f of flat) {
        if (f.it.type !== e.type || used.has(f.it)) continue;
        // 달 경계 근처(1일 월급이 전달 말일에 들어오는 경우)도 그 달 몫으로 본다
        const dueDate = new Date(ym.getFullYear(), ym.getMonth(), due);
        const gap = Math.round((parse(f.dk).getTime() - dueDate.getTime()) / DAY);
        if (Math.abs(gap) > 10) continue;
        const rel = Math.abs(f.amount - e.amount) / Math.max(e.amount, 1);
        const byName = nameMatch(ek, f.key);
        let ok: boolean;
        if (byName) ok = rel <= (e.type === 'income' ? 0.4 : 0.5);
        else if (e.type === 'income') ok = rel <= 0.3 && Math.abs(gap) <= 5 && catFits(e, f.it);
        else ok = rel <= 0.08 && Math.abs(gap) <= 3 && catFits(e, f.it) && !f.it.cardId;
        if (!ok) continue;
        const score = (byName ? 0 : 1) + rel + Math.abs(gap) / 30;
        if (score < bestScore) { bestScore = score; best = f; }
      }
      if (best) {
        used.add(best.it);
        occ.push({ dk: best.dk, month: mk, day: best.day, amount: best.amount, item: best.it });
      }
    }
    out.set(e.id, occ);
  }
  return out;
}

// ───────────────────────── 고칠 것 제안 ─────────────────────────

export interface UpdateTip {
  kind: 'update';
  id: string;
  entryId: string;
  name: string;
  type: EntryType;
  from: { amount: number; day: number };
  to: { amount: number; day: number };
  /** 근거가 된 실제 기록 (최근 것부터) */
  basis: { dk: string; amount: number }[];
}

export interface EndTip {
  kind: 'end';
  id: string;
  entryId: string;
  name: string;
  type: EntryType;
  amount: number;
  lastSeen: string;
  /** 이 달까지만 (YYYYMM) */
  endMonth: string;
}

/**
 * 실제 기록과 어긋난 고정 항목.
 *  금액: 수입은 최근 한 번, 지출은 최근 두 번이 같은 방향으로 2%(최소 1,000원) 넘게 다르고 서로는 5% 안이면
 *  날짜: 최근 두 번이 같은 날 근처(±2일)인데 등록한 날과 3일 넘게 다르면
 *  끝남: 1년 안에 두 번 넘게 보였는데 마지막이 50일도 더 전이고, 그사이에도 가계부를 쓰고 있으면
 */
export function reviewEntries(ledger: LedgerData, entries: Entry[], today: Date): (UpdateTip | EndTip)[] {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const matches = matchEntries(ledger, entries, t0);
  // 최근 30일에 가계부를 쓰고 있는지 (안 쓰면 '안 보인다'가 근거가 안 된다)
  const recentFrom = key(new Date(t0.getTime() - 30 * DAY));
  const active = Object.entries(ledger || {}).some(([dk, items]) => dk >= recentFrom && items?.length);
  const out: (UpdateTip | EndTip)[] = [];
  for (const e of entries) {
    const occ = matches.get(e.id);
    if (!occ || !occ.length) continue;
    const last = occ[occ.length - 1];
    const ageDays = Math.round((t0.getTime() - parse(last.dk).getTime()) / DAY);

    if (ageDays > 50) {
      if (occ.length >= 2 && active && e.category !== '할부' && !e.endMonth) {
        out.push({
          kind: 'end', id: `end:${e.id}`, entryId: e.id, name: e.name, type: e.type, amount: e.amount,
          lastSeen: last.dk, endMonth: last.month.replace('-', ''),
        });
      }
      continue;
    }

    const need = e.type === 'income' ? 1 : 2;
    const recent = occ.slice(-need);
    let amount = e.amount;
    if (recent.length === need) {
      const tol = Math.max(1000, e.amount * 0.02);
      const diffs = recent.map((o) => o.amount - e.amount);
      const sameDir = diffs.every((d) => d > tol) || diffs.every((d) => d < -tol);
      const close = recent.every((o) => Math.abs(o.amount - last.amount) <= last.amount * 0.05);
      if (sameDir && close) amount = last.amount;
    }
    let day = Number(e.day) || 1;
    const lastTwo = occ.slice(-2);
    if (lastTwo.length === 2 && dayDist(lastTwo[0].day, lastTwo[1].day) <= 2) {
      const typical = Math.max(lastTwo[0].day, lastTwo[1].day);
      if (dayDist(typical, day) >= 3) day = typical;
    }
    if (amount !== e.amount || day !== (Number(e.day) || 1)) {
      out.push({
        kind: 'update', id: `upd:${e.id}:${amount}:${day}`, entryId: e.id, name: e.name, type: e.type,
        from: { amount: e.amount, day: Number(e.day) || 1 }, to: { amount, day },
        basis: occ.slice(-3).reverse().map((o) => ({ dk: o.dk, amount: o.amount })),
      });
    }
  }
  // 수입 먼저, 금액 차이가 큰 것부터
  const weight = (t: UpdateTip | EndTip) => (t.type === 'income' ? 1e12 : 0) + (t.kind === 'update' ? Math.abs(t.to.amount - t.from.amount) : t.amount);
  return out.sort((a, b) => weight(b) - weight(a));
}

// ───────────────────────── 새 반복 항목 ─────────────────────────

export interface NewTip {
  kind: 'new';
  id: string;
  type: EntryType;
  name: string;
  category: string;
  amount: number;
  day: number;
  months: number;
  lastSeen: string;
  confidence: 'high' | 'medium';
  /** 달마다 금액 (오래된 것부터) */
  history: { month: string; amount: number }[];
}

/**
 * 고정 항목으로 등록하지 않은 반복 수입과 지출.
 *  최근 1년 안에서 두 달 이상, 달마다 한 번쯤(한 달에 1.5번 이하), 비슷한 날(±5일, 말일 넘김 포함), 비슷한 금액
 *  (지출 ±15%, 수입 ±25%, 최소 1,000원), 마지막이 최근 45일 안 (끝난 건 빼고)
 *  신용카드로 긁은 것과 구독(따로 관리)은 뺀다
 */
export function findNewRecurring(ledger: LedgerData, entries: Entry[], today: Date, cards: Card[] = []): NewTip[] {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // 올린 내역 1년치를 모두 본다
  const from = key(new Date(t0.getFullYear(), t0.getMonth() - 11, 1));
  const credit = new Set(cards.filter((c) => c.type !== 'debit').map((c) => c.id));
  const matched = new Set<LedgerItem>();
  for (const occ of matchEntries(ledger, entries, t0).values()) for (const o of occ) matched.add(o.item);

  const groups = new Map<string, Flat[]>();
  for (const f of flatten(ledger, from, key(t0))) {
    if (matched.has(f.it) || (f.it.cardId && credit.has(f.it.cardId))) continue;
    if (f.key.length < 2 || f.it.category === '저축') continue;
    const g = `${f.it.type}:${f.key}`;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(f);
  }

  const out: NewTip[] = [];
  for (const [g, list] of groups) {
    const months = new Set(list.map((f) => f.dk.slice(0, 7)));
    if (months.size < 2 || list.length > months.size * 1.5) continue;
    const type = list[0].it.type;
    if (type === 'expense' && looksLikeSubscription(list[list.length - 1].it.memo || '', list[list.length - 1].it.category)) continue;
    // 금액은 최근 6번으로 본다 (1년 사이 요금이 바뀐 건 괜찮다)
    const sorted = list.slice(-6).map((f) => f.amount).sort((a, b) => a - b);
    const med = sorted[sorted.length >> 1];
    const tol = Math.max(1000, med * (type === 'income' ? 0.25 : 0.15));
    if (sorted.some((a) => Math.abs(a - med) > tol)) continue;
    // 날짜: 가장 흔한 날 기준 ±5일 (말일과 초순은 이어서 본다)
    const days = list.slice(-6).map((f) => f.day);
    const anchor = days.slice().sort((a, b) => days.filter((x) => dayDist(x, b) <= 2).length - days.filter((x) => dayDist(x, a) <= 2).length)[0];
    if (days.some((d) => dayDist(d, anchor) > 5)) continue;
    const last = list[list.length - 1];
    const age = Math.round((t0.getTime() - parse(last.dk).getTime()) / DAY);
    if (age > 45) continue;
    // 이미 이름이나 금액, 날짜로 등록된 것과 겹치면 뺀다
    const dup = entries.some((e) => e.repeat === '매월' && e.type === type &&
      (nameMatch(merchantKey(e.name || ''), last.key) || (Math.abs(e.amount - med) <= med * 0.05 && dayDist(Number(e.day) || 1, anchor) <= 3)));
    if (dup) continue;
    const byMonth = new Map<string, number>();
    for (const f of list) byMonth.set(f.dk.slice(0, 7), (byMonth.get(f.dk.slice(0, 7)) || 0) + f.amount);
    const recent3 = list.slice(-3).map((f) => f.amount).sort((a, b) => a - b);
    out.push({
      kind: 'new', id: `new:${g}`, type,
      name: (last.it.memo || last.it.category || '').trim().slice(0, 20),
      category: entryCategoryFor(last.it.category, type),
      amount: Math.round(recent3[recent3.length >> 1]),
      day: anchor,
      months: months.size,
      lastSeen: last.dk,
      confidence: months.size >= 3 ? 'high' : 'medium',
      history: [...byMonth].map(([month, amount]) => ({ month, amount })),
    });
  }
  return out.sort((a, b) =>
    (a.confidence === b.confidence ? 0 : a.confidence === 'high' ? -1 : 1) ||
    (a.type === b.type ? 0 : a.type === 'income' ? -1 : 1) ||
    b.amount - a.amount).slice(0, 8);
}

// ───────────────────────── 예측에서 빼기 ─────────────────────────

/**
 * 이번 달 몫이 벌써 들어오거나 나간 고정 항목 (예정일보다 일찍 기록됨).
 * 가계부 기록은 이미 잔고에 들어가 있으니, 예측이 예정일에 또 더하면 두 번 센다.
 * 돌려주는 값: 항목 id → 이번 달 이미 처리된 YYYYMM
 */
export function settledThisMonth(ledger: LedgerData, entries: Entry[], today: Date): Set<string> {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const mk = `${t0.getFullYear()}-${pad(t0.getMonth() + 1)}`;
  const out = new Set<string>();
  const matches = matchEntries(ledger, entries, t0, 2);
  for (const e of entries) {
    if (e.repeat !== '매월') continue;
    const due = effectiveDay(Number(e.day) || 1, t0.getFullYear(), t0.getMonth());
    if (due < t0.getDate()) continue; // 이미 지난 예정일은 예측에 안 나온다
    const occ = matches.get(e.id) || [];
    if (occ.some((o) => o.month === mk && o.dk <= key(t0))) out.add(e.id);
  }
  return out;
}

/** 이 고정 항목이 다음에 오는 날 (이번 달 몫이 이미 처리됐으면 다음 달) */
export function nextDue(e: Entry, today: Date, settled = false): Date {
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const dThis = new Date(t0.getFullYear(), t0.getMonth(), effectiveDay(Number(e.day) || 1, t0.getFullYear(), t0.getMonth()));
  if (dThis >= t0 && !settled) return dThis;
  const y = t0.getFullYear(), m0 = t0.getMonth() + 1;
  return new Date(y, m0, effectiveDay(Number(e.day) || 1, y, m0));
}
