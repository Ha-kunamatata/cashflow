// ════════════════════════════════════════════════════════
// settingsPage.ts — 설정 화면 열기
//  설정은 어느 공간에도 속하지 않는 앱 화면이다. 허브의 톱니, 공간 탑바의 톱니,
//  AI 안내의 '설정으로' 모두 여기로 오고, 뒤로가기는 연 곳으로 돌아간다 (space.ts openAppPage).
// ════════════════════════════════════════════════════════
import { openAppPage } from './space';
import { renderHouseholdSection } from './money/settings';
import { state } from './state';
import { dangerHint, formatAmountInput, parseAmountInput } from './utils';
import { initWeeklySettings, paintWeeklySettings } from './weeklyView';

const $ = (id: string) => document.getElementById(id);

/** 위험 기준선 칸을 천 단위 쉼표로 보여 주고, 옆에 짧게 읽어 준다 (10만원) */
export function paintDangerInput(value: number = Number(state.dangerLine) || 0): void {
  const input = $('setting-danger') as HTMLInputElement | null;
  if (input && document.activeElement !== input) input.value = formatAmountInput(value);
  const hint = $('setting-danger-hint');
  if (hint) hint.textContent = dangerHint(value);
}

let bound = false;
function bind(): void {
  if (bound) return;
  bound = true;
  const input = $('setting-danger') as HTMLInputElement | null;
  input?.addEventListener('input', () => {
    // 적는 동안 쉼표를 다시 넣되 커서가 끝으로 튀지 않게 끝에서부터의 거리를 지킨다
    const fromEnd = input.value.length - (input.selectionStart ?? input.value.length);
    const n = parseAmountInput(input.value);
    input.value = input.value.trim() === '' ? '' : formatAmountInput(n);
    const pos = Math.max(0, input.value.length - fromEnd);
    try { input.setSelectionRange(pos, pos); } catch { /* 일부 브라우저 */ }
    const hint = $('setting-danger-hint');
    if (hint) hint.textContent = dangerHint(n);
  });
}

/** 설정 화면을 연다 */
export function openSettings(): void {
  bind();
  openAppPage('page-settings', '설정');
  paintDangerInput();
  initWeeklySettings();
  paintWeeklySettings();
  void renderHouseholdSection();
}
