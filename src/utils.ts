// ════════════════════════════════════════════════════════
// utils.ts — 공통 유틸 함수
// ════════════════════════════════════════════════════════

// ── HTML 이스케이프 ────────────────────────────────────
export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── 기본 날짜/문자열 유틸 ──────────────────────────────
export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function today(): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function addDays(date: Date | string | number, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function p2(n: number | string): string {
  return String(n).padStart(2, '0');
}

export function dateKey(date: Date | string | number): string {
  const d = new Date(date);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

export function yyyymm(date: Date | string | number): number {
  const d = new Date(date);
  return Number(`${d.getFullYear()}${p2(d.getMonth() + 1)}`);
}

export function isPastOrToday(dk: string): boolean {
  return dk <= dateKey(today());
}

// ── 금액 포맷 ──────────────────────────────────────────
/** 화면에 보이는 음수 기호: 하이픈(-) 대신 숫자 폭에 맞는 진짜 빼기 기호.
 *  화면 표시에만 쓴다 (저장, 입력칸, 내보내기 파일에는 쓰지 않는다) */
export const MINUS = '\u2212';

export function fmtFull(v: number | string | null | undefined): string {
  const num = Number(v || 0);
  return `${num < 0 ? MINUS : ''}${Math.abs(num).toLocaleString('ko-KR')}원`;
}

function _compact(abs: number): string {
  if (abs >= 100_000_000) {
    const v = abs / 100_000_000;
    return `${parseFloat(v.toFixed(1)).toLocaleString('ko-KR')}억`;
  }
  if (abs >= 10_000) {
    const v = abs / 10_000;
    return `${parseFloat(v.toFixed(1)).toLocaleString('ko-KR')}만`;
  }
  return abs.toLocaleString('ko-KR');
}

export function fmtShort(v: number | string | null | undefined): string {
  const num = Number(v || 0);
  const sign = num < 0 ? MINUS : '';
  return `${sign}${_compact(Math.abs(num))}원`;
}

export function fmtSigned(v: number | string | null | undefined): string {
  const num = Number(v || 0);
  const sign = num >= 0 ? '+' : MINUS;
  return `${sign}${_compact(Math.abs(num))}원`;
}

/** 금액 칸에 적힌 글자에서 숫자만 읽는다 (쉼표, 원, 띄어쓰기 무시). 비었거나 못 읽으면 0 */
export function parseAmountInput(text: string | number | null | undefined): number {
  const digits = String(text ?? '').replace(/[^0-9]/g, '');
  return digits ? Number(digits) : 0;
}

/** 금액 칸에 보여 줄 글자: 천 단위 쉼표 (0이면 빈칸 대신 0) */
export function formatAmountInput(n: number | string | null | undefined): string {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  return v.toLocaleString('ko-KR');
}

/** 설정의 위험 기준선 아래 설명 한 줄 */
export function dangerHint(value: number): string {
  return value > 0 ? `잔고가 ${fmtShort(value)}보다 적어질 것 같으면 알려 드려요` : '0원이면 잔고 부족 알림을 보내지 않아요';
}

// ── 숫자 애니메이션 ───────────────────────────────────
export function animateNumber(
  el: HTMLElement | null,
  target: number,
  formatter: (v: number) => string = (v) => String(v),
  duration = 300,
): void {
  if (!el) return;

  // 처음 그릴 때는 0부터 세지 않고 바로 값을 보여 준다 (화면이 움직이지 않게)
  if (el.dataset.value === undefined) {
    el.textContent = formatter(Number(target) || 0);
    el.dataset.value = String(Number(target) || 0);
    return;
  }
  const startText = el.dataset.value.replace(/,/g, '');
  const start = Number(startText) || 0;
  const end = Number(target) || 0;

  if (start === end) {
    el.textContent = formatter(end);
    el.dataset.value = String(end);
    return;
  }

  const startTime = performance.now();

  function tick(now: number) {
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = Math.round(start + (end - start) * eased);

    el!.textContent = formatter(current);

    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      el!.textContent = formatter(end);
      el!.dataset.value = String(end);
    }
  }

  requestAnimationFrame(tick);
}

// ── 리플 효과 ─────────────────────────────────────────
export function initRipple(): void {
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest('.btn') as HTMLElement | null;
    if (!btn) return;

    const rect = btn.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'ripple';
    ripple.style.left = `${e.clientX - rect.left}px`;
    ripple.style.top = `${e.clientY - rect.top}px`;

    const container = (btn.querySelector('.ripple-container') as HTMLElement | null) || btn;
    container.appendChild(ripple);

    setTimeout(() => ripple.remove(), 500);
  });
}

