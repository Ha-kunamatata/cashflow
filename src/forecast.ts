// ════════════════════════════════════════════════════════
// forecast.ts — 잔고 예측 계산 로직
// ════════════════════════════════════════════════════════
import { today, addDays, dateKey, yyyymm } from './utils';
import { buildSpendModel, type SpendModel } from './spendModel';
import { effectiveDay, settledThisMonth } from './fixedSync';
import { state, DEFAULT_CARDS } from './state';
import { loanPaymentsBetween, loanStatus, paidThisMonth } from './loans';
import type {
  Card,
  Entry,
  ExtraExpense,
  ForecastDay,
  ForecastEvent,
  WishItemForecastInput,
} from './types';

/** 현재 카드 정의 반환 (커스텀 없으면 기본값) */
export function getCards(): Card[] {
  return state.cards && state.cards.length > 0 ? state.cards : DEFAULT_CARDS;
}

/**
 * N일치 잔고 예측 배열 반환
 * @param extraExpenses 위시리스트 시뮬레이션 등 추가 지출
 */
/** 가계부 기록으로 만든 생활비 모델 (기록이 부족하면 ok=false) */
export function getSpendModel(): SpendModel {
  return buildSpendModel(state.ledgerData || {}, [...(state.entries as Entry[]), ...loanFixedEntries()], getCards(), today(), {
    cardData: state.cardData as Record<string, Record<string, number>>,
  });
}

/**
 * 대출 상환을 고정 지출처럼 보이게 한 가짜 항목 (생활비 추정용).
 * 가계부에 적은 대출 상환이 생활비로 잡혀 예측에서 두 번 빠지지 않게 한다.
 */
function loanFixedEntries(): Entry[] {
  const now = today();
  return (state.loans || []).filter((l) => l.inForecast !== false).map((l) => {
    const st = loanStatus(l, now);
    return { id: `loan:${l.id}`, type: 'expense', category: '대출', name: l.name, amount: st.next?.payment || 0, repeat: '매월', day: l.payDay } as Entry;
  }).filter((e) => e.amount > 0);
}

/** 생활비 추정을 예측에 넣을지 (기본은 넣는다) */
export function estimateOn(): boolean {
  return state.forecastEstimate !== false;
}

