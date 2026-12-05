// ════════════════════════════════════════════════════════
// firstRunView.ts — 60초 시작 화면과 허브의 첫 발견 카드
//  처음 로그인한 새 계정에만, 한 번만 띄운다. 끝내거나 건너뛰면 계정별로 기록해 다시 띄우지 않는다.
//  계산은 firstRun.ts (순수 함수).
// ════════════════════════════════════════════════════════
import './styles/firstrun.css';
import * as FR from './firstRun';
import * as D from './health/date';
import { projection, weightSeries } from './health/analytics';
import { hasContent as healthHas } from './health/model';
import { hasContent as growthHas } from './growth/model';
import { getHealth, getSyncState as healthSync } from './health/store';
import { getGrowth, getGrowthSyncState, setDailyStudyGoal, openStudyTimer } from './growth';
import { setWeightAndGoal, openHealth } from './health';
import { state, save } from './state';
import { onboardActive } from './onboard';
import { enterMoney } from './space';
import { isDemo } from './demo/mode';
import { escapeHtml, toast } from './utils';
import { seal, sealInk, stamp, SEAL_META } from './seal';

type SpaceKey = FR.SpaceKey;

const uidNow = (): string | null => {
  try { return localStorage.getItem('cashflow_uid'); } catch { return null; }
};

export function readRecord(uid = uidNow()): FR.FirstRunRecord | null {
  if (!uid) return null;
  try { return FR.parseFirstRun(localStorage.getItem(FR.firstRunKey(uid))); } catch { return null; }
}

function writeRecord(rec: FR.FirstRunRecord, uid = uidNow()) {
  if (!uid) return;
  try { localStorage.setItem(FR.firstRunKey(uid), JSON.stringify(rec)); } catch { /* 저장 불가 */ }
}

const hasMoney = () => !!state.balance || (state.entries || []).length > 0 || Object.keys(state.ledgerData || {}).length > 0;

/** 허브 문 순서 (허브가 부른다) */
export function orderDoors<T extends SpaceKey>(base: readonly T[]): T[] {
  const rec = readRecord();
  return FR.orderSpaces(base, rec?.spaces) as T[];
}

// ───────── 띄울지 정하기 ─────────

let started = false;

/**
 * 로그인 직후(또는 저장 데이터로 바로 시작한 뒤) 부른다.
 * 건강, 성장 기록은 클라우드에서 늦게 올 수 있어 첫 동기화를 잠깐 기다렸다 정한다.
 */
export function maybeStartFirstRun(onDone: () => void): void {
  if (started || isDemo()) return;
  const uid = uidNow();
  if (!uid) return;
  const rec = readRecord(uid);
  if (rec?.done || !onboardActive()) return;
  started = true;
  const t0 = Date.now();
  const tick = () => {
    if (uidNow() !== uid) { started = false; return; }
    const waiting = healthSync() === 'syncing' || getGrowthSyncState() === 'syncing';
    if (waiting && Date.now() - t0 < 6000) { setTimeout(tick, 250); return; }
    const show = FR.shouldShowFirstRun({
      demo: isDemo(),
      record: readRecord(uid),
      onboard: onboardActive() ? 'on' : 'off',
      hasMoney: hasMoney(),
      hasHealth: healthHas(getHealth()),
      hasGrowth: growthHas(getGrowth()),
    });
    if (!show) {
      // 이미 기록이 있는 계정: 다시는 묻지 않는다
      if (hasMoney() || healthHas(getHealth()) || growthHas(getGrowth())) writeRecord({ ...(readRecord(uid) || {}), done: true }, uid);
      return;
    }
    openFlow(uid, onDone);
  };
  setTimeout(tick, 300);
}

// ───────── 60초 시작 화면 ─────────

const PICKS: { key: SpaceKey; name: string; desc: string }[] = [
  { key: 'growth', name: '공부', desc: '공부 시간, 복습 카드, 자격증' },
  { key: 'money', name: '돈', desc: '잔고, 월급날까지 쓸 돈, 1년 흐름' },
  { key: 'health', name: '몸', desc: '체중 추세, 운동, 물과 잠' },
];