// ── 토스트 ────────────────────────────────────────────
// 화면 아래(엄지 가까이)에 잠깐 뜨는 한 줄. 지운 뒤 되돌리기처럼 버튼을 하나 품을 수 있다.
export interface ToastAction { label: string; run: () => void }
export interface ToastOptions {
  action?: ToastAction;
  duration?: number;
  /** good: 다 끝냈을 때처럼 축하하는 알림 (초록 바탕) */
  tone?: 'good';
}

/** 글자 수에 맞춰 읽을 시간을 준다. 버튼이 있으면 누를 시간까지 */
export function toastDuration(text: string, hasAction = false): number {
  const n = [...String(text || '')].length;
  const read = 1500 + n * 60;
  return hasAction ? Math.min(8000, Math.max(5000, read)) : Math.min(5000, Math.max(2200, read));
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export function toast(text: string, opts: ToastOptions = {}): void {
  const el = document.getElementById('sync-badge');
  if (!el) return;
  if (!el.hasAttribute('role')) {
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
  }
  el.replaceChildren();
  const msg = document.createElement('span');
  msg.className = 'toast-msg';
  msg.textContent = text;
  el.appendChild(msg);
  const action = opts.action;
  el.classList.toggle('has-action', !!action);
  el.classList.toggle('good', opts.tone === 'good');
  const hide = () => {
    el.classList.remove('visible');
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
  };
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-act';
    b.textContent = action.label;
    b.addEventListener('click', () => { hide(); action.run(); }, { once: true });
    el.appendChild(b);
  }
  el.style.display = '';
  el.classList.add('visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, opts.duration ?? toastDuration(text, !!action));
}

/** 예전 이름. 모든 화면이 쓰는 짧은 알림 */
export function showBadge(text: string): void {
  toast(text);
}

// ── 시트/오버레이 ─────────────────────────────────────
// 열린 시트 목록. 시트를 열 때 기록을 하나 남겨, 안드로이드 뒤로가기(와 Esc)가
// 앱을 닫는 대신 가장 위의 시트를 닫게 한다.
// 시트를 열면 초점을 시트 안으로 옮기고(Tab은 시트 안에서만 돈다), 닫으면 연 버튼으로 돌려준다.
const _sheetStack: string[] = [];
let _ignoreNextPop = false;
/** 닫기 버튼으로 시트를 닫으며 되감은 기록이 끝난 뒤 할 일 */
let _afterIgnoredPop: (() => void) | null = null;
/** 열린 시트가 없을 때의 뒤로가기 (허브와 공간 사이 이동, space.ts) */
let _plainBack: (() => void) | null = null;
/** 시트를 열 때 초점이 있던 곳 (닫으면 돌려준다) */
const _returnFocus = new Map<string, HTMLElement>();
/** 시트가 어떤 길로든 닫히면 부를 일 (확인 창이 '취소'로 끝나게) */
const _closeHooks = new Map<string, () => void>();

export function onPlainBack(fn: () => void): void {
  _plainBack = fn;
}

function _unlockScrollIfIdle(): void {
  const stillOpen =
    [...document.querySelectorAll('.sheet-overlay')].some((node) => node.classList.contains('show')) ||
    (document.getElementById('form-overlay') as HTMLElement | null)?.style.display === 'flex';
  if (!stillOpen) document.body.style.overflow = '';
}

const PANEL_SEL = '.sheet-panel, .yr-panel, .bs-day-panel, .ai-chat-panel, .ai-analysis-panel, .calc-sheet-panel, [role="dialog"], [role="alertdialog"]';
const FOCUSABLE_SEL = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function _panelOf(overlay: HTMLElement): HTMLElement {
  return (overlay.querySelector(PANEL_SEL) as HTMLElement | null) || (overlay.firstElementChild as HTMLElement | null) || overlay;
}

/** 화면 읽기 프로그램이 시트를 대화 상자로 알게: 역할과 제목을 붙인다 */
function _labelDialog(panel: HTMLElement): void {
  // 이름 없는 닫기 단추(✕나 아이콘뿐)에 이름을 붙인다
  panel.querySelectorAll<HTMLButtonElement>('button:not([aria-label])').forEach((b) => {
    if (isUnnamedClose(b.textContent || '', `${b.id} ${b.className} ${b.dataset.close || ''}`)) b.setAttribute('aria-label', '닫기');
  });
  if (!panel.hasAttribute('role')) panel.setAttribute('role', 'dialog');
  if (!panel.hasAttribute('aria-modal')) panel.setAttribute('aria-modal', 'true');
  if (panel.hasAttribute('aria-labelledby') || panel.hasAttribute('aria-label')) return;
  const title = panel.querySelector('.sheet-title, .detail-sheet-header, .card-title, h1, h2, h3') as HTMLElement | null;
  if (!title || !title.textContent?.trim()) return;
  if (!title.id) title.id = `sheet-t-${Math.random().toString(36).slice(2, 8)}`;
  panel.setAttribute('aria-labelledby', title.id);
}

/** 글자 없이 ✕나 아이콘만 있는 닫기 단추인가 (이름표 hint: id, class 등) */
export function isUnnamedClose(text: string, hint: string): boolean {
  const t = text.replace(/\s+/g, '');
  if (t === '✕' || t === '×' || t === '✖' || t === 'X' || t === 'x') return true;
  return t === '' && /close|닫기/i.test(hint);
}

function _focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE_SEL)].filter((n) => n.offsetParent !== null || n === document.activeElement);
}

