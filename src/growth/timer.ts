// 공부 타이머 계산 (화면과 떼어 둔 순수 함수)
import type { GrowthData } from './model';

export interface Timer {
  subjectId: string | null;
  /** 지금 구간 시작 (ms), 멈춰 있으면 null */
  startedAt: number | null;
  /** 앞 구간들 합 (ms) */
  acc: number;
  /** 처음 시작한 날과 시각 */
  date: string;
  clock: string;
}

/** 지금까지 잰 시간 (ms). 기기 시계가 뒤로 가도 음수가 되지 않는다 */
export function timerMs(t: Timer | null, now = Date.now()): number {
  if (!t) return 0;
  return Math.max(0, t.acc + (t.startedAt ? Math.max(0, now - t.startedAt) : 0));
}

export function clockText(ms: number): string {
  const s = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${h ? `${h}:` : ''}${p(m)}:${p(x)}`;
}

/** 기기에 저장된 타이머를 읽는다. 깨진 값이면 null */
export function parseTimer(raw: string | null): Timer | null {
  if (!raw) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const started = o.startedAt == null ? null : Number(o.startedAt);
  const acc = Number(o.acc) || 0;
  if (started != null && !(started > 0)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(o.date || ''))) return null;
  return {
    subjectId: typeof o.subjectId === 'string' && o.subjectId ? o.subjectId : null,
    startedAt: started,
    acc: Math.max(0, acc),
    date: String(o.date),
    clock: /^\d{2}:\d{2}$/.test(String(o.clock || '')) ? String(o.clock) : '',
  };
}

/** 타이머 과목 기본값: 가장 최근 공부한 과목 (보관한 과목은 빼고) */
export function lastSubject(g: GrowthData): string | null {
  const live = new Set(g.subjects.filter((s) => !s.archivedOn).map((s) => s.id));
  const days = Object.keys(g.sessions).sort().reverse();
  for (const d of days) {
    const list = g.sessions[d];
    for (let i = list.length - 1; i >= 0; i--) {
      const id = list[i].subjectId;
      if (id && live.has(id)) return id;
    }
  }
  return null;
}

/** 집중 화면: 오늘 공부 + 지금 재는 시간을 하루 목표와 견준다 */
export function focusProgress(todayMin: number, ms: number, goalMin: number): { total: number; left: number; ratio: number } {
  const total = todayMin + Math.floor(Math.max(0, ms) / 60000);
  const goal = Math.max(1, goalMin);
  return { total, left: Math.max(0, goal - total), ratio: Math.min(1, total / goal) };
}
