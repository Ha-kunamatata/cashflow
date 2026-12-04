// ════════════════════════════════════════════════════════
// ui.ts — 폼 / 시트 / 네비게이션 / 인터랙션
// ════════════════════════════════════════════════════════
// @ts-nocheck
import { effectiveDay } from './fixedSync';
import { INCOME_CATS, EXPENSE_CATS, LEDGER_CATEGORIES, LEDGER_INCOME_CATEGORIES, LEDGER_CAT_COLORS } from './config';
import { uid, today, dateKey, fmtFull, fmtShort, fmtSigned, escapeHtml, showBadge, toast, confirmDialog, openSheet, closeSheet } from './utils';
import { publishSharedGoal, fetchSharedGoalByCode, createHousehold, joinHousehold, leaveHousehold, getCurrentHouseholdCode } from './cloud';
import { state, save, syncLedgerToBalance, DEFAULT_CARDS, normalizeTheme, THEMES, type ThemeName } from './state';
import * as renderModule from './render';
import { getGeminiKey, setGeminiKey, hasGeminiKey, getHomeInsight, getLedgerAnalysis, chatWithAI, renderMarkdown } from './ai';
import { ASSET_TYPES, ASSET_PURPOSES, PURPOSE_COLORS } from './assets';
import { setMonthBudget, getMonthBudget, getMonthActual } from './budget';
import { computeStreak } from './streak';
import { markForecastSeen } from './onboard';
import { exitAltSpace } from './space';
import { openSettings } from './settingsPage';
import { icon, catIcon, subIcon, groupIcon } from './money/icons';
import { classify, learnHistory, merchantKey } from './bankImport';
import { removeWhere, restoreRemoved } from './listUndo';
import { showUndo } from './money/undoToast';
import { isBalanceHidden } from './balanceMask';
import { migrateCategoryNames, migrateCategoryList, replaceOldCategoryNames } from './categoryNames';

const _sameId = (a, b) => a?.id === b?.id;
/** state[key] 목록에서 지우고 '실행 취소'를 띄운다 (확인 창 없이) */
function _deleteWithUndo(key, pred, text, rerender) {
  const r = removeWhere(state[key] || [], pred);
  if (!r.removed.length) return;
  state[key] = r.list;
  save();
  rerender();
  showUndo(text, () => {
    state[key] = restoreRemoved(state[key] || [], r.removed, key === 'watchlist' ? (a, b) => a.symbol === b.symbol : _sameId);
    save();
    rerender();
  });
}

// ── 목표 관련 ────────────────────────────────────────────
let _editGoalId = null;

export function openGoalForm(id) {
  _editGoalId = id || null;
  const g = id ? (state.goals || []).find((x) => x.id === id) : null;

  document.getElementById('goal-sheet-title').textContent = g ? '목표 수정' : '목표 추가';
  document.getElementById('goal-emoji').value = g?.emoji || '';
  document.getElementById('goal-name').value = g?.name || '';
  document.getElementById('goal-target').value = g?.targetAmount || '';
  document.getElementById('goal-date').value = g?.targetDate || '';
  document.getElementById('goal-saved').value = g?.savedAmount || '';

  openSheet('goal-sheet');
  setTimeout(() => document.getElementById('goal-name')?.focus(), 80);
}

export function saveGoal() {
  const emoji = document.getElementById('goal-emoji').value.trim() || '🎯';
  const name = document.getElementById('goal-name').value.trim();
  const targetAmount = Number(document.getElementById('goal-target').value) || 0;
  // '2026-12', '2026.12', '2026년 12월' 모두 '202612'로
  const rawDate = document.getElementById('goal-date').value.trim();
  const dm = rawDate.match(/(\d{4})\D*(\d{1,2})/);
  const targetDate = dm && +dm[2] >= 1 && +dm[2] <= 12 ? `${dm[1]}${dm[2].padStart(2, '0')}` : '';
  if (rawDate && !targetDate) { toast('목표 시기는 202612처럼 연도와 월로 적어 주세요'); return; }
  const savedAmount = Number(document.getElementById('goal-saved').value) || 0;

  if (!name) { toast('목표 이름을 적어 주세요'); return; }
  if (!targetAmount) { toast('목표 금액을 적어 주세요'); return; }

  if (!state.goals) state.goals = [];

  const goal = { id: _editGoalId || uid(), emoji, name, targetAmount, targetDate, savedAmount };

  if (_editGoalId) {
    state.goals = state.goals.map((g) => (g.id === _editGoalId ? goal : g));
  } else {
    state.goals.push(goal);
  }

  save();
  closeSheet('goal-sheet');
  renderModule.renderGoals();
  showBadge('목표 저장됨');
}

export function deleteGoal(id) {
  _deleteWithUndo('goals', (g) => g.id === id, '목표를 지웠어요', () => renderModule.renderGoals());
}

// ── 네비게이션 ─────────────────────────────────────────
const PAGE_MAP = {
  home: 'page-home',
  assets: 'page-assets',
  loans: 'page-loans',
  forecast: 'page-forecast',
  entries: 'page-entries',
  ledger: 'page-ledger',
  report: 'page-report',
  goals: 'page-goals',
  wishlist: 'page-wishlist',
  finance: 'page-finance',
  settings: 'page-settings',
};
// 바텀 탭 5개와 각 탭에 묶인 화면. 한 탭에 화면이 둘 이상이면 상단에 전환 버튼을 띄운다.
const NAV_GROUPS: { tab: string; pages: { page: string; label: string }[] }[] = [
  { tab: 'home', pages: [{ page: 'home', label: '오늘' }] },
  { tab: 'ledger', pages: [{ page: 'ledger', label: '가계부' }, { page: 'entries', label: '고정 지출' }] },
  { tab: 'report', pages: [{ page: 'report', label: '리포트' }, { page: 'forecast', label: '잔고 예측' }] },
  { tab: 'goals', pages: [{ page: 'goals', label: '저축 목표' }, { page: 'wishlist', label: '위시리스트' }] },
  { tab: 'assets', pages: [{ page: 'assets', label: '자산' }, { page: 'loans', label: '대출' }, { page: 'finance', label: '투자' }] },
];
const groupOf = (page: string) => NAV_GROUPS.findIndex((g) => g.pages.some((p) => p.page === page));
let _curNavPage = 'home';

function renderSectionSwitch(page: string, pageEl: HTMLElement) {
  pageEl.querySelector(':scope > .section-switch')?.remove();
  const group = NAV_GROUPS[groupOf(page)];
  if (!group || group.pages.length < 2) return;
  const bar = document.createElement('div');
  bar.className = 'section-switch';
  bar.setAttribute('role', 'tablist');
  bar.innerHTML = group.pages
    .map((p) => `<button type="button" role="tab" data-goto="${p.page}" aria-selected="${p.page === page}" class="${p.page === page ? 'on' : ''}">${p.label}</button>`)
    .join('');
  bar.querySelectorAll<HTMLElement>('[data-goto]').forEach((b) =>
    b.addEventListener('click', () => { if (b.dataset.goto !== page) navigate(b.dataset.goto); }),
  );
  pageEl.prepend(bar);
}

export function navigate(page, _btn?) {
  // 설정은 공간 밖의 앱 화면이다: 연 곳으로 돌아오게 따로 연다 (settingsPage.ts)
  if (page === 'settings') { openSettings(); return; }
  exitAltSpace(); // 자금 화면으로 이동하면 건강, 성장 공간에서 빠져나온다
  if (!PAGE_MAP[page]) page = 'home';
  if (page === 'forecast') markForecastSeen();
  const prevIdx = groupOf(_curNavPage);
  const nextIdx = groupOf(page);
  _curNavPage = page;

  document.querySelectorAll('.page').forEach((p) => p.classList.remove('active', 'nav-right', 'nav-left'));
  const nextEl = document.getElementById(PAGE_MAP[page]);
  if (nextEl) {
    // 방향 클래스를 active 보다 먼저 추가 → active 추가 순간 이미 셀렉터가 매칭돼
    // 브라우저가 display:block + 애니메이션을 동시에 적용, 한 프레임 flash 없음
    const dirCls = (prevIdx >= 0 && nextIdx >= 0 && prevIdx !== nextIdx)
      ? (nextIdx > prevIdx ? 'nav-right' : 'nav-left') : '';
    if (dirCls) nextEl.classList.add(dirCls);
    nextEl.classList.add('active');
    if (dirCls) nextEl.addEventListener('animationend', () => nextEl.classList.remove(dirCls), { once: true });
  }

  // 자금 바텀 탭만 갱신 (건강 탭은 건드리지 않음). data-page로 정확히 매칭
  document.querySelectorAll('#bottom-nav .nav-btn').forEach((b) => b.classList.remove('active'));
  const tab = NAV_GROUPS[nextIdx]?.tab;
  if (tab) document.querySelector(`#bottom-nav .nav-btn[data-page="${tab}"]`)?.classList.add('active');

  if (page === 'home') document.dispatchEvent(new Event('onboard:refresh'));
  if (page === 'forecast') renderModule.renderForecast();
  if (page === 'ledger') renderModule.renderLedger();
  if (page === 'report') renderModule.renderReport();
  if (page === 'goals') renderModule.renderGoals();
  if (page === 'assets') renderModule.renderAssets();
  if (page === 'loans') renderModule.renderLoans();
  if (page === 'wishlist') renderModule.renderWishlist();
  if (page === 'finance') {
    renderModule.refreshAllStocks();
    renderModule.renderFinance();
  }
  // 렌더가 페이지 내용을 갈아끼울 수 있으므로 전환 버튼은 마지막에 붙인다
  if (nextEl) renderSectionSwitch(page, nextEl);

  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
}

// ── 테마 ───────────────────────────────────────────────
export const THEME_CACHE_KEY = 'jalsalja_theme';

