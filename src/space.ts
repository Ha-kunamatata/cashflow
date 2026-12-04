// ════════════════════════════════════════════════════════
// space.ts — 잘살자 홈(허브)과 그 아래 세 공간(智金體) 사이의 이동
//  허브는 맨 위 화면이고, 자금, 건강, 성장은 그 아래 나란한 공간이다.
//  자금은 기존 페이지와 하단 탭을 쓰고, 건강과 성장은 각자 페이지 하나와 하단 탭을 가진다.
//  허브에서 공간으로 들어갈 때 기록을 하나 남겨, 뒤로가기가 허브로 올라오게 한다.
// ════════════════════════════════════════════════════════
import './styles/spaces.css';
import { seal, sealInk, sealKey } from './seal';
import { backTarget, type View } from './hub';
import { onPlainBack } from './utils';

export type Space = 'money' | 'health' | 'growth';
const ALT: Exclude<Space, 'money'>[] = ['health', 'growth'];
const HUB_PAGE = 'page-hub';
/** 예전에는 마지막 공간을 기억해 그리로 열었다. 이제는 늘 허브에서 시작하므로 지운다 */
const OLD_KEY = 'lifemgr_space';

interface SpaceDef { page: string; nav: string; enter: () => void }
const defs: Partial<Record<Space, SpaceDef>> = {};
let loggedIn = false;
/** 허브가 보이는 중 */
let atHub = false;
/** 허브에서 지금 화면으로 바로 들어왔나 (공간 안에서 탭을 옮기면 false) */
let fromHub = false;
/** 머리의 잘살자를 눌러 기록을 되감는 중: 그 popstate는 무조건 허브로 */
let forceHub = false;
let hubHooks: { enter: (from: Space | null) => void } | null = null;
/**
 * 공간에 속하지 않는 앱 화면(설정)이 떠 있으면 그 화면과 돌아갈 곳.
 * 어느 공간에서 열든 뒤로가기는 연 곳으로 돌아간다.
 */
let appPage: { id: string; back: { hub: boolean; space: Space; page: string | null; y: number } } | null = null;

const $ = (id: string) => document.getElementById(id);

export function registerSpace(space: Exclude<Space, 'money'>, def: SpaceDef) {
  defs[space] = def;
}

/** 허브 화면(hubPage.ts)이 들어올 때마다 다시 그리도록 등록한다 */
export function registerHub(hooks: { enter: (from: Space | null) => void }) {
  hubHooks = hooks;
}

export function currentSpace(): Space {
  return ALT.find((s) => document.body.classList.contains(`space-${s}`)) || 'money';
}

export function currentView(): View {
  return atHub ? 'hub' : currentSpace();
}

