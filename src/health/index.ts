// ════════════════════════════════════════════════════════
// health/index.ts — 잘살자 '건강' 공간
//  · 건강 하단 탭, 이벤트 처리 (공간 전환은 space.ts)
//  · 데이터는 계정별 Firestore 문서(users/{uid}/data/health)와 실시간 동기화
// ════════════════════════════════════════════════════════
import './health.css';
import * as D from './date';
import * as A from './analytics';
import * as L from './lifts';
import * as T from './training';
import { normalizeHealth, normalizeRoutine, emptyHealth, uid as newId, cleanMove, isMuscleGroup, LIFT_LIMITS, ROUTINE_LIMITS, type LiftSet } from './model';
import { getHealth, commitHealth, replaceHealth, startHealthSession, stopHealthSession, getSyncState } from './store';
import { weightChart, completionChart, liftChart, volumeChart, type Bar } from './charts';
import * as V from './view';
import { linkInsights, type LinkInsight } from '../insights';
import { state as moneyState } from '../state';
import { registerSpace, setSpace, resetSpaces } from '../space';
import { confirmDialog, toast as shellToast } from '../utils';
import { isDemo } from '../demo/mode';

const ui: V.UIState = {
  tab: 'today',
  date: D.today(),
  range: 30,
  editingEx: null,
  draftEx: null,
  recordLimit: 60,
  recView: 'calendar',
  month: D.today().slice(0, 7),
  celebrate: false,
  liftMove: null,
  liftDetail: null,
  liftFlash: null,
  run: null,
  routineDraft: null,
};

// ---------- 기기별 상태 (루틴 진행, 휴식 타이머) ----------
// 앱을 닫았다 열어도 이어지게 이 기기에만 저장한다 (동기화하지 않음)
const RUN_KEY = 'hl_run_v1';
const REST_KEY = 'hl_rest_v1';
function loadLocal(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
}
function saveLocal(key: string, v: unknown) {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch { /* 저장 불가 */ }
}
function loadRun(): V.RoutineRun | null {
  const r = loadLocal(RUN_KEY) as Partial<V.RoutineRun> | null;
  if (!r || typeof r.id !== 'string' || r.date !== D.today()) return null;
  return { id: r.id, date: r.date, idx: Number.isInteger(r.idx) && (r.idx as number) >= 0 ? (r.idx as number) : 0 };
}
const saveRun = () => saveLocal(RUN_KEY, ui.run);

let loggedIn = false;
const $ = (id: string) => document.getElementById(id);
const h = () => getHealth();
/** 움직임 줄이기 설정이면 바로 이동 */
const motion = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

// ---------- toast ----------
/** 앱 공통 알림으로 띄운다. 되돌리기가 있으면 '실행 취소' 버튼을 단다 */
function toast(msg: string, opts: { undo?: () => void; tone?: 'good' } = {}) {
  shellToast(msg, { action: opts.undo ? { label: '실행 취소', run: opts.undo } : undefined, tone: opts.tone });
}

function vibrate(p: number | number[] = 12) {
  try { navigator.vibrate?.(p); } catch { /* 미지원 */ }
}

// ---------- commit ----------
function checkBadges() {
  const data = h();
  const earned = A.badges(data).filter((b) => b.earned);
  const fresh = earned.filter((b) => !data.prefs.seenBadges.includes(b.id));
  if (!fresh.length) return null;
  data.prefs.seenBadges = [...data.prefs.seenBadges, ...fresh.map((b) => b.id)];
  return fresh[0];
}

function commit(msg?: string, opts?: { undo?: () => void; tone?: 'good' }) {
  const badge = checkBadges();
  if (!commitHealth()) toast('기기 저장 공간이 부족해요.');
  else if (badge && opts?.undo && msg) {
    // 되돌리기를 먼저 보여 주고, 배지 소식은 그 뒤에
    toast(msg, opts);
    const name = badge.name;
    setTimeout(() => toast(`배지 획득: ${name}`, { tone: 'good' }), 5200);
  } else if (badge) toast(`배지 획득: ${badge.name}`, { tone: 'good' });
  else if (msg) toast(msg, opts);
  render();
}

function undoable(mutate: () => void, msg: string) {
  const snap = JSON.stringify(h());
  mutate();
  commit(msg, {
    undo: () => {
      replaceHealth(normalizeHealth(JSON.parse(snap)));
      render();
      toast('되돌렸어요');
    },
  });
}

// ---------- render ----------
function syncText() {
  if (isDemo()) return '둘러보기 기록이에요. 둘러보기를 끝내면 지워져요.';
  const s = getSyncState();
  const base = '건강 기록은 구글 계정에 저장돼 휴대폰과 PC에서 함께 쓸 수 있어요. 가계 공유 중이어도 건강 기록은 나만 볼 수 있어요.';
  if (s === 'syncing') return `동기화 중이에요. ${base}`;
  if (s === 'error') return `동기화하지 못했어요. 인터넷에 연결되면 다시 시도해요. ${base}`;
  if (s === 'synced') return `동기화됐어요. ${base}`;
  return base;
}

/** 가계부와 함께 보는 인사이트 (가계부가 비어 있으면 없음) */
function moneyLinks(data: ReturnType<typeof h>): LinkInsight[] {
  try { return linkInsights(moneyState.ledgerData || {}, data, D.today()); } catch { return []; }
}

