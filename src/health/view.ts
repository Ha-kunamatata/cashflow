// 건강 모듈 화면 렌더링 (HTML 문자열)
import type { LinkInsight } from '../insights';
import * as D from './date';
import * as A from './analytics';
import * as Coach from './coach';
import * as L from './lifts';
import * as T from './training';
import * as Today from './today';
import { MUSCLE_GROUPS, ROUTINE_LIMITS, type Exercise, type HealthData, type MuscleGroup, type Routine } from './model';
import { emptyState } from '../emptyState';

export type Tab = 'today' | 'records' | 'stats' | 'goals' | 'exercise';

export interface UIState {
  tab: Tab;
  date: string;
  range: number | 'all';
  editingEx: string | null;
  draftEx: { name: string; target: number; unit: string; days: number[] } | null;
  recordLimit: number;
  recView: 'calendar' | 'list';
  month: string;
  celebrate: boolean;
  liftMove: string | null; // 근력 운동 기록 중인 종목
  liftDetail: string | null; // 기록을 펼쳐 보는 종목
  liftFlash: string | null; // 방금 기록을 깬 세트 id (한 번만 강조)
  run: RoutineRun | null; // 진행 중인 루틴
  routineDraft: RoutineDraft | null; // 만들거나 고치는 중인 루틴
}

export interface RoutineRun { id: string; date: string; idx: number }
export interface RoutineDraft { id: string | null; name: string; items: { move: string; sets: number | ''; reps: number | '' }[] }

export const UNITS = ['회', '분', '세트', 'km', '걸음', '초'];
export const UNIT_STEP: Record<string, number> = { 회: 5, 분: 5, 세트: 1, km: 0.5, 걸음: 1000, 초: 10 };
export const PRESETS = [
  { name: '걷기', target: 30, unit: '분' },
  { name: '스쿼트', target: 50, unit: '회' },
  { name: '푸시업', target: 20, unit: '회' },
  { name: '플랭크', target: 3, unit: '세트' },
  { name: '줄넘기', target: 10, unit: '분' },
  { name: '러닝', target: 3, unit: 'km' },
  { name: '만보 걷기', target: 10000, unit: '걸음' },
  { name: '스트레칭', target: 10, unit: '분' },
];
// 기분 얼굴 (선 아이콘): 입 모양만 다르게
const MOUTH = ['M8.5 16.5c1-1.6 2.2-2.2 3.5-2.2s2.5.6 3.5 2.2', 'M9 16c.9-.8 1.9-1.1 3-1.1s2.1.3 3 1.1', 'M9 15.5h6', 'M9 14.5c.9 1 1.9 1.5 3 1.5s2.1-.5 3-1.5', 'M8.5 13.8c.8 2 2 3 3.5 3s2.7-1 3.5-3z'];
export function moodFace(v: number, cls = '') {
  const i = Math.max(1, Math.min(5, v)) - 1;
  const eyes = i === 0 ? '<path d="M8 9.5l2 1M16 9.5l-2 1"/>' : '<path d="M9 10v.6M15 10v.6"/>';
  return `<svg class="hl-face f${i + 1} ${cls}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/>${eyes}<path d="${MOUTH[i]}"/></svg>`;
}
export const MOODS = [1, 2, 3, 4, 5].map((v) => moodFace(v));
const MOOD_LABEL = ['힘듦', '별로', '보통', '좋음', '최고'];

// ---------- helpers ----------
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
export const kg = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(1));
export const signed = (v: number | null | undefined, digits = 1) => {
  if (v == null || !Number.isFinite(v)) return '—';
  const r = Number(v.toFixed(digits)); // 반올림 후 부호 판단 (−0.0 방지)
  return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${Math.abs(r).toFixed(digits)}`;
};
const pct = (r: number | null | undefined) => (r == null ? '—' : `${Math.round(r * 100)}%`);
const dirCls = (v: number | null | undefined) => (v == null ? '' : v < 0 ? 'down' : v > 0 ? 'up' : '');
const num = (n: number) => n.toLocaleString('ko-KR');

const P: Record<string, string> = {
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  scale: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M7 12a5 5 0 0110 0"/><path d="M12 12l2.2-3"/>',
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  drop: '<path d="M12 2.7s6 6.3 6 11.3a6 6 0 01-12 0c0-5 6-11.3 6-11.3z"/>',
  heart: '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  flame: '<path d="M12 22a7 7 0 007-7c0-4-3-6-4-9-1 2-2 3-3.5 3.5C11 7 10.5 4.5 9 2c-.5 4-4 6.5-4 13a7 7 0 007 7z"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M5 21h14"/>',
  cloud: '<path d="M17.5 19a4.5 4.5 0 100-9h-1.8A7 7 0 104 14.9"/><path d="M12 13v8M8 17l4 4 4-4"/>',
  bulb: '<path d="M9 18h6M10 22h4M12 2a7 7 0 00-4 12.7V17h8v-2.3A7 7 0 0012 2z"/>',
  flag: '<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>',
  medal: '<circle cx="12" cy="15" r="6"/><path d="M8.5 9.5L6 2h4l2 5 2-5h4l-2.5 7.5"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
  up: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  down: '<path d="M3 7l6 6 4-4 8 8M15 17h6v-6"/>',
  alert: '<path d="M12 3L2 20.5h20z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  wallet: '<path d="M3 7a2 2 0 012-2h13v4M3 7v10a2 2 0 002 2h15V9H5a2 2 0 01-2-2zM16 14h.01"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4.5A1.5 1.5 0 013 13.5v-9A1.5 1.5 0 014.5 3h9A1.5 1.5 0 0115 4.5V5"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0zM7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9.5 2.5h5M12 2.5V5"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  up2: '<path d="M6 15l6-6 6 6"/>',
  down2: '<path d="M6 9l6 6 6-6"/>',
  link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
};
export const icon = (name: string, cls = '') => `<svg class="hl-i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;

export const exTarget = (ex: Exercise) => `${num(ex.target)}${ex.unit}`;

function daysText(days: number[]) {
  if (days.length === 7) return '매일';
  const sorted = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (sorted.join() === '1,2,3,4,5') return '평일';
  if (sorted.join() === '6,0') return '주말';
  return sorted.map((d) => D.DOW[d]).join(', ');
}

export function ring(rate: number | null, size = 22, stroke = 3, opts: { label?: string; cls?: string; color?: string } = {}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const full = rate != null && rate >= 1;
  const arc = rate == null || rate <= 0 ? '' :
    `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg" stroke-width="${stroke}" ${opts.color ? `style="stroke:${opts.color}"` : ''}
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(1, rate))}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
  return `<span class="hl-ring ${full && !opts.color ? 'full' : ''} ${rate == null ? 'none' : ''} ${opts.cls || ''}" style="width:${size}px;height:${size}px">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg" stroke-width="${stroke}"/>${arc}
    </svg>${opts.label ? `<span class="ring-label">${opts.label}</span>` : ''}</span>`;
}

/** 오늘 목표 링: 바깥부터 체중, 수면, 물, 운동 (todayRows와 같은 순서) */
export function dailyRings(h: HealthData, date: string, size = 104) {
  const c = A.dayCompletion(h, date);
  const sleep = h.sleep?.[date];
  const rings = [
    { key: 'w', rate: h.weights[date] != null ? 1 : 0 },
    { key: 's', rate: sleep != null ? Math.min(1, sleep / (h.profile.sleepGoal || 7)) : 0 },
    { key: 'd', rate: Math.min(1, (h.water[date] || 0) / (h.profile.waterGoal || 8)) },
    { key: 'e', rate: c.scheduled ? c.done / c.scheduled : null },
  ];
  const stroke = Math.round(size * 0.085);
  const gap = 3;
  const circles = rings.map((rg, i) => {
    const r = size / 2 - stroke / 2 - i * (stroke + gap);
    const C = 2 * Math.PI * r;
    const rate = rg.rate ?? 0;
    return `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="dr-bg dr-${rg.key}${rg.rate == null ? ' rest' : ''}" stroke-width="${stroke}"/>
      ${rate > 0 ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="dr-fg dr-${rg.key}" stroke-width="${stroke}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - Math.min(1, rate))}" transform="rotate(-90 ${size / 2} ${size / 2})"/>` : ''}`;
  }).join('');
  return `<svg class="hl-drings" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">${circles}</svg>`;
}

// ---------- 오늘 ----------
function weekStrip(h: HealthData, ui: UIState) {
  const t = D.today();
  const ws = D.weekStart(ui.date);
  const isToday = ui.date === t;
  const cells = D.range(ws, D.add(ws, 6)).map((d) => {
    const future = d > t;
    const c = A.dayCompletion(h, d);
    const rate = c.scheduled ? c.done / c.scheduled : null;
    const hasW = h.weights[d] != null;
    const desc = [D.label(d), hasW ? `체중 ${kg(h.weights[d])}kg` : '', c.scheduled ? `운동 ${c.done}/${c.scheduled}` : ''].filter(Boolean).join(', ');
    const dw = D.dow(d);
    return `
      <button class="hl-day ${d === ui.date ? 'sel' : ''} ${d === t ? 'is-today' : ''}" data-hact="pick-day" data-date="${d}"
        ${future ? 'disabled' : ''} aria-label="${desc}" aria-pressed="${d === ui.date}">
        <span class="dow ${dw === 0 ? 'sun' : dw === 6 ? 'sat' : ''}">${D.DOW[dw]}</span>
        <span class="dnum">${D.parse(d).getDate()}</span>
        <span class="marks">${future ? '<span class="ring-ph"></span>' : ring(rate, 18, 3)}<span class="wdot ${hasW ? 'on' : ''}"></span></span>
      </button>`;
  }).join('');
  return `
    <section class="hl-card hl-strip">
      <div class="hl-strip-head">
        <button class="hl-icon-btn" data-hact="week" data-n="-7" aria-label="이전 주">${icon('left')}</button>
        <div class="hl-strip-title">
          <strong>${D.full(ui.date)}</strong>
          ${isToday ? '<span class="hl-badge">오늘</span>' : '<button class="hl-badge link" data-hact="go-today">오늘로 이동</button>'}
        </div>
        <button class="hl-icon-btn" data-hact="week" data-n="7" aria-label="다음 주" ${D.add(ws, 7) > t ? 'disabled' : ''}>${icon('right')}</button>
      </div>
      <div class="hl-days">${cells}</div>
    </section>`;
}

function onboarding(h: HealthData) {
  if (h.prefs.onboardingDismissed) return '';
  const steps = [
    { done: h.profile.goalWeight != null, label: '목표 체중 정하기', tab: 'goals' },
    { done: h.exercises.some((e) => !e.archivedOn), label: '매일 할 운동 추가하기', tab: 'exercise' },
    { done: Object.keys(h.weights).length > 0, label: '오늘 체중 기록하기', tab: null },
  ];
  if (steps.every((s) => s.done)) return '';
  return `
    <section class="hl-card hl-onboarding">
      <div class="hl-head">
        <h2>${icon('sparkle')}건강 관리 시작하기</h2>
        <button class="hl-icon-btn ghost sm" data-hact="dismiss-onboarding" aria-label="안내 닫기">${icon('close')}</button>
      </div>
      <ol class="hl-steps">
        ${steps.map((s, i) => `
          <li class="${s.done ? 'done' : ''}">
            <span class="step-no">${s.done ? icon('check') : i + 1}</span>
            ${s.tab && !s.done ? `<button class="hl-link" data-hact="tab" data-tab="${s.tab}">${s.label}</button>` : `<span>${s.label}</span>`}
          </li>`).join('')}
      </ol>
    </section>`;
}

const ROW_KEY: Record<Today.RowKey, string> = { weight: 'w', sleep: 's', water: 'd', exercise: 'e' };

/** 오늘 한눈에: 줄을 누르면 그 카드로, 물은 바로 한 잔 추가 */
function ringsCard(h: HealthData, ui: UIState) {
  const rows = Today.todayRows(h, ui.date);
  const by = Object.fromEntries(rows.map((r) => [r.key, r])) as Record<Today.RowKey, Today.TodayRow>;
  const allDone = by.weight.done && by.water.done && (by.exercise.done || by.exercise.value === '쉬는 날');
  const li = rows.map((r) => `
    <li class="${r.done ? 'done' : ''}">
      <button type="button" class="hl-qrow" data-hact="jump" data-to="${r.key}" aria-label="${r.label} ${r.value}, ${r.key === 'weight' && r.empty ? '기록하러 가기' : '카드로 이동'}">
        <i class="dr-key dr-${ROW_KEY[r.key]}"></i><span class="l">${r.label}</span>
        <b class="${r.empty ? 'empty' : ''}">${r.done && r.key !== 'water' ? icon('check', 'ok') : ''}${r.value}</b>
      </button>
      ${r.key === 'water' ? `<button type="button" class="hl-qadd" data-hact="water-add" data-n="1" aria-label="물 한 잔 추가">${icon('plus')}<span>1잔</span></button>` : ''}
    </li>`).join('');
  return `
    <section class="hl-card hl-rings-card ${allDone ? 'complete' : ''}" aria-label="오늘 요약">
      ${dailyRings(h, ui.date)}
      <ul class="hl-ring-legend">${li}</ul>
    </section>`;
}