/** 테마를 화면에 적용한다. 로그인 전 첫 화면도 같은 테마로 보이도록 기기에 기억해 둔다 */
export function applyTheme() {
  const t = normalizeTheme(state.theme);
  state.theme = t;
  paintTheme(t);
  try { localStorage.setItem(THEME_CACHE_KEY, t); } catch { /* 저장 불가 */ }
  document.querySelectorAll<HTMLElement>('.theme-option').forEach((b) => {
    const on = b.dataset.theme === t;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
}

export function paintTheme(t: ThemeName) {
  document.body.dataset.theme = t;
  // 라이트 계열 테마는 기존 라이트 보정 스타일도 함께 쓴다
  document.body.classList.toggle('light-theme', t !== 'dark');
  document.documentElement.style.colorScheme = t === 'dark' ? 'dark' : 'light';
  const meta = THEMES.find((x) => x.key === t)?.meta;
  if (meta) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', meta);
}

export function setTheme(t: ThemeName) {
  if (state.theme === t) return;
  state.theme = t;
  applyTheme();
  save();
}

// ── 잔고 시트 ──────────────────────────────────────────
// 잔고를 숨겨 둔 상태면 시트에서도 금액을 가리고, '보기'를 눌러야 보여 준다
let _balanceSheetMasked = false;

export function revealBalanceSheet() {
  const cur = document.getElementById('balance-sheet-current');
  const inp = document.getElementById('balance-sheet-input');
  const btn = document.getElementById('btn-balance-sheet-reveal');
  _balanceSheetMasked = false;
  if (cur) cur.textContent = fmtFull(state.balance);
  if (btn) btn.hidden = true;
  if (inp && !inp.value) {
    inp.value = state.balance || '';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  }
  inp?.focus();
}

export function openBalanceSheet() {
  const cur = document.getElementById('balance-sheet-current');
  const inp = document.getElementById('balance-sheet-input');
  const btn = document.getElementById('btn-balance-sheet-reveal');
  _balanceSheetMasked = isBalanceHidden();

  if (cur) cur.textContent = _balanceSheetMasked ? '●●●●●원' : fmtFull(state.balance);
  if (btn) btn.hidden = !_balanceSheetMasked;
  if (inp) {
    inp.value = _balanceSheetMasked ? '' : (state.balance || '');
    inp.placeholder = _balanceSheetMasked ? '새 잔고 입력' : '수정할 잔고 입력';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  }

  openSheet('balance-sheet');
  setTimeout(() => inp?.focus(), 80);
}

export function submitBalanceSheet() {
  const raw = document.getElementById('balance-sheet-input')?.value ?? '';
  // 가린 채로 빈칸이면 잔고를 0으로 바꾸지 않는다 (지금 금액을 보지 않았으니)
  if (_balanceSheetMasked && String(raw).trim() === '' && state.balance) { toast('새 잔고를 적어 주세요'); return; }
  state.balance = Number(raw) || 0;

  save();
  renderModule.renderHome();

  if (document.getElementById('page-forecast')?.classList.contains('active')) {
    renderModule.renderForecast();
  }

  closeSheet('balance-sheet');
  showBadge('잔고가 수정됐어요');
}

// ── 프로필 시트 ────────────────────────────────────────
export function openProfileSheet() {
  const user = window.currentUser;
  const avatar = document.getElementById('profile-sheet-avatar');
  const name = document.getElementById('profile-sheet-name');
  const email = document.getElementById('profile-sheet-email');

  if (name) name.textContent = user?.displayName || '사용자';
  if (email) email.textContent = user?.email || '-';

  if (avatar) {
    avatar.innerHTML = user?.photoURL
      ? `<img src="${escapeHtml(user.photoURL)}" alt="" referrerpolicy="no-referrer">`
      : (user?.displayName || user?.email || '?')[0].toUpperCase();
  }

  openSheet('profile-sheet');
}

export function confirmSignOut() {
  closeSheet('profile-sheet');
  openSheet('signout-sheet');
}

// ── 위험선 ─────────────────────────────────────────────
export function onDangerLineChange() {
  state.dangerLine = Number(document.getElementById('danger-line-input')?.value) || 0;

  const settingDanger = document.getElementById('setting-danger');
  if (settingDanger) settingDanger.value = state.dangerLine;

  save();
  renderModule.renderHome();

  if (document.getElementById('page-forecast')?.classList.contains('active')) {
    renderModule.renderForecast();
  }
}

export function saveSetting(key, val) {
  if (key === 'dangerLine') {
    state.dangerLine = Number(val) || 0;

    const dangerInput = document.getElementById('danger-line-input');
    if (dangerInput) dangerInput.value = state.dangerLine;

    save();
    renderModule.renderHome();
    if (document.getElementById('page-forecast')?.classList.contains('active')) {
      renderModule.renderForecast();
    }
  }
}

// ── 항목 폼 ────────────────────────────────────────────
export function showForm(entry) {
  document.getElementById('form-overlay').style.display = 'flex';
  document.body.style.overflow = 'hidden';

  state.editId = entry ? entry.id : null;
  state.formType = entry ? entry.type : 'income';

  updateTypeButtons(state.formType);

  document.getElementById('form-sheet-title').textContent = entry ? '항목 수정' : '항목 추가';
  document.getElementById('f-name').value = entry?.name || '';
  document.getElementById('f-amount').value = entry?.amount || '';
  document.getElementById('f-repeat').value = entry?.repeat || '매월';
  document.getElementById('f-day').value = entry?.day || '';
  document.getElementById('f-endmonth').value = entry?.endMonth || '';
  document.getElementById('f-date').value = entry?.date || '';
  document.getElementById('form-save-btn').textContent = entry ? '수정 완료' : '추가';

  // 카드 드롭다운 동적 생성
  const cards = (state.cards && state.cards.length > 0) ? state.cards : DEFAULT_CARDS;
  const cardSel = document.getElementById('f-card');
  if (cardSel) {
    cardSel.innerHTML = '<option value="">없음</option>' +
      cards.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${c.payDay}일)</option>`).join('');
    cardSel.value = entry?.card || '';
  }

  updateCatOptions(state.formType, entry?.category);
  onRepeatChange();
}

export function hideForm() {
  document.getElementById('form-overlay').style.display = 'none';
  document.body.style.overflow = '';
  state.editId = null;
}

export function closeFormIfOutside(e) {
  if (e.target === document.getElementById('form-overlay')) {
    hideForm();
  }
}

export function setFormType(type) {
  state.formType = type;
  updateTypeButtons(type);
  updateCatOptions(type);
}

function updateTypeButtons(type) {
  document.getElementById('type-income-btn').className = `type-btn ${type === 'income' ? 'income-active' : 'inactive'}`;
  document.getElementById('type-expense-btn').className = `type-btn ${type === 'expense' ? 'expense-active' : 'inactive'}`;
}

function updateCatOptions(type, selected) {
  const cats = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
  const first = selected || cats[0];
  // hidden input 값 초기화
  const hiddenInput = document.getElementById('f-category') as HTMLInputElement;
  if (hiddenInput) hiddenInput.value = first;

  const grid = document.getElementById('f-cat-grid');
  if (!grid) return;
  grid.innerHTML = cats.map(c => {
    const isSel = c === first;
    return `<button type="button" class="form-cat-chip${isSel ? ' selected' : ''}" data-cat="${c}">
      <span class="form-cat-ic">${subIcon(c, 16)}</span><span>${c}</span>
    </button>`;
  }).join('');

  grid.querySelectorAll('.form-cat-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      grid.querySelectorAll('.form-cat-chip').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      if (hiddenInput) hiddenInput.value = (btn as HTMLElement).dataset.cat || '';
    });
  });
}

export function onRepeatChange() {
  const rep = document.getElementById('f-repeat').value;

  document.getElementById('day-label').textContent =
    rep === '1회성' ? '기준일' : rep === '격주' ? '시작일' : '기준일 (매월 며칠)';

  document.getElementById('date-wrap').style.display = rep !== '매월' ? 'block' : 'none';
}

export function saveEntry() {
  const name = document.getElementById('f-name').value.trim();
  const amount = Number(document.getElementById('f-amount').value);

  if (!name || !amount) {
    toast('항목 이름과 금액을 적어 주세요');
    return;
  }

  const entry = {
    id: state.editId || uid(),
    type: state.formType,
    name,
    amount,
    category: document.getElementById('f-category').value,
    repeat: document.getElementById('f-repeat').value,
    day: parseInt(document.getElementById('f-day').value, 10) || null,
    card: document.getElementById('f-card').value,
    endMonth: document.getElementById('f-endmonth').value.trim() || null,
    date: document.getElementById('f-date').value || null,
  };

  if (state.editId) {
    state.entries = state.entries.map((e) => (e.id === state.editId ? entry : e));
  } else {
    state.entries.push(entry);
  }

  hideForm();
  save();
  renderModule.renderAll();
  showBadge('저장됨');
}

export function editEntry(id) {
  const entry = state.entries.find((x) => x.id === id);
  if (entry) showForm(entry);
}

export function deleteEntry(id) {
  const e = (state.entries || []).find((x) => x.id === id);
  _deleteWithUndo('entries', (x) => x.id === id, `${e?.name || '항목'}을(를) 지웠어요`, () => renderModule.renderAll());
}

// ── 카드 데이터 ────────────────────────────────────────
export function updateCardData(ym, card, val) {
  if (!state.cardData[ym]) state.cardData[ym] = {};
  state.cardData[ym][card] = Number(val) || 0;

  save();
  renderModule.renderHome();

  if (document.getElementById('page-forecast')?.classList.contains('active')) {
    renderModule.renderForecast();
  }
}

// ── 가계부 ─────────────────────────────────────────────
let _ledgerDayDate   = null; // 현재 열려있는 날짜 시트의 날짜
let _ledgerItemDate  = null; // 항목 폼의 대상 날짜
let _ledgerItemId    = null; // 수정 중인 항목 id (null이면 신규)
let _ledgerItemType  = 'expense';
let _ledgerCatGroup  = Object.keys(LEDGER_CATEGORIES)[0];
let _ledgerCategory  = LEDGER_CATEGORIES[Object.keys(LEDGER_CATEGORIES)[0]][0];
let _ledgerItemTag   = null; // 소비 유형 태그
let _ledgerCardId: string | null = null; // 선택된 카드 ID
let _calcAmountStr   = '';   // 현재 입력 중인 피연산자 문자열
let _calcLeft        = 0;    // 누적 좌항 값
let _calcOp: string | null = null; // 대기 중인 연산자 (+, -, ×)


// 날짜 셀 클릭 → 날짜 시트 열기
export function openLedgerDaySheet(dateStr) {
  _ledgerDayDate = dateStr;
  renderModule.setSelectedLedgerDate(dateStr);
  renderModule.renderLedger();
  _renderDaySheet();
  openSheet('ledger-day-sheet');
}

export function closeLedgerDaySheet() {
  _ledgerDayDate = null;
  renderModule.setSelectedLedgerDate(null);
  renderModule.renderLedger();
  closeSheet('ledger-day-sheet');
}

const _DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

function _renderDaySheet() {
  const dateStr = _ledgerDayDate;
  if (!dateStr) return;

  const d = new Date(dateStr);
  const items   = state.ledgerData?.[dateStr] || [];
  const expense = items.filter(i => i.type === 'expense').reduce((s, i) => s + i.amount, 0);
  const income  = items.filter(i => i.type === 'income' ).reduce((s, i) => s + i.amount, 0);
  const net     = income - expense;

  // 날짜 헤더
  const titleEl = document.getElementById('ledger-day-sheet-date');
  if (titleEl) titleEl.textContent = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  const daynameEl = document.getElementById('ledger-day-sheet-dayname');
  if (daynameEl) daynameEl.textContent = `${d.getFullYear()}년 ${_DAY_NAMES[d.getDay()]}요일`;

  // 요약 칩
  const summary = document.getElementById('ledger-day-sheet-summary');
  if (summary) {
    const netColor = net >= 0 ? 'var(--green2)' : 'var(--red2)';
    summary.innerHTML = `
      <div class="bs-day-sum-chip">
        <span class="bs-day-sum-lbl">지출</span>
        <span class="bs-day-sum-val red">${expense > 0 ? fmtShort(expense) : '없음'}</span>
      </div>
      <div class="bs-day-sum-chip">
        <span class="bs-day-sum-lbl">수입</span>
        <span class="bs-day-sum-val green">${income > 0 ? fmtShort(income) : '없음'}</span>
      </div>
      <div class="bs-day-sum-chip">
        <span class="bs-day-sum-lbl">남는 돈</span>
        <span class="bs-day-sum-val" style="color:${netColor}">${items.length ? fmtSigned(net) : '-'}</span>
      </div>`;
  }

  // 거래 목록
  const list = document.getElementById('ledger-day-items-list');
  if (!list) return;

  if (items.length === 0) {
    list.innerHTML = `
      <div class="bs-day-empty">
        <div class="bs-day-empty-icon">${icon('inbox', 30, 1.5)}</div>
        <div class="bs-day-empty-title">기록이 없어요</div>
        <div class="bs-day-empty-sub">아래 버튼으로 첫 항목을 추가해 보세요</div>
      </div>`;
    return;
  }

  const cardMap: Record<string, { name: string; color: string }> = {};
  (state.cards || []).forEach(c => { cardMap[c.id] = { name: c.name, color: c.color || 'var(--c-accent)' }; });

  list.innerHTML = items.map((item, idx) => {
    const col  = LEDGER_CAT_COLORS[item.category] || 'var(--k5t)';
    const sign = item.type === 'expense' ? '\u2212' : '+';
    const amtCls = item.type === 'expense' ? 'red' : 'green';
    const cardInfo = item.cardId && cardMap[item.cardId];
    return `
      <div class="bs-tx-card" data-id="${item.id}" role="button" tabindex="0" aria-label="${escapeHtml(item.memo || item.category)} ${fmtFull(item.amount)} 고치기" style="animation-delay:${idx * 40}ms">
        ${catIcon(item.category, item.memo, item.type)}
        <div class="bs-tx-body">
          <div class="bs-tx-name">${escapeHtml(item.memo || item.category)}</div>
          <div class="bs-tx-meta">
            <span class="bs-tx-cat">${escapeHtml(item.category)}</span>
            ${cardInfo ? `<span class="bs-tx-card-chip" style="background:${cardInfo.color}1a;color:${cardInfo.color}">${icon('card', 12)} ${escapeHtml(cardInfo.name)}</span>` : ''}
          </div>
        </div>
        <div class="bs-tx-right">
          <span class="bs-tx-amount ${amtCls}">${sign}${fmtShort(item.amount)}</span>
          <div class="bs-tx-actions">
            <button type="button" class="bs-tx-btn bs-tx-btn-del lday-del-btn" data-id="${item.id}" aria-label="${escapeHtml(item.memo || item.category)} 지우기">삭제</button>
          </div>
        </div>
      </div>`;
  }).join('');
}

// 항목 추가/수정 폼 열기
export function openLedgerItemForm(dateStr, itemId) {
  _ledgerItemDate = dateStr || _ledgerDayDate;
  _ledgerItemId   = itemId || null;

  const existing = itemId
    ? (state.ledgerData?.[_ledgerItemDate] || []).find(i => i.id === itemId)
    : null;

  _ledgerItemType  = existing?.type     || 'expense';
  _ledgerCategory  = existing?.category || LEDGER_CATEGORIES[_ledgerCatGroup]?.[0] || '기타';
  if (existing) {
    for (const [grp, cats] of Object.entries(LEDGER_CATEGORIES)) {
      if (cats.includes(_ledgerCategory)) { _ledgerCatGroup = grp; break; }
    }
  } else {
    const recentCats = _getRecentCats();
    if (recentCats.length) {
      _ledgerCatGroup = _RECENT_GROUP;
      _ledgerCategory = recentCats[0];
    }
  }

  // 계산기 금액 초기화
  _calcAmountStr = existing?.amount ? String(existing.amount) : '';
  _calcLeft = 0;
  _calcOp = null;
  _updateCalcDisplay();

  const titleEl = document.getElementById('ledger-item-sheet-title');
  if (titleEl) {
    const d = new Date(_ledgerItemDate);
    titleEl.textContent = `${d.getMonth() + 1}월 ${d.getDate()}일${existing ? ' 기록 고치기' : ''}`;
  }
  const delBtn = document.getElementById('btn-ledger-item-delete');
  if (delBtn) delBtn.hidden = !existing;
  const oneBtn = document.getElementById('btn-ledger-oneline');
  if (oneBtn) oneBtn.hidden = !!existing;

  const memoEl = document.getElementById('ledger-item-memo') as HTMLInputElement;
  if (memoEl) memoEl.value = existing?.memo || '';
  // 새 기록이면 메모를 보고 카테고리를 골라 준다 (직접 고르면 멈춤)
  _catTouched = !!existing;
  _historyCache = null;
  _setAutoCatHint('');

  _ledgerItemTag = existing?.tag || null;
  _ledgerCardId = existing?.cardId || null;
  _renderTagButtons();
  _renderItemFormType();
  renderLedgerTemplates();
  openSheet('ledger-item-sheet');
}

/** 고치는 중인 기록을 지운다 (시트 위 '삭제') */
export function deleteCurrentLedgerItem() {
  const dk = _ledgerItemDate, id = _ledgerItemId;
  if (!dk || !id) return;
  closeLedgerItemForm();
  deleteLedgerItem(dk, id);
}

export function closeLedgerItemForm() {
  _calcAmountStr = '';
  _calcLeft = 0;
  _calcOp = null;
  _ledgerCardId = null;
  closeSheet('ledger-item-sheet');
}

export function setLedgerItemType(type) {
  _ledgerItemType = type;
  if (type === 'expense') {
    const cats = LEDGER_CATEGORIES[_ledgerCatGroup];
    _ledgerCategory = cats?.includes(_ledgerCategory) ? _ledgerCategory : cats?.[0] || '기타';
  } else {
    _ledgerCategory = LEDGER_INCOME_CATEGORIES.includes(_ledgerCategory) ? _ledgerCategory : LEDGER_INCOME_CATEGORIES[0];
  }
  _renderItemFormType();
  const memo = (document.getElementById('ledger-item-memo') as HTMLInputElement | null)?.value || '';
  if (memo) autoCategoryFromMemo(memo);
}

export function getCatIcon(cat: string): string {
  return subIcon(cat);
}

export function selectLedgerCatGroup(groupName) {
  _ledgerCatGroup = groupName;
  if (groupName === _RECENT_GROUP) {
    _ledgerCategory = _getRecentCats()[0] || '기타';
  } else {
    _ledgerCategory = LEDGER_CATEGORIES[groupName]?.[0] || '기타';
  }
  _renderCatChips();
  _renderCatGroupTabs();
}

// ── 메모로 카테고리 자동 추천 ──
let _catTouched = false;
let _historyCache: Map<string, string> | null = null;

function _setAutoCatHint(text: string) {
  const el = document.getElementById('bs-cat-auto');
  if (!el) return;
  el.textContent = text;
  el.hidden = !text;
}

/** 메모 입력에 맞춰 카테고리를 고른다 */
export function autoCategoryFromMemo(memo: string) {
  if (_catTouched || !memo.trim()) { if (!_catTouched) _setAutoCatHint(''); return; }
  if (!_historyCache) _historyCache = learnHistory(state.ledgerData || {});
  const c = classify(memo, _ledgerItemType, { rules: state.catRules || {}, history: _historyCache });
  if (c.source === 'default') { _setAutoCatHint(''); return; }
  if (c.category === _ledgerCategory) { _setAutoCatHint('자동'); return; }
  const valid = _ledgerItemType === 'income'
    ? (LEDGER_INCOME_CATEGORIES as readonly string[]).includes(c.category)
    : Object.values(LEDGER_CATEGORIES).some((cats) => cats.includes(c.category));
  if (!valid) return;
  _ledgerCategory = c.category;
  if (_ledgerItemType === 'expense') {
    for (const [grp, cats] of Object.entries(LEDGER_CATEGORIES)) if (cats.includes(c.category)) { _ledgerCatGroup = grp; break; }
  }
  _updateCatRow();
  _renderCatChips();
  _renderCatGroupTabs();
  _setAutoCatHint('자동');
}

export function selectLedgerCat(catName) {
  _catTouched = true;
  _setAutoCatHint('');
  _ledgerCategory = catName;
  _renderCatChips();
  _updateCatRow();
  // 고르면 바로 닫는다 (저장 버튼을 따로 누르지 않아도 되게)
  setTimeout(() => closeSheet('ledger-cat-sheet'), 120);
}

function _updateCalcDisplay() {
  const valEl  = document.getElementById('calc-display-value');
  const exprEl = document.getElementById('calc-expr-display');
  const wrap   = document.getElementById('calc-amount-display');
  if (!valEl) return;

  const num = parseInt(_calcAmountStr || '0', 10) || 0;
  valEl.textContent = num.toLocaleString('ko-KR');

  // pop animation on value change
  valEl.classList.remove('updated');
  void (valEl as HTMLElement).offsetWidth;
  valEl.classList.add('updated');

  if (exprEl) {
    if (_calcOp !== null) {
      exprEl.textContent = `${_calcLeft.toLocaleString('ko-KR')} ${_calcOp}`;
      exprEl.style.display = '';
    } else {
      exprEl.textContent = '';
      exprEl.style.display = 'none';
    }
  }

  if (wrap) {
    wrap.className = `bs-amount-display ${_ledgerItemType === 'expense' ? 'expense' : 'income'}`;
  }
}

function _calcApplyOp(left: number, op: string, right: number): number {
  if (op === '+') return left + right;
  if (op === '-') return Math.max(0, left - right);
  if (op === '×') return left * right;
  return right;
}

function _handleCalcKey(key: string) {
  if (key === 'save') {
    if (navigator.vibrate) navigator.vibrate([30, 20, 30]);
    saveLedgerItem();
    return;
  }

  // 연산자 키 처리
  if (key === '+' || key === '-' || key === '×') {
    if (navigator.vibrate) navigator.vibrate(8);
    const cur = parseInt(_calcAmountStr || '0', 10) || 0;
    if (_calcOp !== null) {
      _calcLeft = _calcApplyOp(_calcLeft, _calcOp, cur);
    } else {
      _calcLeft = cur;
    }
    _calcOp = key;
    _calcAmountStr = '';
    _updateCalcDisplay();
    return;
  }

  if (key === 'del') {
    if (navigator.vibrate) navigator.vibrate(15);
    if (_calcAmountStr) {
      _calcAmountStr = _calcAmountStr.slice(0, -1);
    } else if (_calcOp !== null) {
      // 연산자 취소 → 좌항 복원
      _calcAmountStr = String(_calcLeft);
      _calcLeft = 0;
      _calcOp = null;
    }
  } else if (key === 'clear' || key === 'C') {
    if (navigator.vibrate) navigator.vibrate(15);
    _calcAmountStr = '';
    _calcLeft = 0;
    _calcOp = null;
  } else if (key === ',000') {
    if (_calcAmountStr && _calcAmountStr !== '0' && _calcAmountStr.length < 8) {
      _calcAmountStr += '000';
      if (navigator.vibrate) navigator.vibrate(8);
    }
  } else if (key === '00') {
    if (_calcAmountStr && _calcAmountStr !== '0' && _calcAmountStr.length < 9) {
      _calcAmountStr += '00';
      if (navigator.vibrate) navigator.vibrate(8);
    }
  } else if (/^\d$/.test(key)) {
    if (_calcAmountStr === '0') _calcAmountStr = key;
    else if (_calcAmountStr.length < 10) _calcAmountStr += key;
    if (navigator.vibrate) navigator.vibrate(8);
  }
  _updateCalcDisplay();
}

// 계산기 키패드 이벤트 위임 설정 (한 번만)
let _calcKeypadReady = false;
function _setupCalcKeypad() {
  if (_calcKeypadReady) return;
  _calcKeypadReady = true;
  const sheet = document.getElementById('ledger-item-sheet');
  sheet?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-key]') as HTMLElement;
    if (!btn) return;
    const key = btn.dataset.key;
    if (key) _handleCalcKey(key);
  });
  sheet?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-quick]') as HTMLElement;
    if (!btn) return;
    const add = parseInt(btn.dataset.quick || '0', 10);
    if (!add) return;
    const cur = parseInt(_calcAmountStr || '0', 10) || 0;
    _calcAmountStr = String(cur + add);
    if (navigator.vibrate) navigator.vibrate(8);
    _updateCalcDisplay();
  });
}

function _updateCatRow() {
  const iconEl  = document.getElementById('bs-cat-icon');
  const labelEl = document.getElementById('bs-cat-label');
  if (iconEl)  iconEl.innerHTML  = subIcon(_ledgerCategory, 18);
  if (labelEl) labelEl.textContent = _ledgerCategory;
}

function _updatePaymentRow() {
  const rowEl   = document.getElementById('btn-open-payment-sheet') as HTMLElement | null;
  const labelEl = document.getElementById('bs-payment-label');
  if (!labelEl) return;
  if (_ledgerItemType !== 'expense' || (state.cards || []).length === 0) {
    if (rowEl) rowEl.style.display = 'none';
    return;
  }
  if (rowEl) rowEl.style.display = '';
  if (!_ledgerCardId) {
    labelEl.textContent = '현금';
  } else {
    const card = (state.cards || []).find(c => c.id === _ledgerCardId);
    labelEl.textContent = card ? card.name : '현금';
  }
}

export function openCatSheet() {
  const titleEl = document.getElementById('bs-cat-sheet-title');
  if (titleEl) titleEl.textContent = _ledgerItemType === 'income' ? '수입 카테고리 선택' : '지출 카테고리 선택';
  _renderCatGroupTabs();
  _renderCatChips();
  openSheet('ledger-cat-sheet');
}

export function closeCatSheet() {
  closeSheet('ledger-cat-sheet');
}

export function openPaymentSheet() {
  _renderPaymentSheet();
  openSheet('ledger-payment-sheet');
}

export function closePaymentSheet() {
  closeSheet('ledger-payment-sheet');
}

function _renderPaymentSheet() {
  const el = document.getElementById('ledger-payment-list');
  if (!el) return;
  const cards = state.cards || [];
  const debitCards  = cards.filter(c => c.type !== 'credit');
  const creditCards = cards.filter(c => c.type === 'credit');

  const opt = (id: string, emoji: string, name: string, sel: boolean, color?: string) => `
    <button class="pay-option${sel ? ' pay-selected' : ''}" data-pay-id="${escapeHtml(id)}">
      ${color
        ? `<span class="pay-option-dot" style="background:${color}"></span>`
        : `<span class="pay-option-emoji">${emoji}</span>`}
      <span class="pay-option-name">${name}</span>
      ${sel ? `<span class="pay-option-check">${icon('check', 14, 2.4)}</span>` : ''}
    </button>`;

  let html = opt('', icon('cash', 18), '현금', !_ledgerCardId);
  if (debitCards.length > 0) {
    html += `<div class="pay-section-label">체크카드</div>`;
    html += debitCards.map(c => opt(c.id, '', escapeHtml(c.name), _ledgerCardId === c.id, c.color || 'var(--c-accent)')).join('');
  }
  if (creditCards.length > 0) {
    html += `<div class="pay-section-label">신용카드</div>`;
    html += creditCards.map(c => opt(c.id, '', escapeHtml(c.name), _ledgerCardId === c.id, c.color || 'var(--c-accent)')).join('');
  }
  el.innerHTML = html;
}

export function selectPaymentMethod(cardId: string) {
  _ledgerCardId = cardId || null;
  _renderCardPicker();
  _updatePaymentRow();
  closePaymentSheet();
}

function _syncCardDataFromLedger(ym: string, cardId: string) {
  const ymDash = ym.slice(0, 4) + '-' + ym.slice(4);
  const total = Object.entries(state.ledgerData || {})
    .filter(([dk]) => dk.startsWith(ymDash))
    .flatMap(([, items]) => items)
    .filter(i => i.type === 'expense' && i.cardId === cardId)
    .reduce((s, i) => s + i.amount, 0);
  if (!state.cardData) (state as any).cardData = {};
  if (!(state as any).cardData[ym]) (state as any).cardData[ym] = {};
  (state as any).cardData[ym][cardId] = total;
}

function _renderItemFormType() {
  const expBtn = document.getElementById('ledger-type-expense');
  const incBtn = document.getElementById('ledger-type-income');
  if (expBtn) expBtn.className = `bs-type-pill${_ledgerItemType === 'expense' ? ' expense bs-type-active' : ''}`;
  if (incBtn) incBtn.className = `bs-type-pill${_ledgerItemType === 'income'  ? ' income bs-type-active'  : ''}`;

  _updateCalcDisplay();
  _updateCatRow();
  _updatePaymentRow();
  _renderCardPicker();
  _setupCalcKeypad();
}

function _renderCardPicker() {
  const row = document.getElementById('ledger-card-picker-row');
  const chips = document.getElementById('ledger-card-chips');
  if (!row || !chips) return;

  const cards = state.cards || [];
  // 수입이면 숨김
  if (_ledgerItemType !== 'expense' || cards.length === 0) {
    row.style.display = 'none';
    return;
  }
  row.style.display = '';

  const cashItem = `<button class="ledger-card-chip ${!_ledgerCardId ? 'active' : ''}" data-card-id="">현금</button>`;
  const cardItems = cards.map(c => {
    const sel = _ledgerCardId === c.id;
    const dot = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c.color || 'var(--c-accent)'};margin-right:4px;vertical-align:middle;flex-shrink:0"></span>`;
    return `<button class="ledger-card-chip ${sel ? 'active' : ''}" data-card-id="${escapeHtml(c.id)}">${dot}${escapeHtml(c.name)}</button>`;
  }).join('');

  chips.innerHTML = cashItem + cardItems;
}

