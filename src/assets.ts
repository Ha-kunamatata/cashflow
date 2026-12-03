// ════════════════════════════════════════════════════════
// assets.ts — 자산 관리 헬퍼
// ════════════════════════════════════════════════════════
import type { Asset } from './types';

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
