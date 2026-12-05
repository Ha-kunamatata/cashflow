// ════════════════════════════════════════════════════════
// app.ts — 진입점. 이벤트 바인딩 & Firebase 초기화
// ════════════════════════════════════════════════════════
// @ts-nocheck
// 둘러보기 모드는 다른 모듈이 저장소를 읽기 전에 정해야 한다: 반드시 맨 처음
import { isDemo, enterDemo, exitDemo } from './demo/mode';
import './balanceMask';
import { effectiveDay, settledThisMonth, matchEntries, nextDue } from './fixedSync';
import type { Entry } from './types';
import './styles/style.css';
import { isBalanceHidden, setBalanceHidden } from './balanceMask';
import { initHealth, onHealthLogin, onHealthLogout, quickWater, openWeightEntry } from './health';
import { initGrowth, onGrowthLogin, onGrowthLogout } from './growth';
import { initSpaces, restoreSpace } from './space';
import { initHub, openRecordSheet } from './hubPage';
import { sharedTextFrom } from './oneLine/payment';
import { launchView } from './hub';
import { initLock } from './lock';
import { decideOnboard, setOnboard } from './onboard';
import { maybeStartFirstRun } from './firstRunView';
import { mountDemoChrome } from './demo/chrome';
import { initLockSettings } from './lockSettings';
import './styles/theme.css';
import './styles/money.css';
// 智金體 도장: 글꼴, 공간 색, 도장 부품 (공간 색은 여기서만 정한다)
import './styles/seal.css';
import { initSealTips, applyMarkMode } from './seal';
import { hasGeminiKey } from './ai';
import { icon, catIcon } from './money/icons';
import { openYearReview } from './money/yearReview';
import { openYearStory, hasStory } from './storyView';
import { openSubsSheet } from './money/subsSheet';
import { initLoans } from './money/loans';
import { initAmountHints } from './money/amountHint';
// 내역 불러오기 화면은 처음 열 때 불러온다
const openImportSheet = (mode?: string) => import('./money/importSheet').then((m) => m.openImportSheet(mode));
import { normalizeTheme, type ThemeName } from './state';

// ── 예전 주소(cashflow-6mn.pages.dev)로 들어오면 새 주소로 이동 ──
// 미리보기 배포(xxxx.cashflow-6mn.pages.dev)는 그대로 둔다.
const OLD_HOST = 'cashflow-6mn.pages.dev';
const NEW_ORIGIN = 'https://jalsalja.pages.dev';
if (location.hostname === OLD_HOST) {
  location.replace(NEW_ORIGIN + location.pathname + location.search + location.hash);
}

import {
  initAuth,
  signInWithGoogle,
  signOutUser,
  loadFromFirebase,
  startSync,
  deleteAccount,
} from './cloud';

import {
  state,
  load,
  save,
  syncLedgerToBalance,
  migrateLedger,
  initDefaultData,
  ensureStateFields,
  resetState,
  validateState,
} from './state';
import { migrateCategoryNames } from './categoryNames';

import {
  renderAll,
  renderForecast,
  renderCards,
  renderLedger,
  renderReport,
  renderGoals,
  renderAssets,
  renderBudget,
  renderReportCatModal,
  renderLedgerForecast,
  setLedgerForecastPeriod,
  shiftLedgerForecastMonth,
  setChartPeriod,
  setForecastFilter,
  setEntryFilter,
  changeLedgerMonth,
  setLedgerSubTab,
  setLedgerStatsTab,
  renderLedgerStats,
  currentLedgerYear,
  currentLedgerMonth,
  renderWishlist,
  setWishFilter,
  renderFinance,
  setFinActiveTab,
  renderCardDefs,
  getWishSelectedIds,
  clearWishSelection,
  renderHouseholdSection,
  renderWeeklyCoachingCard,
  setTrendCategory,
  renderHomeBudgetBars,
  toggleForecastEstimate,
} from './render';

import {
  navigate,
  applyTheme,
  setTheme,
  paintTheme,
  THEME_CACHE_KEY,
  openBalanceSheet,
  submitBalanceSheet,
  revealBalanceSheet,
  openProfileSheet,
  confirmSignOut,
  showForm,
  hideForm,
  closeFormIfOutside,
  setFormType,
  onRepeatChange,
  saveEntry,
  editEntry,
  deleteEntry,
  updateCardData,
  openLedgerDaySheet,
  closeLedgerDaySheet,
  openLedgerItemForm,
  closeLedgerItemForm,
  setLedgerItemType,
  selectLedgerCatGroup,
  selectLedgerCat,
  autoCategoryFromMemo,
  selectLedgerTag,
  saveLedgerItem,
  deleteLedgerItem,
  deleteCurrentLedgerItem,
  deleteLedgerCurrentDayItem,
  saveSetting,
  onDangerLineChange,
  exportData,
  exportCsvData,
  importDataClick,
  importData,
  addQuickLedgerItem,
  resetAll,
  openGoalForm,
  saveGoal,
  deleteGoal,
  initGeminiKeyUI,
  saveGeminiKey,
  refreshHomeInsight,
  runLedgerAIAnalysis,
  openAIChat,
  sendAIChatMessage,
  // New functions
  openAssetForm,
  saveAsset,
  deleteAsset,
  openBudgetEditor,
  saveBudgetItem,
  changeBudgetMonth,
  getBudgetYear,
  getBudgetMonth,
  applyBudgetSuggestion,
  checkSalaryEvent,
  openGoalJoinSheet,
  joinGoalByCode,
  generateGoalShareCode,
  // 카드 관리
  openCardForm,
  hideCardForm,
  saveCard,
  deleteCard,
  // 위시리스트
  openWishForm,
  hideWishForm,
  saveWishItem,
  deleteWishItem,
  toggleWishBought,
  // 워치리스트
  openWatchlistForm,
  hideWatchlistForm,
  saveWatchlistItem,
  deleteWatchlistItem,
  createHouseholdUI,
  joinHouseholdUI,
  leaveHouseholdUI,
  copyHouseholdCode,
  // 빠른 입력 & OCR
  renderLedgerTemplates,
  useTemplate,
  saveCurrentAsTemplate,
  handleReceiptOCR,
  applyMemoSuggestion,
  applyBudgetCarryover,
  convertWishToGoal,
  selectLedgerCard,
  openCatSheet,
  closeCatSheet,
  openPaymentSheet,
  closePaymentSheet,
  selectPaymentMethod,
} from './ui';

import { LEDGER_CAT_COLORS } from './config';

import {
  initRipple,
  showBadge,
  openSheet,
  closeSheet,
  closeSheetOutside,
  showLoading,
  hideLoading,
  fmtShort,
  escapeHtml,
  dateKey,
  toast,
  confirmDialog,
  parseAmountInput,
} from './utils';
import { paintDangerInput } from './settingsPage';
import { openWeekly, refreshWeeklyNote, initWeeklySettings, paintWeeklySettings } from './weeklyView';

/** 알림 주소(/?action=weekly&w=…)에서 주를 읽어 주간 잘살자 시트를 연다 */
function openWeeklyFromUrl(url: string) {
  let w: string | null = null;
  try { w = new URL(url, location.origin).searchParams.get('w'); } catch { /* 무시 */ }
  openWeekly(w);
}


// ── 리플 초기화 ────────────────────────────────────────
initRipple();

// 로그인 전 첫 화면도 지난번에 고른 테마로 보이게 한다
{
  let cached: string | null = null;
  try { cached = localStorage.getItem(THEME_CACHE_KEY); } catch { /* 저장 불가 */ }
  paintTheme(normalizeTheme(cached));
}
// 기능 자리의 공간 표시(그림/한자)도 기기 설정대로 (body[data-mark])
applyMarkMode();

// ── AI 기능은 설정 > 고급 기능에서 키를 등록한 경우에만 노출 ──
document.body.classList.toggle('no-ai', !hasGeminiKey());

// ── 홈 위젯 스택 (모바일: 실시간 드래그 스와이프 / 데스크탑: 전체 표시) ─
(function _initWidgetStacks() {
  const isDesktop = () => window.innerWidth >= 1100;

  // 애니메이션 도중 인터럽트를 위해 현재 렌더된 translateX 값 읽기
  function getComputedX(el: HTMLElement): number {
    try {
      const t = window.getComputedStyle(el).transform;
      if (!t || t === 'none') return 0;
      const m = t.match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,\s*([^,\s]+)/);
      return m ? parseFloat(m[1]) : 0;
    } catch { return 0; }
  }

  function setupStack(stack: HTMLElement) {
    const slidesEl = stack.querySelector<HTMLElement>('.ws-slides');
    const dotsEl   = Array.from(stack.querySelectorAll<HTMLElement>('.ws-dot'));
    const labelEl  = stack.querySelector<HTMLElement>('.ws-label');
    if (!slidesEl) return;

    // DOM 재구성: 기존 슬라이드를 .ws-track 으로 감싸기
    const rawSlides = Array.from(slidesEl.querySelectorAll<HTMLElement>(':scope > .ws-slide'));
    const N = rawSlides.length;
    if (!N) return;

    const track = document.createElement('div');
    track.className = 'ws-track';
    rawSlides.forEach(s => { s.classList.remove('active'); track.appendChild(s); });
    slidesEl.insertBefore(track, slidesEl.firstChild);

    // 레이블 재구성: 텍스트 + 슬라이드 카운터
    if (labelEl) {
      const title = (labelEl.childNodes[0]?.textContent || '').trim();
      labelEl.innerHTML = `<span class="ws-label-text">${title}</span><span class="ws-counter ws-cnt">1 / ${N}</span>`;
    }

    // 도트 SVG 아이콘 제거 (CSS pill 스타일로 대체)
    dotsEl.forEach(d => { d.innerHTML = ''; });

    const counter = stack.querySelector<HTMLElement>('.ws-cnt');

    let cur = 0;
    let trackX = 0;
    let startX = 0, startY = 0, startTrackX = 0;
    let isDragging = false;
    let isHoriz: boolean | null = null;
    let velX = 0, lastX = 0, lastT = 0;

    function snapX(idx: number) { return -(idx * slidesEl.offsetWidth); }

    function updateIndicator(idx: number) {
      dotsEl.forEach((d, i) => d.classList.toggle('active', i === idx));
      if (counter) counter.textContent = `${idx + 1} / ${N}`;
    }

    function setTrack(x: number, animated: boolean) {
      trackX = x;
      track.style.transition = animated
        ? 'transform 0.42s cubic-bezier(0.25,0.46,0.45,0.94)'
        : 'none';
      track.style.transform = `translate3d(${x}px,0,0)`;
    }

    function applyHeight(animated: boolean) {
      const h = rawSlides[cur].offsetHeight;
      if (h <= 0) return;
      slidesEl.style.transition = animated
        ? 'height 0.42s cubic-bezier(0.25,0.46,0.45,0.94)'
        : 'none';
      slidesEl.style.height = h + 'px';
    }

    function goTo(idx: number, animated = true) {
      if (isDesktop()) return;
      cur = Math.max(0, Math.min(N - 1, idx));
      setTrack(snapX(cur), animated);
      updateIndicator(cur);
      applyHeight(animated);
    }

    dotsEl.forEach((d, i) => d.addEventListener('click', () => goTo(i)));
    goTo(0, false);

    // 콘텐츠 변경(renderHome 등) 시 현재 슬라이드 높이 자동 갱신
    if (typeof ResizeObserver !== 'undefined') {
      let _roTimer: any;
      const ro = new ResizeObserver(() => {
        clearTimeout(_roTimer);
        _roTimer = setTimeout(() => {
          if (isDesktop() || isDragging) return;
          const h = rawSlides[cur].offsetHeight;
          if (h > 0) {
            slidesEl.style.transition = 'height 0.28s ease';
            slidesEl.style.height = h + 'px';
          }
        }, 60);
      });
      rawSlides.forEach(s => ro.observe(s));
    }

    slidesEl.addEventListener('touchstart', (e) => {
      if (isDesktop()) return;
      const t = e.touches[0];
      startX = lastX = t.clientX;
      startY = t.clientY;
      // 애니메이션 도중 인터럽트: 현재 렌더된 위치 그대로 시작
      startTrackX = getComputedX(track);
      trackX = startTrackX;
      isDragging = false; isHoriz = null; velX = 0;
      lastT = Date.now();
      track.style.transition = 'none';
      track.style.transform = `translate3d(${trackX}px,0,0)`;
      // 높이 애니메이션도 동시에 인터럽트
      slidesEl.style.transition = 'none';
      const curH = slidesEl.offsetHeight;
      if (curH > 0) slidesEl.style.height = curH + 'px';
    }, { passive: true });

    slidesEl.addEventListener('touchmove', (e) => {
      if (isDesktop()) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      // 방향 감지: 5px 이상 움직여야 수평/수직 판단
      if (isHoriz === null) {
        if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
        isHoriz = Math.abs(dx) > Math.abs(dy) * 0.85;
      }
      if (!isHoriz) return;
      isDragging = true;
      slidesEl.classList.add('ws-dragging');

      // 속도 추적 (16ms 간격)
      const now = Date.now();
      if (now - lastT > 16) {
        velX = (t.clientX - lastX) / (now - lastT);
        lastX = t.clientX; lastT = now;
      }

      const W = slidesEl.offsetWidth;
      const minX = snapX(N - 1);
      let newX = startTrackX + dx;
      // 고무줄 저항: 양 끝에서 18% 감쇠
      if (newX > 0)    newX = newX * 0.18;
      if (newX < minX) newX = minX + (newX - minX) * 0.18;

      track.style.transform = `translate3d(${newX}px,0,0)`;
      trackX = newX;

      // 드래그 중 인디케이터 실시간 업데이트
      const progress = Math.max(0, Math.min(N - 1, -newX / W));
      updateIndicator(Math.round(progress));
    }, { passive: true });

    slidesEl.addEventListener('touchend', () => {
      slidesEl.classList.remove('ws-dragging');
      if (!isDragging || isDesktop()) { isDragging = false; return; }
      isDragging = false; isHoriz = null;

      const W = slidesEl.offsetWidth;
      let target = cur;
      // 빠른 플릭 (0.3px/ms 이상): 속도 방향으로 이동
      if (Math.abs(velX) > 0.3) {
        target = velX < 0 ? cur + 1 : cur - 1;
      } else {
        // 느린 드래그: 30% 이상 넘어가면 이동
        const ratio = (-trackX / W) - cur;
        if (ratio > 0.3) target = cur + 1;
        else if (ratio < -0.3) target = cur - 1;
      }
      goTo(target, true);
    }, { passive: true });
  }

  document.querySelectorAll<HTMLElement>('.home-widget-stack').forEach(setupStack);
})();

