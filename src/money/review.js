// ════════════════════════════════════════════════════════
// money/review.js — 결산 화면 (주간, 월간). 머리, 돈, 몸을 한 화면에 묶는다.
//  한 줄 요약, 공간별 숫자(지난 기간과 비교), 함께 보면, 공유 이미지.
//  예전 월간 결산 공유(monthShare)도 이 화면의 월간 공유로 합쳤다.
// ════════════════════════════════════════════════════════
import { state } from '../state';
import { escapeHtml as esc, fmtShort, openSheet, closeSheet, showBadge, dateKey } from '../utils';
import { icon } from './icons';
import { getMonthCashflow } from './ledgerData';
import { getHealth } from '../health/store';
import { getGrowth } from '../growth';
import { isBalanceHidden } from '../balanceMask';
import { buildMonthReview, buildPeriodReview, monthTiles } from '../monthReview';
import { periodOf, shiftPeriod, comparePeriod, elapsedDays, periodTitle, periodRange, rangeCashflow, spaceStats, headline, weekTiles, addDays, hm } from '../review';
import { crossFindings, findingWindow } from '../crossFindings';
import { drawTileImage, shareCanvas } from './shareCanvas';
import { setSpace } from '../space';
import '../styles/review.css';

const SHEET_ID = 'review-sheet';
const SHARE_ID = 'month-share';
const AMOUNT_KEY = 'jalsalja_share_amounts';
const KIND_KEY = 'jalsalja_review_kind';

const SPACES = [
  { key: 'growth', han: '智', name: '성장', empty: '공부나 복습 기록이 없어요' },
  { key: 'money', han: '金', name: '자금', empty: '가계부 기록이 없어요' },
  { key: 'health', han: '體', name: '건강', empty: '운동이나 수면 기록이 없어요' },
];

let period = null; // { kind, first, last }
let view = null;   // 지금 그린 결산 (공유에 씀)
let canvas = null;

const safe = (f) => { try { return f(); } catch { return null; } };
const todayKey = () => dateKey(new Date());
const ym = (s) => ({ y: +s.slice(0, 4), m: +s.slice(5, 7) - 1 });

// ── 데이터 ───────────────────────────────────────────────

/** 월간 공유 이미지와 같은 기준 (지난달 전체와 비교) */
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

/** 한 달의 수입, 지출. upTo를 주면 가계부는 그날까지만 센다 (고정 항목은 그대로) */
function monthCf(first, upTo) {
  const { y, m } = ym(first);
  const cf = getMonthCashflow(y, m);
  if (!upTo) return cf;
  let exp = 0, inc = 0;
  const cats = { ...cf.catTotals };
  for (const [dk, items] of Object.entries(state.ledgerData || {})) {
    if (dk.slice(0, 7) !== first.slice(0, 7) || dk <= upTo) continue;
    for (const it of items || []) {
      if (it.type === 'expense') { exp += it.amount; cats[it.category] = (cats[it.category] || 0) - it.amount; }
      else inc += it.amount;
    }
  }
  const income = cf.income - inc, expense = cf.expense - exp;
  return { ...cf, income, expense, catTotals: cats, savingsRate: income > 0 ? Math.round(((income - expense) / income) * 100) : null };
}

function build(p) {
  const today = todayKey();
  const cmp = comparePeriod(p, today);
  const ledger = state.ledgerData || {};
  const health = safe(getHealth), growth = safe(getGrowth);
  const curCf = p.kind === 'month' ? monthCf(p.first) : rangeCashflow(ledger, p.first, p.last);
  const prevCf = p.kind === 'month' ? monthCf(cmp.first, cmp.partial ? cmp.last : null) : rangeCashflow(ledger, cmp.first, cmp.last);
  const cur = buildPeriodReview(p.first, p.last, curCf, prevCf, ledger, health, growth);
  const prev = buildPeriodReview(cmp.first, cmp.last, prevCf, null, ledger, health, growth);
  const findEnd = today < p.last ? today : p.last;
  return {
    cur, prev, partial: cmp.partial,
    findings: crossFindings(ledger, health, growth, findEnd),
    window: findingWindow(findEnd),
  };
}

/** 홈 카드에 쓸 짧은 요약 (운동 3일, 공부 4시간처럼) */
export function reviewTeaser(kind, date) {
  const p = periodOf(kind, date);
  const r = buildPeriodReview(p.first, p.last, null, null, null, safe(getHealth), safe(getGrowth));
  const bits = [];
  if (r.health?.workoutDays) bits.push(`운동 ${r.health.workoutDays}일`);
  if (r.growth?.minutes) bits.push(`공부 ${hm(r.growth.minutes)}`);
  const led = state.ledgerData || {};
  let days = 0;
  for (let d = p.first; d <= p.last; d = addDays(d, 1)) if ((led[d] || []).length) days++;
  if (days) bits.push(`가계부 ${days}일`);
  return bits.join(', ');
}

