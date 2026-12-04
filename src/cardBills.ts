// 다가오는 카드 결제: 예측에서 카드값 이벤트만 골라 며칠 남았는지와 그날 잔고를 같이 준다.
import type { ForecastDay } from './types';

export interface CardBill {
  /** 오늘이 0, 내일이 1 */
  daysUntil: number;
  date: Date;
  cardId: string;
  name: string;
  amt: number;
  /** 지난 카드값으로 짐작한 금액 */
  estimate: boolean;
  /** 결제한 날 저녁 잔고 */
  balanceAfter: number;
}

/** "현대" → "현대카드", "현대카드값 예상" → "현대카드" */
export function cardLabel(eventName: string): string {
  const base = eventName.replace(/\s*(변동지출|예상)$/, '').replace(/값$/, '').trim();
  return /카드$/.test(base) ? base : `${base}카드`;
}

export function upcomingCardBills(fc: ForecastDay[], within = 3): CardBill[] {
  const out: CardBill[] = [];
  for (let i = 0; i <= within && i < fc.length; i++) {
    const day = fc[i];
    for (const ev of day.events) {
      if (ev.type !== 'expense' || !ev.cardId || !(ev.amt > 0)) continue;
      out.push({
        daysUntil: i,
        date: day.date,
        cardId: ev.cardId,
        name: cardLabel(ev.name),
        amt: ev.amt,
        estimate: !!ev.estimate,
        balanceAfter: day.balance,
      });
    }
  }
  return out;
}

export function ddayText(n: number): string {
  return n === 0 ? '오늘' : n === 1 ? '내일' : `D-${n}`;
}

export interface BillNote { title: string; body: string }

/** 같은 날 나가는 카드값들을 알림 한 개로 묶는다. bills는 모두 같은 날짜여야 한다. */
export function billNote(bills: CardBill[], dangerLine: number, fmt: (n: number) => string, when = '내일'): BillNote {
  const total = bills.reduce((s, b) => s + b.amt, 0);
  const approx = bills.some((b) => b.estimate) ? '약 ' : '';
  const who = bills.length > 1 ? `${bills[0].name} 외 ${bills.length - 1}장` : bills[0].name;
  const after = Math.min(...bills.map((b) => b.balanceAfter));
  const tail = after < 0
    ? `통장에 ${fmt(-after)} 더 채워 두세요`
    : dangerLine > 0 && after < dangerLine
      ? `빠져나가면 잔고가 ${fmt(after)}로 위험선 아래예요`
      : `빠져나가도 잔고 ${fmt(after)} 남아요`;
  return { title: `${when} ${who} 결제일이에요`, body: `${approx}${fmt(total)} 빠져나가요. ${tail}` };
}

/** 날짜별로 묶기 (예측 순서 유지) */
export function groupByDay(bills: CardBill[]): CardBill[][] {
  const m = new Map<number, CardBill[]>();
  for (const b of bills) {
    const g = m.get(b.daysUntil);
    if (g) g.push(b); else m.set(b.daysUntil, [b]);
  }
  return [...m.values()];
}
