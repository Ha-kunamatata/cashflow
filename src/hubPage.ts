// ════════════════════════════════════════════════════════
// hubPage.ts — 잘살자 홈(허브): 세 공간(智金體) 위의 맨 위 화면
//  위에서부터 머리(잘살자, 날짜, 설정), 한 줄 상태, 오늘 할 일, 세 공간의 문,
//  결산 진입, 한 해 결산 배너, "함께 보면" 한 줄, 맨 아래 + 기록.
//  계산은 dashboard.ts와 hub.ts(순수 함수), 여기서는 데이터를 모아 그리고 이동시킨다.
//  네트워크를 쓰지 않고 메모리에 있는 세 공간 데이터만 읽는다.
// ════════════════════════════════════════════════════════
import './styles/hub.css';
import * as D from './health/date';
import { fmtHours } from './health/analytics';
import * as DB from './dashboard';
import * as H from './hub';
import { state } from './state';
import { getHealth } from './health/store';
import { getGrowth, openGrowth, openStudyTimer } from './growth';
import { openHealth, openHealthCard, openWeightEntry, openWorkoutEntry, healthRunInfo } from './health';
import { buildForecast } from './forecast';
import { upcomingCardBills } from './cardBills';
import { upcomingLoanPayments } from './loans';
import { paceAlerts } from './insights';
import { isBalanceHidden } from './balanceMask';
import { onboardSteps, onboardActive, sawForecast } from './onboard';
import { crossFindings, type Finding } from './crossFindings';
import { today as todayDate, dateKey, escapeHtml, openSheet, closeSheet, closeSheetOutside } from './utils';
import { openLedgerItemForm } from './ui';
import { initOneLine, resetOneLine, focusOneLine } from './oneLine/sheet';
import { registerHub, enterMoney, currentView, type Space } from './space';
import { getMonthCashflow } from './money/ledgerData';
import { renderHomeReviewEntry, openReview } from './money/review';
import { yearReviewBanner } from './money/yearReview';
import { icon } from './money/icons';
import type { ForecastDay } from './types';
import { renderRings, initRings } from './ringsView';
import { renderWeeklyCard, initWeeklyHub, scheduleWeeklyRefresh } from './weeklyView';
import { orderDoors, renderFirstInsight, startedToday } from './firstRunView';
import { seal, sealInk, sealIntroHTML, MARK_EVENT } from './seal';

const SPACE_NAME: Record<DB.SpaceKey, string> = { growth: '성장', money: '자금', health: '건강' };
const ORDER: DB.SpaceKey[] = ['growth', 'money', 'health'];
const RECORD_SHEET = 'hub-record-sheet';

const safe = <T>(fn: () => T, fallback: T): T => {
  try { return fn(); } catch { return fallback; }
};
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (id: string) => document.getElementById(id);

// ───────── 데이터 모으기 ─────────

function moneyInput(fc: ForecastDay[]): DB.MoneyTodoInput {
  const t = todayDate();
  const tomorrow = fc[1];
  return {
    loans: safe(() => upcomingLoanPayments(state.loans, state.ledgerData, t, 3), []),
    bills: safe(() => upcomingCardBills(fc, 1), []),
    tomorrow: (tomorrow?.events || [])
      .filter((e) => e.type === 'expense' && !e.cardId && !e.loanId && !e.estimate && !e.extra)
      .map((e) => ({ name: e.name, amt: e.amt })),
    tomorrowBalance: tomorrow ? tomorrow.balance : null,
    dangerLine: state.dangerLine || 0,
    pace: safe(() => paceAlerts(state.ledgerData || {}, t), []),
    hidden: isBalanceHidden(),
  };
}

function setupProgress(): { done: number; total: number } | null {
  if (!safe(onboardActive, false)) return null;
  const steps = safe(() => onboardSteps({
    hasLedger: Object.keys(state.ledgerData || {}).length > 0,
    balanceSet: !!state.balance,
    hasEntries: (state.entries || []).length > 0,
    sawForecast: sawForecast(),
    notif: 'Notification' in window ? Notification.permission : 'unsupported',
  }), []);
  return steps.length ? { done: steps.filter((s) => s.done).length, total: steps.length } : null;
}