export function selectLedgerCard(cardId: string) {
  _ledgerCardId = cardId || null;
  _renderCardPicker();
}

const _RECENT_CATS_KEY = 'recentCats';
const _RECENT_CATS_MAX = 8;

function _getRecentCats(): string[] {
  try {
    const raw = localStorage.getItem(_RECENT_CATS_KEY) || '[]';
    const list = migrateCategoryList(JSON.parse(raw));
    if (raw !== JSON.stringify(list) && raw.includes('\u00B7')) localStorage.setItem(_RECENT_CATS_KEY, JSON.stringify(list));
    return list;
  } catch { return []; }
}
function _pushRecentCat(cat: string) {
  const arr = _getRecentCats().filter(c => c !== cat);
  arr.unshift(cat);
  localStorage.setItem(_RECENT_CATS_KEY, JSON.stringify(arr.slice(0, _RECENT_CATS_MAX)));
}

const _RECENT_GROUP = '최근';


function _renderCatGroupTabs() {
  const el = document.getElementById('ledger-cat-groups');
  if (!el) return;
  if (_ledgerItemType === 'income') { el.style.display = 'none'; return; }
  el.style.display = '';
  const recentCats = _getRecentCats();
  const groups = recentCats.length
    ? [_RECENT_GROUP, ...Object.keys(LEDGER_CATEGORIES)]
    : Object.keys(LEDGER_CATEGORIES);
  el.innerHTML = groups.map(grp => {
    const shortLabel = grp === _RECENT_GROUP ? '최근' : grp.split('/')[0];
    return `<button class="bs-cat-group-tab${grp === _ledgerCatGroup ? ' active' : ''}" data-group="${escapeHtml(grp)}">
      <span class="bs-cat-group-emoji">${groupIcon(grp, 18)}</span>
      <span class="bs-cat-group-label">${escapeHtml(shortLabel)}</span>
    </button>`;
  }).join('');
  requestAnimationFrame(() => {
    const active = el.querySelector('.bs-cat-group-tab.active') as HTMLElement | null;
    if (active) active.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  });
}

