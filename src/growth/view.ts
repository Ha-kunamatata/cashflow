// 성장 화면 렌더링 (HTML 문자열)
import * as D from '../health/date';
import { esc, icon as hIcon, ring } from '../health/view';
import * as A from './analytics';
import type { Book, Goal, GrowthData, Subject } from './model';

export type Tab = 'today' | 'records' | 'stats' | 'goals' | 'books';

export interface Timer {
  subjectId: string | null;
  /** 지금 구간 시작 (ms), 멈춰 있으면 null */
  startedAt: number | null;
  /** 앞 구간들 합 (ms) */
  acc: number;
  /** 처음 시작한 날과 시각 */
  date: string;
  clock: string;
}

export interface UIState {
  tab: Tab;
  month: string;
  selDay: string | null;
  range: 7 | 30 | 90;
  subject: string | null;
  goalForm: boolean;
  editingGoal: string | null;
  bookForm: boolean;
  bookFilter: 'reading' | 'want' | 'done';
  addSubject: boolean;
  recordLimit: number;
}

const G: Record<string, string> = {
  book: '<path d="M4 19.5A2.5 2.5 0 016.5 17H20V3H6.5A2.5 2.5 0 004 5.5zM4 19.5A2.5 2.5 0 006.5 22H20v-5"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6M12 2v3"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  cap: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5M22 9v6"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  pen: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
};
export const icon = (name: string, cls = '') => (G[name] ? `<svg class="hl-i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${G[name]}</svg>` : hIcon(name, cls));

const fm = A.fmtMin;
const pct = (r: number) => `${Math.round(r * 100)}%`;
const dday = (date: string, today: string) => {
  const n = D.diff(today, date);
  return n > 0 ? `D-${n}` : n === 0 ? 'D-DAY' : `D+${-n}`;
};
export const subjOf = (g: GrowthData, id: string | null | undefined): Subject | null => (id ? g.subjects.find((s) => s.id === id) || null : null);
const subjName = (g: GrowthData, id: string | null | undefined) => subjOf(g, id)?.name || '기타';
const dot = (g: GrowthData, id: string | null | undefined) => `<span class="gr-dot c${subjOf(g, id)?.color ?? 'x'}"></span>`;
const activeSubjects = (g: GrowthData) => g.subjects.filter((s) => !s.archivedOn);

