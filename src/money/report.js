// ════════════════════════════════════════════════════════
// money/report.js — 통계 리포트
// ════════════════════════════════════════════════════════
import { icon } from './icons';
import { getMonthBudget, getMonthActual } from '../budget';
import { computeStreak } from '../streak';
import { today, yyyymm, p2, fmtShort, fmtSigned, escapeHtml } from '../utils';
import { state } from '../state';
import { hasGeminiKey, renderMarkdown, getWeeklyCoachingInsight } from '../ai';
import { getLedgerMonth } from './ledgerData';

let _annualReviewYear = null;
let _annualReviewListenerReady = false;

// ════════════════════════════════════════════════════════
// 리포트 탭 (고퀄리티 전면 개편)
// ════════════════════════════════════════════════════════

// 카테고리 컬러 팔레트 (확장)
const REPORT_CAT_COLORS = {
  '월급': '#34d399', '부수입': '#6ee7b7', '이자': '#a7f3d0',
  '카드': '#f87171', '할부': '#fb923c', '공과금': '#facc15',
  '보험': '#c084fc', '식비': '#60a5fa', '교통': '#38bdf8',
  '통신': '#a78bfa', '구독': '#f472b6', '기타지출': '#94a3b8',
  '주거': '#fbbf24', '의료': '#4ade80', '문화': '#e879f9',
  '교육': '#22d3ee', '생활': '#fb923c', '저축': '#34d399',
};

function _calcHealthScore(cf) {
  const { income, expense } = cf;
  const now = today();

  // 저축률 (0~25)
  const savingsRate = income > 0 ? Math.round(((income - expense) / income) * 100) : 0;
  const savPts = savingsRate >= 20 ? 25 : savingsRate >= 10 ? 18 : savingsRate >= 0 ? 10 : 0;

  // 지출비율 (0~20)
  const expenseRatio = income > 0 ? Math.round((expense / income) * 100) : 100;
  const expPts = expenseRatio <= 70 ? 20 : expenseRatio <= 85 ? 12 : expenseRatio <= 100 ? 5 : 0;

  // 할부비중 (0~15)
  const halbuAmt = state.entries
    .filter(e => e.type === 'expense' && e.repeat === '매월' && e.category === '할부')
    .reduce((s, e) => s + e.amount, 0);
  const halbuPct = expense > 0 ? Math.round((halbuAmt / expense) * 100) : 0;
  const halbuPts = halbuPct <= 10 ? 15 : halbuPct <= 25 ? 9 : halbuPct <= 40 ? 4 : 0;

  // 활성 할부 수 (0~10)
  const activeHalbu = state.entries.filter(
    e => e.category === '할부' && e.repeat === '매월' && (!e.endMonth || parseInt(e.endMonth, 10) >= yyyymm(now))
  ).length;
  const halbuCntPts = activeHalbu <= 2 ? 10 : activeHalbu <= 5 ? 6 : 2;

  // 연속 기록 스트릭 (0~15)
  const { count: streak } = computeStreak(state.ledgerData);
  const streakPts = streak >= 14 ? 15 : streak >= 7 ? 10 : streak >= 3 ? 5 : 0;

  // 예산 준수율 (0~15) — 예산 미설정 시 중립 8점
  const budget = getMonthBudget(state.budgets || {}, now.getFullYear(), now.getMonth());
  const budgetCats = Object.keys(budget);
  let budgetPts = 8;
  let budgetCompliance = null; // null = 예산 없음
  if (budgetCats.length > 0) {
    const actual = getMonthActual(state.ledgerData, now.getFullYear(), now.getMonth());
    const overCount = budgetCats.filter(cat => (actual[cat] || 0) > budget[cat]).length;
    const ratio = overCount / budgetCats.length;
    budgetPts = ratio === 0 ? 15 : ratio <= 0.2 ? 10 : ratio <= 0.5 ? 5 : 0;
    budgetCompliance = Math.round((1 - ratio) * 100);
  }

  const score = Math.max(0, Math.min(100, savPts + expPts + halbuPts + halbuCntPts + streakPts + budgetPts));
  const grade = score >= 90 ? 'S' : score >= 75 ? 'A' : score >= 60 ? 'B' : score >= 45 ? 'C' : score >= 30 ? 'D' : 'F';
  const color = score >= 70 ? 'var(--green2)' : score >= 45 ? 'var(--yellow)' : 'var(--red2)';
  const label = score >= 70 ? '우수' : score >= 45 ? '양호' : '주의';
  return { score, grade, color, label, savingsRate, expenseRatio, halbuPct, streak, budgetCompliance };
}

function _calcMonthCF(d) {
  const ym = yyyymm(d);
  const ymStr = String(ym);
  const income = state.entries
    .filter((e) => e.type === 'income' && e.repeat === '매월')
    .reduce((s, e) => s + e.amount, 0);
  const fixedExp = state.entries
    .filter((e) => e.type === 'expense' && e.repeat === '매월' && (!e.endMonth || parseInt(e.endMonth, 10) >= ym))
    .reduce((s, e) => s + e.amount, 0);
  const cd = state.cardData[ymStr] || {};
  const ledger = getLedgerMonth(d.getFullYear(), d.getMonth());
  const expense = fixedExp + (cd.hyundai || 0) + (cd.kookmin || 0) + ledger.expense;
  return { income, expense, net: income - expense, ym };
}

