// ════════════════════════════════════════════════════════
// money/dash.ts — 자금 홈 맨 위 지금체(智金體) 대시보드
//  오늘 할 일 몇 줄과 공간 카드 세 장. 계산은 dashboard.ts(순수 함수),
//  여기서는 데이터를 모아 그리고 눌렀을 때 맞는 화면으로 보낸다.
//  네트워크를 쓰지 않고 메모리에 있는 세 공간 데이터만 읽는다.
// ════════════════════════════════════════════════════════
import '../styles/dash.css';
import * as D from '../health/date';
import * as DB from '../dashboard';
import { state } from '../state';
import { getHealth } from '../health/store';
import { getGrowth, openGrowth } from '../growth';
import { openHealth, openWeightEntry, healthRunInfo } from '../health';
import { buildForecast } from '../forecast';
import { upcomingCardBills } from '../cardBills';
import { upcomingLoanPayments } from '../loans';
import { paceAlerts } from '../insights';
import { isBalanceHidden } from '../balanceMask';
import { today as todayDate, escapeHtml } from '../utils';
import { getMonthCashflow } from './ledgerData';
import { icon } from './icons';
import type { ForecastDay } from '../types';

const SEAL: Record<DB.SpaceKey, string> = { growth: '智', money: '金', health: '體' };
const SPACE_NAME: Record<DB.SpaceKey, string> = { growth: '성장', money: '자금', health: '건강' };
const ORDER: DB.SpaceKey[] = ['growth', 'money', 'health'];

const safe = <T>(fn: () => T, fallback: T): T => {
  try { return fn(); } catch { return fallback; }
};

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