// ── 홈 풀-투-리프레시 ──────────────────────────────────
{
  let _ptr_startY = 0, _ptr_pulling = false, _ptr_indicator: HTMLElement | null = null;
  const _PTR_THRESHOLD = 68;

  function _getPtrEl() {
    if (!_ptr_indicator) {
      _ptr_indicator = document.createElement('div');
      _ptr_indicator.id = 'ptr-indicator';
      _ptr_indicator.innerHTML = '<div class="ptr-spinner"></div><span>새로고침</span>';
      document.body.appendChild(_ptr_indicator);
    }
    return _ptr_indicator;
  }

  document.addEventListener('touchstart', e => {
    const homePage = document.getElementById('page-home');
    if (!homePage?.classList.contains('active')) return;
    if (window.scrollY > 10) return;
    _ptr_startY = e.touches[0].clientY;
    _ptr_pulling = true;
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (!_ptr_pulling) return;
    const dy = e.touches[0].clientY - _ptr_startY;
    if (dy < 10) return;
    const pct = Math.min(1, dy / _PTR_THRESHOLD);
    const el = _getPtrEl();
    el.style.opacity = String(pct);
    el.style.transform = `translateY(${Math.min(dy * 0.4, 28)}px)`;
    el.classList.toggle('ready', dy >= _PTR_THRESHOLD);
  }, { passive: true });

  document.addEventListener('touchend', e => {
    if (!_ptr_pulling) return;
    _ptr_pulling = false;
    const dy = e.changedTouches[0].clientY - _ptr_startY;
    const el = _getPtrEl();
    if (dy >= _PTR_THRESHOLD) {
      el.classList.add('refreshing');
      if (navigator.vibrate) navigator.vibrate([30, 20, 30]);
      setTimeout(() => {
        renderAll();
        el.classList.remove('refreshing', 'ready');
        el.style.opacity = '0';
        el.style.transform = '';
      }, 700);
    } else {
      el.style.opacity = '0';
      el.style.transform = '';
      el.classList.remove('ready');
    }
  }, { passive: true });
}

// ── 테마 선택 (설정) ──
document.addEventListener('click', (e) => {
  const opt = (e.target as HTMLElement)?.closest?.('.theme-option[data-theme]') as HTMLElement | null;
  if (opt) setTheme(opt.dataset.theme as ThemeName);
});


// ── 로컬 알림 체크 ──────────────────────────────────────
const _NOTIF_CACHE_KEY = 'cashflow_notif_sent';
function _wasNotifSentToday(key: string): boolean {
  try {
    const d = JSON.parse(localStorage.getItem(_NOTIF_CACHE_KEY) || '{}');
    return d[key] === new Date().toDateString();
  } catch { return false; }
}
function _markNotifSent(key: string) {
  try {
    const d = JSON.parse(localStorage.getItem(_NOTIF_CACHE_KEY) || '{}');
    d[key] = new Date().toDateString();
    localStorage.setItem(_NOTIF_CACHE_KEY, JSON.stringify(d));
  } catch {}
}

// 설정 탭 알림 카드 상태 갱신 (버튼 라벨 + 상태 문구)
function _updateNotificationSettingsUI() {
  initWeeklySettings();
  paintWeeklySettings();
  const btn = document.getElementById('btn-enable-notifications');
  const sub = document.getElementById('notif-status-sub');
  if (!btn || !sub) return;

  if (!('Notification' in window)) {
    btn.style.display = 'none';
    sub.textContent = '이 브라우저는 알림을 지원하지 않아요';
    return;
  }

  if (Notification.permission === 'granted') {
    btn.style.display = 'none';
    sub.textContent = '알림이 켜져 있어요. 카드 결제일, 대출 상환일, 위험 기준선, 예산, 월급날, 할부 종료를 알려 드려요';
  } else if (Notification.permission === 'denied') {
    btn.style.display = 'none';
    sub.textContent = '알림이 차단돼 있어요. 브라우저 설정에서 이 사이트의 알림 권한을 허용해 주세요';
  } else {
    btn.style.display = '';
    btn.textContent = '알림 켜기';
    sub.textContent = '카드 결제일과 대출 상환일 하루 전, 잔고가 위험선에 가까울 때, 예산을 넘었을 때, 월급날 하루 전에 알려 드려요';
  }
}

// 사용자가 설정 탭에서 명시적으로 눌렀을 때만 권한을 요청한다
// (로그인할 때마다 맥락 없이 자동으로 팝업을 띄우면 대부분 거부/무시되고,
//  한 번 거부되면 브라우저에서 다시 물어보지 않는 경우가 많아 기회를 잃는다)
async function requestNotificationPermission() {
  if (!('Notification' in window)) return;
  const perm = await Notification.requestPermission().catch(() => 'denied');
  _updateNotificationSettingsUI();
  if (perm === 'granted') {
    showBadge('알림이 켜졌어요');
    _checkNotifications();
  }
}

document.getElementById('btn-enable-notifications')?.addEventListener('click', requestNotificationPermission);

async function _checkNotifications() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const [{ fmtShort, fmtFull, yyyymm, p2, addDays }, { buildForecast }] = await Promise.all([
    import('./utils'),
    import('./forecast'),
  ]);
  const { getMonthBudget, getMonthActual } = await import('./budget');

  const now = new Date();
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);

  const { showNote, saveSchedule } = await import('./notifySchedule');
  const send = (key: string, title: string, body: string, url = '/') => {
    if (_wasNotifSentToday(key)) return;
    _markNotifSent(key);
    void showNote(key, title, body, url);
  };

  // 1. 월급 D-1
  const salaryEntry = state.entries.find(e => e.type === 'income' && e.repeat === '매월' && e.day);
  if (salaryEntry && tomorrow.getDate() === effectiveDay(Number(salaryEntry.day), tomorrow.getFullYear(), tomorrow.getMonth())
    && !settledThisMonth(state.ledgerData || {}, state.entries, new Date()).has(salaryEntry.id)) {
    send('salary', '내일은 월급날이에요', `${salaryEntry.name} ${fmtShort(salaryEntry.amount)} 입금 예정`);
  }

  // 1-1. 카드 결제일 D-1. 앞으로 40일치는 서비스 워커가 앱을 안 열어도 보내게 적어 둔다.
  const { upcomingCardBills, groupByDay, billNote } = await import('./cardBills');
  const cardFc = buildForecast(42);
  const days = groupByDay(upcomingCardBills(cardFc, 41).filter(b => b.daysUntil >= 1));
  const plan = [];
  for (const g of days) {
    const n = billNote(g, state.dangerLine, fmtShort);
    const key = `card_${dateKey(g[0].date)}`;
    if (g[0].daysUntil === 1) send(key, n.title, n.body, '/?action=forecast');
    else plan.push({ key, at: dateKey(addDays(g[0].date, -1)), title: n.title, body: n.body, url: '/?action=forecast' });
  }

  // 1-2. 대출 상환일 D-1. 같은 날 상환은 한 알림으로 묶는다.
  const { upcomingLoanPayments, loanPaymentNote } = await import('./loans');
  const loanDays = new Map<string, ReturnType<typeof upcomingLoanPayments>>();
  for (const p of upcomingLoanPayments(state.loans, state.ledgerData, now, 41)) {
    if (p.daysUntil < 1) continue;
    if (!loanDays.has(p.dk)) loanDays.set(p.dk, []);
    loanDays.get(p.dk)!.push(p);
  }
  for (const [dk, g] of loanDays) {
    const n = loanPaymentNote(g, fmtFull);
    const key = `loan_${dk}`;
    if (g[0].daysUntil === 1) send(key, n.title, n.body, '/?action=loans');
    else plan.push({ key, at: dateKey(addDays(g[0].date, -1)), title: n.title, body: n.body, url: '/?action=loans' });
  }
  plan.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  void saveSchedule(plan);
  // 주간 잘살자 한 문장: 다음 보낼 날 몫을 적고, 때가 지났는데 못 보냈으면 지금 보낸다
  void refreshWeeklyNote();

  // 2. 예산 초과 경고 (80% 이상 소진 카테고리)
  const budget = getMonthBudget(state.budgets || {}, now.getFullYear(), now.getMonth());
  const actual = getMonthActual(state.ledgerData, now.getFullYear(), now.getMonth());
  const overCats = Object.entries(budget).filter(([cat, bgt]) => {
    const act = actual[cat] || 0;
    return bgt > 0 && act >= bgt * 0.8;
  });
  if (overCats.length > 0) {
    const names = overCats.slice(0, 2).map(([c]) => c).join(', ');
    const key = `budget_over_${now.getMonth()}`;
    const isExceeded = overCats.some(([cat, bgt]) => (actual[cat] || 0) >= bgt);
    if (isExceeded) {
      send(key + '_exceeded', '예산을 넘었어요', `${names} 카테고리가 예산을 초과했어요`);
    } else {
      send(key + '_warn', '예산의 80%를 썼어요', `${names} 등 ${overCats.length}개 카테고리 주의`);
    }
  }

  // 3. 잔고 위험 예측 알림 (3일 이내)
  const fc = buildForecast(7);
  const soon = fc.slice(1, 4).find(f => f.balance < state.dangerLine && (f.income > 0 || f.expense > 0));
  if (soon) {
    const dayStr = `${soon.date.getMonth() + 1}/${p2(soon.date.getDate())}`;
    send('danger_soon', '잔고가 곧 위험 기준선 아래로 내려가요', `${dayStr} 잔고 ${fmtShort(soon.balance)} 위험선 이하 예상`);
  }

  // 4. 큰 지출 예정일 D-1 (5만원 이상)
  const bigTomorrow = fc[1];
  // 대출 상환은 따로 알리므로 뺀다
  const loanTomorrow = bigTomorrow ? bigTomorrow.events.filter(e => e.loanId).reduce((sum, e) => sum + (Number(e.amt) || 0), 0) : 0;
  const bigAmt = bigTomorrow ? bigTomorrow.expense - (bigTomorrow.est || 0) - loanTomorrow : 0;
  if (bigTomorrow && bigAmt >= 50000) {
    const names = bigTomorrow.events.filter(e => !e.loanId).slice(0, 2).map(e => e.name).join(', ');
    send(`big_exp_${tomorrow.getDate()}`, '내일 큰 지출이 있어요', `${fmtShort(bigAmt)} — ${names}`);
  }

  // 5. 할부 종료 임박 (다음 달 마지막)
  const nextYm = yyyymm(new Date(now.getFullYear(), now.getMonth() + 1, 1));
  const todayYm = yyyymm(now);
  const endingHalbu = state.entries.filter(
    e => e.type === 'expense' && e.category === '할부' && e.endMonth &&
      (parseInt(e.endMonth, 10) === todayYm || parseInt(e.endMonth, 10) === nextYm)
  );
  if (endingHalbu.length > 0) {
    send('halbu_end', '할부 종료 임박', `${endingHalbu.map(e => e.name).slice(0, 2).join(', ')} 등 ${endingHalbu.length}건 곧 종료`);
  }
}

// ── 스와이프로 항목 삭제 (가계부 날짜 시트) ────────────
(function _setupSwipeDelete() {
  let el = null, startX = 0, startY = 0, swiping = false;
  const container = document.getElementById('ledger-day-items-list');
  if (!container) return;

  container.addEventListener('touchstart', e => {
    const item = e.target.closest('.lday-item');
    if (!item) return;
    el = item; startX = e.touches[0].clientX; startY = e.touches[0].clientY; swiping = false;
    el.style.transition = 'none';
  }, { passive: true });

  container.addEventListener('touchmove', e => {
    if (!el) return;
    const dx = e.touches[0].clientX - startX;
    const dy = Math.abs(e.touches[0].clientY - startY);
    if (!swiping && dy > 10) { el = null; return; }
    if (dx < -5) swiping = true;
    if (swiping && dx < 0) {
      el.style.transform = `translateX(${Math.max(-76, dx)}px)`;
    }
  }, { passive: true });

  container.addEventListener('touchend', e => {
    if (!el) return;
    const dx = e.changedTouches[0].clientX - startX;
    el.style.transition = 'transform 0.22s ease';
    if (swiping && dx < -56) {
      const delBtn = el.querySelector('.lday-del-btn');
      el.style.transform = 'translateX(0)';
      if (delBtn) delBtn.click();
    } else {
      el.style.transform = 'translateX(0)';
    }
    el = null; swiping = false;
  });
})();

// ── 시작 화면 ───────────────────────────────────────────
// 로그인 확인 중에는 로고만 있는 스플래시(body.booting)를 보여 준다. 구글 버튼이 있는
// 로그인 화면은 '로그아웃 상태'로 확인된 뒤에만 나타난다.
// 이 기기에 지난 로그인 기록과 저장 데이터가 있으면 확인을 기다리지 않고 바로 앱을 띄운다.
let _shellShown = false;

// 홈 화면 바로가기(manifest shortcuts)로 들어온 경우 한 번만 실행
let _launchActionDone = false;
/**
 * 바로가기(?action=)로 들어왔으면 그 동작 이름. 처음 읽을 때 주소에서 지워 두어
 * (허브 기록이 쌓이기 전에) 뒤로가기로 허브에 돌아와도 같은 동작이 다시 돌지 않게 한다.
 */