function _buildDonutSvg(cats, total, R = 52, CX = 60, CY = 60) {
  if (!cats.length || total === 0) return '';
  let paths = '', angle = -Math.PI / 2;
  cats.forEach(([cat, amt]) => {
    const pct = amt / total;
    const a = pct * 2 * Math.PI;
    const x1 = CX + R * Math.cos(angle), y1 = CY + R * Math.sin(angle);
    const x2 = CX + R * Math.cos(angle + a), y2 = CY + R * Math.sin(angle + a);
    const large = a > Math.PI ? 1 : 0;
    const col = REPORT_CAT_COLORS[cat] || '#64748b';
    paths += `<path d="M${CX},${CY} L${x1.toFixed(1)},${y1.toFixed(1)} A${R},${R} 0 ${large},1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${col}" opacity="0.88"/>`;
    angle += a;
  });
  paths += `<circle cx="${CX}" cy="${CY}" r="${Math.round(R * 0.48)}" fill="var(--bg2)"/>`;
  return paths;
}




// ════════════════════════════════════════════════════════
// 연간 히트맵 (GitHub contribution style)
// ════════════════════════════════════════════════════════
export function _renderHeatmap(year) {
  const el = document.getElementById('ledger-heatmap');
  if (!el) return;

  // 해당 연도의 모든 일별 지출 수집
  const dayExp = {};
  const yearPfx = `${year}-`;
  for (const [dk, items] of Object.entries(state.ledgerData || {})) {
    if (!dk.startsWith(yearPfx)) continue;
    const exp = items.filter(i => i.type === 'expense').reduce((s, i) => s + i.amount, 0);
    if (exp > 0) dayExp[dk] = exp;
  }

  const maxExp = Math.max(...Object.values(dayExp), 1);
  const jan1 = new Date(year, 0, 1);
  const startDow = jan1.getDay(); // 0=일
  const totalDays = (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 366 : 365;

  const cellSize = 13, gap = 2;
  const cols = Math.ceil((totalDays + startDow) / 7);
  const W = cols * (cellSize + gap);
  const H = 7 * (cellSize + gap);

  let cells = '';
  const monthLabels = [];
  let lastMonth = -1;

  for (let i = 0; i < totalDays + startDow; i++) {
    const col = Math.floor(i / 7);
    const row = i % 7;
    if (i < startDow) continue; // 첫 주 빈칸
    const dayIdx = i - startDow;
    const d = new Date(year, 0, dayIdx + 1);
    const dk = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    const exp = dayExp[dk] || 0;
    const intensity = exp > 0 ? Math.min(1, exp / maxExp) : 0;

    // 월 레이블
    if (d.getMonth() !== lastMonth && row === 0) {
      lastMonth = d.getMonth();
      monthLabels.push({ col, label: `${d.getMonth() + 1}월` });
    }

    const col4 = intensity === 0 ? 'var(--bg4)' :
      intensity < 0.33 ? '#1e4620' : intensity < 0.66 ? '#296b30' : '#2ea043';
    const x = col * (cellSize + gap);
    const y = row * (cellSize + gap);
    cells += `<rect x="${x}" y="${y + 14}" width="${cellSize}" height="${cellSize}" rx="2" fill="${col4}" opacity="${exp > 0 ? '0.92' : '0.4'}"><title>${dk}: ${exp > 0 ? fmtShort(exp) : '기록 없음'}</title></rect>`;
  }

  const labels = monthLabels.map(({ col, label }) =>
    `<text x="${col * (cellSize + gap)}" y="11" fill="var(--text3)" font-size="9" font-family="monospace">${label}</text>`
  ).join('');

  el.innerHTML = `<svg width="${W}" height="${H + 14}" viewBox="0 0 ${W} ${H + 14}" style="overflow:visible">${labels}${cells}</svg>`;
}

// ════════════════════════════════════════════════════════
// 카테고리별 6개월 트렌드 차트
// ════════════════════════════════════════════════════════
let _trendSelectedCats = [];

export function setTrendCategory(cat) {
  if (_trendSelectedCats.includes(cat)) {
    _trendSelectedCats = _trendSelectedCats.filter(c => c !== cat);
  } else if (_trendSelectedCats.length < 4) {
    _trendSelectedCats.push(cat);
  }
  document.querySelectorAll('#report-cat-trend-chips .ledger-tag-btn').forEach(b =>
    b.classList.toggle('active', _trendSelectedCats.includes(b.dataset.cat))
  );
  _renderTrendChart();
}

function _renderCategoryTrend() {
  const chipsEl = document.getElementById('report-cat-trend-chips');
  const chartEl = document.getElementById('report-cat-trend-chart');
  if (!chipsEl || !chartEl) return;

  const now = today();
  const months = [];
  const allCatTotals = {};

  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const prefix = `${d.getFullYear()}-${p2(d.getMonth() + 1)}`;
    const catMonth = {};
    for (const [dk, items] of Object.entries(state.ledgerData || {})) {
      if (!dk.startsWith(prefix)) continue;
      for (const item of items) {
        if (item.type !== 'expense') continue;
        catMonth[item.category] = (catMonth[item.category] || 0) + item.amount;
        allCatTotals[item.category] = (allCatTotals[item.category] || 0) + item.amount;
      }
    }
    months.push({ label: `${d.getMonth() + 1}월`, cats: catMonth });
  }

  // 상위 6개 카테고리 (6개월 합산 기준)
  const topCats = Object.entries(allCatTotals)
    .sort((a, b) => b[1] - a[1]).slice(0, 6).map(([cat]) => cat);

  if (!topCats.length) {
    chipsEl.innerHTML = '<div style="font-size:12px;color:var(--text3)">데이터 없음</div>';
    chartEl.innerHTML = '';
    return;
  }

  if (_trendSelectedCats.length === 0) _trendSelectedCats = topCats.slice(0, 2);

  chipsEl.innerHTML = topCats.map(cat =>
    `<button class="ledger-tag-btn${_trendSelectedCats.includes(cat) ? ' active' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
  ).join('');

  window._trendMonths = months;
  _renderTrendChart();
}

function _renderTrendChart() {
  const chartEl = document.getElementById('report-cat-trend-chart');
  if (!chartEl) return;
  const months = window._trendMonths;
  if (!months?.length || !_trendSelectedCats.length) {
    chartEl.innerHTML = '<div style="font-size:12px;color:var(--text3);padding:10px 0">카테고리를 선택하세요</div>';
    return;
  }

  const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#ef4444'];
  const W = 320, H = 80, PAD = { t: 10, b: 24, l: 40, r: 10 };
  const innerW = W - PAD.l - PAD.r;
  const innerH = H - PAD.t - PAD.b;
  const N = months.length;
  const stepX = innerW / (N - 1);

  const allVals = _trendSelectedCats.flatMap(cat => months.map(m => m.cats[cat] || 0));
  const maxVal = Math.max(...allVals, 1);

  let paths = '', dots = '', labels = '';

  labels = months.map((m, i) =>
    `<text x="${PAD.l + i * stepX}" y="${H}" fill="var(--text3)" font-size="8" text-anchor="middle" font-family="monospace">${m.label}</text>`
  ).join('');

  _trendSelectedCats.forEach((cat, ci) => {
    const col = COLORS[ci % COLORS.length];
    const pts = months.map((m, i) => {
      const v = m.cats[cat] || 0;
      const x = PAD.l + i * stepX;
      const y = PAD.t + innerH - (v / maxVal) * innerH;
      return { x, y, v };
    });
    paths += `<polyline points="${pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" opacity="0.9"/>`;
    dots += pts.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="${col}"><title>${escapeHtml(cat)}: ${fmtShort(p.v)}</title></circle>`).join('');
  });

  // 범례
  const legend = _trendSelectedCats.map((cat, ci) =>
    `<div style="display:flex;align-items:center;gap:4px;font-size:10px;color:var(--text2)"><div style="width:10px;height:3px;background:${COLORS[ci % COLORS.length]};border-radius:2px"></div>${escapeHtml(cat)}</div>`
  ).join('');

  chartEl.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" style="overflow:visible">${labels}${paths}${dots}</svg>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px">${legend}</div>`;
}


// ════════════════════════════════════════════════════════
// AI 주간 소비 코칭 카드
// ════════════════════════════════════════════════════════
export async function renderWeeklyCoachingCard(force = false) {
  const el = document.getElementById('ai-coaching-content');
  if (!el) return;

  if (!hasGeminiKey()) {
    el.innerHTML = `<div style="font-size:12px;color:var(--text3);padding:4px 0">Gemini API 키를 설정하면 AI 소비 코칭을 받을 수 있어요. 설정 탭에서 키를 입력해주세요.</div>`;
    return;
  }

  const CACHE_KEY = 'cashflow_coaching_cache';
  const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
  const TTL = 7 * 24 * 3600 * 1000;
  if (!force && cached && Date.now() - cached.ts < TTL) {
    el.innerHTML = `<div class="ai-coaching-body">${cached.html}</div>
      <div style="font-size:10px;color:var(--text3);margin-top:8px">마지막 업데이트: ${new Date(cached.ts).toLocaleDateString('ko-KR')}</div>`;
    return;
  }

  el.innerHTML = `<div class="ai-skeleton-wrap"><div class="ai-skeleton" style="width:82%"></div><div class="ai-skeleton" style="width:66%"></div><div class="ai-skeleton" style="width:74%"></div></div>`;

  try {
    const insight = await getWeeklyCoachingInsight(state);
    const html = renderMarkdown(insight);
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), html }));
    el.innerHTML = `<div class="ai-coaching-body">${html}</div>
      <div style="font-size:10px;color:var(--text3);margin-top:8px">방금 업데이트됨</div>`;
  } catch (err) {
    el.innerHTML = `<div style="font-size:12px;color:var(--text3)">${escapeHtml(err.message || 'AI 분석 실패')}</div>`;
  }
}

export function renderReport() {
  const now = today();

  // ── 6개월 데이터 수집 ─────────────────────────────────
  const months = [];
  for (let i = -5; i <= 0; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const cf = _calcMonthCF(d);
    months.push({ label: `${d.getMonth() + 1}월`, ...cf, d });
  }
  const curMonth = months[months.length - 1];
  const prevMonth = months[months.length - 2];

  // ── 이달 요약 헤더 ────────────────────────────────────
  const headerEl = document.getElementById('report-header-card');
  if (headerEl) {
    const savingsRate = curMonth.income > 0
      ? Math.round(((curMonth.income - curMonth.expense) / curMonth.income) * 100)
      : 0;
    const srColor = savingsRate >= 20 ? 'var(--c-pos)' : savingsRate >= 0 ? 'var(--c-text)' : 'var(--c-neg)';
    const netColor = curMonth.net >= 0 ? 'var(--c-pos)' : 'var(--c-neg)';
    const vsInc = prevMonth.income > 0 ? Math.round(((curMonth.income - prevMonth.income) / prevMonth.income) * 100) : 0;
    const vsExp = prevMonth.expense > 0 ? Math.round(((curMonth.expense - prevMonth.expense) / prevMonth.expense) * 100) : 0;
    const trendBadge = (pct, inv = false) => {
      if (pct === 0) return '';
      const good = inv ? pct < 0 : pct > 0;
      const col = good ? 'var(--c-pos)' : 'var(--c-neg)';
      const arrow = pct > 0 ? '▲' : '▼';
      return `<span style="font-size:10px;color:${col};font-weight:700;margin-left:4px">${arrow}${Math.abs(pct)}%</span>`;
    };
    headerEl.innerHTML = `
      <div class="report-hdr-title">${now.getFullYear()}년 ${now.getMonth() + 1}월</div>
      <div class="report-hdr-grid">
        <div class="report-hdr-cell">
          <div class="report-hdr-label">수입</div>
          <div class="report-hdr-val" style="color:var(--green2)">${fmtShort(curMonth.income)}${trendBadge(vsInc)}</div>
        </div>
        <div class="report-hdr-cell">
          <div class="report-hdr-label">지출</div>
          <div class="report-hdr-val">${fmtShort(curMonth.expense)}${trendBadge(vsExp, true)}</div>
        </div>
        <div class="report-hdr-cell">
          <div class="report-hdr-label">순현금</div>
          <div class="report-hdr-val" style="color:${netColor}">${fmtSigned(curMonth.net)}</div>
        </div>
        <div class="report-hdr-cell">
          <div class="report-hdr-label">저축률</div>
          <div class="report-hdr-val" style="color:${srColor}">${savingsRate}%</div>
        </div>
      </div>`;
  }

  // ── 6개월 현금 흐름 SVG 차트 ──────────────────────────
  // 설계: Y축 눈금(좌측)으로 scale 제공 → 바 위 텍스트 불필요 → 겹침 해결
  //       하단 이중 라벨: 월 이름 + 순현금(+/-) → 정보 손실 없음
  const netEl = document.getElementById('report-net-chart');
  if (netEl) {
    const isLight = document.body.classList.contains('light-theme');
    const maxAmt = Math.max(...months.flatMap(m => [m.income, m.expense]), 1);
    const W = 560, H = 186;
    const pT = 14, pR = 12, pB = 52, pL = 48; // 좌측 Y축 공간 48px
    const chartW = W - pL - pR;
    const chartH = H - pT - pB;
    const mW = chartW / months.length;
    const bW = Math.min(mW * 0.36, 28);
    const gap = 5;

    const gridCol  = isLight ? 'color-mix(in srgb, var(--accent) 8%, transparent)'  : 'rgba(255,255,255,0.07)';
    const axisCol  = isLight ? 'color-mix(in srgb, var(--accent) 18%, transparent)'  : 'rgba(255,255,255,0.15)';
    const labelCol = 'var(--c-text3)';
    const incCol   = 'var(--c-pos)';
    const expCol   = 'color-mix(in srgb, var(--c-neg) 75%, transparent)';
    const FONT     = 'Pretendard Variable,Pretendard,sans-serif';

    // ── Y축 라인 ─────────────────────────────────────────
    let grid = `<line x1="${pL}" y1="${pT}" x2="${pL}" y2="${pT+chartH}" stroke="${axisCol}" stroke-width="1.5"/>`;

    // ── Y축 눈금 4개 + 가로 그리드 라인 ─────────────────
    const TICKS = 4;
    for (let t = 1; t <= TICKS; t++) {
      const val = maxAmt * (t / TICKS);
      const y   = (pT + chartH - chartH * (t / TICKS)).toFixed(1);
      // 그리드 라인
      grid += `<line x1="${pL}" y1="${y}" x2="${W - pR}" y2="${y}" stroke="${gridCol}" stroke-width="1" stroke-dasharray="3 4"/>`;
      // Y축 눈금 텍스트 (우측 정렬, 바와 겹치지 않음)
      grid += `<text x="${pL - 5}" y="${(parseFloat(y) + 3.5).toFixed(1)}" text-anchor="end" font-size="9" fill="${labelCol}" font-family="${FONT}">${fmtShort(val)}</text>`;
    }

    // ── 바 + 하단 이중 라벨 ──────────────────────────────
    let bars = '', labels = '';
    months.forEach((m, i) => {
      const cx  = pL + (i + 0.5) * mW;
      const incH = m.income  > 0 ? Math.max((m.income  / maxAmt) * chartH, 3) : 0;
      const expH = m.expense > 0 ? Math.max((m.expense / maxAmt) * chartH, 3) : 0;
      const incX = (cx - gap / 2 - bW).toFixed(1);
      const expX = (cx + gap / 2).toFixed(1);
      const baseY = pT + chartH;

      // 수입 바
      if (incH > 0) bars += `<rect x="${incX}" y="${(baseY - incH).toFixed(1)}" width="${bW}" height="${incH.toFixed(1)}" rx="4" fill="${incCol}"/>`;
      // 지출 바
      if (expH > 0) bars += `<rect x="${expX}" y="${(baseY - expH).toFixed(1)}" width="${bW}" height="${expH.toFixed(1)}" rx="4" fill="${expCol}"/>`;

      // 하단 라벨 1: 월 이름
      const monthY = (baseY + 18).toFixed(1);
      labels += `<text x="${cx.toFixed(1)}" y="${monthY}" text-anchor="middle" font-size="10.5" fill="${labelCol}" font-family="${FONT}" font-weight="700">${m.label}</text>`;

      // 하단 라벨 2: 순현금 (+/-) — 월 이름 아래
      const net     = m.income - m.expense;
      const netSign = net >= 0 ? '+' : '';
      const netCol  = net >= 0
        ? (isLight ? 'rgba(22,163,74,0.9)' : 'color-mix(in srgb, var(--green2) 90%, transparent)')
        : (isLight ? 'color-mix(in srgb, var(--red2) 90%, transparent)' : 'color-mix(in srgb, var(--red2) 90%, transparent)');
      const netY = (baseY + 34).toFixed(1);
      labels += `<text x="${cx.toFixed(1)}" y="${netY}" text-anchor="middle" font-size="9" fill="${netCol}" font-family="${FONT}" font-weight="700">${netSign}${fmtShort(net)}</text>`;
    });

    // ── 범례 (우상단) ────────────────────────────────────
    const lx = W - pR;
    const legend = `
      <circle cx="${lx-76}" cy="12" r="4.5" fill="${incCol}"/>
      <text x="${lx-68}" y="16" font-size="10" fill="${labelCol}" font-family="${FONT}">수입</text>
      <circle cx="${lx-36}" cy="12" r="4.5" fill="${expCol}"/>
      <text x="${lx-28}" y="16" font-size="10" fill="${labelCol}" font-family="${FONT}">지출</text>`;

    netEl.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block">${grid}${bars}${labels}${legend}</svg>`;
  }

  // ── 카테고리별 지출 도넛 (클릭 시 모달) ──────────────
  const catTotals = {};
  state.entries.filter((e) => e.type === 'expense' && e.repeat === '매월')
    .forEach((e) => { catTotals[e.category] = (catTotals[e.category] || 0) + e.amount; });
  const total = Object.values(catTotals).reduce((s, v) => s + v, 0);
  const cats = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);

  const donutEl = document.getElementById('report-cat-donut');
  if (donutEl) {
    if (total === 0) {
      donutEl.innerHTML = '<div class="empty-state" style="padding:16px 0">지출 항목 없음</div>';
    } else {
      const svgPaths = _buildDonutSvg(cats, total, 44, 52, 52);
      const legend = cats.slice(0, 5).map(([cat, amt]) => {
        const col = REPORT_CAT_COLORS[cat] || '#64748b';
        const pct = Math.round((amt / total) * 100);
        return `<div class="report-cat-legend-row">
          <span style="width:8px;height:8px;border-radius:50%;background:${col};display:inline-block;flex-shrink:0"></span>
          <span style="font-size:11px;color:var(--text2)">${escapeHtml(cat)}</span>
          <div style="flex:1;height:4px;background:rgba(255,255,255,.07);border-radius:4px;margin:0 6px;overflow:hidden">
            <div style="height:100%;width:${pct}%;background:${col};border-radius:4px;opacity:.8"></div>
          </div>
          <span style="font-size:11px;font-family:var(--mono);font-weight:700;color:var(--text)">${pct}%</span>
        </div>`;
      }).join('');
      donutEl.innerHTML = `
        <svg width="104" height="104" viewBox="0 0 104 104" style="flex-shrink:0">${svgPaths}</svg>
        <div style="flex:1;display:flex;flex-direction:column;gap:6px">${legend}</div>`;
    }
  }

  // ── 카테고리 모달 렌더링 (나중에 클릭 시 사용) ────────
  window._reportCatData = { cats, total };

  // ── TOP 지출 항목 ────────────────────────────────────
  const topEl = document.getElementById('report-top-expenses');
  if (topEl) {
    const expEntries = state.entries
      .filter((e) => e.type === 'expense' && e.repeat === '매월')
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
    if (!expEntries.length) {
      topEl.innerHTML = '<div class="empty-state" style="padding:12px 0">항목 없음</div>';
    } else {
      const maxAmt2 = expEntries[0].amount;
      topEl.innerHTML = expEntries.map((e, i) => {
        const col = REPORT_CAT_COLORS[e.category] || '#64748b';
        const pct = Math.round((e.amount / maxAmt2) * 100);
        return `<div class="report-top-item">
          <span class="report-top-rank">${i + 1}</span>
          <div style="flex:1;min-width:0">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
              <span style="font-size:13px;font-weight:700;color:var(--text)">${escapeHtml(e.name)}</span>
              <span style="font-family:var(--mono);font-size:13px;font-weight:800;color:var(--red2)">-${fmtShort(e.amount)}</span>
            </div>
            <div style="height:4px;background:rgba(255,255,255,.07);border-radius:4px;overflow:hidden">
              <div style="height:100%;width:${pct}%;background:${col};border-radius:4px;opacity:.8;transition:width 0.5s ease"></div>
            </div>
            <div style="font-size:10px;color:var(--text3);margin-top:3px">${escapeHtml(e.category)} · 매월 ${e.day || '-'}일</div>
          </div>
        </div>`;
      }).join('');
    }
  }

  // ── 재정 건강 지수 ────────────────────────────────────
  const healthEl = document.getElementById('report-health-score');
  if (healthEl) {
    const hs = _calcHealthScore(curMonth);
    const { score, color: scoreColor, label: scoreLabel, savingsRate, expenseRatio, halbuPct } = hs;

    healthEl.innerHTML = `
      <div style="display:flex;align-items:center;gap:16px;margin-bottom:14px">
        <div class="report-health-circle" style="border-color:${scoreColor}">
          <div style="font-size:22px;font-weight:900;color:${scoreColor};font-family:var(--mono)">${score}</div>
          <div style="font-size:9px;color:var(--text3)">/ 100</div>
        </div>
        <div>
          <div style="font-size:16px;font-weight:800;color:${scoreColor}">${hs.grade}등급 · ${scoreLabel}</div>
          <div style="font-size:11px;color:var(--text3);margin-top:3px">재정 건강 지수 (6개 항목)</div>
        </div>
      </div>
      <div class="report-health-items">
        <div class="report-health-row">
          <span>저축률</span>
          <div class="report-health-bar-wrap"><div class="report-health-bar" style="width:${Math.min(100,Math.max(0,savingsRate))}%;background:${savingsRate >= 20 ? 'var(--green2)' : savingsRate >= 0 ? 'var(--yellow)' : 'var(--red2)'}"></div></div>
          <span style="font-family:var(--mono);font-weight:700;color:${savingsRate >= 0 ? 'var(--green2)' : 'var(--red2)'}">${savingsRate}%</span>
        </div>
        <div class="report-health-row">
          <span>지출비율</span>
          <div class="report-health-bar-wrap"><div class="report-health-bar" style="width:${Math.min(100,expenseRatio)}%;background:${expenseRatio <= 70 ? 'var(--green2)' : expenseRatio <= 85 ? 'var(--yellow)' : 'var(--red2)'}"></div></div>
          <span style="font-family:var(--mono);font-weight:700">${expenseRatio}%</span>
        </div>
        <div class="report-health-row">
          <span>할부비중</span>
          <div class="report-health-bar-wrap"><div class="report-health-bar" style="width:${halbuPct}%;background:${halbuPct <= 10 ? 'var(--green2)' : halbuPct <= 25 ? 'var(--yellow)' : 'var(--red2)'}"></div></div>
          <span style="font-family:var(--mono);font-weight:700">${halbuPct}%</span>
        </div>
        <div class="report-health-row">
          <span>기록 스트릭</span>
          <div class="report-health-bar-wrap"><div class="report-health-bar" style="width:${Math.min(100, hs.streak / 14 * 100)}%;background:${hs.streak >= 7 ? 'var(--green2)' : hs.streak >= 3 ? 'var(--yellow)' : 'var(--red2)'}"></div></div>
          <span style="font-family:var(--mono);font-weight:700;color:${hs.streak >= 7 ? 'var(--green2)' : hs.streak >= 3 ? 'var(--yellow)' : 'var(--text2)'}">${hs.streak}일</span>
        </div>
        <div class="report-health-row">
          <span>예산준수</span>
          <div class="report-health-bar-wrap"><div class="report-health-bar" style="width:${hs.budgetCompliance !== null ? hs.budgetCompliance : 50}%;background:${hs.budgetCompliance === null ? 'var(--text3)' : hs.budgetCompliance >= 80 ? 'var(--green2)' : hs.budgetCompliance >= 50 ? 'var(--yellow)' : 'var(--red2)'}"></div></div>
          <span style="font-family:var(--mono);font-weight:700">${hs.budgetCompliance !== null ? hs.budgetCompliance + '%' : '-'}</span>
        </div>
      </div>`;
  }

  // ── 전월 비교 ────────────────────────────────────────
  const momEl = document.getElementById('report-mom-compare');
  if (momEl) {
    const expDelta = curMonth.expense - prevMonth.expense;
    const inDelta  = curMonth.income  - prevMonth.income;
    const netDelta = curMonth.net     - prevMonth.net;
    momEl.innerHTML = `
      <div class="report-mom-grid">
        <div class="report-mom-item">
          <div class="report-mom-label">수입</div>
          <div class="report-mom-value" style="color:var(--green2)">${fmtShort(curMonth.income)}</div>
          <div class="report-mom-delta" style="color:${inDelta >= 0 ? 'var(--green2)' : 'var(--red2)'}">
            ${inDelta >= 0 ? '▲' : '▼'} ${fmtShort(Math.abs(inDelta))} 전월비
          </div>
        </div>
        <div class="report-mom-item">
          <div class="report-mom-label">지출</div>
          <div class="report-mom-value" style="color:var(--red2)">${fmtShort(curMonth.expense)}</div>
          <div class="report-mom-delta" style="color:${expDelta <= 0 ? 'var(--green2)' : 'var(--red2)'}">
            ${expDelta > 0 ? '▲' : '▼'} ${fmtShort(Math.abs(expDelta))} 전월비
          </div>
        </div>
        <div class="report-mom-item">
          <div class="report-mom-label">순현금</div>
          <div class="report-mom-value" style="color:${curMonth.net >= 0 ? 'var(--green2)' : 'var(--red2)'}">${fmtSigned(curMonth.net)}</div>
          <div class="report-mom-delta" style="color:${netDelta >= 0 ? 'var(--green2)' : 'var(--red2)'}">
            ${netDelta >= 0 ? '▲' : '▼'} ${fmtShort(Math.abs(netDelta))} 전월비
          </div>
        </div>
      </div>`;
  }

  renderWeeklyCoachingCard();
  _renderCategoryTrend();
  renderAnnualReview();
}

