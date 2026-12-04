// ════════════════════════════════════════════════════════
// money/fixedReview.js — 고정 항목을 실제 기록에 맞추는 카드
//  바뀐 금액, 날짜 반영 / 끝난 항목 종료 / 새 반복 항목 등록을 한 번에, 되돌리기 가능
// ════════════════════════════════════════════════════════
import { icon } from './icons';
import { fmtShort, fmtFull, escapeHtml as esc, uid, today } from '../utils';
import { state, save } from '../state';
import { getCards } from '../forecast';
import { reviewEntries, findNewRecurring } from '../fixedSync';
import { renderAll } from './all';

let _open = false;

/** 아직 처리 안 한 제안 (무시한 것 제외) */
export function fixedTips() {
  const dismissed = new Set(state.dismissedRecurringMemos || []);
  const t = today();
  const fix = reviewEntries(state.ledgerData || {}, state.entries || [], t).filter((x) => !dismissed.has(x.id));
  const fresh = findNewRecurring(state.ledgerData || {}, state.entries || [], t, getCards()).filter((x) => !dismissed.has(x.id));
  return { fix, fresh };
}

const md = (dk) => `${+dk.slice(5, 7)}/${+dk.slice(8, 10)}`;
const typeTag = (type) => `<span class="fx-type ${type}">${type === 'income' ? '수입' : '지출'}</span>`;

function updateRow(t) {
  const amt = t.from.amount !== t.to.amount;
  const day = t.from.day !== t.to.day;
  const change = [
    amt ? `${fmtShort(t.from.amount)} → <b>${fmtShort(t.to.amount)}</b>` : '',
    day ? `매월 ${t.from.day}일 → <b>${t.to.day}일</b>` : '',
  ].filter(Boolean).join(', ');
  const basis = t.basis.map((b) => `${md(b.dk)} ${fmtShort(b.amount)}`).join(', ');
  return `
    <li class="fx-row">
      <div class="fx-main">
        <div class="fx-name">${typeTag(t.type)}${esc(t.name)}</div>
        <div class="fx-change">${change}</div>
        <div class="fx-basis">실제 ${t.type === 'income' ? '입금' : '출금'}: ${basis}</div>
      </div>
      <div class="fx-btns">
        <button type="button" class="fx-btn primary" data-fx="apply" data-id="${esc(t.id)}">반영</button>
        <button type="button" class="fx-btn" data-fx="dismiss" data-id="${esc(t.id)}">그대로</button>
      </div>
    </li>`;
}

function endRow(t) {
  return `
    <li class="fx-row">
      <div class="fx-main">
        <div class="fx-name">${typeTag(t.type)}${esc(t.name)} <span class="fx-amt">${fmtShort(t.amount)}</span></div>
        <div class="fx-basis">마지막 기록 ${md(t.lastSeen)}. 그 뒤로 안 보여요. 끝났다면 예측에서 빼 드릴게요.</div>
      </div>
      <div class="fx-btns">
        <button type="button" class="fx-btn primary" data-fx="apply" data-id="${esc(t.id)}">종료</button>
        <button type="button" class="fx-btn" data-fx="dismiss" data-id="${esc(t.id)}">아니에요</button>
      </div>
    </li>`;
}

function newRow(t) {
  const hist = t.history.slice(-4).map((h) => `${+h.month.slice(5)}월 ${fmtShort(h.amount)}`).join(', ');
  return `
    <li class="fx-row">
      <div class="fx-main">
        <div class="fx-name">${typeTag(t.type)}${esc(t.name)} <span class="fx-amt">${fmtShort(t.amount)}</span></div>
        <div class="fx-change">매월 ${t.day}일쯤, ${t.months}개월째${t.confidence === 'high' ? '' : ' (한 번 더 보면 확실해져요)'}</div>
        <div class="fx-basis">${hist}</div>
      </div>
      <div class="fx-btns">
        <button type="button" class="fx-btn primary" data-fx="apply" data-id="${esc(t.id)}">등록</button>
        <button type="button" class="fx-btn" data-fx="dismiss" data-id="${esc(t.id)}">무시</button>
      </div>
    </li>`;
}

