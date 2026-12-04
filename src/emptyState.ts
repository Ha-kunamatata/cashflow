// ════════════════════════════════════════════════════════
// emptyState.ts — 세 공간이 함께 쓰는 빈 화면
//  아이콘 칸, 제목, 한 줄 설명, (있으면) 할 일 버튼 하나. 모양은 theme.css의 .empty-state.
//  글은 부르는 쪽에서 이미 안전한 HTML로 넘긴다 (사용자 글은 escape해서).
// ════════════════════════════════════════════════════════

export interface EmptyStateOptions {
  /** 아이콘 SVG (aria-hidden으로 감싼다) */
  icon?: string;
  title: string;
  body?: string;
  /** 버튼 HTML. 화면의 단 하나뿐인 주된 할 일일 때만 */
  action?: string;
  /** 카드 안에 들어갈 때: 위아래 여백을 줄인다 */
  compact?: boolean;
}

export function emptyState(o: EmptyStateOptions): string {
  return `<div class="empty-state${o.compact ? ' compact' : ''}">`
    + (o.icon ? `<div class="empty-state-illu" aria-hidden="true">${o.icon}</div>` : '')
    + `<div class="empty-state-title">${o.title}</div>`
    + (o.body ? `<div class="empty-state-desc">${o.body}</div>` : '')
    + (o.action || '')
    + '</div>';
}