const STUDY_CHIPS = [30, 60, 90, 120];

interface Flow {
  uid: string;
  el: HTMLElement;
  chosen: SpaceKey[];
  /** 2단계에서 지금 묻는 공간 순번 */
  q: number;
  payday: number | null;
  onDone: () => void;
}

const digits = (s: string) => s.replace(/[^0-9]/g, '');
const decimal = (s: string) => {
  const t = s.replace(/[^0-9.]/g, '');
  const i = t.indexOf('.');
  return i < 0 ? t : t.slice(0, i + 1) + t.slice(i + 1).replace(/\./g, '');
};
const fmtWon = (s: string) => (s ? Number(s).toLocaleString('ko-KR') : '');

function progress(step: 1 | 2 | 3, sub?: { i: number; n: number }): string {
  const label = step === 1 ? '무엇부터' : step === 2 ? (sub && sub.n > 1 ? `질문 ${sub.i + 1}/${sub.n}` : '질문 하나') : '시작';
  return `<div class="fr-prog" aria-label="3단계 중 ${step}단계">
    ${[1, 2, 3].map((s) => `<i class="${s < step ? 'done' : s === step ? 'on' : ''}"></i>`).join('')}
    <span>${step}/3 ${label}</span>
  </div>`;
}

function shell(f: Flow, body: string, foot: string, step: 1 | 2 | 3, sub?: { i: number; n: number }) {
  f.el.innerHTML = `<div class="fr-panel">
    <div class="fr-top">${progress(step, sub)}<button type="button" class="fr-skip" data-fr="skip">건너뛰기</button></div>
    <div class="fr-body">${body}</div>
    <div class="fr-foot">${foot}</div>
  </div>`;
  const first = f.el.querySelector<HTMLElement>('[data-autofocus]');
  if (first) setTimeout(() => first.focus({ preventScroll: true }), 220);
  else f.el.querySelector<HTMLElement>('.fr-h')?.focus({ preventScroll: true });
}

function renderPick(f: Flow) {
  const body = `<h2 class="fr-h" id="fr-title" tabindex="-1">무엇부터 챙길까요?</h2>
    <p class="fr-p">고른 순서대로 홈 맨 앞에 놓아 드려요. 여러 개 골라도 돼요.</p>
    <div class="fr-picks" role="group" aria-labelledby="fr-title">
      ${PICKS.map((p) => {
        const at = f.chosen.indexOf(p.key);
        return `<button type="button" class="fr-pick sp-${p.key}${at >= 0 ? ' on' : ''}" data-pick="${p.key}" aria-pressed="${at >= 0}">
          ${seal(p.key, { size: 'l', solid: at >= 0, cls: 'fr-seal' })}
          <span class="fr-pick-tx"><b>${p.name}<span class="fr-read" aria-hidden="true">${sealInk(p.key)} ${SEAL_META[p.key].reading}</span></b><small>${p.desc}</small></span>
          <span class="fr-order" aria-hidden="true">${at >= 0 ? at + 1 : ''}</span>
        </button>`;
      }).join('')}
    </div>
    <p class="fr-hint fr-seal-hint">세 도장은 앱 어디서나 이 세 공간을 가리켜요. 길게 누르면 뜻이 나와요.</p>`;
  const foot = `<button type="button" class="fr-primary" data-fr="next" ${f.chosen.length ? '' : 'disabled'}>다음</button>`;
  shell(f, body, foot, 1);
}

