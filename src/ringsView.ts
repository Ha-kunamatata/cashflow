// ════════════════════════════════════════════════════════
// ringsView.ts — 허브 맨 위의 "오늘의 잘살자 링"과 설명 시트, 공유 이미지
//  계산은 rings.ts(순수 함수), 여기서는 데이터를 모아 그리고 행동으로 잇는다.
//  · 링: 바깥부터 智, 金, 體. 허브를 열 때와 다시 돌아올 때 지난 값에서 지금 값으로 찬다
//  · 링을 누르면 무엇으로 차는지 한 줄 설명과 채우는 버튼
//  · 이번 주 작은 링 일곱 개, 세 링 모두 채운 연속 일수
//  · 처음으로 세 링이 다 찬 날 한 번만 축하(토스트, 진동)
// ════════════════════════════════════════════════════════
import { PICTO_PATHS } from './pictos';
import './styles/rings.css';
import * as D from './health/date';
import * as R from './rings';
import { state, save } from './state';
import { getHealth } from './health/store';
import { getGrowth, openGrowth, openStudyTimer } from './growth';
import { openHealth, openHealthCard, openWeightEntry, openWorkoutEntry } from './health';
import { isBalanceHidden } from './balanceMask';
import { openLedgerItemForm } from './ui';
import { escapeHtml, openSheet, closeSheet, toast, showBadge } from './utils';
import { icon } from './money/icons';
import { hubDate } from './hub';
import { drawRingsImage, shareCanvas } from './money/shareCanvas';
import { seal, sealInk, stamp } from './seal';

const SHEET = 'rings-sheet';
const SHARE = 'rings-share';
const AMOUNT_KEY = 'jalsalja_share_amounts'; // 결산 공유와 같은 "금액도 보이기"
const FORMAT_KEY = 'jalsalja_rings_format';
const DOW_MON = '월화수목금토일';

const safe = <T>(fn: () => T, fallback: T): T => {
  try { return fn(); } catch { return fallback; }
};
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id: string) => document.getElementById(id);
const uid = () => safe(() => localStorage.getItem('cashflow_uid') || 'local', 'local');

export function ringContext(): R.RingContext {
  return R.makeRingContext({
    growth: safe(getGrowth, null),
    health: safe(getHealth, null),
    ledger: state.ledgerData || {},
    entries: state.entries || [],
    budgets: state.budgets || {},
    noSpendDays: state.noSpendDays || [],
    hidden: isBalanceHidden(),
  });
}

// ───────── 그림 ─────────

/** 바깥부터 智, 金, 體. viewBox 100 기준 반지름 */
const RADII: Record<R.RingKey, number> = { growth: 44, money: 31.5, health: 19 };
const STROKE = 10;

function arc(key: R.RingKey, p: number, from: number | null, over = false): string {
  const r = RADII[key];
  const start = from == null ? p : from;
  return `<g class="rg-ring rg-${key}${over ? ' over' : ''}">
    <circle class="rg-track" cx="50" cy="50" r="${r}" stroke-width="${STROKE}"/>
    <circle class="rg-arc${start <= 0 ? ' zero' : ''}" cx="50" cy="50" r="${r}" stroke-width="${STROKE}" pathLength="100"
      stroke-dasharray="100 100" stroke-dashoffset="${(100 - start * 100).toFixed(2)}" data-p="${p.toFixed(4)}"
      transform="rotate(-90 50 50)"/>
  </g>`;
}

/** 세 링 그림. from이 있으면 그 값에서 시작해 나중에 data-p로 움직인다 */
function ringsSvg(day: R.DayRings, opts: { cls: string; label?: string; from?: Partial<Record<R.RingKey, number>> | null }): string {
  const a11y = opts.label ? `role="img" aria-label="${escapeHtml(opts.label)}"` : 'aria-hidden="true"';
  return `<svg class="${opts.cls}" viewBox="0 0 100 100" ${a11y} focusable="false">
    ${R.RING_ORDER.map((k) => arc(k, day[k].progress, opts.from ? opts.from[k] ?? 0 : null, day[k].raw > 1)).join('')}
    ${day.allClosed ? '<path class="rg-done" d="M42.5 50.5l5 5 10-11"/>' : ''}
  </svg>`;
}

