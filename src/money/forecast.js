// ════════════════════════════════════════════════════════
// money/forecast.js — 잔고 예측
// ════════════════════════════════════════════════════════
import { DAYS_KR } from '../config';
import { today, dateKey, yyyymm, p2, fmtShort, escapeHtml } from '../utils';
import { state } from '../state';
import { buildForecast, getSpendModel, estimateOn } from '../forecast';
import { simulateBalance, fixedMatcher } from '../spendModel';
import { NON_SPENDING } from '../insights';
import { save } from '../state';

let _chartPeriod = 30;

/** 축 눈금은 좁으니 '원'을 빼고 짧게 */
function _axis(v) {
  const a = Math.abs(v), sign = v < 0 ? '-' : '';
  if (a >= 1e8) return sign + (a / 1e8).toFixed(a >= 1e9 ? 0 : 1).replace(/\.0$/, '') + '억';
  if (a >= 1e4) return sign + Math.round(a / 1e4).toLocaleString() + '만';
  return sign + Math.round(a).toLocaleString();
}
let _forecastFilter = 'event';

// ════════════════════════════════════════════════════════
// 예측
// ════════════════════════════════════════════════════════
export function setChartPeriod(days, btn) {
  _chartPeriod = days;
  document.querySelectorAll('.period-btn').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  renderForecast();
}

export function setForecastFilter(filter, btn) {
  _forecastFilter = filter;
  document
    .querySelectorAll('#page-forecast .filter-tab')
    .forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  renderForecastTable();
}

export function renderForecast() {
  // 위험 기준선 입력칸을 항상 저장된 값과 맞춘다 (입력 중이면 건드리지 않음)
  const dl = document.getElementById('danger-line-input');
  if (dl && document.activeElement !== dl) dl.value = state.dangerLine || '';
  renderForecastInsights();
  renderForecastChart();
  renderMonthlyChart();
  renderForecastTable();
}

function renderForecastInsights() {
  const card = document.getElementById('forecast-insights-card');
  const contentEl = document.getElementById('forecast-insights-content');
  if (!card || !contentEl) return;

  const fc = buildForecast(365);
  const dangerDays = fc.filter((f) => f.balance < state.dangerLine && f.events.length > 0);
  const topExpense = fc.filter((f) => f.expense > 0).sort((a, b) => b.expense - a.expense)[0];

  if (dangerDays.length === 0 && !topExpense) {
    card.style.display = 'none';
    return;
  }

  card.style.display = '';
  let html = '';

  if (dangerDays.length > 0) {
    html += `<div style="margin-bottom:${topExpense ? '12px' : '0'}">
      <div style="font-size:11px;color:var(--text3);font-weight:700;letter-spacing:0.8px;margin-bottom:6px">위험 예상일 (${dangerDays.length}건)</div>`;
    html += dangerDays
      .slice(0, 5)
      .map(
        (f) =>
          `<div class="danger-day-row">
            <span class="danger-day-date">${f.date.getMonth() + 1}/${f.date.getDate()}</span>
            <span class="danger-day-balance">${fmtShort(f.balance)}</span>
          </div>`,
      )
      .join('');
    if (dangerDays.length > 5)
      html += `<div style="font-size:11px;color:var(--text3);padding-top:5px">외 ${dangerDays.length - 5}건 더</div>`;
    html += '</div>';
  }

  if (topExpense) {
    const names = topExpense.events
      .slice(0, 2)
      .map((e) => escapeHtml(e.name))
      .join(', ');
    html += `<div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid var(--border)">
      <div>
        <div style="font-size:11px;color:var(--text3);font-weight:700;letter-spacing:0.8px">최대 지출일</div>
        <div style="font-size:12px;color:var(--text);margin-top:2px">${topExpense.date.getMonth() + 1}/${topExpense.date.getDate()}, ${names}</div>
      </div>
      <span style="font-family:var(--mono);font-size:14px;font-weight:800;color:var(--red2)">-${fmtShort(topExpense.expense)}</span>
    </div>`;
  }

  contentEl.innerHTML = html;
}

