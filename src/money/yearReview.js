// ════════════════════════════════════════════════════════
// money/yearReview.js — 한 해 결산 화면과 공유 이미지
// ════════════════════════════════════════════════════════
import { state } from '../state';
import { escapeHtml as esc, fmtShort, openSheet, closeSheet, showBadge } from '../utils';
import { icon, catIcon } from './icons';
import { buildYearReview, reviewYearFor } from '../yearReview';
import { getHealth } from '../health/store';
import { drawTileImage, shareCanvas } from './shareCanvas';
import { hasStory } from '../storyView';

const SHEET_ID = 'year-review';
let current = null;

const won = (n) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const md = (dk) => `${+dk.slice(5, 7)}월 ${+dk.slice(8, 10)}일`;
const kg = (n) => (Math.round(n * 10) / 10).toFixed(1);

function healthData() {
  try { return getHealth(); } catch { return null; }
}

export function currentReview(today = new Date()) {
  return buildYearReview(state.ledgerData || {}, healthData(), reviewYearFor(today), today);
}

/** 결산을 보여줄 만한 기록이 있는지 */
export function hasReview(today = new Date()) {
  const r = currentReview(today);
  return !!(r.money && r.money.count >= 20) || !!(r.health && (r.health.workoutDays >= 5 || r.health.weightDays >= 5));
}