/** 고정 항목 화면 위 카드 */
export function renderFixedReview() {
  const anchor = document.getElementById('entries-list');
  if (!anchor) return;
  let el = document.getElementById('fixed-review-card');
  const { fix, fresh } = fixedTips();
  if (!fix.length && !fresh.length) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('section');
    el.id = 'fixed-review-card';
    el.className = 'card fx-card';
    anchor.parentNode.insertBefore(el, anchor);
  }
  const upd = fix.filter((t) => t.kind === 'update');
  const end = fix.filter((t) => t.kind === 'end');
  const total = fix.length + fresh.length;
  const netNew = fresh.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
  const many = total > 3 && !_open;
  const rows = [
    ...(upd.length ? [`<li class="fx-h">실제와 달라졌어요</li>`, ...upd.map(updateRow)] : []),
    ...(end.length ? [`<li class="fx-h">끝난 것 같아요</li>`, ...end.map(endRow)] : []),
    ...(fresh.length ? [`<li class="fx-h">매달 반복되는데 등록 안 된 항목</li>`, ...fresh.map(newRow)] : []),
  ];
  // 접혀 있을 땐 머리글 포함 앞쪽 몇 줄만
  let shown = rows;
  if (many) {
    let n = 0;
    shown = [];
    for (const r of rows) { shown.push(r); if (r.includes('fx-row') && ++n >= 3) break; }
  }
  el.innerHTML = `
    <div class="fx-head">
      <span class="cat-ic k0">${icon('swap', 18)}</span>
      <div>
        <div class="fx-title">실제 기록과 맞춰 보기</div>
        <div class="fx-sub">가계부 기록을 보고 고정 항목을 최신으로 맞춰요. 잔고 예측이 그만큼 정확해져요.</div>
      </div>
    </div>
    <ul class="fx-list">${shown.join('')}</ul>
    <div class="fx-foot">
      ${many ? `<button type="button" class="fx-more" data-fx="more">${total - 3}개 더 보기</button>` : ''}
      ${total > 1 ? `<button type="button" class="fx-btn primary" data-fx="all">모두 반영${fresh.length ? `<small>${netNew >= 0 ? '+' : '-'}${fmtShort(Math.abs(netNew))}/월</small>` : ''}</button>` : ''}
    </div>`;
}

// ───────── 적용과 되돌리기 ─────────

function applyTip(t) {
  if (t.kind === 'new') {
    const e = { id: uid(), type: t.type, category: t.category, name: t.name, amount: t.amount, repeat: '매월', day: t.day };
    state.entries.push(e);
    return () => { state.entries = state.entries.filter((x) => x.id !== e.id); };
  }
  const e = state.entries.find((x) => x.id === t.entryId);
  if (!e) return null;
  const before = { amount: e.amount, day: e.day, endMonth: e.endMonth };
  if (t.kind === 'update') { e.amount = t.to.amount; e.day = t.to.day; }
  else e.endMonth = t.endMonth;
  return () => {
    const x = state.entries.find((y) => y.id === t.entryId);
    if (!x) return;
    x.amount = before.amount; x.day = before.day;
    if (before.endMonth) x.endMonth = before.endMonth; else delete x.endMonth;
  };
}

/** 받침에 맞는 을/를 */
const eul = (w) => {
  const c = (w || '').trim().slice(-1).charCodeAt(0);
  if (c >= 0xac00 && c <= 0xd7a3) return (c - 0xac00) % 28 ? '을' : '를';
  return '을(를)';
};

function label(t) {
  if (t.kind === 'new') return `${t.name}${eul(t.name)} 매월 ${t.day}일 ${fmtFull(t.amount)}으로 등록했어요`;
  if (t.kind === 'end') return `${t.name}${eul(t.name)} 예측에서 뺐어요`;
  return `${t.name}${eul(t.name)} ${fmtShort(t.to.amount)}, 매월 ${t.to.day}일로 고쳤어요`;
}

let _undoTimer = null;
function showUndo(text, run) {
  let el = document.getElementById('fx-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'fx-toast';
    el.className = 'fx-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.innerHTML = `<span>${esc(text)}</span>${run ? '<button type="button">실행 취소</button>' : ''}`;
  if (run) el.querySelector('button').onclick = () => { run(); el.classList.remove('show'); commit(); };
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(_undoTimer);
  _undoTimer = setTimeout(() => el.classList.remove('show'), 6000);
}

function commit() {
  save();
  renderAll();
}

function onClick(ev) {
  const b = ev.target.closest('[data-fx]');
  if (!b) return;
  ev.preventDefault();
  ev.stopPropagation();
  const act = b.dataset.fx;
  if (act === 'more') { _open = true; renderFixedReview(); return; }
  const { fix, fresh } = fixedTips();
  const all = [...fix, ...fresh];
  if (act === 'all') {
    const undos = all.map(applyTip).filter(Boolean);
    commit();
    showUndo(`${undos.length}개를 실제 기록에 맞췄어요`, () => undos.reverse().forEach((u) => u()));
    return;
  }
  const t = all.find((x) => x.id === b.dataset.id);
  if (!t) return;
  if (act === 'dismiss') {
    if (!state.dismissedRecurringMemos) state.dismissedRecurringMemos = [];
    state.dismissedRecurringMemos.push(t.id);
    commit();
    showUndo('다시 묻지 않을게요', () => { state.dismissedRecurringMemos = state.dismissedRecurringMemos.filter((x) => x !== t.id); });
    return;
  }
  const undo = applyTip(t);
  commit();
  showUndo(label(t), undo);
}

document.addEventListener('click', onClick);