function _focusInto(overlay: HTMLElement): void {
  const panel = _panelOf(overlay);
  // 시트를 연 코드가 이미 입력칸에 초점을 줬다면 그대로 둔다
  if (overlay.contains(document.activeElement)) return;
  const auto = panel.querySelector<HTMLElement>('[data-autofocus]:not([hidden])');
  if (auto) { auto.focus({ preventScroll: true }); return; }
  if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
  panel.setAttribute('data-sheet-focus', '');
  panel.focus({ preventScroll: true });
}

function _afterClose(id: string): void {
  const back = _returnFocus.get(id);
  _returnFocus.delete(id);
  const hook = _closeHooks.get(id);
  _closeHooks.delete(id);
  hook?.();
  // 다른 시트가 아직 열려 있으면 그 시트 안의 초점은 건드리지 않는다
  const top = _sheetStack[_sheetStack.length - 1];
  const topEl = top ? document.getElementById(top) : null;
  if (topEl && topEl.contains(document.activeElement)) return;
  if (back && back.isConnected && back.offsetParent !== null) back.focus({ preventScroll: true });
  else if (topEl) _focusInto(topEl);
}

/** 시트가 어떤 길(닫기 버튼, 바깥, 뒤로가기, Esc)로 닫히든 한 번 부른다 */
export function onSheetClose(id: string, fn: () => void): void {
  _closeHooks.set(id, fn);
}

export function openSheet(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  const wasOpen = el.classList.contains('show');
  el.classList.add('show');
  document.body.style.overflow = 'hidden';
  _labelDialog(_panelOf(el));
  if (!wasOpen) {
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && !el.contains(active)) _returnFocus.set(id, active);
    // 시트가 그려지는 중(content-visibility 전환)에는 초점이 안 들어갈 수 있어 한 번 더 시도한다
    const tryFocus = () => { if (el.classList.contains('show')) _focusInto(el); };
    requestAnimationFrame(tryFocus);
    setTimeout(tryFocus, 260);
  }
  if (!_sheetStack.includes(id)) {
    _sheetStack.push(id);
    try { history.pushState({ sheet: id }, ''); } catch { /* 기록 불가 환경 */ }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (_ignoreNextPop) {
      _ignoreNextPop = false;
      const then = _afterIgnoredPop;
      _afterIgnoredPop = null;
      then?.();
      return;
    }
    const top = _sheetStack.pop();
    if (!top) { _plainBack?.(); return; }
    document.getElementById(top)?.classList.remove('show');
    _unlockScrollIfIdle();
    _afterClose(top);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && _sheetStack.length) { history.back(); return; }
    // Tab은 맨 위 시트 안에서만 돈다
    if (e.key !== 'Tab' || !_sheetStack.length) return;
    const top = document.getElementById(_sheetStack[_sheetStack.length - 1]);
    if (!top || !top.classList.contains('show')) return;
    const panel = _panelOf(top);
    const list = _focusables(panel);
    if (!list.length) { e.preventDefault(); return; }
    const first = list[0], last = list[list.length - 1];
    const cur = document.activeElement as HTMLElement | null;
    if (!top.contains(cur)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && (cur === first || cur === panel)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  });
}

