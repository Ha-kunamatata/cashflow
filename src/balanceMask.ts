// ════════════════════════════════════════════════════════
// balanceMask.ts — 잔고 숨기기
//  화면을 처음 그릴 때부터 숨김 상태를 지켜야 한다. 예전에는 숨기는 코드가
//  app.ts 중간에서 정의돼, 저장된 데이터로 먼저 그린 첫 화면에 잔고가 잠깐 보였다.
//  기본값은 숨김 (명시적으로 '0'을 저장했을 때만 보인다)
// ════════════════════════════════════════════════════════
const KEY = 'balanceHidden';

let hidden = (() => {
  try { return localStorage.getItem(KEY) !== '0'; } catch { return true; }
})();

export const isBalanceHidden = () => hidden;

export function setBalanceHidden(v: boolean) {
  hidden = v;
  try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* 저장 못 해도 이번 화면에는 적용 */ }
  applyBalanceVisibility();
  // 잘살자 홈의 금액도 같이 가리거나 보인다 (hubPage.ts)
  if (typeof document !== 'undefined') document.dispatchEvent(new Event('dash:refresh'));
}

export function applyBalanceVisibility() {
  document.body.classList.toggle('bal-hidden', hidden);
  const balEl = document.getElementById('balance-display');
  const maskEl = document.getElementById('balance-hidden-mask');
  const eyeOpen = document.getElementById('balance-eye-open');
  const eyeClosed = document.getElementById('balance-eye-closed');
  const topbarBal = document.getElementById('topbar-balance');
  if (balEl) balEl.style.display = hidden ? 'none' : '';
  if (maskEl) maskEl.style.display = hidden ? '' : 'none';
  if (eyeOpen) eyeOpen.style.display = hidden ? 'none' : '';
  if (eyeClosed) eyeClosed.style.display = hidden ? '' : 'none';
  // 누르면 할 일을 이름으로: 숨겨져 있으면 '잔고 보기'
  const eyeBtn = document.getElementById('btn-toggle-balance');
  if (eyeBtn) {
    eyeBtn.setAttribute('aria-label', hidden ? '잔고 보기' : '잔고 숨기기');
    eyeBtn.setAttribute('aria-pressed', String(!hidden));
  }
  if (topbarBal && hidden) topbarBal.textContent = '●●●';
  else if (topbarBal && balEl) topbarBal.textContent = balEl.textContent || '-';
}

// 모듈을 읽는 즉시 body에 표시: CSS가 첫 그리기부터 숫자를 가린다
if (typeof document !== 'undefined' && document.body) document.body.classList.toggle('bal-hidden', hidden);