export function buildForecast(
  days = 365,
  extraExpenses: ExtraExpense[] = [],
  opts: { estimate?: boolean; model?: SpendModel | null } = {},
): ForecastDay[] {
  const base = today();
  const result: ForecastDay[] = [];
  let running = state.balance;
  const cards = getCards();
  const useEst = opts.estimate ?? estimateOn();
  const model = useEst ? (opts.model ?? getSpendModel()) : null;
  const est = model?.ok ? model : null;
  const curYm = yyyymm(base);
  const monthlyEst = est ? Math.max(1, est.daily * (365.25 / 12)) : 1;

  // 달별, 카드별로 가계부에 적힌 카드 지출 (이미 잔고에서 빠진 돈)
  const ledgerCard = new Map<string, number>();
  for (const [dk, items] of Object.entries(state.ledgerData || {})) {
    for (const it of items || []) {
      if (it.type !== 'expense' || !it.cardId) continue;
      const k = `${dk.slice(0, 4)}${dk.slice(5, 7)}|${it.cardId}`;
      ledgerCard.set(k, (ledgerCard.get(k) || 0) + (Number(it.amount) || 0));
    }
  }

  // 이번 달 몫이 이미 가계부에 들어온 고정 항목 (일찍 들어온 월급 등): 예정일에 또 더하지 않는다
  const settled = settledThisMonth(state.ledgerData || {}, state.entries as Entry[], base);

  // 대출 상환: 상환일(짧은 달은 말일)마다 그달 상환액 (원금균등은 달마다 줄어든다).
  // 같은 대출을 고정 지출로도 넣었다면 대출 화면에서 둘 중 하나만 남기게 한다 (Loan.inForecast).
  const loanMap = new Map<string, ForecastEvent[]>();
  const lastDay = addDays(base, Math.max(0, days - 1));
  for (const loan of state.loans || []) {
    for (const r of loanPaymentsBetween(loan, base, lastDay)) {
      // 이번 달 몫을 상환일 전에 미리 내고 가계부에 적었으면 또 빼지 않는다
      if (yyyymm(r.date) === curYm && paidThisMonth(loan, state.ledgerData || {}, base, r.payment)) continue;
      if (!loanMap.has(r.dk)) loanMap.set(r.dk, []);
      loanMap.get(r.dk)!.push({ name: `${loan.name} 상환`, amt: r.payment, type: 'expense', loanId: loan.id });
    }
  }

  const extraMap: Record<string, ExtraExpense[]> = {};
  for (const ex of extraExpenses) {
    if (!extraMap[ex.date]) extraMap[ex.date] = [];
    extraMap[ex.date].push(ex);
  }

  for (let i = 0; i < days; i++) {
    const d = addDays(base, i);
    const ym = yyyymm(d);
    const dom = d.getDate();
    const dk = dateKey(d);

    let income = 0;
    let expense = 0;
    let estCash = 0;
    const events: ForecastEvent[] = [];

    // ── 수입/지출 항목 ──────────────────────────────────
    for (const e of state.entries as Entry[]) {
      if (e.endMonth && ym > parseInt(e.endMonth, 10)) continue;
      const amt = Number(e.amount || 0);

      // 31일 항목은 30일까지인 달엔 30일에 (2월은 말일에)
      if (e.repeat === '매월' && effectiveDay(Number(e.day), d.getFullYear(), d.getMonth()) === dom) {
        if (ym === curYm && settled.has(e.id)) continue;
        pushEvent(e, amt, events, (v) => {
          if (e.type === 'income') income += v;
          else expense += v;
        });
      } else if (e.repeat === '1회성' && e.date && dateKey(new Date(e.date)) === dk) {
        pushEvent(e, amt, events, (v) => {
          if (e.type === 'income') income += v;
          else expense += v;
        });
      } else if (e.repeat === '격주' && e.date) {
        const diff = Math.round((d.getTime() - new Date(e.date).getTime()) / 86400000);
        if (diff >= 0 && diff % 14 === 0) {
          pushEvent(e, amt, events, (v) => {
            if (e.type === 'income') income += v;
            else expense += v;
          });
        }
      }
    }

    // ── 신용카드 변동분 (커스텀 카드 지원) ────────────────
    // 가계부에 적은 카드 지출은 적는 날 잔고에서 이미 빠졌다. 결제일에는 그걸 뺀 나머지만 나간다.
    const ymStr = String(ym);
    const cd = (state.cardData as Record<string, Record<string, number>>)?.[ymStr] || {};
    let typedShare = 0;

    for (const card of cards) {
      const typed = Number(cd[card.id] || 0);
      const amt = Math.max(0, typed - (ledgerCard.get(`${ymStr}|${card.id}`) || 0));
      if (est && ym > curYm && typed > 0 && est.cardMonthly[card.id]) {
        // 이 달 카드값을 직접 넣었으면, 생활비 추정 중 이 카드 몫은 빼야 두 번 세지 않는다
        typedShare += est.cardMonthly[card.id] / monthlyEst;
      }
      if (effectiveDay(card.payDay, d.getFullYear(), d.getMonth()) !== dom) continue;
      if (amt > 0) {
        expense += amt;
        events.push({ name: card.name + ' 변동지출', amt, type: 'expense', cardId: card.id });
      } else if (est && ym > curYm && !(typed > 0) && est.cardBill[card.id] > 0) {
        // 카드값만 넣어 쓰는 카드: 아직 안 넣은 달은 지난 카드값으로 채운다
        const v = est.cardBill[card.id];
        expense += v;
        events.push({ name: card.name + ' 예상', amt: v, type: 'expense', estimate: true, cardId: card.id });
      }
    }

    // ── 은행 내역에서 찾은 카드값 (현대카드 결제 등) ──────────
    // 이번 달 몫을 이미 냈으면 다음 달부터
    for (const b of est?.billStreams || []) {
      if (effectiveDay(b.day, d.getFullYear(), d.getMonth()) !== dom) continue;
      if (ym === curYm && b.lastPaid.slice(0, 7) === dk.slice(0, 7)) continue;
      if (i === 0) continue; // 오늘 낼 돈은 내면 기록된다
      expense += b.amount;
      events.push({ name: `${b.name}값 예상`, amt: b.amount, type: 'expense', estimate: true, cardId: b.id });
    }

    // ── 대출 상환 ─────────────────────────────────────
    for (const ev of loanMap.get(dk) || []) {
      expense += ev.amt;
      events.push(ev);
    }

    // ── 체크카드(가계부) ───────────────────────────────
    const ck = (state.checkData as Record<string, number>) || {};
    if (ck[dk]) {
      expense += Number(ck[dk]);
      events.push({ name: '체크카드', amt: Number(ck[dk]), type: 'expense' });
    }

    // ── 추가 지출 (위시리스트 시뮬레이션 등) ─────────────
    if (extraMap[dk]) {
      for (const ex of extraMap[dk]) {
        expense += Number(ex.amount);
        events.push({ name: ex.name, amt: Number(ex.amount), type: 'expense', extra: true });
      }
    }

    // ── 생활비 추정 (현금, 체크카드) ── 오늘은 이미 잔고에 반영됐다고 본다
    if (est && i >= 1 && est.daily > 0) {
      estCash = Math.round(est.daily * est.weekday[d.getDay()] * Math.max(0, 1 - typedShare));
      expense += estCash;
    }

    running += income - expense;

    result.push({
      date: d,
      income,
      expense,
      balance: running,
      events,
      est: estCash,
      ym,
      dom,
      dk,
    });
  }

  return result;
}