/**
 * 시트를 닫는다. then을 주면 남겨 둔 기록을 다 되감은 뒤에 부른다
 * (곧바로 다른 시트를 열거나 공간으로 들어가도 기록이 꼬이지 않게).
 */
export function closeSheet(id: string, then?: () => void): void {
  const el = document.getElementById(id);
  if (!el) { then?.(); return; }
  el.classList.remove('show');
  let waiting = false;
  const i = _sheetStack.lastIndexOf(id);
  if (i >= 0) {
    _sheetStack.splice(i, 1);
    // 화면의 닫기 버튼으로 닫았으면 남겨 둔 기록도 지운다
    if (history.state && (history.state as { sheet?: string }).sheet === id) {
      _ignoreNextPop = true;
      _afterIgnoredPop = then || null;
      waiting = !!then;
      history.back();
    }
    _afterClose(id);
  }
  _unlockScrollIfIdle();
  if (then && !waiting) then();
}

export function closeSheetOutside(e: Event, id: string): void {
  const target = e.target as HTMLElement | null;
  if (target?.id === id) {
    closeSheet(id);
  }
}

// ── 확인 창 ───────────────────────────────────────────
// 브라우저 기본 confirm 대신 쓰는 아래 시트. 뒤로가기, 바깥 누르기, Esc는 모두 '취소'다.
export interface ConfirmOptions {
  title: string;
  body?: string;
  /** 확인 버튼 글자 (기본: 확인) */
  ok?: string;
  /** 취소 버튼 글자. null이면 버튼 하나짜리 안내 창 */
  cancel?: string | null;
  /** 지우기처럼 되돌릴 수 없는 일: 빨간 버튼, 초점은 취소에 */
  danger?: boolean;
  /** 이 글자를 그대로 적어야 확인 버튼이 켜진다 (계정 삭제처럼 아주 큰 일) */
  typeToConfirm?: string;
  /** 한 줄 입력을 받는다 (promptDialog) */
  input?: PromptInput;
}

export interface PromptInput {
  value?: string;
  placeholder?: string;
  /** 화면 읽기용 이름 (기본: 제목) */
  label?: string;
  type?: 'text' | 'number';
  inputMode?: 'text' | 'numeric' | 'decimal';
  maxLength?: number;
  /** 비어 있으면 확인 버튼을 끈다 */
  required?: boolean;
}

/** 확인 창의 초점: 적어야 하면 입력칸, 위험하면 취소, 아니면 확인 */
export function dialogFocusTarget(o: Pick<ConfirmOptions, 'typeToConfirm' | 'danger' | 'cancel'>): 'input' | 'cancel' | 'ok' {
  if (o.typeToConfirm) return 'input';
  if (o.danger && o.cancel !== null) return 'cancel';
  return 'ok';
}

const DIALOG_ID = 'app-dialog';
let _dialogResolve: ((ok: boolean) => void) | null = null;

function _settleDialog(ok: boolean): void {
  const r = _dialogResolve;
  _dialogResolve = null;
  r?.(ok);
}

function _ensureDialog(): HTMLElement {
  let el = document.getElementById(DIALOG_ID);
  if (el) return el;
  el = document.createElement('div');
  el.className = 'sheet-overlay';
  el.id = DIALOG_ID;
  el.innerHTML = `
    <div class="sheet-panel" role="alertdialog" aria-modal="true" aria-labelledby="app-dialog-t" aria-describedby="app-dialog-b">
      <div class="sheet-title" id="app-dialog-t"></div>
      <div class="sheet-sub" id="app-dialog-b"></div>
      <input class="sheet-input" id="app-dialog-in" type="text" autocomplete="off" autocapitalize="off" enterkeyhint="done" hidden>
      <div class="sheet-actions">
        <button type="button" class="sheet-secondary-btn" data-dlg="cancel"></button>
        <button type="button" class="sheet-primary-btn" data-dlg="ok"></button>
      </div>
    </div>`;
  document.body.appendChild(el);
  const input = el.querySelector('#app-dialog-in') as HTMLInputElement;
  const okBtn = el.querySelector('[data-dlg="ok"]') as HTMLButtonElement;
  const finish = (ok: boolean) => {
    // 닫기 전에 답을 정해 두어야 닫힘 훅이 '취소'로 덮어쓰지 않는다
    const r = _dialogResolve;
    _dialogResolve = null;
    closeSheet(DIALOG_ID);
    r?.(ok);
  };
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === el) { finish(false); return; }
    const b = t.closest<HTMLElement>('[data-dlg]');
    if (!b) return;
    if (b.dataset.dlg === 'ok' && okBtn.disabled) return;
    finish(b.dataset.dlg === 'ok');
  });
  input.addEventListener('input', () => {
    if (input.dataset.mode === 'prompt') { okBtn.disabled = !!input.required && !input.value.trim(); return; }
    okBtn.disabled = input.value.trim() !== (input.dataset.expect || '');
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !okBtn.disabled) finish(true);
  });
  return el;
}