function applySpaceUI(space: Space) {
  for (const s of ALT) document.body.classList.toggle(`space-${s}`, !atHub && space === s);
  document.body.classList.toggle('space-alt', !atHub && space !== 'money');
  document.body.classList.toggle('at-hub', atHub);
  document.querySelectorAll<HTMLElement>('[data-space]').forEach((b) => {
    const on = b.dataset.space === space;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  for (const s of ALT) {
    const nav = defs[s] && $(defs[s]!.nav);
    if (nav) nav.style.display = loggedIn && !atHub && space === s ? 'flex' : 'none';
  }
}

/** 공간으로 들어갈 때 기록을 하나 남긴다 (이미 있으면 그대로) */
function pushSpaceEntry() {
  try {
    const st = history.state as { jl?: string } | null;
    if (st?.jl !== 'space') history.pushState({ jl: 'space' }, '');
  } catch { /* 기록 불가 환경 */ }
}

/** 앱 화면(설정)의 표시만 걷는다 (기록은 건드리지 않는다) */
function dropAppPage() {
  if (!appPage) return;
  $(appPage.id)?.classList.remove('active');
  appPage = null;
  document.body.classList.remove('at-app-page');
  const title = document.querySelector('#btn-topbar-home .topbar-title');
  if (title) title.textContent = '잘살자';
  $('btn-topbar-home')?.setAttribute('aria-label', '잘살자 홈으로');
}

/**
 * 공간 밖의 앱 화면(설정)을 연다. 탑바에는 뒤로와 제목만 남기고, 공간 전환과 하단 탭은 감춘다.
 * 뒤로가기(와 탑바의 뒤로)는 연 곳(허브나 공간의 그 화면)으로 돌아간다.
 */
export function openAppPage(id: string, title: string) {
  if (!loggedIn || appPage?.id === id) return;
  const page = document.querySelector('.page.active')?.id || null;
  if (appPage) dropAppPage();
  appPage = { id, back: { hub: atHub, space: currentSpace(), page, y: window.scrollY } };
  document.querySelectorAll('.page').forEach((p) => p.classList.remove('active', 'nav-right', 'nav-left'));
  $(id)?.classList.add('active');
  document.body.classList.remove('at-hub');
  document.body.classList.add('at-app-page');
  for (const s of ALT) { const nav = defs[s] && $(defs[s]!.nav); if (nav) nav.style.display = 'none'; }
  const t = document.querySelector('#btn-topbar-home .topbar-title');
  if (t) t.textContent = title;
  $('btn-topbar-home')?.setAttribute('aria-label', `${title} 닫고 돌아가기`);
  try { history.pushState({ jl: 'app' }, ''); } catch { /* 기록 불가 환경 */ }
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
}

export function isAppPageOpen(): boolean {
  return !!appPage;
}

/** 앱 화면을 닫고 연 곳으로 돌아간다 (뒤로가기가 부른다) */
function closeAppPage() {
  if (!appPage) return;
  const back = appPage.back;
  dropAppPage();
  if (back.hub) { showHub(); return; }
  if (back.page) $(back.page)?.classList.add('active');
  applySpaceUI(back.space);
  window.scrollTo({ top: back.y, behavior: 'instant' as ScrollBehavior });
}

/** 허브를 떠나 공간으로: 허브 페이지를 감추고 뒤로가기 기록을 남긴다 */
function leaveHub() {
  dropAppPage();
  if (!atHub) return;
  atHub = false;
  fromHub = true;
  $(HUB_PAGE)?.classList.remove('active');
  document.body.classList.remove('at-hub');
  pushSpaceEntry();
}

/** 옆 공간으로 (智金體 전환 버튼). 허브에서 불리면 그 공간으로 들어간다 */
export function setSpace(space: Space) {
  leaveHub();
  applySpaceUI(space);
  if (space !== 'money' && defs[space]) {
    document.querySelectorAll('.page').forEach((p) => p.classList.remove('active', 'nav-right', 'nav-left'));
    $(defs[space]!.page)?.classList.add('active');
    defs[space]!.enter();
  } else {
    for (const s of ALT) if (defs[s]) $(defs[s]!.page)?.classList.remove('active');
    // 자금 공간에서 마지막으로 보던 탭(없으면 오늘)으로 복귀
    const btn = (document.querySelector('#bottom-nav .nav-btn.active') || document.querySelector('#bottom-nav .nav-btn[data-page="home"]')) as HTMLElement | null;
    btn?.click();
  }
}

/** 허브의 자금 문: 자금의 오늘 탭으로 */
export function enterMoney() {
  leaveHub();
  for (const s of ALT) if (defs[s]) $(defs[s]!.page)?.classList.remove('active');
  applySpaceUI('money');
  document.querySelector<HTMLElement>('#bottom-nav .nav-btn[data-page="home"]')?.click();
}

/** 자금 화면으로 이동하는 내비게이션이 일어나면 허브나 다른 공간을 빠져나온다 (ui.ts navigate에서 호출) */
export function exitAltSpace() {
  leaveHub();
  if (currentSpace() === 'money') { applySpaceUI('money'); return; }
  for (const s of ALT) if (defs[s]) $(defs[s]!.page)?.classList.remove('active');
  applySpaceUI('money');
}

/** 허브를 보여 준다 (기록은 건드리지 않는다) */
function showHub() {
  dropAppPage();
  const from = atHub ? null : currentSpace();
  atHub = true;
  fromHub = false;
  document.querySelectorAll('.page').forEach((p) => p.classList.remove('active', 'nav-right', 'nav-left'));
  $(HUB_PAGE)?.classList.add('active');
  applySpaceUI('money');
  hubHooks?.enter(from);
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
}

/** 머리의 잘살자: 어느 공간에서든 허브로 올라간다 */
export function goHub() {
  if (!loggedIn) return;
  // 설정 같은 앱 화면에서 머리의 뒤로는 연 곳으로
  if (appPage) { history.back(); return; }
  if (atHub) return;
  const st = history.state as { jl?: string } | null;
  if (st?.jl === 'space') {
    // 공간에 들어올 때 남긴 기록을 되감아, 허브에서 한 번 더 뒤로가면 앱을 나가게 한다
    forceHub = true;
    history.back();
  } else showHub();
}

/** 공간의 첫 탭(오늘)에 있나 */
function atSpaceRoot(): boolean {
  const space = currentSpace();
  if (space === 'money') return !!$('page-home')?.classList.contains('active');
  const nav = defs[space] && $(defs[space]!.nav);
  return !!nav?.querySelector('.nav-btn')?.classList.contains('active');
}

/** 공간의 첫 탭으로 */
function goSpaceRoot() {
  const space = currentSpace();
  const sel = space === 'money' ? '#bottom-nav .nav-btn[data-page="home"]' : `#${defs[space]?.nav} .nav-btn`;
  document.querySelector<HTMLElement>(sel)?.click();
}

/** 열린 시트가 없을 때의 뒤로가기 (utils.ts의 popstate가 부른다) */
function handleBack() {
  if (!loggedIn) return;
  if (appPage) { closeAppPage(); return; }
  if (forceHub) { forceHub = false; showHub(); return; }
  const to = backTarget({ view: currentView(), atRoot: atSpaceRoot(), fromHub });
  if (to === 'hub') showHub();
  else if (to === 'root') {
    goSpaceRoot();
    fromHub = false;
    pushSpaceEntry();
  }
}

/** 로그인 직후 한 번: 허브(또는 바로가기, 알림이 가리키는 공간)에서 시작 */
export function restoreSpace(view: View = 'hub') {
  if (loggedIn) return;
  loggedIn = true;
  try { localStorage.removeItem(OLD_KEY); } catch { /* 저장 불가 */ }
  showHub();
  if (view === 'money') enterMoney();
  else if (view !== 'hub' && defs[view]) setSpace(view);
}

export function resetSpaces() {
  dropAppPage();
  loggedIn = false;
  atHub = false;
  fromHub = false;
  for (const s of ALT) {
    document.body.classList.remove(`space-${s}`);
    if (!defs[s]) continue;
    $(defs[s]!.page)?.classList.remove('active');
    const nav = $(defs[s]!.nav);
    if (nav) nav.style.display = 'none';
  }
  document.body.classList.remove('space-alt', 'at-hub');
  $(HUB_PAGE)?.classList.remove('active');
}

// ───────── 공간에 들어설 때 한 줄 소개 (지금체 智金體) ─────────
export const SPACE_INFO: Record<Space, { han: string; name: string; lines: string[] }> = {
  growth: {
    han: '智', name: '성장',
    lines: [
      '어제보다 한 쪽 더, 한 문제 더',
      '합격은 매일 쌓인 시간의 합이에요',
      '책 한 권, 자격증 하나. 나에게 하는 투자',
      '오늘 30분이 1년이면 182시간이에요',
      '머리도 근육처럼, 쓸수록 자라요',
    ],
  },
  money: {
    han: '金', name: '자금',
    lines: [
      '돈이 어디로 흐를지, 1년 앞까지 미리 봐요',
      '잔고는 숫자가 아니라 내일의 여유예요',
      '새는 돈은 막고, 모이는 돈은 키우고',
      '월급날까지 버티는 게 아니라, 계획대로 가는 거예요',
      '카드값이 무섭지 않은 한 달 만들기',
    ],
  },
  health: {
    han: '體', name: '건강',
    lines: [
      '몸이 첫 번째 재산이에요',
      '물 한 잔, 스쿼트 열 개면 시작이에요',
      '잘 자는 것도 실력이에요',
      '체중은 하루가 아니라 추세로 봐요',
      '오늘 움직인 만큼 내일이 가벼워요',
    ],
  },
};

const lastLine: Partial<Record<Space, number>> = {};
let introTimer: ReturnType<typeof setTimeout> | null = null;

/** 공간 전환 때 도장처럼 찍히는 한자와 한 줄 소개. 화면 조작은 막지 않는다 */
export function showSpaceIntro(space: Space) {
  const info = SPACE_INFO[space];
  // 같은 줄이 연달아 나오지 않게
  let i = Math.floor(Math.random() * info.lines.length);
  if (i === lastLine[space]) i = (i + 1) % info.lines.length;
  lastLine[space] = i;
  document.getElementById('space-intro')?.remove();
  const el = document.createElement('div');
  el.id = 'space-intro';
  el.className = `space-intro si-${space}`;
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  // 처음 한 번은 이름 풀이 (지덕체를 비튼 지금체)
  let first = false;
  try { first = !localStorage.getItem('jalsalja_seen_jgc'); localStorage.setItem('jalsalja_seen_jgc', '1'); } catch { /* 저장 불가 */ }
  const line = first ? '지금체(智金體): 머리, 돈, 몸을 지금 챙겨요' : info.lines[i];
  // 화면 읽기는 한자를 "지 금 체"로 읽지 않게 한자를 뺀 문장을 듣는다
  const spoken = line.replace(/\(?[智金體]+\)?/g, '').replace(/\s+:/, ':').trim();
  el.innerHTML = `${seal(space, { size: 'l', solid: true, cls: 'si-seal' })}<span class="si-txt"><b>${info.name}</b><span class="si-line" aria-hidden="true"></span><span class="seal-sr">${spoken}</span></span>`;
  // 한 글자씩 써 내려간다
  const lineEl = el.querySelector('.si-line') as HTMLElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) lineEl.innerHTML = line.replace(/[智金體]/g, (ch) => sealInk(ch)); // 고정 문구라 그대로 넣어도 된다
  else {
    [...line].forEach((ch, k) => {
      const s = document.createElement('i');
      s.textContent = ch;
      // 한자는 도장 글꼴로 (본문 글꼴에는 한자가 없다)
      const sk = sealKey(ch);
      if (sk) { s.className = 'seal-ink'; s.dataset.seal = sk; }
      s.style.animationDelay = `${180 + k * 28}ms`;
      lineEl.appendChild(s);
    });
  }
  el.addEventListener('click', () => el.classList.add('out'));
  document.body.appendChild(el);
  if (introTimer) clearTimeout(introTimer);
  introTimer = setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 400);
  }, 1500 + line.length * 28);
}

