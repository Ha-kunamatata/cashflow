// ════════════════════════════════════════════════════════
// weeklyView.ts — 주간 잘살자 한 문장: 알림 예약, 허브 카드, 시트, 공유, 설정
//  문장 고르기는 weekly.ts(순수 함수). 여기서는 데이터를 모으고 그린다.
//  - 앱을 열거나 기록이 바뀌면 다음 보낼 날의 알림을 다시 계산해 예약 목록(캐시)에 적는다.
//    서비스 워커가 주기적 동기화로 깨어나 그 시각이 지나면 보낸다 (안드로이드 크롬, 설치한 앱).
//    지원 안 하는 브라우저는 앱을 열 때 보낼 때가 지났으면 그때 보낸다.
//  - 허브: 일요일 저녁부터 월요일까지 작은 카드
//  - 시트: 한 문장, 아래 줄들, 이번 주 작은 링, 공유, 주간 결산으로
// ════════════════════════════════════════════════════════
import './styles/weekly.css';
import * as W from './weekly';
import * as R from './rings';
import { state } from './state';
import { getHealth } from './health/store';
import { getGrowth } from './growth';
import { isBalanceHidden } from './balanceMask';
import { escapeHtml, openSheet, closeSheet, showBadge, dateKey } from './utils';
import { icon } from './money/icons';
import { ringContext, weekStrip } from './ringsView';
import { periodTitle, periodRange, periodOf, addDays } from './review';
import { drawWeeklyImage, shareCanvas } from './money/shareCanvas';
import { openReview } from './money/review';
import { seal as sealMark, sealInk, sealKey, SEAL_ORDER } from './seal';

const PREF_KEY = 'jalsalja_weekly_pref';
const LOG_KEY = () => `jalsalja_weekly_log_${uid()}`;
const CARD_KEY = 'jalsalja_weekly_card';
const SENT_KEY = 'jalsalja_weekly_sent';
const AMOUNT_KEY = 'jalsalja_share_amounts'; // 결산, 링 공유와 같은 "금액도 보이기"
const SHEET = 'weekly-sheet';
const SHARE = 'weekly-share';
const DOW_MON = '월화수목금토일';

const $ = (id: string) => document.getElementById(id);
const safe = <T>(fn: () => T, fallback: T): T => { try { return fn(); } catch { return fallback; } };
const uid = () => safe(() => localStorage.getItem('cashflow_uid') || 'local', 'local');
const readJson = <T>(k: string, fb: T): T => safe(() => { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fb; }, fb);
const writeJson = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장소 없음 */ } };

// ───────── 설정 ─────────

export const weeklyPrefs = (): W.WeeklyPrefs => W.normalizePrefs(readJson(PREF_KEY, null));
function savePrefs(p: W.WeeklyPrefs) { writeJson(PREF_KEY, p); }

const notifState = (): 'unsupported' | NotificationPermission =>
  typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;

// ───────── 계산 ─────────

function data(): W.WeeklyData {
  const ctx = safe(ringContext, null);
  return {
    ledger: state.ledgerData || {},
    health: safe(getHealth, null),
    growth: safe(getGrowth, null),
    allClosed: (d) => (ctx ? R.dayRings(ctx, d).allClosed : false),
  };
}

/** 주 하나를 계산하고 고른 것을 기록한다 (다음 주에 같은 이야기를 피하려고) */
function compute(week: W.Week, hidden = isBalanceHidden(), d = data()): W.WeeklyResult {
  const log = readJson<Record<string, string>>(LOG_KEY(), {});
  const r = W.weeklyResult(d, week, dateKey(new Date()), { hidden, lastId: W.lastPick(log, week.first) });
  writeJson(LOG_KEY(), W.rememberPick(log, week.first, r.head?.id || null));
  writeJson(CARD_KEY, { uid: uid(), week: week.first, at: Date.now(), text: r.text, quiet: r.quiet, hidden });
  return r;
}

// ───────── 알림 예약 ─────────

let running = false;
let lastRun = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * 다음 보낼 날(그리고 아직 늦게라도 보낼 수 있는 지난 보낼 날)의 알림을 다시 적는다.
 * 보낼 때가 지났는데 아직 안 보냈으면 지금 보낸다 (주기적 동기화가 없는 브라우저).
 */