function pushEvent(
  entry: Entry,
  amt: number,
  events: ForecastEvent[],
  addFn: (v: number) => void,
): void {
  addFn(amt);
  events.push({
    name: entry.name,
    amt,
    type: entry.type,
  });
}

interface WishSimResult {
  safeDate: string | null;
  impactSummary: string;
  canAfford: boolean;
  balanceAfter: number;
}

/** 위시리스트 항목 구매 시뮬레이션 */
export function simulateWishPurchase(item: WishItemForecastInput): WishSimResult {
  const price = Number(item.price || 0);
  if (!price) {
    return { safeDate: null, impactSummary: '금액 없음', canAfford: false, balanceAfter: 0 };
  }

  const targetDk = item.targetDate || null;
  const fc = buildForecast(365);

  const canAffordNow = state.balance >= price;

  let safeDate: string | null = null;
  let balanceAfter = 0;
  for (const day of fc) {
    if (day.balance >= price) {
      safeDate = day.dk;
      balanceAfter = day.balance - price;
      break;
    }
  }

  if (targetDk) {
    const targetDay = fc.find((d) => d.dk === targetDk);
    if (targetDay) {
      const afterBuy = targetDay.balance - price;
      const dangerLine = state.dangerLine || 100000;
      const impact =
        afterBuy < dangerLine
          ? `구매하면 잔고가 위험 기준선(${(dangerLine / 10000).toFixed(0)}만원) 아래로 내려가요`
          : `구매해도 잔고 ${fmt(afterBuy)}이 남아요`;
      return {
        safeDate,
        impactSummary: impact,
        canAfford: targetDay.balance >= price,
        balanceAfter: afterBuy,
      };
    }
  }

  if (!safeDate) {
    return {
      safeDate: null,
      impactSummary: '1년 안에는 잔고가 부족해요',
      canAfford: false,
      balanceAfter: 0,
    };
  }

  const dangerLine = state.dangerLine || 100000;
  const impactSummary =
    balanceAfter < dangerLine
      ? `구매하면 잔고가 위험 기준선 아래로 내려가요 (잔고 ${fmt(balanceAfter)})`
      : `구매해도 잔고 ${fmt(balanceAfter)}이 남아요`;

  return { safeDate, impactSummary, canAfford: canAffordNow, balanceAfter };
}

function fmt(n: number): string {
  if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '만원';
  return n.toLocaleString() + '원';
}