function weightCard(h: HealthData, ui: UIState) {
  const date = ui.date;
  const series = A.weightSeries(h);
  const w = h.weights[date];
  const prev = A.prevRecord(series, date);
  const goal = h.profile.goalWeight;
  const change = w != null && prev ? w - prev.w : null;
  const chip = change == null || !prev ? '' : `
    <span class="hl-delta ${dirCls(change)}">
      ${change < 0 ? '▼' : change > 0 ? '▲' : ''} ${Math.abs(change).toFixed(1)}kg
      <span class="sub">${D.diff(prev.date, date) === 1 ? '어제 대비' : `${D.short(prev.date)} 대비`}</span>
    </span>`;
  let hint: string;
  if (w != null && goal != null) hint = Math.abs(w - goal) < 0.05 ? '목표 체중에 도달했어요' : `목표 ${kg(goal)}kg까지 <b>${kg(Math.abs(w - goal))}kg</b>`;
  else if (w != null) hint = '목표 탭에서 목표 체중을 정하면 남은 양을 알려 드려요.';
  else if (prev) hint = `마지막 기록 ${D.short(prev.date)}, ${kg(prev.w)}kg`;
  else hint = '매일 같은 시간(아침 공복 등)에 재면 추세를 보기 좋아요.';

  const b = h.body[date] || {};
  const hasBody = b.fat != null || b.muscle != null || b.waist != null;
  const field = (name: string, lbl: string, unit: string, v: number | null | undefined, step: string) => `
    <label>${lbl}<span class="hl-field"><input name="${name}" type="number" inputmode="decimal" step="${step}" min="0" value="${v ?? ''}" placeholder="—" enterkeyhint="${name === 'waist' ? 'done' : 'next'}"><span class="unit">${unit}</span></span></label>`;

  return `
    <section class="hl-card hl-weight ${w != null ? 'saved' : ''}" id="hl-c-weight">
      <div class="hl-head"><h2>${icon('scale')}체중</h2>${chip}</div>
      <form class="hl-weight-form" data-hform="weight" data-saved="${w ?? ''}">
        <button type="button" class="hl-step" data-hact="w-step" data-n="-0.1" aria-label="0.1kg 빼기">${icon('minus')}</button>
        <label class="hl-w-field">
          <input name="w" type="number" inputmode="decimal" step="0.1" min="20" max="400" enterkeyhint="done"
            value="${w ?? ''}" placeholder="${prev ? kg(prev.w) : '—'}" aria-label="체중 (kg)${prev ? `, 마지막 기록 ${kg(prev.w)}kg` : ''}" autocomplete="off">
          <span class="w-unit">kg</span>
        </label>
        <button type="button" class="hl-step" data-hact="w-step" data-n="0.1" aria-label="0.1kg 더하기">${icon('plus')}</button>
        <button class="hl-btn primary block save-btn" type="submit">${w != null ? `${icon('check')}기록됨` : '기록하기'}</button>
      </form>
      <div class="hl-weight-foot">
        <p class="hl-hint">${hint}</p>
        ${w != null ? `<button class="hl-icon-btn ghost sm" data-hact="del-weight" aria-label="이 날 체중 기록 삭제">${icon('trash')}</button>` : ''}
      </div>
      <details class="hl-body" ${hasBody ? 'open' : ''}>
        <summary>체성분과 둘레 ${hasBody ? '<span class="hl-muted">기록됨</span>' : '<span class="hl-muted">선택</span>'}</summary>
        <form class="hl-body-form" data-hform="body">
          ${field('fat', '체지방률', '%', b.fat, '0.1')}
          ${field('muscle', '골격근량', 'kg', b.muscle, '0.1')}
          ${field('waist', '허리둘레', 'cm', b.waist, '0.5')}
          <button class="hl-btn sm" type="submit">저장</button>
        </form>
      </details>
    </section>`;
}

function exerciseCard(h: HealthData, ui: UIState) {
  const date = ui.date;
  const list = A.scheduledFor(h, date);
  const log = h.logs[date] || {};
  const done = list.filter((e) => log[e.id]?.done).length;
  if (!list.length) {
    const hasAny = h.exercises.some((e) => !e.archivedOn);
    return `
      <section class="hl-card" id="hl-c-exercise">
        <div class="hl-head"><h2>${icon('dumbbell')}운동</h2></div>
        ${emptyState({
          compact: true, icon: icon(hasAny ? 'moon' : 'dumbbell'),
          title: hasAny ? '이 날은 쉬는 날이에요' : '아직 정한 운동이 없어요',
          body: hasAny ? '푹 쉬고 내일 다시 해요.' : '매일 할 운동을 정하고 체크해 보세요.',
          action: `<button class="hl-btn" data-hact="tab" data-tab="exercise">${icon('plus')}${hasAny ? '운동 관리' : '운동 추가하기'}</button>`,
        })}
      </section>`;
  }
  const rate = done / list.length;
  const items = list.map((ex) => {
    const l = log[ex.id] || ({} as { done?: boolean; value?: number });
    return `
      <li class="hl-ex ${l.done ? 'done' : ''}">
        <button class="hl-ex-toggle" data-hact="toggle-ex" data-id="${ex.id}" aria-pressed="${!!l.done}">
          <span class="box">${icon('check')}</span>
          <span class="ex-text"><span class="ex-name">${esc(ex.name)}</span><span class="ex-target">목표 ${esc(exTarget(ex))}</span></span>
        </button>
        <div class="hl-stepper" role="group" aria-label="${esc(ex.name)} 수행량">
          <button type="button" data-hact="ex-step" data-id="${ex.id}" data-n="-1" aria-label="줄이기">${icon('minus')}</button>
          <label class="val"><input type="number" inputmode="decimal" min="0" step="any" data-hact="ex-value" data-id="${ex.id}"
            value="${l.value ?? ''}" placeholder="0" aria-label="${esc(ex.name)} 실제 수행량"><span>${esc(ex.unit)}</span></label>
          <button type="button" data-hact="ex-step" data-id="${ex.id}" data-n="1" aria-label="늘리기">${icon('plus')}</button>
        </div>
      </li>`;
  }).join('');
  return `
    <section class="hl-card hl-ex-card ${rate >= 1 ? 'complete' : ''}" id="hl-c-exercise">
      <div class="hl-head">
        <div><h2>${icon('dumbbell')}운동</h2><p class="sub">${rate >= 1 ? '오늘 운동을 모두 끝냈어요' : `${list.length - done}개 남았어요`}${(() => {
          const hs = A.habitScore(h, date);
          return hs ? ` <span class="hl-habit" title="최근 4주 완료율, 가까운 날일수록 크게 반영">습관 점수 <b>${hs.score}</b></span>` : '';
        })()}</p></div>
        ${ring(rate, 52, 6, { label: `${done}/${list.length}`, cls: ui.celebrate ? 'pop' : '' })}
      </div>
      <ul class="hl-ex-list">${items}</ul>
    </section>`;
}

function waterCard(h: HealthData, ui: UIState) {
  const goal = h.profile.waterGoal || 8;
  const cur = h.water[ui.date] || 0;
  const n = Math.max(goal, cur);
  const cups = Array.from({ length: n }, (_, i) => `
    <button class="hl-cup ${i < cur ? 'on' : ''}" data-hact="water-set" data-v="${i < cur && i === cur - 1 ? i : i + 1}" aria-label="${i + 1}잔">${icon('drop')}</button>`).join('');
  return `
    <section class="hl-card hl-water ${cur >= goal ? 'complete' : ''}" id="hl-c-water">
      <div class="hl-head">
        <div><h2>${icon('drop')}물</h2><p class="sub">${cur >= goal ? '오늘 목표 달성!' : `${goal - cur}잔 더 마시면 목표 달성`}</p></div>
        <div class="hl-water-num"><span><b>${cur}</b>/${goal}잔</span><span class="hl-muted">${+(cur * 0.25).toFixed(2)}L</span></div>
      </div>
      <div class="hl-cups" style="grid-template-columns:repeat(${Math.min(n, 10)},minmax(0,1fr))">${cups}</div>
      <div class="hl-water-actions">
        <button class="hl-btn sm" data-hact="water-add" data-n="-1" ${cur ? '' : 'disabled'}>${icon('minus')}1잔</button>
        <button class="hl-btn sm primary" data-hact="water-add" data-n="1">${icon('plus')}1잔 (250ml)</button>
      </div>
    </section>`;
}

const SLEEP_QUICK = [5, 6, 7, 8, 9];
function sleepCard(h: HealthData, ui: UIState) {
  const v = h.sleep?.[ui.date];
  const goal = h.profile.sleepGoal || 7;
  const week = D.range(D.add(ui.date, -6), ui.date);
  const maxH = Math.max(goal + 2, ...week.map((d) => h.sleep?.[d] || 0));
  const bars = week.map((d) => {
    const x = h.sleep?.[d];
    const hgt = x != null ? Math.max(6, (x / maxH) * 100) : 0;
    return `<div class="hl-sbar${d === ui.date ? ' cur' : ''}${x != null && x >= goal ? ' ok' : ''}" title="${D.label(d)}${x != null ? ` ${A.fmtHours(x)}` : ''}">
      <span class="col"><i style="height:${hgt}%"></i></span><span class="d">${D.DOW[D.dow(d)]}</span></div>`;
  }).join('');
  const status = v == null ? '몇 시간 잤나요?' : v >= goal ? '충분히 잤어요' : `목표보다 ${A.fmtHours(goal - v)} 덜 잤어요`;
  return `
    <section class="hl-card hl-sleep${v != null && v >= goal ? ' complete' : ''}" id="hl-c-sleep">
      <div class="hl-head">
        <div><h2>${icon('moon')}수면</h2><p class="sub">${status}</p></div>
        <div class="hl-sleep-num">
          <button class="hl-step sm" data-hact="sleep-add" data-n="-0.5" aria-label="30분 빼기" ${v ? '' : 'disabled'}>${icon('minus')}</button>
          <span class="v">${v != null ? `<b>${A.fmtHours(v)}</b>` : '<span class="hl-muted">기록 전</span>'}<small>목표 ${goal}시간</small></span>
          <button class="hl-step sm" data-hact="sleep-add" data-n="0.5" aria-label="30분 더하기">${icon('plus')}</button>
        </div>
      </div>
      <div class="hl-sleep-quick">${SLEEP_QUICK.map((q) => `<button class="${v === q ? 'on' : ''}" data-hact="sleep-set" data-v="${q}" aria-pressed="${v === q}">${q}시간</button>`).join('')}</div>
      <div class="hl-sbars" aria-label="최근 7일 수면">${bars}</div>
      ${(() => {
        const sd = A.sleepDebt(h, ui.date);
        if (sd.recorded < 3) return '';
        return `<p class="hl-sleep-debt${sd.debt >= 5 ? ' warn' : ''}">${sd.debt < 0.5
          ? `최근 ${sd.recorded}일 평균 ${A.fmtHours(sd.avg!)}, 수면 빚 없이 잘 자고 있어요`
          : `최근 ${sd.recorded}일 동안 목표보다 <b>${A.fmtHours(sd.debt)}</b> 덜 잤어요${sd.debt >= 5 ? '. 이번 주말에 조금 일찍 자 보세요' : ''}`}</p>`;
      })()}
    </section>`;
}

