// ════════════════════════════════════════════════════════
// space.ts — 자금, 건강, 성장 공간 전환
//  자금은 기존 페이지와 하단 탭을 쓰고, 건강과 성장은 각자 페이지 하나와 하단 탭을 가진다.
// ════════════════════════════════════════════════════════
export type Space = 'money' | 'health' | 'growth';
const KEY = 'lifemgr_space';
const ALT: Exclude<Space, 'money'>[] = ['health', 'growth'];

interface SpaceDef { page: string; nav: string; enter: () => void }
const defs: Partial<Record<Space, SpaceDef>> = {};
let loggedIn = false;

const $ = (id: string) => document.getElementById(id);

export function registerSpace(space: Exclude<Space, 'money'>, def: SpaceDef) {
  defs[space] = def;
}

export function currentSpace(): Space {
  return ALT.find((s) => document.body.classList.contains(`space-${s}`)) || 'money';
}

function applySpaceUI(space: Space) {
  for (const s of ALT) document.body.classList.toggle(`space-${s}`, space === s);
  document.body.classList.toggle('space-alt', space !== 'money');
  document.querySelectorAll<HTMLElement>('[data-space]').forEach((b) => {
    const on = b.dataset.space === space;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  for (const s of ALT) {
    const nav = defs[s] && $(defs[s]!.nav);
    if (nav) nav.style.display = loggedIn && space === s ? 'flex' : 'none';
  }
}

export function setSpace(space: Space) {
  try { localStorage.setItem(KEY, space); } catch { /* 저장 불가 */ }
  applySpaceUI(space);
  if (space !== 'money' && defs[space]) {
    document.querySelectorAll('.page').forEach((p) => p.classList.remove('active', 'nav-right', 'nav-left'));
    $(defs[space]!.page)?.classList.add('active');
    defs[space]!.enter();
  } else {
    for (const s of ALT) if (defs[s]) $(defs[s]!.page)?.classList.remove('active');
    // 자금 공간에서 마지막으로 보던 탭(없으면 홈)으로 복귀
    const btn = (document.querySelector('#bottom-nav .nav-btn.active') || document.querySelector('#bottom-nav .nav-btn[data-page="home"]')) as HTMLElement | null;
    btn?.click();
  }
}

/** 자금 화면으로 이동하는 내비게이션이 일어나면 다른 공간을 빠져나온다 (ui.ts navigate에서 호출) */
export function exitAltSpace() {
  if (currentSpace() === 'money') return;
  try { localStorage.setItem(KEY, 'money'); } catch { /* 저장 불가 */ }
  for (const s of ALT) if (defs[s]) $(defs[s]!.page)?.classList.remove('active');
  applySpaceUI('money');
}

/** 로그인 직후: 지난번에 보던 공간으로 */
export function restoreSpace() {
  loggedIn = true;
  let saved: Space = 'money';
  try { saved = (localStorage.getItem(KEY) as Space) || 'money'; } catch { /* 저장 불가 */ }
  if (saved !== 'money' && defs[saved]) setSpace(saved);
  else applySpaceUI('money');
}

export function resetSpaces() {
  loggedIn = false;
  for (const s of ALT) {
    document.body.classList.remove(`space-${s}`);
    if (!defs[s]) continue;
    $(defs[s]!.page)?.classList.remove('active');
    const nav = $(defs[s]!.nav);
    if (nav) nav.style.display = 'none';
  }
  document.body.classList.remove('space-alt');
}

let bound = false;
export function initSpaces() {
  if (bound) return;
  bound = true;
  document.addEventListener('click', (e) => {
    const sw = (e.target as HTMLElement).closest<HTMLElement>('.space-switch [data-space]');
    if (sw) setSpace(sw.dataset.space as Space);
  });
}
