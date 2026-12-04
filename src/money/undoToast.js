// ════════════════════════════════════════════════════════
// money/undoToast.js — '실행 취소'가 있는 알림
//  지우기 같은 되돌릴 수 있는 일은 확인 창을 띄우지 않고 바로 하고, 6초 동안 되돌릴 수 있게 한다.
// ════════════════════════════════════════════════════════
import { escapeHtml } from '../utils';

let _timer = null;

/**
 * @param {string} text 알림 문구
 * @param {(() => void) | null} undo 되돌리기 (없으면 문구만)
 */
export function showUndo(text, undo) {
  let el = document.getElementById('fx-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'fx-toast';
    el.className = 'fx-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.innerHTML = `<span>${escapeHtml(text)}</span>${undo ? '<button type="button">실행 취소</button>' : ''}`;
  if (undo) {
    el.querySelector('button').onclick = () => {
      el.classList.remove('show');
      clearTimeout(_timer);
      undo();
    };
  }
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(_timer);
  _timer = setTimeout(() => el.classList.remove('show'), 6000);
}
