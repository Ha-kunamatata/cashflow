// ════════════════════════════════════════════════════════
// assets.ts — 자산 관리 헬퍼
// ════════════════════════════════════════════════════════
import type { Asset, Entry } from './types';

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