export function timerMs(t: Timer | null, now = Date.now()): number {
  if (!t) return 0;
  return t.acc + (t.startedAt ? now - t.startedAt : 0);
}
export function clockText(ms: number) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${h ? `${h}:` : ''}${p(m)}:${p(x)}`;
}

function subjectSelect(g: GrowthData, name: string, sel: string | null, withNone = true) {
  return `<select name="${name}">${withNone ? `<option value="">과목 없음</option>` : ''}${activeSubjects(g).map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`;
}

// ═════════ 오늘 ═════════

function onboarding(g: GrowthData) {
  if (g.prefs.onboardingDismissed) return '';
  const steps = [
    { done: g.subjects.length > 0, label: '공부할 과목 추가하기', act: 'add-subject' },
    { done: g.goals.length > 0, label: '시험이나 자격증 목표 정하기', act: 'tab', tab: 'goals' },
    { done: Object.keys(g.sessions).length > 0, label: '타이머로 오늘 공부 재기', act: null },
  ];
  if (steps.every((s) => s.done)) return '';
  return `
    <section class="hl-card hl-onboarding">
      <div class="hl-head">
        <h2>${icon('sparkle')}성장 기록 시작하기</h2>
        <button class="hl-icon-btn ghost sm" data-gact="dismiss-onboarding" aria-label="안내 닫기">${icon('close')}</button>
      </div>
      <ol class="hl-steps">
        ${steps.map((s, i) => `
          <li class="${s.done ? 'done' : ''}">
            <span class="step-no">${s.done ? icon('check') : i + 1}</span>
            ${s.act && !s.done ? `<button class="hl-link" data-gact="${s.act}" ${s.tab ? `data-tab="${s.tab}"` : ''}>${s.label}</button>` : `<span>${s.label}</span>`}
          </li>`).join('')}
      </ol>
    </section>`;
}

function subjectChips(g: GrowthData, ui: UIState) {
  const subs = activeSubjects(g);
  const chips = subs.map((s) => `<button type="button" class="gr-chip ${ui.subject === s.id ? 'on' : ''}" data-gact="pick-subject" data-id="${s.id}" aria-pressed="${ui.subject === s.id}"><span class="gr-dot c${s.color}"></span>${esc(s.name)}</button>`).join('');
  const add = ui.addSubject
    ? `<form class="gr-subject-form" data-gform="subject"><input name="name" maxlength="20" placeholder="예: 영어, 정보처리기사" aria-label="새 과목 이름" autocomplete="off"><button class="hl-btn sm primary">추가</button><button type="button" class="hl-btn sm" data-gact="cancel-subject">취소</button></form>`
    : `<button type="button" class="gr-chip add" data-gact="add-subject">${icon('plus')}과목</button>`;
  return `<div class="gr-chips">${chips}${add}</div>`;
}

function timerCard(g: GrowthData, ui: UIState, t: Timer | null) {
  const ms = timerMs(t);
  const running = !!t?.startedAt;
  const subj = t ? t.subjectId : ui.subject;
  return `
    <section class="hl-card gr-timer ${running ? 'running' : t ? 'paused' : ''}">
      <div class="hl-head"><h2>${icon('timer')}공부 타이머</h2>${t ? `<span class="hl-badge">${running ? '재는 중' : '멈춤'}</span>` : ''}</div>
      ${t ? `<div class="gr-timer-subj">${dot(g, subj)}${esc(subjName(g, subj))}</div>` : subjectChips(g, ui)}
      <div class="gr-clock" id="gr-clock" aria-live="off">${clockText(ms)}</div>
      <div class="hl-btn-row">
        ${!t ? `<button class="hl-btn primary grow" data-gact="timer-start">${icon('play')}시작</button>` : ''}
        ${running ? `<button class="hl-btn grow" data-gact="timer-pause">${icon('pause')}잠깐 멈춤</button>` : ''}
        ${t && !running ? `<button class="hl-btn grow" data-gact="timer-resume">${icon('play')}이어서</button>` : ''}
        ${t ? `<button class="hl-btn primary grow" data-gact="timer-stop">${icon('check')}끝내고 기록</button>` : ''}
      </div>
      ${t ? `<button class="hl-link danger" data-gact="timer-discard">기록하지 않고 버리기</button>` : `
      <details class="gr-manual">
        <summary>직접 입력하기</summary>
        <form class="hl-form" data-gform="session">
          <div class="two">
            <label>과목${subjectSelect(g, 'subject', ui.subject)}</label>
            <label>시간 (분)<input name="minutes" type="number" inputmode="numeric" min="1" max="1440" placeholder="30"></label>
          </div>
          <div class="hl-chips">${[15, 30, 60, 90].map((m) => `<button type="button" class="hl-chip" data-gact="quick-min" data-v="${m}">${fm(m)}</button>`).join('')}</div>
          <div class="two">
            <label>날짜<input name="date" type="date" value="${D.today()}" max="${D.today()}"></label>
            <label>메모<input name="note" maxlength="60" placeholder="예: 기출 2회"></label>
          </div>
          <button class="hl-btn primary block">기록하기</button>
        </form>
      </details>`}
    </section>`;
}

function todaySummary(g: GrowthData, today: string) {
  const min = A.minutesOn(g, today);
  const goal = g.profile.dailyMin;
  const st = A.streak(g, today);
  const ws = D.weekStart(today);
  const week = A.minutesBetween(g, ws, today);
  const lastWeek = A.minutesBetween(g, D.add(ws, -7), D.add(today, -7));
  const diff = week - lastWeek;
  return `
    <section class="hl-card gr-summary">
      ${ring(Math.min(1, min / goal), 92, 9, { label: `<b>${fm(min)}</b><small>/ ${fm(goal)}</small>`, cls: 'gr-ring' })}
      <dl class="gr-sum-facts">
        <div><dt>${icon('flame')}연속</dt><dd>${st.current}일${st.current && !st.alive ? ' <span class="hl-muted">오늘 하면 이어져요</span>' : ''}</dd></div>
        <div><dt>${icon('calendar')}이번 주</dt><dd>${fm(week)} <span class="hl-muted">${lastWeek || week ? `지난주 같은 때보다 ${diff >= 0 ? '+' : '−'}${fm(Math.abs(diff))}` : ''}</span></dd></div>
        <div><dt>${icon('medal')}최고 기록</dt><dd>${st.best}일 연속</dd></div>
      </dl>
    </section>`;
}

function ddayCard(g: GrowthData, today: string) {
  const list = g.goals.filter((x) => x.status === 'active' && x.date).sort((a, b) => (a.date! < b.date! ? -1 : 1)).slice(0, 3);
  if (!list.length) return '';
  return `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('flag')}다가오는 시험</h2><button class="hl-link" data-gact="tab" data-tab="goals">전체</button></div>
      <ul class="gr-ddays">
        ${list.map((x) => {
          const f = A.goalForecast(g, x, today, 400);
          const todayMin = A.minutesOn(g, today, x.subjectId);
          const need = f.needPerDay;
          return `
          <li>
            <span class="gr-dday ${D.diff(today, x.date!) <= 7 ? 'hot' : ''}">${dday(x.date!, today)}</span>
            <span class="tx"><b>${esc(x.name)}</b>
              <small>${need != null ? `하루 ${fm(need)} 필요, 오늘 ${fm(todayMin)}${todayMin >= need ? ' (충분해요)' : ''}` : f.status === 'done' ? '목표 시간을 다 채웠어요' : `${D.full(x.date!)}`}</small></span>
          </li>`;
        }).join('')}
      </ul>
    </section>`;
}

function plansCard(g: GrowthData, today: string) {
  const items = g.plans[today] || [];
  const carry = A.carryOver(g, today);
  const done = items.filter((x) => x.done).length;
  return `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('list')}오늘 할 공부</h2>${items.length ? `<span class="hl-muted">${done}/${items.length}</span>` : ''}</div>
      ${items.length ? `<ul class="gr-plans">${items.map((x) => `
        <li class="${x.done ? 'done' : ''}">
          <button class="gr-check" data-gact="plan-toggle" data-id="${x.id}" aria-pressed="${x.done}" aria-label="${esc(x.text)} ${x.done ? '완료 취소' : '완료'}">${x.done ? icon('check') : ''}</button>
          <span class="tx">${x.subjectId ? dot(g, x.subjectId) : ''}${esc(x.text)}</span>
          <button class="hl-icon-btn ghost sm danger" data-gact="plan-del" data-id="${x.id}" aria-label="삭제">${icon('close')}</button>
        </li>`).join('')}</ul>` : ''}
      <form class="gr-plan-form" data-gform="plan">
        <input name="text" maxlength="60" placeholder="예: 영단어 50개, 기출 1회" aria-label="할 일" autocomplete="off">
        ${activeSubjects(g).length ? subjectSelect(g, 'subject', null) : ''}
        <button class="hl-btn primary sm" aria-label="추가">${icon('plus')}</button>
      </form>
      ${carry ? `<button class="hl-link" data-gact="carry">${D.short(carry.from)}에 못 끝낸 ${carry.items.length}개 가져오기</button>` : ''}
    </section>`;
}

function sessionsList(g: GrowthData, date: string, title = '오늘 기록') {
  const list = g.sessions[date] || [];
  if (!list.length) return '';
  return `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('check')}${title}</h2><span class="hl-muted">${fm(A.minutesOn(g, date))}</span></div>
      <ul class="gr-sessions">${list.map((s) => `
        <li>${dot(g, s.subjectId)}<span class="tx"><b>${esc(subjName(g, s.subjectId))}</b>${s.note ? ` <small>${esc(s.note)}</small>` : ''}</span>
          <span class="when">${s.at || ''}</span><span class="min">${fm(s.minutes)}</span>
          <button class="hl-icon-btn ghost sm danger" data-gact="session-del" data-date="${date}" data-id="${s.id}" aria-label="기록 삭제">${icon('trash')}</button></li>`).join('')}</ul>
    </section>`;
}

function readingNow(g: GrowthData, today: string) {
  const list = g.books.filter((b) => b.status === 'reading');
  if (!list.length) return '';
  return `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('book')}읽고 있는 책</h2><button class="hl-link" data-gact="tab" data-tab="books">서재</button></div>
      ${list.map((b) => pageForm(b, today)).join('')}
    </section>`;
}

function pageForm(b: Book, today: string) {
  const r = b.totalPages ? b.page / b.totalPages : null;
  const eta = A.bookEta(b, today);
  return `
    <div class="gr-reading">
      <div class="gr-book-title"><b>${esc(b.title)}</b>${b.author ? ` <span class="hl-muted">${esc(b.author)}</span>` : ''}</div>
      ${r != null ? `<div class="hl-meter"><span style="width:${Math.min(100, r * 100)}%"></span></div>` : ''}
      <div class="gr-book-meta">${b.page}${b.totalPages ? ` / ${b.totalPages}쪽 (${pct(r!)})` : '쪽'}${eta ? `, 지금 속도면 ${D.short(eta)}에 다 읽어요` : ''}</div>
      <form class="gr-page-form" data-gform="page" data-id="${b.id}">
        <input name="page" type="number" inputmode="numeric" min="0" ${b.totalPages ? `max="${b.totalPages}"` : ''} placeholder="${b.page}" aria-label="${esc(b.title)} 읽은 쪽">
        <button class="hl-btn sm">몇 쪽까지 읽었어요</button>
      </form>
    </div>`;
}

export function viewToday(g: GrowthData, ui: UIState, timer: Timer | null) {
  const t = D.today();
  return [onboarding(g), timerCard(g, ui, timer), todaySummary(g, t), ddayCard(g, t), plansCard(g, t), sessionsList(g, t), readingNow(g, t)].join('');
}

// ═════════ 기록 ═════════

export function viewRecords(g: GrowthData, ui: UIState) {
  const t = D.today();
  const { first, last } = D.monthBounds(ui.month);
  const lead = (D.dow(first) + 6) % 7;
  const cells: string[] = [];
  for (let i = 0; i < lead; i++) cells.push('<span class="cal-cell out"></span>');
  for (const d of D.range(first, last)) {
    const m = A.minutesOn(g, d);
    const future = d > t;
    cells.push(`<button class="cal-cell l${future ? 0 : A.heatLevel(m, g.profile.dailyMin)} ${d === t ? 'is-today' : ''} ${d === ui.selDay ? 'sel' : ''}" data-gact="sel-day" data-date="${d}" ${future ? 'disabled' : ''} aria-label="${D.label(d)} ${m ? fm(m) : '기록 없음'}">
      <span class="cal-num">${D.parse(d).getDate()}</span><span class="cal-w">${m ? (m >= 60 ? `${(m / 60).toFixed(1).replace(/\.0$/, '')}h` : `${m}m`) : ''}</span></button>`);
  }
  const monthMin = A.minutesBetween(g, first, last);
  const studied = D.range(first, last < t ? last : t).filter((d) => A.minutesOn(g, d) > 0).length;
  const sel = ui.selDay;
  const recent = Object.keys(g.sessions).sort().reverse().slice(0, ui.recordLimit);
  return `
    <section class="hl-card">
      <div class="hl-strip-head">
        <button class="hl-icon-btn" data-gact="month" data-n="-1" aria-label="이전 달">${icon('left')}</button>
        <div class="hl-strip-title"><strong>${ui.month.slice(0, 4)}년 ${+ui.month.slice(5)}월</strong></div>
        <button class="hl-icon-btn" data-gact="month" data-n="1" aria-label="다음 달" ${ui.month >= t.slice(0, 7) ? 'disabled' : ''}>${icon('right')}</button>
      </div>
      <p class="hl-hint top0 gr-month-sum">공부한 날 ${studied}일, 모두 ${fm(monthMin)}</p>
      <div class="hl-cal">${['월', '화', '수', '목', '금', '토', '일'].map((x, i) => `<span class="cal-dow ${i === 6 ? 'sun' : i === 5 ? 'sat' : ''}">${x}</span>`).join('')}${cells.join('')}</div>
      <div class="hl-cal-legend"><span>적게</span>${[0, 1, 2, 3, 4].map((l) => `<i class="sw l${l}"></i>`).join('')}<span>목표 이상</span></div>
    </section>
    ${sel ? sessionsList(g, sel, `${D.label(sel)} 기록`) || `<section class="hl-card"><p class="hl-empty">${D.label(sel)}에는 기록이 없어요.</p></section>` : ''}
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('list')}최근 기록</h2></div>
      ${recent.length ? `<ul class="hl-rec-list">${recent.map((d) => `
        <li><button class="hl-rec gr-rec" data-gact="sel-day" data-date="${d}">
          <span class="d">${D.full(d)}</span>
          <span class="subs">${[...new Set(g.sessions[d].map((s) => s.subjectId))].map((id) => `${dot(g, id)}${esc(subjName(g, id))}`).join(' ')}</span>
          <span class="w">${fm(A.minutesOn(g, d))}</span></button></li>`).join('')}</ul>
        ${Object.keys(g.sessions).length > recent.length ? `<button class="hl-btn block" data-gact="more-records">더 보기</button>` : ''}`
        : `<p class="hl-empty">아직 기록이 없어요. 오늘 탭의 타이머로 시작해 보세요.</p>`}
    </section>`;
}

// ═════════ 통계 ═════════

export function viewStats(g: GrowthData, ui: UIState, links: A.GrowthLink[]) {
  const t = D.today();
  const start = D.add(t, -(ui.range - 1));
  const total = A.minutesBetween(g, start, t);
  const days = D.range(start, t);
  const mins = days.map((d) => A.minutesOn(g, d));
  const studied = mins.filter((m) => m > 0).length;
  const hit = mins.filter((m) => m >= g.profile.dailyMin).length;
  const st = A.streak(g, t);
  const prevTotal = A.minutesBetween(g, D.add(start, -ui.range), D.add(start, -1));
  const subs = A.subjectBreakdown(g, start, t);
  const wk = A.weekdayAvg(g, start, t);
  const wkMax = Math.max(1, ...wk);
  const best = A.bestHours(g, start, t);
  const ws = D.weekStart(t);
  const seg = ([7, 30, 90] as const).map((r) => `<button class="hl-seg-btn ${ui.range === r ? 'on' : ''}" data-gact="range" data-v="${r}" aria-pressed="${ui.range === r}">${r}일</button>`).join('');
  return `
    <div class="hl-seg" role="group" aria-label="기간">${seg}</div>
    <div class="hl-tiles">
      <div class="hl-tile"><span class="t-label">${icon('timer')}모두</span><span class="t-value">${fm(total)}</span><span class="t-sub">${prevTotal ? `앞 ${ui.range}일보다 ${total >= prevTotal ? '+' : '−'}${fm(Math.abs(total - prevTotal))}` : '처음 기간'}</span></div>
      <div class="hl-tile"><span class="t-label">${icon('chart')}하루 평균</span><span class="t-value">${fm(total / ui.range)}</span><span class="t-sub">공부한 날만 ${studied ? fm(total / studied) : '—'}</span></div>
      <div class="hl-tile"><span class="t-label">${icon('target')}목표 달성</span><span class="t-value">${hit}<small>일</small></span><span class="t-sub">공부한 날 ${studied}일</span></div>
      <div class="hl-tile hot"><span class="t-label">${icon('flame', 'flame')}연속</span><span class="t-value">${st.current}<small>일</small></span><span class="t-sub">최고 ${st.best}일</span></div>
    </div>
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('chart')}하루 공부 시간</h2></div>
      ${barChart(days, mins, g.profile.dailyMin)}
      <div class="hl-legend"><span><i class="hl-key gr-key"></i>공부 시간</span><span><i class="hl-key goal"></i>하루 목표 ${fm(g.profile.dailyMin)}</span></div>
    </section>
    ${subs.length ? `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('cap')}과목별</h2></div>
      <ul class="hl-meters">${subs.map((s) => `
        <li><div class="m-head"><span class="m-name">${dot(g, s.subjectId)}${esc(subjName(g, s.subjectId))}</span><span>${fm(s.minutes)} <span class="hl-muted">${pct(s.minutes / Math.max(1, total))}</span></span></div>
        <div class="hl-meter"><span class="gr-bar c${subjOf(g, s.subjectId)?.color ?? 'x'}" style="width:${(s.minutes / subs[0].minutes) * 100}%"></span></div></li>`).join('')}</ul>
    </section>` : ''}
    ${total ? `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('calendar')}요일별 평균</h2></div>
      <div class="gr-wk">${wk.map((m, i) => `<div class="col"><span class="v">${m >= 1 ? Math.round(m) : ''}</span><span class="b" style="height:${(m / wkMax) * 100}%"></span><span class="l">${'월화수목금토일'[i]}</span></div>`).join('')}</div>
      <p class="hl-hint">${weekdayNote(wk)}${best ? ` 타이머 기록으로 보면 <b>${best.hour}시~${(best.hour + 2) % 24}시</b>에 가장 많이 했어요 (${pct(best.share)}).` : ''}</p>
    </section>` : ''}
    ${links.length ? `
    <section class="hl-card hl-insights hl-moneylink">
      <div class="hl-head"><h2>${icon('link')}잠, 돈과 함께 보기</h2></div>
      <ul>${links.map((l) => `<li class="${l.tone || ''}"><span><b>${esc(l.title)}</b>${esc(l.text)}</span></li>`).join('')}</ul>
    </section>` : ''}
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('pen')}이번 주 돌아보기</h2><span class="hl-muted">${D.short(ws)} ~ ${D.short(D.add(ws, 6))}</span></div>
      <textarea class="hl-note" data-gact="review" data-week="${ws}" maxlength="1000" placeholder="잘한 것, 아쉬운 것, 다음 주에 바꿀 것 한 가지">${esc(g.reviews[ws] || '')}</textarea>
      ${pastReviews(g, ws)}
    </section>`;
}

function weekdayNote(wk: number[]) {
  const order = wk.map((m, i) => [m, i] as const).sort((a, b) => b[0] - a[0]);
  if (order[0][0] <= 0) return '';
  const names = '월화수목금토일';
  const top = names[order[0][1]];
  const low = order[6][0] < order[0][0] * 0.35 ? names[order[6][1]] : null;
  return `${top}요일에 가장 많이 해요.${low ? ` ${low}요일은 적은 편이에요.` : ''}`;
}

function pastReviews(g: GrowthData, ws: string) {
  const past = Object.keys(g.reviews).filter((k) => k < ws).sort().reverse().slice(0, 4);
  if (!past.length) return '';
  return `<details class="gr-past"><summary>지난 회고 ${past.length}개</summary>${past.map((k) => `<div class="gr-past-item"><b>${D.short(k)} 주</b><p>${esc(g.reviews[k])}</p></div>`).join('')}</details>`;
}

function barChart(days: string[], mins: number[], goal: number) {
  const W = 320, H = 120, pad = 18;
  const n = days.length;
  const max = Math.max(goal * 1.15, ...mins, 1);
  const bw = (W - 4) / n;
  const y = (v: number) => H - pad - (v / max) * (H - pad - 6);
  const bars = mins.map((m, i) => (m > 0 ? `<rect class="gr-b ${m >= goal ? 'hit' : ''}" x="${(2 + i * bw + bw * 0.15).toFixed(1)}" y="${y(m).toFixed(1)}" width="${Math.max(1, bw * 0.7).toFixed(1)}" height="${(H - pad - y(m)).toFixed(1)}" rx="${Math.min(3, bw * 0.3).toFixed(1)}"><title>${D.label(days[i])} ${fm(m)}</title></rect>` : '')).join('');
  const step = n <= 7 ? 1 : n <= 30 ? 7 : 30;
  const labels = days.map((d, i) => ((n - 1 - i) % step === 0 ? `<text class="axis" x="${(2 + i * bw + bw / 2).toFixed(1)}" y="${H - 3}" text-anchor="middle">${n <= 7 ? '월화수목금토일'[(D.dow(d) + 6) % 7] : D.short(d)}</text>` : '')).join('');
  return `<div class="hl-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="하루 공부 시간 막대 그래프">
    <line class="grid" x1="0" x2="${W}" y1="${H - pad}" y2="${H - pad}"/>
    ${bars}<line class="goal-line" x1="0" x2="${W}" y1="${y(goal).toFixed(1)}" y2="${y(goal).toFixed(1)}"/>${labels}</svg></div>`;
}

// ═════════ 목표 ═════════

const KIND_LABEL = { exam: '시험, 자격증', hours: '공부 시간', custom: '기타 목표' } as const;
const KIND_TAG = { exam: '시험 준비', hours: '공부 시간 목표', custom: '목표' } as const;
/** 확률: 0%, 100%로 단정하지 않는다 */
const prob = (p: number) => (p < 0.01 ? '1% 미만' : p > 0.99 ? '99% 이상' : pct(p));
const STATUS_LABEL = { passed: '합격', failed: '불합격', done: '완료', dropped: '그만둠', active: '진행 중' } as const;

function goalCard(g: GrowthData, x: Goal, today: string) {
  const f = A.goalForecast(g, x, today);
  const tone = { done: 'good', good: 'good', tight: 'warn', behind: 'bad', over: 'warn', none: '' }[f.status];
  const verdict = {
    done: '목표 시간을 다 채웠어요.',
    good: '지금처럼만 하면 넉넉해요.',
    tight: '지금 속도로는 빠듯해요. 하루 조금씩 더 해 보세요.',
    behind: '지금 속도로는 모자라요. 계획을 다시 잡아 볼까요?',
    over: '시험일이 됐어요. 결과를 남겨 주세요.',
    none: '',
  }[f.status];
  const stepsDone = x.steps.filter((s) => s.done).length;
  return `
    <section class="hl-card gr-goal">
      <div class="hl-head">
        <div><span class="gr-kind">${KIND_TAG[x.kind]}${x.subjectId ? `, ${esc(subjName(g, x.subjectId))} 과목` : ''}</span><h2 class="gr-goal-name">${esc(x.name)}</h2></div>
        ${x.date ? `<span class="gr-dday ${D.diff(today, x.date) <= 7 ? 'hot' : ''}">${dday(x.date, today)}</span>` : ''}
      </div>
      ${f.targetMin ? `
        <div class="hl-meter"><span class="${tone}" style="width:${Math.min(100, (f.studiedMin / f.targetMin) * 100)}%"></span></div>
        <div class="gr-goal-nums"><b>${fm(f.studiedMin)}</b> / ${fm(f.targetMin)}${f.band ? `<span class="hl-muted">시험 전날까지 ${fm(f.band[0])}~${fm(f.band[1])} 예상</span>` : ''}</div>` : `<div class="gr-goal-nums">지금까지 <b>${fm(f.studiedMin)}</b> 공부했어요</div>`}
      <dl class="hl-facts">
        ${x.date ? `<div><dt>${x.kind === 'exam' ? '시험일' : '마감'}</dt><dd>${D.full(x.date)}</dd></div>` : ''}
        ${f.needPerDay != null ? `<div><dt>하루에 필요한 시간</dt><dd>${fm(f.needPerDay)}</dd></div>` : ''}
        ${f.pace != null ? `<div><dt>최근 4주 하루 평균</dt><dd>${fm(f.pace)}</dd></div>` : ''}
        ${f.p != null ? `<div><dt>목표 시간을 채울 확률</dt><dd class="gr-p ${tone}">${prob(f.p)}</dd></div>` : ''}
        ${f.eta && f.status !== 'done' ? `<div><dt>지금 속도로 다 채우는 날</dt><dd>${D.full(f.eta)}${x.date && f.eta >= x.date ? ' <span class="hl-muted">시험 뒤</span>' : ''}</dd></div>` : ''}
      </dl>
      ${verdict ? `<p class="gr-verdict ${tone}">${verdict}</p>` : ''}
      ${f.targetMin && f.pace == null ? `<p class="hl-hint">1주일쯤 기록이 쌓이면 달성 확률을 계산해 드려요.</p>` : ''}
      <div class="gr-steps">
        <div class="lbl">단계${x.steps.length ? ` ${stepsDone}/${x.steps.length}` : ''}</div>
        <ul>${x.steps.map((s) => `<li class="${s.done ? 'done' : ''}"><button class="gr-check" data-gact="step-toggle" data-goal="${x.id}" data-id="${s.id}" aria-pressed="${s.done}" aria-label="${esc(s.text)}">${s.done ? icon('check') : ''}</button><span class="tx">${esc(s.text)}</span><button class="hl-icon-btn ghost sm danger" data-gact="step-del" data-goal="${x.id}" data-id="${s.id}" aria-label="단계 삭제">${icon('close')}</button></li>`).join('')}</ul>
        <form class="gr-plan-form" data-gform="step" data-goal="${x.id}"><input name="text" maxlength="40" placeholder="${x.kind === 'exam' ? '예: 필기 접수, 기출 5회독, 실기' : '예: 1단원 끝내기'}" aria-label="단계 추가" autocomplete="off"><button class="hl-btn sm" aria-label="단계 추가">${icon('plus')}</button></form>
      </div>
      <div class="hl-btn-row">
        ${x.kind === 'exam' ? `<button class="hl-btn sm grow primary" data-gact="goal-close" data-id="${x.id}" data-v="passed">합격</button><button class="hl-btn sm grow" data-gact="goal-close" data-id="${x.id}" data-v="failed">불합격</button>`
          : `<button class="hl-btn sm grow primary" data-gact="goal-close" data-id="${x.id}" data-v="done">완료</button>`}
        <button class="hl-btn sm" data-gact="goal-edit" data-id="${x.id}">${icon('edit')}수정</button>
        <button class="hl-btn sm" data-gact="goal-close" data-id="${x.id}" data-v="dropped">그만두기</button>
      </div>
    </section>`;
}

function goalForm(g: GrowthData, x: Goal | null) {
  const kind = x?.kind || 'exam';
  return `
    <section class="hl-card" id="gr-goal-form">
      <div class="hl-head"><h2>${icon('flag')}${x ? '목표 수정' : '새 목표'}</h2></div>
      <form class="hl-form" data-gform="goal">
        <label>종류<select name="kind">${(['exam', 'hours', 'custom'] as const).map((k) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${KIND_LABEL[k]}</option>`).join('')}</select></label>
        <label>이름<input name="name" maxlength="40" required value="${esc(x?.name || '')}" placeholder="예: 정보처리기사 필기, 토익 850"></label>
        <div class="two">
          <label>날짜 (시험일, 마감)<input name="date" type="date" value="${x?.date || ''}"></label>
          <label>목표 공부 시간<input name="hours" type="number" inputmode="decimal" min="1" step="1" value="${x?.targetHours ?? ''}" placeholder="예: 100"></label>
        </div>
        <label>어떤 공부를 셀까요${subjectSelect(g, 'subject', x?.subjectId ?? null, false).replace('<select name="subject">', `<select name="subject"><option value="">모든 공부</option><option value="__new">이름과 같은 새 과목 만들기</option>`)}</label>
        <p class="hl-hint">목표를 만든 날부터 이 과목 공부 시간을 모아 목표 시간과 비교해요. 시험 준비 시간은 보통 기사 필기 60~100시간, 토익 900은 150~300시간쯤 잡아요.</p>
        <div class="hl-btn-row"><button class="hl-btn primary grow">${x ? '저장' : '목표 추가'}</button><button type="button" class="hl-btn" data-gact="goal-cancel">취소</button></div>
      </form>
    </section>`;
}

function settingsCard(g: GrowthData, sync: string) {
  return `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('gear')}성장 설정</h2></div>
      <form class="hl-form" data-gform="profile">
        <div class="two">
          <label>하루 목표 공부 (분)<input name="dailyMin" type="number" inputmode="numeric" min="5" max="1440" step="5" value="${g.profile.dailyMin}"></label>
          <label>올해 읽을 책 (권)<input name="yearBooks" type="number" inputmode="numeric" min="0" max="500" value="${g.profile.yearBooks}"></label>
        </div>
        <button class="hl-btn primary">저장</button>
      </form>
      <div class="gr-subjects">
        <div class="lbl">과목</div>
        ${g.subjects.length ? `<ul>${g.subjects.filter((s) => !s.archivedOn).map((s) => `<li><span class="gr-dot c${s.color}"></span><input value="${esc(s.name)}" maxlength="20" data-gact="subject-rename" data-id="${s.id}" aria-label="과목 이름"><button class="hl-icon-btn ghost sm" data-gact="subject-color" data-id="${s.id}" aria-label="색 바꾸기"><span class="gr-dot c${s.color} big"></span></button><button class="hl-icon-btn ghost sm danger" data-gact="subject-del" data-id="${s.id}" aria-label="과목 삭제">${icon('trash')}</button></li>`).join('')}</ul>` : '<p class="hl-muted">아직 과목이 없어요.</p>'}
        <button class="hl-link" data-gact="add-subject-here">+ 과목 추가</button>
      </div>
      <p class="hl-hint" id="gr-sync">${esc(sync)}</p>
      <div class="hl-btn-row">
        <button class="hl-btn sm" data-gact="export">${icon('download')}백업 저장</button>
        <label class="hl-btn sm">${icon('upload')}백업 불러오기<input type="file" accept="application/json,.json" data-gact="import" hidden></label>
      </div>
      <button class="hl-link danger" data-gact="reset">성장 기록 모두 지우기</button>
    </section>`;
}

export function viewGoals(g: GrowthData, ui: UIState, sync: string) {
  const t = D.today();
  const active = g.goals.filter((x) => x.status === 'active').sort((a, b) => (a.date || '9999') < (b.date || '9999') ? -1 : 1);
  const closed = g.goals.filter((x) => x.status !== 'active').sort((a, b) => ((a.closedOn || '') < (b.closedOn || '') ? 1 : -1));
  const editing = ui.editingGoal ? g.goals.find((x) => x.id === ui.editingGoal) || null : null;
  const certs = closed.filter((x) => x.status === 'passed');
  return `
    ${ui.goalForm || editing ? goalForm(g, editing) : `<button class="hl-btn primary block gr-add" data-gact="goal-new">${icon('plus')}시험, 자격증, 공부 목표 추가</button>`}
    ${active.map((x) => (x.id === ui.editingGoal ? '' : goalCard(g, x, t))).join('')}
    ${!active.length && !ui.goalForm ? `<section class="hl-card"><div class="hl-empty-state">${icon('cap', 'big')}<p>준비 중인 시험이나 자격증을 넣어 보세요.<br>D-day, 하루에 필요한 공부 시간, 합격선까지 채울 확률을 알려 드려요.</p></div></section>` : ''}
    ${certs.length ? `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('medal')}취득한 자격증</h2><span class="hl-muted">${certs.length}개</span></div>
      <ul class="gr-certs">${certs.map((x) => `<li><b>${esc(x.name)}</b><span class="hl-muted">${x.closedOn ? D.full(x.closedOn) : ''}</span></li>`).join('')}</ul>
    </section>` : ''}
    ${closed.length > certs.length ? `
    <details class="hl-card gr-past">
      <summary>지난 목표 ${closed.length - certs.length}개</summary>
      <ul class="gr-certs">${closed.filter((x) => x.status !== 'passed').map((x) => `<li><b>${esc(x.name)}</b><span class="gr-st ${x.status}">${STATUS_LABEL[x.status]}</span><button class="hl-link" data-gact="goal-reopen" data-id="${x.id}">다시 열기</button></li>`).join('')}</ul>
    </details>` : ''}
    ${settingsCard(g, sync)}`;
}