let _launchActionName: string | null | undefined;
/** 다른 앱에서 공유한 글 (manifest share_target). 결제 문자면 미리보기로 연다 */
let _sharedText: string | null = null;
/** 주간 잘살자 알림이 연 주 (?action=weekly&w=YYYY-MM-DD) */
let _launchWeek: string | null = null;
function _launchAction(): string | null {
  if (_launchActionName !== undefined) return _launchActionName;
  _launchActionName = null;
  try {
    const q = new URLSearchParams(location.search);
    _launchActionName = q.get('action');
    _launchWeek = q.get('w');
  } catch { /* 무시 */ }
  try { _sharedText = sharedTextFrom(location.search); } catch { _sharedText = null; }
  if (_sharedText) _launchActionName = 'share';
  if (_launchActionName) {
    try { history.replaceState(history.state, '', location.pathname); } catch { /* 무시 */ }
  }
  return _launchActionName;
}
function _runLaunchAction() {
  if (_launchActionDone) return;
  _launchActionDone = true;
  const action = _launchAction();
  if (!action) return;
  setTimeout(() => {
    if (action === 'add-expense') openLedgerItemForm(dateKey(new Date()), null);
    else if (action === 'import') openImportSheet('file');
    else if (action === 'water') quickWater();
    else if (action === 'weight') openWeightEntry();
    else if (action === 'forecast') navigate('forecast');
    else if (action === 'loans') navigate('loans');
    else if (action === 'share') openRecordSheet(_sharedText || '');
    else if (action === 'weekly') openWeekly(_launchWeek);
  }, 350);
}

function _showAppShell() {
  document.getElementById('topbar').style.display = 'flex';
  document.getElementById('bottom-nav').style.display = 'flex';
  document.getElementById('fab-speed-dial').style.display = '';
  if (_shellShown) return;
  _shellShown = true;
  const screen = document.getElementById('login-screen');
  if (!screen || screen.style.display === 'none') { document.body.classList.remove('booting'); return; }
  screen.classList.add('splash-hiding');
  setTimeout(() => {
    // 그 사이 로그아웃으로 확인돼 로그인 화면을 다시 띄웠다면 숨기지 않는다
    if (!_shellShown) return;
    screen.style.display = 'none';
    screen.classList.remove('splash-hiding');
    document.body.classList.remove('booting');
  }, 220);
}

/** 클라우드와 비교할 때 기기 전용 값은 뺀다 */
function _cloudComparable(obj): string {
  const o = { ...(obj || {}) };
  delete o.geminiKey; delete o.alphaVantageKey; delete o.theme;
  return JSON.stringify(o);
}


// ── Firebase 인증 상태 감지 ────────────────────────────
// 계정 전환 레이스 컨디션 방지용 세대 카운터: 로그인/로그아웃이 빠르게 반복되면
// 이전 계정의 loadFromFirebase()/startSync() 콜백이 새 계정 세션에 늦게 반영될 수 있어,
// 매 onLogin/onLogout 진입 시 세대를 증가시키고 비동기 콜백마다 세대가 여전히
// 유효한지 확인한다.
let authGeneration = 0;

// 앱 잠금: 저장된 화면을 그리기 전에 먼저 가린다
initLock({ onForgot: async () => { await signOutUser(); location.reload(); } });
initLockSettings();

// 건강, 성장 공간 이벤트 바인딩 (로그인 전 1회)
initSpaces();
initHub();
initSealTips();
initHealth();
initGrowth();

// 지난번에 로그인했던 기기면 저장된 데이터로 바로 시작
{
  let cachedUid: string | null = null;
  let hasCache = false;
  try {
    cachedUid = localStorage.getItem('cashflow_uid');
    hasCache = !!localStorage.getItem('cashflow_v21');
  } catch { /* 저장소 접근 불가 */ }
  if (cachedUid && hasCache) {
    load();
    initDefaultData();
    ensureStateFields();
    migrateLedger();
    syncLedgerToBalance();
    applyTheme();
    onHealthLogin(cachedUid);
    onGrowthLogin(cachedUid);
    restoreSpace(launchView(_launchAction()));
    renderAll();
    _showAppShell();
    _runLaunchAction();
    if (isDemo()) mountDemoChrome();
    else maybeStartFirstRun(() => renderAll());
  }
}

// 로그인 확인이 오래 걸리면(느리거나 막힌 연결) 스플래시에서 멈춘 것처럼 보이지 않게 알린다
setTimeout(() => {
  if (!document.body.classList.contains('booting')) return;
  const hero = document.querySelector('#login-screen .lg-hero');
  if (!hero || hero.querySelector('.lg-slow')) return;
  const p = document.createElement('p');
  p.className = 'lg-slow';
  p.setAttribute('role', 'status');
  p.innerHTML = '<span>연결이 느려요. 인터넷 연결을 확인해 주세요.</span><button type="button">다시 시도</button>';
  p.querySelector('button')?.addEventListener('click', () => location.reload());
  hero.appendChild(p);
}, 8000);

// 둘러보기 중에는 로그인 확인도 하지 않는다 (Firebase를 불러오지 않는다)
if (!isDemo()) initAuth(
  async (user) => {
    const myGeneration = ++authGeneration;

    // 로그인 성공
    const wasShown = _shellShown;
    _showAppShell();
    onHealthLogin(user.uid);
    onGrowthLogin(user.uid);
    restoreSpace(launchView(_launchAction()));
    _runLaunchAction();

    // 아바타
    const img = document.getElementById('user-avatar-img');
    const txt = document.getElementById('user-avatar-text');

    if (user.photoURL) {
      img.src = user.photoURL;
      img.style.display = 'block';
      txt.style.display = 'none';
    } else {
      txt.textContent = (user.displayName || user.email || '?')[0].toUpperCase();
      img.style.display = 'none';
      txt.style.display = 'flex';
    }

    // 설정 프로필 카드 업데이트
    const settingsAvatar = document.getElementById('settings-profile-avatar');
    const settingsName = document.getElementById('settings-profile-name');
    const settingsEmail = document.getElementById('settings-profile-email');
    if (settingsName) settingsName.textContent = user.displayName || '사용자';
    if (settingsEmail) settingsEmail.textContent = user.email || '-';
    if (settingsAvatar) {
      settingsAvatar.innerHTML = user.photoURL
        ? `<img src="${escapeHtml(user.photoURL)}" alt="" referrerpolicy="no-referrer">`
        : (user.displayName || user.email || '?')[0].toUpperCase();
    }

    // 데이터 로드 (사용자 격리: 다른 계정이면 로컬 데이터 초기화)
    const prevUid = localStorage.getItem('cashflow_uid');
    if (prevUid !== user.uid) {
      // 다른 계정 → 이전 사용자의 로컬 데이터 + 메모리 상태 완전 초기화
      localStorage.removeItem('cashflow_v21');
      localStorage.removeItem('gemini_api_key');
      localStorage.setItem('cashflow_uid', user.uid);
      resetState();  // 메모리 상태도 빈 값으로 리셋
    }
    load();
    const before = wasShown && prevUid === user.uid ? _cloudComparable(state) : null;
    const cloud = await loadFromFirebase();

    // 이 await 도중 다른 계정으로 로그인/로그아웃이 다시 일어났다면 이 결과는
    // 폐기한다 (다른 계정 세션에 잘못 섞여 들어가는 것을 방지).
    if (myGeneration !== authGeneration) return;

    // 클라우드에 예전 분류 이름(가운데 점)이 남아 있으면 고친 뒤 다시 올린다
    let renamedCats = false;
    if (cloud) {
      if (validateState(cloud)) {
        Object.assign(state, cloud);
        renamedCats = migrateCategoryNames(state);
        localStorage.setItem('cashflow_v21', JSON.stringify(state));
      } else {
        console.warn('클라우드 데이터 검증 실패 — 병합을 건너뜁니다.', cloud);
        showBadge('동기화 데이터가 이상해서 건너뛰었어요');
      }
    }

    initDefaultData();
    ensureStateFields();
    migrateLedger();
    syncLedgerToBalance();
    if (renamedCats) save();

    // 첫 실행 안내: 클라우드에 아무것도 없던 새 계정만. 불러오기에 실패했을 수도 있는 오프라인은 다음에 정한다.
    if (cloud || navigator.onLine) {
      const fresh = !state.balance && !(state.entries || []).length && !Object.keys(state.ledgerData || {}).length;
      decideOnboard(fresh);
    }
    // 처음 로그인한 새 계정이면 60초 시작 (이미 기록이 있거나 끝냈으면 띄우지 않는다)
    maybeStartFirstRun(() => renderAll());

    document.getElementById('setting-danger').value = state.dangerLine;
    document.getElementById('danger-line-input').value = state.dangerLine;

    applyTheme();
    // 이미 저장 데이터로 그려 둔 화면과 같으면 다시 그리지 않는다 (화면이 흔들리지 않게)
    if (before === null || before !== _cloudComparable(state)) renderAll();

    // AI 초기화
    initGeminiKeyUI();
    refreshHomeInsight();

    // 월급날 이벤트 & 배지 체크
    checkSalaryEvent();

    // 알림 설정 UI 상태 반영 + 이미 허용된 경우에만 로컬 알림 체크 (비동기)
    _updateNotificationSettingsUI();
    _checkNotifications();

    // 예산 모듈 참조 등록 (render.js에서 year/month 접근용)
    window._budgetUiRef = { getBudgetYear, getBudgetMonth };

    // 실시간 동기화
    startSync((cloudData) => {
      // 이전 계정에 붙어있던 리스너가 뒤늦게 한 번 더 발화하는 경우를 방지
      if (myGeneration !== authGeneration) return;
      if (!validateState(cloudData)) {
        console.warn('실시간 동기화 데이터 검증 실패 — 무시합니다.', cloudData);
        return;
      }
      // 내가 방금 저장한 내용이 되돌아온 것이거나 이미 같은 내용이면 무시
      if (_cloudComparable(cloudData) === _cloudComparable(state)) return;
      const localTheme = state.theme; // 테마는 기기별 설정 유지
      Object.assign(state, cloudData);
      state.theme = localTheme;
      // 예전 버전이 예전 분류 이름으로 저장했으면 고쳐서 다시 올린다
      if (ensureStateFields()) save();
      else localStorage.setItem('cashflow_v21', JSON.stringify(state));
      applyTheme();
      renderAll();
      showBadge('다른 기기에서 업데이트됨');
    });
  },
  () => {
    authGeneration++; // 진행 중이던 로그인 콜백이 있다면 이후 결과를 폐기시킴
    onHealthLogout();
    onGrowthLogout();
    void import('./notifySchedule').then(m => m.clearSchedule());
    // 로그아웃
    _shellShown = false;
    document.body.classList.remove('booting');
    const _ls = document.getElementById('login-screen');
    _ls.classList.remove('splash-hiding');
    _ls.style.opacity = '';
    _ls.style.display = 'flex';
    document.getElementById('topbar').style.display = 'none';
    document.getElementById('bottom-nav').style.display = 'none';
    document.getElementById('fab-speed-dial').style.display = 'none';
    hideLoading();
    closeSheet('profile-sheet');
    closeSheet('signout-sheet');
    closeSheet('balance-sheet');
  }
).catch((e) => {
  // 로그인 모듈을 못 불러왔으면(오프라인 첫 방문 등) 스플래시에 멈추지 않고 로그인 화면과 둘러보기를 보여 준다
  console.warn('로그인 준비 실패:', e);
  if (!_shellShown) document.body.classList.remove('booting');
});

// ══════════════════════════════════════════════════════
// 이벤트 바인딩
// ══════════════════════════════════════════════════════

// 로그인
document.getElementById('btn-google-login')?.addEventListener('click', signInWithGoogle);
// 로그인 없이 예시 생활로 둘러보기
document.getElementById('btn-demo')?.addEventListener('click', enterDemo);

// 탑바
document.getElementById('btn-open-profile')?.addEventListener('click', openProfileSheet);
document.getElementById('btn-open-balance')?.addEventListener('click', openBalanceSheet);
document.getElementById('btn-open-settings-page')?.addEventListener('click', () => navigate('settings'));
// 탑바의 잘살자(btn-topbar-home)는 허브로 올라간다: space.ts initSpaces

// role="button"인 비-<button> 요소(예: 탑바 로고/프로필 영역)를 Enter/Space로도
// 활성화할 수 있게 함 — 네이티브 <button>과 달리 div는 키보드 활성화가 되지 않음
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const el = e.target.closest?.('[role="button"]');
  if (!el) return;
  e.preventDefault();
  el.click();
});


document.getElementById('btn-toggle-balance')?.addEventListener('click', (e) => {
  e.stopPropagation();
  setBalanceHidden(!isBalanceHidden());
});

// 리포트 카테고리 팝업 모달
document.getElementById('report-cat-card')?.addEventListener('click', () => {
  if (!window._reportCatData?.total) return;
  const modal = document.getElementById('report-cat-modal');
  renderReportCatModal();
  if (modal) modal.classList.add('open');
});
document.getElementById('report-cat-modal')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) {
    e.currentTarget.classList.remove('open');
  }
});
document.getElementById('btn-report-cat-modal-close')?.addEventListener('click', () => {
  document.getElementById('report-cat-modal')?.classList.remove('open');
});

// 바텀 탭
document.querySelectorAll('.nav-btn[data-page]').forEach((btn) => {
  btn.addEventListener('click', () => {
    navigate(btn.dataset.page, btn);
    if (btn.dataset.page === 'settings') { renderHouseholdSection(); }
  });
});

// 만약에 시뮬레이터

// 가계 공유 — 이벤트 위임 (내용이 동적으로 교체되므로)
document.getElementById('household-card')?.addEventListener('click', e => {
  if (e.target.id === 'btn-create-household' || e.target.closest('#btn-create-household')) createHouseholdUI();
  else if (e.target.id === 'btn-join-household' || e.target.closest('#btn-join-household')) joinHouseholdUI();
  else if (e.target.id === 'btn-leave-household' || e.target.closest('#btn-leave-household')) leaveHouseholdUI();
  else if (e.target.id === 'btn-copy-household-code') copyHouseholdCode();
});

// 항목 탭 서브탭 (고정항목 | 카드관리)
document.querySelectorAll('[data-entries-tab]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-entries-tab]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.entriesTab;
    const fixedPanel = document.getElementById('entries-panel-fixed');
    const cardsPanel = document.getElementById('entries-panel-cards');
    if (fixedPanel) fixedPanel.style.display = tab === 'fixed' ? '' : 'none';
    if (cardsPanel) cardsPanel.style.display = tab === 'cards' ? '' : 'none';
    if (tab === 'cards') renderCards();
  });
});

