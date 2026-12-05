// ════════════════════════════════════════════════════════
// seal.ts — 공간 표시 하나: 뜻, 마크업, 찍는 움직임, 뜻 풀이
//  모양과 색은 styles/seal.css, 그림은 pictos.ts, 결정과 까닭은 docs/brand.md.
//  - 표시는 늘 seal()/sealInk()로 만든다 (data-seal로 공간을 알린다)
//  - 화면 읽기: 옆에 이름이 있으면 그림은 숨기고(aria-hidden), 혼자 있으면 이름("성장")을 읽는다
//  - 길게 누르면 뜻("성장, 공부와 성장을 챙기는 곳")이 잠깐 뜬다
//  - 한자(智金體)는 화면에 쓰지 않는다. 기록 데이터 안에서 공간을 가리키는 값으로만 남아 있다
//  - mark 옵션('han', 'auto')은 예전 호출과 맞추려고 남겼고, 늘 그림을 그린다
// ════════════════════════════════════════════════════════

import { PICTO } from './pictos';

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
 * 공유 이미지(캔버스) 잉크. 바탕이 브랜드 초록(#0F6B45 ~ #0A3D2A)이라 다크 테마 잉크와 같은 색 이름을
 * 한 단계 밝게 쓴다 (큰 글자 3:1 이상). 화면 색은 styles/seal.css가 정한다.
 */
export const SHARE_INK: Record<SealKey, string> = { growth: '#C0C8FF', money: '#FFC766', health: '#FFA3AD' };

/** 캔버스에서 쓰는 글꼴 이름 (seal.css의 @font-face와 같다) */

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
  /** 'han' 한자(기본, 브랜드 자리), 'picto' 그림, 'auto' 설정을 따른다(기능 자리) */
  mark?: SealMark;
}

// ───────── 표시 방식 (그림 / 한자) ─────────

export type MarkMode = 'han' | 'picto';
export type SealMark = MarkMode | 'auto';

/** 기기에 기억하는 "공간 표시" 설정 */
export const MARK_KEY = 'jalsalja_mark';
/** 설정이 바뀌면 document에 보내는 이벤트 (허브 안내 줄 같은 글을 다시 그린다) */
export const MARK_EVENT = 'jalsalja:mark';
/** 처음 쓰는 사람도, 예전부터 쓰던 사람도 그림부터 */
export const DEFAULT_MARK: MarkMode = 'picto';

/** 한자 표시는 거뒀다: 예전에 한자를 고른 기기도 그림으로 */
export const normalizeMark = (_v?: unknown): MarkMode => DEFAULT_MARK;

let markCache: MarkMode | null = null;
/** 지금 기능 자리에 쓰는 표시 */
export function markMode(): MarkMode {
  if (markCache) return markCache;
  let v: string | null = null;
  try { v = localStorage.getItem(MARK_KEY); } catch { /* 저장소 없음 */ }
  markCache = normalizeMark(v);
  return markCache;
}

const resolve = (_m?: SealMark): MarkMode => 'picto';

/** 도장 안에 들어갈 것: 한자 한 글자 또는 그림 */
const glyph = (k: SealKey, _m: MarkMode) => PICTO[k];

/** body[data-mark]를 맞춘다 (CSS가 보고 바꿀 수 있게). 앱이 뜰 때 한 번 */
export function applyMarkMode(): void {
  if (typeof document === 'undefined' || !document.body) return;
  document.body.dataset.mark = markMode();
}

/** 설정을 바꾼다: 기기에 적고, 화면에 있는 기능 자리 표시를 그 자리에서 바꾸고, 이벤트로 알린다 */
export function setMarkMode(m: MarkMode): void {
  const next = normalizeMark(m);
  markCache = next;
  try { localStorage.setItem(MARK_KEY, next); } catch { /* 저장소 없음 */ }
  if (typeof document === 'undefined') return;
  applyMarkMode();
  document.querySelectorAll<HTMLElement>('[data-mark-auto][data-seal]').forEach((el) => {
    const k = sealKey(el.dataset.seal);
    if (!k) return;
    el.innerHTML = glyph(k, next);
    el.classList.toggle(el.classList.contains('seal') ? 'seal-pic' : 'seal-ink-pic', next === 'picto');
  });
  document.dispatchEvent(new CustomEvent(MARK_EVENT, { detail: next }));
}

/** 네모 도장 마크업 */
export function seal(x: string, o: SealOpts = {}): string {
  const k = sealKey(x);
  if (!k) return `<span class="seal seal-${o.size || 'm'}${o.cls ? ` ${o.cls}` : ''}" aria-hidden="true">?</span>`;
  const m = resolve(o.mark);
  const cls = ['seal', `seal-${o.size || 'm'}`, o.solid ? 'seal-solid' : '', m === 'picto' ? 'seal-pic' : '', o.cls || ''].filter(Boolean).join(' ');
  const a11y = o.label ? `role="img" aria-label="${SEAL_META[k].name}"` : 'aria-hidden="true"';
  return `<span class="${cls}" data-seal="${k}"${o.mark === 'auto' ? ' data-mark-auto' : ''} ${a11y}>${glyph(k, m)}</span>`;
}

/** 네모 없이 글자(또는 그림)만 (탭, 짝 표시, 워터마크, 글 속). 늘 숨긴다: 이름은 옆 글이나 부모가 말한다 */
export function sealInk(x: string, cls = '', mark: SealMark = 'han'): string {
  const k = sealKey(x);
  if (!k) return '';
  const m = resolve(mark);
  const c = ['seal-ink', m === 'picto' ? 'seal-ink-pic' : '', cls].filter(Boolean).join(' ');
  return `<span class="${c}" data-seal="${k}"${mark === 'auto' ? ' data-mark-auto' : ''} aria-hidden="true">${glyph(k, m)}</span>`;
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
  const tx = `<b><span aria-hidden="true">${sealInk('growth')} 공부, ${sealInk('money')} 돈, ${sealInk('health')} 몸을 뜻해요</span><span class="seal-sr">세 그림은 성장, 자금, 건강 공간의 표시예요</span></b><small>그림을 길게 누르면 뜻이 나와요</small>`;
  return `<div class="seal-intro" role="note">
    <span class="seal-intro-marks">${SEAL_ORDER.map((k) => seal(k, { size: 's' })).join('')}</span>
    <span class="seal-intro-tx">${tx}</span>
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
  el.innerHTML = `${seal(k, { size: 'l', solid: true })}<span class="seal-tip-tx"><b>${m.name}</b><small>${m.meaning}</small></span>`;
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