// ── 화면 ─────────────────────────────────────────────────

function ensureSheet() {
  if (document.getElementById(SHEET_ID)) return;
  const el = document.createElement('div');
  el.className = 'sheet-overlay yr-overlay';
  el.id = SHEET_ID;
  el.innerHTML = `
    <div class="yr-panel rv-panel" role="dialog" aria-modal="true" aria-labelledby="rv-title">
      <header class="rv-top">
        <button type="button" class="rv-icon" data-rv="close" aria-label="닫기">${icon('close', 22)}</button>
        <div class="rv-seg" role="tablist" aria-label="결산 기간">
          <button type="button" role="tab" data-rv-kind="week">주간</button>
          <button type="button" role="tab" data-rv-kind="month">월간</button>
        </div>
        <button type="button" class="rv-icon" data-rv="share" aria-label="이미지로 공유하기">${icon('upload', 20)}</button>
      </header>
      <nav class="rv-nav">
        <button type="button" class="rv-arrow" data-rv="prev" aria-label="이전 기간">${icon('chev', 20)}</button>
        <div class="rv-when"><b id="rv-title"></b><small id="rv-range"></small></div>
        <button type="button" class="rv-arrow" data-rv="next" aria-label="다음 기간">${icon('chev', 20)}</button>
      </nav>
      <div class="rv-body" id="rv-body"></div>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', onClick);
}

function statHtml(s) {
  return `<div class="rv-stat">
    <span class="rv-label">${esc(s.label)}</span>
    <span class="rv-vrow"><b class="rv-value">${esc(s.value)}</b>${s.delta ? `<em class="rv-delta ${s.tone || 'flat'}">${esc(s.delta)}</em>` : ''}</span>
    ${s.sub ? `<small class="rv-sub">${esc(s.sub)}</small>` : ''}
  </div>`;
}

const md = (s) => `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`;

function render() {
  const body = document.getElementById('rv-body');
  if (!body || !period) return;
  const today = todayKey();
  view = build(period);
  const { cur, prev, partial, findings, window: win } = view;
  const showAmounts = !isBalanceHidden();
  const stats = spaceStats(cur, prev, period.kind, showAmounts, fmtShort);
  const prevName = period.kind === 'week' ? '지난주' : '지난달';
  const vs = partial ? `${prevName} 같은 때와 비교` : `${prevName}${period.kind === 'week' ? '와' : '과'} 비교`;

  document.getElementById('rv-title').textContent = periodTitle(period, today);
  document.getElementById('rv-range').textContent = period.kind === 'week' || partial
    ? `${periodRange(period)}${partial ? `, ${md(today)}까지` : ''}` : periodRange(period);
  document.querySelectorAll(`#${SHEET_ID} [data-rv-kind]`).forEach((b) => {
    const on = b.dataset.rvKind === period.kind;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  const next = document.querySelector(`#${SHEET_ID} [data-rv="next"]`);
  if (next) next.disabled = shiftPeriod(period, 1).first > today;

  // 지금 기간이 비어 있으면 그 공간으로 바로 가서 적을 수 있게
  const current = period.first <= today && today <= period.last;
  const empty = SPACES.every((sp) => !stats[sp.key].length);
  const spaces = SPACES.map((sp) => {
    const list = stats[sp.key];
    const go = current ? `<button type="button" class="rv-go" data-rv-go="${sp.key}">${sp.name}에서 기록하기${icon('chev', 16)}</button>` : '';
    return `<section class="rv-space" data-sp="${sp.key}">
      <h2><span class="rv-seal" aria-hidden="true">${sp.han}</span>${sp.name}${list.length && elapsedDays(period, today) !== 0 ? `<small>${vs}</small>` : ''}</h2>
      ${list.length ? `<div class="rv-stats">${list.map(statHtml).join('')}</div>` : `<p class="rv-empty">${sp.empty}</p>${go}`}
    </section>`;
  }).join('');
  // 아무 기록도 없는 기간은 공유할 게 없다
  const shareTop = document.querySelector(`#${SHEET_ID} .rv-top [data-rv="share"]`);
  if (shareTop) shareTop.hidden = empty;

  const cross = findings.length
    ? `<ul class="rv-finds">${findings.map((f) => `
        <li>
          <span class="rv-pair" aria-hidden="true">${f.marks[0]}<i></i>${f.marks[1]}</span>
          <div><b>${esc(f.text)}</b>
          <small>${showAmounts && f.amountDetail ? `${esc(f.amountDetail)}. ` : ''}${esc(f.basis)}</small></div>
        </li>`).join('')}</ul>`
    : `<p class="rv-empty">아직 뚜렷하게 함께 움직인 건 없어요. 기록이 쌓이면 찾아 드릴게요.</p>`;

  body.innerHTML = `
    <section class="rv-hero"><p>${esc(headline(cur, prev, period.kind, partial, { showAmounts, fmt: fmtShort }))}</p></section>
    ${spaces}
    <section class="rv-space rv-cross">
      <h2>${icon('link', 18)}함께 보면</h2>
      <p class="rv-note">${period.kind === 'week' ? '한 주로는 기록이 모자라서 ' : ''}최근 12주(${md(win.first)} ~ ${md(win.last)}) 기록에서 함께 움직인 것들이에요. 한쪽이 다른 쪽의 원인이라는 뜻은 아니에요.</p>
      ${cross}
    </section>
    ${empty ? '' : `<div class="rv-end">
      <button type="button" class="yr-primary" data-rv="share">${icon('upload', 18)}이미지로 공유하기</button>
    </div>`}`;
  body.scrollTo?.(0, 0);
}