function _renderCatChips() {
  const el = document.getElementById('ledger-cat-chips');
  if (!el) return;

  let cats: string[];
  if (_ledgerItemType === 'income') {
    cats = [...LEDGER_INCOME_CATEGORIES];
  } else if (_ledgerCatGroup === _RECENT_GROUP) {
    cats = _getRecentCats();
    if (!cats.length) cats = (Object.values(LEDGER_CATEGORIES) as string[][]).flat().slice(0, 8);
  } else {
    cats = [...(LEDGER_CATEGORIES[_ledgerCatGroup] || [])];
  }

  el.className = 'bs-cat-grid-3';
  el.innerHTML = cats.map(cat => {
    const col = LEDGER_CAT_COLORS[cat] || 'var(--k5t)';
    const sel  = cat === _ledgerCategory;
    return `<button class="bs-cat-card${sel ? ' bs-cat-selected' : ''}" data-cat="${escapeHtml(cat)}" style="--cat-col:${col}">
      <span class="bs-cat-card-icon">${subIcon(cat, 22)}</span>
      <span class="bs-cat-card-name">${escapeHtml(cat)}</span>
      ${sel ? `<span class="bs-cat-check">${icon('check', 12, 2.4)}</span>` : ''}
    </button>`;
  }).join('');
}

export function selectLedgerTag(tag) {
  _ledgerItemTag = _ledgerItemTag === tag ? null : tag;
  _renderTagButtons();
}

function _renderTagButtons() {
  const row = document.getElementById('ledger-tag-row');
  if (!row) return;
  row.querySelectorAll('.ledger-tag-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tag === _ledgerItemTag);
  });
}

export function saveLedgerItem() {
  // 연산자가 있으면 최종 계산
  const rightVal = parseInt(_calcAmountStr || '0', 10) || 0;
  const amt = _calcOp !== null
    ? _calcApplyOp(_calcLeft, _calcOp, rightVal)
    : (rightVal || Number((document.getElementById('ledger-item-amount') as HTMLInputElement)?.value) || 0);
  const memo = (document.getElementById('ledger-item-memo') as HTMLInputElement)?.value.trim() || '';

  if (!amt) {
    const disp = document.getElementById('calc-amount-display');
    if (disp) { disp.style.animation = 'none'; disp.offsetHeight; disp.style.animation = 'shake 0.3s ease'; }
    return;
  }
  if (!_ledgerItemDate) return;

  if (!state.ledgerData) state.ledgerData = {};
  if (!state.ledgerData[_ledgerItemDate]) state.ledgerData[_ledgerItemDate] = [];

  // Capture old cardId before editing (for card sync)
  const oldItem    = _ledgerItemId
    ? (state.ledgerData[_ledgerItemDate] || []).find(i => i.id === _ledgerItemId)
    : null;
  const oldCardId  = oldItem?.cardId;

  const item = {
    id:       _ledgerItemId || uid(),
    type:     _ledgerItemType,
    category: _ledgerCategory,
    amount:   amt,
    memo,
    ..._ledgerItemTag ? { tag: _ledgerItemTag } : {},
    ...(_ledgerItemType === 'expense' && _ledgerCardId) ? { cardId: _ledgerCardId } : {},
  };

  if (_ledgerItemId) {
    state.ledgerData[_ledgerItemDate] = state.ledgerData[_ledgerItemDate].map(i =>
      i.id === _ledgerItemId ? item : i
    );
  } else {
    state.ledgerData[_ledgerItemDate].push(item);
  }

  if (item.type === 'expense') _pushRecentCat(item.category);
  // 직접 고른 분류는 다음 자동 분류와 내역 불러오기에 쓴다
  const mKey = merchantKey(memo);
  if (_catTouched && mKey.length >= 2) {
    if (!state.catRules) state.catRules = {};
    state.catRules[`${item.type}:${mKey}`] = item.category;
    const keys = Object.keys(state.catRules);
    if (keys.length > 600) delete state.catRules[keys[0]];
  }

  // Auto-sync card spending totals
  const ym = _ledgerItemDate.slice(0, 7).replace('-', '');
  if (item.type === 'expense' && item.cardId) _syncCardDataFromLedger(ym, item.cardId);
  if (oldCardId && oldCardId !== item.cardId) _syncCardDataFromLedger(ym, oldCardId);

  syncLedgerToBalance();
  save();

  closeLedgerItemForm();
  // 날짜 시트 갱신
  if (_ledgerDayDate === _ledgerItemDate) _renderDaySheet();
  renderModule.renderLedger();
  renderModule.renderHome();
  if (document.getElementById('page-report')?.classList.contains('active')) renderModule.renderReport?.();
  showBadge('가계부 저장됨');
}

function _afterLedgerChange(dateStr, item) {
  // 카드 결제면 카드 사용액도 다시 맞춘다
  if (item?.type === 'expense' && item?.cardId) {
    _syncCardDataFromLedger(dateStr.slice(0, 7).replace('-', ''), item.cardId);
  }
  syncLedgerToBalance();
  save();
  _renderDaySheet();
  renderModule.renderLedger();
  renderModule.renderHome();
  if (document.getElementById('page-report')?.classList.contains('active')) renderModule.renderReport?.();
}

export interface LedgerAdd {
  date: string;
  type: 'expense' | 'income';
  category: string;
  amount: number;
  memo: string;
  cardId?: string | null;
}