/** 시트의 링 하나 */
function singleSvg(r: R.Ring): string {
  return `<svg class="rg-one" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <g class="rg-ring rg-${r.key}${r.raw > 1 ? ' over' : ''}">
      <circle class="rg-track" cx="50" cy="50" r="40" stroke-width="16"/>
      <circle class="rg-arc${r.progress <= 0 ? ' zero' : ''}" cx="50" cy="50" r="40" stroke-width="16" pathLength="100"
        stroke-dasharray="100 100" stroke-dashoffset="${(100 - r.progress * 100).toFixed(2)}" transform="rotate(-90 50 50)"/>
    </g>
    <svg x="35" y="35" width="30" height="30" viewBox="0 0 24 24" class="rg-one-seal" fill="none" stroke-linecap="round" stroke-linejoin="round">${PICTO_PATHS[r.key]}</svg>
  </svg>`;
}

const pct = (r: R.Ring) => `${Math.round(r.progress * 100)}%`;

function legendRow(r: R.Ring): string {
  return `<li><button type="button" class="rg-leg rg-${r.key}${r.closed ? ' closed' : ''}" data-rg="${r.key}"
      aria-label="${R.RING_NAME[r.key]} 링 ${pct(r)}, ${escapeHtml(r.status)}. 눌러서 채우는 방법 보기">
    ${seal(r.key, { size: 'm', cls: 'rg-seal' })}
    <span class="rg-leg-tx" aria-hidden="true"><b>${R.RING_NAME[r.key]}</b><small>${escapeHtml(r.short)}</small></span>
    <span class="rg-leg-pct" aria-hidden="true">${r.closed ? icon('check', 15, 2.6) : pct(r)}</span>
  </button></li>`;
}

/** 작은 링 일곱 개 (주간 잘살자 시트도 같이 쓴다) */
export function weekStrip(week: R.WeekDay[]): string {
  return `<ol class="rg-week" aria-label="이번 주 링">${week.map((d) => {
    const label = `${D.label(d.date)}${d.rings ? `, ${d.rings.allClosed ? '세 링 모두 채움' : `공부 ${pct(d.rings.growth)}, 돈 기록 ${pct(d.rings.money)}, 몸 ${pct(d.rings.health)}`}` : ', 아직 오지 않은 날'}`;
    const fig = d.rings
      ? ringsSvg(d.rings, { cls: 'rg-mini' })
      : '<svg class="rg-mini future" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="31.5" stroke-width="34"/></svg>';
    return `<li class="${d.isToday ? 'today' : ''}${d.rings?.allClosed ? ' all' : ''}" aria-label="${escapeHtml(label)}"${d.isToday ? ' aria-current="date"' : ''}>
      ${fig}<span aria-hidden="true">${DOW_MON[d.index]}</span>
    </li>`;
  }).join('')}</ol>`;
}

// ───────── 허브에 그리기 ─────────

/** 지난번에 보여 준 값 (같은 날 안에서만). 처음 열면 0에서 찬다 */
let shown: { day: string; p: Record<R.RingKey, number> } | null = null;
let lastDay: R.DayRings | null = null;

const PARTY_KEY = () => `jalsalja_rings_party_${uid()}`;

function celebrate(day: R.DayRings) {
  if (!day.allClosed) return;
  let seen = '';
  try { seen = localStorage.getItem(PARTY_KEY()) || ''; } catch { /* 저장소 없음 */ }
  if (seen === day.date) return;
  try { localStorage.setItem(PARTY_KEY(), day.date); } catch { /* 저장소 없음 */ }
  setTimeout(() => {
    toast('세 링을 모두 채웠어요. 오늘 잘 살았어요', { tone: 'good' });
    try { if (!reduceMotion() && typeof navigator.vibrate === 'function') navigator.vibrate([16, 60, 16]); } catch { /* 진동 없음 */ }
    $('hub-rings')?.classList.add('party');
    setTimeout(() => $('hub-rings')?.classList.remove('party'), 1400);
  }, reduceMotion() ? 0 : 900);
}