function moneyCardInput(): DB.MoneyCardInput {
  const t = todayDate();
  const cf = getMonthCashflow(t.getFullYear(), t.getMonth());
  const ledger = state.ledgerData || {};
  const tk = D.fmt(t);
  const daily = D.range(D.add(tk, -13), tk).map((dk) =>
    (ledger[dk] || []).filter((it) => it.type === 'expense').reduce((s, it) => s + (it.amount || 0), 0));
  return {
    hasData: !!state.balance || (state.entries || []).length > 0 || Object.keys(ledger).length > 0,
    income: cf.income,
    expense: cf.expense,
    savingsRate: cf.savingsRate,
    daily,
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

// ───────── 그리기 ─────────

/** 7~30개 값의 작은 추이. 막대는 하루 값, 선은 기록한 값만 */
function spark(values: number[], kind: 'line' | 'bar'): string {
  if (values.length < 2 || !values.some((v) => v > 0)) return '<span class="dash-spark none" aria-hidden="true"></span>';
  const W = 100, H = 24;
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
    <span class="dash-seal" aria-hidden="true">${SEAL[t.space]}</span>
    <span class="dash-tx"><b>${escapeHtml(t.title)}</b>${t.sub ? `<small>${escapeHtml(t.sub)}</small>` : ''}</span>
    <span class="dash-chev" aria-hidden="true">${icon('chev', 16)}</span>
  </button></li>`;
}

function spaceCard(c: DB.SpaceCard): string {
  if (c.state === 'empty') {
    return `<button type="button" class="dash-card sp-${c.space} empty" data-dash="${c.action}" aria-label="${SPACE_NAME[c.space]} 시작하기, ${escapeHtml(c.sub)}">
      <span class="dash-lbl"><i aria-hidden="true">${SEAL[c.space]}</i>${escapeHtml(c.label)}</span>
      <span class="dash-start"><span>${escapeHtml(c.sub)}</span>${icon('chev', 14)}</span>
    </button>`;
  }
  const valueText = `${c.value}${c.unit}`;
  return `<button type="button" class="dash-card sp-${c.space}" data-dash="${c.action}" aria-label="${SPACE_NAME[c.space]} 통계, ${escapeHtml(c.label)} ${c.value === '●●●' ? '숨김' : escapeHtml(valueText)}, ${escapeHtml(c.sub)}">
    <span class="dash-lbl"><i aria-hidden="true">${SEAL[c.space]}</i>${escapeHtml(c.label)}</span>
    <span class="dash-val${c.tone === 'warn' ? ' warn' : ''}"><b>${escapeHtml(c.value)}</b>${c.unit ? `<small>${escapeHtml(c.unit)}</small>` : ''}</span>
    ${spark(c.spark, c.sparkKind)}
    <span class="dash-sub${c.tone ? ` ${c.tone}` : ''}">${escapeHtml(c.sub)}</span>
  </button>`;
}

export function renderDash() {
  const el = document.getElementById('home-dash');
  if (!el) return;
  const tk = D.today();
  const g = safe(getGrowth, null);
  const h = safe(getHealth, null);
  const fc = safe(() => buildForecast(3), [] as ForecastDay[]);

  const todos = [
    ...(g ? safe(() => DB.growthTodos(g, tk), []) : []),
    ...safe(() => DB.moneyTodos(moneyInput(fc)), []),
    ...(h ? safe(() => DB.healthTodos(h, tk, safe(healthRunInfo, null)), []) : []),
  ];
  const { rows, more } = DB.pickTodos(todos);

  const cards: Record<DB.SpaceKey, DB.SpaceCard | null> = {
    growth: g ? safe(() => DB.growthCard(g, tk), null) : null,
    money: safe(() => DB.moneyCard(moneyCardInput()), null),
    health: h ? safe(() => DB.healthCard(h, tk), null) : null,
  };

  const d = D.parse(tk);
  let list: string;
  if (rows.length) {
    list = `<ul class="dash-list">${rows.map(todoRow).join('')}</ul>${more ? `<p class="dash-more">이 밖에 ${more}개는 각 공간에서 볼 수 있어요</p>` : ''}`;
  } else {
    const s = DB.doneState(didSomethingToday());
    list = `<div class="dash-done" role="status"><span class="dash-done-ic">${icon('check', 18, 2.4)}</span><span class="dash-tx"><b>${s.title}</b><small>${s.sub}</small></span></div>`;
  }

  el.innerHTML = `
    <section class="dash-todo" aria-labelledby="dash-todo-h">
      <div class="dash-hd"><h2 id="dash-todo-h">오늘 할 일</h2><span>${d.getMonth() + 1}월 ${d.getDate()}일 ${D.DOW[d.getDay()]}요일</span></div>
      ${list}
    </section>
    <div class="dash-cards">${ORDER.map((s) => cards[s]).filter(Boolean).map((c) => spaceCard(c!)).join('')}</div>`;
}

// ───────── 이동 ─────────

function go(action: DB.DashAction) {
  const nav = (page: string) => (window as unknown as { _nav?: (p: string) => void })._nav?.(page);
  switch (action) {
    case 'g:review': openGrowth('review'); break;
    case 'g:today': openGrowth('today'); break;
    case 'g:goals': openGrowth('goals'); break;
    case 'g:stats': openGrowth('stats'); break;
    case 'h:today': openHealth('today'); break;
    case 'h:exercise': openHealth('exercise'); break;
    case 'h:weight': openWeightEntry(); break;
    case 'h:stats': openHealth('stats'); break;
    case 'm:loans': nav('loans'); break;
    case 'm:forecast': nav('forecast'); break;
    case 'm:report': nav('report'); break;
    case 'm:ledger': nav('ledger'); break;
    case 'm:budget':
      nav('ledger');
      setTimeout(() => document.querySelector<HTMLElement>('.ledger-sub-tab[data-tab="budget"]')?.click(), 200);
      break;
  }
}

let queued = false;
/** 여러 공간이 한꺼번에 바뀌어도 한 프레임에 한 번만 다시 그린다 */
function schedule() {
  if (queued) return;
  queued = true;
  const run = () => { queued = false; renderDash(); };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else setTimeout(run, 0);
}

let bound = false;
export function initDash() {
  if (bound) return;
  bound = true;
  document.addEventListener('dash:refresh', schedule);
  document.getElementById('home-dash')?.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-dash]');
    if (b?.dataset.dash) go(b.dataset.dash as DB.DashAction);
  });
  // 자정을 넘겨 돌아오면 '오늘'로 다시 계산
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(); });
}