/**
 * 한 줄 기록, 공유한 결제 알림: 여러 항목을 한 번에 넣는다.
 * 직접 기록할 때와 같이 카드 사용액, 잔고를 맞추고 저장, 다시 그린다. 되돌리기 함수를 돌려준다.
 */
export function addLedgerItems(rows: LedgerAdd[]): () => void {
  if (!state.ledgerData) state.ledgerData = {};
  const added: { date: string; id: string; cardId: string | null }[] = [];
  for (const r of rows) {
    if (!r.date || !(r.amount > 0)) continue;
    const cardId = r.type === 'expense' && r.cardId ? r.cardId : null;
    const item = { id: uid(), type: r.type, category: r.category, amount: Math.round(r.amount), memo: (r.memo || '').slice(0, 40), tag: null, ...(cardId ? { cardId } : {}) };
    (state.ledgerData[r.date] ||= []).push(item);
    added.push({ date: r.date, id: item.id, cardId });
    if (item.type === 'expense') _pushRecentCat(item.category);
  }
  const refresh = () => {
    const synced = new Set<string>();
    for (const a of added) {
      const ym = a.date.slice(0, 7).replace('-', '');
      if (a.cardId && !synced.has(ym + a.cardId)) { synced.add(ym + a.cardId); _syncCardDataFromLedger(ym, a.cardId); }
    }
    syncLedgerToBalance();
    save();
    renderModule.renderAll();
  };
  if (added.length) refresh();
  return () => {
    if (!added.length) return;
    for (const a of added) {
      const list = state.ledgerData?.[a.date];
      if (!list) continue;
      const left = list.filter((i) => i.id !== a.id);
      if (left.length) state.ledgerData[a.date] = left; else delete state.ledgerData[a.date];
    }
    refresh();
  };
}

/** 가계부 항목 지우기: 확인 창 없이 바로 지우고 6초 동안 되돌릴 수 있다 */
export function deleteLedgerItem(dateStr, itemId) {
  if (!state.ledgerData?.[dateStr]) return;
  const r = removeWhere(state.ledgerData[dateStr], (i) => i.id === itemId);
  if (!r.removed.length) return;
  const deleted = r.removed[0].item;
  if (r.list.length) state.ledgerData[dateStr] = r.list;
  else delete state.ledgerData[dateStr];
  _afterLedgerChange(dateStr, deleted);
  const label = deleted.memo || deleted.category || '항목';
  showUndo(`${label} ${fmtShort(deleted.amount)}을(를) 지웠어요`, () => {
    if (!state.ledgerData) state.ledgerData = {};
    state.ledgerData[dateStr] = restoreRemoved(state.ledgerData[dateStr] || [], r.removed, _sameId);
    _afterLedgerChange(dateStr, deleted);
  });
}

// 날짜 시트에서 항목 삭제 (현재 열려있는 날짜 기준)
export function deleteLedgerCurrentDayItem(itemId) {
  if (!_ledgerDayDate) return;
  deleteLedgerItem(_ledgerDayDate, itemId);
}

// ── 데이터 관리 ────────────────────────────────────────
export function exportData() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
  );
  a.download = `jalsalja_${dateKey(today())}.json`;
  a.click();
}

export function exportCsvData() {
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const BOM = '﻿'; // Excel UTF-8 BOM
  const rows: string[] = ['날짜,요일,유형,카테고리,금액,메모,태그'];
  const sorted = Object.entries(state.ledgerData || {}).sort((a, b) => a[0].localeCompare(b[0]));
  for (const [dk, items] of sorted) {
    const dow = DAYS[new Date(dk).getDay()];
    for (const item of items) {
      const type = item.type === 'income' ? '수입' : '지출';
      const memo = (item.memo || '').replace(/"/g, '""');
      // 분류 이름에 쉼표가 들어가므로(예: 운동, 헬스) 따옴표로 감싼다
      const cat = String(item.category || '').replace(/"/g, '""');
      rows.push(`${dk},${dow},${type},"${cat}",${item.amount},"${memo}",${item.tag || ''}`);
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([BOM + rows.join('\n')], { type: 'text/csv;charset=utf-8;' }));
  a.download = `jalsalja_${dateKey(today())}.csv`;
  a.click();
}

export function addQuickLedgerItem(item: { type: string; category: string; amount: number; memo?: string }) {
  const dk = dateKey(today());
  if (!state.ledgerData) state.ledgerData = {};
  if (!state.ledgerData[dk]) state.ledgerData[dk] = [];
  state.ledgerData[dk].push({ id: uid(), type: item.type, category: item.category, amount: item.amount, memo: item.memo || '' });
  syncLedgerToBalance();
  save();
  showBadge(`${item.category} ${fmtShort(item.amount)} 오늘 추가됨`);
}

export function applyBudgetCarryover(year?: number, month?: number) {
  const now = today();
  const y = year ?? now.getFullYear();
  const m = month ?? now.getMonth();
  let prevM = m - 1, prevY = y;
  if (prevM < 0) { prevM = 11; prevY--; }

  const prevBudget = getMonthBudget(state.budgets, prevY, prevM);
  const prevActual = getMonthActual(state.ledgerData, prevY, prevM);
  const currentBudget = getMonthBudget(state.budgets, y, m);
  if (!state.budgetCarryover) state.budgetCarryover = {};

  const ym = `${y}-${String(m + 1).padStart(2, '0')}`;
  if (state.budgetCarryover[ym]) { showBadge('이미 이월이 적용된 달입니다'); return; }

  let applied = false;
  for (const [cat, budgeted] of Object.entries(prevBudget)) {
    const leftover = budgeted - (prevActual[cat] || 0);
    if (leftover > 0) {
      setMonthBudget(state.budgets, y, m, cat, (currentBudget[cat] || 0) + leftover);
      applied = true;
    }
  }
  if (!applied) { showBadge('이월할 전월 잔여 예산이 없어요'); return; }

  state.budgetCarryover[ym] = true;
  save();
  showBadge('전월 미사용 예산이 이월됐어요');
  renderModule.renderBudget();
}

export function convertWishToGoal(wishId: string) {
  const wish = (state.wishlist || []).find(w => w.id === wishId);
  if (!wish) return;
  const goalName = wish.name;
  const goalAmount = wish.price ? Number(wish.price) : 0;
  openGoalForm(null);
  setTimeout(() => {
    const nameEl = document.getElementById('goal-name') as HTMLInputElement;
    const amtEl = document.getElementById('goal-amount') as HTMLInputElement;
    const emojiEl = document.getElementById('goal-emoji') as HTMLInputElement;
    if (nameEl) nameEl.value = goalName;
    if (amtEl) amtEl.value = String(goalAmount);
    if (emojiEl) emojiEl.value = '🎯';
  }, 80);
  showBadge('위시리스트에서 목표로 전환');
}

export function importDataClick() {
  document.getElementById('import-file').click();
}

export function importData(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();

  reader.onload = (ev) => {
    try {
      const imported = JSON.parse(ev.target.result);
      if (typeof imported !== 'object' || imported === null || Array.isArray(imported)) {
        throw new Error('invalid');
      }
      if (!Array.isArray(imported.entries)) imported.entries = [];
      if (typeof imported.cardData !== 'object' || imported.cardData === null) imported.cardData = {};
      if (typeof imported.checkData !== 'object' || imported.checkData === null) imported.checkData = {};
      if (typeof imported.ledgerData !== 'object' || imported.ledgerData === null) imported.ledgerData = {};
      if (typeof imported.balance !== 'number') delete imported.balance;
      if (!Array.isArray(imported.assets)) imported.assets = [];
      if (!Array.isArray(imported.loans)) imported.loans = [];
      if (typeof imported.budgets !== 'object' || imported.budgets === null || Array.isArray(imported.budgets)) imported.budgets = {};
      if (!Array.isArray(imported.badges)) imported.badges = [];
      if (typeof imported.streak !== 'object' || imported.streak === null || Array.isArray(imported.streak)) imported.streak = { count: 0, lastDate: '' };
      Object.assign(state, imported);
      migrateCategoryNames(state);
      save();
      renderModule.renderAll();
      showBadge('가져오기 완료');
    } catch (err) {
      toast('파일 형식이 맞지 않아요. 백업 파일인지 확인해 주세요');
    }
  };

  reader.readAsText(file);
}

export function resetAll() {
  state.entries = [];
  state.cardData = {};
  state.checkData = {};
  state.ledgerData = {};
  state.appliedCheckData = {};
  state.balance = 0;
  state.assets = [];
  state.loans = [];
  state.budgets = {};
  state.badges = [];
  state.streak = { count: 0, lastDate: '' };

  save();
  applyTheme();
  renderModule.renderAll();
}

// ════════════════════════════════════════════════════════
// AI 기능
// ════════════════════════════════════════════════════════

// ── Gemini API 키 설정 ────────────────────────────────
export function initGeminiKeyUI() {
  const input = document.getElementById('gemini-api-key-input');
  const status = document.getElementById('gemini-key-status');
  const fab = document.getElementById('btn-ai-chat-fab');
  const insightCard = document.getElementById('ai-insight-card');

  if (input) {
    const stored = getGeminiKey();
    input.value = stored ? '••••••••••••••••••••' : '';
    if (status) status.textContent = stored ? 'API 키가 저장되어 있어요' : '키를 넣으면 AI 기능이 켜져요';
  }

  // AI insight card & FAB are always visible
  if (fab) fab.style.display = 'flex';
  if (insightCard) insightCard.style.display = 'block';

  // If no key, show setup message in insight card
  if (!hasGeminiKey()) {
    const content = document.getElementById('ai-insight-content');
    if (content) {
      content.innerHTML = `AI 인사이트를 사용하려면 설정 탭에서 Gemini API 키를 입력하세요. (무료) <button class="btn btn-ghost" data-nav="settings" style="font-size:11px;padding:3px 8px;margin-left:4px"><div class="ripple-container"></div>설정으로 →</button>`;
    }
  }
}

export function saveGeminiKey() {
  const input = document.getElementById('gemini-api-key-input');
  const status = document.getElementById('gemini-key-status');
  const val = input?.value?.trim() || '';

  // 마스킹된 값은 그대로 유지
  if (val === '••••••••••••••••••••') { showBadge('ℹ️ 변경사항 없음'); return; }

  setGeminiKey(val);
  // state에도 저장(배지 판정 등에 사용) — 단, save()가 Firebase로 보낼 때는
  // geminiKey를 제외하므로 이 값은 기기 로컬에만 남는다.
  state.geminiKey = val;
  save();
  const hasKey = hasGeminiKey();

  document.body.classList.toggle('no-ai', !hasKey);

  if (input) input.value = hasKey ? '••••••••••••••••••••' : '';
  if (status) status.textContent = hasKey ? 'API 키를 저장했어요' : 'API 키를 지웠어요';
  showBadge(hasKey ? 'API 키를 저장했어요' : 'API 키를 지웠어요');

  if (hasKey) {
    refreshHomeInsight();
  } else {
    const content = document.getElementById('ai-insight-content');
    if (content) {
      content.innerHTML = `AI 인사이트를 사용하려면 설정 탭에서 Gemini API 키를 입력하세요. (무료) <button class="btn btn-ghost" data-nav="settings" style="font-size:11px;padding:3px 8px;margin-left:4px"><div class="ripple-container"></div>설정으로 →</button>`;
    }
  }
}



// ── 홈 AI 인사이트 ────────────────────────────────────
const _INSIGHT_CACHE_KEY = 'cashflow_home_insight_cache';
const _INSIGHT_TTL = 60 * 60 * 1000; // 1시간

export async function refreshHomeInsight(force = false) {
  if (!hasGeminiKey()) return;
  const content = document.getElementById('ai-insight-content');
  const refreshBtn = document.getElementById('btn-ai-insight-refresh');
  if (!content) return;

  // 캐시 확인 (강제 새로고침 아닐 때)
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(_INSIGHT_CACHE_KEY) || 'null');
      if (cached && Date.now() - cached.ts < _INSIGHT_TTL) {
        const rendered = `<div class="ai-content">${replaceOldCategoryNames(cached.html)}</div>`;
        content.innerHTML = rendered;
        const fullContent = document.getElementById('ai-insight-full-content');
        if (fullContent) fullContent.innerHTML = rendered;
        content.onclick = () => openSheet('ai-insight-full-sheet');
        const timeEl = document.getElementById('ai-insight-time');
        const timeStr = new Date(cached.ts).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) + ' 업데이트';
        if (timeEl) timeEl.textContent = timeStr;
        const fullTimeEl = document.getElementById('ai-insight-full-time');
        if (fullTimeEl) fullTimeEl.textContent = timeStr;
        return;
      }
    } catch (_) {}
  }

  // 스켈레톤 로딩
  content.innerHTML = `<div class="ai-skeleton-wrap">
    <div class="ai-skeleton" style="width:88%"></div>
    <div class="ai-skeleton" style="width:70%"></div>
    <div class="ai-skeleton" style="width:80%"></div>
    <div class="ai-skeleton" style="width:62%"></div>
    <div class="ai-skeleton" style="width:75%"></div>
  </div>`;
  if (refreshBtn) refreshBtn.classList.add('spinning');

  try {
    const text = await getHomeInsight(state);
    const html = renderMarkdown(text);
    localStorage.setItem(_INSIGHT_CACHE_KEY, JSON.stringify({ ts: Date.now(), html }));
    const rendered = `<div class="ai-content">${html}</div>`;
    content.innerHTML = rendered;
    const fullContent = document.getElementById('ai-insight-full-content');
    if (fullContent) fullContent.innerHTML = rendered;
    content.onclick = () => openSheet('ai-insight-full-sheet');
    const now = new Date();
    const timeStr = `${now.getHours()}:${String(now.getMinutes()).padStart(2,'0')} 업데이트`;
    const timeEl = document.getElementById('ai-insight-time');
    if (timeEl) timeEl.textContent = timeStr;
    const fullTimeEl = document.getElementById('ai-insight-full-time');
    if (fullTimeEl) fullTimeEl.textContent = timeStr;
  } catch (e) {
    content.innerHTML = `<div class="ai-error"><span>${escapeHtml(e.message)}</span></div>`;
  } finally {
    if (refreshBtn) refreshBtn.classList.remove('spinning');
  }
}