export function renderAnnualReview() {
  const yearNavEl = document.getElementById('annual-review-year-nav');
  const contentEl = document.getElementById('annual-review-content');
  if (!contentEl) return;

  const now = today();
  if (_annualReviewYear === null) _annualReviewYear = now.getFullYear();

  if (yearNavEl && !_annualReviewListenerReady) {
    yearNavEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-annual-year]');
      if (btn) {
        _annualReviewYear = parseInt(btn.dataset.annualYear, 10);
        renderAnnualReview();
      }
    });
    _annualReviewListenerReady = true;
  }

  if (yearNavEl) {
    const prevY = now.getFullYear() - 1;
    const curY = now.getFullYear();
    yearNavEl.innerHTML = [prevY, curY].map(y => `
      <button class="filter-tab ${_annualReviewYear === y ? 'active' : ''}" data-annual-year="${y}">${y}년</button>
    `).join('');
  }

  const yearPrefix = `${_annualReviewYear}-`;
  let totalIncome = 0, totalExpense = 0;
  const monthData = {};
  const catTotals = {};
  let recordDays = 0;

  for (const [dk, items] of Object.entries(state.ledgerData || {})) {
    if (!dk.startsWith(yearPrefix)) continue;
    const mm = dk.slice(5, 7);
    if (!monthData[mm]) monthData[mm] = { income: 0, expense: 0 };
    let hasEntry = false;
    for (const item of items) {
      if (item.type === 'expense') {
        totalExpense += item.amount;
        monthData[mm].expense += item.amount;
        catTotals[item.category] = (catTotals[item.category] || 0) + item.amount;
      } else {
        totalIncome += item.amount;
        monthData[mm].income += item.amount;
      }
      hasEntry = true;
    }
    if (hasEntry) recordDays++;
  }

  if (!totalIncome && !totalExpense) {
    contentEl.innerHTML = `<div class="empty-state"><div class="empty-state-icon"></div><div class="empty-state-title">${_annualReviewYear}년 데이터 없음</div><div class="empty-state-desc">가계부에 지출/수입을 기록하면 연간 리뷰가 표시됩니다</div></div>`;
    return;
  }

  const totalSavings = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 100) : 0;

  const months = Object.entries(monthData);
  const bestMonth = months.length ? months.reduce((b, [m, d]) => {
    const net = d.income - d.expense;
    return (!b || net > b.net) ? { m, net } : b;
  }, null) : null;
  const worstMonth = months.length ? months.reduce((w, [m, d]) => {
    const net = d.income - d.expense;
    return (!w || net < w.net) ? { m, net } : w;
  }, null) : null;
  const topCat = Object.entries(catTotals).sort((a, b) => b[1] - a[1])[0];

  const netColor = totalSavings >= 0 ? 'var(--green2)' : 'var(--red2)';
  const srColor = savingsRate >= 20 ? 'var(--green2)' : savingsRate >= 0 ? 'var(--yellow)' : 'var(--red2)';

  contentEl.innerHTML = `
    <div class="annual-review-cards">
      <div class="annual-review-stat-card">
        <div class="ar-stat-icon">${icon('income', 20)}</div>
        <div class="ar-stat-label">총 수입</div>
        <div class="ar-stat-value" style="color:var(--green2)">${fmtShort(totalIncome)}</div>
      </div>
      <div class="annual-review-stat-card">
        <div class="ar-stat-icon">${icon('coin', 20)}</div>
        <div class="ar-stat-label">총 지출</div>
        <div class="ar-stat-value" style="color:var(--red2)">${fmtShort(totalExpense)}</div>
      </div>
      <div class="annual-review-stat-card">
        <div class="ar-stat-icon">${icon('trend', 20)}</div>
        <div class="ar-stat-label">총 저축</div>
        <div class="ar-stat-value" style="color:${netColor}">${fmtSigned(totalSavings)}</div>
      </div>
      <div class="annual-review-stat-card">
        <div class="ar-stat-icon">${icon('target', 20)}</div>
        <div class="ar-stat-label">저축률</div>
        <div class="ar-stat-value" style="color:${srColor}">${savingsRate}%</div>
      </div>
    </div>
    <div class="annual-review-highlights">
      ${topCat ? `<div class="ar-highlight-row"><span class="ar-hl-icon">${icon('chart', 18)}</span><div><div class="ar-hl-title">최다 지출 카테고리</div><div class="ar-hl-val">${escapeHtml(topCat[0])} <span style="color:var(--red2)">${fmtShort(topCat[1])}</span></div></div></div>` : ''}
      ${bestMonth ? `<div class="ar-highlight-row"><span class="ar-hl-icon">${icon('trend', 18)}</span><div><div class="ar-hl-title">최고 절약한 달</div><div class="ar-hl-val">${parseInt(bestMonth.m, 10)}월 <span style="color:var(--green2)">${fmtSigned(bestMonth.net)}</span></div></div></div>` : ''}
      ${worstMonth && worstMonth.m !== bestMonth?.m ? `<div class="ar-highlight-row"><span class="ar-hl-icon">${icon('alert', 18)}</span><div><div class="ar-hl-title">지출이 많았던 달</div><div class="ar-hl-val">${parseInt(worstMonth.m, 10)}월 <span style="color:var(--red2)">${fmtSigned(worstMonth.net)}</span></div></div></div>` : ''}
      <div class="ar-highlight-row"><span class="ar-hl-icon">${icon('calendar', 18)}</span><div><div class="ar-hl-title">가계부 기록한 날</div><div class="ar-hl-val">${recordDays}일</div></div></div>
    </div>`;
}