function savedKind() {
  try { return localStorage.getItem(KIND_KEY) === 'month' ? 'month' : 'week'; } catch { return 'week'; }
}

/**
 * 결산 화면 열기.
 * @param {{ kind?: 'week'|'month', date?: string, year?: number, month?: number }} [o]
 *  month는 0..11. date는 그 기간에 들어가는 아무 날 (YYYY-MM-DD)
 */
export function openReview(o = {}) {
  ensureSheet();
  const kind = o.kind || (o.year != null ? 'month' : savedKind());
  const date = o.year != null ? `${o.year}-${String((o.month ?? 0) + 1).padStart(2, '0')}-01` : o.date || todayKey();
  period = periodOf(kind, date);
  render();
  openSheet(SHEET_ID);
}

/** 예전 월간 결산 공유 진입점: 이 화면을 월간으로 연다. 안 주면 지난달 */
export function openMonthShare(year, month) {
  if (year == null) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
    year = d.getFullYear(); month = d.getMonth();
  }
  openReview({ kind: 'month', year, month });
}

function setKind(kind) {
  if (!period || period.kind === kind) return;
  try { localStorage.setItem(KIND_KEY, kind); } catch { /* 무시 */ }
  // 보던 기간의 끝날(오늘보다 늦으면 오늘)이 들어간 주나 달로
  const t = todayKey();
  period = periodOf(kind, period.last < t ? period.last : t);
  render();
}

async function onClick(e) {
  const k = e.target.closest('[data-rv-kind]');
  if (k) { setKind(k.dataset.rvKind); return; }
  const go = e.target.closest('[data-rv-go]');
  if (go) { const sp = go.dataset.rvGo; closeSheet(SHEET_ID, () => setSpace(sp)); return; }
  const t = e.target.closest('[data-rv]');
  if (!t) { if (e.target.id === SHEET_ID) closeSheet(SHEET_ID); return; }
  const a = t.dataset.rv;
  if (a === 'close') closeSheet(SHEET_ID);
  else if (a === 'prev' || a === 'next') {
    const n = shiftPeriod(period, a === 'prev' ? -1 : 1);
    if (n.first > todayKey()) return;
    period = n;
    render();
  } else if (a === 'share') openShare();
}

// ── 공유 이미지 ──────────────────────────────────────────

function showAmountsInImage() {
  try { return localStorage.getItem(AMOUNT_KEY) === '1'; } catch { return false; }
}

function ensureShare() {
  if (document.getElementById(SHARE_ID)) return;
  const el = document.createElement('div');
  el.className = 'sheet-overlay yr-overlay';
  el.id = SHARE_ID;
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
  el.addEventListener('click', onShareClick);
}

/** 지금 보는 기간의 공유 이미지 정보 (제목, 칸, 파일 이름) */
function shareSpec() {
  const on = showAmountsInImage();
  const now = new Date();
  if (period.kind === 'month') {
    const { y, m } = ym(period.first);
    const r = monthReviewFor(y, m);
    const thisMonth = now.getFullYear() === y && now.getMonth() === m;
    return {
      title: `${m + 1}월 결산`,
      sheetTitle: `${m + 1}월 결산 공유`,
      subtitle: thisMonth ? `${m + 1}월 ${now.getDate()}일까지, 머리와 돈과 몸` : `${y}년 ${m + 1}월, 머리와 돈과 몸`,
      tiles: monthTiles(r, on, fmtShort),
      empty: { label: '이번 달', value: '기록 없음', sub: '다음 달엔 같이 채워 봐요' },
      footer: '다음 달도 잘 살아봐요',
      file: `jalsalja-${y}-${String(m + 1).padStart(2, '0')}.png`,
    };
  }
  const { cur, prev, partial } = view || build(period);
  const range = periodRange(period);
  return {
    title: '주간 결산',
    sheetTitle: '주간 결산 공유',
    subtitle: `${partial ? `${range.split(' ~ ')[0]} ~ ${md(todayKey())}` : range}, 머리와 돈과 몸`,
    tiles: weekTiles(cur, prev, on, fmtShort),
    empty: { label: '이번 주', value: '기록 없음', sub: '다음 주엔 같이 채워 봐요' },
    footer: '다음 주도 잘 살아봐요',
    file: `jalsalja-week-${period.first}.png`,
  };
}