/** 하단 탭의 지금 탭을 화면 읽기 프로그램에도 알린다 (active 클래스를 따라 aria-current) */
function syncNavCurrent() {
  const sync = (btn: Element) => {
    if (btn.classList.contains('active')) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  };
  const navs = document.querySelectorAll('.bottom-nav');
  navs.forEach((nav) => nav.querySelectorAll('.nav-btn').forEach(sync));
  if (typeof MutationObserver === 'undefined') return;
  const mo = new MutationObserver((list) => list.forEach((m) => sync(m.target as Element)));
  navs.forEach((nav) => mo.observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] }));
}

let bound = false;
export function initSpaces() {
  if (bound) return;
  bound = true;
  onPlainBack(handleBack);
  syncNavCurrent();
  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    // 사람이 공간 안에서 탭을 옮기면 뒤로가기는 먼저 그 공간의 오늘로 간다
    // (코드가 누르는 탭 버튼은 세지 않는다: 허브에서 바로 들어온 화면은 뒤로가기로 허브에 올라가야 한다)
    if (e.isTrusted && t.closest('.bottom-nav .nav-btn, .section-switch [data-goto]')) fromHub = false;
    if (t.closest('#btn-topbar-home')) { goHub(); return; }
    const sw = t.closest<HTMLElement>('.space-switch [data-space]');
    if (!sw) return;
    const space = sw.dataset.space as Space;
    const same = space === currentSpace();
    fromHub = false;
    setSpace(space);
    if (!same) showSpaceIntro(space);
  });
}
