// ════════════════════════════════════════════════════════
// storyView.ts — 잘살자 결산 스토리 화면 (인스타그램 스토리처럼 넘겨 보기)
//  카드 고르기는 yearStory.ts(순수 함수), 여기서는 데이터를 모아 그리고 넘긴다.
//  위쪽 진행 막대, 오른쪽을 누르면 다음, 왼쪽은 이전, 꾹 누르면 멈춤,
//  아래로 쓸거나 X나 Esc로 닫기. 5초마다 저절로 넘어가고, 움직임 줄이기면 손으로만.
//  카드마다 1080 x 1920 이미지로 저장, 공유할 수 있다.
// ════════════════════════════════════════════════════════
import './styles/story.css';
import { state } from './state';
import { getHealth } from './health/store';
import { getGrowth } from './growth';
import { isBalanceHidden } from './balanceMask';
import { escapeHtml as esc, fmtShort, openSheet, closeSheet, onSheetClose, showBadge, dateKey } from './utils';
import { icon } from './money/icons';
import { getMonthCashflow } from './money/ledgerData';
import { reviewYearFor } from './yearReview';
import { buildYearStory, hasStoryCards, type StoryCard, type YearStory } from './yearStory';
import { makeRingContext, dayRings } from './rings';
import { drawStoryImage, shareCanvas } from './money/shareCanvas';

const ID = 'year-story';
const AMOUNT_KEY = 'jalsalja_share_amounts'; // 결산 공유와 같은 "금액도 보이기"
const DWELL = 5000;

const safe = <T>(fn: () => T, fallback: T): T => {
  try { return fn(); } catch { return fallback; }
};
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(`#${ID} ${sel}`);

/** 금액은 공유 "금액도 보이기"가 켜져 있고 잔고 숨기기가 꺼져 있을 때만 */
function showAmounts(): boolean {
  if (isBalanceHidden()) return false;
  try { return localStorage.getItem(AMOUNT_KEY) === '1'; } catch { return false; }
}

/** 스토리를 보여 주는 때: 12월 1일부터 1월 31일까지 */
export const inStorySeason = (today = new Date()) => today.getMonth() === 11 || today.getMonth() === 0;

/** 세 링을 모두 채운 날. 공부나 복습이 있는 날만 계산한다 (없으면 智 링이 못 찬다) */
function closedRingDays(year: number, upTo: string): string[] {
  const growth = safe(getGrowth, null);
  if (!growth) return [];
  const ctx = makeRingContext({
    growth, health: safe(getHealth, null), ledger: state.ledgerData || {}, entries: state.entries || [],
    budgets: state.budgets || {}, noSpendDays: state.noSpendDays || [], hidden: true,
  });
  const days = new Set<string>();
  for (const [d, list] of Object.entries(growth.sessions || {})) if ((list || []).length) days.add(d);
  for (const r of growth.reviewLog || []) if (r?.d) days.add(r.d);
  const first = `${year}-01-01`;
  return [...days].filter((d) => d >= first && d <= upTo).filter((d) => safe(() => dayRings(ctx, d).allClosed, false));
}

/** 지금 데이터로 스토리 만들기. quick이면 발견과 링은 건너뛴다 (배너용) */
export function currentStory(today = new Date(), quick = false): YearStory {
  const year = reviewYearFor(today);
  const yearEnd = `${year}-12-31`;
  const tk = dateKey(today);
  const upTo = tk < yearEnd ? tk : yearEnd;
  return buildYearStory({
    year, today,
    ledger: state.ledgerData || {},
    health: safe(getHealth, null),
    growth: safe(getGrowth, null),
    cashflow: Array.from({ length: 12 }, (_, m) => safe(() => getMonthCashflow(year, m), null)),
    ringDays: quick ? null : safe(() => closedRingDays(year, upTo), []),
    showAmounts: showAmounts(),
    fmt: fmtShort,
    findings: !quick,
  });
}

/** 스토리를 열 만한가 (철이고, 사실 카드가 둘 이상) */
export function hasStory(today = new Date()): boolean {
  return inStorySeason(today) && safe(() => hasStoryCards(currentStory(today, true)), false);
}

// ───────── 상태 ─────────

let story: YearStory | null = null;
let index = 0;
let paused = false;   // 꾹 누르기, 화면 숨김, 공유 중
let userPaused = false; // 멈춤 단추
let manual = false;   // 움직임 줄이기: 저절로 넘어가지 않는다
let holdTimer = 0;
let held = false;
let downAt: { x: number; y: number; t: number } | null = null;
let dragY = 0;
let detail: ((year: number) => void) | null = null;

const PAUSE_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
const PLAY_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>';