// 예측 탭
document.getElementById('period-30')?.addEventListener('click', (e) => setChartPeriod(30, e.target));
document.getElementById('period-90')?.addEventListener('click', (e) => setChartPeriod(90, e.target));
document.getElementById('period-180')?.addEventListener('click', (e) => setChartPeriod(180, e.target));
document.getElementById('period-365')?.addEventListener('click', (e) => setChartPeriod(365, e.target));

document.querySelectorAll('[data-forecast-filter]').forEach((btn) => {
  btn.addEventListener('click', () => setForecastFilter(btn.dataset.forecastFilter, btn));
});

document.getElementById('danger-line-input')?.addEventListener('input', onDangerLineChange);

// 수입지출 탭
document.getElementById('btn-add-entry')?.addEventListener('click', () => showForm());

document.querySelectorAll('[data-entry-filter]').forEach((btn) => {
  btn.addEventListener('click', () => setEntryFilter(btn.dataset.entryFilter, btn));
});

document.getElementById('type-income-btn')?.addEventListener('click', () => setFormType('income'));
document.getElementById('type-expense-btn')?.addEventListener('click', () => setFormType('expense'));
document.getElementById('f-repeat')?.addEventListener('change', onRepeatChange);
document.getElementById('form-save-btn')?.addEventListener('click', saveEntry);
document.getElementById('form-cancel-btn')?.addEventListener('click', hideForm);
document.getElementById('form-overlay')?.addEventListener('click', closeFormIfOutside);

// 수입/지출 목록 이벤트 위임
document.getElementById('entries-list')?.addEventListener('click', (e) => {
  const delBtn = e.target.closest('.icon-btn.del');
  // 행 아무 곳이나 누르면 수정 (삭제 버튼 제외)
  const editBtn = delBtn ? null : (e.target.closest('.icon-btn.edit') || e.target.closest('.entry-item[data-id]'));
  if (editBtn?.dataset.id) editEntry(editBtn.dataset.id);
  if (delBtn?.dataset.id) deleteEntry(delBtn.dataset.id);
});

// 카드 데이터 이벤트 위임
document.getElementById('card-months-list')?.addEventListener('input', (e) => {
  const input = e.target.closest('.card-num-input[data-ym]');
  if (input) updateCardData(input.dataset.ym, input.dataset.card, input.value);
});

// 가계부 달력 이벤트 위임 — 항상 슬라이드업 시트로 열기
document.getElementById('ledger-calendar-grid')?.addEventListener('click', (e) => {
  const day = (e.target as Element).closest('.ledger-day:not(.empty)') as HTMLElement | null;
  if (!day?.dataset.dk) return;
  openLedgerDaySheet(day.dataset.dk);
});

function _toggleLedgerInlinePanel(dk) {
  const panel = document.getElementById('ledger-day-inline-panel');
  if (!panel) { openLedgerDaySheet(dk); return; }

  const isSame = panel.dataset.activeDk === dk && panel.classList.contains('open');
  if (isSame) {
    _closeInlinePanel(panel);
    return;
  }

  panel.dataset.activeDk = dk;
  _renderInlinePanel(dk);
  _openInlinePanel(panel);
}

function _openInlinePanel(panel: HTMLElement) {
  panel.style.display = 'block';
  panel.classList.remove('closing');
  // rAF ensures display:block is painted before class triggers CSS transition
  requestAnimationFrame(() => {
    requestAnimationFrame(() => panel.classList.add('open'));
  });
}

function _closeInlinePanel(panel: HTMLElement) {
  panel.classList.add('closing');
  panel.classList.remove('open');
  const onEnd = () => {
    panel.style.display = 'none';
    panel.classList.remove('closing');
    panel.dataset.activeDk = '';
    panel.removeEventListener('transitionend', onEnd);
  };
  panel.addEventListener('transitionend', onEnd);
  // fallback in case transitionend doesn't fire
  setTimeout(() => { if (panel.classList.contains('closing')) onEnd(); }, 400);
}