let spec = null;

async function paintShare() {
  const on = showAmountsInImage();
  document.getElementById('ms-amounts')?.setAttribute('aria-checked', String(on));
  spec = shareSpec();
  document.getElementById('ms-title').textContent = spec.sheetTitle;
  canvas = await drawTileImage({
    title: spec.title,
    subtitle: spec.subtitle,
    tiles: spec.tiles.length ? spec.tiles : [spec.empty],
    footer: spec.footer,
  });
  const img = document.getElementById('ms-img');
  if (img) {
    img.src = canvas.toDataURL('image/png');
    img.alt = `${spec.title}: ` + spec.tiles.map((t) => `${t.label} ${t.value}`).join(', ');
  }
}

async function openShare() {
  if (!period) return;
  ensureShare();
  canvas = null;
  openSheet(SHARE_ID);
  try { await paintShare(); } catch { showBadge('이미지를 만들지 못했어요'); }
}

async function onShareClick(e) {
  const t = e.target.closest('[data-ms], #ms-amounts');
  if (!t) { if (e.target.id === SHARE_ID) closeSheet(SHARE_ID); return; }
  if (t.id === 'ms-amounts') {
    e.preventDefault();
    try { localStorage.setItem(AMOUNT_KEY, showAmountsInImage() ? '0' : '1'); } catch { /* 무시 */ }
    try { await paintShare(); } catch { showBadge('이미지를 만들지 못했어요'); }
    return;
  }
  const a = t.dataset.ms;
  if (a === 'close') closeSheet(SHARE_ID);
  else if (a === 'share' && canvas && spec) {
    t.disabled = true;
    try { await shareCanvas(canvas, spec.file, spec.title); }
    catch { showBadge('이미지를 만들지 못했어요'); }
    finally { t.disabled = false; }
  }
}

// ── 허브 카드 ────────────────────────────────────────────

/**
 * 잘살자 홈(허브)의 결산 카드. 일요일 저녁부터 월요일까지는 "이번 주 돌아보기",
 * 매달 1~3일은 "N월 결산", 그 밖에는 작은 "결산 보기" 링크.
 */
export function homeReviewEntry(now = new Date()) {
  const t = dateKey(now);
  const dow = now.getDay(), date = now.getDate();
  if (date <= 3) {
    const p = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return { mode: 'card', kind: 'month', date: dateKey(p), title: `${p.getMonth() + 1}월 결산`, sub: '지난달을 한 장으로 돌아봐요' };
  }
  if ((dow === 0 && now.getHours() >= 18) || dow === 1) {
    const d = dow === 1 ? addDays(t, -1) : t;
    return { mode: 'card', kind: 'week', date: d, title: '이번 주 돌아보기', sub: '' };
  }
  return { mode: 'link', kind: savedKind(), date: t, title: '결산 보기' };
}

export function renderHomeReviewEntry() {
  const el = document.getElementById('hub-review-entry');
  if (!el) return;
  const e = homeReviewEntry();
  if (e.mode === 'link') {
    el.className = 'rv-entry-link-wrap';
    el.innerHTML = `<button type="button" class="rv-entry-link" data-rv-open="${e.kind}" data-rv-date="${e.date}">${icon('chart', 15)}결산 보기${icon('chev', 14)}</button>`;
  } else {
    const teaser = e.sub || safe(() => reviewTeaser(e.kind, e.date)) || '한 주를 한 화면에 모아 봤어요';
    el.className = '';
    el.innerHTML = `<button type="button" class="rv-entry" data-rv-open="${e.kind}" data-rv-date="${e.date}">
      <span class="rv-entry-seals" aria-hidden="true"><i>智</i><i>金</i><i>體</i></span>
      <span class="rv-entry-txt"><b>${esc(e.title)}</b><small>${esc(teaser)}</small></span>
      ${icon('chev', 18)}
    </button>`;
  }
  if (!el.dataset.bound) {
    el.dataset.bound = '1';
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-rv-open]');
      if (b) openReview({ kind: b.dataset.rvOpen, date: b.dataset.rvDate });
    });
  }
}
