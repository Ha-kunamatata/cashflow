// ════════════════════════════════════════════════════════
// firstRun.ts — 처음 로그인한 사람의 60초 시작 (순수 계산)
//  1) 무엇부터 챙길지 고르기  2) 공간마다 질문 하나  3) 허브에서 첫 발견 보기
//  화면은 firstRunView.ts, 여기는 저장 형식과 판단, 첫 발견 문장만 둔다.
// ════════════════════════════════════════════════════════
import { effectiveDay } from './fixedSync';

export type SpaceKey = 'growth' | 'money' | 'health';
export const SPACES: SpaceKey[] = ['growth', 'money', 'health'];

export interface FirstRunRecord {
  /** 끝냈거나 건너뛰었으면 true. 다시는 띄우지 않는다 */
  done: boolean;
  /** 고른 공간 (고른 순서) */
  spaces?: SpaceKey[];
  /** 월급날 (1~31, 31은 말일) */
  payday?: number;
  /** 끝낸 날 'YYYY-MM-DD' */
  at?: string;
  /** 허브의 첫 발견 카드를 닫았으면 true */
  hideInsight?: boolean;
}

export const firstRunKey = (uid: string) => `jalsalja_firstrun_${uid}`;

export function parseFirstRun(raw: string | null): FirstRunRecord | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o !== 'object') return null;
    const spaces = Array.isArray(o.spaces) ? o.spaces.filter((s): s is SpaceKey => SPACES.includes(s as SpaceKey)) : undefined;
    const payday = Number(o.payday);
    return {
      done: o.done === true,
      ...(spaces ? { spaces: [...new Set(spaces)] } : {}),
      ...(Number.isInteger(payday) && payday >= 1 && payday <= 31 ? { payday } : {}),
      ...(typeof o.at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.at) ? { at: o.at } : {}),
      ...(o.hideInsight === true ? { hideInsight: true } : {}),
    };
  } catch {
    return null;
  }
}

export interface FirstRunCtx {
  demo: boolean;
  record: FirstRunRecord | null;
  /** 시작하기 체크리스트 모드 (클라우드가 비어 있던 새 계정만 'on') */
  onboard: 'on' | 'off' | null;
  hasMoney: boolean;
  hasHealth: boolean;
  hasGrowth: boolean;
}

/** 새 계정이고, 아직 끝내지 않았고, 세 공간 어디에도 기록이 없을 때만 */
export function shouldShowFirstRun(c: FirstRunCtx): boolean {
  if (c.demo || c.record?.done) return false;
  if (c.onboard !== 'on') return false;
  return !c.hasMoney && !c.hasHealth && !c.hasGrowth;
}

/** 허브의 문 순서: 고른 공간을 고른 순서대로 앞에, 나머지는 원래 순서로 */
export function orderSpaces(base: readonly SpaceKey[], chosen: readonly SpaceKey[] | undefined): SpaceKey[] {
  const picked = (chosen || []).filter((s) => base.includes(s));
  return [...new Set([...picked, ...base])];
}

// ───────── 첫 발견 ─────────

export interface Insight { space: SpaceKey; text: string; sub: string }

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const DAY = 864e5;
const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a: Date, b: Date) => Math.round((startOf(b).getTime() - startOf(a).getTime()) / DAY);

/** 다음 월급날 (오늘이 월급날이면 오늘). 말일보다 큰 날은 그달 말일로 */
export function nextPayday(today: Date, payday: number): Date {
  const y = today.getFullYear(), m = today.getMonth();
  const thisMonth = new Date(y, m, effectiveDay(payday, y, m));
  if (startOf(today) <= thisMonth) return thisMonth;
  const ny = m === 11 ? y + 1 : y, nm = (m + 1) % 12;
  return new Date(ny, nm, effectiveDay(payday, ny, nm));
}

export interface MoneyInsightInput {
  balance: number;
  payday: number | null;
  /** 매월 고정 지출 (월급날 전에 나갈 것을 뺀다) */
  fixed: { day: number; amount: number }[];
  today: Date;
}