function moneyCardInput(): DB.MoneyCardInput {
  const t = todayDate();
  const cf = getMonthCashflow(t.getFullYear(), t.getMonth());
  const ledger = state.ledgerData || {};
  const tk = D.fmt(t);
  const daily = D.range(D.add(tk, -13), tk).map((dk) =>
    (ledger[dk] || []).filter((it) => it.type === 'expense').reduce((s, it) => s + (it.amount || 0), 0));
  const todayItems = ledger[tk] || [];
  return {
    hasData: !!state.balance || (state.entries || []).length > 0 || Object.keys(ledger).length > 0,
    income: cf.income,
    expense: cf.expense,
    savingsRate: cf.savingsRate,
    daily,
    todayExpense: todayItems.filter((it) => it.type === 'expense').reduce((s, it) => s + (it.amount || 0), 0),
    todayCount: todayItems.length,
    setup: setupProgress(),
    hidden: isBalanceHidden(),
  };
}

/** 오늘 세 공간 중 한 곳이라도 뭔가 했는지 (다 끝났을 때 문구를 고른다) */
function didSomethingToday(): boolean {
  const tk = D.today();
  const g = safe(getGrowth, null);
  const h = safe(getHealth, null);
  return (g ? (g.sessions[tk] || []).length > 0 || (g.plans[tk] || []).some((x) => x.done) || g.reviewLog.some((x) => x.d === tk) : false)
    || (h ? h.weights[tk] != null || Object.values(h.logs[tk] || {}).some((l) => l.done) || (h.lifts?.[tk] || []).length > 0 : false)
    || (state.ledgerData?.[tk] || []).length > 0;
}

// ───────── 함께 보면: 하루에 한 번만 계산 ─────────

type Teaser = Pick<Finding, 'text' | 'marks'> | null;
const FINDING_KEY = 'jalsalja_hub_finding';
let findingCache: H.DayCache<Teaser> | null = null;
let findingTimer: ReturnType<typeof setTimeout> | null = null;

function readFindingCache(day: string): Teaser | undefined {
  const hit = H.cachedForDay(findingCache, day);
  if (hit !== undefined) return hit;
  try {
    const raw = localStorage.getItem(FINDING_KEY);
    const c = raw ? (JSON.parse(raw) as H.DayCache<Teaser> & { uid?: string }) : null;
    if (c && c.uid === localStorage.getItem('cashflow_uid')) {
      const v = H.cachedForDay(c, day);
      if (v !== undefined) { findingCache = { day, value: v }; return v; }
    }
  } catch { /* 저장소 없음 */ }
  return undefined;
}

/** 첫 그림을 막지 않게 잠깐 뒤에 계산하고, 결과(없음 포함)를 오늘 하루 기억한다 */
function computeFindingLater(day: string) {
  if (findingTimer) return;
  findingTimer = setTimeout(() => {
    findingTimer = null;
    const f = safe(() => crossFindings(state.ledgerData || {}, safe(getHealth, null), safe(getGrowth, null), day, 1)[0] || null, null);
    const value: Teaser = f ? { text: f.text, marks: f.marks } : null;
    findingCache = { day, value };
    try { localStorage.setItem(FINDING_KEY, JSON.stringify({ day, value, uid: localStorage.getItem('cashflow_uid') })); } catch { /* 저장소 없음 */ }
    renderFinding(day);
  }, 600);
}

function renderFinding(day: string) {
  const el = $('hub-finding');
  if (!el) return;
  const f = readFindingCache(day);
  if (f === undefined) { el.innerHTML = ''; computeFindingLater(day); return; }
  el.innerHTML = f
    ? `<button type="button" class="hub-find" data-hub-act="finding">
        <span class="hub-find-pair" aria-hidden="true">${sealInk(f.marks[0], '', 'auto')}<i></i>${sealInk(f.marks[1], '', 'auto')}</span>
        <span class="hub-find-tx"><small>함께 보면</small><b>${escapeHtml(f.text)}</b></span>
        <span class="hub-chev" aria-hidden="true">${icon('chev', 16)}</span>
      </button>`
    : '';
}

// ───────── 그리기 ─────────