export function renderForecastChart() {
  const el = document.getElementById('forecast-chart');
  if (!el) return;
  const model = estimateOn() ? getSpendModel() : null;
  const fc = buildForecast(_chartPeriod, [], { model });
  if (!fc.length) { el.innerHTML = ''; return; }
  const sim = model?.ok ? _simulate(fc, model) : null;
  _renderEstimateNote(model, fc, sim);

  const vals = fc.map((f) => f.balance).concat(sim ? [...sim.p10, ...sim.p90] : []);
  const min = Math.min(...vals, 0);
  const max = Math.max(...vals, state.dangerLine);
  const range = max - min || 1;

  const W = 360, H = 156;
  const pT = 12, pR = 10, pB = 24, pL = 46;
  const cW = W - pL - pR, cH = H - pT - pB;

  el.setAttribute('viewBox', `0 0 ${W} ${H}`);

  const px = (i) => pL + (i / Math.max(fc.length - 1, 1)) * cW;
  const py = (v) => pT + cH - ((v - min) / range) * cH;

  const coords = fc.map((f, i) => [px(i), py(f.balance)]);

  function smoothPath(points) {
    if (points.length < 2) return `M ${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
    let d = `M ${points[0][0].toFixed(1)},${points[0][1].toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];
      const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
      const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
      const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
      const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d;
  }

  const linePath = smoothPath(coords);
  // 80% 범위 띠: 위쪽(90%)을 따라가고 아래쪽(10%)으로 돌아온다
  let bandHtml = '';
  if (sim) {
    const up = sim.p90.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`);
    const dn = sim.p10.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).reverse();
    bandHtml = `<polygon points="${up.concat(dn).join(' ')}" fill="var(--c-accent)" opacity="0.16" clip-path="url(#fcClip)"/>`;
  }
  const bottomY = (pT + cH).toFixed(1);
  const areaPath = `${linePath} L ${(pL + cW).toFixed(1)},${bottomY} L ${pL.toFixed(1)},${bottomY} Z`;

  let gridHtml = '';
  const tickCount = 4;
  for (let t = 0; t <= tickCount; t++) {
    const v = min + (range / tickCount) * t;
    const y = py(v).toFixed(1);
    gridHtml += `
      <line x1="${pL}" y1="${y}" x2="${W - pR}" y2="${y}" stroke="var(--c-line)" stroke-width="1"/>
      <text x="${pL - 6}" y="${(parseFloat(y) + 3.5).toFixed(1)}" fill="var(--text3)" font-size="10.5" text-anchor="end" font-family="Pretendard Variable,Pretendard,sans-serif">${_axis(v)}</text>`;
  }

  const dangerY = py(state.dangerLine);
  const zeroY = py(0);
  let dangerHtml = '';
  if (state.dangerLine > min && state.dangerLine <= max) {
    dangerHtml = `
      <rect x="${pL}" y="${dangerY.toFixed(1)}" width="${cW}" height="${Math.max(0, zeroY - dangerY).toFixed(1)}" fill="color-mix(in srgb, var(--yellow) 6%, transparent)"/>
      <line x1="${pL}" y1="${dangerY.toFixed(1)}" x2="${W - pR}" y2="${dangerY.toFixed(1)}" stroke="var(--c-warn)" stroke-width="1.2" stroke-dasharray="4 3"/>
      <text x="${pL + 4}" y="${(dangerY - 4).toFixed(1)}" fill="var(--c-warn)" font-size="10" font-family="Pretendard Variable,Pretendard,sans-serif">위험</text>`;
  }

  const step = _chartPeriod <= 30 ? 7 : _chartPeriod <= 90 ? 14 : 30;
  let dateLabels = '';
  fc.forEach((f, i) => {
    const last = i === fc.length - 1;
    // 마지막 날짜와 겹치는 눈금은 건너뛴다
    if (!last && (i % step !== 0 || fc.length - 1 - i < step * 0.6)) return;
    dateLabels += `<text x="${px(i).toFixed(1)}" y="${H - 4}" fill="var(--text3)" font-size="10.5" text-anchor="${last ? 'end' : i === 0 ? 'start' : 'middle'}" font-family="Pretendard Variable,Pretendard,sans-serif">${f.date.getMonth() + 1}/${f.date.getDate()}</text>`;
  });

  let dots = '';
  fc.forEach((f, i) => {
    if (!f.income && !(f.expense - (f.est || 0))) return;
    const fill = f.balance < state.dangerLine ? 'var(--c-neg)' : f.income > 0 ? 'var(--c-pos)' : 'var(--c-neg)';
    dots += `<circle cx="${px(i).toFixed(1)}" cy="${py(f.balance).toFixed(1)}" r="2.5" fill="${fill}" opacity="0.9"/>`;
  });

  el.innerHTML = `
    <defs>
      <linearGradient id="fcLineGrad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="var(--c-accent)"/>
        <stop offset="100%" stop-color="var(--c-accent)"/>
      </linearGradient>
      <linearGradient id="fcAreaGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--c-accent)" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="var(--c-accent)" stop-opacity="0.01"/>
      </linearGradient>
      <clipPath id="fcClip">
        <rect x="${pL}" y="${pT}" width="${cW}" height="${cH}"/>
      </clipPath>
    </defs>
    ${gridHtml}
    ${dangerHtml}
    ${sim ? '' : `<path d="${areaPath}" fill="url(#fcAreaGrad)" clip-path="url(#fcClip)"/>`}
    ${bandHtml}
    <path d="${linePath}" fill="none" stroke="url(#fcLineGrad)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" clip-path="url(#fcClip)"/>
    ${dots}
    ${dateLabels}`;
}

function _simulate(fc, model) {
  const days = fc.map((f) => {
    const bills = f.events.filter((e) => e.estimate && e.cardId).map((e) => ({ id: e.cardId, amt: e.amt }));
    const billSum = bills.reduce((s, b) => s + b.amt, 0);
    return { fixedDelta: f.income - (f.expense - (f.est || 0) - billSum), weekday: f.date.getDay(), est: f.est || 0, bills };
  });
  // 같은 데이터면 같은 결과 (다시 그려도 띠가 흔들리지 않게)
  const seed = Math.round(state.balance) ^ (fc.length * 2654435761) ^ Math.round(model.daily * 7);
  return simulateBalance(state.balance, days, model, state.dangerLine, { seed });
}

function _renderEstimateNote(model, fc, sim) {
  const el = document.getElementById('fc-est-note');
  if (!el) return;
  const on = estimateOn();
  const legendBand = document.getElementById('fc-legend-band');
  if (legendBand) legendBand.style.display = sim ? '' : 'none';
  const btn = (label) => `<button type="button" class="fc-est-toggle" data-fc-est="${on ? 'off' : 'on'}">${label}</button>`;
  if (!on) {
    el.innerHTML = `<div class="fc-est-row"><span>고정 항목과 카드값만으로 계산하고 있어요</span>${btn('생활비 넣기')}</div>`;
    return;
  }
  if (!model?.ok) {
    el.innerHTML = '<div class="fc-est-row"><span>가계부를 4주 넘게 쓰면 평소 생활비도 예측에 넣어 드려요</span></div>';
    return;
  }
  let html = `<div class="fc-est-row"><span>지난 ${model.months}개월 가계부를 보고 생활비 하루 약 <b>${fmtShort(Math.round(model.daily))}</b>을 함께 뺐어요</span>${btn('빼고 보기')}</div>`;
  if (sim) {
    const last = fc[fc.length - 1];
    const lo = sim.p10[sim.p10.length - 1], hi = sim.p90[sim.p90.length - 1];
    const pct = Math.round(sim.pBelow * 100);
    const tone = pct >= 30 ? ' warn' : '';
    html += `<div class="fc-range">
      <div class="fc-range-item"><span class="fc-range-k">${last.date.getMonth() + 1}/${last.date.getDate()} 잔고 (80% 확률)</span><b>${_axis(lo)}~${_axis(hi)}원</b></div>
      <div class="fc-range-item${tone}"><span class="fc-range-k">위험 기준선 아래로 갈 확률</span><b>${pct < 1 && sim.pBelow > 0 ? '1% 미만' : pct + '%'}</b></div>
    </div>`;
  }
  el.innerHTML = html;
}

export function toggleForecastEstimate(on) {
  state.forecastEstimate = !!on;
  save();
  renderForecast();
}

export function renderMonthlyChart() {
  const now = today();
  const months = [];
  const model = estimateOn() ? getSpendModel() : null;
  const isFixed = fixedMatcher(state.entries || []);
  let anyVariable = false;

  for (let i = -2; i <= 3; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const ym = yyyymm(d);
    const income = state.entries
      .filter(
        (e) =>
          e.type === 'income' &&
          e.repeat === '매월' &&
          (!e.endMonth || parseInt(e.endMonth, 10) >= ym)
      )
      .reduce((sum, e) => sum + e.amount, 0);

    const expense = state.entries
      .filter(
        (e) =>
          e.type === 'expense' &&
          e.repeat === '매월' &&
          (!e.endMonth || parseInt(e.endMonth, 10) >= ym)
      )
      .reduce((sum, e) => sum + e.amount, 0);

    // 생활비: 지난 달은 가계부 실제값, 이번 달은 쓴 만큼 더하기 남은 날 추정, 다음 달부터는 추정
    const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const prefix = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-`;
    let actual = 0;
    if (i <= 0) {
      for (const [dk, items] of Object.entries(state.ledgerData || {})) {
        if (!dk.startsWith(prefix)) continue;
        for (const it of items) if (it.type === 'expense' && !NON_SPENDING.has(it.category) && !isFixed(it)) actual += Number(it.amount) || 0;
      }
    }
    const daily = model?.ok ? model.daily : 0;
    const variable = i < 0 ? actual : i === 0 ? actual + daily * (dim - now.getDate()) : daily * dim;
    if (variable > 0) anyVariable = true;

    months.push({
      label: `${d.getMonth() + 1}월`,
      income,
      expense: expense + Math.round(variable),
      variable: Math.round(variable),
      future: i > 0,
    });
  }

  const maxVal = Math.max(...months.map((m) => Math.max(m.income, m.expense)), 1);
  const el = document.getElementById('monthly-chart');
  if (!el) return;
  if (months.every((m) => !m.income && !m.expense)) {
    el.innerHTML = '<div class="empty-state" style="padding:18px 0"><div class="empty-state-desc">월급, 월세 같은 고정 항목을 넣으면<br>달마다 들어오고 나갈 돈을 보여드려요</div></div>';
    return;
  }

  el.innerHTML = `
    <div class="monthly-chart-bar">
      ${months
        .map(
          (m) => `
            <div>
              <div style="font-size:11px;color:var(--text3);margin-bottom:4px;font-weight:600">${m.label}${m.future && m.variable ? ' <span style="font-weight:500">(예상)</span>' : ''}</div>
              <div class="bar-row">
                <span class="bar-label" style="color:var(--green2)">수입</span>
                <div class="bar-track">
                  <div class="bar-fill income" style="width:${((m.income / maxVal) * 100).toFixed(1)}%"></div>
                </div>
                <span class="bar-value" style="color:var(--green2)">${fmtShort(m.income)}</span>
              </div>
              <div class="bar-row">
                <span class="bar-label" style="color:var(--red2)">지출</span>
                <div class="bar-track">
                  <div class="bar-fill expense" style="width:${((m.expense / maxVal) * 100).toFixed(1)}%"></div>
                </div>
                <span class="bar-value" style="color:var(--red2)">${fmtShort(m.expense)}</span>
              </div>
            </div>
          `
        )
        .join('<div style="height:8px"></div>')}
    </div>
    ${anyVariable ? '<div class="fc-month-note">지출에는 가계부 생활비가 들어 있어요. 고정 항목처럼 이미 따로 센 지출은 빼고 계산했어요.</div>' : ''}
  `;
}