/** 이번 주 요약: 지난 7일과 그 전 7일 비교 */
function weekSummary(h: HealthData, ui: UIState) {
  const t = D.today();
  if (ui.date !== t) return '';
  const cur = D.range(D.add(t, -6), t);
  const prev = D.range(D.add(t, -13), D.add(t, -7));
  const avgOf = (xs: (number | undefined)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const series = A.withTrend(A.weightSeries(h));
  const trendAt = (d: string) => { let last: number | null = null; for (const p of series) { if (p.date > d) break; last = p.trend as number; } return last; };
  const wNow = trendAt(t), wPrev = trendAt(D.add(t, -7));
  const comp = A.completionRate(h, cur[0], t), compP = A.completionRate(h, prev[0], prev[6]);
  const water = avgOf(cur.map((d) => h.water[d])), waterP = avgOf(prev.map((d) => h.water[d]));
  const sleep = avgOf(cur.map((d) => h.sleep?.[d])), sleepP = avgOf(prev.map((d) => h.sleep?.[d]));
  const any = wNow != null || comp.scheduled > 0 || water != null || sleep != null;
  const recorded = cur.filter((d) => h.weights[d] != null || h.water[d] != null || h.sleep?.[d] != null || Object.keys(h.logs[d] || {}).length).length;
  if (!any || recorded < 2) return '';
  const delta = (a: number | null, b: number | null, digits: number, unit: string, goodDown = false) => {
    if (a == null || b == null) return '<span class="hl-muted">지난주 기록 없음</span>';
    const d = a - b;
    if (Math.abs(d) < 10 ** -digits / 2) return '<span class="hl-muted">지난주와 같아요</span>';
    const good = goodDown ? d < 0 : d > 0;
    return `<span class="${good ? 'good' : 'bad'}">지난주보다 ${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(digits)}${unit}</span>`;
  };
  const tiles = [
    { label: '체중 추세', val: wNow != null ? `${kg(wNow)}<small>kg</small>` : '—', d: delta(wNow, wPrev, 1, 'kg', (h.profile.goalWeight ?? Infinity) < (wNow ?? 0)) },
    { label: '운동 달성', val: comp.scheduled ? pct(comp.rate) : '—', d: comp.scheduled && compP.scheduled ? delta(comp.rate! * 100, compP.rate! * 100, 0, '%p') : '<span class="hl-muted">예정 없음</span>' },
    { label: '물', val: water != null ? `${water.toFixed(1)}<small>잔</small>` : '—', d: delta(water, waterP, 1, '잔') },
    { label: '수면', val: sleep != null ? `${sleep.toFixed(1)}<small>시간</small>` : '—', d: delta(sleep, sleepP, 1, '시간') },
  ];
  return `
    <section class="hl-card hl-week">
      <div class="hl-head"><h2>${icon('chart')}최근 7일</h2><span class="hl-muted">${recorded}일 기록</span></div>
      <div class="hl-week-grid">${tiles.map((x) => `<div><span class="l">${x.label}</span><b>${x.val}</b><span class="d">${x.d}</span></div>`).join('')}</div>
    </section>`;
}

function journalCard(h: HealthData, ui: UIState) {
  const j = h.journal[ui.date] || {};
  const moods = MOODS.map((m, i) => `
    <button class="hl-mood ${j.mood === i + 1 ? 'on' : ''}" data-hact="mood" data-v="${i + 1}" aria-label="${MOOD_LABEL[i]}" aria-pressed="${j.mood === i + 1}">
      <span class="emo">${m}</span><span class="lbl">${MOOD_LABEL[i]}</span>
    </button>`).join('');
  return `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('heart')}오늘 컨디션</h2></div>
      <div class="hl-moods">${moods}</div>
      <textarea class="hl-note" data-hact="note" rows="2" maxlength="500" placeholder="식단, 기분 등 짧게 메모해 보세요">${esc(j.note || '')}</textarea>
    </section>`;
}

export function viewToday(h: HealthData, ui: UIState) {
  // 아침에 남기는 것(체중, 수면, 컨디션)을 위로, 돌아보는 요약은 맨 아래로. 시작 안내는 첫 체중 기록 바로 아래
  return weekStrip(h, ui) + ringsCard(h, ui) + weightCard(h, ui) + onboarding(h) + sleepCard(h, ui) + journalCard(h, ui)
    + exerciseCard(h, ui) + liftTodayCard(h, ui) + waterCard(h, ui) + (ui.date === D.today() ? tipsCard(h) : '') + weekSummary(h, ui);
}

// ---------- 운동 목표 조정 제안 ----------
const TIP_KEY = 'hl_tips_hidden';
export function hiddenTips(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(TIP_KEY) || '[]')); } catch { return new Set(); }
}
export function hideTip(id: string) {
  try {
    const s = hiddenTips(); s.add(id);
    localStorage.setItem(TIP_KEY, JSON.stringify([...s].slice(-50)));
  } catch { /* 저장 못 해도 이번 화면에서만 숨긴다 */ }
}

function tipsCard(h: HealthData) {
  const hidden = hiddenTips();
  const tips = Coach.targetTips(h).filter((t) => !hidden.has(t.id));
  if (!tips.length) return '';
  return `<section class="hl-card hl-tips">
    <h2>${icon('bulb')}목표 조정 제안</h2>
    <ul>${tips.map((t) => `<li class="${t.kind}">
      <div class="tx"><b>${esc(t.name)} ${num(t.from)} → ${num(t.to)}${esc(t.unit)}</b><span>${esc(t.reason)}</span></div>
      <div class="acts">
        <button class="hl-btn sm" data-hact="tip-dismiss" data-id="${esc(t.id)}">괜찮아요</button>
        <button class="hl-btn sm primary" data-hact="tip-apply" data-id="${esc(t.id)}">${t.kind === 'up' ? '올리기' : '낮추기'}</button>
      </div></li>`).join('')}</ul>
  </section>`;
}

// ---------- 나의 패턴 ----------
function patternsCard(h: HealthData) {
  const ps = Coach.patterns(h).slice(0, 4);
  if (!ps.length) return '';
  return `<section class="hl-card hl-insights hl-patterns"><h2>${icon('link')}나의 패턴</h2>
    <ul>${ps.map((p) => `<li class="${p.tone || ''}"><span class="ic">${icon(p.icon)}</span><span><b>${esc(p.title)}</b>${esc(p.text)}<em class="hl-conf">${p.strength === '뚜렷' ? '차이가 뚜렷해요' : '그런 경향이 있어요'}, ${esc(p.range)}, ${p.n}일 기록</em></span></li>`).join('')}</ul>
    <p class="hl-hint">최근 90일 기록에서 두 묶음을 비교하고, 무작위로 섞어도 나올 만한 차이는 뺐어요. 여러 번 비교하면 우연히 걸리는 것도 생겨서 비교 횟수만큼 더 엄격하게 봤어요. 범위는 80% 확률로 실제 차이가 들어가는 구간이에요. 함께 나타난다는 뜻이지 원인이라는 뜻은 아니에요.</p></section>`;
}

// ---------- 기록 ----------
function recordCalendar(h: HealthData, ui: UIState) {
  const t = D.today();
  const { first, last } = D.monthBounds(ui.month);
  const start = D.weekStart(first), end = D.add(D.weekStart(last), 6);
  const series = A.weightSeries(h);
  const lifts = T.liftDaySummaries(h);
  const head = [1, 2, 3, 4, 5, 6, 0].map((d) => `<span class="cal-dow ${d === 0 ? 'sun' : d === 6 ? 'sat' : ''}">${D.DOW[d]}</span>`).join('');
  const cells = D.range(start, end).map((d) => {
    if (d < first || d > last) return '<span class="cal-cell out" aria-hidden="true"></span>';
    const future = d > t;
    const w = h.weights[d];
    const c = A.dayCompletion(h, d);
    const rate = c.scheduled && !future ? c.done / c.scheduled : null;
    const level = rate == null ? '' : rate >= 1 ? 'l4' : rate >= 0.67 ? 'l3' : rate >= 0.34 ? 'l2' : rate > 0 ? 'l1' : 'l0';
    const mood = h.journal[d]?.mood;
    const ls = lifts.get(d);
    const desc = [D.label(d), w != null ? `${kg(w)}kg` : '', c.scheduled && !future ? `운동 ${c.done}/${c.scheduled}` : '',
      ls ? `근력 ${ls.sets}세트${ls.volume > 0 ? `, 볼륨 ${vol(ls.volume)}kg` : ''}${ls.prs ? ', 최고 기록' : ''}` : ''].filter(Boolean).join(', ');
    return `
      <button class="cal-cell ${level} ${d === t ? 'is-today' : ''}" data-hact="open-day" data-date="${d}" ${future ? 'disabled' : ''} aria-label="${desc}">
        <span class="cal-num">${D.parse(d).getDate()}${mood ? `<i class="cal-mood">${MOODS[mood - 1]}</i>` : ''}</span>
        <span class="cal-w">${w != null ? kg(w) : ''}</span>
        ${ls ? `<span class="cal-lift ${ls.prs ? 'pr' : ''}">${icon(ls.prs ? 'trophy' : 'dumbbell')}${ls.sets}</span>` : ''}
      </button>`;
  }).join('');
  const monthW = series.filter((p) => p.date >= first && p.date <= last);
  const comp = A.completionRate(h, first, last < t ? last : t);
  const mChange = monthW.length >= 2 ? monthW[monthW.length - 1].w - monthW[0].w : null;
  const avgW = monthW.length ? monthW.reduce((a, p) => a + p.w, 0) / monthW.length : null;
  const wDays = D.range(first, last < t ? last : t).filter((d) => h.water[d] != null);
  const waterAvg = wDays.length ? wDays.reduce((a, d) => a + h.water[d], 0) / wDays.length : null;
  const [y, m] = ui.month.split('-').map(Number);
  return `
    <section class="hl-card">
      <div class="hl-strip-head">
        <button class="hl-icon-btn" data-hact="month" data-n="-1" aria-label="이전 달">${icon('left')}</button>
        <div class="hl-strip-title"><strong>${y}년 ${m}월</strong></div>
        <button class="hl-icon-btn" data-hact="month" data-n="1" aria-label="다음 달" ${ui.month >= t.slice(0, 7) ? 'disabled' : ''}>${icon('right')}</button>
      </div>
      <div class="hl-cal">${head}${cells}</div>
      <div class="hl-cal-legend"><span>운동 달성</span><span class="sw l0"></span><span class="sw l1"></span><span class="sw l2"></span><span class="sw l3"></span><span class="sw l4"></span><span>100%</span></div>
      ${lifts.size ? `<div class="hl-cal-legend lift"><span class="cal-lift">${icon('dumbbell')}12</span><span>근력 세트 수</span><span class="cal-lift pr">${icon('trophy')}</span><span>최고 기록</span></div>` : ''}
    </section>
    ${monthLiftCard(lifts, first, last < t ? last : t)}
    <section class="hl-tiles">
      ${tile('기록한 날', `${monthW.length}<small>일</small>`)}
      ${tile('월 변화', mChange != null ? `${signed(mChange)}<small>kg</small>` : '—', `평균 ${kg(avgW)}kg`, dirCls(mChange))}
      ${tile('운동 달성률', pct(comp.rate), comp.scheduled ? `${comp.done}/${comp.scheduled}` : '예정 없음')}
      ${tile('평균 물', waterAvg != null ? `${waterAvg.toFixed(1)}<small>잔</small>` : '—', waterAvg != null ? `약 ${(waterAvg * 0.25).toFixed(1)}L/일` : '기록 없음')}
    </section>`;
}

function recordList(h: HealthData, ui: UIState) {
  const series = A.weightSeries(h);
  const dates = new Set([
    ...Object.keys(h.weights),
    ...Object.keys(h.logs).filter((d) => Object.values(h.logs[d]).some((l) => l.done)),
    ...Object.keys(h.water).filter((d) => h.water[d] > 0),
    ...Object.keys(h.journal),
    ...Object.keys(h.sleep || {}),
    ...Object.keys(h.lifts || {}),
  ]);
  const sorted = [...dates].filter((d) => d <= D.today()).sort().reverse();
  if (!sorted.length) {
    return `<section class="hl-card">${emptyState({ icon: icon('calendar'), title: '아직 기록이 없어요', body: '오늘 탭에서 체중을 기록해 보세요.', action: '<button class="hl-btn primary" data-hact="tab" data-tab="today">기록하러 가기</button>' })}</section>`;
  }
  const lifts = T.liftDaySummaries(h);
  const rows = sorted.slice(0, ui.recordLimit).map((date) => {
    const ls = lifts.get(date);
    const w = h.weights[date];
    const prev = A.prevRecord(series, date);
    const c = A.dayCompletion(h, date);
    const change = w != null && prev ? w - prev.w : null;
    const mood = h.journal[date]?.mood;
    return `
      <li><button class="hl-rec" data-hact="open-day" data-date="${date}">
        <span class="d">${D.label(date)}${mood ? ` <i>${MOODS[mood - 1]}</i>` : ''}${h.sleep?.[date] != null ? `<small class="sl">${icon('moon')}${h.sleep[date]}h</small>` : ''}${ls ? liftLine(ls) : ''}</span>
        <span class="w">${w != null ? `${kg(w)}<small>kg</small>` : '<span class="hl-muted">—</span>'}</span>
        <span class="ch ${dirCls(change)}">${change != null ? signed(change) : ''}</span>
        <span class="ex">${c.scheduled ? ring(c.done / c.scheduled, 20, 3) + `<span>${c.done}/${c.scheduled}</span>` : ''}</span>
      </button></li>`;
  }).join('');
  return `
    <section class="hl-card">
      <div class="hl-head"><h2>전체 기록</h2><span class="hl-muted">${sorted.length}일</span></div>
      <ul class="hl-rec-list">${rows}</ul>
      ${sorted.length > ui.recordLimit ? '<button class="hl-btn block" data-hact="more-records">더 보기</button>' : ''}
    </section>`;
}

