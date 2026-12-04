// ════════════════════════════════════════════════════════
// seal.ts — 智金體 도장 하나: 뜻, 마크업, 글꼴 준비, 찍는 움직임, 뜻 풀이
//  모양과 색은 styles/seal.css, 결정과 까닭은 docs/brand.md.
//  - 도장은 늘 seal()/sealInk()로 만든다 (data-seal로 공간을 알린다)
//  - 화면 읽기: 옆에 이름이 있으면 한자는 숨기고(aria-hidden), 혼자 있으면 이름("성장")을 읽는다
//  - 길게 누르면 뜻("智 지혜 지, 공부와 성장")이 잠깐 뜬다. 혼자 있는 도장은 눌러도 뜬다
// ════════════════════════════════════════════════════════

export type SealKey = 'growth' | 'money' | 'health';
export type SealSize = 's' | 'm' | 'l' | 'xl';

export const SEAL_ORDER: readonly SealKey[] = ['growth', 'money', 'health'];

export const SEAL_HAN: Record<SealKey, string> = { growth: '智', money: '金', health: '體' };

export interface SealMeta {
  han: string;
  /** 공간 이름 (화면 읽기 이름도 이것) */
  name: string;
  /** 훈과 음 */
  reading: string;
  /** 짧은 뜻 */
  meaning: string;
}

export const SEAL_META: Record<SealKey, SealMeta> = {
  growth: { han: '智', name: '성장', reading: '지혜 지', meaning: '공부와 성장을 챙기는 곳이에요' },
  money: { han: '金', name: '자금', reading: '쇠 금', meaning: '돈과 살림을 챙기는 곳이에요' },
  health: { han: '體', name: '건강', reading: '몸 체', meaning: '몸과 건강을 챙기는 곳이에요' },
};

/**
 * 공유 이미지(캔버스) 잉크. 바탕이 숲색(#2F5D50 ~ #1F3B33)이라 다크 테마 잉크와 같은 색 이름을
 * 한 단계 밝게 쓴다 (큰 글자 3:1 이상). 화면 색은 styles/seal.css가 정한다.
 */
export const SHARE_INK: Record<SealKey, string> = { growth: '#C3ADFF', money: '#FFC766', health: '#FF9BA6' };

/** 캔버스에서 쓰는 글꼴 이름 (seal.css의 @font-face와 같다) */
export const SEAL_FONT = "'Jalsalja Seal', 'Noto Serif KR', 'Noto Serif CJK KR', 'AppleMyungjo', 'Batang', serif";

/** '智'나 'growth' 어느 쪽이든 공간 키로 */
export function sealKey(x: string | null | undefined): SealKey | null {
  if (!x) return null;
  if (x === 'growth' || x === 'money' || x === 'health') return x;
  return SEAL_ORDER.find((k) => SEAL_HAN[k] === x) ?? null;
}

export interface SealOpts {
  size?: SealSize;
  /** 잉크로 채운 도장 */
  solid?: boolean;
  /** 덧붙일 클래스 */
  cls?: string;
  /** 혼자 있는 도장: 이름을 읽게 한다 (기본은 숨김, 옆에 이름이 있다고 본다) */
  label?: boolean;
}

/** 네모 도장 마크업 */
export function seal(x: string, o: SealOpts = {}): string {
  const k = sealKey(x);
  if (!k) return `<span class="seal seal-${o.size || 'm'}${o.cls ? ` ${o.cls}` : ''}" aria-hidden="true">?</span>`;
  const cls = ['seal', `seal-${o.size || 'm'}`, o.solid ? 'seal-solid' : '', o.cls || ''].filter(Boolean).join(' ');
  const a11y = o.label ? `role="img" aria-label="${SEAL_META[k].name}"` : 'aria-hidden="true"';
  return `<span class="${cls}" data-seal="${k}" ${a11y}>${SEAL_HAN[k]}</span>`;
}