// 사용자가 펼치거나 접은 달 (키: 'YYYY-M'). 기본값은 이번 달과 위험한 달만 펼침
const _monthToggle = new Map();

export function renderForecastTable() {
  const fc = buildForecast(365);
  const todayKey = dateKey(today());
  // 달별로 묶기
  const months = [];
  for (const f of fc) {
    const key = `${f.date.getFullYear()}-${f.date.getMonth() + 1}`;
    let g = months[months.length - 1];
    if (!g || g.key !== key) { g = { key, y: f.date.getFullYear(), m: f.date.getMonth() + 1, days: [], inc: 0, exp: 0, min: Infinity, danger: 0 }; months.push(g); }
    g.days.push(f);
    g.inc += f.income; g.exp += f.expense;
    if (f.balance < g.min) g.min = f.balance;
    if (f.balance < state.dangerLine) g.danger++;
  }

  let html = '';
  months.forEach((g, idx) => {
    const rows = g.days.filter((f) => {
      if (_forecastFilter === 'event' && f.income === 0 && f.expense - (f.est || 0) === 0) return false;
      if (_forecastFilter === 'danger' && f.balance >= state.dangerLine) return false;
      return true;
    });
    if (!rows.length) return;
    const open = _monthToggle.has(g.key) ? _monthToggle.get(g.key) : (idx === 0 || g.danger > 0);
    const end = g.days[g.days.length - 1].balance;
    html += `<tr class="month-header fc-month${open ? ' open' : ''}${g.danger ? ' has-danger' : ''}" data-month="${g.key}" role="button" tabindex="0" aria-expanded="${open}">
      <td colspan="6"><div class="fc-month-row">
        <span class="fc-month-name">${g.y}년 ${g.m}월</span>
        ${g.danger ? `<span class="fc-month-badge">위험 ${g.danger}일</span>` : ''}
        <span class="fc-month-end">월말 ${fmtShort(end)}</span>
        <span class="fc-month-chev" aria-hidden="true"></span>
      </div></td></tr>`;
    if (!open) return;
    for (const f of rows) {
      const isDanger = f.balance < state.dangerLine;
      const dow = f.date.getDay();
      const dayClass = 'col-day' + (dow === 0 ? ' sun' : dow === 6 ? ' sat' : '');
      const isToday = dateKey(f.date) === todayKey;
      html += `
      <tr class="${isDanger ? 'danger' : f.income > 0 ? 'income-row' : ''}${isToday ? ' is-today' : ''}">
        <td class="col-date">${g.m}/${p2(f.date.getDate())}</td>
        <td class="${dayClass}">${DAYS_KR[dow]}</td>
        <td class="col-in">${f.income > 0 ? fmtShort(f.income) : '-'}</td>
        <td class="col-out${f.est && f.expense === f.est ? ' est' : ''}">${f.expense > 0 ? fmtShort(f.expense) : '-'}</td>
        <td class="col-bal${isDanger ? ' danger' : ''}">${fmtShort(f.balance)}</td>
        <td class="col-status">${isDanger ? '<span class="st-dot danger"></span>' : f.income ? '<span class="st-dot in"></span>' : f.expense ? '<span class="st-dot out"></span>' : ''}</td>
      </tr>`;
    }
  });
  if (!html) html = `<tr><td colspan="6" class="fc-empty">${_forecastFilter === 'danger' ? '1년 동안 위험한 날이 없어요' : '표시할 날이 없어요'}</td></tr>`;

  const el = document.getElementById('forecast-tbody');
  if (el) {
    el.innerHTML = html;
    if (!el.dataset.accordion) {
      el.dataset.accordion = '1';
      const toggle = (row) => {
        const key = row.dataset.month;
        _monthToggle.set(key, !row.classList.contains('open'));
        renderForecastTable();
      };
      el.addEventListener('click', (e) => { const row = e.target.closest('tr.fc-month'); if (row) toggle(row); });
      el.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const row = e.target.closest('tr.fc-month'); if (row) { e.preventDefault(); toggle(row); }
      });
    }
  }
}