function renderQuestion(f: Flow) {
  const space = f.chosen[f.q];
  const sub = { i: f.q, n: f.chosen.length };
  const last = f.q === f.chosen.length - 1;
  const nextLabel = last ? '시작하기' : '다음';
  let body = '';
  if (space === 'money') {
    body = `${seal('money', { size: 'xl', solid: true, cls: 'fr-seal' })}
      <h2 class="fr-h" tabindex="-1">지금 통장 잔고와 월급날을 알려 주세요</h2>
      <p class="fr-p">월급날까지 하루에 얼마 쓸 수 있는지 바로 계산해요.</p>
      <label class="fr-field"><span class="fr-label">지금 잔고</span>
        <span class="fr-input"><input id="fr-balance" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" placeholder="1,500,000" data-autofocus><em>원</em></span></label>
      <label class="fr-field"><span class="fr-label">월급날</span>
        <span class="fr-input"><input id="fr-payday" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" value="${f.payday ?? 25}" maxlength="2"><em>일</em></span></label>
      <p class="fr-hint">월급날이 말일이면 31을 적어 주세요.</p>`;
  } else if (space === 'health') {
    body = `${seal('health', { size: 'xl', solid: true, cls: 'fr-seal' })}
      <h2 class="fr-h" tabindex="-1">지금 체중과 목표 체중은요?</h2>
      <p class="fr-p">목표까지 남은 무게와 걸리는 시간을 바로 보여 드려요.</p>
      <label class="fr-field"><span class="fr-label">지금 체중</span>
        <span class="fr-input"><input id="fr-weight" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" placeholder="68.5" data-autofocus><em>kg</em></span></label>
      <label class="fr-field"><span class="fr-label">목표 체중</span>
        <span class="fr-input"><input id="fr-goal" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="65"><em>kg</em></span></label>
      <p class="fr-hint">기록은 나만 봐요. 숫자는 언제든 바꿀 수 있어요.</p>`;
  } else {
    body = `${seal('growth', { size: 'xl', solid: true, cls: 'fr-seal' })}
      <h2 class="fr-h" tabindex="-1">하루에 얼마나 공부할까요?</h2>
      <p class="fr-p">하루 목표를 정하면 오늘 얼마나 남았는지 홈에서 보여 드려요.</p>
      <div class="fr-chips" role="radiogroup" aria-label="하루 공부 목표">
        ${STUDY_CHIPS.map((m) => `<button type="button" class="fr-chip${m === 60 ? ' on' : ''}" data-min="${m}" role="radio" aria-checked="${m === 60}">${FR.fmtMinutes(m)}</button>`).join('')}
      </div>
      <label class="fr-field"><span class="fr-label">직접 적기</span>
        <span class="fr-input"><input id="fr-study" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" value="60" maxlength="4"><em>분</em></span></label>`;
  }
  const foot = `<button type="button" class="fr-primary" data-fr="answer">${nextLabel}</button>
    <button type="button" class="fr-later" data-fr="later">나중에</button>`;
  shell(f, body, foot, 2, sub);
  validate(f);
}

/** 지금 질문의 답이 쓸 만한지. 쓸 수 없으면 null */
function readAnswer(f: Flow): (() => void) | null {
  const v = (id: string) => (f.el.querySelector<HTMLInputElement>(`#${id}`)?.value || '').trim();
  const space = f.chosen[f.q];
  if (space === 'money') {
    const bal = Number(digits(v('fr-balance')));
    const day = Number(digits(v('fr-payday')));
    if (!(bal > 0) || !(day >= 1 && day <= 31)) return null;
    return () => {
      state.balance = Math.min(bal, 99_999_999_999);
      save();
      f.payday = day;
    };
  }
  if (space === 'health') {
    const w = Number(v('fr-weight'));
    const g = Number(v('fr-goal'));
    if (!(w >= 20 && w <= 300) || !(g >= 20 && g <= 300)) return null;
    return () => setWeightAndGoal(Math.round(w * 10) / 10, Math.round(g * 10) / 10);
  }
  const m = Number(digits(v('fr-study')));
  if (!(m >= 5 && m <= 1440)) return null;
  return () => setDailyStudyGoal(m);
}

function validate(f: Flow) {
  const btn = f.el.querySelector<HTMLButtonElement>('[data-fr="answer"]');
  if (btn) btn.disabled = !readAnswer(f);
}

function nextQuestion(f: Flow) {
  if (f.q < f.chosen.length - 1) { f.q++; renderQuestion(f); return; }
  finish(f, false);
}

function close(f: Flow) {
  f.el.classList.add('out');
  document.body.classList.remove('fr-open');
  setTimeout(() => f.el.remove(), 260);
}