/** 기록 목록의 근력 운동 한 줄 */
const liftLine = (ls: T.DaySummary) =>
  `<small class="lf">${icon('dumbbell')}${ls.sets}세트${ls.volume > 0 ? `, ${vol(ls.volume)}kg` : ''}${ls.prs ? `<span class="hl-pr">${icon('trophy')}기록 ${ls.prs}</span>` : ''}</small>`;

/** 달력 아래: 이번 달 근력 운동한 날 */
function monthLiftCard(lifts: Map<string, T.DaySummary>, first: string, last: string) {
  const days = [...lifts].filter(([d]) => d >= first && d <= last).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  if (!days.length) return '';
  const sets = days.reduce((a, [, x]) => a + x.sets, 0);
  const volume = days.reduce((a, [, x]) => a + x.volume, 0);
  const prs = days.reduce((a, [, x]) => a + x.prs, 0);
  const rows = days.map(([d, x]) => `<li><button type="button" class="hl-lday" data-hact="open-day" data-date="${d}">
    <span class="d">${D.label(d)}</span>
    <span class="s"><b>${x.sets}</b>세트${x.volume > 0 ? `, ${vol(x.volume)}kg` : ''} <span class="hl-muted">${x.moves}종목</span></span>
    ${x.prs ? `<span class="hl-pr">${icon('trophy')}기록 ${x.prs}</span>` : '<span></span>'}
  </button></li>`).join('');
  return `<section class="hl-card hl-month-lift">
    <div class="hl-head"><div><h2>${icon('dumbbell')}${D.parse(first).getMonth() + 1}월 근력 운동</h2><p class="sub">${days.length}일, ${sets}세트${volume > 0 ? `, 볼륨 ${vol(volume)}kg` : ''}${prs ? `, 최고 기록 ${prs}번` : ''}</p></div></div>
    <ul class="hl-lday-list">${rows}</ul>
  </section>`;
}

export function viewRecords(h: HealthData, ui: UIState) {
  const seg = [['calendar', '달력'], ['list', '목록']]
    .map(([v, l]) => `<button class="hl-seg-btn ${ui.recView === v ? 'on' : ''}" data-hact="rec-view" data-v="${v}" aria-pressed="${ui.recView === v}">${l}</button>`).join('');
  return `<div class="hl-seg" role="group" aria-label="보기 방식">${seg}</div>` + (ui.recView === 'calendar' ? recordCalendar(h, ui) : recordList(h, ui));
}

// ---------- 통계 ----------
const tile = (label: string, value: string, sub = '', cls = '') =>
  `<div class="hl-tile ${cls}"><span class="t-label">${label}</span><span class="t-value">${value}</span>${sub ? `<span class="t-sub">${sub}</span>` : ''}</div>`;

export function statRange(h: HealthData, ui: UIState) {
  const end = D.today();
  if (ui.range === 'all') {
    const firsts = [A.weightSeries(h)[0]?.date, ...h.exercises.map((e) => e.createdOn)].filter(Boolean).sort() as string[];
    return { start: firsts[0] && firsts[0] < end ? firsts[0] : D.add(end, -6), end };
  }
  return { start: D.add(end, -(ui.range - 1)), end };
}

function heatmap(h: HealthData) {
  const t = D.today();
  const start = D.weekStart(D.add(t, -7 * 15));
  const days = D.range(start, D.add(D.weekStart(t), 6));
  // 한 그리드에 열(주) 단위로 채운다: 열마다 [월 라벨 + 7일]
  const items: string[] = ['<span></span>', ...['월', '', '수', '', '금', '', '일'].map((x) => `<span class="hm-d">${x}</span>`)];
  const weeks = days.length / 7;
  for (let i = 0; i < days.length; i += 7) {
    const wk = days.slice(i, i + 7);
    const firstOfMonth = wk.find((d) => d.endsWith('-01')) || (i === 0 ? wk[0] : null);
    items.push(`<span class="hm-m">${firstOfMonth ? `${D.parse(firstOfMonth).getMonth() + 1}월` : ''}</span>`);
    for (const d of wk) {
      if (d > t) { items.push('<span class="hm-cell future"></span>'); continue; }
      const c = A.dayCompletion(h, d);
      const rate = c.scheduled ? c.done / c.scheduled : null;
      const level = rate == null ? 'na' : rate >= 1 ? 'l4' : rate >= 0.67 ? 'l3' : rate >= 0.34 ? 'l2' : rate > 0 ? 'l1' : 'l0';
      items.push(`<span class="hm-cell ${level}" title="${D.label(d)}${rate != null ? ` ${c.done}/${c.scheduled}` : ', 예정 없음'}"></span>`);
    }
  }
  return `<div class="hl-heatmap" style="grid-template-columns:18px repeat(${weeks},minmax(0,1fr))" role="img" aria-label="최근 16주 운동 달성 히트맵">${items.join('')}</div>`;
}

/** BMI 눈금 (대한비만학회 기준: 18.5, 23, 25, 30) */
function bmiCard(v: number, cat: string) {
  const lo = 15, hi = 35;
  const pos = Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
  const seg = (a: number, b: number, cls: string, label: string) => `<span class="${cls}" style="left:${((a - lo) / (hi - lo)) * 100}%;width:${((b - a) / (hi - lo)) * 100}%"><em>${label}</em></span>`;
  return `
    <section class="hl-card hl-bmi">
      <div class="hl-head"><h2>BMI</h2><span class="hl-bmi-val"><b>${v.toFixed(1)}</b>${esc(cat)}</span></div>
      <div class="hl-bmi-bar">
        ${seg(lo, 18.5, 'z1', '저체중')}${seg(18.5, 23, 'z2', '정상')}${seg(23, 25, 'z3', '전단계')}${seg(25, 30, 'z4', '비만')}${seg(30, hi, 'z5', '고도')}
        <i style="left:${pos}%"></i>
      </div>
      <div class="hl-bmi-ticks"><span style="left:${((18.5 - lo) / (hi - lo)) * 100}%">18.5</span><span style="left:${((23 - lo) / (hi - lo)) * 100}%">23</span><span style="left:${((25 - lo) / (hi - lo)) * 100}%">25</span><span style="left:${((30 - lo) / (hi - lo)) * 100}%">30</span></div>
    </section>`;
}

export function viewStats(h: HealthData, ui: UIState, link: LinkInsight[] = []) {
  const series = A.weightSeries(h);
  const trendS = A.withTrend(series);
  const { start, end } = statRange(h, ui);
  const inRange = trendS.filter((p) => p.date >= start && p.date <= end);
  const ws = inRange.map((p) => p.w);
  const latest = trendS[trendS.length - 1];
  const change = inRange.length >= 2 ? (inRange[inRange.length - 1].trend as number) - (inRange[0].trend as number) : null;
  const avgW = ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : null;
  const b = A.bmi(latest?.w, h.profile.height);
  const comp = A.completionRate(h, start, end);
  const per = A.perExercise(h, start, end);
  const weeks = A.weekly(h, series, start, end);
  const ins = A.insights(h);
  const bodyDates = Object.keys(h.body).filter((d) => h.body[d]?.fat != null).sort();
  const fatNow = bodyDates.length ? h.body[bodyDates[bodyDates.length - 1]].fat : null;
  const fatFirst = bodyDates.length ? h.body[bodyDates[0]].fat : null;
  const seg = ([[7, '7일'], [30, '30일'], [90, '90일'], ['all', '전체']] as [number | 'all', string][])
    .map(([v, l]) => `<button class="hl-seg-btn ${ui.range === v ? 'on' : ''}" data-hact="range" data-v="${v}" aria-pressed="${ui.range === v}">${l}</button>`).join('');

  if (!series.length && !h.exercises.length && !Object.keys(h.lifts || {}).length) {
    return `<div class="hl-seg">${seg}</div><section class="hl-card">${emptyState({ icon: icon('chart'), title: '아직 볼 통계가 없어요', body: '체중이나 운동을 기록하면 통계와 인사이트를 보여 드려요.', action: '<button class="hl-btn primary" data-hact="tab" data-tab="today">기록하러 가기</button>' })}</section>`;
  }

  const perRows = per.map((r) => `
    <li>
      <div class="m-head"><span class="m-name">${esc(r.ex.name)}${r.ex.archivedOn ? ' <span class="hl-muted">(삭제됨)</span>' : ''}</span><span class="num"><b>${pct(r.rate)}</b> <span class="hl-muted">${r.done}/${r.scheduled}일</span></span></div>
      <div class="hl-meter"><span style="width:${(r.rate ?? 0) * 100}%"></span></div>
      <span class="t-sub">누적 ${num(+r.total.toFixed(1))}${esc(r.ex.unit)}</span>
    </li>`).join('');
  const weekRows = weeks.map((r) => `
    <tr><td>${D.short(r.week)} ~ ${D.short(D.add(r.week, 6))}</td>
      <td class="num">${r.avg != null ? kg(r.avg) : '<span class="hl-muted">—</span>'}</td>
      <td class="num ${dirCls(r.change)}">${r.change != null ? signed(r.change) : ''}</td>
      <td class="num">${pct(r.rate)}</td>
      <td class="num">${r.waterAvg ? r.waterAvg.toFixed(1) : '—'}</td>
      <td class="num">${r.sleepAvg != null ? r.sleepAvg.toFixed(1) : '—'}</td></tr>`).join('');

  return `
    <div class="hl-seg" role="group" aria-label="기간">${seg}</div>
    <section class="hl-card">
      <div class="hl-head wrap"><h2>체중 추이</h2>
        <div class="hl-legend"><span><i class="hl-key s1"></i>측정</span><span><i class="hl-key s2"></i>추세</span>${h.profile.goalWeight != null ? '<span><i class="hl-key goal"></i>목표</span>' : ''}</div></div>
      <div class="hl-chart" id="hl-chart-weight"></div>
      <p class="hl-hint">추세선은 하루하루의 수분과 식사 변동을 걸러낸 값이에요. 매일 숫자보다 추세를 보세요.</p>
    </section>
    <section class="hl-tiles">
      ${tile('추세 체중', latest ? `${kg(latest.trend)}<small>kg</small>` : '—', latest ? `${latest.date === D.today() ? '오늘' : D.short(latest.date)} 측정 ${kg(latest.w)}kg` : '기록 없음')}
      ${tile('기간 변화', change != null ? `${signed(change)}<small>kg</small>` : '—', change != null ? '추세 체중 기준' : '기록 2개 이상 필요', dirCls(change))}
      ${tile('평균 체중', avgW != null ? `${kg(avgW)}<small>kg</small>` : '—', ws.length ? `최저 ${kg(Math.min(...ws))}, 최고 ${kg(Math.max(...ws))}` : '')}
      ${tile('BMI', b ? b.v.toFixed(1) : '—', b ? b.cat : '목표 탭에서 키 입력')}
      ${tile('운동 달성률', pct(comp.rate), comp.scheduled ? `${comp.done}/${comp.scheduled}회 완료` : '예정된 운동 없음')}
      ${tile(`${icon('flame', 'flame')}연속 기록`, `${A.weighStreak(h)}<small>일</small>`, `운동 연속 ${A.exerciseStreak(h)}일`, A.weighStreak(h) >= 3 ? 'hot' : '')}
      ${(() => { const sl = D.range(start, end).map((d) => h.sleep?.[d]).filter((x): x is number => x != null); return sl.length ? tile('평균 수면', `${(sl.reduce((a, c) => a + c, 0) / sl.length).toFixed(1)}<small>시간</small>`, `${sl.length}일 기록`) : ''; })()}
      ${fatNow != null ? tile('체지방률', `${fatNow}<small>%</small>`, bodyDates.length > 1 && fatFirst != null ? `처음 대비 ${signed(fatNow - fatFirst)}%p` : '') : ''}
    </section>
    ${ins.length ? `<section class="hl-card hl-insights"><h2>${icon('bulb')}인사이트</h2><ul>${ins.map((i) => `<li class="${i.tone || ''}"><span class="ic">${icon(i.icon)}</span><span>${esc(i.text)}</span></li>`).join('')}</ul></section>` : ''}
    ${patternsCard(h)}
    ${link.length ? `<section class="hl-card hl-insights hl-moneylink"><h2>${icon('link')}돈과 건강</h2><ul>${link.map((i) => `<li class="${i.tone || ''}"><span class="ic">${icon(i.icon)}</span><span><b>${esc(i.title)}</b>${esc(i.text)}</span></li>`).join('')}</ul><p class="hl-hint">가계부 기록과 운동, 체중 기록을 함께 보고 계산했어요. 이 화면에만 보이고 가계 공유 상대에게는 보이지 않아요.</p></section>` : ''}
    ${b ? bmiCard(b.v, b.cat) : ''}
    <section class="hl-card">
      <div class="hl-head"><h2>운동 달성률</h2><span class="hl-muted">${D.diff(start, end) > 45 ? '주별' : '일별'}</span></div>
      <div class="hl-chart" id="hl-chart-ex"></div>
    </section>
    ${h.exercises.length ? `<section class="hl-card"><div class="hl-head"><h2>운동 히트맵</h2><span class="hl-muted">최근 16주</span></div>${heatmap(h)}
      <div class="hl-cal-legend"><span>적음</span><span class="sw l0"></span><span class="sw l1"></span><span class="sw l2"></span><span class="sw l3"></span><span class="sw l4"></span><span>모두 완료</span></div></section>` : ''}
    ${liftStatsCard(h)}
    ${per.length ? `<section class="hl-card"><h2>운동별 달성률</h2><ul class="hl-meters">${perRows}</ul></section>` : ''}
    <section class="hl-card">
      <h2>주간 분석</h2>
      <div class="hl-table-wrap"><table class="hl-table">
        <thead><tr><th>주</th><th class="num">평균(kg)</th><th class="num">전주 대비</th><th class="num">운동</th><th class="num">물(잔)</th><th class="num">수면</th></tr></thead>
        <tbody>${weekRows}</tbody></table></div>
    </section>`;
}

