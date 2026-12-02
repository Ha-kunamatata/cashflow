// 건강 모듈 날짜 유틸 — 모든 날짜는 로컬 기준 'YYYY-MM-DD' 문자열
export const DOW = '일월화수목금토';

const pad = (n: number) => String(n).padStart(2, '0');

export const fmt = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = (): string => fmt(new Date());

export function parse(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function add(s: string, n: number): string {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return fmt(d);
}

/** 일 단위 정수 (시간대/서머타임 영향 없음) */
export function toNum(s: string): number {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 864e5;
}

export const diff = (a: string, b: string): number => toNum(b) - toNum(a);
export const dow = (s: string): number => parse(s).getDay();

export function label(s: string): string {
  const d = parse(s);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`;
}

export function short(s: string): string {
  const d = parse(s);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** 올해가 아니면 연도를 붙인 라벨 */
export function full(s: string): string {
  return (s.slice(0, 4) !== today().slice(0, 4) ? `${s.slice(0, 4)}년 ` : '') + label(s);
}

/** 월요일 시작 주 */
export function weekStart(s: string): string {
  return add(s, -((dow(s) + 6) % 7));
}

export function range(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = add(d, 1)) out.push(d);
  return out;
}

export function shiftMonth(month: string, n: number): string {
  let [y, m] = month.split('-').map(Number);
  m += n;
  while (m < 1) { m += 12; y--; }
  while (m > 12) { m -= 12; y++; }
  return `${y}-${pad(m)}`;
}

export function monthBounds(month: string): { first: string; last: string } {
  const first = `${month}-01`;
  return { first, last: add(`${shiftMonth(month, 1)}-01`, -1) };
}