function finish(f: Flow, skipped: boolean) {
  writeRecord({
    done: true,
    spaces: f.chosen,
    ...(f.payday ? { payday: f.payday } : {}),
    at: D.today(),
  }, f.uid);
  close(f);
  f.onDone();
  document.dispatchEvent(new CustomEvent('dash:refresh'));
  if (skipped) toast('언제든 각 공간에서 시작할 수 있어요');
  else requestAnimationFrame(() => {
    const card = document.getElementById('hub-first');
    card?.classList.add('fresh');
    // 시작을 마친 순간: 고른 공간의 도장을 차례로 한 번씩 찍는다
    card?.querySelectorAll('.seal').forEach((s, i) => stamp(s, 380 + i * 160));
  });
}

function openFlow(uid: string, onDone: () => void) {
  document.getElementById('fr')?.remove();
  const el = document.createElement('div');
  el.id = 'fr';
  el.className = 'fr';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', '60초 시작');
  document.body.appendChild(el);
  document.body.classList.add('fr-open');
  const f: Flow = { uid, el, chosen: [], q: 0, payday: null, onDone };
  renderPick(f);

  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const pick = t.closest<HTMLElement>('[data-pick]');
    if (pick) {
      const k = pick.dataset.pick as SpaceKey;
      f.chosen = f.chosen.includes(k) ? f.chosen.filter((x) => x !== k) : [...f.chosen, k];
      renderPick(f);
      el.querySelector<HTMLElement>(`[data-pick="${k}"]`)?.focus({ preventScroll: true });
      return;
    }
    const chip = t.closest<HTMLElement>('[data-min]');
    if (chip) {
      el.querySelectorAll<HTMLElement>('[data-min]').forEach((c) => { const on = c === chip; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); });
      const inp = el.querySelector<HTMLInputElement>('#fr-study');
      if (inp) inp.value = chip.dataset.min || '60';
      validate(f);
      return;
    }
    const act = t.closest<HTMLElement>('[data-fr]')?.dataset.fr;
    if (act === 'skip') finish(f, true);
    else if (act === 'next' && f.chosen.length) { f.q = 0; renderQuestion(f); }
    else if (act === 'later') nextQuestion(f);
    else if (act === 'answer') {
      const apply = readAnswer(f);
      if (!apply) return;
      try { apply(); } catch (err) { console.warn('첫 설정 저장 실패:', err); }
      nextQuestion(f);
    }
  });

  el.addEventListener('input', (e) => {
    const inp = e.target as HTMLInputElement;
    if (inp.id === 'fr-balance') {
      const d = digits(inp.value).slice(0, 11);
      inp.value = fmtWon(d);
    } else if (inp.id === 'fr-payday') {
      inp.value = digits(inp.value).slice(0, 2);
    } else if (inp.id === 'fr-study') {
      inp.value = digits(inp.value).slice(0, 4);
      el.querySelectorAll<HTMLElement>('[data-min]').forEach((c) => { const on = c.dataset.min === inp.value; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); });
    } else if (inp.id === 'fr-weight' || inp.id === 'fr-goal') {
      inp.value = decimal(inp.value).slice(0, 5);
      // 목표를 아직 안 건드렸으면 지금보다 3kg 가볍게 제안
      if (inp.id === 'fr-weight') {
        const goal = el.querySelector<HTMLInputElement>('#fr-goal');
        const w = Number(inp.value);
        if (goal && !goal.dataset.touched) goal.value = w >= 40 ? String(Math.round((w - 3) * 10) / 10) : '';
      } else inp.dataset.touched = '1';
    }
    validate(f);
  });

  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const inp = e.target as HTMLElement;
    if (inp.tagName !== 'INPUT') return;
    e.preventDefault();
    const inputs = [...el.querySelectorAll<HTMLInputElement>('input')];
    const i = inputs.indexOf(inp as HTMLInputElement);
    if (i >= 0 && i < inputs.length - 1) inputs[i + 1].focus();
    else el.querySelector<HTMLButtonElement>('[data-fr="answer"]:not([disabled])')?.click();
  });
}

