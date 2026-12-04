// ════════════════════════════════════════════════════════
// oneLine/sheet.ts — 허브 "+ 기록" 시트 맨 위의 한 줄 기록
//  적는 대로 칩으로 미리 보여 주고(고치기, 빼기), 한 번에 저장, 한 번에 되돌린다.
//  공유로 들어온 결제 알림도 같은 미리보기로 연다.
//  저장은 각 공간의 저장 함수(가계부 addLedgerItems, 성장 addStudySessions,
//  건강 applyHealthOps)를 써서 동기화, 되돌리기, 다시 그리기가 그대로 돈다.
// ════════════════════════════════════════════════════════
import './oneline.css';
import * as D from '../health/date';
import { parseLine, describe, spaceOf, type Item, type ParseContext, type SpaceKey } from './parse';
import { looksLikePayment } from './payment';
import { state } from '../state';
import { classify, learnHistory } from '../bankImport';
import { addLedgerItems, type LedgerAdd } from '../ui';
import { addStudySessions, activeSubjects } from '../growth';
import { applyHealthOps, oneLineHealthContext, type HealthOp } from '../health';
import { LEDGER_CATEGORIES, LEDGER_INCOME_CATEGORIES } from '../config';
import { escapeHtml as esc, toast } from '../utils';

const SEAL: Record<SpaceKey, string> = { growth: '智', money: '金', health: '體' };
const RECENT_MAX = 5;
const $ = (id: string) => document.getElementById(id);
const safe = <T>(fn: () => T, fallback: T): T => { try { return fn(); } catch { return fallback; } };

// ───────── 최근에 적은 줄 (이 기기에만) ─────────

interface Recent { text: string; day: string }
const recentKey = () => `jalsalja_oneline_recent_${safe(() => localStorage.getItem('cashflow_uid'), null) || 'local'}`;
function loadRecent(): Recent[] {
  try {
    const v = JSON.parse(localStorage.getItem(recentKey()) || '[]');
    return Array.isArray(v) ? v.filter((r) => r && typeof r.text === 'string' && typeof r.day === 'string').slice(0, RECENT_MAX) : [];
  } catch { return []; }
}
function rememberLine(text: string) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t || t.length > 160 || looksLikePayment(text)) return;
  const list = [{ text: t, day: D.today() }, ...loadRecent().filter((r) => r.text !== t)].slice(0, RECENT_MAX);
  try { localStorage.setItem(recentKey(), JSON.stringify(list)); } catch { /* 저장 불가 */ }
}

// ───────── 상태 ─────────

let ctxCache: ParseContext | null = null;
/** 칩을 고치거나 뺀 것: 항목 키 → 바뀐 항목들 (빈 목록이면 뺌) */
const overrides = new Map<string, Item[]>();
let editing: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

function buildCtx(): ParseContext {
  const hc = safe(oneLineHealthContext, { exercises: [], moves: [] });
  let history: Map<string, string> | null = null;
  return {
    today: D.today(),
    subjects: safe(activeSubjects, []),
    exercises: hc.exercises,
    moves: hc.moves,
    classify: (desc, type) => {
      if (!history) history = learnHistory(state.ledgerData || {});
      return classify(desc, type, { rules: state.catRules || {}, history });
    },
    cards: (state.cards || []).map((c) => ({ id: c.id, name: c.name })),
    hasLedger: (date, type, amount) => (state.ledgerData?.[date] || []).some((i) => i.type === type && i.amount === amount),
  };
}
const ctx = () => (ctxCache ||= buildCtx());

function expand(it: Item, depth = 0): Item[] {
  const o = overrides.get(it.key);
  if (!o || depth > 8) return [it];
  return o.flatMap((x) => expand(x, depth + 1));
}

const input = () => $('ol-input') as HTMLTextAreaElement | null;
function current(): Item[] {
  const text = input()?.value || '';
  return parseLine(text, ctx()).flatMap((it) => expand(it));
}

// ───────── 그리기 ─────────

function dateLabel(it: Item): string {
  const t = ctx().today;
  if (it.kind === 'sleep') {
    if (it.date === t) return '어젯밤';
    if (it.date === D.add(t, -1)) return '그저께 밤';
  }
  if (it.date === t) return '';
  if (it.date === D.add(t, -1)) return '어제';
  if (it.date === D.add(t, -2)) return '그저께';
  return D.full(it.date);
}