function _renderInlinePanel(dk) {
  const panel = document.getElementById('ledger-day-inline-panel');
  if (!panel) return;
  const d = new Date(dk);
  const items   = state.ledgerData?.[dk] || [];
  const expense = items.filter(i => i.type === 'expense').reduce((s, i) => s + i.amount, 0);
  const income  = items.filter(i => i.type === 'income' ).reduce((s, i) => s + i.amount, 0);

  const itemsHtml = items.length ? items.map(item => {
    const col  = LEDGER_CAT_COLORS[item.category] || 'var(--k5t)';
    const sign = item.type === 'expense' ? '\u2212' : '+';
    const amtCls = item.type === 'expense' ? 'red' : 'green';
    return `<div class="lday-card-wrap" data-id="${item.id}">
      <div class="lday-card-swipe-bg">삭제</div>
      <div class="lday-card" data-id="${item.id}">
        ${catIcon(item.category, item.memo, item.type)}
        <div class="lday-card-body">
          <div class="lday-card-name">${escapeHtml(item.memo || item.category)}</div>
          <div class="lday-card-meta">
            <span>${escapeHtml(item.category)}</span>
            ${item.tag ? `<span class="lday-card-tag">${escapeHtml(item.tag)}</span>` : ''}
          </div>
        </div>
        <div class="lday-card-right">
          <span class="lday-card-amount ${amtCls}">${sign}${fmtShort(item.amount)}</span>
          <div class="lday-card-actions">
            <button class="lday-card-action-btn lday-edit-btn" data-id="${item.id}">수정</button>
            <button class="lday-card-action-btn del lday-del-btn" data-id="${item.id}">삭제</button>
          </div>
        </div>
      </div>
    </div>`;
  }).join('') : `<div class="lday-empty-state">
    <div style="margin-bottom:8px;color:var(--text3)">${icon('inbox', 32, 1.5)}</div>
    <div style="font-size:var(--fs-label);font-weight:600;color:var(--text2);margin-bottom:4px">기록이 없어요</div>
    <div style="font-size:11px;color:var(--text3)">+ 버튼으로 추가해 보세요</div>
  </div>`;

  // 카테고리 미니 요약
  const catAmts = {};
  items.forEach(item => {
    if (item.type === 'expense') catAmts[item.category] = (catAmts[item.category] || 0) + item.amount;
  });
  const topCats = Object.entries(catAmts).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const catSummaryHtml = expense > 0 && topCats.length > 1 ? `
    <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap">
      ${topCats.map(([cat, amt]) => {
        const col = LEDGER_CAT_COLORS[cat] || 'var(--k5t)';
        const pct = Math.round((amt / expense) * 100);
        return `<div style="display:flex;align-items:center;gap:4px;background:color-mix(in srgb, ${col} 12%, transparent);border-radius:8px;padding:3px 8px">
          <span style="width:6px;height:6px;border-radius:50%;background:${col};flex-shrink:0"></span>
          <span style="font-size:var(--fs-micro);font-weight:700;color:${col}">${escapeHtml(cat)}</span>
          <span style="font-size:10px;color:var(--text3)">${pct}%</span>
        </div>`;
      }).join('')}
    </div>` : '';

  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 0 8px;border-top:1px solid var(--border2);margin-top:10px">
      <div style="font-size:var(--fs-label);font-weight:800;color:var(--text)">${d.getMonth() + 1}월 ${d.getDate()}일</div>
      <div style="display:flex;gap:12px;align-items:center">
        ${expense > 0 ? `<span style="font-size:11px;color:var(--red2);font-family:var(--mono)">\u2212${fmtShort(expense)}</span>` : ''}
        ${income  > 0 ? `<span style="font-size:11px;color:var(--green2);font-family:var(--mono)">+${fmtShort(income)}</span>` : ''}
        <button class="icon-btn" id="btn-inline-add-item" data-dk="${dk}" style="width:28px;height:28px;background:var(--accent);border-radius:8px">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
      </div>
    </div>
    ${catSummaryHtml}
    <div id="inline-items-list">${itemsHtml}</div>`;

  panel.querySelector('#btn-inline-add-item')?.addEventListener('click', (e) => {
    openLedgerItemForm(e.currentTarget.dataset.dk, null);
  });
  panel.querySelectorAll('.lday-edit-btn').forEach(btn =>
    btn.addEventListener('click', () => openLedgerItemForm(dk, btn.dataset.id))
  );
  panel.querySelectorAll('.lday-del-btn').forEach(btn =>
    btn.addEventListener('click', () => {
      deleteLedgerItem(dk, btn.dataset.id);
      _renderInlinePanel(dk);
    })
  );

  const list = panel.querySelector('#inline-items-list');
  if (list) _initSwipeDelete(list, (id) => {
    deleteLedgerItem(dk, id);
    _renderInlinePanel(dk);
  });
}

function _initSwipeDelete(container, onDelete) {
  container.querySelectorAll('.lday-card-wrap').forEach(wrap => {
    const card = wrap.querySelector('.lday-card');
    if (!card) return;
    let startX = 0, startY = 0, dx = 0, tracking = false;

    wrap.addEventListener('touchstart', e => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dx = 0; tracking = false;
      card.style.transition = 'none';
    }, { passive: true });

    wrap.addEventListener('touchmove', e => {
      const mx = e.touches[0].clientX - startX;
      const my = e.touches[0].clientY - startY;
      if (!tracking && Math.abs(my) > Math.abs(mx) + 4) return;
      tracking = true;
      dx = Math.min(0, mx);
      if (dx < 0) {
        e.preventDefault();
        const t = Math.max(-88, dx);
        card.style.transform = `translateX(${t}px)`;
        wrap.classList.toggle('swiping', t < -12);
      }
    }, { passive: false });

    wrap.addEventListener('touchend', () => {
      card.style.transition = '';
      if (dx < -52) {
        wrap.classList.add('swiped');
        wrap.classList.remove('swiping');
        if (navigator.vibrate) navigator.vibrate(50);
        setTimeout(() => onDelete(wrap.dataset.id), 380);
      } else {
        card.style.transform = '';
        wrap.classList.remove('swiping');
      }
    });
  });
}

// 가계부 서브탭 (모두 인라인 — 예측도 페이지 이동 없이 표시)
document.querySelectorAll('#page-ledger .ledger-sub-tab').forEach(btn =>
  btn.addEventListener('click', () => setLedgerSubTab(btn.dataset.tab))
);

// 가계부 예측 뷰 기간 버튼
document.addEventListener('click', (e) => {
  const periodBtn = e.target.closest('[data-lf-period]');
  if (periodBtn && document.getElementById('ledger-view-forecast')?.contains(periodBtn)) {
    setLedgerForecastPeriod(parseInt(periodBtn.dataset.lfPeriod), periodBtn);
  }
});

// 예측 월 이동 버튼 (prev/next)
document.getElementById('btn-lf-month-prev')?.addEventListener('click', () => shiftLedgerForecastMonth(-1));
document.getElementById('btn-lf-month-next')?.addEventListener('click', () => shiftLedgerForecastMonth(1));

// 가계부 달력 월 이동
document.getElementById('btn-ledger-prev')?.addEventListener('click', () => changeLedgerMonth(-1));
document.getElementById('btn-ledger-next')?.addEventListener('click', () => changeLedgerMonth(1));

// 달력 스와이프로 월 이동
{
  let _calSwipeX = 0, _calSwiping = false;
  const calView = document.getElementById('ledger-view-calendar');
  calView?.addEventListener('touchstart', e => {
    if ((e.target as Element).closest('.ledger-day[data-dk]')) return;
    _calSwipeX = e.touches[0].clientX;
    _calSwiping = true;
  }, { passive: true });
  calView?.addEventListener('touchend', e => {
    if (!_calSwiping) return;
    _calSwiping = false;
    const dx = e.changedTouches[0].clientX - _calSwipeX;
    if (Math.abs(dx) > 55) {
      changeLedgerMonth(dx < 0 ? 1 : -1);
      if (navigator.vibrate) navigator.vibrate(20);
    }
  }, { passive: true });
}

// 가계부 통계 월 이동 — renderLedgerStats() 가 내부에서 레이블을 직접 업데이트하므로 별도 조작 불필요
document.getElementById('btn-ledger-stats-prev')?.addEventListener('click', () => changeLedgerMonth(-1));
document.getElementById('btn-ledger-stats-next')?.addEventListener('click', () => changeLedgerMonth(1));
document.querySelectorAll('.ledger-stats-tab').forEach(btn =>
  btn.addEventListener('click', () => setLedgerStatsTab(btn.dataset.tab))
);

// 날짜 시트
document.getElementById('btn-ledger-day-close')?.addEventListener('click', closeLedgerDaySheet);
document.getElementById('ledger-day-sheet')?.addEventListener('click', (e) => {
  if (e.target?.id === 'ledger-day-sheet') closeLedgerDaySheet();
});
document.getElementById('btn-ledger-add-item')?.addEventListener('click', () =>
  openLedgerItemForm(null, null)
);
document.getElementById('ledger-day-items-list')?.addEventListener('click', (e) => {
  const delBtn  = e.target.closest('.lday-del-btn');
  if (delBtn?.dataset.id) { deleteLedgerCurrentDayItem(delBtn.dataset.id); return; }
  // 줄 전체를 누르면 고치기
  const row = e.target.closest('.lday-edit-btn, .bs-tx-card');
  if (row?.dataset.id) openLedgerItemForm(null, row.dataset.id);
});
document.getElementById('ledger-day-items-list')?.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('bs-tx-card')) { e.preventDefault(); e.target.click(); }
});

// 항목 폼 시트
document.getElementById('ledger-type-expense')?.addEventListener('click', () => setLedgerItemType('expense'));
document.getElementById('ledger-type-income')?.addEventListener('click',  () => setLedgerItemType('income'));
document.getElementById('ledger-cat-groups')?.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('.bs-cat-group-tab, .calc-cat-group-tab') as HTMLElement | null;
  if (btn?.dataset.group) selectLedgerCatGroup(btn.dataset.group);
});
document.getElementById('ledger-cat-chips')?.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('.bs-cat-card') as HTMLElement | null;
  if (btn) selectLedgerCat(btn.dataset.cat || '');
});
document.getElementById('ledger-tag-row')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.ledger-tag-btn');
  if (btn) selectLedgerTag(btn.dataset.tag);
});
document.getElementById('ledger-card-chips')?.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('.ledger-card-chip') as HTMLElement;
  if (btn) selectLedgerCard(btn.dataset.cardId || '');
});
document.getElementById('btn-ledger-item-save')?.addEventListener('click', () => {
  saveLedgerItem(); // _renderDaySheet() 내부에서 자동 갱신
});
document.getElementById('btn-ledger-item-cancel')?.addEventListener('click', closeLedgerItemForm);
document.getElementById('btn-ledger-item-delete')?.addEventListener('click', deleteCurrentLedgerItem);
// 어디서든 가계부 기록 하나를 바로 고치는 창으로 연다 (자금 오늘의 최근 기록, 통계의 큰 지출 등)
window._openLedgerEdit = (dk, id) => openLedgerItemForm(dk, id);
window._openEntryForm = () => showForm(null);
document.getElementById('ledger-item-sheet')?.addEventListener('click', (e) => {
  if (e.target?.id === 'ledger-item-sheet') closeLedgerItemForm();
});

// 카테고리 서브시트
document.getElementById('btn-open-cat-sheet')?.addEventListener('click', openCatSheet);
document.getElementById('btn-close-cat-sheet')?.addEventListener('click', closeCatSheet);
document.getElementById('btn-cat-confirm')?.addEventListener('click', closeCatSheet);
document.getElementById('ledger-cat-sheet')?.addEventListener('click', (e) => {
  if ((e.target as HTMLElement)?.id === 'ledger-cat-sheet') closeCatSheet();
});

// 결제수단 서브시트
document.getElementById('btn-open-payment-sheet')?.addEventListener('click', openPaymentSheet);
document.getElementById('btn-close-payment-sheet')?.addEventListener('click', closePaymentSheet);
document.getElementById('ledger-payment-sheet')?.addEventListener('click', (e) => {
  if ((e.target as HTMLElement)?.id === 'ledger-payment-sheet') closePaymentSheet();
});
document.getElementById('ledger-payment-list')?.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('[data-pay-id]') as HTMLElement | null;
  if (btn !== null) selectPaymentMethod(btn.dataset.payId || '');
});

// 설정 탭
document.getElementById('btn-settings-signout')?.addEventListener('click', () => openSheet('signout-sheet'));
document.getElementById('setting-danger')?.addEventListener('change', (e) => {
  const v = parseAmountInput(e.target.value);
  if (v === (Number(state.dangerLine) || 0)) { paintDangerInput(v); return; }
  saveSetting('dangerLine', v);
  paintDangerInput(v);
  toast('위험 기준선을 바꿨어요');
});
document.getElementById('btn-export')?.addEventListener('click', exportData);
document.getElementById('btn-export-csv')?.addEventListener('click', exportCsvData);
document.getElementById('btn-import')?.addEventListener('click', importDataClick);
document.getElementById('import-file')?.addEventListener('change', importData);
// 자금 기록 초기화: 확인 창을 거치고, 지운 뒤에도 잠깐 되돌릴 수 있다
const RESET_KEYS = ['entries', 'cardData', 'checkData', 'ledgerData', 'appliedCheckData', 'balance', 'assets', 'loans', 'budgets', 'badges', 'streak'];
document.getElementById('btn-reset')?.addEventListener('click', async () => {
  const ok = await confirmDialog({
    title: '자금 기록을 모두 지울까요?',
    body: '잔고, 가계부, 고정 지출, 자산, 대출, 예산이 지워져요. 건강과 성장 기록은 그대로예요.',
    ok: '모두 지우기',
    danger: true,
  });
  if (!ok) return;
  const snapshot = JSON.parse(JSON.stringify(Object.fromEntries(RESET_KEYS.map((k) => [k, state[k]]))));
  resetAll();
  toast('자금 기록을 지웠어요', {
    action: {
      label: '되돌리기',
      run: () => {
        Object.assign(state, snapshot);
        save();
        renderAll();
        toast('자금 기록을 되돌렸어요');
      },
    },
  });
});
document.getElementById('btn-delete-account')?.addEventListener('click', async () => {
  const sure = await confirmDialog({
    title: '계정을 삭제할까요?',
    body: '계정과 자금, 건강, 성장 기록이 모두 영구히 지워지고 되돌릴 수 없어요. 계속하려면 아래에 삭제라고 적어 주세요.',
    ok: '계정 삭제',
    danger: true,
    typeToConfirm: '삭제',
  });
  if (!sure) return;
  const btn = document.getElementById('btn-delete-account') as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = '삭제 중...'; }
  // 삭제 도중 자동 저장이 데이터를 되살리지 않도록 동기화를 먼저 멈춘다
  window.firebaseReady = false;
  onHealthLogout();
  onGrowthLogout();
  void import('./notifySchedule').then(m => m.clearSchedule());
  const result = await deleteAccount();
  if (result === 'deleted') {
    await confirmDialog({ title: '계정과 데이터를 삭제했어요', body: '그동안 이용해 주셔서 고마워요.', ok: '확인', cancel: null });
    location.reload();
    return;
  }
  window.firebaseReady = true;
  if (btn) { btn.disabled = false; btn.textContent = '계정 삭제'; }
  if (result === 'failed') {
    void confirmDialog({
      title: '계정을 삭제하지 못했어요',
      body: '다시 로그인한 뒤 한 번 더 해 주세요. 계속 안 되면 개인정보처리방침의 문의처로 알려 주세요.',
      ok: '확인',
      cancel: null,
    });
  }
});

// 잔고 시트
document.getElementById('btn-balance-submit')?.addEventListener('click', submitBalanceSheet);
document.getElementById('btn-balance-cancel')?.addEventListener('click', () => closeSheet('balance-sheet'));
document.getElementById('balance-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'balance-sheet'));
document.getElementById('wish-analyze-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'wish-analyze-sheet'));
document.querySelectorAll<HTMLElement>('[data-close-sheet]').forEach((b) =>
  b.addEventListener('click', () => closeSheet(b.dataset.closeSheet!)),
);
document.getElementById('btn-balance-sheet-reveal')?.addEventListener('click', revealBalanceSheet);
document.getElementById('balance-sheet-input')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') submitBalanceSheet();
});

// 프로필 시트
document.getElementById('btn-close-profile')?.addEventListener('click', () => closeSheet('profile-sheet'));
document.getElementById('btn-profile-settings')?.addEventListener('click', () => {
  closeSheet('profile-sheet');
  navigate('settings');
});
document.getElementById('btn-confirm-signout')?.addEventListener('click', confirmSignOut);
document.getElementById('profile-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'profile-sheet'));

// 로그아웃 시트
document.getElementById('btn-signout-cancel')?.addEventListener('click', () => closeSheet('signout-sheet'));
document.getElementById('btn-signout-confirm')?.addEventListener('click', async () => {
  closeSheet('signout-sheet');
  if (isDemo()) { exitDemo(); return; }
  showLoading('로그아웃 중…');
  await signOutUser();
  hideLoading();
  showBadge('로그아웃되었습니다');
});
document.getElementById('signout-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'signout-sheet'));

// 목표 탭
document.getElementById('btn-add-goal')?.addEventListener('click', () => openGoalForm(null));
document.getElementById('btn-goal-save')?.addEventListener('click', saveGoal);
document.getElementById('btn-goal-cancel')?.addEventListener('click', () => closeSheet('goal-sheet'));
document.getElementById('goal-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'goal-sheet'));

document.getElementById('goals-list')?.addEventListener('click', (e) => {
  const editBtn = e.target.closest('.goal-edit-btn');
  const delBtn = e.target.closest('.goal-del-btn');
  const shareBtn = e.target.closest('.goal-share-btn');
  if (editBtn?.dataset.id) openGoalForm(editBtn.dataset.id);
  if (delBtn?.dataset.id) deleteGoal(delBtn.dataset.id);
  if (shareBtn?.dataset.shareId) generateGoalShareCode(shareBtn.dataset.shareId);
});

// 목표 공유
document.getElementById('btn-goal-join')?.addEventListener('click', openGoalJoinSheet);
document.getElementById('btn-goal-join-confirm')?.addEventListener('click', joinGoalByCode);
document.getElementById('btn-goal-join-cancel')?.addEventListener('click', () => closeSheet('goal-join-sheet'));
document.getElementById('goal-join-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'goal-join-sheet'));

// 자산 탭
initLoans();
initAmountHints();
document.getElementById('btn-add-asset')?.addEventListener('click', () => openAssetForm(null));
document.getElementById('btn-asset-save')?.addEventListener('click', saveAsset);
document.getElementById('btn-asset-cancel')?.addEventListener('click', () => closeSheet('asset-form-sheet'));
document.getElementById('asset-form-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'asset-form-sheet'));

document.getElementById('assets-page-content')?.addEventListener('click', (e) => {
  const editBtn = e.target.closest('.asset-edit-btn');
  const delBtn  = e.target.closest('.asset-del-btn');
  if (editBtn?.dataset.id) openAssetForm(editBtn.dataset.id);
  if (delBtn?.dataset.id)  deleteAsset(delBtn.dataset.id);
  if (e.target.closest('[data-nw-loans]')) navigate('loans');
});

// 예산 탭
document.getElementById('btn-budget-prev')?.addEventListener('click', () => changeBudgetMonth(-1));
document.getElementById('btn-budget-next')?.addEventListener('click', () => changeBudgetMonth(1));
document.getElementById('btn-budget-editor-save')?.addEventListener('click', saveBudgetItem);
document.getElementById('btn-budget-editor-cancel')?.addEventListener('click', () => closeSheet('budget-editor-sheet'));
document.getElementById('budget-editor-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'budget-editor-sheet'));

document.getElementById('budget-page-content')?.addEventListener('click', (e) => {
  const editBtn = e.target.closest('.budget-cat-edit-btn');
  const suggestBtn = e.target.closest('#btn-budget-suggest');
  const carryoverBtn = e.target.closest('#btn-budget-carryover');
  if (editBtn?.dataset.cat) openBudgetEditor(editBtn.dataset.cat);
  if (suggestBtn) applyBudgetSuggestion();
  if (carryoverBtn && !carryoverBtn.disabled) applyBudgetCarryover();
});

// AI 기능
document.getElementById('btn-coaching-refresh')?.addEventListener('click', () => renderWeeklyCoachingCard(true));
document.getElementById('btn-save-gemini-key')?.addEventListener('click', saveGeminiKey);
document.getElementById('btn-gemini-help')?.addEventListener('click', () => {
  const panel = document.getElementById('gemini-help-panel');
  const btn = document.getElementById('btn-gemini-help');
  if (!panel) return;
  const open = panel.style.display !== 'none';
  panel.style.display = open ? 'none' : 'block';
  if (btn) btn.style.background = open ? 'color-mix(in srgb, var(--accent) 12%, transparent)' : 'color-mix(in srgb, var(--accent) 28%, transparent)';
});
document.getElementById('btn-ai-insight-refresh')?.addEventListener('click', () => refreshHomeInsight(true));
document.getElementById('btn-ai-insight-expand')?.addEventListener('click', () => openSheet('ai-insight-full-sheet'));
document.getElementById('btn-ai-insight-full-close')?.addEventListener('click', () => closeSheet('ai-insight-full-sheet'));
document.getElementById('ai-insight-full-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'ai-insight-full-sheet'));
document.getElementById('btn-ledger-ai')?.addEventListener('click', runLedgerAIAnalysis);
document.getElementById('btn-ai-analysis-close')?.addEventListener('click', () => closeSheet('ai-analysis-sheet'));
document.getElementById('ai-analysis-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'ai-analysis-sheet'));

// 플로팅 채팅 (구 btn-ai-chat-fab → 스피드 다이얼로 이동)
document.getElementById('btn-ai-chat-close')?.addEventListener('click', () => closeSheet('ai-chat-sheet'));
document.getElementById('ai-chat-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'ai-chat-sheet'));
document.getElementById('btn-ai-chat-send')?.addEventListener('click', sendAIChatMessage);
document.getElementById('ai-chat-input')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendAIChatMessage();
});

// ── 재정 건강 점수 카드 → 분석 탭 이동 ──────────────────────
document.getElementById('health-score-mini')?.addEventListener('click', () => {
  const btn = document.querySelector('.nav-btn[data-page="report"]');
  navigate('report', btn);
});

// ══════════════════════════════════════════════════════════════
// 홈 요약 카드 클릭 → 관련 탭으로 이동
// ══════════════════════════════════════════════════════════════
document.querySelector('#page-home .summary-grid')?.addEventListener('click', (e) => {
  const item = e.target.closest('.summary-item[data-action]');
  if (!item) return;
  const action = item.dataset.action;
  if (action === 'entries-income' || action === 'entries-expense') {
    navigate('entries');
    setTimeout(() => {
      const filter = action === 'entries-income' ? '수입' : '지출';
      document.querySelector(`.filter-tab[data-entry-filter="${filter}"]`)?.click();
    }, 100);
  } else if (action === 'entries-halbu') {
    navigate('entries');
    setTimeout(() => document.querySelector('.filter-tab[data-entry-filter="할부"]')?.click(), 100);
  } else if (action === 'forecast') {
    navigate('forecast');
  } else if (action === 'ledger') {
    navigate('ledger');
  }
});

// ══════════════════════════════════════════════════════════════
// 인포 칩 클릭 — 상세 시트 오픈
// ══════════════════════════════════════════════════════════════
document.getElementById('home-chips')?.addEventListener('click', (e) => {
  const chip = e.target.closest('.info-chip[data-chip]');
  if (!chip) return;
  const type = chip.dataset.chip;
  if (type === 'today') _showTodayDetailSheet();
  else if (type === 'salary') _showSalaryDetailSheet();
  else if (type === 'halbu') { navigate('entries'); setTimeout(() => document.querySelector('.filter-tab[data-entry-filter="할부"]')?.click(), 100); }
  else if (type === 'space') _showSpaceDetailSheet();
  else if (type === 'card') navigate('forecast');
  else if (type === 'loan') navigate('loans');
  else if (type === 'fixed') {
    navigate('entries');
    setTimeout(() => document.getElementById('fixed-review-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  }
});

function _showTodayDetailSheet() {
  import('./state').then(({ state: s }) => {
    import('./utils').then(({ fmtShort, dateKey }) => {
      const dk = dateKey(new Date());
      const items = s.ledgerData?.[dk] || [];
      const totalExp = items.filter(i=>i.type==='expense').reduce((a,i)=>a+i.amount,0);
      const totalInc = items.filter(i=>i.type==='income').reduce((a,i)=>a+i.amount,0);
      const rows = items.length ? items.map(i=>`
        <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border)">
          <div><div style="font-size:var(--fs-label);font-weight:700;color:var(--text)">${i.memo||'(메모 없음)'}</div>
          <div style="font-size:11px;color:var(--text3)">${i.category||''}</div></div>
          <div style="font-family:var(--mono);font-size:var(--fs-body-sm);font-weight:800;color:${i.type==='income'?'var(--green2)':'var(--red2)'}">${i.type==='income'?'+':'-'}${fmtShort(i.amount)}</div>
        </div>`).join('')
        : '<div style="text-align:center;padding:24px;color:var(--text3);font-size:13px">오늘 기록된 항목이 없습니다</div>';
      const el = document.getElementById('today-detail-content');
      if (!el) return;
      el.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
          <div style="padding:10px;border-radius:10px;background:color-mix(in srgb, var(--red2) 8%, transparent);border:1px solid color-mix(in srgb, var(--red2) 20%, transparent);text-align:center">
            <div style="font-size:var(--fs-micro);color:var(--red2);font-weight:700">오늘 지출</div>
            <div style="font-family:var(--mono);font-size:var(--fs-heading);font-weight:800;color:var(--text);margin-top:4px">${fmtShort(totalExp)}</div>
          </div>
          <div style="padding:10px;border-radius:10px;background:color-mix(in srgb, var(--green2) 8%, transparent);border:1px solid color-mix(in srgb, var(--green2) 20%, transparent);text-align:center">
            <div style="font-size:var(--fs-micro);color:var(--green2);font-weight:700">오늘 수입</div>
            <div style="font-family:var(--mono);font-size:var(--fs-heading);font-weight:800;color:var(--text);margin-top:4px">${fmtShort(totalInc)}</div>
          </div>
        </div>
        ${rows}
        <button class="btn btn-ghost" data-nav="ledger" style="width:100%;margin-top:12px;border-radius:10px;font-weight:700">가계부로 이동</button>`;
      openSheet('today-detail-sheet');
    });
  });
}

