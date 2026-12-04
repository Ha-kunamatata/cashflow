// ════════════════════════════════════════════════════════
// money/undoToast.js — '실행 취소'가 있는 알림
//  지우기 같은 되돌릴 수 있는 일은 확인 창을 띄우지 않고 바로 하고, 잠깐 되돌릴 수 있게 한다.
//  모양과 자리는 앱 공통 알림(utils.ts toast)을 쓴다.
// ════════════════════════════════════════════════════════
import { toast } from '../utils';

/**
 * @param {string} text 알림 문구
 * @param {(() => void) | null} undo 되돌리기 (없으면 문구만)
 */
export function showUndo(text, undo) {
  toast(text, undo ? { action: { label: '실행 취소', run: undo } } : {});
}