// ── 가계부탭 AI 소비 분석 ─────────────────────────────
export async function runLedgerAIAnalysis() {
  const { currentLedgerYear: year, currentLedgerMonth: month } = renderModule;

  if (!hasGeminiKey()) {
    openSheet('ai-analysis-sheet');
    const content = document.getElementById('ai-analysis-content');
    if (content) content.innerHTML = `
      <div style="text-align:center;padding:32px 20px">
        <div style="display:flex;justify-content:center;color:var(--c-accent-text,var(--accent2));margin-bottom:14px">${icon('key', 32)}</div>
        <div style="font-size:var(--fs-body-lg);font-weight:800;color:var(--text);margin-bottom:8px">API 키가 필요해요</div>
        <div style="font-size:13px;color:var(--text2);line-height:1.7;margin-bottom:20px">Google AI Studio에서 무료로 Gemini API 키를<br>발급받고 설정에서 입력하면 AI 분석을 사용할 수 있어요.</div>
        <button class="btn btn-primary" id="btn-goto-settings-from-ai" style="font-size:13px;padding:10px 22px"><div class="ripple-container"></div>설정에서 키 입력하기</button>
      </div>`;
    document.getElementById('btn-goto-settings-from-ai')?.addEventListener('click', () => {
      closeSheet('ai-analysis-sheet');
      navigate('settings');
    });
    return;
  }

  const btn = document.getElementById('btn-ledger-ai');
  if (btn) { btn.disabled = true; btn.innerHTML = '<div class="ripple-container"></div><span class="ai-btn-spinner"></span> 분석 중…'; }

  // 월 라벨 업데이트
  const monthLabel = document.getElementById('ai-analysis-month-label');
  if (monthLabel) monthLabel.textContent = `${year}년 ${month + 1}월`;

  openSheet('ai-analysis-sheet');
  const content = document.getElementById('ai-analysis-content');

  if (content) content.innerHTML = `
    <div class="ai-skeleton-wrap" style="padding:4px 0">
      <div class="ai-skeleton" style="width:55%;height:18px;margin-bottom:16px"></div>
      <div class="ai-skeleton" style="width:92%"></div>
      <div class="ai-skeleton" style="width:78%"></div>
      <div class="ai-skeleton" style="width:86%;margin-bottom:16px"></div>
      <div class="ai-skeleton" style="width:50%;height:16px;margin-bottom:10px"></div>
      <div class="ai-skeleton" style="width:88%"></div>
      <div class="ai-skeleton" style="width:73%"></div>
      <div class="ai-skeleton" style="width:81%;margin-bottom:16px"></div>
      <div class="ai-skeleton" style="width:50%;height:16px;margin-bottom:10px"></div>
      <div class="ai-skeleton" style="width:66%"></div>
      <div class="ai-skeleton" style="width:74%"></div>
    </div>`;

  try {
    const text = await getLedgerAnalysis(state, year, month);
    if (content) content.innerHTML = `<div class="ai-content ai-analysis-content-inner">${renderMarkdown(text)}</div>`;
  } catch (e) {
    if (content) content.innerHTML = `<div class="ai-error"><span>${escapeHtml(e.message)}</span></div>`;
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = '<div class="ripple-container"></div>AI 소비 분석'; }
  }
}

// ── 미니 채팅 ─────────────────────────────────────────
const _chatMessages = [];

export function openAIChat() {
  openSheet('ai-chat-sheet');
  if (!hasGeminiKey()) {
    const container = document.getElementById('ai-chat-messages');
    if (container) {
      container.innerHTML = `<div style="text-align:center;padding:20px;font-size:13px;color:var(--text2);line-height:1.8">AI 채팅을 사용하려면 설정 탭에서 Gemini API 키를 입력하세요. (무료)<br><br><button class="btn btn-ghost" id="btn-goto-settings-from-chat" style="font-size:12px;padding:6px 14px"><div class="ripple-container"></div>설정으로 →</button></div>`;
      document.getElementById('btn-goto-settings-from-chat')?.addEventListener('click', () => {
        closeSheet('ai-chat-sheet');
        navigate('settings');
      });
    }
    return;
  }
  _renderChatMessages();
  setTimeout(() => document.getElementById('ai-chat-input')?.focus(), 80);
}

function _renderChatMessages() {
  const container = document.getElementById('ai-chat-messages');
  if (!container) return;
  if (_chatMessages.length === 0) {
    container.innerHTML = `
      <div class="ai-chat-empty">
        <div style="display:flex;justify-content:center;color:var(--c-accent-text,var(--accent2));margin-bottom:10px">${icon('sparkle', 30)}</div>
        <div style="font-size:var(--fs-body-sm);font-weight:700;color:var(--text);margin-bottom:6px">AI 재무 도우미</div>
        <div style="font-size:12px;color:var(--text3);line-height:1.7">재무 관련 궁금한 점을 물어보세요.<br>지출 패턴, 저축 방법, 예산 조언 등<br>무엇이든 도와 드려요</div>
      </div>`;
    return;
  }
  container.innerHTML = _chatMessages.map(msg => {
    const isUser = msg.role === 'user';
    const isTyping = msg.content === '답변을 생성하는 중…';
    const bodyContent = isTyping
      ? `<div class="ai-typing-dots"><span></span><span></span><span></span></div>`
      : isUser
        ? `<span>${escapeHtml(msg.content)}</span>`
        : `<div class="ai-content">${renderMarkdown(msg.content)}</div>`;
    return `
      <div class="ai-chat-row ${isUser ? 'user' : 'ai'}">
        ${!isUser ? `<div class="ai-chat-avatar">${icon('sparkle', 16)}</div>` : ''}
        <div class="ai-chat-bubble ${isUser ? 'user' : 'ai'}">${bodyContent}</div>
      </div>`;
  }).join('');
  container.scrollTop = container.scrollHeight;
}

export async function sendAIChatMessage() {
  const input = document.getElementById('ai-chat-input');
  const msg = input?.value?.trim();
  if (!msg) return;
  input.value = '';

  _chatMessages.push({ role: 'user', content: msg });
  _renderChatMessages();

  const thinkingMsg = { role: 'assistant', content: '답변을 생성하는 중…' };
  _chatMessages.push(thinkingMsg);
  _renderChatMessages();

  try {
    const reply = await chatWithAI(msg, state);
    _chatMessages[_chatMessages.length - 1] = { role: 'assistant', content: reply };
  } catch (e) {
    _chatMessages[_chatMessages.length - 1] = { role: 'assistant', content: `오류: ${e.message}` };
  }
  _renderChatMessages();
}

// ════════════════════════════════════════════════════════
// 자산 관리
// ════════════════════════════════════════════════════════
let _editAssetId = null;

export function openAssetForm(id) {
  _editAssetId = id || null;
  const asset = id ? (state.assets || []).find(a => a.id === id) : null;

  document.getElementById('asset-form-title').textContent = asset ? '자산 수정' : '자산 추가';
  document.getElementById('asset-name').value = asset?.name || '';
  document.getElementById('asset-amount').value = asset?.amount || '';
  document.getElementById('asset-memo').value = asset?.memo || '';

  // 타입 선택
  const typeEl = document.getElementById('asset-type');
  if (typeEl) typeEl.value = asset?.type || 'bank';

  // 용도 선택
  const purposeEl = document.getElementById('asset-purpose');
  if (purposeEl) purposeEl.value = asset?.purpose || '자유';

  openSheet('asset-form-sheet');
  setTimeout(() => document.getElementById('asset-name')?.focus(), 80);
}

export function saveAsset() {
  const name    = document.getElementById('asset-name')?.value.trim();
  const amount  = Number(document.getElementById('asset-amount')?.value) || 0;
  const type    = document.getElementById('asset-type')?.value || 'bank';
  const purpose = document.getElementById('asset-purpose')?.value || '자유';
  const memo    = document.getElementById('asset-memo')?.value.trim() || '';

  if (!name)   { toast('자산 이름을 적어 주세요'); return; }
  if (!amount) { toast('금액을 적어 주세요'); return; }

  if (!state.assets) state.assets = [];

  const asset = { id: _editAssetId || uid(), name, amount, type, purpose, memo };

  if (_editAssetId) {
    state.assets = state.assets.map(a => a.id === _editAssetId ? asset : a);
  } else {
    state.assets.push(asset);
  }

  save();
  closeSheet('asset-form-sheet');
  renderModule.renderAssets();
  showBadge('자산 저장됨');
}

export function deleteAsset(id) {
  _deleteWithUndo('assets', (a) => a.id === id, '자산을 지웠어요', () => renderModule.renderAssets());
}

// ════════════════════════════════════════════════════════
// 예산 관리
// ════════════════════════════════════════════════════════
let _budgetEditCat = null;
let _budgetYear = new Date().getFullYear();
let _budgetMonth = new Date().getMonth();

export function getBudgetYear()  { return _budgetYear; }
export function getBudgetMonth() { return _budgetMonth; }

export function changeBudgetMonth(delta) {
  _budgetMonth += delta;
  if (_budgetMonth < 0)  { _budgetMonth = 11; _budgetYear--; }
  if (_budgetMonth > 11) { _budgetMonth = 0;  _budgetYear++; }
  renderModule.renderBudget();
}

export function openBudgetEditor(cat) {
  _budgetEditCat = cat;
  const existing = getMonthBudget(state.budgets, _budgetYear, _budgetMonth)[cat] || 0;
  document.getElementById('budget-editor-cat').textContent = cat;
  document.getElementById('budget-editor-amount').value = existing || '';
  openSheet('budget-editor-sheet');
  setTimeout(() => document.getElementById('budget-editor-amount')?.focus(), 80);
}

