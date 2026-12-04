// ════════════════════════════════════════════════════════
// krwWords.ts — 큰 금액을 읽기 쉽게: 123450000 → '1억 2,345만 원'
//  숫자만 넣는 칸에서 0을 하나 더 넣거나 빼먹는 실수를 바로 알아보게 한다.
// ════════════════════════════════════════════════════════

export function krwWords(v: number | string | null | undefined): string {
  const n = Math.floor(Math.abs(Number(String(v ?? '').replace(/[^\d.-]/g, '')) || 0));
  if (!n) return '';
  const sign = Number(String(v).replace(/[^\d.-]/g, '')) < 0 ? '\u2212' : '';
  const jo = Math.floor(n / 1e12);
  const eok = Math.floor((n % 1e12) / 1e8);
  const man = Math.floor((n % 1e8) / 1e4);
  const won = n % 1e4;
  const parts: string[] = [];
  if (jo) parts.push(`${jo.toLocaleString('ko-KR')}조`);
  if (eok) parts.push(`${eok.toLocaleString('ko-KR')}억`);
  if (man) parts.push(`${man.toLocaleString('ko-KR')}만`);
  if (won) parts.push(won.toLocaleString('ko-KR'));
  const body = parts.join(' ');
  return `${sign}${body}${won ? '원' : ' 원'}`;
}
