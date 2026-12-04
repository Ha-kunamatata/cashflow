// ════════════════════════════════════════════════════════
// money/subsSheet.js — 구독 관리 화면
//  등록된 구독, 가계부에서 찾은 정기결제, 가격 인상을 한곳에서 본다.
// ════════════════════════════════════════════════════════
import { state, save } from '../state';
import { uid, escapeHtml as esc, fmtFull, fmtShort, openSheet, closeSheet } from '../utils';
import { icon, catIcon } from './icons';
import { renderAll } from './all';
import { analyzeSubscriptions } from '../subscriptions';

const SHEET_ID = 'subs-sheet';
let openRow = null;
let undo = null; // { text, run }
let undoTimer = null;

const md = (dk) => { const [, m, d] = dk.split('-'); return `${+m}월 ${+d}일`; };
const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;

function ensureSheet() {
  if (document.getElementById(SHEET_ID)) return;
  const el = document.createElement('div');
  el.className = 'sheet-overlay imp-overlay';
  el.id = SHEET_ID;
  el.innerHTML = `
    <div class="sheet-panel imp-panel subs-panel" role="dialog" aria-modal="true" aria-labelledby="subs-title">
      <div class="sheet-handle"></div>
      <header class="imp-head">
        <span></span>
        <h2 id="subs-title">구독 관리</h2>
        <button type="button" class="imp-icon-btn" data-subs="close" aria-label="닫기">${icon('close', 20)}</button>
      </header>
      <div class="imp-body" id="subs-body"></div>
      <div class="subs-undo" id="subs-undo" role="status" hidden></div>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', onClick);
  el.addEventListener('click', (e) => { if (e.target === el) closeSheet(SHEET_ID); });
}

export function openSubsSheet() {
  ensureSheet();
  openRow = null;
  render();
  openSheet(SHEET_ID);
}

function itemRow(x, kind) {
  const open = openRow === `${kind}:${x.key}`;
  const meta = [];
  if (x.day) meta.push(`매월 ${x.day}일`);
  if (kind === 'reg') {
    if (x.lastPaid) meta.push(x.paidThisMonth ? `${md(x.lastPaid)} 결제됨` : `마지막 결제 ${md(x.lastPaid)}`);
    else meta.push('가계부 결제 기록 없음');
  } else meta.push(`최근 ${x.months}개월 연속`);
  const up = x.prevAmount != null
    ? `<span class="subs-up">${icon('trend', 13)}${won(x.prevAmount)}에서 올랐어요</span>` : '';
  const actions = kind === 'reg'
    ? `<button type="button" class="subs-act danger" data-subs="remove" data-id="${esc(x.entryId)}">해지했어요, 고정 지출에서 빼기</button>`
    : `<button type="button" class="subs-act" data-subs="add" data-key="${esc(x.key)}">고정 지출에 추가</button>
       <button type="button" class="subs-act ghost" data-subs="ignore" data-key="${esc(x.key)}">구독 아님</button>`;
  return `
    <li class="subs-row ${open ? 'open' : ''}">
      <button type="button" class="subs-main" data-subs="toggle" data-row="${kind}:${esc(x.key)}" aria-expanded="${open}">
        ${catIcon(kind === 'reg' ? '구독' : x.category, x.name, 'expense', 18)}
        <span class="subs-txt"><b>${esc(x.name)}</b><span>${meta.join(', ')}</span>${up}</span>
        <span class="subs-amt">${fmtFull(x.amount)}</span>
      </button>
      ${open ? `<div class="subs-actions">${actions}</div>` : ''}
    </li>`;
}

function render() {
  const body = document.getElementById('subs-body');
  if (!body) return;
  const ignored = new Set(state.subsIgnored || []);
  const r = analyzeSubscriptions(state.entries, state.ledgerData, new Date());
  const detected = r.detected.filter((d) => !ignored.has(d.key));
  const increased = r.increased.filter((x) => !ignored.has(x.key));

  if (!r.registered.length && !detected.length) {
    body.innerHTML = `
      <div class="subs-empty">
        <span class="cat-ic k2">${icon('ticket', 24)}</span>
        <b>아직 찾은 구독이 없어요</b>
        <p>넷플릭스, 유튜브 같은 구독을 고정 지출에 넣거나<br>은행 내역을 불러오면 매달 나가는 결제를 찾아 드려요.</p>
      </div>`;
    return;
  }

  const cheapest = r.registered.length ? [...r.registered].sort((a, b) => a.amount - b.amount)[0] : null;
  body.innerHTML = `
    <section class="subs-hero">
      <div><span>매달</span><b>${fmtShort(r.monthly)}</b></div>
      <div><span>1년이면</span><b>${fmtShort(r.yearly)}</b></div>
      <div><span>구독</span><b>${r.registered.length}<small>개</small></b></div>
    </section>
    ${increased.length ? `
      <div class="subs-alert">${icon('alert', 16)}<span>${increased.map((x) => `<b>${esc(x.name)}</b> ${won(x.prevAmount)}에서 ${won(x.amount)}`).join(', ')}로 올랐어요. 1년이면 ${fmtShort(increased.reduce((s, x) => s + (x.amount - x.prevAmount) * 12, 0))} 더 나가요.</span></div>` : ''}
    ${r.registered.length ? `
      <h3 class="subs-h">등록된 구독</h3>
      <ul class="subs-list">${r.registered.map((x) => itemRow(x, 'reg')).join('')}</ul>
      ${cheapest && r.registered.length > 1 ? `<p class="subs-tip">안 쓰는 구독 하나만 끊어도 1년에 ${fmtShort(cheapest.amount * 12)} 이상 아낄 수 있어요. 항목을 누르면 뺄 수 있어요.</p>` : ''}` : ''}
    ${detected.length ? `
      <h3 class="subs-h">매달 나가는 결제를 찾았어요</h3>
      <p class="subs-sub">가계부에서 매달 비슷한 금액으로 나가는 결제예요. 고정 지출에 넣으면 잔고 예측에 반영돼요.</p>
      <ul class="subs-list">${detected.map((x) => itemRow(x, 'det')).join('')}</ul>` : ''}
  `;
  body._detected = detected;
}

function showUndo(text, run) {
  const el = document.getElementById('subs-undo');
  if (!el) return;
  undo = { run };
  el.innerHTML = `<span>${esc(text)}</span><button type="button" data-subs="undo">${icon('undo', 15)}되돌리기</button>`;
  el.hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { el.hidden = true; undo = null; }, 6000);
}

function commit() {
  save();
  renderAll();
  render();
}

function onClick(e) {
  const t = e.target.closest('[data-subs]');
  if (!t) return;
  const act = t.dataset.subs;
  if (act === 'close') { closeSheet(SHEET_ID); return; }
  if (act === 'toggle') { openRow = openRow === t.dataset.row ? null : t.dataset.row; render(); return; }
  if (act === 'undo') {
    undo?.run();
    undo = null;
    document.getElementById('subs-undo').hidden = true;
    commit();
    return;
  }
  if (act === 'remove') {
    const idx = state.entries.findIndex((x) => x.id === t.dataset.id);
    if (idx < 0) return;
    const [removed] = state.entries.splice(idx, 1);
    openRow = null;
    commit();
    showUndo(`${removed.name}을(를) 뺐어요`, () => state.entries.splice(idx, 0, removed));
    return;
  }
  const list = document.getElementById('subs-body')?._detected || [];
  const x = list.find((d) => d.key === t.dataset.key);
  if (!x) return;
  if (act === 'add') {
    const entry = { id: uid(), type: 'expense', category: '구독', name: x.name, amount: x.amount, repeat: '매월', day: x.day || 1 };
    state.entries.push(entry);
    openRow = null;
    commit();
    showUndo(`${x.name}을(를) 고정 지출에 넣었어요`, () => { state.entries = state.entries.filter((e2) => e2.id !== entry.id); });
  } else if (act === 'ignore') {
    state.subsIgnored = [...new Set([...(state.subsIgnored || []), x.key])].slice(-200);
    openRow = null;
    commit();
    showUndo(`${x.name}은(는) 다시 보여주지 않을게요`, () => { state.subsIgnored = (state.subsIgnored || []).filter((k) => k !== x.key); });
  }
}

/** 고정 지출 탭 위쪽 요약 카드 */
export function subsSummaryCard() {
  const r = analyzeSubscriptions(state.entries, state.ledgerData, new Date());
  const ignored = new Set(state.subsIgnored || []);
  const found = r.detected.filter((d) => !ignored.has(d.key)).length;
  const up = r.increased.filter((x) => !ignored.has(x.key)).length;
  if (!r.registered.length && !found) return '';
  const tags = [
    up ? `<span class="subs-tag warn">가격 인상 ${up}건</span>` : '',
    found ? `<span class="subs-tag">새로 찾은 결제 ${found}건</span>` : '',
  ].join('');
  return `
    <button type="button" class="card subs-card" id="btn-open-subs">
      <span class="cat-ic k2">${icon('ticket', 20)}</span>
      <span class="subs-card-main">
        <b>구독 관리</b>
        <span>${r.registered.length ? `매달 ${fmtShort(r.monthly)}, 1년이면 ${fmtShort(r.yearly)}` : '매달 나가는 결제를 확인해 보세요'}</span>
        ${tags ? `<span class="subs-tags">${tags}</span>` : ''}
      </span>
      ${icon('chev', 18)}
    </button>`;
}
