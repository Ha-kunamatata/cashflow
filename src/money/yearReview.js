// ════════════════════════════════════════════════════════
// money/yearReview.js — 한 해 결산 화면과 공유 이미지
// ════════════════════════════════════════════════════════
import { state } from '../state';
import { escapeHtml as esc, fmtShort, openSheet, closeSheet, showBadge } from '../utils';
import { icon, catIcon } from './icons';
import { buildYearReview, reviewYearFor } from '../yearReview';
import { getHealth } from '../health/store';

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
function cssVar(name, fallback) {
  const v = getComputedStyle(document.body).getPropertyValue(name).trim();
  return v || fallback;
}

export async function drawShareImage(r) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const FF = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
  try { await document.fonts?.load(`800 40px ${FF}`); } catch { /* 글꼴 없으면 기본 글꼴 */ }
  const bg = '#2F5D50', fg = '#F6F3EE', soft = 'rgba(246,243,238,0.7)', card = 'rgba(246,243,238,0.09)', gold = '#E9C46A';
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(246,243,238,0.05)';
  g.beginPath(); g.arc(W - 80, 260, 420, 0, Math.PI * 2); g.fill();

  const text = (s, x, y, size, weight = 700, color = fg, align = 'left') => {
    g.font = `${weight} ${size}px ${FF}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic';
    g.fillText(s, x, y);
  };
  const fit = (s, max, size, weight) => {
    g.font = `${weight} ${size}px ${FF}`;
    let out = s;
    while (g.measureText(out).width > max && out.length > 1) out = out.slice(0, -1);
    return out === s ? s : `${out.slice(0, -1)}…`;
  };
  const rr = (x, y, w, h, rad) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, rad) : g.rect(x, y, w, h); g.fill(); };

  text('잘살자', 90, 150, 44, 800, fg);
  text(`${r.year}년 결산`, 90, 300, 96, 800, fg);
  text(r.partial ? `${md(r.upTo)}까지의 기록` : '1년 동안의 기록', 90, 370, 40, 500, soft);

  const tiles = [];
  const m = r.money, h = r.health;
  if (m) {
    tiles.push(['기록한 날', `${m.recordDays}일`, `${m.count.toLocaleString('ko-KR')}번 기록`]);
    tiles.push(['올해 쓴 돈', fmtShort(m.spend), '가계부 기준']);
    if (m.topCats[0]) tiles.push(['가장 많이 쓴 곳', m.topCats[0].category, `${Math.round(m.topCats[0].share * 100)}%, ${fmtShort(m.topCats[0].amount)}`]);
    if (m.topPlace) tiles.push(['가장 자주 간 곳', m.topPlace.name, `${m.topPlace.count}번`]);
    if (m.bestMonth) tiles.push(['가장 아낀 달', `${m.bestMonth.month}월`, fmtShort(m.bestMonth.spend)]);
  }
  if (h) {
    if (h.workoutDays) tiles.push(['운동한 날', `${h.workoutDays}일`, `최장 ${h.longestStreak}일 연속`]);
    if (h.weightStart != null && h.weightDays >= 2) {
      const d = h.weightEnd - h.weightStart;
      tiles.push(['체중 변화', `${d > 0 ? '+' : ''}${kg(d)}kg`, `${kg(h.weightStart)}에서 ${kg(h.weightEnd)}kg`]);
    }
    if (h.sleepAvg != null) tiles.push(['평균 수면', `${h.sleepAvg.toFixed(1)}시간`, '하룻밤 기준']);
  }
  const list = tiles.slice(0, 8);
  const rows = Math.max(1, Math.ceil(list.length / 2));
  const colW = (W - 180 - 30) / 2, top = 470;
  const tileH = Math.min(300, Math.floor((H - top - 260 - (rows - 1) * 30) / rows));
  list.forEach(([label, value, sub], i) => {
    const x = 90 + (i % 2) * (colW + 30);
    const y = top + Math.floor(i / 2) * (tileH + 30);
    g.fillStyle = card; rr(x, y, colW, tileH, 36);
    const pad = (tileH - 180) / 2;
    text(label, x + 40, y + pad + 40, 34, 600, soft);
    text(fit(value, colW - 80, 64, 800), x + 40, y + pad + 124, 64, 800, i === 0 ? gold : fg);
    text(fit(sub, colW - 80, 32, 500), x + 40, y + pad + 176, 32, 500, soft);
  });
  text(`${r.year + 1}년에도 잘 살아봐요`, W / 2, H - 120, 40, 700, soft, 'center');
  return c;
}

async function shareImage(btn) {
  if (!current) return;
  btn.disabled = true;
  try {
    const canvas = await drawShareImage(current);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('blob');
    const file = new File([blob], `jalsalja-${current.year}.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: `${current.year}년 결산` }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    showBadge('이미지를 저장했어요');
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
  if (!hasReview(today)) return '';
  return `
    <div class="yr-banner" data-where="${where}">
      <button type="button" class="yr-banner-main" data-yr-open>
        <span class="yr-banner-ic">${icon('sparkle', 20)}</span>
        <span class="yr-banner-txt"><b>${year}년 결산이 준비됐어요</b><span>한 해 동안 쓴 돈과 운동을 돌아봐요</span></span>
        ${icon('chev', 18)}
      </button>
      ${where === 'home' ? `<button type="button" class="yr-banner-x" data-yr-hide="${year}" aria-label="결산 배너 닫기">${icon('close', 16)}</button>` : ''}
    </div>`;
}