// ───────── 허브의 첫 발견 ─────────

function insights(rec: FR.FirstRunRecord): FR.Insight[] {
  const out: FR.Insight[] = [];
  const tk = D.today();
  for (const s of rec.spaces || []) {
    if (s === 'money') {
      const salary = (state.entries || []).find((e) => e.type === 'income' && e.category === '월급' && e.repeat === '매월' && e.day);
      const fixed = (state.entries || [])
        .filter((e) => e.type === 'expense' && e.repeat === '매월' && e.day)
        .map((e) => ({ day: Number(e.day), amount: Number(e.amount) || 0 }));
      const i = FR.moneyInsight({ balance: state.balance || 0, payday: salary?.day ?? rec.payday ?? null, fixed, today: new Date() });
      if (i) out.push(i);
    } else if (s === 'health') {
      const h = getHealth();
      const series = weightSeries(h);
      const last = series[series.length - 1];
      const p = projection(series, h.profile.goalWeight);
      const perWeek = p && !p.insufficient && typeof p.perWeek === 'number' ? p.perWeek : null;
      const i = FR.weightInsight({ current: last?.w ?? null, goal: h.profile.goalWeight, perWeek });
      if (i) out.push(i);
    } else {
      const g = getGrowth();
      const todayMin = (g.sessions[tk] || []).reduce((n, x) => n + x.minutes, 0);
      const i = FR.studyInsight(g.profile.dailyMin, todayMin);
      if (i) out.push(i);
    }
  }
  return out;
}

/** 허브가 그릴 때마다 부른다: 2주 동안, 닫기 전까지 공간 문 위에 */
export function renderFirstInsight(): void {
  const dash = document.getElementById('hub-dash');
  if (!dash?.parentElement) return;
  let slot = document.getElementById('hub-first');
  const rec = isDemo() ? null : readRecord();
  const list = rec && FR.showInsightCard(rec, D.today()) ? insights(rec) : [];
  if (!list.length) { slot?.remove(); return; }
  if (!slot) {
    slot = document.createElement('section');
    slot.id = 'hub-first';
    slot.setAttribute('aria-labelledby', 'hub-first-h');
    dash.parentElement.insertBefore(slot, dash);
    slot.addEventListener('click', onInsightClick);
  }
  const setup = onboardActive() && (rec!.spaces || []).includes('money');
  slot.innerHTML = `<div class="hf-hd"><h2 class="hub-h" id="hub-first-h">바로 보이는 것</h2>
      <button type="button" class="hf-x" data-hf="hide" aria-label="첫 발견 닫기"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <ul class="hf-list">${list.map((i) => `<li><button type="button" class="hf-row sp-${i.space}" data-hf="${i.space}">
      ${seal(i.space, { size: 'm', cls: 'dash-seal', mark: 'auto' })}
      <span class="hf-tx"><b>${escapeHtml(i.text)}</b><small>${escapeHtml(i.sub)}</small></span>
    </button></li>`).join('')}</ul>
    ${setup ? '<button type="button" class="hf-more" data-hf="setup">고정 지출까지 넣으면 1년 잔고 흐름이 보여요</button>' : ''}`;
}

function onInsightClick(e: Event) {
  const act = (e.target as HTMLElement).closest<HTMLElement>('[data-hf]')?.dataset.hf;
  if (!act) return;
  if (act === 'hide') {
    const rec = readRecord();
    if (rec) writeRecord({ ...rec, hideInsight: true });
    document.getElementById('hub-first')?.remove();
  } else if (act === 'money' || act === 'setup') enterMoney();
  else if (act === 'health') openHealth('goals');
  else if (act === 'growth') openStudyTimer();
}

/** 오늘 60초 시작을 마친 새 계정인지 (허브 맨 위 문구를 첫날에 맞게 바꾼다) */
export function startedToday(): boolean {
  if (isDemo()) return false;
  const rec = readRecord();
  return !!rec?.done && rec.at === D.today() && !!rec.spaces?.length;
}