/** 확인 창을 띄우고, 확인을 누르면 true. 브라우저 confirm 대신 쓴다 */
export function confirmDialog(o: ConfirmOptions): Promise<boolean> {
  const el = _ensureDialog();
  // 이미 떠 있던 창은 취소로 끝낸다
  _settleDialog(false);
  (el.querySelector('#app-dialog-t') as HTMLElement).textContent = o.title;
  (el.querySelector('#app-dialog-b') as HTMLElement).textContent = o.body || '';
  const okBtn = el.querySelector('[data-dlg="ok"]') as HTMLButtonElement;
  const cancelBtn = el.querySelector('[data-dlg="cancel"]') as HTMLButtonElement;
  const input = el.querySelector('#app-dialog-in') as HTMLInputElement;
  okBtn.textContent = o.ok || '확인';
  okBtn.className = o.danger ? 'sheet-danger-btn' : 'sheet-primary-btn';
  cancelBtn.textContent = o.cancel || '취소';
  cancelBtn.hidden = o.cancel === null;
  const ask = o.input;
  input.hidden = !o.typeToConfirm && !ask;
  input.dataset.mode = ask ? 'prompt' : 'type';
  input.value = ask?.value ?? '';
  input.dataset.expect = o.typeToConfirm || '';
  input.placeholder = ask ? (ask.placeholder || '') : o.typeToConfirm ? `${o.typeToConfirm}라고 적어 주세요` : '';
  input.setAttribute('aria-label', ask ? (ask.label || o.title) : (input.placeholder || '확인 글자'));
  input.type = ask?.type || 'text';
  input.inputMode = ask?.inputMode || '';
  if (ask?.maxLength) input.maxLength = ask.maxLength; else input.removeAttribute('maxlength');
  input.required = !!ask?.required;
  okBtn.disabled = !!o.typeToConfirm || (!!ask?.required && !input.value.trim());
  for (const b of [okBtn, cancelBtn, input]) b.removeAttribute('data-autofocus');
  const target = ask ? 'input' : dialogFocusTarget(o);
  (target === 'input' ? input : target === 'cancel' ? cancelBtn : okBtn).setAttribute('data-autofocus', '');
  return new Promise((resolve) => {
    _dialogResolve = resolve;
    openSheet(DIALOG_ID);
    onSheetClose(DIALOG_ID, () => _settleDialog(false));
  });
}

/** 한 줄을 적게 하고, 확인을 누르면 적은 글자(앞뒤 공백 뺀)를, 취소면 null. 브라우저 prompt 대신 쓴다 */
export async function promptDialog(o: Omit<ConfirmOptions, 'typeToConfirm' | 'input' | 'danger'> & { input?: PromptInput }): Promise<string | null> {
  const ok = await confirmDialog({ ...o, input: o.input || {} });
  if (!ok) return null;
  const el = document.getElementById('app-dialog-in') as HTMLInputElement | null;
  return el ? el.value.trim() : null;
}

// ── 로딩 ──────────────────────────────────────────────
export function showLoading(text = '처리 중...'): void {
  const overlay = document.getElementById('loading-overlay');
  const label = document.getElementById('loading-text');

  if (label) label.textContent = text;
  if (!overlay) return;
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.style.display = '';
  overlay.classList.add('show');
}

export function hideLoading(): void {
  document.getElementById('loading-overlay')?.classList.remove('show');
}