function chip(it: Item): string {
  const sp = spaceOf(it);
  const { title, sub } = describe(it);
  const unknown = it.kind === 'unknown';
  const when = dateLabel(it);
  const note = unknown ? `확인 필요, ${it.reason}` : it.check || '';
  const subLine = [when, unknown ? '' : sub].filter(Boolean).join(', ');
  const cls = `ol-chip ${sp ? `sp-${sp}` : 'sp-none'}${unknown ? ' unknown' : it.check ? ' check' : ''}${editing === it.key ? ' editing' : ''}`;
  return `<li class="${cls}">
    <button type="button" class="ol-chip-main" data-ol="edit" data-key="${esc(it.key)}" aria-label="${esc(`${title}${subLine ? `, ${subLine}` : ''}${note ? `, ${note}` : ''}. 고치기`)}">
      <span class="ol-seal" aria-hidden="true">${sp ? SEAL[sp] : '?'}</span>
      <span class="ol-tx"><b>${esc(title)}</b>${subLine ? `<small>${esc(subLine)}</small>` : ''}${note ? `<em>${esc(note)}</em>` : ''}</span>
    </button>
    <button type="button" class="ol-x" data-ol="remove" data-key="${esc(it.key)}" aria-label="${esc(title)} 빼기">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
    </button>
  </li>`;
}

function editPanel(it: Item): string {
  let extra = '';
  if (it.kind === 'money') {
    const cats = it.type === 'income' ? [...LEDGER_INCOME_CATEGORIES] : Object.values(LEDGER_CATEGORIES).flat();
    const list = cats.includes(it.category) ? cats : [it.category, ...cats];
    extra = `<div class="ol-edit-row">
      <div class="ol-seg" role="group" aria-label="수입, 지출">
        <button type="button" data-ol="type" data-v="expense" aria-pressed="${it.type === 'expense'}" class="${it.type === 'expense' ? 'on' : ''}">지출</button>
        <button type="button" data-ol="type" data-v="income" aria-pressed="${it.type === 'income'}" class="${it.type === 'income' ? 'on' : ''}">수입</button>
      </div>
      <label class="ol-select"><span class="sr-only">분류</span><select id="ol-edit-cat">${list.map((c) => `<option ${c === it.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    </div>`;
  } else if (it.kind === 'study') {
    const subs = ctx().subjects || [];
    extra = `<div class="ol-edit-row"><label class="ol-select wide"><span class="sr-only">과목</span><select id="ol-edit-subject">
      <option value="">과목 없음</option>${subs.map((s) => `<option value="${esc(s.id)}" ${s.id === it.subjectId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
    </select></label></div>`;
  }
  return `<label class="ol-edit-label" for="ol-edit-text">${it.kind === 'unknown' ? '알아들을 수 있게 고쳐 주세요' : '이 기록 고치기'}</label>
    <input id="ol-edit-text" class="ol-edit-text" type="text" value="${esc(it.src)}" autocomplete="off" spellcheck="false" enterkeyhint="done">
    ${it.kind === 'unknown' ? '<p class="ol-edit-tip">예: 커피 3800원, 체중 68.2, 영어 40분, 물 2잔, 잠 7시간</p>' : ''}
    ${extra}
    <div class="ol-edit-act">
      <button type="button" class="ol-ghost" data-ol="edit-cancel">그대로 두기</button>
      <button type="button" class="ol-apply" data-ol="edit-apply">고치기</button>
    </div>`;
}

let lastItems: Item[] = [];
function render() {
  const items = current();
  lastItems = items;
  const list = $('ol-preview');
  const save = $('ol-save') as HTMLButtonElement | null;
  const hint = $('ol-hint');
  const text = input()?.value.trim() || '';
  const recent = $('ol-recent');
  if (recent) {
    const rs = text ? [] : loadRecent();
    const yesterday = D.add(D.today(), -1);
    recent.hidden = !rs.length;
    recent.innerHTML = rs.length
      ? `<span class="ol-recent-h">다시 적기</span>${rs.map((r, i) => `<button type="button" class="ol-again" data-ol="recent" data-i="${i}">${i === 0 && r.day === yesterday ? '<b>어제처럼</b>' : ''}<span>${esc(r.text)}</span></button>`).join('')}`
      : '';
  }
  if (list) {
    list.innerHTML = items.length ? `<ul class="ol-chips">${items.map(chip).join('')}</ul>` : '';
    list.hidden = !items.length;
  }
  const edit = $('ol-edit');
  const target = editing ? items.find((i) => i.key === editing) : null;
  if (edit) {
    if (target) {
      const was = edit.dataset.key;
      if (was !== target.key) {
        edit.innerHTML = editPanel(target);
        edit.dataset.key = target.key;
      }
      edit.hidden = false;
    } else {
      editing = null;
      edit.hidden = true;
      edit.innerHTML = '';
      delete edit.dataset.key;
    }
  }
  const ok = items.filter((i) => i.kind !== 'unknown');
  const unknown = items.length - ok.length;
  const spaces = new Set(ok.map(spaceOf));
  if (save) {
    save.hidden = !items.length;
    save.disabled = !ok.length;
    save.textContent = ok.length ? `${ok.length}개 저장` : '저장할 기록이 없어요';
  }
  if (hint) {
    hint.hidden = !items.length;
    hint.textContent = unknown
      ? `확인 필요 ${unknown}개는 저장하지 않고 남겨 둬요`
      : ok.length > 1 && spaces.size > 1 ? `${spaces.size}곳에 나눠 적어요` : '';
    if (!hint.textContent) hint.hidden = true;
  }
  document.querySelector('#hub-record-sheet')?.classList.toggle('ol-active', !!items.length);
}

function scheduleRender() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; render(); }, 120);
}