// ═════════ 독서 ═════════

function stars(b: Book) {
  return `<span class="gr-stars" role="group" aria-label="별점">${[1, 2, 3, 4, 5].map((v) => `<button class="${(b.rating || 0) >= v ? 'on' : ''}" data-gact="rate" data-id="${b.id}" data-v="${v}" aria-label="${v}점">${icon('star')}</button>`).join('')}</span>`;
}

function bookRow(b: Book, today: string) {
  if (b.status === 'reading') {
    return `<li class="gr-book">${pageForm(b, today)}
      <div class="gr-book-acts"><button class="hl-btn sm primary" data-gact="book-finish" data-id="${b.id}">${icon('check')}다 읽음</button><button class="hl-btn sm" data-gact="book-drop" data-id="${b.id}">그만 읽기</button><button class="hl-icon-btn ghost sm danger" data-gact="book-del" data-id="${b.id}" aria-label="삭제">${icon('trash')}</button></div></li>`;
  }
  if (b.status === 'want') {
    return `<li class="gr-book"><div class="gr-book-title"><b>${esc(b.title)}</b>${b.author ? ` <span class="hl-muted">${esc(b.author)}</span>` : ''}</div>
      <div class="gr-book-acts"><button class="hl-btn sm primary" data-gact="book-start" data-id="${b.id}">${icon('play')}읽기 시작</button><button class="hl-icon-btn ghost sm danger" data-gact="book-del" data-id="${b.id}" aria-label="삭제">${icon('trash')}</button></div></li>`;
  }
  const took = b.startedOn && b.finishedOn ? D.diff(b.startedOn, b.finishedOn) + 1 : null;
  return `<li class="gr-book done"><div class="gr-book-title"><b>${esc(b.title)}</b>${b.author ? ` <span class="hl-muted">${esc(b.author)}</span>` : ''}</div>
    <div class="gr-book-meta">${b.status === 'dropped' ? '그만 읽음' : `${b.finishedOn ? D.full(b.finishedOn) : ''} 완독${took ? `, ${took}일 걸림` : ''}`}</div>
    ${b.status === 'done' ? stars(b) : ''}
    <textarea class="hl-note" data-gact="book-note" data-id="${b.id}" maxlength="500" placeholder="기억하고 싶은 한 줄">${esc(b.note || '')}</textarea>
    <div class="gr-book-acts"><button class="hl-link" data-gact="book-reread" data-id="${b.id}">다시 읽기</button><button class="hl-icon-btn ghost sm danger" data-gact="book-del" data-id="${b.id}" aria-label="삭제">${icon('trash')}</button></div></li>`;
}