export async function refreshWeeklyNote(): Promise<void> {
  if (running) return;
  running = true;
  lastRun = Date.now();
  try {
    const S = await import('./notifySchedule');
    if (notifState() !== 'granted') return;
    const p = weeklyPrefs();
    if (!p.on) { await S.saveSchedule([], 'weekly'); return; }
    const now = new Date();
    const today = dateKey(now);
    const sends = [W.prevSendDate(p, now), W.nextSendDate(p, now)].filter((s) => addDays(s, 1) >= today);
    const d = data();
    const items: import('./notifySchedule').ScheduledNote[] = [];
    for (const s of [...new Set(sends)]) {
      const n = W.weeklyNote(compute(W.weekForSend(s), isBalanceHidden(), d), s, p);
      if (n && !items.some((x) => x.key === n.key)) items.push(n);
    }
    await S.saveSchedule(items, 'weekly');
    const sentHere = readJson<Record<string, string>>(SENT_KEY, {});
    for (const n of items) {
      if (!S.isDue(n, now, sentHere) || (await S.wasSent(n.key))) continue;
      sentHere[n.key] = today;
      writeJson(SENT_KEY, Object.fromEntries(Object.entries(sentHere).filter(([, v]) => v >= addDays(today, -60))));
      await S.showNote(n.key, n.title, n.body, n.url);
    }
  } catch { /* 알림은 없어도 앱은 돈다 */ } finally { running = false; }
}

/** 기록이 바뀔 때마다 부르되, 몇 분에 한 번만 계산한다 */
export function scheduleWeeklyRefresh(force = false) {
  if (notifState() !== 'granted') return;
  if (timer) return;
  const wait = force ? 300 : Math.max(2000, 3 * 60 * 1000 - (Date.now() - lastRun));
  timer = setTimeout(() => { timer = null; void refreshWeeklyNote(); }, wait);
}

// ───────── 허브 카드 ─────────

let cardTimer: ReturnType<typeof setTimeout> | null = null;

export function renderWeeklyCard() {
  const el = $('hub-weekly');
  if (!el) return;
  const week = W.hubCardWeek(new Date());
  if (!week) { el.innerHTML = ''; return; }
  const c = readJson<{ uid?: string; week?: string; at?: number; text?: string | null; quiet?: string | null; hidden?: boolean } | null>(CARD_KEY, null);
  const fresh = c && c.uid === uid() && c.week === week.first && c.hidden === isBalanceHidden() && Date.now() - (c.at || 0) < 10 * 60 * 1000;
  if (!fresh) {
    if (!cardTimer) cardTimer = setTimeout(() => { cardTimer = null; safe(() => compute(week), null); renderWeeklyCard(); }, 700);
    if (!c || c.week !== week.first) { el.innerHTML = ''; return; }
  }
  if (c!.quiet === 'none') { el.innerHTML = ''; return; }
  const sub = c!.text || '한 주를 한 화면에 모아 봤어요';
  el.innerHTML = `<button type="button" class="rv-entry wk-entry" data-wk-open="${week.first}">
      <span class="rv-entry-seals" aria-hidden="true">${SEAL_ORDER.map((k) => sealMark(k, { size: 's', solid: true, mark: 'auto' })).join('')}</span>
      <span class="rv-entry-txt"><b>이번 주 잘살자</b><small>${escapeHtml(sub)}</small></span>
      ${icon('chev', 18)}
    </button>`;
}

// ───────── 시트 ─────────

let shown: { week: W.Week; r: W.WeeklyResult } | null = null;

function ensureSheet() {
  if ($(SHEET)) return;
  const el = document.createElement('div');
  el.className = 'sheet-overlay yr-overlay';
  el.id = SHEET;
  el.innerHTML = `
    <div class="yr-panel rv-panel wk-panel" role="dialog" aria-modal="true" aria-labelledby="wk-title">
      <header class="rv-top">
        <button type="button" class="rv-icon" data-wk="close" aria-label="닫기">${icon('close', 22)}</button>
        <div class="rv-when"><b id="wk-title"></b><small id="wk-range"></small></div>
        <button type="button" class="rv-icon" data-wk="share" aria-label="이미지로 공유하기">${icon('upload', 20)}</button>
      </header>
      <div class="rv-body" id="wk-body"></div>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', onSheetClick);
}

const QUIET_TEXT: Record<NonNullable<W.WeeklyResult['quiet']>, string> = {
  early: '한 주가 조금 더 지나면 한 문장으로 모아 드릴게요',
  sparse: '이번 주는 한 문장으로 말할 만큼 기록이 모이지 않았어요',
  none: '이번 주는 아직 기록이 없어요',
};

/** 줄 앞 표시: 한자는 공간 도장(이름을 읽는다), '링'은 글자 그대로 */
function seal(mark: W.WeeklyLine['mark']): string {
  if (sealKey(mark)) return sealMark(mark, { size: 'm', label: true, mark: 'auto' });
  return `<span class="wk-seal wk-r" aria-hidden="true">${mark}</span>`;
}

function paint() {
  const body = $('wk-body');
  if (!body || !shown) return;
  const { week, r } = shown;
  const today = dateKey(new Date());
  const p = periodOf('week', week.first);
  $('wk-title')!.textContent = `${periodTitle(p, today)} 잘살자`;
  $('wk-range')!.textContent = periodRange(p);
  const share = document.querySelector<HTMLElement>(`#${SHEET} .rv-top [data-wk="share"]`);
  if (share) share.hidden = !r.text && !r.lines.length;
  const ctx = safe(ringContext, null);
  const strip = ctx ? safe(() => weekStrip(R.weekRings(ctx, today < week.last ? today : week.last)), '') : '';
  const marks = r.head?.marks || [];
  body.innerHTML = `
    <section class="rv-hero wk-hero">
      ${marks.length ? `<span class="wk-marks" aria-hidden="true">${marks.map((m) => sealInk(m, '', 'auto')).join('')}</span>` : ''}
      <p>${escapeHtml(r.text || QUIET_TEXT[r.quiet || 'sparse'])}</p>
      ${r.basis ? `<small>${escapeHtml(r.basis)}</small>` : ''}
    </section>
    ${r.lines.length ? `<section class="rv-space wk-lines">
      <h2>이번 주 한눈에</h2>
      <ul>${r.lines.map((l) => `<li>${seal(l.mark)}<span>${escapeHtml(l.text)}</span></li>`).join('')}</ul>
    </section>` : ''}
    ${strip ? `<section class="rv-space wk-rings"><h2>세 링</h2>${strip}</section>` : ''}
    <div class="rv-end wk-end">
      ${r.text || r.lines.length ? `<button type="button" class="yr-primary" data-wk="share">${icon('upload', 18)}이미지로 공유하기</button>` : ''}
      <button type="button" class="wk-more" data-wk="review">${icon('chart', 16)}주간 결산 자세히 보기</button>
    </div>`;
  body.scrollTo?.(0, 0);
}

