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
export function fmtFull(v: number | string | null | undefined): string {
  const num = Number(v || 0);
  return `${num.toLocaleString('ko-KR')}원`;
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
  const sign = num < 0 ? '-' : '';
  return `${sign}${_compact(Math.abs(num))}원`;
}

export function fmtSigned(v: number | string | null | undefined): string {
  const num = Number(v || 0);
  const sign = num >= 0 ? '+' : '-';
  return `${sign}${_compact(Math.abs(num))}원`;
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

// ── 배지 ──────────────────────────────────────────────
let badgeTimer: ReturnType<typeof setTimeout> | null = null;

export function showBadge(text: string): void {
  const badge = document.getElementById('sync-badge');
  if (!badge) return;

  badge.textContent = text;
  badge.style.display = 'block';

  if (badgeTimer) clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => {
    badge.style.display = 'none';
  }, 2200);
}

// ── 시트/오버레이 ─────────────────────────────────────
// 열린 시트 목록. 시트를 열 때 기록을 하나 남겨, 안드로이드 뒤로가기(와 Esc)가
// 앱을 닫는 대신 가장 위의 시트를 닫게 한다.
const _sheetStack: string[] = [];
let _ignoreNextPop = false;
/** 닫기 버튼으로 시트를 닫으며 되감은 기록이 끝난 뒤 할 일 */
let _afterIgnoredPop: (() => void) | null = null;
/** 열린 시트가 없을 때의 뒤로가기 (허브와 공간 사이 이동, space.ts) */
let _plainBack: (() => void) | null = null;

export function onPlainBack(fn: () => void): void {
  _plainBack = fn;
}

function _unlockScrollIfIdle(): void {
  const stillOpen =
    [...document.querySelectorAll('.sheet-overlay')].some((node) => node.classList.contains('show')) ||
    (document.getElementById('form-overlay') as HTMLElement | null)?.style.display === 'flex';
  if (!stillOpen) document.body.style.overflow = '';
}

export function openSheet(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('show');
  document.body.style.overflow = 'hidden';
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
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && _sheetStack.length) history.back();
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

// ── 로딩 ──────────────────────────────────────────────
export function showLoading(text = '처리 중...'): void {
  const overlay = document.getElementById('loading-overlay');
  const label = document.getElementById('loading-text');

  if (label) label.textContent = text;
  if (overlay) overlay.style.display = 'flex';
}

export function hideLoading(): void {
  const overlay = document.getElementById('loading-overlay');
  if (overlay) overlay.style.display = 'none';
}