export function renderRings() {
  const el = $('hub-rings');
  if (!el) return;
  const ctx = ringContext();
  const tk = D.today();
  const day = R.dayRings(ctx, tk);
  const week = safe(() => R.weekRings(ctx, tk), []);
  const streak = safe(() => R.allClosedStreak(ctx, tk), { count: 0, alive: false });
  const sum = R.ringsSummary(day);
  lastDay = day;

  const motion = !reduceMotion();
  const from = motion ? (shown && shown.day === tk ? shown.p : { growth: 0, money: 0, health: 0 }) : null;
  const justClosed = R.RING_ORDER.filter((k) => shown && shown.day === tk && shown.p[k] < 1 && day[k].progress >= 1);
  shown = { day: tk, p: { growth: day.growth.progress, money: day.money.progress, health: day.health.progress } };

  const streakTxt = streak.count >= 1
    ? `세 링 모두 채운 날 <b>${streak.count}일</b> 연속${streak.alive ? '' : ', 오늘도 이어 가요'}`
    : '세 링을 다 채우면 연속 기록이 시작돼요';

  el.innerHTML = `
    <h2 class="rg-h" id="rg-h">오늘의 잘살자</h2>
    <div class="rg-top">
      <button type="button" class="rg-fig" data-rg="first" aria-describedby="rg-line">
        ${ringsSvg(day, { cls: 'rg-big', label: R.ringsA11y(day), from })}
      </button>
      <ul class="rg-legend">${R.RING_ORDER.map((k) => legendRow(day[k])).join('')}</ul>
    </div>
    <p class="rg-line${day.allClosed ? ' all' : ''}" id="rg-line"><b>${escapeHtml(sum.title)}</b><small>${sum.mark ? sealInk(sum.mark, '', 'auto') : ''}${escapeHtml(sum.sub)}</small></p>
    ${week.length ? weekStrip(week) : ''}
    <div class="rg-foot">
      <span class="rg-streak">${streakTxt}</span>
      <button type="button" class="rg-share" data-rg="share">${icon('upload', 15, 2)}공유</button>
    </div>`;

  justClosed.forEach((k) => {
    el.querySelector(`.rg-big .rg-${k}`)?.classList.add('just');
    // 링이 닫히는 순간 범례의 도장을 한 번 찍는다 (링이 다 찬 뒤)
    stamp(el.querySelector(`.rg-leg[data-rg="${k}"] .seal`), 1050);
  });
  if (from) {
    const arcs = [...el.querySelectorAll<SVGCircleElement>('.rg-big .rg-arc')];
    void el.getBoundingClientRect(); // 시작 값을 한 번 그린 뒤 움직인다
    requestAnimationFrame(() => arcs.forEach((a, i) => {
      const p = Number(a.dataset.p) || 0;
      a.style.transitionDelay = `${i * 110}ms`;
      a.classList.toggle('zero', p <= 0);
      a.setAttribute('stroke-dashoffset', (100 - p * 100).toFixed(2));
    }));
  }
  celebrate(day);
  // 시트가 열려 있으면 같이 바꾼다
  if ($(SHEET)?.classList.contains('show')) paintSheet();
}

// ───────── 설명 시트 ─────────

let sheetKey: R.RingKey = 'growth';

function ensureSheet() {
  if ($(SHEET)) return;
  const el = document.createElement('div');
  el.className = 'sheet-overlay';
  el.id = SHEET;
  el.innerHTML = `
    <div class="sheet-panel rg-sheet" role="dialog" aria-modal="true" aria-labelledby="rg-sheet-h">
      <div class="sheet-handle"></div>
      <div class="sheet-title" id="rg-sheet-h">오늘의 링</div>
      <div class="rg-tabs" role="tablist" aria-label="링 고르기">
        ${R.RING_ORDER.map((k) => `<button type="button" role="tab" class="rg-tab rg-${k}" data-rg-tab="${k}" aria-controls="rg-sheet-body">${sealInk(k)}${R.RING_NAME[k]}</button>`).join('')}
      </div>
      <div id="rg-sheet-body" role="tabpanel" aria-labelledby="rg-sheet-h"></div>
      <button type="button" class="sheet-close-btn" data-rg-act="close">닫기</button>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', onSheetClick);
}

function partRow(p: R.RingPart): string {
  const d = Math.max(0, Math.min(1, p.done));
  const cls = d >= 1 ? 'done' : d > 0 ? 'part' : '';
  return `<li class="${cls}">
    <span class="rg-chk" aria-hidden="true">${d >= 1 ? icon('check', 13, 3) : ''}</span>
    <span class="rg-part-tx">${escapeHtml(p.label)}${p.weight < 1 ? `<small>${Math.round(p.weight * 100)}%</small>` : ''}</span>
    <span class="rg-part-v">${d >= 1 ? '했어요' : d > 0 ? `${Math.round(d * 100)}%` : '아직'}</span>
  </li>`;
}

function paintSheet() {
  const body = $('rg-sheet-body');
  if (!body) return;
  const day = lastDay || R.dayRings(ringContext(), D.today());
  const r = day[sheetKey];
  document.querySelectorAll<HTMLElement>(`#${SHEET} [data-rg-tab]`).forEach((b) => {
    const on = b.dataset.rgTab === sheetKey;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
  });
  body.innerHTML = `
    <div class="rg-sheet-hd rg-${r.key}">
      ${singleSvg(r)}
      <div class="rg-sheet-num">
        <small>${sealInk(r.key)} ${R.RING_NAME[r.key]} 링</small>
        <b>${r.closed ? '다 채웠어요' : pct(r)}</b>
        <span>${escapeHtml(r.status)}</span>
      </div>
    </div>
    <ul class="rg-parts">${r.parts.map(partRow).join('')}</ul>
    <p class="rg-rule"><b>이렇게 차요</b>${escapeHtml(r.rule)}</p>
    <div class="rg-acts">${r.actions.map((a, i) => `<button type="button" class="${i === 0 ? 'rg-act-main' : 'rg-act'}${a.id === 'nospend' ? ' nospend' : ''}" data-rg-act="${a.id}">${escapeHtml(a.label)}</button>`).join('')}</div>`;
}