export function saveBudgetItem() {
  const amount = Number(document.getElementById('budget-editor-amount')?.value) || 0;
  setMonthBudget(state.budgets, _budgetYear, _budgetMonth, _budgetEditCat, amount);
  save();
  closeSheet('budget-editor-sheet');
  renderModule.renderBudget();
  showBadge('예산 저장됨');
}

export function applyBudgetSuggestion() {
  import('./insights').then(({ suggestBudgetFromHistory }) => {
    const { suggestion, months } = suggestBudgetFromHistory(state.ledgerData, _budgetYear, _budgetMonth);
    const cats = Object.keys(suggestion);
    if (!cats.length) { showBadge('추천할 지난 지출 기록이 없어요'); return; }
    const key = `${_budgetYear}-${String(_budgetMonth + 1).padStart(2, '0')}`;
    const before = { ...(state.budgets[key] || {}) };
    // 직접 정한 예산은 그대로 두고 빈 카테고리만 채운다
    let n = 0;
    for (const cat of cats) {
      if (before[cat] > 0) continue;
      setMonthBudget(state.budgets, _budgetYear, _budgetMonth, cat, suggestion[cat]);
      n++;
    }
    if (!n) { showBadge('이미 모든 카테고리에 예산이 있어요'); return; }
    save();
    renderModule.renderBudget();
    renderModule.renderHomeBudgetBars?.();
    showBadge(`지난 ${months}개월 평균으로 ${n}개 카테고리를 채웠어요`);
  });
}

// ════════════════════════════════════════════════════════
// 월급날 이벤트
// ════════════════════════════════════════════════════════
export function checkSalaryEvent() {
  const t = new Date();
  const todayStr = `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;
  const lastShown = localStorage.getItem('salary_event_date');
  if (lastShown === todayStr) return;

  const salaryEntry = (state.entries || []).find(e =>
    e.type === 'income' && e.category === '월급' && e.repeat === '매월' && e.day
  );
  if (!salaryEntry) return;
  if (effectiveDay(Number(salaryEntry.day), t.getFullYear(), t.getMonth()) !== t.getDate()) return;

  localStorage.setItem('salary_event_date', todayStr);
  showBadge('월급날이에요!');
}



// ── 목표 공유 코드 ─────────────────────────────────────
export function openGoalJoinSheet() {
  document.getElementById('goal-join-code-input').value = '';
  openSheet('goal-join-sheet');
  setTimeout(() => document.getElementById('goal-join-code-input')?.focus(), 80);
}

export async function joinGoalByCode() {
  const code = document.getElementById('goal-join-code-input')?.value.trim().toUpperCase();
  if (!code || code.length < 6) { toast('6자리 초대 코드를 적어 주세요'); return; }

  // 1) 내 로컬 목표에서 먼저 검색
  const localMatch = (state.goals || []).find(g => g.sharedCode === code);
  if (localMatch) { showBadge('ℹ️ 이미 보유 중인 목표 코드입니다'); closeSheet('goal-join-sheet'); return; }

  // 2) Firebase 전역 공유 컬렉션에서 검색
  const joinBtn = document.getElementById('btn-goal-join-confirm');
  if (joinBtn) { joinBtn.disabled = true; joinBtn.textContent = '검색 중…'; }

  try {
    const sharedData = await fetchSharedGoalByCode(code);
    if (!sharedData) {
      toast('이 코드로 찾은 목표가 없어요. 코드를 다시 확인해 주세요');
      return;
    }

    // 내 목표 목록에 추가
    if (!state.goals) state.goals = [];
    const newGoal = {
      id: uid(),
      name: sharedData.name,
      emoji: sharedData.emoji || '🎯',
      targetAmount: sharedData.targetAmount || 0,
      targetDate: sharedData.targetDate || '',
      savedAmount: 0,
      sharedCode: code,
      sharedFrom: sharedData.publisherName || '알 수 없음',
    };
    state.goals.push(newGoal);
    save();
    closeSheet('goal-join-sheet');
    renderModule.renderGoals();
    showBadge(`"${sharedData.name}" 목표에 참여했어요!`);
  } finally {
    if (joinBtn) { joinBtn.disabled = false; joinBtn.textContent = '참여하기'; }
  }
}

export async function generateGoalShareCode(goalId) {
  const goal = (state.goals || []).find(g => g.id === goalId);
  if (!goal) return;

  if (!goal.sharedCode) {
    goal.sharedCode = Math.random().toString(36).slice(2, 8).toUpperCase();
    save();
  }

  // Firebase에 공유 목표 등록
  const published = await publishSharedGoal(goal.sharedCode, {
    name: goal.name,
    emoji: goal.emoji,
    targetAmount: goal.targetAmount,
    targetDate: goal.targetDate,
  });

  const codeEl = document.getElementById(`goal-share-code-${goalId}`);
  if (codeEl) codeEl.textContent = goal.sharedCode;

  // 클립보드 복사
  try {
    await navigator.clipboard.writeText(goal.sharedCode);
    showBadge(`코드 복사됨: ${goal.sharedCode}`);
  } catch {
    showBadge(`공유 코드: ${goal.sharedCode}`);
  }
}

// ════════════════════════════════════════════════════════
// 카드 관리 CRUD
// ════════════════════════════════════════════════════════
let _editCardId = null;

export function openCardForm(id) {
  _editCardId = id || null;
  const cards = (state.cards && state.cards.length > 0) ? state.cards : DEFAULT_CARDS;
  const card = id ? cards.find(c => c.id === id) : null;

  document.getElementById('card-form-title').textContent = card ? '카드 수정' : '카드 추가';
  document.getElementById('cf-name').value = card?.name || '';
  (document.getElementById('cf-type') as HTMLSelectElement).value = card?.type || 'debit';
  document.getElementById('cf-color').value = card?.color || 'var(--c-accent)';
  document.getElementById('cf-payday').value = card?.payDay || 1;
  openSheet('card-form-overlay');
}

export function hideCardForm() {
  closeSheet('card-form-overlay');
  _editCardId = null;
}

export function saveCard() {
  const name   = document.getElementById('cf-name').value.trim();
  const type   = ((document.getElementById('cf-type') as HTMLSelectElement)?.value || 'debit') as 'credit' | 'debit';
  const color  = document.getElementById('cf-color').value;
  const payDay = parseInt(document.getElementById('cf-payday').value, 10) || 1;

  if (!name) { toast('카드 이름을 적어 주세요'); return; }
  if (payDay < 1 || payDay > 31) { toast('결제일은 1일에서 31일 사이로 적어 주세요'); return; }

  if (!state.cards) {
    state.cards = [];
  }

  if (_editCardId) {
    const idx = state.cards.findIndex(c => c.id === _editCardId);
    if (idx >= 0) {
      state.cards[idx] = { ...state.cards[idx], name, type, color, payDay };
    }
  } else {
    state.cards.push({ id: uid(), name, type, color, payDay });
  }

  save();
  hideCardForm();
  renderModule.renderCards();
  // 고정항목 폼의 카드 드롭다운도 갱신
  const cardSel = document.getElementById('f-card');
  if (cardSel) {
    const allCards = state.cards;
    cardSel.innerHTML = '<option value="">없음</option>' +
      allCards.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${c.payDay}일)</option>`).join('');
  }
}

export function deleteCard(id) {
  if (!state.cards) state.cards = [];
  const { list, removed } = removeWhere(state.cards, c => c.id === id);
  if (!removed.length) return;
  state.cards = list;
  // 해당 카드 데이터도 정리 (되돌릴 수 있게 따로 둔다)
  const kept = {};
  for (const ym of Object.keys(state.cardData || {})) {
    if (state.cardData[ym] && id in state.cardData[ym]) {
      kept[ym] = state.cardData[ym][id];
      delete state.cardData[ym][id];
    }
  }
  save();
  renderModule.renderCards();
  showUndo('카드를 지웠어요', () => {
    state.cards = restoreRemoved(state.cards, removed, (a, b) => a.id === b.id);
    for (const [ym, v] of Object.entries(kept)) {
      if (!state.cardData[ym]) state.cardData[ym] = {};
      state.cardData[ym][id] = v;
    }
    save();
    renderModule.renderCards();
  });
}

// ════════════════════════════════════════════════════════
// 위시리스트 CRUD
// ════════════════════════════════════════════════════════
let _editWishId = null;

export function openWishForm(id) {
  _editWishId = id || null;
  const wish = id ? (state.wishlist || []).find(w => w.id === id) : null;

  document.getElementById('wish-form-title').textContent = wish ? '아이템 수정' : '위시 아이템 추가';
  document.getElementById('wf-name').value = wish?.name || '';
  document.getElementById('wf-price').value = wish?.price || '';
  document.getElementById('wf-priority').value = wish?.priority || 'want';
  document.getElementById('wf-category').value = wish?.category || '기타';
  document.getElementById('wf-date').value = wish?.targetDate || '';
  document.getElementById('wf-url').value = wish?.url || '';
  document.getElementById('wf-notes').value = wish?.notes || '';
  openSheet('wish-form-overlay');
}

export function hideWishForm() {
  closeSheet('wish-form-overlay');
  _editWishId = null;
}

export function saveWishItem() {
  const name = document.getElementById('wf-name').value.trim();
  const price = Number(document.getElementById('wf-price').value) || 0;
  if (!name) { toast('아이템 이름을 적어 주세요'); return; }

  const item = {
    id: _editWishId || uid(),
    name,
    price,
    priority: document.getElementById('wf-priority').value,
    category: document.getElementById('wf-category').value,
    targetDate: document.getElementById('wf-date').value || null,
    url: document.getElementById('wf-url').value.trim() || null,
    notes: document.getElementById('wf-notes').value.trim() || null,
    bought: false,
  };

  if (!state.wishlist) state.wishlist = [];
  if (_editWishId) {
    const idx = state.wishlist.findIndex(w => w.id === _editWishId);
    if (idx >= 0) item.bought = state.wishlist[idx].bought;
    state.wishlist = state.wishlist.map(w => w.id === _editWishId ? item : w);
  } else {
    state.wishlist.push(item);
  }

  save();
  hideWishForm();
  renderModule.renderWishlist();
}

export function deleteWishItem(id) {
  _deleteWithUndo('wishlist', (w) => w.id === id, '위시 아이템을 지웠어요', () => renderModule.renderWishlist());
}

export function toggleWishBought(id) {
  const item = (state.wishlist || []).find(w => w.id === id);
  if (!item) return;
  item.bought = !item.bought;
  save();
  renderModule.renderWishlist();
}

// ════════════════════════════════════════════════════════
// 워치리스트 CRUD
// ════════════════════════════════════════════════════════
let _editWatchSymbol = null;

export function openWatchlistForm(symbol, defaultType = 'watch') {
  _editWatchSymbol = symbol || null;
  const item = symbol ? (state.watchlist || []).find(w => w.symbol === symbol) : null;

  document.getElementById('wl-symbol').value = item?.symbol || '';
  document.getElementById('wl-name').value = item?.name || '';
  document.getElementById('wl-market').value = item?.market || 'KRX';
  document.getElementById('wl-buyprice').value = item?.buyPrice || '';
  document.getElementById('wl-price').value = item?.currentPrice ?? '';
  document.getElementById('wl-qty').value = item?.quantity || '';
  document.getElementById('wl-note').value = item?.note || '';

  // 타입 토글 설정
  const type = item ? (item.buyPrice && item.quantity ? 'holding' : 'watch') : defaultType;
  document.querySelectorAll('.fin-form-type-btn').forEach(b => {
    const isActive = (b as HTMLElement).dataset.wltype === type;
    b.classList.toggle('active', isActive);
  });
  const fields = document.getElementById('fin-form-holding-fields');
  if (fields) fields.classList.toggle('open', type === 'holding');

  const title = document.getElementById('fin-form-title');
  if (title) title.textContent = symbol ? '종목 수정' : (type === 'holding' ? '보유종목 추가' : '관심종목 추가');

  openSheet('watchlist-form-overlay');
}

