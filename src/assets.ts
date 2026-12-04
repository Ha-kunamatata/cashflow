// ════════════════════════════════════════════════════════
// assets.ts — 자산 관리 헬퍼
// ════════════════════════════════════════════════════════
import type { Asset, Entry } from './types';
import { totalDebtAt, type Loan } from './loans';

export interface AssetTypeDef {
  icon: string;
  label: string;
}

export const ASSET_TYPES: Readonly<Record<string, AssetTypeDef>> = {
  bank:        { icon: '🏦', label: '은행 통장' },
  savings:     { icon: '💰', label: '적금/예금' },
  investment:  { icon: '📈', label: '주식/ETF' },
  cash:        { icon: '💵', label: '현금' },
  crypto:      { icon: '🪙', label: '가상화폐' },
  real_estate: { icon: '🏠', label: '부동산' },
  other:       { icon: '📦', label: '기타' },
};

export const ASSET_PURPOSES = ['생활비', '비상금', '투자금', '저축', '자유'] as const;

export const PURPOSE_COLORS: Readonly<Record<string, string>> = {
  생활비: 'var(--k1t)',
  비상금: 'var(--k4t)',
  투자금: 'var(--k0t)',
  저축:   'var(--k2t)',
  자유:   'var(--k5t)',
};

export function getTotalAssets(assets: Asset[] | null | undefined): number {
  return (assets || []).reduce((s, a) => s + a.amount, 0);
}

export function getUsableMoney(assets: Asset[] | null | undefined): number {
  return (assets || [])
    .filter((a) => !['비상금', '투자금'].includes(a.purpose))
    .reduce((s, a) => s + a.amount, 0);
}

export function getAssetsByPurpose(assets: Asset[] | null | undefined): Record<string, number> {
  const map: Record<string, number> = {};
  for (const a of assets || []) {
    map[a.purpose] = (map[a.purpose] || 0) + a.amount;
  }
  return map;
}

/** 바로 꺼내 쓸 수 있는 자산 (통장, 예적금, 현금) */
export const LIQUID_TYPES = new Set(['bank', 'savings', 'cash']);

export function liquidAssets(assets: Asset[] | null | undefined): number {
  // 비상금으로 정해 둔 돈은 종류가 '기타'여도 꺼내 쓸 돈으로 본다 (부동산 제외)
  return (assets || []).filter((a) => LIQUID_TYPES.has(a.type) || (a.purpose === '비상금' && a.type !== 'real_estate')).reduce((s, a) => s + (Number(a.amount) || 0), 0);
}

/** 한 달에 꼭 나가는 고정 지출 (매월 + 격주를 한 달로 환산) */
export function monthlyFixedExpense(entries: Entry[] | null | undefined, ym: number): number {
  let s = 0;
  for (const e of entries || []) {
    if (e.type !== 'expense' || (e.endMonth && ym > parseInt(e.endMonth, 10))) continue;
    if (e.repeat === '매월') s += Number(e.amount) || 0;
    else if (e.repeat === '격주') s += ((Number(e.amount) || 0) * 26) / 12;
  }
  return Math.round(s);
}

export interface Runway {
  months: number;
  liquid: number;
  need: number;
  level: 'low' | 'ok' | 'good';
}

/** 비상금 지수: 지금 꺼내 쓸 수 있는 돈으로 수입 없이 몇 달 버티나 (3개월 미만 부족, 6개월 이상 넉넉) */
export function runway(liquid: number, need: number): Runway | null {
  if (!(need > 0)) return null;
  const months = Math.max(0, liquid) / need;
  return { months, liquid, need, level: months < 3 ? 'low' : months < 6 ? 'ok' : 'good' };
}

// ── 순자산 = 자산 − 대출 남은 원금 ────────────────────────
/** 순자산 기록 한 달. debt 가 있으면 total 은 대출을 뺀 순자산. 예전 기록엔 assets, debt 가 없고 total 이 자산 합이다 */
export interface NetWorthPoint {
  ym: number;
  total: number;
  assets?: number;
  debt?: number;
}

/** 마이너스로 적은 자산. 대출 탭에도 같은 빚이 있으면 두 번 빠질 수 있다 */
export function negativeAssets(assets: Asset[] | null | undefined): Asset[] {
  return (assets || []).filter((a) => (Number(a.amount) || 0) < 0);
}

/** 이번 달 기록을 넣거나 바꾼다 (최근 24개월만). 원래 배열은 건드리지 않는다 */
export function upsertNetWorth(history: NetWorthPoint[] | null | undefined, ym: number, assets: number, debt: number): NetWorthPoint[] {
  const point: NetWorthPoint = { ym, total: assets - debt, assets, debt };
  const rest = (history || []).filter((h) => h && h.ym !== ym);
  return [...rest, point].sort((a, b) => a.ym - b.ym).slice(-24);
}

export interface NetWorthShown {
  ym: number;
  net: number;
  /** 대출을 빼기 전 기록이라 그달 대출 잔액을 일정으로 추정해 뺐다 */
  estimated: boolean;
}

/**
 * 화면에 보일 순자산 추이. 대출을 빼기 전 기록(debt 없음)은 그달 말(이번 달이면 오늘)
 * 대출 남은 원금을 일정으로 추정해 뺀다. 그래서 대출을 넣은 달에 그래프가 뚝 떨어지지 않는다.
 */
export function netWorthSeries(history: NetWorthPoint[] | null | undefined, loans: Loan[] | null | undefined, now: Date): NetWorthShown[] {
  return (history || []).filter((h) => h && Number.isFinite(h.ym) && Number.isFinite(h.total)).map((h) => {
    if (typeof h.debt === 'number') return { ym: h.ym, net: h.total, estimated: false };
    const y = Math.floor(h.ym / 100), m = (h.ym % 100) - 1;
    const end = new Date(y, m + 1, 1);
    const at = end.getTime() > now.getTime() ? now : end;
    const debt = totalDebtAt(loans, at);
    return { ym: h.ym, net: h.total - debt, estimated: debt > 0 };
  });
}