function _showSalaryDetailSheet() {
  // 고정 수입마다 이번 달 실제로 들어왔는지(언제, 얼마) 가계부와 맞춰 보여 준다
  const now = new Date();
  const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const incomes = (state.entries || []).filter((e) => e.type === 'income' && e.repeat === '매월');
  const totalMonthly = incomes.reduce((a, e) => a + e.amount, 0);
  const matches = matchEntries(state.ledgerData || {}, state.entries || [], t0, 2);
  const mk = `${t0.getFullYear()}-${String(t0.getMonth() + 1).padStart(2, '0')}`;
  const md = (dk: string) => `${+dk.slice(5, 7)}/${+dk.slice(8, 10)}`;
  let soonest: { e: Entry; d: Date } | null = null;
  const rows = incomes.map((e) => {
    const got = (matches.get(e.id) || []).find((o) => o.month === mk);
    const next = nextDue(e, t0, !!got);
    if (!soonest || next < soonest.d) soonest = { e, d: next };
    const dLeft = Math.round((next.getTime() - t0.getTime()) / 86400000);
    const diff = got ? got.amount - e.amount : 0;
    const status = got
      ? `${md(got.dk)} 들어옴 ${fmtShort(got.amount)}${Math.abs(diff) >= Math.max(1000, e.amount * 0.02) ? ` (등록보다 ${diff > 0 ? '+' : '\u2212'}${fmtShort(Math.abs(diff))})` : ''}`
      : `${dLeft === 0 ? '오늘' : `D-${dLeft}`}, ${next.getMonth() + 1}/${next.getDate()} 예정${(() => {
        const prev = (matches.get(e.id) || []).filter((o) => o.month < mk).pop();
        return prev ? ` (지난번 ${md(prev.dk)} ${fmtShort(prev.amount)})` : '';
      })()}`;
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--border)">
        <div style="min-width:0"><div style="font-size:var(--fs-label);font-weight:700;color:var(--text)">${escapeHtml(e.name)}</div>
        <div style="font-size:11.5px;color:${got ? 'var(--green2)' : 'var(--text3)'}">매월 ${e.day}일, ${escapeHtml(status)}</div></div>
        <div style="font-family:var(--mono);font-size:var(--fs-body-sm);font-weight:800;color:var(--green2);white-space:nowrap">+${fmtShort(e.amount)}</div>
      </div>`;
  }).join('');
  const s0 = soonest as { e: Entry; d: Date } | null;
  const daysLeft = s0 ? Math.round((s0.d.getTime() - t0.getTime()) / 86400000) : 0;
  const nextLabel = s0 ? `${s0.d.getMonth() === t0.getMonth() ? '이번 달' : '다음 달'} ${s0.d.getDate()}일 ${escapeHtml(s0.e.name)}, ${daysLeft === 0 ? '오늘' : `D-${daysLeft}`}` : '';
  const el = document.getElementById('salary-detail-content');
  if (!el) return;
  el.innerHTML = `
    <div style="text-align:center;padding:12px 0 16px">
      <div style="font-size:var(--fs-title);font-weight:800;color:var(--green2);margin-top:6px">${fmtShort(totalMonthly)}</div>
      <div style="font-size:12px;color:var(--text3)">월 고정 수입</div>
      ${nextLabel ? `<div style="margin-top:10px;padding:8px 14px;border-radius:10px;background:color-mix(in srgb, var(--green2) 10%, transparent);border:1px solid color-mix(in srgb, var(--green2) 25%, transparent);display:inline-block"><div style="font-size:11px;color:var(--text3)">다음 수입</div><div style="font-size:var(--fs-body);font-weight:800;color:var(--green2)">${nextLabel}</div></div>` : ''}
    </div>
    ${rows || '<div style="text-align:center;padding:20px;color:var(--text3)">등록된 수입 항목이 없어요</div>'}
    <button class="btn btn-ghost" data-nav="entries" style="width:100%;margin-top:12px;border-radius:10px;font-weight:700">고정 항목 관리</button>`;
  openSheet('salary-detail-sheet');
}

function _showSpaceDetailSheet() {
  import('./state').then(({ state: s }) => {
    import('./utils').then(({ fmtShort }) => {
      import('./forecast').then(({ buildForecast }) => {
        const fc = buildForecast(60);
        const now = new Date();
        const monthEnd = new Date(now.getFullYear(),now.getMonth()+1,0);
        const daysLeft = Math.ceil((monthEnd-now)/86400000);
        const monthlyIncome=(s.entries||[]).filter(e=>e.type==='income'&&e.repeat==='매월').reduce((a,e)=>a+e.amount,0);
        const monthlyExpense=(s.entries||[]).filter(e=>e.type==='expense'&&e.repeat==='매월').reduce((a,e)=>a+e.amount,0);
        const remaining=monthlyIncome-monthlyExpense;
        const dangerDays=fc.filter(f=>f.balance<s.dangerLine).length;
        const minBalance=Math.min(...fc.map(f=>f.balance));
        const fcEnd=fc.find(f=>f.date.getMonth()===now.getMonth()&&f.date.getDate()===monthEnd.getDate());
        const el=document.getElementById('space-detail-content');
        if(!el) return;
        el.innerHTML=`
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">
            <div style="padding:10px;border-radius:10px;background:color-mix(in srgb, var(--accent) 8%, transparent);border:1px solid color-mix(in srgb, var(--accent) 20%, transparent);text-align:center">
              <div style="font-size:var(--fs-micro);color:var(--accent2);font-weight:700">월 순이익</div>
              <div style="font-family:var(--mono);font-size:var(--fs-body-lg);font-weight:800;color:${remaining>=0?'var(--green2)':'var(--red2)'};margin-top:4px">${remaining>=0?'+':''}${fmtShort(remaining)}</div>
            </div>
            <div style="padding:10px;border-radius:10px;background:color-mix(in srgb, var(--red2) 8%, transparent);border:1px solid color-mix(in srgb, var(--red2) 20%, transparent);text-align:center">
              <div style="font-size:var(--fs-micro);color:var(--red2);font-weight:700">위험 예측일</div>
              <div style="font-family:var(--mono);font-size:var(--fs-body-lg);font-weight:800;color:var(--text);margin-top:4px">${dangerDays}일</div>
            </div>
            <div style="padding:10px;border-radius:10px;background:color-mix(in srgb, var(--green2) 8%, transparent);border:1px solid color-mix(in srgb, var(--green2) 20%, transparent);text-align:center">
              <div style="font-size:var(--fs-micro);color:var(--green2);font-weight:700">이달말 잔고</div>
              <div style="font-family:var(--mono);font-size:var(--fs-body-lg);font-weight:800;color:var(--text);margin-top:4px">${fcEnd?fmtShort(fcEnd.balance):'-'}</div>
            </div>
            <div style="padding:10px;border-radius:10px;background:color-mix(in srgb, var(--yellow) 8%, transparent);border:1px solid color-mix(in srgb, var(--yellow) 20%, transparent);text-align:center">
              <div style="font-size:var(--fs-micro);color:var(--yellow);font-weight:700">최저 예측</div>
              <div style="font-family:var(--mono);font-size:var(--fs-body-lg);font-weight:800;color:${minBalance<s.dangerLine?'var(--red2)':'var(--text)'};margin-top:4px">${fmtShort(minBalance)}</div>
            </div>
          </div>
          <div style="padding:10px 12px;border-radius:10px;background:var(--bg3);border:1px solid var(--border);margin-bottom:10px;font-size:11px;color:var(--text2);line-height:1.8">
            이달 남은 기간 <strong style="color:var(--text)">${daysLeft}일</strong><br>
            월 수입 <strong style="color:var(--green2)">${fmtShort(monthlyIncome)}</strong>, 월 지출 <strong style="color:var(--red2)">${fmtShort(monthlyExpense)}</strong><br>
            ${dangerDays>0?`<strong style="color:var(--orange)">${dangerDays}일</strong> 동안 위험 기준선 아래로 예상돼요`:`60일 안에 위험 기준선 아래로 내려가는 날은 없어요`}
          </div>
          <button class="btn btn-ghost" data-nav="forecast" style="width:100%;border-radius:10px;font-weight:700">잔고 예측 자세히 보기</button>`;
        openSheet('space-detail-sheet');
      });
    });
  });
}



// ══════════════════════════════════════════════════════════════
// 다가오는 입출금 행 클릭 → 상세 팝업
// ══════════════════════════════════════════════════════════════
function _showUpcomingDetail(row) {
  import('./forecast').then(({ buildForecast }) => {
    import('./state').then(({ state: s }) => {
      import('./utils').then(({ fmtFull, fmtShort, fmtSigned, p2, escapeHtml }) => {
        const fc = buildForecast(30);
        const upcoming = fc.slice(0, 30).filter(f => f.events.length > 0);
        const idx = parseInt(row.dataset.forecastIdx, 10);
        const f = upcoming[idx];
        if (!f) return;

        const el = document.getElementById('upcoming-detail-content');
        if (!el) return;

        const dateStr = `${f.date.getFullYear()}년 ${f.date.getMonth() + 1}월 ${f.date.getDate()}일`;
        const eventRows = f.events.map(ev =>
          `<div class="detail-item-row">
            <div class="detail-item-label">${escapeHtml(ev.name)}</div>
            <div class="detail-item-value" style="color:${ev.type === 'income' ? 'var(--green2)' : 'var(--red2)'}">
              ${ev.type === 'income' ? '+' : '\u2212'}${fmtFull(Math.abs(ev.amount || 0))}
            </div>
          </div>`
        ).join('');

        el.innerHTML = `
          <div class="detail-sheet-header">${dateStr}</div>
          ${f.income > 0 ? `<div class="detail-item-row"><div class="detail-item-label">총 수입</div><div class="detail-item-value" style="color:var(--green2)">+${fmtFull(f.income)}</div></div>` : ''}
          ${f.est ? `<div class="detail-item-row"><div class="detail-item-label">평소 생활비 (예상)</div><div class="detail-item-value" style="color:var(--text3)">\u2212${fmtFull(f.est)}</div></div>` : ''}
          ${f.expense > 0 ? `<div class="detail-item-row"><div class="detail-item-label">총 지출</div><div class="detail-item-value" style="color:var(--red2)">\u2212${fmtFull(f.expense)}</div></div>` : ''}
          <div class="detail-item-row"><div class="detail-item-label">예상 잔고</div><div class="detail-item-value">${fmtFull(f.balance)}</div></div>
          ${eventRows ? `<div style="font-size:var(--fs-caption);font-weight:700;color:var(--text2);margin:12px 0 4px">항목 상세</div>${eventRows}` : ''}
        `;
        openSheet('upcoming-detail-sheet');
      });
    });
  });
}

document.getElementById('upcoming-list')?.addEventListener('click', (e) => {
  const row = e.target.closest('.event-row[data-forecast-idx]');
  if (!row) return;
  _showUpcomingDetail(row);
});
document.getElementById('btn-upcoming-detail-close')?.addEventListener('click', () => closeSheet('upcoming-detail-sheet'));
document.getElementById('upcoming-detail-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'upcoming-detail-sheet'));

// ══════════════════════════════════════════════════════════════
// 달력 월 선택 (Month Picker)
// ══════════════════════════════════════════════════════════════
let _pickerYear = new Date().getFullYear();

function _renderMonthPicker() {
  const grid = document.getElementById('month-picker-grid');
  const yearDisplay = document.getElementById('mp-year-display');
  if (!grid || !yearDisplay) return;
  yearDisplay.textContent = _pickerYear;
  const months = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월'];
  const curYear = currentLedgerYear;
  const curMonth = currentLedgerMonth;
  grid.innerHTML = months.map((label, i) => {
    const isCurrent = _pickerYear === curYear && i === curMonth;
    return `<button class="month-picker-btn ${isCurrent ? 'current' : ''}" data-month="${i}">${label}</button>`;
  }).join('');
  grid.querySelectorAll('.month-picker-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = parseInt(btn.dataset.month, 10);
      // Navigate to chosen month in ledger
      import('./render').then(mod => {
        const diff = (_pickerYear - mod.currentLedgerYear) * 12 + (m - mod.currentLedgerMonth);
        changeLedgerMonth(diff);
      });
      closeSheet('month-picker-sheet');
    });
  });
}

function _openMonthPicker() {
  import('./render').then(mod => {
    _pickerYear = mod.currentLedgerYear;
    _renderMonthPicker();
    openSheet('month-picker-sheet');
  });
}

function _shiftPickerYear(delta) {
  _pickerYear += delta;
  _renderMonthPicker();
}

document.getElementById('btn-ledger-month-label')?.addEventListener('click', () => {
  _openMonthPicker();
});
document.getElementById('btn-month-picker-close')?.addEventListener('click', () => closeSheet('month-picker-sheet'));
document.getElementById('month-picker-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'month-picker-sheet'));
document.getElementById('btn-mp-year-prev')?.addEventListener('click', () => _shiftPickerYear(-1));
document.getElementById('btn-mp-year-next')?.addEventListener('click', () => _shiftPickerYear(1));

// ══════════════════════════════════════════════════════════════
// 카드 관리 이벤트
// ══════════════════════════════════════════════════════════════
document.getElementById('btn-add-card')?.addEventListener('click', () => openCardForm(null));
document.getElementById('card-form-save')?.addEventListener('click', saveCard);
document.getElementById('card-form-cancel')?.addEventListener('click', hideCardForm);
document.getElementById('card-form-overlay')?.addEventListener('click', (e) => {
  if (e.target === e.currentTarget) hideCardForm();
});

// 카드 수정/삭제 (이벤트 위임)
document.getElementById('card-defs-list')?.addEventListener('click', (e) => {
  const editBtn = e.target.closest('.card-def-edit-btn');
  const delBtn = e.target.closest('.card-def-del-btn');
  if (editBtn) openCardForm(editBtn.dataset.id);
  if (delBtn) deleteCard(delBtn.dataset.id);
});

// ══════════════════════════════════════════════════════════════
// 위시리스트 이벤트
// ══════════════════════════════════════════════════════════════
document.getElementById('btn-add-wish')?.addEventListener('click', () => openWishForm(null));
document.getElementById('wish-form-save')?.addEventListener('click', saveWishItem);
document.getElementById('wish-form-cancel')?.addEventListener('click', hideWishForm);
document.getElementById('wish-form-overlay')?.addEventListener('click', (e) => closeSheetOutside(e, 'wish-form-overlay'));

// 위시리스트 필터 탭
document.querySelectorAll('[data-wish-filter]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-wish-filter]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    setWishFilter(btn.dataset.wishFilter);
  });
});

// 위시 아이템 클릭 위임
document.getElementById('wish-list')?.addEventListener('click', (e) => {
  const editBtn = e.target.closest('.wish-edit-btn');
  const delBtn = e.target.closest('.wish-del-btn');
  const buyBtn = e.target.closest('.wish-buy-btn');
  const unbuyBtn = e.target.closest('.wish-unbuy-btn');
  const linkBtn = e.target.closest('.wish-link-btn');
  const toGoalBtn = e.target.closest('.wish-to-goal-btn');

  if (editBtn) openWishForm(editBtn.dataset.id);
  if (delBtn) deleteWishItem(delBtn.dataset.id);
  if (buyBtn) toggleWishBought(buyBtn.dataset.id);
  if (unbuyBtn) toggleWishBought(unbuyBtn.dataset.id);
  if (toGoalBtn) convertWishToGoal(toGoalBtn.dataset.id);
  if (linkBtn) {
    const url = linkBtn.dataset.url;
    if (url && /^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener');
  }
});

// ══════════════════════════════════════════════════════════════
// 위시리스트 드래그 순서 변경 + 다중선택 분석
// ══════════════════════════════════════════════════════════════
let _dragSrcId = null;

document.getElementById('wish-list')?.addEventListener('dragstart', (e) => {
  const card = e.target.closest('.wish-card[data-id]');
  if (!card) return;
  _dragSrcId = card.dataset.id;
  card.style.opacity = '0.5';
  e.dataTransfer.effectAllowed = 'move';
});

document.getElementById('wish-list')?.addEventListener('dragend', (e) => {
  const card = e.target.closest('.wish-card[data-id]');
  if (card) card.style.opacity = '';
  _dragSrcId = null;
  document.querySelectorAll('.wish-card').forEach(c => c.classList.remove('drag-over'));
});

document.getElementById('wish-list')?.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const card = e.target.closest('.wish-card[data-id]');
  document.querySelectorAll('.wish-card').forEach(c => c.classList.remove('drag-over'));
  if (card && card.dataset.id !== _dragSrcId) card.classList.add('drag-over');
});

document.getElementById('wish-list')?.addEventListener('drop', (e) => {
  e.preventDefault();
  const targetCard = e.target.closest('.wish-card[data-id]');
  if (!targetCard || !_dragSrcId || targetCard.dataset.id === _dragSrcId) return;
  targetCard.classList.remove('drag-over');

  const wishlist = state.wishlist || [];
  const srcIdx = wishlist.findIndex(w => w.id === _dragSrcId);
  const tgtIdx = wishlist.findIndex(w => w.id === targetCard.dataset.id);
  if (srcIdx === -1 || tgtIdx === -1) return;

  const [moved] = wishlist.splice(srcIdx, 1);
  wishlist.splice(tgtIdx, 0, moved);
  state.wishlist = wishlist;
  save();
  renderWishlist();
});

// 체크박스 변경 → 바 업데이트 (이벤트 위임)
document.getElementById('wish-list')?.addEventListener('change', (e) => {
  if (e.target.classList.contains('wish-checkbox')) {
    const bar = document.getElementById('wish-multiselect-bar');
    const checked = document.querySelectorAll('.wish-checkbox:checked');
    const count = checked.size ?? checked.length;
    const countEl = document.getElementById('wish-select-count');
    if (countEl) countEl.textContent = count > 0 ? `${count}개 선택됨` : '항목을 선택하세요';
    if (bar) bar.style.display = count > 0 ? 'flex' : 'none';
  }
});

// 다중선택 분석 버튼
document.getElementById('btn-wish-multianalyze')?.addEventListener('click', async () => {
  const checked = [...document.querySelectorAll('.wish-checkbox:checked')].map(cb => cb.dataset.id);
  if (!checked.length) return;

  const { escapeHtml, fmtShort } = await import('./utils');
  const { buildForecast } = await import('./forecast');

  const items = (state.wishlist || []).filter(w => checked.includes(w.id));
  const totalPrice = items.reduce((s, w) => s + Number(w.price || 0), 0);
  const canAffordAll = state.balance >= totalPrice;

  const fc = buildForecast(365);
  let safeDate = null;
  for (const f of fc) {
    if (f.balance >= totalPrice) { safeDate = f.date; break; }
  }
  const safeDateStr = safeDate
    ? `${safeDate.getMonth()+1}/${safeDate.getDate()} 구매 가능`
    : '1년 내 구매 불가';

  const balAfter = state.balance - totalPrice;
  const content = document.getElementById('wish-analyze-content');
  if (content) {
    content.innerHTML = `
      <div style="text-align:center;padding:16px 0;margin-bottom:16px;border-bottom:1px solid var(--border)">
        <div style="font-size:13px;color:var(--text3);margin-bottom:6px">선택한 ${items.length}개 항목 합계</div>
        <div style="font-size:var(--fs-display);font-weight:800;font-family:var(--mono);color:var(--red2)">\u2212${fmtShort(totalPrice)}</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px">
        <div style="background:var(--bg3);border-radius:12px;padding:12px;text-align:center">
          <div style="font-size:10px;color:var(--text3);margin-bottom:4px">현재 잔고</div>
          <div style="font-size:var(--fs-body-lg);font-weight:800;color:var(--text);font-family:var(--mono)">${fmtShort(state.balance)}</div>
        </div>
        <div style="background:var(--bg3);border-radius:12px;padding:12px;text-align:center">
          <div style="font-size:10px;color:var(--text3);margin-bottom:4px">구매 후 잔고</div>
          <div style="font-size:var(--fs-body-lg);font-weight:800;color:${balAfter >= 0 ? 'var(--green2)' : 'var(--red2)'};font-family:var(--mono)">${balAfter >= 0 ? fmtShort(balAfter) : `\u2212${fmtShort(Math.abs(balAfter))}`}</div>
        </div>
      </div>
      <div style="background:${canAffordAll ? 'color-mix(in srgb, var(--green2) 10%, transparent)' : 'color-mix(in srgb, var(--yellow) 10%, transparent)'};border:1px solid ${canAffordAll ? 'color-mix(in srgb, var(--green2) 30%, transparent)' : 'color-mix(in srgb, var(--yellow) 30%, transparent)'};border-radius:12px;padding:14px;margin-bottom:16px;text-align:center">
        <div style="font-size:var(--fs-heading);font-weight:800;color:${canAffordAll ? 'var(--green2)' : 'var(--orange)'}">
          ${canAffordAll ? '지금 모두 살 수 있어요' : '잔고가 부족해요'}
        </div>
        <div style="font-size:12px;color:var(--text2);margin-top:4px">${safeDateStr}</div>
      </div>
      <div style="font-size:var(--fs-caption);font-weight:700;color:var(--text3);margin-bottom:8px">선택 항목 목록</div>
      ${items.map(w => `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border)">
        <span style="font-size:13px;color:var(--text);flex:1">${escapeHtml(w.name)}</span>
        <span style="font-size:var(--fs-label);font-weight:700;color:var(--red2);font-family:var(--mono)">${w.price ? fmtShort(Number(w.price)) : '-'}</span>
      </div>`).join('')}
    `;
  }
  openSheet('wish-analyze-sheet');
});

document.getElementById('btn-wish-clearselect')?.addEventListener('click', () => {
  document.querySelectorAll('.wish-checkbox').forEach(cb => { cb.checked = false; });
  const bar = document.getElementById('wish-multiselect-bar');
  if (bar) bar.style.display = 'none';
  clearWishSelection();
});

// ══════════════════════════════════════════════════════════════
// 투자탭 이벤트
// ══════════════════════════════════════════════════════════════
document.getElementById('btn-add-watchlist')?.addEventListener('click', () => openWatchlistForm(null));
document.getElementById('watchlist-form-save')?.addEventListener('click', saveWatchlistItem);
document.getElementById('watchlist-form-cancel')?.addEventListener('click', hideWatchlistForm);
document.getElementById('watchlist-form-overlay')?.addEventListener('click', (e) => closeSheetOutside(e, 'watchlist-form-overlay'));


// 내부 탭 전환
document.getElementById('fin-inner-tabs')?.addEventListener('click', (e) => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>('.fin-inner-tab');
  if (tab?.dataset.fintab) setFinActiveTab(tab.dataset.fintab);
});

// 종목 폼 타입 토글 (관심/보유)
document.getElementById('watchlist-form-overlay')?.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('.fin-form-type-btn');
  if (!btn) return;
  document.querySelectorAll('.fin-form-type-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  const fields = document.getElementById('fin-form-holding-fields');
  if (fields) fields.classList.toggle('open', btn.dataset.wltype === 'holding');
});

// 카드 클릭 위임 (fin-main-container)
document.getElementById('fin-main-container')?.addEventListener('click', (e) => {
  const editBtn = (e.target as HTMLElement).closest<HTMLElement>('.watchlist-edit-btn');
  const delBtn = (e.target as HTMLElement).closest<HTMLElement>('.watchlist-del-btn');
  if (editBtn) openWatchlistForm(editBtn.dataset.symbol);
  if (delBtn) deleteWatchlistItem(delBtn.dataset.symbol);
});





// 상세 시트 닫기 버튼
['today','salary','space'].forEach(type => {
  document.getElementById(`btn-${type}-detail-close`)?.addEventListener('click', () => closeSheet(`${type}-detail-sheet`));
  document.getElementById(`${type}-detail-sheet`)?.addEventListener('click', (e) => closeSheetOutside(e, `${type}-detail-sheet`));
});

// 시트 내부 navigate 버튼용 글로벌 핸들러
window._nav = (page) => navigate(page);
// 동적으로 그린 HTML 안의 이동 버튼: data-nav="페이지" (인라인 onclick 대신, CSP 대응)
document.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement)?.closest?.('[data-nav]') as HTMLElement | null;
  if (t?.dataset.nav) navigate(t.dataset.nav);
});
document.getElementById('goal-join-code-input')?.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  el.value = el.value.toUpperCase();
});

// ── 서비스워커 등록 ──
// 새 버전이 배포돼도 쓰는 도중에 화면을 새로고침하지 않는다. 화면(HTML)은 항상
// 네트워크에서 먼저 받으므로, 다음에 앱을 열 때 자연스럽게 새 버전이 적용된다.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
  // 앱이 열려 있을 때 알림을 누르면 그 화면으로 간다
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data as { type?: string; url?: string } | null;
    if (d?.type !== 'notif-open' || !d.url) return;
    if (d.url.includes('action=forecast')) navigate('forecast');
    else if (d.url.includes('action=loans')) navigate('loans');
    else if (d.url.includes('action=weekly')) openWeeklyFromUrl(d.url);
  });
}

// 시작하기 체크리스트
document.getElementById('home-onboard')?.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('[data-ob]') as HTMLElement | null;
  if (!b) return;
  const a = b.dataset.ob;
  if (a === 'import') openImportSheet();
  else if (a === 'paste') openImportSheet('text');
  else if (a === 'balance') openBalanceSheet();
  else if (a === 'fixed') navigate('entries');
  else if (a === 'forecast') navigate('forecast');
  else if (a === 'notify') void requestNotificationPermission().then(() => renderAll());
  else if (a === 'dismiss') {
    setOnboard('off');
    renderAll();
    showBadge('시작하기 안내를 닫았어요');
  }
});

// 홈 최근 거래 빠른 추가 버튼 이벤트 델리게이션
document.getElementById('home-recent-tx')?.addEventListener('click', (e) => {
  const act = (e.target as Element).closest('[data-home-act]') as HTMLElement | null;
  if (act) {
    if (act.dataset.homeAct === 'import') openImportSheet();
    else if (act.dataset.homeAct === 'paste') openImportSheet('text');
    else if (act.dataset.homeAct === 'ledger') window._nav?.('ledger');
    return;
  }
  const btn = (e.target as Element).closest('.btn-quick-add');
  if (!btn) return;
  e.stopPropagation();
  try {
    const item = JSON.parse((btn as HTMLElement).dataset.item || '{}');
    if (item.amount) addQuickLedgerItem(item);
  } catch (_) {}
});

// ══════════════════════════════════════════════════════════════
// 스피드 다이얼 FAB
// ══════════════════════════════════════════════════════════════
(function _setupSpeedDial() {
  const dial     = document.getElementById('fab-speed-dial');
  const backdrop = document.getElementById('fab-backdrop');
  if (!dial) return;

  function _todayKey() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function openDial()  { dial.classList.add('open');    backdrop.style.display = 'block'; }
  function closeDial() { dial.classList.remove('open'); backdrop.style.display = 'none'; }
  function toggleDial() { dial.classList.contains('open') ? closeDial() : openDial(); }

  // 가장 잦은 일(지출 적기)은 한 번에: AI를 안 쓰면 + 버튼이 바로 입력 창을 연다.
  // 불러오기는 오늘, 기록 화면의 카드에도 있고, 길게 누르면 메뉴가 열린다.
  let _lp = null, _lpFired = false;
  const fab = document.getElementById('btn-fab-main');
  fab?.addEventListener('pointerdown', () => {
    _lpFired = false;
    clearTimeout(_lp);
    _lp = setTimeout(() => { _lpFired = true; openDial(); }, 480);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => fab?.addEventListener(t, () => clearTimeout(_lp)));
  fab?.addEventListener('contextmenu', (e) => e.preventDefault());
  fab?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (_lpFired) { _lpFired = false; return; }
    if (dial.classList.contains('open') || !document.body.classList.contains('no-ai')) { toggleDial(); return; }
    openLedgerItemForm(_todayKey(), null);
  });

  document.getElementById('btn-fab-ledger')?.addEventListener('click', () => {
    closeDial();
    openLedgerItemForm(_todayKey(), null);
  });

  document.getElementById('btn-fab-import')?.addEventListener('click', () => {
    closeDial();
    openImportSheet();
  });

  document.getElementById('btn-fab-chat')?.addEventListener('click', () => {
    closeDial();
    openAIChat();
  });

  backdrop.addEventListener('click', closeDial);
})();

// ══════════════════════════════════════════════════════════════
// 가계부 항목 폼 — 템플릿 · 저장 · OCR
// ══════════════════════════════════════════════════════════════
document.getElementById('ledger-templates-chips')?.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-tpl-id]');
  if (chip) useTemplate(chip.dataset.tplId);
});

document.getElementById('btn-save-template')?.addEventListener('click', saveCurrentAsTemplate);
document.getElementById('btn-open-import')?.addEventListener('click', () => openImportSheet());
document.getElementById('btn-settings-import-bank')?.addEventListener('click', () => openImportSheet());
// 한 해 결산 배너 (홈, 리포트)
document.addEventListener('click', (e) => {
  const open = e.target.closest?.('[data-yr-open]');
  const hide = e.target.closest?.('[data-yr-hide]');
  if (hide) {
    try { localStorage.setItem('yr_banner_hidden', hide.dataset.yrHide); } catch { /* 저장소 없음 */ }
    hide.closest('.yr-banner')?.remove();
  } else if (open) {
    // 결산 철(12월, 1월)에 넘겨 볼 카드가 있으면 스토리를 먼저, 자세한 결산은 마지막 카드에서
    if (hasStory()) openYearStory((y) => openYearReview(y));
    else openYearReview();
  }
});
// 잔고 예측: 생활비 추정 넣기, 빼기
document.getElementById('fc-est-note')?.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest?.('[data-fc-est]') as HTMLElement | null;
  if (b) toggleForecastEstimate(b.dataset.fcEst === 'on');
});
document.getElementById('subscription-radar')?.addEventListener('click', (e) => {
  if (e.target.closest('#btn-open-subs')) openSubsSheet();
});

document.getElementById('btn-receipt-ocr')?.addEventListener('click', () => {
  document.getElementById('receipt-photo-input')?.click();
});

document.getElementById('receipt-photo-input')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) handleReceiptOCR(file);
  e.target.value = '';
});

// ══════════════════════════════════════════════════════════════
// 리포트 탭 — 카테고리 트렌드 칩 이벤트 위임
// ══════════════════════════════════════════════════════════════
document.getElementById('report-cat-trend-chips')?.addEventListener('click', (e) => {
  const btn = e.target.closest('.ledger-tag-btn');
  if (btn?.dataset.cat) setTrendCategory(btn.dataset.cat);
});

// ══════════════════════════════════════════════════════════════
// 전체 검색
// ══════════════════════════════════════════════════════════════
(function _setupSearch() {
  const overlay    = document.getElementById('search-overlay');
  const input      = document.getElementById('search-input');
  const results    = document.getElementById('search-results');
  const clearBtn   = document.getElementById('btn-search-clear');
  const closeBtn   = document.getElementById('btn-search-close');
  const openBtn    = document.getElementById('btn-open-search');
  const filterBar  = document.getElementById('search-filter-bar');
  if (!overlay) return;

  let _activeFilter = 'all';

  filterBar?.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest('.search-filter-chip') as HTMLElement;
    if (!chip) return;
    _activeFilter = chip.dataset.sf || 'all';
    filterBar.querySelectorAll('.search-filter-chip').forEach(c => c.classList.toggle('active', c === chip));
    _renderResults(input.value);
  });

  function openSearch() {
    overlay.style.display = 'flex';
    setTimeout(() => input.focus(), 80);
    _renderResults('');
  }
  function closeSearch() {
    overlay.style.display = 'none';
    input.value = '';
    clearBtn.style.display = 'none';
    _activeFilter = 'all';
    filterBar?.querySelectorAll('.search-filter-chip').forEach((c, i) => c.classList.toggle('active', i === 0));
  }

  function highlight(text, query) {
    if (!query) return escapeHtml(text);
    const idx = text.toLowerCase().indexOf(query.toLowerCase());
    if (idx < 0) return escapeHtml(text);
    return escapeHtml(text.slice(0, idx))
      + `<mark class="search-result-mark">${escapeHtml(text.slice(idx, idx + query.length))}</mark>`
      + escapeHtml(text.slice(idx + query.length));
  }

  const TAG_FILTER_MAP = { impulse: '충동', plan: '계획', essential: '필수' };

  function _renderResults(query) {
    const q = query.trim().toLowerCase();
    const allItems = [];

    for (const [dk, entries] of Object.entries(state.ledgerData || {})) {
      for (const item of entries) {
        const catMatch  = item.category?.toLowerCase().includes(q);
        const memoMatch = item.memo?.toLowerCase().includes(q);
        const amtMatch  = String(item.amount).includes(q);
        const dateMatch = dk.includes(q);
        if (!q || catMatch || memoMatch || amtMatch || dateMatch) {
          // Apply filter
          if (_activeFilter === 'expense' && item.type !== 'expense') continue;
          if (_activeFilter === 'income' && item.type !== 'income') continue;
          const tagFilter = TAG_FILTER_MAP[_activeFilter];
          if (tagFilter && item.tag !== tagFilter) continue;
          allItems.push({ dk, item });
        }
      }
    }

    allItems.sort((a, b) => b.dk.localeCompare(a.dk));
    const slice = allItems.slice(0, 120);

    if (!slice.length) {
      results.innerHTML = `<div class="search-empty">${q ? '검색 결과가 없어요' : '가계부에 기록된 내역이 없어요'}</div>`;
      return;
    }

    // 날짜별 그룹
    const groups = {};
    slice.forEach(({ dk, item }) => {
      if (!groups[dk]) groups[dk] = [];
      groups[dk].push(item);
    });

    const now = new Date();
    const _p2 = n => String(n).padStart(2, '0');
    const todayDk = `${now.getFullYear()}-${_p2(now.getMonth()+1)}-${_p2(now.getDate())}`;
    const yest = new Date(now); yest.setDate(now.getDate() - 1);
    const yestDk = `${yest.getFullYear()}-${_p2(yest.getMonth()+1)}-${_p2(yest.getDate())}`;

    results.innerHTML = Object.entries(groups).map(([dk, dayItems]) => {
      const d = new Date(dk);
      const dateLabel = dk === todayDk ? '오늘' : dk === yestDk ? '어제'
        : `${d.getMonth()+1}월 ${d.getDate()}일`;
      const dayExp = dayItems.filter(i => i.type === 'expense').reduce((s, i) => s + i.amount, 0);
      const dayInc = dayItems.filter(i => i.type === 'income').reduce((s, i) => s + i.amount, 0);

      const cardsHtml = dayItems.map(item => {
        const col = LEDGER_CAT_COLORS[item.category] || 'var(--k5t)';
        const sign = item.type === 'expense' ? '\u2212' : '+';
        const amtColor = item.type === 'expense' ? 'var(--red2)' : 'var(--green2)';
        return `<div class="search-result-card" data-dk="${dk}">
          ${catIcon(item.category, item.memo, item.type)}
          <div class="search-result-info">
            <div class="search-result-cat">${highlight(item.category || '', query)}</div>
            ${item.memo ? `<div class="search-result-memo">${highlight(item.memo, query)}</div>` : ''}
          </div>
          <div class="search-result-amt" style="color:${amtColor}">${sign}${fmtShort(item.amount)}</div>
        </div>`;
      }).join('');

      return `<div class="search-date-header">
          <span class="search-date-label">${dateLabel}</span>
          <span class="search-date-total">${dayExp > 0 ? `<span style="color:var(--red2)">\u2212${fmtShort(dayExp)}</span>` : ''}${dayInc > 0 ? `<span style="color:var(--green2)"> +${fmtShort(dayInc)}</span>` : ''}</span>
        </div>${cardsHtml}`;
    }).join('');
  }

  let _debounceTimer;
  input.addEventListener('input', () => {
    const q = input.value;
    clearBtn.style.display = q ? 'flex' : 'none';
    clearTimeout(_debounceTimer);
    _debounceTimer = setTimeout(() => _renderResults(q), 140);
  });

  clearBtn.addEventListener('click', () => {
    input.value = '';
    clearBtn.style.display = 'none';
    _renderResults('');
    input.focus();
  });

  results.addEventListener('click', (e) => {
    const row = e.target.closest('[data-dk]');
    if (!row) return;
    const dk = row.dataset.dk;
    closeSearch();
    // 기록 탭으로 이동 후 해당 날짜 열기
    const ledgerBtn = document.querySelector('.nav-btn[data-page="ledger"]');
    navigate('ledger', ledgerBtn);
    setTimeout(() => _toggleLedgerInlinePanel(dk), 280);
  });

  openBtn?.addEventListener('click', openSearch);
  closeBtn?.addEventListener('click', closeSearch);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay.style.display !== 'none') closeSearch();
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); openSearch(); }
  });
})();

// ══════════════════════════════════════════════════════════════
// 스마트 메모 자동완성
// ══════════════════════════════════════════════════════════════
(function _setupMemoSuggestions() {
  const memoInput = document.getElementById('ledger-item-memo');
  const sugBox    = document.getElementById('memo-suggestions');
  if (!memoInput || !sugBox) return;

  let _autoT = 0;
  memoInput.addEventListener('input', () => {
    clearTimeout(_autoT);
    _autoT = window.setTimeout(() => autoCategoryFromMemo(memoInput.value), 250);
  });

  function _getMemoHistory() {
    const history = [];
    const seen = new Set();
    const data = state.ledgerData || {};
    // 최근 90일 데이터에서 메모 수집 (최신순)
    const keys = Object.keys(data).sort().reverse().slice(0, 90);
    for (const dk of keys) {
      for (const item of (data[dk] || [])) {
        if (!item.memo || !item.memo.trim()) continue;
        const key = `${item.memo}::${item.category}::${item.type}`;
        if (!seen.has(key)) {
          seen.add(key);
          history.push({ memo: item.memo.trim(), category: item.category, type: item.type });
        }
        if (history.length >= 200) return history;
      }
    }
    return history;
  }

  function _showSuggestions(q) {
    const hist = _getMemoHistory();
    const query = q.trim().toLowerCase();
    const matches = query
      ? hist.filter(h => h.memo.toLowerCase().includes(query)).slice(0, 5)
      : hist.slice(0, 5);

    if (!matches.length) { sugBox.innerHTML = ''; return; }

    sugBox.innerHTML = matches.map((h, i) =>
      `<button class="memo-sug-chip" data-idx="${i}" type="button">${escapeHtml(h.memo)}<span class="memo-sug-cat">${escapeHtml(h.category || '')}</span></button>`
    ).join('');

    sugBox.querySelectorAll('.memo-sug-chip').forEach((btn, i) => {
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        applyMemoSuggestion(matches[i]);
        sugBox.innerHTML = '';
      });
    });
  }

  let _memoTimer;
  memoInput.addEventListener('input', () => {
    clearTimeout(_memoTimer);
    _memoTimer = setTimeout(() => _showSuggestions(memoInput.value), 120);
  });

  memoInput.addEventListener('focus', () => {
    _showSuggestions(memoInput.value);
  });

  memoInput.addEventListener('blur', () => {
    setTimeout(() => { sugBox.innerHTML = ''; }, 200);
  });
})();