/** 7~30개 값의 작은 추이. 막대는 하루 값, 선은 기록한 값만 */
function spark(values: number[], kind: 'line' | 'bar'): string {
  if (values.length < 2 || !values.some((v) => v > 0)) return '<span class="dash-spark none" aria-hidden="true"></span>';
  const W = 100, H = 28;
  if (kind === 'bar') {
    const max = Math.max(...values);
    const w = W / values.length;
    const bars = values.map((v, i) => {
      const h = v > 0 ? Math.max(2, (v / max) * H) : 1;
      return `<rect x="${(i * w + w * 0.18).toFixed(2)}" y="${(H - h).toFixed(2)}" width="${(w * 0.64).toFixed(2)}" height="${h.toFixed(2)}" rx="1" class="${v > 0 ? '' : 'z'}${i === values.length - 1 ? ' now' : ''}"/>`;
    }).join('');
    return `<svg class="dash-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>`;
  }
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * W).toFixed(2)},${(2 + (1 - (v - lo) / span) * (H - 4)).toFixed(2)}`).join(' ');
  return `<svg class="dash-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}"/></svg>`;
}

function todoRow(t: DB.Todo): string {
  return `<li><button type="button" class="dash-row sp-${t.space}${t.tone ? ` tone-${t.tone}` : ''}" data-dash="${t.action}">
    ${seal(t.space, { size: 'm', cls: 'dash-seal', mark: 'auto' })}
    <span class="dash-tx"><b>${escapeHtml(t.title)}</b>${t.sub ? `<small>${escapeHtml(t.sub)}</small>` : ''}</span>
    <span class="hub-chev" aria-hidden="true">${icon('chev', 16)}</span>
  </button></li>`;
}

/** 공간의 문: 누르면 그 공간의 오늘로 들어간다 */
function door(c: DB.SpaceCard): string {
  const name = SPACE_NAME[c.space];
  const head = `${seal(c.space, { size: 'l', solid: true, cls: 'door-seal' })}
    <span class="door-name"><b>${name}</b><small>${escapeHtml(c.state === 'empty' ? '아직 기록이 없어요' : c.label)}</small></span>
    <span class="door-go" aria-hidden="true">${icon('chev', 18)}</span>`;
  if (c.state === 'empty') {
    return `<button type="button" class="door sp-${c.space} empty" data-door="${c.space}" data-dash="${c.action}" aria-label="${name}으로 들어가기, ${escapeHtml(c.sub)}">
      <span class="door-hd">${head}</span>
      <span class="door-start">${escapeHtml(c.sub)}</span>
    </button>`;
  }
  const hiddenVal = c.value === '●●●';
  const facts = [c.sub, c.fact].filter(Boolean);
  return `<button type="button" class="door sp-${c.space}" data-door="${c.space}" data-dash="${c.action}"
      aria-label="${name}으로 들어가기, ${escapeHtml(c.label)} ${hiddenVal ? '숨김' : escapeHtml(`${c.value}${c.unit}`)}, ${escapeHtml(facts.join(', '))}">
    <span class="door-hd">${head}</span>
    <span class="door-main">
      <span class="door-val${c.tone === 'warn' ? ' warn' : ''}"><b>${escapeHtml(c.value)}</b>${c.unit ? `<small>${escapeHtml(c.unit)}</small>` : ''}</span>
      ${spark(c.spark, c.sparkKind)}
    </span>
    <span class="door-facts">${facts.map((f, i) => `<span class="${i === 0 && c.tone ? c.tone : ''}">${escapeHtml(f)}</span>`).join('')}</span>
  </button>`;
}

export function renderHub() {
  const el = $('hub-dash');
  if (!el) return;
  const now = todayDate();
  const tk = D.today();
  const dateEl = $('hub-date');
  if (dateEl) dateEl.textContent = H.hubDate(now);
  try { renderRings(); } catch { /* 링이 없어도 허브는 그린다 */ }
  const g = safe(getGrowth, null);
  const h = safe(getHealth, null);
  const fc = safe(() => buildForecast(3), [] as ForecastDay[]);

  const todos = [
    ...(g ? safe(() => DB.growthTodos(g, tk), []) : []),
    ...safe(() => DB.moneyTodos(moneyInput(fc)), []),
    ...(h ? safe(() => DB.healthTodos(h, tk, safe(healthRunInfo, null)), []) : []),
  ];
  const { rows, more } = DB.pickTodos(todos);
  const did = didSomethingToday();
  const fresh = !todos.length && safe(startedToday, false);
  const sum = fresh ? { text: '잘살자를 시작했어요', tone: 'calm' as const } : H.summaryLine(todos, did);
  const sumEl = $('hub-summary');
  if (sumEl) {
    sumEl.className = `hub-summary tone-${sum.tone}`;
    const sub = rows.length ? '' : fresh ? '위 링을 하나씩 채우면서 하루를 기록해 봐요' : DB.doneState(did).sub;
    sumEl.innerHTML = `<span class="hub-dot" aria-hidden="true">${sum.tone === 'done' ? icon('check', 12, 3) : ''}</span><span><b>${escapeHtml(sum.text)}</b>${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</span>`;
  }

  const cards: Record<DB.SpaceKey, DB.SpaceCard | null> = {
    growth: g ? safe(() => DB.growthCard(g, tk), null) : null,
    money: safe(() => DB.moneyCard(moneyCardInput()), null),
    health: h ? safe(() => DB.healthCard(h, tk), null) : null,
  };

  const list = rows.length
    ? `<section class="dash-todo" aria-labelledby="dash-todo-h">
        <h2 class="hub-h" id="dash-todo-h">오늘 할 일</h2>
        <ul class="dash-list">${rows.map(todoRow).join('')}</ul>${more ? `<p class="dash-more">이 밖에 ${more}개는 각 공간에서 볼 수 있어요</p>` : ''}
      </section>`
    : '';

  el.innerHTML = `${list}
    <section class="hub-doors" aria-labelledby="hub-doors-h">
      <h2 class="hub-h" id="hub-doors-h">공간</h2>
      ${sealIntroHTML(tk)}
      ${orderDoors(ORDER).map((s) => cards[s]).filter(Boolean).map((c) => door(c!)).join('')}
    </section>`;

  try { renderWeeklyCard(); } catch { /* 주간 카드는 없어도 허브는 그린다 */ }
  try { renderHomeReviewEntry(); } catch { /* 결산 카드는 없어도 허브는 그린다 */ }
  scheduleWeeklyRefresh();
  const yr = $('hub-yr-banner');
  if (yr) yr.innerHTML = safe(() => yearReviewBanner('home'), '');
  renderFinding(dateKey(now));
  safe(renderFirstInsight, undefined);
}

// ───────── 이동 ─────────

/** 문을 누르면 카드 자리에서 화면 전체로 펼치며 들어간다. 움직임 줄이기면 바로 */
function zoomInto(from: HTMLElement | null, space: DB.SpaceKey, go: () => void) {
  if (!from || reduceMotion() || typeof from.animate !== 'function') { go(); return; }
  const r = from.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  const ov = document.createElement('div');
  ov.className = `hub-zoom sp-${space}`;
  ov.setAttribute('aria-hidden', 'true');
  ov.innerHTML = sealInk(space, 'seal-big');
  document.body.appendChild(ov);
  const clip = (t: number, rgt: number, b: number, l: number, rad: number) => `inset(${t}px ${rgt}px ${b}px ${l}px round ${rad}px)`;
  const startClip = clip(r.top, vw - r.right, vh - r.bottom, r.left, 20);
  const grow = ov.animate(
    [{ clipPath: startClip, opacity: 0.6 }, { clipPath: clip(0, 0, 0, 0, 0), opacity: 1 }],
    { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' },
  );
  const done = () => {
    go();
    ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out', fill: 'forwards' })
      .finished.catch(() => undefined).then(() => ov.remove());
  };
  grow.finished.then(done, done);
}

/** 위로 올라올 때: 화면 전체가 방금 나온 공간의 문 자리로 접힌다 */
function zoomOutTo(space: Space) {
  const target = document.querySelector<HTMLElement>(`#hub-dash .door[data-door="${space}"]`);
  if (!target || reduceMotion() || typeof target.animate !== 'function') return;
  const r = target.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  const ov = document.createElement('div');
  ov.className = `hub-zoom out sp-${space}`;
  ov.setAttribute('aria-hidden', 'true');
  ov.innerHTML = sealInk(space, 'seal-big');
  document.body.appendChild(ov);
  const clip = (t: number, rgt: number, b: number, l: number, rad: number) => `inset(${t}px ${rgt}px ${b}px ${l}px round ${rad}px)`;
  ov.animate(
    [{ clipPath: clip(0, 0, 0, 0, 0), opacity: 1 }, { clipPath: clip(r.top, vw - r.right, vh - r.bottom, r.left, 20), opacity: 0 }],
    { duration: 280, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
  ).finished.catch(() => undefined).then(() => ov.remove());
}

function go(action: DB.DashAction) {
  const nav = (page: string) => (window as unknown as { _nav?: (p: string) => void })._nav?.(page);
  switch (action) {
    case 'g:review': openGrowth('review'); break;
    case 'g:today': openGrowth('today'); break;
    case 'g:goals': openGrowth('goals'); break;
    case 'h:today': openHealth('today'); break;
    case 'h:exercise': openHealth('exercise'); break;
    case 'h:weight': openWeightEntry(); break;
    case 'm:home': enterMoney(); break;
    case 'm:loans': nav('loans'); break;
    case 'm:forecast': nav('forecast'); break;
    case 'm:budget':
      nav('ledger');
      setTimeout(() => document.querySelector<HTMLElement>('.ledger-sub-tab[data-tab="budget"]')?.click(), 200);
      break;
  }
}

// ───────── + 기록 ─────────

interface RecordOpt { id: string; space: DB.SpaceKey; title: string; sub: string; run: () => void }

function recordOptions(): RecordOpt[] {
  const g = safe(getGrowth, null);
  const hd = safe(getHealth, null);
  const todayKey = D.today();
  const water = hd?.water?.[todayKey] || 0;
  const sleep = hd?.sleep?.[todayKey] ?? null;
  const timerOn = (() => { try { return !!localStorage.getItem(`jalsalja_growth_timer_${localStorage.getItem('cashflow_uid') || 'local'}`); } catch { return false; } })();
  return [
    {
      id: 'money', space: 'money', title: '지출, 수입', sub: '가계부에 한 줄',
      run: () => openLedgerItemForm(D.today(), null),
    },
    {
      id: 'study', space: 'growth', title: '공부', sub: timerOn ? '재는 중인 타이머로' : (g?.subjects.length ? '타이머로 시간 재기' : '타이머로 시작하기'),
      run: openStudyTimer,
    },
    { id: 'workout', space: 'health', title: '운동', sub: '체크나 세트 기록', run: openWorkoutEntry },
    { id: 'weight', space: 'health', title: '체중', sub: '오늘 몸무게', run: openWeightEntry },
    {
      id: 'water', space: 'health', title: '물', sub: water ? `오늘 ${water}잔 마셨어요` : '한 잔씩 더하기',
      run: () => openHealthCard('water'),
    },
    {
      id: 'sleep', space: 'health', title: '수면', sub: sleep != null ? `어젯밤 ${fmtHours(sleep)}` : '어젯밤 잔 시간',
      run: () => openHealthCard('sleep'),
    },
  ];
}

/** + 기록 시트. 글을 주면(공유, 결제 문자) 맨 위 한 줄 기록에 넣어 바로 미리보기 */
export function openRecordSheet(prefill = '') {
  const grid = $('hub-rec-grid');
  if (!grid) return;
  resetOneLine(prefill);
  grid.innerHTML = recordOptions().map((o) => `
    <button type="button" class="hub-rec sp-${o.space}" data-rec="${o.id}">
      ${seal(o.space, { size: 'l', cls: 'dash-seal', mark: 'auto' })}
      <span class="hub-rec-tx"><b>${o.title}</b><small>${o.sub}</small></span>
    </button>`).join('');
  openSheet(RECORD_SHEET);
}

// ───────── 연결 ─────────

let queued = false;
/** 여러 공간이 한꺼번에 바뀌어도 한 프레임에 한 번만 다시 그린다. 허브가 안 보이면 들어올 때 그린다 */
function schedule() {
  if (queued || currentView() !== 'hub') return;
  queued = true;
  const run = () => { queued = false; if (currentView() === 'hub') renderHub(); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else setTimeout(run, 0);
}

let bound = false;
export function initHub() {
  if (bound) return;
  bound = true;
  initRings();
  initWeeklyHub();
  registerHub({
    enter: (from) => {
      renderHub();
      if (from) zoomOutTo(from);
    },
  });
  document.addEventListener('dash:refresh', schedule);
  // 공간 표시를 바꾸면 도장은 그 자리에서 바뀐다. 안내 줄 같은 글은 다음 그림에서 맞춘다
  document.addEventListener(MARK_EVENT, schedule);
  $('hub-dash')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-dash]');
    if (!b?.dataset.dash) return;
    const action = b.dataset.dash as DB.DashAction;
    if (b.dataset.door) zoomInto(b, b.dataset.door as DB.SpaceKey, () => go(action));
    else go(action);
  });
  $('hub-finding')?.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-hub-act="finding"]')) openReview({ kind: 'week' });
  });
  $('btn-hub-settings')?.addEventListener('click', () => (window as unknown as { _nav?: (p: string) => void })._nav?.('settings'));
  $('btn-hub-record')?.addEventListener('click', () => openRecordSheet());
  initOneLine(() => closeSheet(RECORD_SHEET));
  // 가계부 입력의 '한 줄로': 여러 개를 한 번에 적는 곳으로
  $('btn-ledger-oneline')?.addEventListener('click', () => closeSheet('ledger-item-sheet', () => { openRecordSheet(); focusOneLine(); }));
  $('btn-hub-record-close')?.addEventListener('click', () => closeSheet(RECORD_SHEET));
  $(RECORD_SHEET)?.addEventListener('click', (e) => {
    closeSheetOutside(e, RECORD_SHEET);
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rec]');
    if (!b) return;
    const opt = recordOptions().find((o) => o.id === b.dataset.rec);
    // 시트 기록을 다 되감은 뒤에 다음 화면을 연다 (뒤로가기가 꼬이지 않게)
    if (opt) closeSheet(RECORD_SHEET, opt.run);
  });
  // 자정을 넘겨 돌아오면 '오늘'로 다시 계산
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(); });
}