/** 주간 잘살자 시트 열기. weekFirst를 안 주면 지금 볼 만한 주 (일요일이면 이번 주, 월~목은 지난주) */
export function openWeekly(weekFirst?: string | null) {
  ensureSheet();
  const now = new Date();
  const valid = typeof weekFirst === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(weekFirst);
  const p = valid ? periodOf('week', weekFirst!) : null;
  const week: W.Week = p ? { first: p.first, last: p.last } : W.hubCardWeek(now) || W.weekForSend(dateKey(now));
  shown = { week, r: compute(week) };
  paint();
  openSheet(SHEET);
  // 시트를 열면 허브 카드도 새 문장으로
  safe(renderWeeklyCard, undefined);
}

function onSheetClick(e: Event) {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-wk]');
  if (!t) { if ((e.target as HTMLElement).id === SHEET) closeSheet(SHEET); return; }
  const a = t.dataset.wk;
  if (a === 'close') closeSheet(SHEET);
  else if (a === 'share') void openShare();
  else if (a === 'review' && shown) {
    const date = shown.week.first;
    closeSheet(SHEET, () => openReview({ kind: 'week', date }));
  }
}

// ───────── 공유 이미지 ─────────

let canvas: HTMLCanvasElement | null = null;
const shareAmounts = () => safe(() => localStorage.getItem(AMOUNT_KEY) === '1', false);

