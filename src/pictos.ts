// ════════════════════════════════════════════════════════
// pictos.ts — 세 공간의 그림 표시 (한자 도장의 짝)
//  한자를 바로 못 읽는 사람도 알아보게, 기능 자리(할 일 줄, 칩, 주간 줄)에서는 그림을 쓴다.
//  공간 문, 링, 로그인, 공유 이미지 같은 브랜드 자리는 늘 한자다 (docs/brand.md).
//  - 24칸 격자, 채움 없이 선 하나, 둥근 끝과 이음. 굵기는 seal.css가 크기마다 맞춘다(--picto-w)
//  - 색은 currentColor: 도장의 잉크(옅은 도장)나 --seal-on(채운 도장)을 그대로 따른다
// ════════════════════════════════════════════════════════

import type { SealKey } from './seal';

/** 그림 안쪽(path들). 모양을 바꾸면 docs/brand.md의 표도 같이 */
export const PICTO_PATHS: Record<SealKey, string> = {
  // 智 성장: 펼친 책의 등에서 새싹 하나가 올라온다 (공부해서 자란다)
  growth:
    '<path d="M12 12.2C10 10.8 7.2 10.2 3.5 10.2v9.3c3.7 0 6.5.5 8.5 1.9 2-1.4 4.8-1.9 8.5-1.9v-9.3c-3.7 0-6.5.6-8.5 2z"/>' +
    '<path d="M12 12.2v9.2M12 12.2V8.6"/>' +
    '<path d="M12 8.6c0-2.6 1.7-4.6 4.6-5 .1 2.8-1.7 4.8-4.6 5z"/>',
  // 金 자금: 원(W) 동전 하나와 그 밑에 쌓인 동전 테 (모으는 돈)
  money:
    '<circle cx="12" cy="10.2" r="7"/>' +
    '<path d="M8.4 7.7l1.7 5.1 1.9-4.1 1.9 4.1 1.7-5.1"/>' +
    '<path d="M5 17.2c0 2.1 3.1 3.9 7 3.9s7-1.8 7-3.9"/>',
  // 體 건강: 하트 안의 맥박 한 번 (16px에서도 뛰는 모양이 보인다)
  health:
    '<path d="M12 20.3s-8.6-4.8-8.6-10.7c0-2.9 2.1-5.1 4.8-5.1 1.6 0 3 .8 3.8 2.1.8-1.3 2.2-2.1 3.8-2.1 2.7 0 4.8 2.2 4.8 5.1 0 5.9-8.6 10.7-8.6 10.7z"/>' +
    '<path d="M7 12.2h2.4l1.4-2.7 2.4 5.2 1.4-2.5H17"/>',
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