function autosize() {
  const el = input();
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
}

// ───────── 고치기 ─────────

function applyEdit() {
  const key = editing;
  const it = key ? lastItems.find((i) => i.key === key) : null;
  if (!key || !it) return;
  const text = ($('ol-edit-text') as HTMLInputElement | null)?.value.trim() || '';
  const today = ctx().today;
  let next: Item[];
  if (!text) next = [];
  else if (text === it.src && it.kind !== 'unknown') next = [{ ...it }];
  else {
    next = parseLine(text, ctx());
    // 날짜 말이 없으면 원래 날짜를 지킨다
    const hasDate = next.some((n) => n.date !== today && !(n.kind === 'sleep'));
    if (!hasDate && it.date !== today) next = next.map((n) => ({ ...n, date: it.date }));
  }
  next = next.map((n, i) => ({ ...n, key: `${key}>${i}` }));
  if (next.length === 1) {
    const n = next[0];
    if (n.kind === 'money') {
      const seg = document.querySelector<HTMLElement>('#ol-edit [data-ol="type"].on');
      const type = (seg?.dataset.v as 'expense' | 'income') || n.type;
      const cat = ($('ol-edit-cat') as HTMLSelectElement | null)?.value;
      const typeChanged = type !== (it.kind === 'money' ? it.type : n.type);
      n.type = type;
      if (cat && !typeChanged) n.category = cat;
      else if (typeChanged) n.category = type === 'income' ? '기타수입' : '기타';
      if (cat || typeChanged) delete n.check;
    } else if (n.kind === 'study') {
      const sel = $('ol-edit-subject') as HTMLSelectElement | null;
      if (sel) {
        const s = (ctx().subjects || []).find((x) => x.id === sel.value);
        n.subjectId = s ? s.id : null;
        n.subjectName = s ? s.name : '';
        if (s) delete n.check;
      }
    }
  }
  overrides.set(key, next);
  editing = null;
  render();
}

// ───────── 저장 ─────────

function saveAll() {
  const items = current();
  const ok = items.filter((i) => i.kind !== 'unknown');
  if (!ok.length) return;
  const ledger: LedgerAdd[] = [];
  const study: Parameters<typeof addStudySessions>[0] = [];
  const health: HealthOp[] = [];
  for (const it of ok) {
    switch (it.kind) {
      case 'money': ledger.push({ date: it.date, type: it.type, category: it.category, amount: it.amount, memo: it.memo, cardId: it.cardId || null }); break;
      case 'study': study.push({ date: it.date, minutes: it.minutes, subjectId: it.subjectId, note: it.note }); break;
      case 'weight': health.push({ kind: 'weight', date: it.date, kg: it.kg }); break;
      case 'water': health.push({ kind: 'water', date: it.date, cups: it.cups }); break;
      case 'sleep': health.push({ kind: 'sleep', date: it.date, hours: it.hours }); break;
      case 'lift': health.push({ kind: 'lift', date: it.date, move: it.move, kg: it.kg, reps: it.reps, sets: it.sets }); break;
      case 'exercise': health.push({ kind: 'exercise', date: it.date, exId: it.exId, value: it.value }); break;
    }
  }
  const undos: (() => void)[] = [];
  let skipped = 0;
  if (ledger.length) undos.push(addLedgerItems(ledger));
  if (study.length) { const u = safe(() => addStudySessions(study), null); if (u) undos.push(u); else skipped += study.length; }
  if (health.length) { const u = safe(() => applyHealthOps(health), null); if (u) undos.push(u); else skipped += health.length; }
  const saved = ok.length - skipped;
  try { navigator.vibrate?.(12); } catch { /* 미지원 */ }
  const el = input();
  const text = el?.value || '';
  rememberLine(text);
  // 확인 필요는 버리지 않고 입력 칸에 남긴다
  const left = items.filter((i) => i.kind === 'unknown').map((i) => i.src);
  overrides.clear();
  editing = null;
  if (el) { el.value = left.join(', '); autosize(); }
  ctxCache = null;
  render();
  const msg = skipped ? `${saved}개 기록했어요. ${skipped}개는 로그인 뒤에 적을 수 있어요` : `${saved}개 기록했어요`;
  toast(msg, {
    action: {
      label: '실행 취소',
      run: () => {
        for (const u of undos.reverse()) safe(u, undefined);
        ctxCache = null;
        toast('되돌렸어요');
      },
    },
  });
  if (!left.length) onSaved?.();
}