function ensureShare() {
  if ($(SHARE)) return;
  const el = document.createElement('div');
  el.className = 'sheet-overlay yr-overlay';
  el.id = SHARE;
  el.innerHTML = `
    <div class="yr-panel ms-panel" role="dialog" aria-modal="true" aria-labelledby="wk-share-h">
      <header class="ms-top">
        <b id="wk-share-h">주간 잘살자 공유</b>
        <button type="button" class="ms-x" data-ws="close" aria-label="닫기">${icon('close', 22)}</button>
      </header>
      <div class="ms-body">
        <div class="ms-frame"><img id="wk-share-img" alt=""></div>
        <label class="ms-row">
          <span><b>금액도 보이기</b><small>끄면 금액 없이 비율만 보여요</small></span>
          <button type="button" class="lock-switch" id="wk-share-amt" role="switch" aria-checked="false" aria-label="금액도 보이기"></button>
        </label>
      </div>
      <footer class="ms-foot">
        <button type="button" class="imp-primary" data-ws="share">${icon('upload', 18)}공유하기</button>
      </footer>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', onShareClick);
}

async function paintShare() {
  if (!shown) return;
  const on = shareAmounts();
  $('wk-share-amt')?.setAttribute('aria-checked', String(on));
  const { week } = shown;
  const today = dateKey(new Date());
  // 화면과 같은 문장을 고르되(지난주 기록이 같다) 금액은 공유 설정을 따른다
  const log = readJson<Record<string, string>>(LOG_KEY(), {});
  const r = W.weeklyResult(data(), week, today, { hidden: !on, lastId: W.lastPick(log, week.first) });
  const head = r.text;
  const ctx = safe(ringContext, null);
  const days = ctx ? R.weekRings(ctx, today < week.last ? today : week.last) : [];
  canvas = await drawWeeklyImage({
    title: '이번 주 잘살자',
    range: periodRange(periodOf('week', week.first)),
    headline: head || QUIET_TEXT[r.quiet || 'sparse'],
    marks: r.head?.marks || [],
    lines: r.lines,
    days: days.map((d) => ({
      label: DOW_MON[d.index],
      all: !!d.rings?.allClosed,
      rings: d.rings ? R.RING_ORDER.map((k) => ({ mark: R.RING_SEAL[k], progress: d.rings![k].progress })) : null,
    })),
    footer: '다음 주도 잘 살아봐요',
  });
  const img = $('wk-share-img') as HTMLImageElement | null;
  if (img) {
    img.src = canvas.toDataURL('image/png');
    img.alt = `이번 주 잘살자: ${head || ''} ${r.lines.map((l) => l.text).join(', ')}`;
  }
}

async function openShare() {
  if (!shown) return;
  ensureShare();
  canvas = null;
  openSheet(SHARE);
  try { await paintShare(); } catch { showBadge('이미지를 만들지 못했어요'); }
}

async function onShareClick(e: Event) {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-ws], #wk-share-amt');
  if (!t) { if ((e.target as HTMLElement).id === SHARE) closeSheet(SHARE); return; }
  if (t.id === 'wk-share-amt') {
    e.preventDefault();
    try { localStorage.setItem(AMOUNT_KEY, shareAmounts() ? '0' : '1'); } catch { /* 무시 */ }
    try { await paintShare(); } catch { showBadge('이미지를 만들지 못했어요'); }
    return;
  }
  if (t.dataset.ws === 'close') closeSheet(SHARE);
  else if (t.dataset.ws === 'share' && canvas && shown) {
    (t as HTMLButtonElement).disabled = true;
    try { await shareCanvas(canvas, `jalsalja-weekly-${shown.week.first}.png`, '이번 주 잘살자'); }
    catch { showBadge('이미지를 만들지 못했어요'); }
    finally { (t as HTMLButtonElement).disabled = false; }
  }
}

// ───────── 설정 ─────────

/** 설정의 알림 칸: 켜고 끄기, 요일과 시각. 알림 권한이 없으면 꺼 두고 이유를 한 줄로 */
export function paintWeeklySettings() {
  const sw = $('weekly-note-toggle') as HTMLButtonElement | null;
  const sub = $('weekly-note-sub');
  const when = $('weekly-note-when');
  if (!sw || !sub) return;
  const p = weeklyPrefs();
  const perm = notifState();
  const usable = perm === 'granted';
  sw.disabled = !usable;
  sw.setAttribute('aria-checked', String(usable && p.on));
  sub.textContent = perm === 'unsupported' ? '이 브라우저는 알림을 지원하지 않아요'
    : perm === 'denied' ? '알림이 차단돼 있어 쓸 수 없어요'
    : !usable ? '위에서 알림을 켜면 쓸 수 있어요'
    : p.on ? `${W.whenText(p)} 지난 한 주를 한 문장으로 알려 드려요` : '꺼져 있어요';
  if (when) when.hidden = !(usable && p.on);
  const dow = $('weekly-note-dow') as HTMLSelectElement | null;
  const time = $('weekly-note-time') as HTMLInputElement | null;
  if (dow && document.activeElement !== dow) dow.value = String(p.dow);
  if (time && document.activeElement !== time) time.value = p.time;
}

let settingsBound = false;
export function initWeeklySettings() {
  if (settingsBound) return;
  settingsBound = true;
  const change = (patch: Partial<W.WeeklyPrefs>) => {
    savePrefs(W.normalizePrefs({ ...weeklyPrefs(), ...patch }));
    paintWeeklySettings();
    void refreshWeeklyNote();
  };
  $('weekly-note-toggle')?.addEventListener('click', (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    if (b.disabled) return;
    const on = !weeklyPrefs().on;
    change({ on });
    showBadge(on ? '주간 한 문장을 켰어요' : '주간 한 문장을 껐어요');
  });
  $('weekly-note-dow')?.addEventListener('change', (e) => change({ dow: Number((e.target as HTMLSelectElement).value) }));
  $('weekly-note-time')?.addEventListener('change', (e) => {
    const v = (e.target as HTMLInputElement).value;
    if (/^\d{2}:\d{2}$/.test(v)) change({ time: v });
  });
  paintWeeklySettings();
}

/** 허브 카드 누르기 */
let hubBound = false;
export function initWeeklyHub() {
  if (hubBound) return;
  hubBound = true;
  $('hub-weekly')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-wk-open]');
    if (b) openWeekly(b.dataset.wkOpen);
  });
  // 어느 공간에서든 기록이 바뀌면 이번 주 문장도 (몇 분에 한 번) 다시 계산한다
  document.addEventListener('dash:refresh', () => scheduleWeeklyRefresh());
}