/** 금: 월급날까지 하루에 쓸 수 있는 돈 */
export function moneyInsight(i: MoneyInsightInput): Insight | null {
  if (!i.payday || !(i.balance > 0)) return null;
  const pay = nextPayday(i.today, i.payday);
  const days = daysBetween(i.today, pay);
  if (days === 0) return { space: 'money', text: '오늘은 월급날이에요', sub: `지금 잔고 ${won(i.balance)}에서 이번 달을 시작해요` };
  // 내일부터 월급날 전날까지 나갈 고정 지출
  let due = 0;
  for (let k = 1; k < days; k++) {
    const d = new Date(i.today.getFullYear(), i.today.getMonth(), i.today.getDate() + k);
    for (const f of i.fixed) if (effectiveDay(f.day, d.getFullYear(), d.getMonth()) === d.getDate()) due += f.amount;
  }
  const free = i.balance - due;
  const perDay = Math.floor(free / days / 100) * 100;
  const subParts = [`${days}일 남았어요`, `잔고 ${won(i.balance)}`];
  if (due > 0) subParts.push(`고정 지출 ${won(due)} 빼고`);
  if (perDay <= 0) return { space: 'money', text: `월급날까지 ${days}일, 잔고가 빠듯해요`, sub: subParts.join(', ') };
  return { space: 'money', text: `월급날까지 하루 ${won(perDay)} 쓸 수 있어요`, sub: subParts.join(', ') };
}

export interface WeightInsightInput {
  current: number | null;
  goal: number | null;
  /** 최근 추세 (주당 kg, 빠지면 음수). 모르면 null */
  perWeek: number | null;
}

const kg = (n: number) => `${Math.round(n * 100) / 100}kg`;

/** 體: 목표까지 남은 무게와 걸릴 주 */
export function weightInsight(i: WeightInsightInput): Insight | null {
  if (i.current == null || i.goal == null || !(i.current > 0) || !(i.goal > 0)) return null;
  const remain = i.goal - i.current;
  const left = Math.abs(remain);
  if (left < 0.05) return { space: 'health', text: '목표 체중이에요', sub: '이제 지키는 게 목표예요' };
  const dir = Math.sign(remain);
  const real = i.perWeek != null && Math.sign(i.perWeek) === dir && Math.abs(i.perWeek) >= 0.05 ? Math.abs(i.perWeek) : null;
  // 추세를 모르면 무리 없는 속도로: 빼기는 주 0.5kg, 늘리기는 주 0.25kg
  const pace = real ?? (dir < 0 ? 0.5 : 0.25);
  const weeks = Math.max(1, Math.ceil(left / pace));
  return real != null
    ? { space: 'health', text: `목표까지 ${kg(left)}, 이 속도면 ${weeks}주`, sub: `요즘 주 ${kg(real)}씩 ${dir < 0 ? '빠지고' : '늘고'} 있어요` }
    : { space: 'health', text: `목표까지 ${kg(left)}, 주 ${kg(pace)}씩이면 ${weeks}주`, sub: '체중을 몇 번 더 적으면 내 속도로 다시 계산해요' };
}

export const fmtMinutes = (m: number): string => {
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return `${r}분`;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
};

/** 智: 하루 목표가 1년이면 얼마인지, 오늘은 얼마나 했는지 */
export function studyInsight(dailyMin: number | null, todayMin: number): Insight | null {
  if (!dailyMin || dailyMin <= 0) return null;
  const year = Math.round((dailyMin * 365) / 60);
  const sub = todayMin >= dailyMin
    ? `오늘 목표를 채웠어요 (${fmtMinutes(todayMin)})`
    : todayMin > 0 ? `오늘 ${fmtMinutes(todayMin)} 했어요, ${fmtMinutes(dailyMin - todayMin)} 남았어요` : '오늘 첫 타이머를 켜 볼까요';
  return { space: 'growth', text: `하루 ${fmtMinutes(dailyMin)}이면 1년에 ${year.toLocaleString('ko-KR')}시간이에요`, sub };
}

/** 허브에 첫 발견 카드를 보여 줄지: 끝낸 뒤 2주 동안, 닫기 전까지 */
export function showInsightCard(rec: FirstRunRecord | null, todayKey: string): boolean {
  if (!rec?.done || rec.hideInsight || !rec.at || !rec.spaces?.length) return false;
  const a = new Date(`${rec.at}T00:00:00`), b = new Date(`${todayKey}T00:00:00`);
  const days = Math.round((b.getTime() - a.getTime()) / DAY);
  return days >= 0 && days <= 14;
}