/** 네모 없이 글자만 (탭, 짝 표시, 워터마크). 늘 숨긴다: 이름은 옆 글이나 부모가 말한다 */
export function sealInk(x: string, cls = ''): string {
  const k = sealKey(x);
  if (!k) return '';
  return `<span class="seal-ink${cls ? ` ${cls}` : ''}" data-seal="${k}" aria-hidden="true">${SEAL_HAN[k]}</span>`;
}

// ───────── 글꼴 ─────────

let fontReady: Promise<boolean> | null = null;
/** 도장 글꼴 두 굵기를 받아 둔다 (캔버스는 그리기 전에 꼭 기다린다). 못 받으면 false */
export function sealFontReady(): Promise<boolean> {
  if (fontReady) return fontReady;
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts?.load) return Promise.resolve(false);
  fontReady = Promise.all([
    fonts.load("900 40px 'Jalsalja Seal'", '智金體'),
    fonts.load("700 40px 'Jalsalja Seal'", '智金體'),
  ]).then((r) => r.every((x) => x.length > 0), () => false);
  return fontReady;
}

// ───────── 찍는 움직임 ─────────

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 도장을 한 번 찍는다. 움직임 줄이기면 아무것도 안 한다 */
export function stamp(el: Element | null | undefined, delay = 0): void {
  if (!el || reduceMotion()) return;
  const h = el as HTMLElement;
  h.classList.remove('seal-stamp');
  void h.offsetWidth;
  h.style.setProperty('--seal-stamp-delay', `${delay}ms`);
  h.classList.add('seal-stamp');
  // 인주 번짐(::before)이 도장보다 늦게 끝나므로 그것까지 기다렸다 지운다
  const done = (e: AnimationEvent) => {
    if (e.target !== h || e.animationName !== 'sealInk') return;
    h.removeEventListener('animationend', done);
    h.classList.remove('seal-stamp');
    h.style.removeProperty('--seal-stamp-delay');
  };
  h.addEventListener('animationend', done);
}

// ───────── 뜻 풀이 ─────────

const INTRO_KEY = 'jalsalja_seal_intro';
const INTRO_DAYS = 7;

interface IntroRecord { first: string; done?: boolean }

function readIntro(): IntroRecord | null {
  try { return JSON.parse(localStorage.getItem(INTRO_KEY) || 'null'); } catch { return null; }
}
function writeIntro(r: IntroRecord) {
  try { localStorage.setItem(INTRO_KEY, JSON.stringify(r)); } catch { /* 저장소 없음 */ }
}

/** 허브의 첫 만남 안내를 보일지 (처음 본 날부터 7일, 닫거나 뜻을 한 번 열어 보면 끝) */
export function showSealIntro(today: string, rec: IntroRecord | null = readIntro()): boolean {
  if (!rec) return true;
  if (rec.done) return false;
  const days = (Date.parse(today) - Date.parse(rec.first)) / 86400000;
  return !(days >= INTRO_DAYS);
}

/** 허브 공간 문 위에 끼우는 한 줄. 보일 때가 아니면 빈 문자열 */
export function sealIntroHTML(today: string): string {
  const rec = readIntro();
  if (!showSealIntro(today, rec)) return '';
  if (!rec) writeIntro({ first: today });
  return `<div class="seal-intro" role="note">
    <span class="seal-intro-marks">${SEAL_ORDER.map((k) => seal(k, { size: 's' })).join('')}</span>
    <span class="seal-intro-tx"><b><span aria-hidden="true">${sealInk('growth')} 지혜, ${sealInk('money')} 돈, ${sealInk('health')} 몸을 뜻해요</span><span class="seal-sr">세 도장은 성장, 자금, 건강 공간의 표시예요</span></b><small>도장을 길게 누르면 뜻이 나와요</small></span>
    <button type="button" class="seal-intro-x" data-seal-intro="hide" aria-label="도장 안내 닫기"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
  </div>`;
}

function endIntro() {
  const rec = readIntro();
  writeIntro({ first: rec?.first || new Date().toISOString().slice(0, 10), done: true });
}