function render() {
  renderHomeWidget();
  const root = $('health-root');
  if (!root || !document.body.classList.contains('space-health')) return;
  const data = h();
  if (ui.run && (ui.run.date !== D.today() || !data.routines.some((r) => r.id === ui.run!.id))) { ui.run = null; saveRun(); }
  const views: Record<V.Tab, () => string> = {
    today: () => V.viewToday(data, ui),
    records: () => V.viewRecords(data, ui),
    stats: () => V.viewStats(data, ui, moneyLinks(data)),
    goals: () => V.viewGoals(data, ui, syncText()),
    exercise: () => V.viewExercise(data, ui),
  };
  root.innerHTML = views[ui.tab]();
  ui.celebrate = false;
  ui.liftFlash = null;
  document.querySelectorAll<HTMLElement>('#health-nav [data-htab]').forEach((b) => {
    const on = b.dataset.htab === ui.tab;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  if (ui.tab === 'stats') drawStats();
  if (ui.tab === 'exercise') drawLift();
}

function drawLift() {
  const el = $('hl-chart-lift');
  if (el && ui.liftDetail) liftChart(el, L.e1rmSeries(h(), ui.liftDetail));
}

function drawStats() {
  const data = h();
  const { start, end } = V.statRange(data, ui);
  const pts = A.withTrend(A.weightSeries(data)).filter((p) => p.date >= start && p.date <= end);
  const wEl = $('hl-chart-weight');
  if (wEl) weightChart(wEl, pts, data.profile.goalWeight);
  const eEl = $('hl-chart-ex');
  if (!eEl) return;
  const days = D.range(start, end);
  let bars: Bar[];
  if (days.length > 45) {
    const groups = new Map<string, { s: number; d: number }>();
    for (const d of days) {
      const wk = D.weekStart(d);
      if (!groups.has(wk)) groups.set(wk, { s: 0, d: 0 });
      const c = A.dayCompletion(data, d);
      groups.get(wk)!.s += c.scheduled;
      groups.get(wk)!.d += c.done;
    }
    bars = [...groups].map(([wk, g]) => ({ label: D.short(wk), title: `${D.short(wk)} ~ ${D.short(D.add(wk, 6))}`, rate: g.s ? g.d / g.s : null, done: g.d, scheduled: g.s }));
  } else {
    bars = days.map((d) => {
      const c = A.dayCompletion(data, d);
      return { label: D.short(d), title: D.label(d), rate: c.scheduled ? c.done / c.scheduled : null, ...c };
    });
  }
  completionChart(eEl, bars);
  const vEl = $('hl-chart-liftvol');
  if (vEl) {
    const thisWeek = D.weekStart(D.today());
    volumeChart(vEl, L.weeklyVolume(data, D.today(), 8).map((w) => ({
      label: D.short(w.week), title: `${D.short(w.week)} ~ ${D.short(D.add(w.week, 6))}`, volume: w.volume, sets: w.sets, current: w.week === thisWeek,
    })));
  }
}

/** 잘살자 홈(hubPage.ts)에 건강 기록이 바뀌었다고 알린다 */
export function renderHomeWidget() {
  document.dispatchEvent(new Event('dash:refresh'));
}

/** 잘살자 홈에서: 건강 공간의 한 탭으로 바로 */
export function openHealth(tab: V.Tab) {
  if (!loggedIn) return;
  ui.date = D.today();
  setSpace('health');
  setTab(tab);
}

/** 잘살자 홈에서: 오늘 진행 중인 근력 루틴 (없으면 null) */
export function healthRunInfo(): { name: string; done: number; total: number } | null {
  const run = loadRun();
  if (!run) return null;
  const routine = h().routines.find((x) => x.id === run.id);
  if (!routine) return null;
  const progress = T.routineProgress(routine, h().lifts?.[run.date] || []);
  return { name: routine.name, done: progress.reduce((a, p) => a + p.done, 0), total: T.routineSetCount(routine) };
}

function setTab(tab: V.Tab) {
  ui.tab = tab;
  ui.editingEx = null;
  ui.draftEx = null;
  ui.routineDraft = null;
  render();
  const root = $('health-root');
  if (root) { root.classList.remove('enter'); void root.offsetWidth; root.classList.add('enter'); }
  window.scrollTo({ top: 0 });
}

// ---------- 로그인 연동 ----------
export function onHealthLogin(uid: string) {
  loggedIn = true;
  ui.date = D.today();
  startHealthSession(uid, (reason) => {
    render();
    if (reason === 'sync') toast('다른 기기의 건강 기록을 반영했어요');
  });
  render();
}

/** 홈 화면 바로가기: 물 한 잔 바로 추가 */
export function quickWater() {
  if (!loggedIn) return;
  ui.date = D.today();
  ui.tab = 'today';
  setSpace('health');
  const data = h();
  const goal = data.profile.waterGoal || 8;
  const before = data.water[ui.date] || 0;
  const next = Math.min(40, before + 1);
  data.water[ui.date] = next;
  vibrate(8);
  if (before < goal && next >= goal) commit('오늘 물 목표 달성!', { tone: 'good' });
  else commit(`물 한 잔 추가했어요 (${next}/${goal}잔)`, {
    undo: () => {
      const d = h();
      if (before) d.water[ui.date] = before; else delete d.water[ui.date];
      commit('되돌렸어요');
    },
  });
}

/** 홈 화면 바로가기: 오늘 몸무게 입력으로 이동 */
export function openWeightEntry() {
  if (!loggedIn) return;
  ui.date = D.today();
  ui.tab = 'today';
  setSpace('health');
  requestAnimationFrame(() => {
    const input = document.querySelector<HTMLInputElement>('[data-hform="weight"] input');
    if (!input) return;
    input.scrollIntoView({ block: 'center', behavior: motion() });
    input.focus({ preventScroll: true });
  });
}

/** 허브의 + 기록: 오늘 예정 운동이 있으면 오늘 체크 목록으로, 없으면 운동 탭 맨 위(루틴 또는 세트 기록)로 */
export function openWorkoutEntry() {
  if (!loggedIn) return;
  const scheduled = A.scheduledFor(h(), D.today()).length > 0;
  openHealth(scheduled ? 'today' : 'exercise');
  if (scheduled) requestAnimationFrame(() => $('hl-c-exercise')?.scrollIntoView({ block: 'start', behavior: motion() }));
}

/** 허브나 바로가기에서: 오늘 탭의 한 카드로 (물, 수면 등) */
export function openHealthCard(card: 'weight' | 'sleep' | 'water' | 'exercise') {
  if (!loggedIn) return;
  openHealth('today');
  requestAnimationFrame(() => $(`hl-c-${card}`)?.scrollIntoView({ block: 'start', behavior: motion() }));
}

/** 첫 실행 안내에서: 오늘 체중과 목표 체중을 한 번에 정한다 */
export function setWeightAndGoal(current: number, goal: number) {
  const data = h();
  const tk = D.today();
  data.weights[tk] = current;
  if (data.profile.startWeight == null) { data.profile.startWeight = current; data.profile.startDate = tk; }
  data.profile.goalWeight = goal;
  // 시작 화면 위에 배지 알림이 겹치지 않게, 이 기록으로 받는 배지는 본 것으로 둔다
  const earned = A.badges(data).filter((b) => b.earned).map((b) => b.id);
  data.prefs.seenBadges = [...new Set([...data.prefs.seenBadges, ...earned])];
  if (!commitHealth()) toast('기기 저장 공간이 부족해요.');
  render();
}

export type HealthOp =
  | { kind: 'weight'; date: string; kg: number }
  | { kind: 'water'; date: string; cups: number }
  | { kind: 'sleep'; date: string; hours: number }
  | { kind: 'lift'; date: string; move: string; kg: number; reps: number; sets: number }
  | { kind: 'exercise'; date: string; exId: string; value: number };

/**
 * 한 줄 기록: 체중, 물, 수면, 운동을 한 번에 넣는다 (알림은 부르는 쪽이 한 번에 띄운다).
 * 화면에서 직접 적을 때와 같은 범위로 맞춘다. 되돌리기 함수를 돌려준다. 로그인 전이면 null
 */
export function applyHealthOps(ops: HealthOp[]): (() => void) | null {
  if (!loggedIn) return null;
  const data = h();
  const undo: (() => void)[] = [];
  // 되돌릴 때는 그 사이 동기화로 바뀌었을 수 있는 지금 데이터(h())에 되돌린다
  const keep = (field: 'weights' | 'water' | 'sleep', date: string) => {
    const map = data[field];
    const had = Object.prototype.hasOwnProperty.call(map, date);
    const prev = map[date];
    undo.push(() => { const m = h()[field]; if (had) m[date] = prev; else delete m[date]; });
  };
  for (const op of ops) {
    if (op.kind === 'weight') {
      if (!(op.kg >= 20 && op.kg <= 400)) continue;
      keep('weights', op.date);
      data.weights[op.date] = Math.round(op.kg * 10) / 10;
    } else if (op.kind === 'water') {
      if (!(op.cups > 0)) continue;
      keep('water', op.date);
      data.water[op.date] = Math.max(0, Math.min(40, (data.water[op.date] || 0) + Math.round(op.cups)));
    } else if (op.kind === 'sleep') {
      if (!(op.hours > 0 && op.hours <= 24)) continue;
      if (!data.sleep) data.sleep = {};
      keep('sleep', op.date);
      data.sleep[op.date] = Math.round(op.hours * 2) / 2;
    } else if (op.kind === 'lift') {
      const move = cleanMove(op.move);
      if (!move || !(op.kg >= 0 && op.kg <= LIFT_LIMITS.kg) || !(op.reps >= 1 && op.reps <= LIFT_LIMITS.reps)) continue;
      const list = (data.lifts[op.date] ||= []);
      const ids: string[] = [];
      for (let i = 0; i < Math.max(1, Math.min(20, op.sets)) && list.length < LIFT_LIMITS.setsPerDay; i++) {
        const set: LiftSet = { id: newId(), move, kg: Math.round(op.kg * 100) / 100, reps: Math.round(op.reps) };
        list.push(set);
        ids.push(set.id);
      }
      const date = op.date;
      undo.push(() => {
        const left = (h().lifts[date] || []).filter((s) => !ids.includes(s.id));
        if (left.length) h().lifts[date] = left; else delete h().lifts[date];
      });
    } else if (op.kind === 'exercise') {
      const ex = data.exercises.find((x) => x.id === op.exId);
      if (!ex || !(op.value > 0)) continue;
      const day = (data.logs[op.date] ||= {});
      const prev = day[ex.id] ? { ...day[ex.id] } : null;
      const value = Math.round(((prev?.value ?? 0) + op.value) * 100) / 100;
      day[ex.id] = { value, done: value >= ex.target };
      const date = op.date;
      undo.push(() => {
        const d = (h().logs[date] ||= {});
        if (prev) d[ex.id] = prev; else delete d[ex.id];
        if (!Object.keys(d).length) delete h().logs[date];
      });
    }
  }
  if (!undo.length) return () => undefined;
  commit();
  return () => {
    for (const u of undo.reverse()) u();
    commit();
  };
}

/** 한 줄 기록이 운동 이름을 맞출 때 읽는다 */
export function oneLineHealthContext(): { exercises: { id: string; name: string; unit: string }[]; moves: string[] } {
  const data = h();
  return {
    exercises: data.exercises.filter((e) => !e.archivedOn).map((e) => ({ id: e.id, name: e.name, unit: e.unit })),
    moves: [...new Set([
      ...L.movesFromHistory(data).map((m) => m.name),
      ...data.routines.flatMap((r) => r.items.map((i) => i.move)),
      ...L.COMMON_MOVES,
    ])],
  };
}

export function onHealthLogout() {
  loggedIn = false;
  stopHealthSession();
  resetSpaces();
  renderHomeWidget();
}

// ---------- 운동 기록 ----------
function setExLog(id: string, next: { done: boolean; value?: number } | null) {
  const data = h();
  const before = A.dayCompletion(data, ui.date);
  const log = (data.logs[ui.date] ||= {});
  if (next == null) delete log[id];
  else log[id] = next;
  const after = A.dayCompletion(data, ui.date);
  if (after.scheduled && after.done === after.scheduled && before.done < before.scheduled) {
    ui.celebrate = true;
    vibrate([20, 40, 20]);
    commit('오늘 운동을 모두 끝냈어요', { tone: 'good' });
  } else {
    vibrate();
    commit();
  }
}

const numOf = (v: unknown) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const roundTo = (v: number, step: number) => +v.toFixed((String(step).split('.')[1] || '').length);

// ---------- 휴식 타이머 ----------
let rest: T.RestTimer | null = null;
let restEl: HTMLDivElement | null = null;
let restTick: ReturnType<typeof setInterval> | null = null;
let restMode: 'run' | 'done' | null = null;
let restAlerted = 0; // 이미 알린 타이머의 시작 시각

function startRest(move: string) {
  rest = { move, start: Date.now(), dur: T.restFor(h(), move) };
  restAlerted = 0;
  saveLocal(REST_KEY, rest);
  paintRest();
}

function stopRest() {
  rest = null;
  saveLocal(REST_KEY, null);
  paintRest();
}

/** 휴식 바 그리기. 구조는 상태가 바뀔 때만 다시 만들고, 초마다 숫자와 막대만 바꾼다 */
function paintRest() {
  if (!rest) {
    if (restTick) clearInterval(restTick);
    restTick = null;
    restEl?.remove();
    restEl = null;
    restMode = null;
    document.body.classList.remove('hl-resting');
    return;
  }
  const left = T.restLeft(rest, Date.now());
  if (left < -300) { stopRest(); return; } // 끝나고 5분이 지나면 알아서 닫는다
  if (!restEl) {
    restEl = document.createElement('div');
    restEl.id = 'hl-rest';
    document.body.appendChild(restEl);
  }
  const mode = left > 0 ? 'run' : 'done';
  if (mode !== restMode) {
    restEl.className = `hl-rest ${mode}`;
    restEl.innerHTML = V.restBar(rest, left);
    restMode = mode;
  } else if (mode === 'run') {
    const time = restEl.querySelector('.hl-rest-time');
    if (time) time.textContent = T.fmtClock(left);
    const fill = restEl.querySelector<HTMLElement>('.hl-rest-fill');
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, (1 - left / rest.dur) * 100))}%`;
  }
  if (mode === 'done' && restAlerted !== rest.start) {
    restAlerted = rest.start;
    if (left > -10) vibrate([300, 120, 300]); // 방금 끝났을 때만 진동
  }
  document.body.classList.add('hl-resting');
  if (!restTick) restTick = setInterval(paintRest, 250);
}

/** 받침 있는 말이면 '으로', 없거나 ㄹ 받침이면 '로' */
function ro(word: string) {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  if (c < 0 || c > 11171) return '로';
  const jong = c % 28;
  return jong === 0 || jong === 8 ? '로' : '으로';
}

// ---------- 루틴 ----------
/** 고치는 중인 루틴 폼의 입력값을 초안에 옮긴다 (다시 그려도 지워지지 않게) */
function syncDraft(form: HTMLFormElement | null) {
  const d = ui.routineDraft;
  if (!d || !form) return;
  d.name = (form.elements.namedItem('name') as HTMLInputElement | null)?.value ?? d.name;
  form.querySelectorAll<HTMLElement>('.hl-rt-item').forEach((li, i) => {
    const it = d.items[i];
    if (!it) return;
    const val = (n: string) => li.querySelector<HTMLInputElement>(`[name="${n}"]`)?.value ?? '';
    it.move = val('move');
    const sets = numOf(val('sets')), reps = numOf(val('reps'));
    it.sets = sets == null ? '' : sets;
    it.reps = reps == null ? '' : reps;
  });
}

function focusRoutineField(sel: string) {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLInputElement>(`[data-hform="routine"] ${sel}`);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'nearest', behavior: motion() });
  });
}

function goRunItem(idx: number) {
  const run = V.activeRun(h(), ui);
  if (!run || !ui.run) return;
  ui.run.idx = Math.max(0, Math.min(run.routine.items.length - 1, idx));
  ui.liftMove = run.routine.items[ui.run.idx].move;
  ui.liftDetail = null;
  saveRun();
  render();
  focusLiftForm();
}

// ---------- events ----------
function onClick(e: Event) {
  const target = e.target as HTMLElement;
  const tabBtn = target.closest<HTMLElement>('[data-htab]');
  if (tabBtn) { setTab(tabBtn.dataset.htab as V.Tab); return; }
  const t = target.closest<HTMLElement>('[data-hact]');
  if (!t || t.matches('input, textarea')) return;
  const data = h();
  switch (t.dataset.hact) {
    case 'open-health': setSpace('health'); setTab('today'); break;
    case 'tab': setTab(t.dataset.tab as V.Tab); break;
    case 'pick-day': ui.date = t.dataset.date!; render(); break;
    case 'week': {
      const next = D.add(ui.date, Number(t.dataset.n));
      ui.date = next > D.today() ? D.today() : next;
      render();
      break;
    }
    case 'go-today': ui.date = D.today(); render(); break;
    case 'jump': {
      // 오늘 요약 줄: 그 카드로 이동. 체중을 아직 안 쟀으면 바로 입력할 수 있게 한다
      const to = t.dataset.to || '';
      const card = $(`hl-c-${to}`);
      if (!card) break;
      card.scrollIntoView({ block: 'start', behavior: motion() });
      if (to === 'weight' && data.weights[ui.date] == null) card.querySelector<HTMLInputElement>('input[name="w"]')?.focus({ preventScroll: true });
      break;
    }
    case 'open-day': ui.date = t.dataset.date!; setTab('today'); break;
    case 'more-records': ui.recordLimit += 60; render(); break;
    case 'rec-view': ui.recView = t.dataset.v as 'calendar' | 'list'; render(); break;
    case 'month': ui.month = D.shiftMonth(ui.month, Number(t.dataset.n)); render(); break;
    case 'range': ui.range = t.dataset.v === 'all' ? 'all' : Number(t.dataset.v); render(); break;
    case 'dismiss-onboarding': data.prefs.onboardingDismissed = true; commit(); break;
    case 'w-step': {
      const input = (t as HTMLButtonElement).form!.elements.namedItem('w') as HTMLInputElement;
      const base = numOf(input.value) ?? numOf(input.placeholder) ?? 70;
      input.value = Math.min(400, Math.max(20, base + Number(t.dataset.n))).toFixed(1);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      vibrate(5);
      break;
    }
    case 'del-weight': {
      const date = ui.date;
      undoable(() => { delete data.weights[date]; }, `${D.short(date)} 체중 기록을 삭제했어요`);
      break;
    }
    case 'toggle-ex': {
      const ex = data.exercises.find((x) => x.id === t.dataset.id);
      if (!ex) break;
      const cur = data.logs[ui.date]?.[ex.id] || { done: false };
      setExLog(ex.id, cur.done ? { ...cur, done: false } : { ...cur, done: true, value: cur.value ?? ex.target });
      break;
    }
    case 'ex-step': {
      const ex = data.exercises.find((x) => x.id === t.dataset.id);
      if (!ex) break;
      const cur = data.logs[ui.date]?.[ex.id];
      const step = V.UNIT_STEP[ex.unit] ?? 1;
      const v = Math.max(0, roundTo((cur?.value ?? 0) + step * Number(t.dataset.n), step));
      setExLog(ex.id, { value: v, done: v >= ex.target });
      break;
    }
    case 'water-set':
    case 'water-add': {
      const goal = data.profile.waterGoal || 8;
      const before = data.water[ui.date] || 0;
      const next = Math.max(0, Math.min(40, t.dataset.hact === 'water-set' ? Number(t.dataset.v) : before + Number(t.dataset.n)));
      if (next === 0) delete data.water[ui.date];
      else data.water[ui.date] = next;
      vibrate(8);
      if (before < goal && next >= goal) commit('오늘 물 목표 달성!', { tone: 'good' });
      else if (t.classList.contains('hl-qadd')) {
        // 오늘 요약에서 바로 더한 잔은 카드가 화면 밖이라 되돌리기를 함께 보여 준다
        const date = ui.date;
        commit(`물 한 잔 추가했어요 (${next}/${goal}잔)`, {
          undo: () => {
            const d = h();
            if (before) d.water[date] = before; else delete d.water[date];
            commit('되돌렸어요');
          },
        });
      } else commit();
      break;
    }
    case 'sleep-set':
    case 'sleep-add': {
      const goal = data.profile.sleepGoal || 7;
      if (!data.sleep) data.sleep = {};
      const before = data.sleep[ui.date];
      const base = before ?? (t.dataset.hact === 'sleep-add' ? goal - 0.5 : 0);
      const raw = t.dataset.hact === 'sleep-set' ? Number(t.dataset.v) : base + Number(t.dataset.n);
      const next = Math.max(0, Math.min(16, Math.round(raw * 2) / 2));
      if (t.dataset.hact === 'sleep-set' && before === next) delete data.sleep[ui.date];
      else if (next === 0) delete data.sleep[ui.date];
      else data.sleep[ui.date] = next;
      vibrate(6);
      if ((before == null || before < goal) && (data.sleep[ui.date] ?? 0) >= goal) commit('푹 잤어요', { tone: 'good' });
      else commit();
      break;
    }
    case 'mood': {
      const v = Number(t.dataset.v);
      const j = (data.journal[ui.date] ||= {});
      j.mood = j.mood === v ? null : v;
      if (j.mood == null && !j.note) delete data.journal[ui.date];
      vibrate(6);
      commit();
      break;
    }
    case 'preset': {
      const p = V.PRESETS.find((x) => x.name === t.dataset.name);
      if (!p) break;
      ui.draftEx = { ...p, days: [0, 1, 2, 3, 4, 5, 6] };
      render();
      (document.querySelector('[data-hform="exercise"] [name="target"]') as HTMLInputElement | null)?.focus();
      break;
    }
    case 'days': {
      const sets: Record<string, number[]> = { all: [0, 1, 2, 3, 4, 5, 6], weekday: [1, 2, 3, 4, 5], mwf: [1, 3, 5], weekend: [0, 6] };
      t.closest('form')!.querySelectorAll<HTMLInputElement>('input[name="days"]').forEach((c) => { c.checked = sets[t.dataset.v!].includes(Number(c.value)); });
      break;
    }
    case 'edit-ex':
      ui.editingEx = t.dataset.id!;
      render();
      $('hl-ex-form-card')?.scrollIntoView({ behavior: motion(), block: 'start' });
      break;
    case 'cancel-edit': ui.editingEx = null; render(); break;
    case 'tip-dismiss': V.hideTip(t.dataset.id!); render(); break;
    case 'tip-apply': {
      const [exId, to] = t.dataset.id!.split(':');
      const ex = data.exercises.find((x) => x.id === exId);
      if (!ex || !(Number(to) > 0)) break;
      V.hideTip(t.dataset.id!);
      undoable(() => { ex.target = Number(to); }, `${ex.name} 목표를 ${to}${ex.unit}로 바꿨어요`);
      break;
    }
    case 'del-ex': {
      const ex = data.exercises.find((x) => x.id === t.dataset.id);
      if (!ex) break;
      undoable(() => {
        const hasLogs = Object.values(data.logs).some((l) => l[ex.id]);
        if (hasLogs) ex.archivedOn = D.today();
        else data.exercises = data.exercises.filter((x) => x.id !== ex.id);
        if (ui.editingEx === ex.id) ui.editingEx = null;
      }, `'${ex.name}' 운동을 삭제했어요`);
      break;
    }
    case 'lift-pick':
      ui.liftMove = t.dataset.move || null;
      render();
      focusLiftForm();
      break;
    case 'lift-step': {
      const form = t.closest('form') as HTMLFormElement;
      const f = t.dataset.f === 'reps' ? 'reps' : 'kg';
      const input = form.elements.namedItem(f) as HTMLInputElement;
      const n = Number(t.dataset.n);
      const base = numOf(input.value) ?? 0;
      input.value = f === 'reps'
        ? String(Math.max(1, Math.min(LIFT_LIMITS.reps, Math.round(base + n))))
        : L.fmtKg(Math.max(0, Math.min(LIFT_LIMITS.kg, roundTo(base + n, 0.25))));
      vibrate(5);
      break;
    }
    case 'lift-copy': {
      const move = ui.liftMove;
      if (!move) break;
      const before = L.sessions(data, move).filter((s) => s.date < ui.date);
      const last = before[before.length - 1];
      if (!last) break;
      const date = ui.date;
      const room = LIFT_LIMITS.setsPerDay - (data.lifts[date]?.length || 0);
      if (room <= 0) { toast('하루에 기록할 수 있는 세트가 꽉 찼어요'); break; }
      const copies = last.sets.slice(0, room).map((s) => ({ ...s, id: newId(), move }));
      undoable(() => { (data.lifts[date] ||= []).push(...copies); }, `${D.short(last.date)} 세트 ${copies.length}개를 복사했어요`);
      break;
    }
    case 'lift-del': {
      const date = ui.date;
      const list = data.lifts[date] || [];
      const i = list.findIndex((s) => s.id === t.dataset.id);
      if (i < 0) break;
      const s = list[i];
      undoable(() => {
        list.splice(i, 1);
        if (!list.length) delete data.lifts[date];
      }, `${s.move} ${s.kg > 0 ? `${L.fmtKg(s.kg)}kg × ` : ''}${s.reps}회 세트를 삭제했어요`);
      break;
    }
    case 'lift-detail':
      ui.liftDetail = t.dataset.move || null;
      render();
      $('hl-lift-detail')?.scrollIntoView({ behavior: motion(), block: 'start' });
      break;
    case 'lift-detail-close': ui.liftDetail = null; render(); break;
    case 'rest-skip': stopRest(); break;
    case 'rest-adj': {
      if (!rest) break;
      rest.dur = T.clampRest(rest.dur + Number(t.dataset.n));
      saveLocal(REST_KEY, rest);
      data.liftRest[L.moveKey(rest.move)] = rest.dur;
      if (!commitHealth()) toast('기기 저장 공간이 부족해요.');
      else toast(`다음에도 ${rest.move} 휴식은 ${T.fmtClock(rest.dur)}로 맞출게요`);
      paintRest();
      break;
    }
    case 'rt-template': {
      const tp = T.ROUTINE_TEMPLATES.find((x) => x.key === t.dataset.key);
      if (!tp || data.routines.length >= ROUTINE_LIMITS.routines) break;
      const r = normalizeRoutine({ name: tp.name, items: tp.items });
      if (!r) break;
      undoable(() => { data.routines.push(r); }, `'${r.name}' 루틴을 추가했어요`);
      break;
    }
    case 'rt-new':
      ui.routineDraft = { id: null, name: '', items: [{ move: '', sets: 3, reps: 10 }] };
      render();
      focusRoutineField('[name="name"]');
      break;
    case 'rt-edit': {
      const r = data.routines.find((x) => x.id === t.dataset.id);
      if (!r) break;
      ui.routineDraft = { id: r.id, name: r.name, items: r.items.map((it) => ({ ...it })) };
      render();
      $('hl-routines')?.scrollIntoView({ behavior: motion(), block: 'start' });
      break;
    }
    case 'rt-del': {
      const r = data.routines.find((x) => x.id === t.dataset.id);
      if (!r) break;
      undoable(() => {
        data.routines = data.routines.filter((x) => x.id !== r.id);
        if (ui.run?.id === r.id) { ui.run = null; saveRun(); }
      }, `'${r.name}' 루틴을 삭제했어요`);
      break;
    }
    case 'rt-cancel': ui.routineDraft = null; render(); break;
    case 'rt-add-item': {
      const d = ui.routineDraft;
      if (!d || d.items.length >= ROUTINE_LIMITS.items) break;
      syncDraft(t.closest('form'));
      const last = d.items[d.items.length - 1];
      d.items.push({ move: '', sets: last?.sets || 3, reps: last?.reps || 10 });
      render();
      focusRoutineField('.hl-rt-item:last-child [name="move"]');
      break;
    }
    case 'rt-item': {
      const d = ui.routineDraft;
      if (!d) break;
      syncDraft(t.closest('form'));
      const i = Number(t.dataset.i);
      const op = t.dataset.op;
      if (op === 'del') {
        d.items.splice(i, 1);
        if (!d.items.length) d.items.push({ move: '', sets: 3, reps: 10 });
      } else {
        const j = op === 'up' ? i - 1 : i + 1;
        if (j < 0 || j >= d.items.length) break;
        [d.items[i], d.items[j]] = [d.items[j], d.items[i]];
      }
      render();
      break;
    }
    case 'rt-start': {
      const r = data.routines.find((x) => x.id === t.dataset.id);
      if (!r) break;
      ui.date = D.today();
      const idx = T.nextOpenItem(T.routineProgress(r, data.lifts[ui.date] || []));
      ui.run = { id: r.id, date: ui.date, idx: idx < 0 ? 0 : idx };
      ui.liftMove = r.items[ui.run.idx].move;
      ui.liftDetail = null;
      ui.routineDraft = null;
      saveRun();
      vibrate(10);
      if (ui.tab !== 'exercise') setTab('exercise'); else render();
      toast(`'${r.name}' 시작! 첫 종목은 ${ui.liftMove}예요`);
      focusLiftForm();
      break;
    }
    case 'run-go': goRunItem(Number(t.dataset.i)); break;
    case 'run-next': {
      const run = V.activeRun(data, ui);
      if (!run) break;
      const nx = T.nextOpenItem(run.progress, run.idx + 1);
      if (nx < 0 || nx === run.idx) { toast('남은 종목이 이것뿐이에요'); break; }
      goRunItem(nx);
      break;
    }
    case 'run-end': {
      const run = V.activeRun(data, ui);
      ui.run = null;
      saveRun();
      render();
      if (run) toast(run.done >= run.total ? `'${run.routine.name}' 루틴을 마쳤어요. 수고했어요!` : `'${run.routine.name}' 루틴을 멈췄어요 (${run.done}/${run.total}세트)`, run.done >= run.total ? { tone: 'good' } : {});
      break;
    }
    case 'export': exportData(); break;
    case 'reset':
      void confirmDialog({
        title: '건강 기록을 모두 지울까요?',
        body: '체중, 운동, 물, 수면, 컨디션 기록과 목표가 지워져요. 자금 데이터는 그대로예요.',
        ok: '모두 지우기', danger: true,
      }).then((ok) => { if (ok) undoable(() => { replaceHealth(emptyHealth()); }, '건강 데이터를 모두 삭제했어요'); });
      break;
  }
}

function onInput(e: Event) {
  const input = e.target as HTMLInputElement;
  const form = input.closest<HTMLFormElement>('[data-hform="weight"]');
  if (!form) return;
  const btn = form.querySelector('.save-btn') as HTMLElement;
  const saved = numOf(form.dataset.saved);
  const v = numOf(input.value);
  const same = saved != null && v != null && Math.abs(saved - v) < 0.05;
  form.closest('.hl-weight')?.classList.toggle('saved', same);
  btn.innerHTML = same ? `${V.icon('check')}기록됨` : saved != null ? '수정 저장' : '기록하기';
}

function onChange(e: Event) {
  const t = e.target as HTMLInputElement;
  const data = h();
  if (t.dataset.hact === 'ex-value') {
    const ex = data.exercises.find((x) => x.id === t.dataset.id);
    if (!ex) return;
    const v = numOf(t.value);
    setExLog(ex.id, v == null ? null : { value: Math.max(0, v), done: v >= ex.target });
  } else if (t.dataset.hact === 'note') {
    const note = t.value.trim();
    const j = (data.journal[ui.date] ||= {});
    j.note = note;
    if (!note && j.mood == null) delete data.journal[ui.date];
    commit('메모를 저장했어요');
  } else if (t.dataset.hact === 'move-group') {
    const move = t.dataset.move || '';
    const key = L.moveKey(move);
    if (!key) return;
    const v = t.value;
    if (isMuscleGroup(v)) data.moveGroups[key] = v;
    else delete data.moveGroups[key];
    commit(isMuscleGroup(v) ? `${move} 부위를 ${T.GROUP_LABEL[v]}${ro(T.GROUP_LABEL[v])} 정했어요` : `${move} 부위를 이름으로 짐작해서 셀게요`);
  } else if (t.dataset.hact === 'import') {
    void importData(t.files?.[0]);
    t.value = '';
  }
}

function onSubmit(e: Event) {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('[data-hform]');
  if (!form) return;
  e.preventDefault();
  const fd = new FormData(form);
  const data = h();
  switch (form.dataset.hform) {
    case 'weight': {
      const w = numOf(fd.get('w'));
      if (w == null) return toast('체중을 입력해 주세요');
      if (w < 20 || w > 400) return toast('20~400kg 사이로 입력해 주세요');
      const had = data.weights[ui.date] != null;
      data.weights[ui.date] = Math.round(w * 10) / 10;
      (document.activeElement as HTMLElement | null)?.blur();
      vibrate();
      commit(had ? '체중을 수정했어요' : '체중을 기록했어요');
      break;
    }
    case 'body': {
      const fat = numOf(fd.get('fat')), muscle = numOf(fd.get('muscle')), waist = numOf(fd.get('waist'));
      if (fat != null && (fat < 2 || fat > 70)) return toast('체지방률은 2~70% 사이로 입력해 주세요');
      if (fat == null && muscle == null && waist == null) delete data.body[ui.date];
      else data.body[ui.date] = { fat, muscle, waist };
      commit('체성분을 저장했어요');
      break;
    }
    case 'exercise': {
      const name = String(fd.get('name') || '').trim();
      const target = numOf(fd.get('target'));
      const days = fd.getAll('days').map(Number);
      if (!name) return toast('운동 이름을 입력해 주세요');
      if (!target || target <= 0) return toast('하루 목표량을 입력해 주세요');
      if (!days.length) return toast('요일을 하나 이상 선택해 주세요');
      const patch = { name, target, unit: String(fd.get('unit')), days };
      const editing = data.exercises.find((x) => x.id === ui.editingEx);
      if (editing) Object.assign(editing, patch);
      else data.exercises.push({ id: newId(), ...patch, createdOn: D.today(), archivedOn: null });
      ui.editingEx = null;
      ui.draftEx = null;
      commit(editing ? '운동을 수정했어요' : `'${name}' 운동을 추가했어요`);
      break;
    }
    case 'lift-move': {
      const name = cleanMove(fd.get('move'));
      if (!name) return toast('종목 이름을 입력해 주세요');
      const known = L.movesFromHistory(data).find((m) => L.moveKey(m.name) === L.moveKey(name))
        || L.COMMON_MOVES.map((m) => ({ name: m })).find((m) => L.moveKey(m.name) === L.moveKey(name));
      ui.liftMove = known ? known.name : name;
      render();
      focusLiftForm();
      break;
    }
    case 'lift-set': {
      const move = ui.liftMove;
      if (!move) return;
      const kgV = numOf(fd.get('kg'));
      const reps = numOf(fd.get('reps'));
      if (kgV == null) return toast('무게를 입력해 주세요 (맨몸은 0)');
      if (kgV < 0 || kgV > LIFT_LIMITS.kg) return toast(`무게는 0~${LIFT_LIMITS.kg}kg 사이로 입력해 주세요`);
      if (reps == null || reps < 1 || reps > LIFT_LIMITS.reps || Math.round(reps) !== reps) return toast(`횟수는 1~${LIFT_LIMITS.reps}회 사이 정수로 입력해 주세요`);
      const date = ui.date;
      if ((data.lifts[date]?.length || 0) >= LIFT_LIMITS.setsPerDay) return toast('하루에 기록할 수 있는 세트가 꽉 찼어요');
      const set: LiftSet = { id: newId(), move, kg: Math.round(kgV * 100) / 100, reps };
      const rpe = numOf(fd.get('rpe'));
      if (rpe != null && rpe >= 5 && rpe <= 10) set.rpe = rpe;
      const note = String(fd.get('note') || '').trim().slice(0, LIFT_LIMITS.note);
      if (note) set.note = note;
      const pr = L.checkPR(L.priorSets(data, move, date), set);
      (data.lifts[date] ||= []).push(set);
      // 루틴 진행 중이면 목표 세트를 채웠을 때 다음 종목으로 넘어간다
      let runMsg = '';
      let runDone = false;
      const run = V.activeRun(data, ui);
      if (run && ui.run) {
        const p = run.progress[run.idx];
        if (L.moveKey(p.item.move) === L.moveKey(move) && p.complete) {
          const nx = T.nextOpenItem(run.progress, run.idx + 1);
          if (nx < 0) { runDone = true; runMsg = `'${run.routine.name}' 루틴을 모두 끝냈어요. 수고했어요!`; }
          else {
            ui.run.idx = nx;
            ui.liftMove = run.routine.items[nx].move;
            runMsg = `${p.item.move} 끝! 다음은 ${ui.liftMove}예요`;
          }
          saveRun();
        }
      }
      if (date === D.today() && !runDone) startRest(move);
      if (pr.e1rm || pr.repMax) {
        ui.liftFlash = set.id;
        vibrate([20, 40, 20]);
        const e = L.e1rm(set.kg, set.reps);
        commit(pr.e1rm && e != null
          ? `새 기록이에요! ${move} 추정 1RM ${L.fmtKg(Math.round(e * 10) / 10)}kg`
          : `새 기록이에요! ${move} ${set.reps}회 최고 무게 ${L.fmtKg(set.kg)}kg`, { tone: 'good' });
      } else if (runMsg) {
        vibrate(runDone ? [20, 40, 20] : 12);
        commit(runMsg, runDone ? { tone: 'good' } : {});
      } else {
        vibrate();
        commit();
      }
      focusLiftForm();
      break;
    }
    case 'routine': {
      const d = ui.routineDraft;
      if (!d) return;
      syncDraft(form);
      const name = d.name.replace(/\s+/g, ' ').trim();
      if (!name) return toast('루틴 이름을 입력해 주세요');
      const rows = d.items.filter((it) => cleanMove(it.move));
      if (!rows.length) return toast('종목을 하나 이상 넣어 주세요');
      const bad = rows.find((it) => !(Number(it.sets) >= 1 && Number(it.sets) <= ROUTINE_LIMITS.sets && Number.isInteger(Number(it.sets)))
        || !(Number(it.reps) >= 1 && Number(it.reps) <= LIFT_LIMITS.reps && Number.isInteger(Number(it.reps))));
      if (bad) return toast(`세트는 1~${ROUTINE_LIMITS.sets}, 횟수는 1~${LIFT_LIMITS.reps} 사이 정수로 입력해 주세요`);
      const r = normalizeRoutine({ id: d.id ?? newId(), name, items: rows });
      if (!r) return toast('루틴을 저장하지 못했어요');
      const i = data.routines.findIndex((x) => x.id === d.id);
      if (i >= 0) data.routines[i] = r;
      else if (data.routines.length >= ROUTINE_LIMITS.routines) return toast(`루틴은 ${ROUTINE_LIMITS.routines}개까지 만들 수 있어요`);
      else data.routines.push(r);
      ui.routineDraft = null;
      commit(i >= 0 ? `'${r.name}' 루틴을 수정했어요` : `'${r.name}' 루틴을 만들었어요`);
      break;
    }
    case 'profile': {
      const g = numOf(fd.get('goalWeight')), hgt = numOf(fd.get('height')), s = numOf(fd.get('startWeight'));
      const water = numOf(fd.get('waterGoal')), step = numOf(fd.get('milestoneStep')), sleepG = numOf(fd.get('sleepGoal'));
      if ((g != null && (g < 20 || g > 400)) || (s != null && (s < 20 || s > 400))) return toast('체중은 20~400kg 사이로 입력해 주세요');
      if (hgt != null && (hgt < 100 || hgt > 250)) return toast('키는 100~250cm 사이로 입력해 주세요');
      Object.assign(data.profile, {
        goalWeight: g, height: hgt, startWeight: s,
        startDate: (fd.get('startDate') as string) || null,
        goalDate: (fd.get('goalDate') as string) || null,
        waterGoal: water && water >= 1 ? Math.round(water) : 8,
        sleepGoal: sleepG && sleepG >= 4 && sleepG <= 12 ? Math.round(sleepG * 2) / 2 : 7,
        milestoneStep: step && step >= 0.5 ? step : 2,
      });
      commit('목표를 저장했어요');
      break;
    }
  }
}

/** 세트 저장 버튼이 하단 메뉴와 휴식 바 위로 보이게 (CSS scroll-margin이 그 높이만큼 띄운다) */
function focusLiftForm() {
  requestAnimationFrame(() => {
    const btn = document.querySelector<HTMLElement>('[data-hform="lift-set"] button[type="submit"]');
    btn?.scrollIntoView({ block: 'nearest', behavior: motion() });
  });
}

function exportData() {
  const blob = new Blob([JSON.stringify(h(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `life-manager-health-${D.today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('백업 파일을 저장했어요');
}

async function importData(file?: File) {
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    if (!raw || typeof raw !== 'object' || !('weights' in raw || 'exercises' in raw)) throw new Error('건강 백업 파일이 아니에요.');
    const next = normalizeHealth(raw);
    if (!(await confirmDialog({ title: '백업으로 바꿀까요?', body: '지금 건강 기록이 백업 파일 내용으로 바뀌어요. 바꾼 뒤 잠깐은 되돌릴 수 있어요.', ok: '바꾸기' }))) return;
    undoable(() => { replaceHealth(next); }, '백업을 불러왔어요');
  } catch (err) {
    toast((err as Error).message || '불러오기에 실패했어요');
  }
}

