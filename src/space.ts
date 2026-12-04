// ════════════════════════════════════════════════════════
// space.ts — 자금, 건강, 성장 공간 전환
//  자금은 기존 페이지와 하단 탭을 쓰고, 건강과 성장은 각자 페이지 하나와 하단 탭을 가진다.
// ════════════════════════════════════════════════════════
import './styles/spaces.css';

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
  el.innerHTML = `<span class="si-seal" aria-hidden="true">${info.han}</span><span class="si-txt"><b>${info.name}</b><span class="si-line"></span></span>`;
  // 한 글자씩 써 내려간다
  const lineEl = el.querySelector('.si-line') as HTMLElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) lineEl.textContent = line;
  else {
    [...line].forEach((ch, k) => {
      const s = document.createElement('i');
      s.textContent = ch;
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

let bound = false;
export function initSpaces() {
  if (bound) return;
  bound = true;
  document.addEventListener('click', (e) => {
    const sw = (e.target as HTMLElement).closest<HTMLElement>('.space-switch [data-space]');
    if (!sw) return;
    const space = sw.dataset.space as Space;
    const same = space === currentSpace();
    setSpace(space);
    if (!same) showSpaceIntro(space);
  });
}