let onSaved: (() => void) | null = null;

// ───────── 바깥에서 ─────────

/** 시트를 열 때: 새로 읽을 준비. 글을 주면(공유, 붙여넣기) 바로 미리보기 */
export function resetOneLine(prefill = '') {
  ctxCache = null;
  overrides.clear();
  editing = null;
  const el = input();
  if (el) el.value = prefill;
  autosize();
  render();
}

/** 입력 칸에 커서를 둔다 (가계부 입력에서 '한 줄로'를 눌렀을 때) */
export function focusOneLine() {
  const go = () => {
    const el = input();
    if (!el || document.activeElement === el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  };
  // 시트가 막 열려 그려지는 중이면 초점이 안 들어갈 수 있어 한 번 더
  go();
  requestAnimationFrame(go);
  setTimeout(go, 300);
}

let bound = false;
/** 이벤트 연결 (한 번). saved: 남은 확인 필요가 없을 때 시트를 닫는다 */
export function initOneLine(saved: () => void) {
  onSaved = saved;
  if (bound) return;
  bound = true;
  const root = $('hub-oneline');
  const el = input();
  if (!root || !el) return;
  el.addEventListener('input', () => { autosize(); overridesPrune(); scheduleRender(); });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (timer) { clearTimeout(timer); timer = null; }
      render();
      saveAll();
    }
  });
  el.addEventListener('paste', () => setTimeout(() => { autosize(); render(); }, 0));
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ol]');
    if (!b) return;
    const act = b.dataset.ol;
    if (act === 'clear') { resetOneLine(''); el.focus(); return; }
    if (act === 'save') { if (timer) { clearTimeout(timer); timer = null; } saveAll(); return; }
    if (act === 'recent') {
      const r = loadRecent()[Number(b.dataset.i)];
      if (!r) return;
      el.value = el.value.trim() ? `${el.value.trim()}, ${r.text}` : r.text;
      autosize();
      render();
      return;
    }
    if (act === 'remove') { overrides.set(b.dataset.key || '', []); if (editing === b.dataset.key) editing = null; render(); return; }
    if (act === 'edit') {
      editing = editing === b.dataset.key ? null : b.dataset.key || null;
      render();
      if (editing) requestAnimationFrame(() => { const t = $('ol-edit-text') as HTMLInputElement | null; t?.focus({ preventScroll: true }); $('ol-edit')?.scrollIntoView({ block: 'nearest' }); });
      return;
    }
    if (act === 'edit-cancel') { editing = null; render(); return; }
    if (act === 'edit-apply') { applyEdit(); return; }
    if (act === 'type') {
      b.parentElement?.querySelectorAll<HTMLElement>('[data-ol="type"]').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
      const sel = $('ol-edit-cat') as HTMLSelectElement | null;
      if (sel) {
        const cats = b.dataset.v === 'income' ? [...LEDGER_INCOME_CATEGORIES] : Object.values(LEDGER_CATEGORIES).flat();
        sel.innerHTML = cats.map((c) => `<option>${esc(c)}</option>`).join('');
      }
    }
  });
  root.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (t.id === 'ol-edit-text' && e.key === 'Enter' && !(e as KeyboardEvent).isComposing) { e.preventDefault(); applyEdit(); }
    if (t.closest('#ol-edit') && e.key === 'Escape') { e.stopPropagation(); editing = null; render(); }
  });
}

/** 입력이 바뀌어 더는 없는 항목의 고침은 버린다 */
function overridesPrune() {
  if (!overrides.size) return;
  const keys = new Set(parseLine(input()?.value || '', ctx()).map((i) => i.key));
  for (const k of [...overrides.keys()]) {
    const root = k.split('>')[0];
    if (!keys.has(root) && !keys.has(k)) overrides.delete(k);
  }
}