function ensure() {
  if (document.getElementById(ID)) return;
  const el = document.createElement('div');
  el.className = 'sheet-overlay ys-overlay';
  el.id = ID;
  el.innerHTML = `
    <div class="ys-panel" role="dialog" aria-modal="true" aria-roledescription="스토리" aria-label="결산 스토리">
      <div class="ys-bars" aria-hidden="true"></div>
      <header class="ys-top">
        <span class="ys-brand"><b>잘살자</b> <span class="ys-year"></span></span>
        <button type="button" class="ys-btn" data-ys="pause" aria-label="일시정지">${PAUSE_SVG}</button>
        <button type="button" class="ys-btn" data-ys="close" aria-label="닫기">${icon('close', 22)}</button>
      </header>
      <div class="ys-stage">
        <div class="ys-card" aria-live="polite" aria-atomic="true"></div>
        <button type="button" class="ys-tap ys-prev" data-ys="prev" aria-label="이전 카드"></button>
        <button type="button" class="ys-tap ys-next" data-ys="next" aria-label="다음 카드"></button>
      </div>
      <footer class="ys-foot"></footer>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', onClick);
  const stage = el.querySelector<HTMLElement>('.ys-stage')!;
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('keydown', onKey);
  el.querySelector('.ys-bars')!.addEventListener('animationend', (e) => {
    if ((e.target as HTMLElement).classList.contains('on')) go(1, true);
  });
}

/**
 * 결산 스토리 열기.
 * @param onDetail 마지막 카드의 "자세히 보기" (연말 결산 화면 열기)
 */
export function openYearStory(onDetail?: (year: number) => void) {
  ensure();
  detail = onDetail || null;
  story = currentStory();
  index = 0;
  paused = false; userPaused = false; held = false;
  manual = reduceMotion();
  const el = document.getElementById(ID)!;
  el.classList.toggle('manual', manual);
  $('.ys-year')!.textContent = `${story.year}년 결산`;
  $('.ys-panel')!.setAttribute('aria-label', `${story.year}년 결산 스토리`);
  $<HTMLButtonElement>('[data-ys="pause"]')!.hidden = manual;
  $('.ys-bars')!.innerHTML = story.cards.map(() => '<span><i></i></span>').join('');
  render();
  openSheet(ID);
  onSheetClose(ID, () => { story = null; document.removeEventListener('visibilitychange', onVis); });
  document.addEventListener('visibilitychange', onVis);
  // 초점은 "다음 카드"에: 엔터만 눌러도 넘길 수 있게
  setTimeout(() => $<HTMLButtonElement>('.ys-next')?.focus({ preventScroll: true }), 300);
}

export function closeYearStory() { closeSheet(ID); }

function onVis() { setPaused(document.hidden); }

// ───────── 그리기 ─────────

const SPACE_CLS: Record<StoryCard['space'], string> = { growth: 'sp-g', money: 'sp-m', health: 'sp-h', all: 'sp-all' };

const SEAL_CLS: Record<string, string> = { '智': 's-g', '金': 's-m', '體': 's-h' };

function cardHtml(c: StoryCard, i: number, n: number): string {
  const seals = [...c.seal].map((s) => `<i class="${SEAL_CLS[s] || ''}">${s}</i>`).join('');
  const big = c.sentence
    ? `<p class="ys-big ys-sentence">${esc(c.big)}</p>`
    : `<p class="ys-big${c.big.length > 6 ? ' long' : ''}${c.id === 'summary' ? ' title' : ''}"><span class="ys-num">${esc(c.big)}</span>${c.unit ? `<span class="ys-unit">${esc(c.unit)}</span>` : ''}</p>`;
  const water = c.seal.length === 1 ? c.seal : c.id === 'finding' ? [...c.seal][0] : '';
  const chips = c.chips?.length
    ? `<ul class="ys-chips">${c.chips.map((x) => `<li><i class="${SEAL_CLS[x.seal] || ''}" aria-hidden="true">${x.seal}</i>${esc(x.text)}</li>`).join('')}</ul>`
    : '';
  return `
    <div class="ys-inner ${SPACE_CLS[c.space]}" data-card="${c.id}">
      ${water ? `<span class="ys-water" aria-hidden="true">${water}</span>` : ''}
      <p class="ys-sr">${i + 1}번째 카드, 모두 ${n}장.</p>
      <p class="ys-seals" aria-hidden="true">${seals}</p>
      <p class="ys-kicker">${esc(c.kicker)}</p>
      ${big}
      <p class="ys-line">${esc(c.line)}</p>
      ${chips}
      ${c.note ? `<p class="ys-note">${esc(c.note)}</p>` : ''}
    </div>`;
}

function render() {
  if (!story) return;
  const n = story.cards.length;
  const c = story.cards[index];
  const card = $('.ys-card')!;
  card.innerHTML = cardHtml(c, index, n);
  const panel = $('.ys-panel')!;
  panel.dataset.space = c.space;
  // 진행 막대: 지난 카드는 꽉, 지금 카드는 차오르고, 남은 카드는 비어 있다
  $('.ys-bars')!.querySelectorAll('span').forEach((s, i) => {
    s.className = i < index ? 'done' : i === index ? 'now' : '';
    const bar = s.firstElementChild as HTMLElement;
    bar.classList.remove('on');
    if (i === index && !manual) { void bar.offsetWidth; bar.style.animationDuration = `${DWELL}ms`; bar.classList.add('on'); }
  });
  const last = index === n - 1;
  $('.ys-foot')!.innerHTML = `
    <button type="button" class="ys-share" data-ys="share">${icon('upload', 18)}${last ? '칭호 카드 저장하기' : '이 카드 저장하기'}</button>
    ${last ? `<button type="button" class="ys-detail" data-ys="detail">자세히 보기${icon('chev', 16)}</button>` : ''}`;
  $<HTMLButtonElement>('.ys-prev')!.disabled = index === 0;
  $<HTMLButtonElement>('.ys-next')!.setAttribute('aria-label', last ? '처음부터 다시 보기' : '다음 카드');
  applyPause();
}

function go(step: number, auto = false) {
  if (!story) return;
  const n = story.cards.length;
  const next = index + step;
  if (next < 0) return;
  if (next >= n) {
    // 저절로는 마지막에서 멈추고, 누르면 처음으로
    if (auto) { setPaused(true, true); return; }
    index = 0;
  } else index = next;
  render();
}

function applyPause() {
  const on = paused || userPaused;
  document.getElementById(ID)?.classList.toggle('paused', on);
  const b = $<HTMLButtonElement>('[data-ys="pause"]');
  if (b) {
    b.innerHTML = userPaused ? PLAY_SVG : PAUSE_SVG;
    b.setAttribute('aria-label', userPaused ? '이어서 보기' : '일시정지');
    b.setAttribute('aria-pressed', String(userPaused));
  }
}

function setPaused(v: boolean, user = false) {
  if (user) userPaused = v; else paused = v;
  applyPause();
}

// ───────── 손가락 ─────────

function onDown(e: PointerEvent) {
  if (e.button > 0) return;
  downAt = { x: e.clientX, y: e.clientY, t: Date.now() };
  held = false;
  dragY = 0;
  clearTimeout(holdTimer);
  holdTimer = window.setTimeout(() => { held = true; setPaused(true); }, 220);
}

function onMove(e: PointerEvent) {
  if (!downAt) return;
  const dy = e.clientY - downAt.y, dx = e.clientX - downAt.x;
  if (Math.abs(dx) > 12 || Math.abs(dy) > 12) { clearTimeout(holdTimer); if (!held) { held = true; setPaused(true); } }
  if (dy > 0 && Math.abs(dy) > Math.abs(dx)) {
    dragY = dy;
    const p = $('.ys-panel');
    if (p) { p.style.transition = 'none'; p.style.transform = `translateY(${Math.min(dy, 400) * 0.6}px)`; }
  }
}

function onUp() {
  clearTimeout(holdTimer);
  const p = $('.ys-panel');
  if (p) { p.style.transition = ''; p.style.transform = ''; }
  if (downAt && dragY > 90) { downAt = null; closeYearStory(); return; }
  downAt = null;
  if (held) { setPaused(false); setTimeout(() => { held = false; }, 0); }
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
}

async function onClick(e: Event) {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-ys]');
  if (!t || !story) return;
  const a = t.dataset.ys;
  // 꾹 누르기나 쓸기가 끝난 뒤의 클릭은 넘기기로 치지 않는다
  if ((a === 'next' || a === 'prev') && held) { held = false; return; }
  if (a === 'next') go(1);
  else if (a === 'prev') go(-1);
  else if (a === 'close') closeYearStory();
  else if (a === 'pause') setPaused(!userPaused, true);
  else if (a === 'detail') {
    const year = story.year;
    closeSheet(ID, () => detail?.(year));
  } else if (a === 'share') await share(t as HTMLButtonElement);
}

/** 지금 카드를 이미지로 */
export async function storyCanvas(s: YearStory, i: number): Promise<HTMLCanvasElement> {
  return drawStoryImage({ card: s.cards[i], year: s.year, index: i, total: s.cards.length });
}

async function share(btn: HTMLButtonElement) {
  if (!story) return;
  const s = story, i = index;
  btn.disabled = true;
  setPaused(true);
  try {
    const canvas = await storyCanvas(s, i);
    await shareCanvas(canvas, `jalsalja-${s.year}-story-${i + 1}.png`, `${s.year}년 잘살자 결산`);
  } catch {
    showBadge('이미지를 만들지 못했어요');
  } finally {
    btn.disabled = false;
    setPaused(false);
  }
}