function ensureSheet() {
  if (document.getElementById(SHEET_ID)) return;
  const el = document.createElement('div');
  el.className = 'sheet-overlay yr-overlay';
  el.id = SHEET_ID;
  el.innerHTML = `
    <div class="yr-panel" role="dialog" aria-modal="true" aria-labelledby="yr-title">
      <header class="yr-top">
        <button type="button" class="yr-icon" data-yr="close" aria-label="닫기">${icon('close', 22)}</button>
      </header>
      <div class="yr-body" id="yr-body"></div>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', onClick);
}

export function openYearReview(year) {
  ensureSheet();
  const now = new Date();
  current = year ? buildYearReview(state.ledgerData || {}, healthData(), year, now) : currentReview(now);
  render();
  openSheet(SHEET_ID);
  document.getElementById('yr-body')?.scrollTo(0, 0);
}

function monthBars(months, best, worst) {
  const max = Math.max(...months.map((m) => m.spend), 1);
  return `<div class="yr-bars" role="img" aria-label="월별 지출">
    ${months.map((m) => `
      <div class="yr-bar ${best?.month === m.month ? 'best' : ''} ${worst?.month === m.month ? 'worst' : ''}">
        <i style="height:${Math.max(2, Math.round((m.spend / max) * 100))}%"></i>
        <span>${m.month}</span>
      </div>`).join('')}
  </div>`;
}

function render() {
  const body = document.getElementById('yr-body');
  if (!body || !current) return;
  const r = current;
  const m = r.money, h = r.health;
  const sub = r.partial ? `${md(r.upTo)}까지의 기록이에요` : '1월 1일부터 12월 31일까지';

  if (!m && !h) {
    body.innerHTML = `
      <section class="yr-hero"><small>${r.year}년 결산</small><h1 id="yr-title">아직 기록이 부족해요</h1>
      <p>가계부나 건강 기록이 쌓이면 한 해를 정리해 드릴게요.</p></section>`;
    return;
  }

  const wDiff = h && h.weightStart != null && h.weightEnd != null && h.weightDays >= 2 ? h.weightEnd - h.weightStart : null;
  const hero = m
    ? `${m.recordDays}일 동안<br>${m.count.toLocaleString('ko-KR')}번 기록했어요`
    : `${h.workoutDays}일 운동했어요`;

  body.innerHTML = `
    <section class="yr-hero">
      <small>${r.year}년 결산</small>
      <h1 id="yr-title">${hero}</h1>
      <p>${sub}</p>
    </section>

    ${m ? `
    <section class="yr-card">
      <h2>${icon('wallet', 18)}올해 쓴 돈</h2>
      <div class="yr-big">${fmtShort(m.spend)}</div>
      <p class="yr-note">가계부에 적은 지출이에요. 이체와 저축은 뺐어요.${m.income > 0 ? ` 같은 기간 가계부 수입은 ${fmtShort(m.income)}이에요.` : ''}</p>
      ${monthBars(m.months, m.bestMonth, m.worstMonth)}
      ${m.bestMonth ? `<div class="yr-pair">
        <div><span>가장 아낀 달</span><b>${m.bestMonth.month}월</b><em>${fmtShort(m.bestMonth.spend)}</em></div>
        <div><span>가장 많이 쓴 달</span><b>${m.worstMonth.month}월</b><em>${fmtShort(m.worstMonth.spend)}</em></div>
      </div>` : ''}
    </section>

    <section class="yr-card">
      <h2>${icon('chart', 18)}어디에 썼을까</h2>
      <ul class="yr-cats">
        ${m.topCats.map((c, i) => `
          <li>
            <span class="yr-rank">${i + 1}</span>
            ${catIcon(c.category, '', 'expense', 18)}
            <span class="yr-cat-main"><b>${esc(c.category)}</b><i><u style="width:${Math.round(c.share * 100)}%"></u></i></span>
            <span class="yr-cat-amt">${fmtShort(c.amount)}<small>${Math.round(c.share * 100)}%</small></span>
          </li>`).join('')}
      </ul>
    </section>

    <section class="yr-grid">
      ${m.topPlace ? `<div class="yr-tile"><span>가장 자주 간 곳</span><b>${esc(m.topPlace.name)}</b><em>${m.topPlace.count}번, ${fmtShort(m.topPlace.amount)}</em></div>` : ''}
      ${m.biggest ? `<div class="yr-tile"><span>가장 큰 지출</span><b>${esc(m.biggest.name)}</b><em>${md(m.biggest.date)}, ${fmtShort(m.biggest.amount)}</em></div>` : ''}
      ${m.cafe.count ? `<div class="yr-tile"><span>카페</span><b>${m.cafe.count}번</b><em>${fmtShort(m.cafe.amount)}, 한 번에 ${won(Math.round(m.cafe.amount / m.cafe.count / 100) * 100)}</em></div>` : ''}
      ${m.delivery.count ? `<div class="yr-tile"><span>배달</span><b>${m.delivery.count}번</b><em>${fmtShort(m.delivery.amount)}</em></div>` : ''}
    </section>` : ''}

    ${h ? `
    <section class="yr-card">
      <h2>${icon('heart', 18)}올해의 건강</h2>
      <div class="yr-grid in">
        <div class="yr-tile"><span>운동한 날</span><b>${h.workoutDays}일</b><em>최장 ${h.longestStreak}일 연속</em></div>
        ${wDiff != null ? `<div class="yr-tile"><span>체중 변화</span><b>${wDiff > 0 ? '+' : ''}${kg(wDiff)}kg</b><em>${kg(h.weightStart)}kg에서 ${kg(h.weightEnd)}kg</em></div>` : ''}
        ${h.sleepAvg != null ? `<div class="yr-tile"><span>평균 수면</span><b>${h.sleepAvg.toFixed(1)}시간</b><em>하룻밤 기준</em></div>` : ''}
        ${h.waterCups ? `<div class="yr-tile"><span>마신 물</span><b>${h.waterCups.toLocaleString('ko-KR')}잔</b><em>약 ${Math.round(h.waterCups * 0.25).toLocaleString('ko-KR')}L</em></div>` : ''}
      </div>
    </section>` : ''}

    <section class="yr-end">
      <p>${r.year + 1}년에도 잘 살아봐요.</p>
      <button type="button" class="yr-primary" data-yr="share">${icon('upload', 18)}이미지로 저장하기</button>
      <button type="button" class="yr-ghost" data-yr="goals">${icon('target', 18)}${r.year + 1}년 목표 세우기</button>
    </section>`;
}

function onClick(e) {
  const t = e.target.closest('[data-yr]');
  if (!t) return;
  const act = t.dataset.yr;
  if (act === 'close') closeSheet(SHEET_ID);
  else if (act === 'goals') { closeSheet(SHEET_ID); setTimeout(() => window._nav?.('goals'), 120); }
  else if (act === 'share') shareImage(t);
}

// ── 공유 이미지 (1080 x 1920) ────────────────────────────
export async function drawShareImage(r) {
  const tiles = [];
  const m = r.money, h = r.health;
  if (m) {
    tiles.push({ mark: '金', label: '기록한 날', value: `${m.recordDays}일`, sub: `${m.count.toLocaleString('ko-KR')}번 기록` });
    tiles.push({ mark: '金', label: '올해 쓴 돈', value: fmtShort(m.spend), sub: '가계부 기준' });
    if (m.topCats[0]) tiles.push({ mark: '金', label: '가장 많이 쓴 곳', value: m.topCats[0].category, sub: `${Math.round(m.topCats[0].share * 100)}%, ${fmtShort(m.topCats[0].amount)}` });
    if (m.topPlace) tiles.push({ mark: '金', label: '가장 자주 간 곳', value: m.topPlace.name, sub: `${m.topPlace.count}번` });
    if (m.bestMonth) tiles.push({ mark: '金', label: '가장 아낀 달', value: `${m.bestMonth.month}월`, sub: fmtShort(m.bestMonth.spend) });
  }
  if (h) {
    if (h.workoutDays) tiles.push({ mark: '體', label: '운동한 날', value: `${h.workoutDays}일`, sub: `최장 ${h.longestStreak}일 연속` });
    if (h.weightStart != null && h.weightDays >= 2) {
      const d = h.weightEnd - h.weightStart;
      tiles.push({ mark: '體', label: '체중 변화', value: `${d > 0 ? '+' : ''}${kg(d)}kg`, sub: `${kg(h.weightStart)}에서 ${kg(h.weightEnd)}kg` });
    }
    if (h.sleepAvg != null) tiles.push({ mark: '體', label: '평균 수면', value: `${h.sleepAvg.toFixed(1)}시간`, sub: '하룻밤 기준' });
  }
  return drawTileImage({
    title: `${r.year}년 결산`,
    subtitle: r.partial ? `${md(r.upTo)}까지의 기록` : '1년 동안의 기록',
    tiles,
    footer: `${r.year + 1}년에도 잘 살아봐요`,
  });
}

async function shareImage(btn) {
  if (!current) return;
  btn.disabled = true;
  try {
    await shareCanvas(await drawShareImage(current), `jalsalja-${current.year}.png`, `${current.year}년 결산`);
  } catch {
    showBadge('이미지를 만들지 못했어요');
  } finally {
    btn.disabled = false;
  }
}

/** 리포트, 홈에 붙는 결산 배너 (12월, 1월에만) */
export function yearReviewBanner(where = 'report', today = new Date()) {
  const mo = today.getMonth();
  if (mo !== 11 && mo !== 0) return '';
  const year = reviewYearFor(today);
  if (where === 'home') {
    try { if (localStorage.getItem('yr_banner_hidden') === String(year)) return ''; } catch { /* 저장소 없음 */ }
  }
  const story = hasStory(today);
  if (!story && !hasReview(today)) return '';
  return `
    <div class="yr-banner" data-where="${where}">
      <button type="button" class="yr-banner-main" data-yr-open>
        <span class="yr-banner-ic">${icon('sparkle', 20)}</span>
        <span class="yr-banner-txt"><b>${year}년 결산이 준비됐어요</b><span>${story ? '공부, 돈, 몸으로 넘겨 보는 한 해 이야기' : '한 해 동안 쓴 돈과 운동을 돌아봐요'}</span></span>
        ${icon('chev', 18)}
      </button>
      ${where === 'home' ? `<button type="button" class="yr-banner-x" data-yr-hide="${year}" aria-label="결산 배너 닫기">${icon('close', 16)}</button>` : ''}
    </div>`;
}
