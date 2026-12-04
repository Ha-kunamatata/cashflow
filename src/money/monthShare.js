// ════════════════════════════════════════════════════════
// money/monthShare.js — 월간 결산 공유 이미지 (돈, 몸, 머리 한 장)
// ════════════════════════════════════════════════════════
import { state } from '../state';
import { fmtShort, openSheet, closeSheet, showBadge } from '../utils';
import { icon } from './icons';
import { getMonthCashflow } from './ledgerData';
import { getHealth } from '../health/store';
import { getGrowth } from '../growth';
import { buildMonthReview, monthTiles } from '../monthReview';
import { drawTileImage, shareCanvas } from './shareCanvas';

const SHEET_ID = 'month-share';
const AMOUNT_KEY = 'jalsalja_share_amounts';
let cur = null;
let canvas = null;

const safe = (f) => { try { return f(); } catch { return null; } };

export function monthReviewFor(year, month) {
  const prev = new Date(year, month - 1, 1);
  return buildMonthReview(
    year, month,
    getMonthCashflow(year, month),
    getMonthCashflow(prev.getFullYear(), prev.getMonth()),
    state.ledgerData || {},
    safe(getHealth),
    safe(getGrowth),
  );
}

function showAmounts() {
  try { return localStorage.getItem(AMOUNT_KEY) === '1'; } catch { return false; }
}

function ensureSheet() {
  if (document.getElementById(SHEET_ID)) return;
  const el = document.createElement('div');
  el.className = 'sheet-overlay yr-overlay';
  el.id = SHEET_ID;
  el.innerHTML = `
    <div class="yr-panel ms-panel" role="dialog" aria-modal="true" aria-labelledby="ms-title">
      <header class="ms-top">
        <b id="ms-title"></b>
        <button type="button" class="ms-x" data-ms="close" aria-label="닫기">${icon('close', 22)}</button>
      </header>
      <div class="ms-body">
        <div class="ms-frame"><img id="ms-img" alt=""></div>
        <label class="ms-row">
          <span><b>금액도 보이기</b><small>끄면 저축률과 비율만 보여요</small></span>
          <button type="button" class="lock-switch" id="ms-amounts" role="switch" aria-checked="false" aria-label="금액도 보이기"></button>
        </label>
      </div>
      <footer class="ms-foot">
        <button type="button" class="imp-primary" data-ms="share">${icon('upload', 18)}공유하기</button>
      </footer>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', onClick);
}

function subtitle() {
  const now = new Date();
  const thisMonth = now.getFullYear() === cur.year && now.getMonth() === cur.month;
  return thisMonth ? `${cur.month + 1}월 ${now.getDate()}일까지, 머리와 돈과 몸` : `${cur.year}년 ${cur.month + 1}월, 머리와 돈과 몸`;
}

async function paint() {
  const on = showAmounts();
  const sw = document.getElementById('ms-amounts');
  sw?.setAttribute('aria-checked', String(on));
  const tiles = monthTiles(cur, on, fmtShort);
  canvas = await drawTileImage({
    title: `${cur.month + 1}월 결산`,
    subtitle: subtitle(),
    tiles: tiles.length ? tiles : [{ label: '이번 달', value: '기록 없음', sub: '다음 달엔 같이 채워 봐요' }],
    footer: '다음 달도 잘 살아봐요',
  });
  const img = document.getElementById('ms-img');
  if (img) {
    img.src = canvas.toDataURL('image/png');
    img.alt = `${cur.month + 1}월 결산: ` + tiles.map((t) => `${t.label} ${t.value}`).join(', ');
  }
}

/** month: 0..11. 안 주면 지난달 */
export async function openMonthShare(year, month) {
  if (year == null) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
    year = d.getFullYear(); month = d.getMonth();
  }
  ensureSheet();
  cur = monthReviewFor(year, month);
  document.getElementById('ms-title').textContent = `${month + 1}월 결산 공유`;
  openSheet(SHEET_ID);
  try { await paint(); } catch { showBadge('이미지를 만들지 못했어요'); }
}

/** 공유할 만한 기록이 있는지 */
export function hasMonthReview(year, month) {
  const r = monthReviewFor(year, month);
  return !!(r.money || r.health || r.growth);
}

async function onClick(e) {
  const t = e.target.closest('[data-ms], #ms-amounts');
  if (!t) { if (e.target.id === SHEET_ID) closeSheet(SHEET_ID); return; }
  if (t.id === 'ms-amounts') {
    e.preventDefault();
    try { localStorage.setItem(AMOUNT_KEY, showAmounts() ? '0' : '1'); } catch { /* 무시 */ }
    await paint();
    return;
  }
  const a = t.dataset.ms;
  if (a === 'close') closeSheet(SHEET_ID);
  else if (a === 'share' && canvas) {
    t.disabled = true;
    try { await shareCanvas(canvas, `jalsalja-${cur.year}-${String(cur.month + 1).padStart(2, '0')}.png`, `${cur.month + 1}월 결산`); }
    catch { showBadge('이미지를 만들지 못했어요'); }
    finally { t.disabled = false; }
  }
}