export function viewBooks(g: GrowthData, ui: UIState) {
  const t = D.today();
  const y = A.yearBooks(g, t);
  const lists = {
    reading: g.books.filter((b) => b.status === 'reading'),
    want: g.books.filter((b) => b.status === 'want'),
    done: g.books.filter((b) => b.status === 'done' || b.status === 'dropped').sort((a, b) => ((a.finishedOn || '') < (b.finishedOn || '') ? 1 : -1)),
  };
  const cur = lists[ui.bookFilter];
  const seg = ([['reading', '읽는 중'], ['want', '읽을 책'], ['done', '다 읽음']] as const)
    .map(([k, l]) => `<button class="hl-seg-btn ${ui.bookFilter === k ? 'on' : ''}" data-gact="book-filter" data-v="${k}" aria-pressed="${ui.bookFilter === k}">${l} ${lists[k].length || ''}</button>`).join('');
  const yr = t.slice(0, 4);
  return `
    <section class="hl-card gr-year">
      <div class="hl-head"><h2>${icon('book')}${yr}년 독서</h2><span class="hl-muted">목표 ${y.target}권</span></div>
      <div class="gr-goal-nums"><b>${y.done}권</b> 읽었어요${y.expected != null ? `<span class="hl-muted">연말까지 약 ${y.expected.toFixed(1)}권 예상</span>` : ''}</div>
      ${y.target ? `<div class="hl-meter"><span class="${y.done >= y.target ? 'good' : ''}" style="width:${Math.min(100, (y.done / y.target) * 100)}%"></span></div>` : ''}
      <p class="hl-hint">${y.done >= y.target && y.target ? '올해 목표를 채웠어요.' : y.everyDays ? `남은 기간에 <b>${Math.max(1, Math.floor(y.everyDays))}일에 한 권</b>씩 읽으면 목표를 채워요.` : ''}${y.p != null && y.done < y.target ? ` 지금 속도로 목표를 채울 확률은 <b>${prob(y.p)}</b>예요.` : ''}</p>
    </section>
    ${ui.bookForm ? `
    <section class="hl-card">
      <div class="hl-head"><h2>${icon('plus')}책 추가</h2></div>
      <form class="hl-form" data-gform="book">
        <label>제목<input name="title" maxlength="80" required placeholder="예: 총, 균, 쇠"></label>
        <div class="two"><label>지은이<input name="author" maxlength="40"></label><label>전체 쪽수<input name="pages" type="number" inputmode="numeric" min="1" placeholder="예: 480"></label></div>
        <label>상태<select name="status"><option value="reading">지금 읽는 중</option><option value="want">읽을 책</option><option value="done">다 읽음</option></select></label>
        <div class="hl-btn-row"><button class="hl-btn primary grow">추가</button><button type="button" class="hl-btn" data-gact="book-cancel">취소</button></div>
      </form>
    </section>` : `<button class="hl-btn primary block gr-add" data-gact="book-new">${icon('plus')}책 추가</button>`}
    <div class="hl-seg" role="group" aria-label="책 목록">${seg}</div>
    <section class="hl-card">
      ${cur.length ? `<ul class="gr-books">${cur.map((b) => bookRow(b, t)).join('')}</ul>` : `<p class="hl-empty">${{ reading: '지금 읽는 책이 없어요.', want: '읽고 싶은 책을 모아 두세요.', done: '다 읽은 책이 여기에 쌓여요.' }[ui.bookFilter]}</p>`}
    </section>`;
}