export function openRingSheet(key: R.RingKey | 'first') {
  ensureSheet();
  const day = lastDay || R.dayRings(ringContext(), D.today());
  sheetKey = key === 'first' ? (R.RING_ORDER.find((k) => !day[k].closed) || 'growth') : key;
  paintSheet();
  openSheet(SHEET);
}

function navBudget() {
  (window as unknown as { _nav?: (p: string) => void })._nav?.('ledger');
  setTimeout(() => document.querySelector<HTMLElement>('.ledger-sub-tab[data-tab="budget"]')?.click(), 200);
}

const RUN: Record<Exclude<R.RingAction['id'], 'nospend'>, () => void> = {
  study: openStudyTimer,
  review: () => openGrowth('review'),
  spend: () => openLedgerItemForm(D.today(), null),
  budget: navBudget,
  exercise: () => openHealth('today'),
  workout: openWorkoutEntry,
  weight: openWeightEntry,
  water: () => openHealthCard('water'),
};

function toggleNoSpend() {
  const tk = D.today();
  state.noSpendDays = R.toggleNoSpend(state.noSpendDays, tk);
  save();
  const on = state.noSpendDays.includes(tk);
  toast(on ? '오늘은 지출 없는 날로 적었어요' : '지출 없음 표시를 지웠어요');
  renderRings();
  paintSheet();
}

function onSheetClick(e: Event) {
  const t = e.target as HTMLElement;
  if (t.id === SHEET) { closeSheet(SHEET); return; }
  const tab = t.closest<HTMLElement>('[data-rg-tab]');
  if (tab) { sheetKey = tab.dataset.rgTab as R.RingKey; paintSheet(); return; }
  const act = t.closest<HTMLElement>('[data-rg-act]')?.dataset.rgAct;
  if (!act) return;
  if (act === 'close') { closeSheet(SHEET); return; }
  if (act === 'nospend') { toggleNoSpend(); return; }
  const run = RUN[act as keyof typeof RUN];
  // 시트 기록을 다 되감은 뒤에 다음 화면을 연다 (뒤로가기가 꼬이지 않게)
  if (run) closeSheet(SHEET, run);
}

function onSheetKey(e: KeyboardEvent) {
  const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-rg-tab]');
  if (!tab || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
  const i = R.RING_ORDER.indexOf(sheetKey);
  sheetKey = R.RING_ORDER[(i + (e.key === 'ArrowRight' ? 1 : 2)) % 3];
  paintSheet();
  document.querySelector<HTMLElement>(`#${SHEET} [data-rg-tab="${sheetKey}"]`)?.focus();
}

// ───────── 공유 ─────────

let canvas: HTMLCanvasElement | null = null;
const showAmounts = () => safe(() => localStorage.getItem(AMOUNT_KEY) === '1', false);
const shareFormat = (): 'story' | 'square' => (safe(() => localStorage.getItem(FORMAT_KEY), null) === 'square' ? 'square' : 'story');

