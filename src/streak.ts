// ════════════════════════════════════════════════════════
// streak.ts — 연속 기록 & 배지 관리
// ════════════════════════════════════════════════════════
import type { LedgerData } from './types';

export interface StreakResult {
  count: number;
  hasToday: boolean;
}

export function computeStreak(ledgerData: LedgerData): StreakResult {
  const today = new Date();
  const pad = n => String(n).padStart(2, '0');
  let count = 0;
  const d = new Date(today);

  const todayKey = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const hasToday = (ledgerData?.[todayKey] || []).length > 0;

  if (!hasToday) d.setDate(d.getDate() - 1); // start from yesterday if today has no entry

  while (true) {
    const dk = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    if ((ledgerData?.[dk] || []).length === 0) break;
    count++;
    d.setDate(d.getDate() - 1);
    if (count > 1000) break; // safety
  }
  return { count, hasToday };
}
