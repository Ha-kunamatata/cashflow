// ════════════════════════════════════════════════════════
// pictos.ts — 세 공간의 그림 표시: 학사모, 원 동전, 힘준 팔 (앱 아이콘 캐릭터에서 따왔다)
//  한자 도장은 쓰지 않는다: 모든 자리(공간 문, 링, 로그인, 공유 이미지 포함)가 이 그림이다 (docs/brand.md).
//  - 24칸 격자, 채움 없이 선 하나, 둥근 끝과 이음. 굵기는 seal.css가 크기마다 맞춘다(--picto-w)
//  - 색은 currentColor: 도장의 잉크(옅은 도장)나 --seal-on(채운 도장)을 그대로 따른다
// ════════════════════════════════════════════════════════

import type { SealKey } from './seal';

/** 그림 안쪽(path들). 모양을 바꾸면 docs/brand.md의 표도 같이 */
export const PICTO_PATHS: Record<SealKey, string> = {
  // 성장: 학사모 (앱 아이콘 캐릭터가 쓴 모자)
  growth:
    '<path d="M12 4.5 2.5 9 12 13.5 21.5 9z"/>' +
    '<path d="M6.5 11.2v4.3c0 1.5 2.5 2.8 5.5 2.8s5.5-1.3 5.5-2.8v-4.3"/>' +
    '<path d="M21.5 9v5.2"/>',
  // 자금: 원(₩) 동전 (캐릭터 허리띠의 버클)
  money:
    '<path d="M3.4 12a8.6 8.6 0 1 0 17.2 0 8.6 8.6 0 1 0-17.2 0z"/>' +
    '<path d="M8 8.6l1.9 6.6L12 10.3l2.1 4.9L16 8.6M7.4 11.9h9.2"/>',
  // 건강: 힘준 팔 (캐릭터의 이두박근)
  health:
    '<path d="M4 20.5c-.4-5.2 1-9.4 4-12.2L7.2 6.6c-.4-.9 0-1.9.9-2.3l1.4-.6c.9-.4 1.9 0 2.3.9l1.6 3.6c.3.7.1 1.5-.5 2l-1.3 1.1c2.6-1.9 6.4-1.6 8.1 1 1.6 2.4 1 5.6-1.3 7.2-.9.6-2 1-3.1 1z"/>',
};

/** 완성된 SVG 하나. 늘 숨긴다: 이름은 감싼 도장이나 옆 글이 말한다 */
export function pictoSvg(k: SealKey): string {
  return `<svg class="picto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PICTO_PATHS[k]}</svg>`;
}

/** 공간 키별 완성 SVG */
export const PICTO: Record<SealKey, string> = {
  growth: pictoSvg('growth'),
  money: pictoSvg('money'),
  health: pictoSvg('health'),
};