let tipEl: HTMLElement | null = null;
let tipTimer = 0;

function hideTip() {
  clearTimeout(tipTimer);
  const el = tipEl;
  tipEl = null;
  if (!el) return;
  if (reduceMotion()) { el.remove(); return; }
  el.classList.add('out');
  setTimeout(() => el.remove(), 170);
}

/** 도장 뜻을 그 도장 위(자리가 없으면 아래)에 잠깐 띄운다 */
export function showSealTip(target: HTMLElement): void {
  const k = sealKey(target.dataset.seal);
  if (!k) return;
  hideTip();
  const m = SEAL_META[k];
  const el = document.createElement('div');
  el.className = 'seal-tip';
  el.dataset.seal = k;
  el.setAttribute('role', 'status');
  el.innerHTML = `${seal(k, { size: 'l', solid: true })}<span class="seal-tip-tx"><b>${m.name}<span aria-hidden="true">${sealInk(k)} ${m.reading}</span></b><small>${m.meaning}</small></span>`;
  document.body.appendChild(el);
  const r = target.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  const gutter = 16;
  const left = Math.min(Math.max(gutter, r.left + r.width / 2 - w / 2), window.innerWidth - gutter - w);
  const above = r.top - h - 10;
  const top = above >= gutter + 8 ? above : Math.min(r.bottom + 10, window.innerHeight - h - gutter);
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  tipEl = el;
  tipTimer = window.setTimeout(hideTip, 3200);
  endIntro();
}

/** 누를 수 있는 것 안의 도장이면 그 누름은 원래 동작에 맡긴다 (뜻은 길게 눌러야) */
const INTERACTIVE = 'button, a, [role="button"], [role="tab"], label, input, .ys-overlay, .space-intro';

let bound = false;
/** 문서 전체에 한 번: 길게 누르기, 혼자 있는 도장 누르기, 첫 만남 안내 닫기 */
export function initSealTips(): void {
  if (bound || typeof document === 'undefined') return;
  bound = true;
  let timer = 0;
  let start: { x: number; y: number } | null = null;
  let swallowUntil = 0;
  const cancel = () => { clearTimeout(timer); start = null; };

  document.addEventListener('pointerdown', (e) => {
    const s = (e.target as HTMLElement).closest?.<HTMLElement>('[data-seal]');
    if (!s || s.closest('.seal-tip, .ys-overlay')) return;
    start = { x: e.clientX, y: e.clientY };
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      start = null;
      swallowUntil = Date.now() + 700;
      showSealTip(s);
      try { if (typeof navigator.vibrate === 'function' && !reduceMotion()) navigator.vibrate(8); } catch { /* 진동 없음 */ }
    }, 460);
  }, { passive: true });
  document.addEventListener('pointermove', (e) => {
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) cancel();
  }, { passive: true });
  document.addEventListener('pointerup', cancel, { passive: true });
  document.addEventListener('pointercancel', cancel, { passive: true });
  // 길게 누른 뒤 따라오는 누름은 삼킨다 (공간 문이 열리거나 탭이 바뀌지 않게)
  document.addEventListener('click', (e) => {
    if (Date.now() < swallowUntil) {
      swallowUntil = 0;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const t = e.target as HTMLElement;
    if (t.closest?.('[data-seal-intro="hide"]')) {
      endIntro();
      t.closest('.seal-intro')?.remove();
      return;
    }
    const s = t.closest?.<HTMLElement>('[data-seal]');
    if (s && !s.closest(INTERACTIVE) && !s.closest('.seal-tip')) { showSealTip(s); return; }
    if (tipEl && !t.closest?.('.seal-tip')) hideTip();
  }, true);
  document.addEventListener('contextmenu', (e) => {
    if ((e.target as HTMLElement).closest?.('[data-seal]')) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tipEl) hideTip(); });
  window.addEventListener('scroll', () => { if (tipEl) hideTip(); }, { passive: true, capture: true });
}