// ---------- 목표 ----------
export function viewGoals(h: HealthData, ui: UIState, syncText: string) {
  void ui;
  const p = h.profile;
  const series = A.weightSeries(h);
  const latest = series[series.length - 1];
  const sp = A.startPoint(h, series);
  const prog = A.goalProgress(h, series);
  const proj = A.projection(series, p.goalWeight);
  const b = A.bmi(latest?.w, p.height);
  const ms = A.milestones(h, series);
  const bd = A.badges(h);

  const facts: [string, string][] = [];
  if (b) facts.push(['BMI', `${b.v.toFixed(1)} <span class="hl-muted">${b.cat}</span>`]);
  if (p.goalWeight != null && p.goalDate && latest) {
    const left = D.diff(D.today(), p.goalDate);
    if (left > 0) {
      facts.push(['목표일까지', `${left}일 <span class="hl-muted">${D.full(p.goalDate)}</span>`]);
      facts.push(['필요한 속도', `주 ${signed(((p.goalWeight - latest.w) / left) * 7, 2)}kg`]);
    } else if (left === 0) facts.push(['목표일', '오늘이에요']);
    else facts.push(['목표일', `${-left}일 지남 <span class="hl-muted">새 목표일을 정해 보세요</span>`]);
  }
  const gc = Coach.goalChance(h);
  if (gc) {
    const pc = Math.round(gc.p * 100);
    facts.push(['목표일 달성 확률', `<b class="${pc >= 70 ? 'good-text' : pc < 30 ? 'warn-text' : ''}">${pc < 1 ? '1% 미만' : pc > 99 ? '99% 이상' : pc + '%'}</b> <span class="hl-muted">지금 추세가 이어지면</span>`]);
    if (gc.p < 0.5 && gc.needPerWeek < -1) facts.push(['속도 점검', '<span class="hl-muted">주 1kg 넘게 빼야 해서 무리예요. 목표일을 미뤄 보세요</span>']);
  }
  if (proj && !proj.insufficient) {
    facts.push(['최근 4주 추세', `주 ${signed(proj.perWeek, 2)}kg${proj.perWeekLo != null ? ` <span class="hl-muted">(${signed(proj.perWeekLo, 1)}~${signed(proj.perWeekHi, 1)})</span>` : ''}`]);
    if (proj.plateau && !proj.reached) facts.push(['정체기', '최근 3주 변화가 오차 범위 안이에요 <span class="hl-muted">몸이 적응하는 시기라 2~3주 꾸준히 하면 다시 움직여요</span>']);
    if (proj.reached) facts.push(['예상', '<span class="good-text">목표 도달</span>']);
    else if (proj.wrongWay) facts.push(['예상', '지금 추세는 목표와 반대 방향이에요']);
    else if (proj.date) {
      const range = proj.dateEarly && proj.dateEarly !== proj.date
        ? `${D.full(proj.dateEarly)} ~ ${proj.dateLate ? D.full(proj.dateLate) : '더 늦어질 수도'}`
        : '';
      facts.push(['예상 도달일', `${D.full(proj.date)} <span class="hl-muted">${proj.days}일 후</span>`]);
      if (range) facts.push(['80% 범위', `<span class="hl-muted">${range}</span>`]);
    }
  }
  const R = 70, C = 2 * Math.PI * R;
  const hero = prog ? `
    <div class="hl-goal-hero">
      <div class="hl-goal-ring">
        <svg viewBox="0 0 160 160" aria-hidden="true">
          <circle cx="80" cy="80" r="${R}" class="ring-bg" stroke-width="12"/>
          <circle cx="80" cy="80" r="${R}" class="ring-fg" stroke-width="12" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - prog.ratio)}" transform="rotate(-90 80 80)"/>
        </svg>
        <div class="lbl"><strong>${Math.round(prog.ratio * 100)}<small>%</small></strong><span>달성</span></div>
      </div>
      <div class="hl-goal-nums">
        <div><span class="hl-muted">시작</span><b>${kg(prog.start)}kg</b></div>
        <div><span class="hl-muted">현재</span><b>${kg(prog.cur)}kg</b></div>
        <div><span class="hl-muted">목표</span><b>${kg(prog.goal)}kg</b></div>
        <div class="remain">${Math.abs(prog.remain) < 0.05 ? '목표 달성' : `<b>${kg(Math.abs(prog.remain))}kg</b> 남았어요`}</div>
      </div>
    </div>` : emptyState({ compact: true, icon: icon('target'), title: p.goalWeight == null ? '아직 목표 체중이 없어요' : '체중 기록을 기다려요', body: p.goalWeight == null ? '아래에서 목표 체중을 정해 보세요.' : '체중을 기록하면 진행률을 보여 드려요.' });

  const nextMs = ms.find((m) => !m.reached);
  const msHtml = ms.length ? `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('flag')}중간 목표</h2><span class="hl-muted">${ms.filter((m) => m.reached).length}/${ms.length} 달성</span></div>
      <ol class="hl-milestones">${ms.map((m) => `<li class="${m.reached ? 'done' : ''} ${m === nextMs ? 'next' : ''} ${m.isGoal ? 'goal' : ''}">
        <span class="dot">${m.reached ? icon('check') : m.isGoal ? icon('medal') : ''}</span><span>${kg(m.value)}kg</span></li>`).join('')}</ol>
      ${nextMs && latest ? `<p class="hl-hint">다음 목표 <b>${kg(nextMs.value)}kg</b>까지 ${kg(Math.abs(latest.w - nextMs.value))}kg 남았어요.</p>` : ''}
    </section>` : '';

  // 받은 배지와 다음에 받을 배지 2개만 먼저 보여 주고, 나머지는 접어 둔다
  const earnedB = bd.filter((x) => x.earned);
  const lockedB = bd.filter((x) => !x.earned);
  const badgeLi = (x: (typeof bd)[number]) =>
    `<li class="${x.earned ? 'on' : ''}" title="${esc(x.desc)}"><span class="emo">${icon('medal')}</span><b>${esc(x.name)}</b><span class="hl-muted">${esc(x.desc)}</span></li>`;
  const restB = lockedB.slice(2);
  const badgeHtml = `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('medal')}배지</h2><span class="hl-muted">${earnedB.length}/${bd.length}</span></div>
      ${earnedB.length ? '' : '<p class="hl-hint">기록을 이어 가면 배지를 받을 수 있어요. 가까운 배지부터 보여 드려요.</p>'}
      <ul class="hl-badges">${[...earnedB, ...lockedB.slice(0, 2)].map(badgeLi).join('')}</ul>
      ${restB.length ? `<details class="hl-more"><summary>나머지 배지 ${restB.length}개 보기</summary><ul class="hl-badges">${restB.map(badgeLi).join('')}</ul></details>` : ''}
    </section>`;

  const numIn = (name: string, val: number | null, ph: string, step: string, min: string, max: string) =>
    `<input name="${name}" type="number" inputmode="decimal" step="${step}" min="${min}" max="${max}" value="${val ?? ''}" placeholder="${ph}">`;

  return `
    <section class="hl-card">
      <h2>${icon('target')}목표 진행</h2>
      ${hero}
      ${facts.length ? `<dl class="hl-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
      ${!proj || proj.insufficient ? '<p class="hl-hint">최근 4주 동안 1주 이상 간격으로 3번 넘게 기록하면 목표 도달 예상일을 계산해요.</p>' : ''}
    </section>
    ${msHtml}
    ${badgeHtml}
    <section class="hl-card">
      <h2>목표 설정</h2>
      <form class="hl-form" data-hform="profile">
        <div class="two">
          <label>목표 체중<span class="hl-field">${numIn('goalWeight', p.goalWeight, '68.0', '0.1', '20', '400')}<span class="unit">kg</span></span></label>
          <label>목표일<span class="hl-field"><input name="goalDate" type="date" value="${p.goalDate ?? ''}"></span></label>
        </div>
        <div class="two">
          <label>시작 체중<span class="hl-field">${numIn('startWeight', p.startWeight, sp.w != null ? kg(sp.w) : '75.0', '0.1', '20', '400')}<span class="unit">kg</span></span></label>
          <label>시작일<span class="hl-field"><input name="startDate" type="date" value="${p.startDate ?? ''}" max="${D.today()}"></span></label>
        </div>
        <div class="two">
          <label>키<span class="hl-field">${numIn('height', p.height, '170', '0.1', '100', '250')}<span class="unit">cm</span></span></label>
          <label>중간 목표 간격<span class="hl-field">${numIn('milestoneStep', p.milestoneStep, '2', '0.5', '0.5', '20')}<span class="unit">kg</span></span></label>
        </div>
        <div class="two">
          <label>하루 물 목표<span class="hl-field">${numIn('waterGoal', p.waterGoal, '8', '1', '1', '30')}<span class="unit">잔</span></span></label>
          <label>목표 수면<span class="hl-field">${numIn('sleepGoal', p.sleepGoal ?? 7, '7', '0.5', '4', '12')}<span class="unit">시간</span></span></label>
        </div>
        <p class="hl-hint">물 1잔은 250ml예요. 시작 체중과 시작일을 비워 두면 첫 체중 기록을 써요.</p>
        <button class="hl-btn primary block" type="submit">저장</button>
      </form>
    </section>
    <section class="hl-card">
      <h2>${icon('cloud')}데이터</h2>
      <p class="hl-hint top0" id="hl-sync">${esc(syncText)}</p>
      <div class="hl-btn-row">
        <button class="hl-btn" data-hact="export">${icon('download')}백업 저장</button>
        <label class="hl-btn">${icon('upload')}백업 불러오기<input type="file" accept="application/json,.json" data-hact="import" hidden></label>
      </div>
      <p class="hl-hint">예전 '체중 관리' 웹앱에서 저장한 백업 파일도 불러올 수 있어요.</p>
      <button class="hl-link danger" data-hact="reset">건강 데이터 모두 삭제</button>
    </section>`;
}

// ---------- 운동 ----------
export function viewExercise(h: HealthData, ui: UIState) {
  const editing = h.exercises.find((e) => e.id === ui.editingEx);
  const f = editing || ui.draftEx || { name: '', target: '' as unknown as number, unit: '회', days: [0, 1, 2, 3, 4, 5, 6] };
  const active = h.exercises.filter((e) => !e.archivedOn);
  const dayChecks = [1, 2, 3, 4, 5, 6, 0].map((d) => `
    <label class="hl-dpick"><input type="checkbox" name="days" value="${d}" ${f.days.includes(d) ? 'checked' : ''}><span>${D.DOW[d]}</span></label>`).join('');
  const unitOpts = [...new Set([...UNITS, f.unit])].map((u) => `<option ${u === f.unit ? 'selected' : ''}>${esc(u)}</option>`).join('');
  const names = new Set(active.map((e) => e.name));
  const presets = PRESETS.filter((p) => !names.has(p.name))
    .map((p) => `<button type="button" class="hl-chip" data-hact="preset" data-name="${esc(p.name)}">${icon('plus')}${esc(p.name)} <span class="hl-muted">${num(p.target)}${p.unit}</span></button>`).join('');
  const list = active.map((ex) => `
    <li class="hl-ex-row">
      <div class="main"><strong>${esc(ex.name)}</strong><span class="hl-muted">${esc(exTarget(ex))}, ${daysText(ex.days)}</span></div>
      <div class="acts">
        <button class="hl-icon-btn ghost sm" data-hact="edit-ex" data-id="${ex.id}" aria-label="${esc(ex.name)} 수정">${icon('edit')}</button>
        <button class="hl-icon-btn ghost sm danger" data-hact="del-ex" data-id="${ex.id}" aria-label="${esc(ex.name)} 삭제">${icon('trash')}</button>
      </div>
    </li>`).join('');
  const lead = Today.routinesFirst(h, !!activeRun(h, ui), ui.date) ? routinesCard(h, ui) + liftLogger(h, ui) : liftLogger(h, ui) + routinesCard(h, ui);
  return `
    ${lead}
    ${liftDetailCard(h, ui)}
    ${muscleCard(h)}
    ${liftMovesCard(h, ui)}
    ${tipsCard(h)}
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('dumbbell')}내 운동</h2><span class="hl-muted">${active.length}개</span></div>
      ${active.length ? `<ul class="hl-ex-rows">${list}</ul><p class="hl-hint">운동을 삭제해도 지난 기록과 통계는 남아요.</p>` : emptyState({ compact: true, icon: icon('dumbbell'), title: '아직 등록한 운동이 없어요', body: '아래에서 추가해 보세요.' })}
    </section>
    <section class="hl-card ${editing ? 'editing' : ''}" id="hl-ex-form-card">
      <h2>${editing ? `${icon('edit')}운동 수정` : `${icon('plus')}운동 추가`}</h2>
      ${!editing && presets ? `<div class="hl-chips-wrap"><span class="lbl">빠른 추가</span><div class="hl-chips">${presets}</div></div>` : ''}
      <form class="hl-form" data-hform="exercise">
        <label>운동 이름<input name="name" value="${esc(f.name)}" maxlength="30" placeholder="예: 스쿼트, 걷기, 플랭크" autocomplete="off"></label>
        <div class="two">
          <label>하루 목표량<input name="target" type="number" inputmode="decimal" min="0.1" step="any" value="${f.target}" placeholder="50"></label>
          <label>단위<select name="unit">${unitOpts}</select></label>
        </div>
        <fieldset class="hl-days-field"><legend>하는 요일</legend><div class="picks">${dayChecks}</div>
          <div class="quick">
            <button type="button" class="hl-link" data-hact="days" data-v="all">매일</button>
            <button type="button" class="hl-link" data-hact="days" data-v="weekday">평일</button>
            <button type="button" class="hl-link" data-hact="days" data-v="mwf">월수금</button>
            <button type="button" class="hl-link" data-hact="days" data-v="weekend">주말</button>
          </div>
        </fieldset>
        <div class="hl-btn-row">
          <button class="hl-btn primary grow" type="submit">${editing ? '수정 저장' : '추가하기'}</button>
          ${editing ? '<button class="hl-btn" type="button" data-hact="cancel-edit">취소</button>' : ''}
        </div>
      </form>
    </section>`;
}

// ---------- 근력 운동 ----------
const vol = (v: number) => Math.round(v).toLocaleString('ko-KR');
const setTxt = (s: { kg: number; reps: number }) => (s.kg > 0 ? `${L.fmtKg(s.kg)}×${s.reps}` : `맨몸 ${s.reps}회`);

/** 같은 종목 세트끼리 묶기 (처음 나온 순서) */
function groupSets(sets: HealthData['lifts'][string]) {
  const groups = new Map<string, { name: string; sets: typeof sets }>();
  for (const s of sets) {
    const k = L.moveKey(s.move);
    if (!groups.has(k)) groups.set(k, { name: s.move, sets: [] });
    groups.get(k)!.sets.push(s);
  }
  return [...groups.values()];
}

function sugBox(sg: L.Suggestion, title: string) {
  const head = sg.kind === 'none' ? '첫 기록'
    : sg.kind === 'reps' ? `맨몸 ${sg.reps}회 × ${sg.sets}세트`
      : `${L.fmtKg(sg.kg)}kg × ${sg.reps}회, ${sg.sets}세트`;
  const tag = { up: '증량', same: '유지', deload: '디로드', reps: '횟수 늘리기', none: '' }[sg.kind];
  return `<div class="hl-lift-sug ${sg.kind}">
    <div class="t"><span class="hl-muted">${title}</span>${tag ? `<span class="tag">${tag}</span>` : ''}</div>
    <b>${head}</b><p>${esc(sg.reason)}</p></div>`;
}

function liftLogger(h: HealthData, ui: UIState) {
  const date = ui.date;
  const isToday = date === D.today();
  const day = h.lifts?.[date] || [];
  const moves = L.movesFromHistory(h);
  const known = new Set(moves.map((m) => L.moveKey(m.name)));
  const options = [...moves.map((m) => m.name), ...L.COMMON_MOVES.filter((m) => !known.has(L.moveKey(m)))];
  const cur = ui.liftMove;
  const curKey = cur ? L.moveKey(cur) : '';
  const chipNames = [...new Map([...(cur ? [cur] : []), ...moves.slice(0, 6).map((m) => m.name), ...(moves.length < 3 ? L.COMMON_MOVES.slice(0, 5) : [])]
    .map((n) => [L.moveKey(n), n])).values()].slice(0, 7);
  const chips = chipNames.map((n) => {
    const on = L.moveKey(n) === curKey;
    return `<button type="button" class="hl-chip ${on ? 'on' : ''}" data-hact="lift-pick" data-move="${esc(n)}" aria-pressed="${on}">${esc(n)}</button>`;
  }).join('');
  const prs = L.prIdsOn(h, date);
  const dayVol = L.volumeOf(day);
  const run = activeRun(h, ui);
  const runItem = run && cur && L.moveKey(run.routine.items[run.idx].move) === curKey ? run.progress[run.idx] : null;

  let curHtml = '';
  if (cur) {
    const before = L.sessions(h, cur).filter((s) => s.date < date);
    const last = before[before.length - 1];
    const sg = L.suggestNext(before);
    const todaySets = day.filter((s) => L.moveKey(s.move) === curKey);
    const lastSet = todaySets[todaySets.length - 1];
    const kgV = lastSet ? lastSet.kg : sg.kind !== 'none' ? sg.kg : '';
    const repV = lastSet ? lastSet.reps : runItem ? runItem.item.reps : sg.kind !== 'none' ? sg.reps : '';
    const rest = T.restFor(h, cur);
    const submitTxt = runItem && !runItem.complete ? `${runItem.done + 1}/${runItem.item.sets}세트 저장` : `${todaySets.length + 1}세트 추가`;
    curHtml = `
      <div class="hl-lift-cur">
        <div class="hl-lift-cur-head">
          <div class="nm"><strong>${esc(cur)}</strong>${runItem ? `<span class="hl-muted">목표 ${runItem.item.sets}세트 × ${runItem.item.reps}회</span>` : ''}</div>
          ${before.length || todaySets.length ? `<button type="button" class="hl-link" data-hact="lift-detail" data-move="${esc(cur)}">${icon('chart')}기록 보기</button>` : ''}
        </div>
        ${sugBox(sg, isToday ? '오늘 제안' : '이 날 제안')}
        ${last ? `<div class="hl-lift-last">
          <div class="tx"><span class="hl-muted">지난번 ${D.short(last.date)}</span><span class="sets">${last.sets.map(setTxt).join(', ')}</span></div>
          <button type="button" class="hl-btn sm" data-hact="lift-copy">${icon('copy')}그대로 복사</button>
        </div>` : ''}
        <form class="hl-lift-form" data-hform="lift-set" novalidate>
          <div class="hl-lift-inputs">
            <div class="fld"><span class="lbl">무게</span>
              <div class="hl-lift-num">
                <button type="button" data-hact="lift-step" data-f="kg" data-n="-2.5" aria-label="2.5kg 빼기">${icon('minus')}</button>
                <input name="kg" type="number" inputmode="decimal" step="any" min="0" max="1000" value="${kgV}" placeholder="0" aria-label="무게 (kg), 맨몸은 0" autocomplete="off" enterkeyhint="next">
                <span class="unit">kg</span>
                <button type="button" data-hact="lift-step" data-f="kg" data-n="2.5" aria-label="2.5kg 더하기">${icon('plus')}</button>
              </div>
            </div>
            <div class="fld"><span class="lbl">횟수</span>
              <div class="hl-lift-num">
                <button type="button" data-hact="lift-step" data-f="reps" data-n="-1" aria-label="1회 빼기">${icon('minus')}</button>
                <input name="reps" type="number" inputmode="numeric" step="1" min="1" max="100" value="${repV}" placeholder="0" aria-label="횟수" autocomplete="off" enterkeyhint="done">
                <span class="unit">회</span>
                <button type="button" data-hact="lift-step" data-f="reps" data-n="1" aria-label="1회 더하기">${icon('plus')}</button>
              </div>
            </div>
          </div>
          <details class="hl-body hl-lift-more">
            <summary>체감 강도와 메모 <span class="hl-muted">선택</span></summary>
            <div class="hl-lift-extra">
              <label>체감 강도 (RPE)<select name="rpe"><option value="">없음</option>${[6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((r) => `<option value="${r}">${r}${r === 10 ? ' (한계)' : ''}</option>`).join('')}</select></label>
              <label>메모<input name="note" maxlength="100" placeholder="예: 그립 넓게" autocomplete="off"></label>
            </div>
          </details>
          <button class="hl-btn primary block" type="submit">${icon('plus')}${submitTxt}</button>
          ${isToday ? `<p class="hl-rest-hint">${icon('timer')}저장하면 휴식 ${T.fmtClock(rest)} 타이머가 시작돼요</p>` : ''}
        </form>
      </div>`;
  }

  const groups = groupSets(day).map((g) => {
    const st = L.sessionStats(g.sets);
    const rows = g.sets.map((s, i) => `
      <li class="${prs.has(s.id) ? 'pr' : ''} ${ui.liftFlash === s.id ? 'flash' : ''}">
        <span class="no">${i + 1}</span>
        <span class="w">${s.kg > 0 ? `<b>${L.fmtKg(s.kg)}</b>kg × <b>${s.reps}</b>회` : `맨몸 <b>${s.reps}</b>회`}${s.rpe ? `<small>RPE ${s.rpe}</small>` : ''}${s.note ? `<small class="note">${esc(s.note)}</small>` : ''}</span>
        ${prs.has(s.id) ? `<span class="hl-pr">${icon('trophy')}최고 기록</span>` : ''}
        <button type="button" class="hl-icon-btn ghost sm danger" data-hact="lift-del" data-id="${esc(s.id)}" aria-label="${esc(g.name)} ${i + 1}세트 삭제">${icon('trash')}</button>
      </li>`).join('');
    return `<div class="hl-lift-group">
      <div class="g-head">
        <button type="button" class="g-name" data-hact="lift-pick" data-move="${esc(g.name)}">${esc(g.name)}</button>
        <span class="hl-muted">${st.sets}세트${st.volume > 0 ? `, ${vol(st.volume)}kg` : ''}${st.bestE1rm ? `, 1RM ${L.fmtKg(Math.round(st.bestE1rm * 10) / 10)}` : ''}</span>
      </div>
      <ol class="hl-lift-sets">${rows}</ol></div>`;
  }).join('');

  return `
    <section class="hl-card hl-lift" id="hl-lift-card">
      <div class="hl-head">
        <div><h2>${icon('dumbbell')}근력 운동</h2><p class="sub">${isToday ? '오늘' : esc(D.full(date))} 기록${day.length ? `, ${day.length}세트` : ''}</p></div>
        ${dayVol > 0 ? `<div class="hl-lift-vol"><span class="hl-muted">볼륨</span><b>${vol(dayVol)}<small>kg</small></b></div>` : ''}
      </div>
      ${run ? '' : `<form class="hl-lift-pick" data-hform="lift-move">
        <input name="move" list="hl-lift-moves" maxlength="30" placeholder="종목 이름 (예: 벤치프레스)" aria-label="종목 이름" autocomplete="off" enterkeyhint="go">
        <button class="hl-btn sm" type="submit">${cur ? '바꾸기' : '선택'}</button>
      </form>`}
      <datalist id="hl-lift-moves">${options.map((o) => `<option value="${esc(o)}"></option>`).join('')}</datalist>
      ${run ? runBox(run) : chips ? `<div class="hl-chips hl-lift-chips">${chips}</div>` : ''}
      ${curHtml}
      ${groups ? `<div class="hl-lift-day">${groups}</div>` : !cur ? '<p class="hl-hint">종목을 고르고 세트마다 무게와 횟수를 남기면 추정 1RM과 다음에 들 무게를 알려 드려요.</p>' : ''}
    </section>`;
}

function liftMovesCard(h: HealthData, ui: UIState) {
  const moves = L.movesFromHistory(h);
  if (!moves.length) return '';
  const rows = moves.slice(0, 12).map((m) => {
    const b = L.bests(h, m.name);
    const on = ui.liftDetail != null && L.moveKey(ui.liftDetail) === L.moveKey(m.name);
    return `<li><button type="button" class="hl-lift-move ${on ? 'on' : ''}" data-hact="lift-detail" data-move="${esc(m.name)}">
      <span class="main"><strong>${esc(m.name)}</strong><span class="hl-muted">${m.sessions}번, 마지막 ${D.short(m.last)}</span></span>
      <span class="val">${b.e1rm ? `<span><b>${L.fmtKg(Math.round(b.e1rm.value * 10) / 10)}</b><small>kg</small></span>` : b.heaviest ? `<span><b>${L.fmtKg(b.heaviest.kg)}</b><small>kg</small></span>` : '<span class="hl-muted">맨몸</span>'}
        <span class="hl-muted">${b.e1rm ? '추정 1RM' : b.heaviest ? '최고 무게' : ''}</span></span>
      ${icon('right', 'go')}
    </button></li>`;
  }).join('');
  return `<section class="hl-card">
    <div class="hl-head"><h2>${icon('trophy')}종목별 기록</h2><span class="hl-muted">${moves.length}종목</span></div>
    <ul class="hl-lift-moves">${rows}</ul>
  </section>`;
}

function liftDetailCard(h: HealthData, ui: UIState) {
  if (!ui.liftDetail) return '';
  const name = ui.liftDetail;
  const list = L.sessions(h, name);
  if (!list.length) return '';
  const b = L.bests(h, name);
  const sg = L.suggestNext(list);
  const recent = list.slice(-5).reverse().map((s) => {
    const st = L.sessionStats(s.sets);
    return `<li><span class="d">${D.short(s.date)}</span><span class="sets">${s.sets.map(setTxt).join(', ')}</span>
      <span class="v">${st.volume > 0 ? `${vol(st.volume)}kg` : `${st.reps}회`}${st.bestE1rm ? `<small>1RM ${L.fmtKg(Math.round(st.bestE1rm * 10) / 10)}</small>` : ''}</span></li>`;
  }).join('');
  const r1 = (v: number) => L.fmtKg(Math.round(v * 10) / 10);
  const series = L.e1rmSeries(h, name);
  return `<section class="hl-card hl-lift-detail" id="hl-lift-detail">
    <div class="hl-head">
      <div><h2>${icon('chart')}${esc(list[list.length - 1].sets[0].move)}</h2><p class="sub">${list.length}번 기록, 마지막 ${D.short(list[list.length - 1].date)}</p></div>
      <button type="button" class="hl-icon-btn ghost sm" data-hact="lift-detail-close" aria-label="종목 기록 닫기">${icon('close')}</button>
    </div>
    ${sugBox(sg, '다음 세션 제안')}
    ${groupPicker(h, name)}
    ${b.heaviest ? `<div class="hl-lift-bests">
      <div><span class="hl-muted">추정 1RM</span><b>${b.e1rm ? `${r1(b.e1rm.value)}<small>kg</small>` : '—'}</b><span class="s">${b.e1rm ? `${L.fmtKg(b.e1rm.kg)}kg × ${b.e1rm.reps}회, ${D.short(b.e1rm.date)}` : '12회 이하 기록 필요'}</span></div>
      <div><span class="hl-muted">최고 무게</span><b>${L.fmtKg(b.heaviest.kg)}<small>kg</small></b><span class="s">${b.heaviest.reps}회, ${D.short(b.heaviest.date)}</span></div>
      <div><span class="hl-muted">최고 볼륨</span><b>${b.volume ? `${vol(b.volume.value)}<small>kg</small>` : '—'}</b><span class="s">${b.volume ? D.short(b.volume.date) : ''}</span></div>
    </div>` : (() => {
      // 맨몸 운동: 무게 대신 횟수 기록
      let top = { reps: 0, date: '' }, total = { reps: 0, date: '' };
      for (const s of list) {
        for (const x of s.sets) if (x.reps > top.reps) top = { reps: x.reps, date: s.date };
        const t = s.sets.reduce((a, x) => a + x.reps, 0);
        if (t > total.reps) total = { reps: t, date: s.date };
      }
      return `<div class="hl-lift-bests two">
        <div><span class="hl-muted">한 세트 최다</span><b>${top.reps}<small>회</small></b><span class="s">${D.short(top.date)}</span></div>
        <div><span class="hl-muted">하루 최다</span><b>${total.reps}<small>회</small></b><span class="s">${D.short(total.date)}</span></div>
      </div>`;
    })()}
    ${series.length ? `<div class="hl-head wrap sm"><span class="hl-muted">추정 1RM 추이</span><div class="hl-legend"><span><i class="hl-key s1"></i>세션 최고</span><span><i class="hl-key s2 dash"></i>최고 기록</span></div></div>
    <div class="hl-chart" id="hl-chart-lift"></div>` : ''}
    ${b.repMax.length ? `<div class="hl-lift-rm">${b.repMax.map((r) => `<span><small>${r.reps}회</small><b>${L.fmtKg(r.kg)}kg</b></span>`).join('')}</div>` : ''}
    <h3 class="hl-sub-h">최근 ${Math.min(5, list.length)}번</h3>
    <ul class="hl-lift-hist">${recent}</ul>
    <p class="hl-hint">추정 1RM은 Epley 공식(무게 × (1 + 횟수 ÷ 30))으로 계산해요. 13회 이상 세트는 오차가 커서 빼요.</p>
  </section>`;
}

function liftTodayCard(h: HealthData, ui: UIState) {
  if (!Object.keys(h.lifts || {}).length) return '';
  const day = h.lifts[ui.date] || [];
  const prs = L.prIdsOn(h, ui.date);
  const groups = groupSets(day);
  const sub = day.length ? `${groups.length}종목 ${day.length}세트${L.volumeOf(day) > 0 ? `, 볼륨 ${vol(L.volumeOf(day))}kg` : ''}` : (ui.date === D.today() ? '오늘은 아직 기록이 없어요' : '이 날은 기록이 없어요');
  const list = groups.map((g) => {
    const top = g.sets.reduce((a, s) => (s.kg > a.kg || (s.kg === a.kg && s.reps > a.reps) ? s : a), g.sets[0]);
    const pr = g.sets.some((s) => prs.has(s.id));
    return `<li><span class="n">${esc(g.name)}</span><span class="hl-muted">${g.sets.length}세트, 최고 ${setTxt(top)}</span>${pr ? `<span class="hl-pr">${icon('trophy')}기록</span>` : ''}</li>`;
  }).join('');
  return `<section class="hl-card hl-lift-today">
    <div class="hl-head">
      <div><h2>${icon('dumbbell')}근력 운동</h2><p class="sub">${sub}</p></div>
      <button class="hl-btn sm" data-hact="tab" data-tab="exercise">${day.length ? '이어서 기록' : '기록하기'}</button>
    </div>
    ${list ? `<ul class="hl-lift-sum">${list}</ul>` : ''}
  </section>`;
}

function liftStatsCard(h: HealthData) {
  if (!Object.keys(h.lifts || {}).length) return '';
  const weeks = L.weeklyVolume(h, D.today(), 8);
  const tr = L.volumeTrend(weeks);
  const totals = new Map<string, number>();
  for (const w of weeks) for (const [m, v] of Object.entries(w.byMove)) totals.set(m, (totals.get(m) || 0) + v);
  const top = [...totals].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = [...totals.values()].reduce((a, v) => a + v, 0);
  let trendTxt = '8주 중 앞 4주에도 기록이 있으면 볼륨 추세를 비교해 드려요.';
  if (tr) {
    const pc = Math.round(tr.change * 100);
    trendTxt = Math.abs(pc) < 5 ? `최근 4주 볼륨이 그 전 4주와 비슷해요 (${pc >= 0 ? '+' : '−'}${Math.abs(pc)}%).`
      : pc > 0 ? `최근 4주 볼륨이 그 전 4주보다 <b>${pc}%</b> 늘었어요.`
        : `최근 4주 볼륨이 그 전 4주보다 <b>${-pc}%</b> 줄었어요. 쉬어 가는 중이라면 괜찮아요.`;
  }
  return `<section class="hl-card">
    <div class="hl-head"><h2>${icon('dumbbell')}근력 운동 주간 볼륨</h2><span class="hl-muted">최근 8주</span></div>
    <div class="hl-chart" id="hl-chart-liftvol"></div>
    <p class="hl-hint">${trendTxt} 볼륨은 무게 × 횟수를 모두 더한 값이에요.</p>
    ${top.length ? `<ul class="hl-meters hl-lift-share">${top.map(([m, v]) => `<li><div class="m-head"><span class="m-name">${esc(m)}</span><span class="num"><b>${vol(v)}kg</b> <span class="hl-muted">${Math.round((v / sum) * 100)}%</span></span></div><div class="hl-meter"><span style="width:${(v / top[0][1]) * 100}%"></span></div></li>`).join('')}</ul>` : ''}
  </section>`;
}

// ---------- 운동 루틴 ----------
export interface ActiveRun { routine: Routine; idx: number; progress: T.ItemProgress[]; done: number; total: number }

/** 오늘 진행 중인 루틴 (루틴이 지워졌거나 날짜가 지났으면 null) */
export function activeRun(h: HealthData, ui: UIState): ActiveRun | null {
  const r = ui.run;
  if (!r || r.date !== D.today() || ui.date !== r.date) return null;
  const routine = h.routines.find((x) => x.id === r.id);
  if (!routine) return null;
  const progress = T.routineProgress(routine, h.lifts?.[r.date] || []);
  const idx = Math.max(0, Math.min(routine.items.length - 1, r.idx));
  return { routine, idx, progress, done: progress.reduce((a, p) => a + p.done, 0), total: T.routineSetCount(routine) };
}

function runBox(run: ActiveRun) {
  const all = run.done >= run.total;
  const steps = run.progress.map((p, i) => {
    const on = i === run.idx && !all;
    return `<li><button type="button" class="hl-run-step ${p.complete ? 'done' : ''} ${on ? 'on' : ''}" data-hact="run-go" data-i="${i}" ${on ? 'aria-current="step"' : ''}>
      <span class="no">${p.complete ? icon('check') : i + 1}</span>
      <span class="nm">${esc(p.item.move)}</span>
      <span class="ct">${p.done}/${p.item.sets}<small>세트</small></span>
    </button></li>`;
  }).join('');
  return `<div class="hl-run ${all ? 'all' : ''}">
    <div class="hl-run-head">
      <div class="tt"><span class="hl-muted">${all ? '루틴 완료' : '루틴 진행 중'}</span><strong>${esc(run.routine.name)}</strong></div>
      <span class="cnt"><b>${run.done}</b>/${run.total}세트</span>
    </div>
    <div class="hl-meter"><span style="width:${run.total ? (run.done / run.total) * 100 : 0}%"></span></div>
    <ol class="hl-run-steps">${steps}</ol>
    ${all ? `<p class="hl-run-done">${icon('trophy')}오늘 루틴을 모두 끝냈어요. 수고했어요!</p>` : ''}
    <div class="hl-btn-row">
      ${all ? '' : `<button type="button" class="hl-btn sm grow" data-hact="run-next">다음 종목${icon('right')}</button>`}
      <button type="button" class="hl-btn sm ${all ? 'primary grow' : ''}" data-hact="run-end">${all ? '루틴 마치기' : '그만하기'}</button>
    </div>
  </div>`;
}

function routineEditor(d: RoutineDraft) {
  const rows = d.items.map((it, i) => `
    <li class="hl-rt-item">
      <div class="top">
        <span class="no">${i + 1}</span>
        <input name="move" value="${esc(it.move)}" list="hl-lift-moves" maxlength="30" placeholder="종목 이름" aria-label="${i + 1}번 종목 이름" autocomplete="off">
      </div>
      <div class="bot">
        <label><input name="sets" type="number" inputmode="numeric" min="1" max="${ROUTINE_LIMITS.sets}" step="1" value="${it.sets}" aria-label="${i + 1}번 종목 세트 수"><span>세트</span></label>
        <span class="x">×</span>
        <label><input name="reps" type="number" inputmode="numeric" min="1" max="100" step="1" value="${it.reps}" aria-label="${i + 1}번 종목 횟수"><span>회</span></label>
        <span class="acts">
          <button type="button" class="hl-icon-btn ghost sm" data-hact="rt-item" data-op="up" data-i="${i}" aria-label="${i + 1}번 종목 위로" ${i === 0 ? 'disabled' : ''}>${icon('up2')}</button>
          <button type="button" class="hl-icon-btn ghost sm" data-hact="rt-item" data-op="down" data-i="${i}" aria-label="${i + 1}번 종목 아래로" ${i === d.items.length - 1 ? 'disabled' : ''}>${icon('down2')}</button>
          <button type="button" class="hl-icon-btn ghost sm danger" data-hact="rt-item" data-op="del" data-i="${i}" aria-label="${i + 1}번 종목 빼기">${icon('trash')}</button>
        </span>
      </div>
    </li>`).join('');
  return `<form class="hl-form hl-rt-form" data-hform="routine" novalidate>
    <label>루틴 이름<input name="name" value="${esc(d.name)}" maxlength="${ROUTINE_LIMITS.name}" placeholder="예: 상체 A" autocomplete="off"></label>
    <ol class="hl-rt-items">${rows}</ol>
    ${d.items.length < ROUTINE_LIMITS.items ? `<button type="button" class="btn-add-entry" data-hact="rt-add-item">${icon('plus')}종목 추가</button>` : `<p class="hl-hint">종목은 ${ROUTINE_LIMITS.items}개까지 넣을 수 있어요.</p>`}
    <div class="hl-btn-row">
      <button class="hl-btn primary grow" type="submit">${d.id ? '수정 저장' : '루틴 저장'}</button>
      <button class="hl-btn" type="button" data-hact="rt-cancel">취소</button>
    </div>
  </form>`;
}

function routinesCard(h: HealthData, ui: UIState) {
  const d = ui.routineDraft;
  const run = activeRun(h, ui);
  const names = new Set(h.routines.map((r) => r.name));
  const templates = T.ROUTINE_TEMPLATES.filter((t) => !names.has(t.name));
  const list = h.routines.map((r) => {
    const running = run?.routine.id === r.id;
    const moves = r.items.map((it) => it.move);
    return `<li class="hl-rt ${running ? 'on' : ''}">
      <div class="main">
        <strong>${esc(r.name)}</strong>
        <span class="hl-muted">${r.items.length}종목 ${T.routineSetCount(r)}세트, ${esc(moves.slice(0, 3).join(', '))}${moves.length > 3 ? ` 외 ${moves.length - 3}개` : ''}</span>
      </div>
      <div class="acts">
        <button type="button" class="hl-icon-btn ghost sm" data-hact="rt-edit" data-id="${esc(r.id)}" aria-label="${esc(r.name)} 수정">${icon('edit')}</button>
        <button type="button" class="hl-icon-btn ghost sm danger" data-hact="rt-del" data-id="${esc(r.id)}" aria-label="${esc(r.name)} 삭제">${icon('trash')}</button>
        <button type="button" class="hl-btn sm ${running ? '' : 'primary'}" data-hact="rt-start" data-id="${esc(r.id)}" ${running ? 'disabled' : ''}>${running ? '진행 중' : `${icon('play')}시작`}</button>
      </div>
    </li>`;
  }).join('');
  const tpl = templates.map((t) => `<button type="button" class="hl-chip" data-hact="rt-template" data-key="${t.key}">${icon('plus')}${esc(t.name)} <span class="hl-muted">${esc(t.desc)}</span></button>`).join('');
  return `<section class="hl-card hl-routines ${d ? 'editing' : ''}" id="hl-routines">
    <div class="hl-head">
      <div><h2>${icon('flag')}운동 루틴</h2><p class="sub">순서대로 따라 하면 무게를 미리 채워 드려요</p></div>
    </div>
    ${d ? routineEditor(d) : `
      ${list ? `<ul class="hl-rt-list">${list}</ul>` : emptyState({ compact: true, icon: icon('flag'), title: '아직 루틴이 없어요', body: '추천 루틴을 넣거나 직접 만들어 보세요.' })}
      ${h.routines.length < ROUTINE_LIMITS.routines ? `<button type="button" class="btn-add-entry" data-hact="rt-new">${icon('plus')}새 루틴 만들기</button>` : ''}
      ${tpl && h.routines.length < ROUTINE_LIMITS.routines ? `<div class="hl-chips-wrap hl-rt-tpl"><span class="lbl">추천 루틴 추가</span><div class="hl-chips">${tpl}</div></div>` : ''}`}
  </section>`;
}

// ---------- 부위별 주간 세트 ----------
const groupOptions = (sel: MuscleGroup | null, auto?: string) =>
  (auto != null ? `<option value="">${esc(auto)}</option>` : `<option value="" ${!sel ? 'selected' : ''}>부위 고르기</option>`)
  + MUSCLE_GROUPS.map((g) => `<option value="${g}" ${sel === g ? 'selected' : ''}>${T.GROUP_LABEL[g]}</option>`).join('');

function groupPicker(h: HealthData, move: string) {
  const own = h.moveGroups[L.moveKey(move)] || null;
  const guess = T.guessContrib(move);
  const gp = guess ? (Object.entries(guess).sort((a, b) => b[1] - a[1])[0][0] as MuscleGroup) : null;
  return `<label class="hl-grp-pick"><span>운동 부위</span>
    <select data-hact="move-group" data-move="${esc(move)}">${groupOptions(own, gp ? `자동 (${T.GROUP_LABEL[gp]})` : '모름, 골라 주세요')}</select></label>`;
}

function muscleCard(h: HealthData) {
  if (!Object.keys(h.lifts || {}).length) return '';
  const t = D.today();
  const w = T.groupSetsForWeek(h, t);
  const shown = T.MAIN_GROUPS.concat((['calves', 'core'] as MuscleGroup[]).filter((g) => w.sets[g] > 0));
  const scale = Math.max(24, ...shown.map((g) => w.sets[g]));
  const pos = (v: number) => `${(v / scale) * 100}%`;
  const rows = shown.map((g) => {
    const v = w.sets[g];
    const st = T.MAIN_GROUPS.includes(g) ? T.groupStatus(v) : 'ok';
    return `<li class="${st}">
      <span class="nm">${T.GROUP_LABEL[g]}</span>
      <span class="bar" aria-hidden="true"><i class="band" style="left:${pos(T.WEEKLY_GUIDE.min)};width:${pos(T.WEEKLY_GUIDE.max - T.WEEKLY_GUIDE.min)}"></i><span class="fill" style="width:${pos(Math.min(v, scale))}"></span></span>
      <span class="v"><b>${T.fmtSets(v)}</b>세트</span>
    </li>`;
  }).join('');
  const daysLeft = 6 - ((D.dow(t) + 6) % 7);
  const notes: string[] = [];
  if (!w.total) notes.push('이번 주는 아직 근력 운동 기록이 없어요.');
  else {
    const u = T.underTrained(w);
    if (u.length) {
      const top = u.slice(0, 3).map((x) => `${T.GROUP_LABEL[x.group]} ${x.need}세트`).join(', ');
      notes.push(`<b>더 하면 좋은 부위</b>${top}${u.length > 3 ? ` 외 ${u.length - 3}곳` : ''}${daysLeft > 0 ? `. 이번 주가 ${daysLeft}일 남았어요.` : '. 다음 주에 챙겨 봐요.'}`);
    } else notes.push('<b>잘하고 있어요</b>큰 부위 모두 주 10세트를 넘겼어요.');
    const hi = T.MAIN_GROUPS.filter((g) => T.groupStatus(w.sets[g]) === 'high');
    if (hi.length) notes.push(`<b>많이 한 부위</b>${hi.map((g) => T.GROUP_LABEL[g]).join(', ')} 세트가 20을 넘었어요. 회복이 더디면 조금 줄여 보세요.`);
    const b = T.pushPull(w);
    if (b.verdict === 'push') notes.push(`<b>미는 운동이 많아요</b>미는 운동 ${T.fmtSets(b.push)}세트, 당기는 운동 ${T.fmtSets(b.pull)}세트예요. 로우나 풀업을 더해 보세요.`);
    else if (b.verdict === 'pull') notes.push(`<b>당기는 운동이 많아요</b>당기는 운동 ${T.fmtSets(b.pull)}세트, 미는 운동 ${T.fmtSets(b.push)}세트예요. 프레스나 푸시업을 더해 보세요.`);
    else if (b.verdict === 'ok') notes.push(`<b>밀고 당기기 균형이 좋아요</b>미는 운동 ${T.fmtSets(b.push)}세트, 당기는 운동 ${T.fmtSets(b.pull)}세트예요.`);
  }
  const unknown = w.unknown.map((u) => `<li><span class="nm">${esc(u.move)} <span class="hl-muted">${u.sets}세트</span></span>
    <select data-hact="move-group" data-move="${esc(u.move)}" aria-label="${esc(u.move)} 부위">${groupOptions(null)}</select></li>`).join('');
  return `<section class="hl-card hl-muscle">
    <div class="hl-head"><div><h2>${icon('target')}부위별 주간 세트</h2><p class="sub">${D.short(w.week)} ~ ${D.short(D.add(w.week, 6))}, 워밍업을 뺀 본 세트</p></div></div>
    <ul class="hl-msets">${rows}</ul>
    <div class="hl-msets-legend"><span><i class="band"></i>권장 주 10~20세트</span><span>함께 쓰는 근육은 0.5세트로 세요</span></div>
    <ul class="hl-mnotes">${notes.map((x) => `<li>${x}</li>`).join('')}</ul>
    ${unknown ? `<div class="hl-munknown"><p class="hl-muted">부위를 모르는 종목이에요. 골라 주면 함께 세요.</p><ul>${unknown}</ul></div>` : ''}
  </section>`;
}

// ---------- 휴식 타이머 ----------
/** 화면 아래 고정 휴식 바. left는 남은 초 (0 이하면 끝) */
export function restBar(r: T.RestTimer, left: number) {
  if (left <= 0) {
    return `<div class="hl-rest-in done" role="alert">
      <span class="ic">${icon('check')}</span>
      <span class="tx"><b>휴식 끝! 다음 세트를 시작해요</b><small>${esc(r.move)}</small></span>
      <button type="button" class="hl-btn sm" data-hact="rest-skip">닫기</button>
    </div>`;
  }
  return `<div class="hl-rest-in">
    <span class="tx"><small>${icon('timer')}휴식, ${esc(r.move)}</small><b class="hl-rest-time">${T.fmtClock(left)}</b></span>
    <span class="adj">
      <button type="button" class="hl-btn sm" data-hact="rest-adj" data-n="-15" aria-label="15초 줄이기">−15초</button>
      <button type="button" class="hl-btn sm" data-hact="rest-adj" data-n="15" aria-label="15초 늘리기">+15초</button>
      <button type="button" class="hl-btn sm" data-hact="rest-skip">건너뛰기</button>
    </span>
    <span class="prog" aria-hidden="true"><span class="hl-rest-fill" style="width:${Math.max(0, Math.min(100, (1 - left / r.dur) * 100))}%"></span></span>
  </div>`;
}