export function renderReportCatModal() {
  const { cats, total } = window._reportCatData || { cats: [], total: 0 };
  const el = document.getElementById('report-cat-modal-content');
  if (!el || !cats.length) return;

  const svgPaths = _buildDonutSvg(cats, total, 68, 80, 80);
  const rows = cats.map(([cat, amt], i) => {
    const col = REPORT_CAT_COLORS[cat] || '#64748b';
    const pct = Math.round((amt / total) * 100);
    return `<div class="report-modal-cat-row" style="animation-delay:${i * 40}ms">
      <span style="width:10px;height:10px;border-radius:50%;background:${col};flex-shrink:0;margin-top:3px"></span>
      <div style="flex:1">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <span style="font-size:14px;font-weight:700">${escapeHtml(cat)}</span>
          <span style="font-family:var(--mono);font-size:14px;font-weight:800;color:var(--red2)">-${fmtShort(amt)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:5px">
          <div style="flex:1;height:6px;background:rgba(255,255,255,.07);border-radius:6px;overflow:hidden">
            <div style="height:100%;width:${pct}%;background:${col};border-radius:6px;opacity:.85"></div>
          </div>
          <span style="font-size:11px;color:var(--text3);min-width:30px;text-align:right">${pct}%</span>
        </div>
      </div>
    </div>`;
  }).join('');

  el.innerHTML = `
    <div style="display:flex;flex-direction:column;align-items:center;padding:16px 0 8px">
      <svg width="160" height="160" viewBox="0 0 160 160">${svgPaths}
        <text x="80" y="76" fill="var(--text)" font-size="11" text-anchor="middle" font-family="monospace" font-weight="700">총 지출</text>
        <text x="80" y="91" fill="var(--accent2)" font-size="13" text-anchor="middle" font-family="monospace" font-weight="900">${fmtShort(total)}</text>
      </svg>
    </div>
    <div style="padding:0 4px 16px;display:flex;flex-direction:column;gap:10px">${rows}</div>`;
}
