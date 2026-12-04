// ════════════════════════════════════════════════════════
// money/amountHint.js — 금액 칸 아래에 '1억 2,345만 원'처럼 읽어 준다
//  숫자 칸은 쉼표를 못 넣어서 0 개수를 세기 어렵다. 값은 그대로 두고 읽기만 돕는다.
// ════════════════════════════════════════════════════════
import { krwWords } from '../krwWords';

const IDS = ['f-amount', 'balance-sheet-input', 'goal-target', 'goal-saved', 'asset-amount', 'lf-principal', 'lf-balance', 'budget-editor-amount', 'wf-price'];

function hintFor(input) {
  const id = `${input.id}-krw`;
  let h = document.getElementById(id);
  if (!h) {
    h = document.createElement('div');
    h.id = id;
    h.className = 'krw-hint';
    h.setAttribute('aria-live', 'polite');
    input.insertAdjacentElement('afterend', h);
    input.setAttribute('aria-describedby', id);
  }
  return h;
}

function paint(input) {
  hintFor(input).textContent = krwWords(input.value);
}

export function initAmountHints() {
  for (const id of IDS) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (!el.enterKeyHint) el.enterKeyHint = 'done';
    hintFor(el);
  }
  const on = (e) => { if (IDS.includes(e.target?.id)) paint(e.target); };
  document.addEventListener('input', on);
  document.addEventListener('focusin', on);
  // 수정 화면처럼 값이 미리 들어 있을 때: 시트가 열리면 다시 읽는다
  const sheets = new Set(IDS.map((id) => document.getElementById(id)?.closest('.sheet-overlay')).filter(Boolean));
  const mo = new MutationObserver(() => refreshAmountHints());
  sheets.forEach((s) => mo.observe(s, { attributes: true, attributeFilter: ['class'] }));
}

/** 시트를 열면서 값을 채운 뒤 부르면 바로 보인다 */
export function refreshAmountHints() {
  for (const id of IDS) {
    const el = document.getElementById(id);
    if (el) paint(el);
  }
}