// ---------- init ----------
export function initHealth() {
  registerSpace('health', { page: 'page-health', nav: 'health-nav', enter: () => setTab(ui.tab) });
  ui.run = loadRun();
  rest = T.normalizeRest(loadLocal(REST_KEY), Date.now());
  if (rest && T.restLeft(rest, Date.now()) <= 0) restAlerted = rest.start; // 꺼져 있는 동안 끝난 타이머는 진동하지 않음
  if (!rest) saveLocal(REST_KEY, null);
  paintRest();
  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('#page-health, #health-nav, #hl-rest')) onClick(e);
  });
  const page = $('page-health');
  page?.addEventListener('input', onInput);
  page?.addEventListener('change', onChange);
  page?.addEventListener('submit', onSubmit);
  // 동기화 상태 문구만 바꾼다 (화면 전체를 다시 그리면 입력 중인 목표 폼이 지워진다)
  document.addEventListener('health:sync', () => { const el = $('hl-sync'); if (el) el.textContent = syncText(); });

  let resizeT: ReturnType<typeof setTimeout> | null = null;
  window.addEventListener('resize', () => {
    if (resizeT) clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      if (!document.body.classList.contains('space-health')) return;
      if (ui.tab === 'stats') drawStats();
      if (ui.tab === 'exercise') drawLift();
    }, 150);
  });

  // 자정 넘어 앱으로 돌아오면 '오늘'로 맞춤
  let lastToday = D.today();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') paintRest();
    if (document.visibilityState === 'visible' && D.today() !== lastToday) {
      if (ui.date === lastToday) ui.date = D.today();
      lastToday = D.today();
      render();
    }
  });
}