// ═════════ 자금 홈 위젯 ═════════

export function homeWidget(g: GrowthData) {
  const t = D.today();
  const min = A.minutesOn(g, t);
  const st = A.streak(g, t);
  const next = g.goals.filter((x) => x.status === 'active' && x.date && x.date >= t).sort((a, b) => (a.date! < b.date! ? -1 : 1))[0];
  const book = g.books.find((b) => b.status === 'reading');
  if (!hasAny(g)) return '';
  return `
    <button class="hl-home-widget gr-home-widget" data-gact="open-growth" aria-label="성장으로 이동">
      ${ring(Math.min(1, min / g.profile.dailyMin), 52, 6, { label: icon('cap'), cls: 'gr-ring' })}
      <span class="txt">
        <span class="ttl">오늘의 성장</span>
        <span class="row">공부 ${fm(min)} / ${fm(g.profile.dailyMin)}${st.current ? `, 연속 ${st.current}일` : ''}</span>
        <span class="row">${next ? `${esc(next.name)} ${dday(next.date!, t)}` : book ? `${esc(book.title)} ${book.totalPages ? pct(book.page / book.totalPages) : `${book.page}쪽`}` : '오늘 할 공부를 정해 보세요'}</span>
      </span>
      <span class="go">${icon('right')}</span>
    </button>`;
}

function hasAny(g: GrowthData) {
  return g.subjects.length > 0 || Object.keys(g.sessions).length > 0 || g.goals.length > 0 || g.books.length > 0;
}