export function hideWatchlistForm() {
  closeSheet('watchlist-form-overlay');
  _editWatchSymbol = null;
}

export async function saveWatchlistItem() {
  const symbol = document.getElementById('wl-symbol').value.trim().toUpperCase();
  if (!symbol) { toast('종목 코드를 적어 주세요'); return; }

  const isHolding = document.querySelector('.fin-form-type-btn.active')?.dataset?.wltype === 'holding';
  const item = {
    id: _editWatchSymbol ? ((state.watchlist || []).find(w => w.symbol === _editWatchSymbol)?.id || uid()) : uid(),
    symbol,
    name: document.getElementById('wl-name').value.trim() || symbol,
    market: document.getElementById('wl-market').value,
    buyPrice: isHolding ? (Number(document.getElementById('wl-buyprice').value) || null) : null,
    quantity: isHolding ? (Number(document.getElementById('wl-qty').value) || null) : null,
    note: document.getElementById('wl-note').value.trim() || null,
    currentPrice: Number(document.getElementById('wl-price').value) || null,
    priceDate: null as string | null,
  };
  const prev = (state.watchlist || []).find(w => w.symbol === (_editWatchSymbol || symbol));
  item.priceDate = item.currentPrice == null ? null
    : (prev && prev.currentPrice === item.currentPrice && prev.priceDate) ? prev.priceDate : dateKey(today());

  if (!state.watchlist) state.watchlist = [];
  if (_editWatchSymbol) {
    state.watchlist = state.watchlist.map(w => w.symbol === _editWatchSymbol ? item : w);
  } else {
    if (state.watchlist.some(w => w.symbol === symbol)) {
      toast('이미 추가한 종목이에요');
      return;
    }
    state.watchlist.push(item);
  }

  save();
  hideWatchlistForm();
  renderModule.refreshAllStocks();
  renderModule.renderFinance();
}

export function deleteWatchlistItem(symbol) {
  _deleteWithUndo('watchlist', (w) => w.symbol === symbol, `${symbol}을(를) 관심종목에서 뺐어요`, () => renderModule.renderFinance());
}

// ── 가계 공유 (커플/가족) ────────────────────────────────
export async function createHouseholdUI() {
  const btn = document.getElementById('btn-create-household');
  if (btn) { btn.disabled = true; btn.textContent = '생성 중...'; }
  try {
    // API 키는 기기 로컬 전용: 공유 문서에 절대 올리지 않음
    const { geminiKey: _g, ...shared } = state as typeof state & { alphaVantageKey?: string };
    delete (shared as Record<string, unknown>).alphaVantageKey;
    const code = await createHousehold(shared);
    if (!code) { toast('가계를 만들지 못했어요. 다시 해 주세요'); return; }
    showBadge(`공유 코드: ${code}`);
    await renderModule.renderHouseholdSection();
  } finally {
    if (btn) { btn.disabled = false; }
  }
}

export async function joinHouseholdUI() {
  const input = document.getElementById('household-join-code');
  const code = input?.value.trim().toUpperCase();
  if (!code || code.length !== 6) { toast('6자리 코드를 적어 주세요'); return; }
  const btn = document.getElementById('btn-join-household');
  if (btn) { btn.disabled = true; btn.textContent = '참여 중...'; }
  try {
    const data = await joinHousehold(code);
    if (data === null) { toast('이 코드로 찾은 가계가 없어요. 다시 확인해 주세요'); return; }
    if (Object.keys(data).length > 0) {
      Object.assign(state, data);
      migrateCategoryNames(state);
      renderModule.renderAll();
    }
    showBadge('가계에 참여했어요');
    await renderModule.renderHouseholdSection();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '참여'; }
  }
}

export async function leaveHouseholdUI() {
  const code = getCurrentHouseholdCode();
  if (!(await confirmDialog({ title: `공유 모드(${code})를 끝낼까요?`, body: '내 개인 데이터로 돌아가요.', ok: '끝내기' }))) return;
  await leaveHousehold();
  showBadge('공유 모드 종료됨');
  await renderModule.renderHouseholdSection();
}

export function copyHouseholdCode() {
  const code = getCurrentHouseholdCode();
  if (!code) return;
  navigator.clipboard?.writeText(code).then(() => showBadge('코드 복사됨'));
}

// ════════════════════════════════════════════════════════
// 즐겨찾기 템플릿
// ════════════════════════════════════════════════════════
export function renderLedgerTemplates() {
  const row = document.getElementById('ledger-templates-row');
  const chips = document.getElementById('ledger-templates-chips');
  if (!row || !chips) return;
  const templates = state.ledgerTemplates || [];
  if (!templates.length) { row.style.display = 'none'; return; }
  row.style.display = '';
  chips.innerHTML = templates.map(t => `
    <button class="template-chip" data-tpl-id="${escapeHtml(t.id)}" title="${escapeHtml(t.memo || t.category)}">
      <span style="font-size:10px;color:var(--text3)">${escapeHtml(t.category)}</span>
      <span style="font-size:var(--fs-caption);font-weight:700;font-family:var(--mono)">${fmtShort(t.amount)}</span>
      ${t.memo ? `<span style="font-size:10px;color:var(--text2);max-width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(t.memo)}</span>` : ''}
    </button>
  `).join('');
}

export function useTemplate(tplId) {
  const tpl = (state.ledgerTemplates || []).find(t => t.id === tplId);
  if (!tpl) return;
  _ledgerItemType = tpl.type || 'expense';
  _ledgerCategory = tpl.category;
  for (const [grp, cats] of Object.entries(LEDGER_CATEGORIES)) {
    if (cats.includes(tpl.category)) { _ledgerCatGroup = grp; break; }
  }
  const amtEl = document.getElementById('ledger-item-amount');
  const memoEl = document.getElementById('ledger-item-memo');
  if (amtEl) amtEl.value = tpl.amount || '';
  if (memoEl) memoEl.value = tpl.memo || '';
  _calcAmountStr = tpl.amount ? String(tpl.amount) : '';
  _ledgerItemTag = tpl.tag || null;
  _ledgerCardId = tpl.cardId || null;
  _renderTagButtons();
  _renderItemFormType();
}

export function saveCurrentAsTemplate() {
  const amtEl = document.getElementById('ledger-item-amount');
  const memoEl = document.getElementById('ledger-item-memo');
  const amount = parseInt(amtEl?.value || '0', 10);
  if (!amount || amount <= 0) { showBadge('금액을 먼저 입력하세요'); return; }
  if (!state.ledgerTemplates) state.ledgerTemplates = [];
  const isDupe = state.ledgerTemplates.some(t =>
    t.type === _ledgerItemType && t.category === _ledgerCategory && t.amount === amount
  );
  if (isDupe) { showBadge('이미 저장된 즐겨찾기예요'); return; }
  state.ledgerTemplates.push({
    id: uid(), type: _ledgerItemType, category: _ledgerCategory,
    amount, memo: memoEl?.value?.trim() || '', tag: _ledgerItemTag || null,
    cardId: _ledgerCardId || null,
  });
  save();
  renderLedgerTemplates();
  showBadge('즐겨찾기에 저장됐어요');
}

// ════════════════════════════════════════════════════════
// 영수증 OCR
// ════════════════════════════════════════════════════════
function _showOcrOverlay(dataUrl: string) {
  let ov = document.getElementById('ocr-overlay');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'ocr-overlay';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.82);z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px';
    document.body.appendChild(ov);
  }
  ov.innerHTML = `
    <img src="${dataUrl}" style="max-width:280px;max-height:360px;border-radius:12px;object-fit:contain;opacity:0.7;border:1px solid rgba(255,255,255,0.15)"/>
    <div style="display:flex;align-items:center;gap:10px;color:#fff">
      <div style="width:18px;height:18px;border:2px solid color-mix(in srgb, var(--accent) 60%, transparent);border-top-color:var(--accent2);border-radius:50%;animation:spin 0.8s linear infinite"></div>
      <span style="font-size:var(--fs-label);font-weight:600">영수증 분석 중…</span>
    </div>`;
}
function _hideOcrOverlay() {
  document.getElementById('ocr-overlay')?.remove();
}

export async function handleReceiptOCR(file) {
  if (!file) return;
  const { analyzeReceipt, hasGeminiKey } = await import('./ai');
  if (!hasGeminiKey()) {
    await confirmDialog({ title: 'Gemini API 키가 필요해요', body: '영수증을 읽으려면 설정에서 키를 먼저 넣어 주세요.', cancel: null });
    return;
  }

  const btn = document.getElementById('btn-receipt-ocr');
  const origText = btn?.innerHTML || '';

  try {
    // 이미지 미리보기 + 로딩 오버레이
    const dataUrl: string = await new Promise((res, rej) => {
      const reader = new FileReader();
      reader.onload = e => res(e.target.result as string);
      reader.onerror = rej;
      reader.readAsDataURL(file);
    });

    _showOcrOverlay(dataUrl);
    if (btn) btn.innerHTML = '<span style="animation:spin 0.8s linear infinite;display:inline-block">⏳</span>';

    const base64 = dataUrl.split(',')[1];
    const result = await analyzeReceipt(base64, file.type || 'image/jpeg');

    if (result.amount > 0) {
      _calcAmountStr = String(result.amount);
      _updateCalcDisplay();
      const amtEl = document.getElementById('ledger-item-amount') as HTMLInputElement;
      if (amtEl) amtEl.value = String(result.amount);
    }
    if (result.memo) {
      const memoEl = document.getElementById('ledger-item-memo') as HTMLInputElement;
      if (memoEl) memoEl.value = result.memo;
    }
    // 날짜 자동 설정 (영수증에서 추출된 경우)
    if (result.date) {
      const dateEl = document.getElementById('ledger-item-date') as HTMLInputElement;
      if (dateEl) dateEl.value = result.date;
    }
    if (result.category) {
      for (const [grp, cats] of Object.entries(LEDGER_CATEGORIES)) {
        if (cats.some(c => result.category.includes(c) || c.includes(result.category))) {
          _ledgerCatGroup = grp;
          _ledgerCategory = cats.find(c => result.category.includes(c) || c.includes(result.category)) || cats[0];
          break;
        }
      }
      _renderItemFormType();
    }

    const filled = [result.amount > 0 ? '금액' : '', result.memo ? '메모' : '', result.date ? '날짜' : ''].filter(Boolean);
    showBadge(`인식 완료 — ${filled.join(', ')} 자동입력`);
  } catch (err) {
    showBadge(`${err.message || 'OCR 실패'}`);
  } finally {
    _hideOcrOverlay();
    if (btn) btn.innerHTML = origText;
  }
}

// 메모 자동완성 칩 클릭 시 폼에 적용
export function applyMemoSuggestion({ memo, category, type }) {
  const memoEl = document.getElementById('ledger-item-memo');
  if (memoEl) memoEl.value = memo;

  if (type && type !== _ledgerItemType) {
    _ledgerItemType = type;
    _renderItemFormType();
  }
  if (category) {
    if (type === 'income') {
      if (LEDGER_INCOME_CATEGORIES.includes(category)) _ledgerCategory = category;
    } else {
      for (const [grp, cats] of Object.entries(LEDGER_CATEGORIES)) {
        if (cats.includes(category)) {
          _ledgerCatGroup = grp;
          _ledgerCategory = category;
          break;
        }
      }
    }
    _renderItemFormType();
  }

  // 추천 패널 닫기
  const sug = document.getElementById('memo-suggestions');
  if (sug) sug.innerHTML = '';
}
