// ════════════════════════════════════════════════════════
// monthSpend.ts — 한 달 지출을 어디에 썼는지 (통계 화면)
//  getMonthCashflow와 같은 기준: 그 달의 고정 지출 + 카드 변동 지출 + 가계부 지출.
//  예전 통계는 고정 지출만 세서, 가계부로 쓴 돈이 카테고리와 TOP 목록에서 빠졌다.
// ════════════════════════════════════════════════════════
import type { Entry, LedgerData } from './types';

export interface SpendLine {
  /** 'L' 가계부 기록, 'F' 고정 지출, 'C' 카드 변동 지출 */
  kind: 'L' | 'F' | 'C';
  name: string;
  category: string;
  amount: number;
  /** 가계부 기록이면 날짜 키, 고정 지출이면 매월 며칠 */
  dk?: string;
  day?: number;
  id?: string;
}

export const CARD_EXTRA_CAT = '카드 대금';

const pad = (n: number) => String(n).padStart(2, '0');

/** 그 달에 돈이 나간 줄 전부 (큰 순서) */
export function monthSpendLines(
  entries: Entry[],
  ledgerData: LedgerData,
  year: number,
  month: number,
  cardData: Record<string, Record<string, number>> = {},
): SpendLine[] {
  const ym = year * 100 + month + 1;
  const prefix = `${year}-${pad(month + 1)}-`;
  const lines: SpendLine[] = [];
  for (const e of entries || []) {
    if (e.type !== 'expense' || e.repeat !== '매월') continue;
    if (e.endMonth && parseInt(e.endMonth, 10) < ym) continue;
    if (!(e.amount > 0)) continue;
    lines.push({ kind: 'F', name: e.name || e.category, category: e.category || '기타', amount: e.amount, day: e.day, id: e.id });
  }
  const cd = cardData?.[String(ym)] || {};
  const card = (cd.hyundai || 0) + (cd.kookmin || 0);
  if (card > 0) lines.push({ kind: 'C', name: CARD_EXTRA_CAT, category: CARD_EXTRA_CAT, amount: card });
  for (const [dk, items] of Object.entries(ledgerData || {})) {
    if (!dk.startsWith(prefix)) continue;
    for (const it of items || []) {
      if (it.type !== 'expense' || !(it.amount > 0)) continue;
      lines.push({ kind: 'L', name: it.memo?.trim() || it.category || '기타', category: it.category || '기타', amount: it.amount, dk, id: it.id });
    }
  }
  return lines.sort((a, b) => b.amount - a.amount);
}

/** 카테고리별 합계, 큰 순서. 합계는 줄 합과 같다 */
export function monthCategoryTotals(lines: SpendLine[]): { cats: [string, number][]; total: number } {
  const m = new Map<string, number>();
  for (const l of lines) m.set(l.category, (m.get(l.category) || 0) + l.amount);
  const cats = [...m.entries()].sort((a, b) => b[1] - a[1]);
  return { cats, total: cats.reduce((s, [, v]) => s + v, 0) };
}