function ensureShare() {
  if ($(SHARE)) return;
  const el = document.createElement('div');
  el.className = 'sheet-overlay yr-overlay';
  el.id = SHARE;
  el.innerHTML = `
    <div class="yr-panel ms-panel rg-share-panel" role="dialog" aria-modal="true" aria-labelledby="rg-share-h">
      <header class="ms-top">
        <b id="rg-share-h">오늘의 잘살자 공유</b>
        <button type="button" class="ms-x" data-rs="close" aria-label="닫기">${icon('close', 22)}</button>
      </header>
      <div class="ms-body">
        <div class="ms-frame"><img id="rg-share-img" alt=""></div>
        <div class="rg-format" role="radiogroup" aria-label="이미지 모양">
          <button type="button" role="radio" data-rs-format="story">스토리 9:16</button>
          <button type="button" role="radio" data-rs-format="square">정사각형</button>
        </div>
        <label class="ms-row" id="rg-share-amt-row">
          <span><b>금액도 보이기</b><small>끄면 금액 없이 예산 안인지만 보여요</small></span>
          <button type="button" class="lock-switch" id="rg-share-amt" role="switch" aria-checked="false" aria-label="금액도 보이기"></button>
        </label>
      </div>
      <footer class="ms-foot">
        <button type="button" class="imp-primary" data-rs="share">${icon('upload', 18)}공유하기</button>
      </footer>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', onShareClick);
}

async function paintShare() {
  const ctx = ringContext();
  const tk = D.today();
  const day = R.dayRings(ctx, tk);
  const on = showAmounts();
  const fmt = shareFormat();
  const hasAmounts = day.money.parts.length > 1 && day.money.parts[0].done >= 1 && !ctx.noSpend.has(tk);
  const row = $('rg-share-amt-row');
  if (row) row.hidden = !hasAmounts;
  $('rg-share-amt')?.setAttribute('aria-checked', String(on));
  document.querySelectorAll<HTMLElement>(`#${SHARE} [data-rs-format]`).forEach((b) => b.setAttribute('aria-checked', String(b.dataset.rsFormat === fmt)));
  const lines = R.shareLines(ctx, day, on && hasAmounts);
  const streak = R.allClosedStreak(ctx, tk).count;
  canvas = await drawRingsImage({
    format: fmt,
    date: hubDate(new Date()),
    rings: R.RING_ORDER.map((k) => ({ mark: R.RING_SEAL[k], progress: day[k].progress, over: day[k].raw > 1 })),
    lines,
    footer: streak >= 1 ? `세 링 모두 채운 날 ${streak}일 연속` : day.allClosed ? '세 링을 모두 채웠어요' : '내일도 잘 살아봐요',
  });
  const img = $('rg-share-img') as HTMLImageElement | null;
  if (img) {
    img.src = canvas.toDataURL('image/png');
    img.classList.toggle('sq', fmt === 'square');
    img.alt = `오늘의 잘살자, ${R.ringsA11y(day)} ${lines.join(', ')}`;
  }
}

async function openShare() {
  ensureShare();
  canvas = null;
  openSheet(SHARE);
  try { await paintShare(); } catch { showBadge('이미지를 만들지 못했어요'); }
}

async function onShareClick(e: Event) {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-rs], [data-rs-format], #rg-share-amt');
  if (!t) { if ((e.target as HTMLElement).id === SHARE) closeSheet(SHARE); return; }
  if (t.id === 'rg-share-amt') {
    e.preventDefault();
    try { localStorage.setItem(AMOUNT_KEY, showAmounts() ? '0' : '1'); } catch { /* 무시 */ }
  } else if (t.dataset.rsFormat) {
    try { localStorage.setItem(FORMAT_KEY, t.dataset.rsFormat); } catch { /* 무시 */ }
  } else if (t.dataset.rs === 'close') { closeSheet(SHARE); return; }
  else if (t.dataset.rs === 'share') {
    if (!canvas) return;
    (t as HTMLButtonElement).disabled = true;
    try { await shareCanvas(canvas, `jalsalja-today-${D.today()}.png`, '오늘의 잘살자'); }
    catch { showBadge('이미지를 만들지 못했어요'); }
    finally { (t as HTMLButtonElement).disabled = false; }
    return;
  }
  try { await paintShare(); } catch { showBadge('이미지를 만들지 못했어요'); }
}

// ───────── 연결 ─────────

let bound = false;
export function initRings() {
  if (bound) return;
  bound = true;
  $('hub-rings')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rg]');
    if (!b) return;
    const k = b.dataset.rg!;
    if (k === 'share') void openShare();
    else openRingSheet(k as R.RingKey | 'first');
  });
  document.addEventListener('keydown', (e) => { if ($(SHEET)?.classList.contains('show')) onSheetKey(e); });
}
