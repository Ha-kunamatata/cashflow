// ════════════════════════════════════════════════════════
// money/ledger.js — 가계부(달력, 월별 요약)
// ════════════════════════════════════════════════════════
import { monthEndProjection } from '../projection';
import { LEDGER_CAT_COLORS } from '../config';
import { today, dateKey, yyyymm, p2, fmtShort, fmtSigned, escapeHtml } from '../utils';
import { state } from '../state';
import { buildForecast } from '../forecast';
import { renderBudget } from './budget';
import { getLedgerDay, getLedgerMonth, getLedgerYear } from './ledgerData';
import { _renderHeatmap } from './report';

export let currentLedgerYear = today().getFullYear();
export let currentLedgerMonth = today().getMonth();

// 마지막으로 보던 가계부 월 복원
try {
  const saved = JSON.parse(localStorage.getItem('cashflow_ledger_ym') || 'null');
  if (saved && typeof saved.y === 'number' && typeof saved.m === 'number') {
    currentLedgerYear = saved.y;
    currentLedgerMonth = saved.m;
  }
} catch (_) {}

let _selectedLedgerDate = null;
let _ledgerSubTab   = 'calendar'; // 'calendar' | 'stats'
let _ledgerStatsTab = 'monthly';  // 'monthly' | 'annual'

export function setSelectedLedgerDate(dk) {
  _selectedLedgerDate = dk;
}

export function setLedgerSubTab(tab) {
  _ledgerSubTab = tab;
  document.querySelectorAll('#page-ledger .ledger-sub-tab').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.tab === tab)
  );
  const cal      = document.getElementById('ledger-view-calendar');
  const stats    = document.getElementById('ledger-view-stats');
  const budget   = document.getElementById('ledger-view-budget');
  const forecast = document.getElementById('ledger-view-forecast');
  if (cal)      cal.style.display      = tab === 'calendar' ? '' : 'none';
  if (stats)    stats.style.display    = tab === 'stats'    ? '' : 'none';
  if (budget)   budget.style.display   = tab === 'budget'   ? '' : 'none';
  if (forecast) forecast.style.display = tab === 'forecast' ? '' : 'none';
  if (tab === 'stats')    renderLedgerStats();
  if (tab === 'budget')   renderBudget();
  if (tab === 'forecast') renderLedgerForecast();
}

export function setLedgerStatsTab(tab) {
  _ledgerStatsTab = tab;
  document.querySelectorAll('.ledger-stats-tab').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.tab === tab)
  );
  renderLedgerStats();
}

// ════════════════════════════════════════════════════════
// 가계부 탭
// ════════════════════════════════════════════════════════
export function renderLedger() {
  if (_ledgerSubTab === 'stats') {
    renderLedgerStats();
  } else if (_ledgerSubTab === 'forecast') {
    renderLedgerForecast();
  } else {
    renderLedgerCalendar();
  }
  // 탭 전환 시 fade-in
  const activeView = document.querySelector('#page-ledger [id^="ledger-view-"]:not([style*="display:none"]):not([style*="display: none"])');
  if (activeView) {
    activeView.classList.remove('tab-fade-in');
    void activeView.offsetWidth; // reflow trigger
    activeView.classList.add('tab-fade-in');
  }
}

// ── 가계부 내 예측 뷰 ──────────────────────────────────
let _lfPeriod = 30;
let _lfNavMonth = 0; // 0 = current, +1 = next, etc.

export function setLedgerForecastPeriod(days, btn) {
  _lfPeriod = days;
  document.querySelectorAll('[data-lf-period]').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderLedgerForecast();
}

export function shiftLedgerForecastMonth(delta) {
  _lfNavMonth = Math.max(-12, Math.min(24, _lfNavMonth + delta));
  renderLedgerForecast();
}

export function renderLedgerForecast() {
  const fc = buildForecast(365);
  const DAYS_KR = ['일', '월', '화', '수', '목', '금', '토'];

  // ── 예측 요약 카드 ─────────────────────────────────────
  const summaryEl = document.getElementById('ledger-forecast-summary');
  if (summaryEl) {
    const t = today();
    const months = [0, 1].map(offset => {
      const d = new Date(t.getFullYear(), t.getMonth() + offset, 1);
      const ymNum = d.getFullYear() * 100 + (d.getMonth() + 1);
      const monthFc = fc.filter(f => f.ym === ymNum);
      const totalInc = monthFc.reduce((s, f) => s + f.income, 0);
      const totalExp = monthFc.reduce((s, f) => s + f.expense, 0);
      const net = totalInc - totalExp;
      const dangerDays = monthFc.filter(f => f.balance < (state.dangerLine || 0)).length;
      const savRate = totalInc > 0 ? Math.max(0, Math.round((1 - totalExp / totalInc) * 100)) : 0;
      return { label: `${d.getMonth() + 1}월`, totalInc, totalExp, net, dangerDays, savRate };
    });

    const allDangerDays = fc.filter(f => f.balance < (state.dangerLine || 0));
    const firstDanger = allDangerDays[0];
    const dangerCount = allDangerDays.length;
    const minDangerBal = dangerCount > 0 ? Math.min(...allDangerDays.map(f => f.balance)) : 0;

    // 30일 내 큰 지출 TOP 3
    const bigEvents = [];
    fc.slice(0, 30).forEach(f => {
      f.events.filter(e => e.type === 'expense' && e.amt >= 50_000).forEach(e => {
        bigEvents.push({ date: `${f.date.getMonth()+1}/${f.date.getDate()}`, name: e.name, amt: e.amt });
      });
    });
    bigEvents.sort((a, b) => b.amt - a.amt);
    const top3 = bigEvents.slice(0, 3);

    summaryEl.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px">
        ${months.map(m => `
          <div style="background:linear-gradient(135deg,color-mix(in srgb, var(--accent) 10%, transparent),color-mix(in srgb, var(--accent) 7%, transparent));border:1px solid color-mix(in srgb, var(--accent) 18%, transparent);border-radius:16px;padding:14px">
            <div style="font-size:var(--fs-micro);font-weight:700;color:var(--text3);letter-spacing:0.5px;margin-bottom:8px">${m.label} 예상</div>
            <div style="display:flex;justify-content:space-between;margin-bottom:3px">
              <span style="font-size:11px;color:var(--text3)">수입</span>
              <span style="font-size:var(--fs-caption);font-weight:700;color:var(--green2);font-family:var(--mono)">+${fmtShort(m.totalInc)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;margin-bottom:6px">
              <span style="font-size:11px;color:var(--text3)">지출</span>
              <span style="font-size:var(--fs-caption);font-weight:700;color:var(--red2);font-family:var(--mono)">\u2212${fmtShort(m.totalExp)}</span>
            </div>
            <div style="height:1px;background:rgba(255,255,255,0.07);margin:5px 0"></div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <span style="font-size:11px;color:var(--text3)">남는 돈</span>
              <span style="font-size:var(--fs-heading);font-weight:800;font-family:var(--mono);color:${m.net >= 0 ? 'var(--green2)' : 'var(--red2)'}">${m.net >= 0 ? '+' : ''}${fmtShort(m.net)}</span>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              <span style="font-size:var(--fs-micro);padding:2px 7px;border-radius:6px;background:color-mix(in srgb, var(--accent) 12%, transparent);color:var(--accent2);font-weight:700">${m.savRate}% 저축</span>
              ${m.dangerDays > 0
                ? `<span style="font-size:var(--fs-micro);padding:2px 7px;border-radius:6px;background:color-mix(in srgb, var(--yellow) 13%, transparent);color:var(--orange);font-weight:700">${m.dangerDays}일 위험</span>`
                : `<span style="font-size:var(--fs-micro);padding:2px 7px;border-radius:6px;background:color-mix(in srgb, var(--green2) 10%, transparent);color:var(--green2);font-weight:700">안전</span>`}
            </div>
          </div>`).join('')}
      </div>

      ${firstDanger ? `
        <div style="background:color-mix(in srgb, var(--red2) 7%, transparent);border:1px solid color-mix(in srgb, var(--red2) 22%, transparent);border-radius:14px;padding:13px 14px;margin-bottom:12px;display:flex;align-items:center;gap:12px">
          <div style="flex:1;min-width:0">
            <div style="font-size:var(--fs-caption);font-weight:700;color:var(--red2);margin-bottom:4px">잔고 위험 구간 예측</div>
            <div style="font-size:11px;color:var(--text2)">최초 위험일 <strong style="color:var(--orange)">${firstDanger.date.getMonth()+1}/${firstDanger.date.getDate()}일</strong></div>
            <div style="font-size:11px;color:var(--text3);margin-top:2px">최저 예상 잔고: <span style="font-family:var(--mono);color:var(--red2)">${fmtShort(minDangerBal)}</span></div>
          </div>
          <div style="text-align:center;flex-shrink:0;padding:8px 14px;background:color-mix(in srgb, var(--red2) 10%, transparent);border-radius:12px">
            <div style="font-size:var(--fs-display);font-weight:800;font-family:var(--mono);color:var(--red2);line-height:1">${dangerCount}</div>
            <div style="font-size:11px;color:var(--text3);margin-top:2px">위험일</div>
          </div>
        </div>` : `
        <div style="background:color-mix(in srgb, var(--green2) 7%, transparent);border:1px solid color-mix(in srgb, var(--green2) 16%, transparent);border-radius:14px;padding:13px 14px;margin-bottom:12px;display:flex;align-items:center;gap:12px">
          <div style="width:42px;height:42px;border-radius:50%;background:color-mix(in srgb, var(--green2) 14%, transparent);display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0"></div>
          <div>
            <div style="font-size:var(--fs-label);font-weight:700;color:var(--green2)">365일 전 구간 안전</div>
            <div style="font-size:11px;color:var(--text3);margin-top:3px">앞으로 1년 동안 잔고가 위험한 날은 없어요</div>
          </div>
        </div>`}

      ${top3.length ? `
        <div style="background:var(--bg3);border:1px solid var(--border);border-radius:14px;padding:12px 14px;margin-bottom:12px">
          <div style="font-size:var(--fs-micro);font-weight:700;color:var(--text3);letter-spacing:0.5px;margin-bottom:10px">30일 내 예정 지출 TOP</div>
          ${top3.map((e, i) => `
            <div style="display:flex;align-items:center;gap:10px;padding:8px 0;${i < top3.length-1 ? 'border-bottom:1px solid rgba(255,255,255,0.04)' : ''}">
              <div style="width:22px;height:22px;border-radius:50%;background:color-mix(in srgb, var(--red2) 10%, transparent);display:flex;align-items:center;justify-content:center;font-size:var(--fs-micro);font-weight:800;color:var(--red2);flex-shrink:0">${i+1}</div>
              <div style="flex:1;min-width:0">
                <div style="font-size:var(--fs-caption);font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(e.name)}</div>
                <div style="font-size:11px;color:var(--text3)">${e.date}</div>
              </div>
              <div style="font-size:var(--fs-body-sm);font-weight:800;color:var(--red2);font-family:var(--mono);flex-shrink:0">\u2212${fmtShort(e.amt)}</div>
            </div>`).join('')}
        </div>` : ''}
    `;
  }

  // ── 차트 (Catmull-Rom 베지어 곡선) ─────────────────────
  const chartEl = document.getElementById('ledger-forecast-chart');
  if (chartEl) {
    const slice = fc.slice(0, _lfPeriod);
    const vals = slice.map(f => f.balance);
    const minVal = Math.min(...vals, 0);
    const maxVal = Math.max(...vals, state.dangerLine || 0);
    const range = maxVal - minVal || 1;
    const W = 560, H = 160, PL = 54, PR = 10, PT = 14, PB = 6;
    const cW = W - PL - PR, cH = H - PT - PB;
    const px = i => PL + (i / Math.max(slice.length - 1, 1)) * cW;
    const py = v => PT + cH - ((v - minVal) / range) * cH;

    // Y축 눈금
    const yMid = (minVal + maxVal) / 2;
    const yGrid = [maxVal, yMid, minVal].map(v => `
      <line x1="${PL}" y1="${py(v).toFixed(1)}" x2="${W-PR}" y2="${py(v).toFixed(1)}" stroke="rgba(255,255,255,0.04)" stroke-width="1"/>
      <text x="${PL-5}" y="${(py(v)+4).toFixed(1)}" fill="rgba(148,163,184,0.5)" font-size="8" text-anchor="end" font-family="Pretendard Variable,Pretendard,sans-serif">${fmtShort(v)}</text>`).join('');

    // Catmull-Rom → 베지어
    const pts = slice.map((f, i) => [px(i), py(f.balance)]);
    let pathD = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[Math.max(0, i-2)], p1 = pts[i-1], p2 = pts[i], p3 = pts[Math.min(pts.length-1, i+1)];
      const cp1x = p1[0] + (p2[0]-p0[0])/6, cp1y = p1[1] + (p2[1]-p0[1])/6;
      const cp2x = p2[0] - (p3[0]-p1[0])/6, cp2y = p2[1] - (p3[1]-p1[1])/6;
      pathD += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    const areaD = pathD + ` L${pts[pts.length-1][0].toFixed(1)},${(PT+cH).toFixed(1)} L${PL},${(PT+cH).toFixed(1)} Z`;

    // 이벤트 점
    let dots = '';
    slice.forEach((f, i) => {
      if (!f.income && !f.expense) return;
      const fill = f.balance < (state.dangerLine||0) ? 'var(--c-neg)' : f.income > 0 ? 'var(--c-pos)' : 'var(--c-neg)';
      dots += `<circle cx="${px(i).toFixed(1)}" cy="${py(f.balance).toFixed(1)}" r="2.8" fill="${fill}" stroke="rgba(0,0,0,0.25)" stroke-width="1"/>`;
    });

    // 위험선
    const dangerY = py(state.dangerLine || 0);
    const dangerZone = (state.dangerLine || 0) > minVal ? `
      <rect x="${PL}" y="${dangerY.toFixed(1)}" width="${cW}" height="${Math.max(0, py(minVal)-dangerY).toFixed(1)}" fill="color-mix(in srgb, var(--red2) 5%, transparent)"/>
      <line x1="${PL}" y1="${dangerY.toFixed(1)}" x2="${W-PR}" y2="${dangerY.toFixed(1)}" stroke="var(--c-warn)" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.65"/>` : '';

    chartEl.setAttribute('viewBox', `0 0 ${W} ${H}`);
    chartEl.innerHTML = `
      <defs>
        <linearGradient id="fcFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--c-accent)" stop-opacity="0.26"/>
          <stop offset="100%" stop-color="var(--c-accent)" stop-opacity="0.01"/>
        </linearGradient>
        <linearGradient id="fcLine" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="var(--c-accent)"/><stop offset="100%" stop-color="var(--c-info)"/>
        </linearGradient>
        <clipPath id="fcClip"><rect x="${PL}" y="${PT}" width="${cW}" height="${cH+1}"/></clipPath>
      </defs>
      ${yGrid}
      ${dangerZone}
      <g clip-path="url(#fcClip)">
        <path d="${areaD}" fill="url(#fcFill)"/>
        <path d="${pathD}" fill="none" stroke="url(#fcLine)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
        ${dots}
      </g>`;
  }

  // ── 테이블 ──────────────────────────────────────────────
  const t = today();
  const targetDate = new Date(t.getFullYear(), t.getMonth() + _lfNavMonth, 1);
  const navBtn = document.getElementById('btn-lf-month-nav');
  if (navBtn) navBtn.textContent = `${targetDate.getFullYear()}년 ${targetDate.getMonth() + 1}월`;

  const startDate = new Date(targetDate.getFullYear(), targetDate.getMonth(), 1);
  const endDate   = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0);
  const filtered  = fc.filter(f => f.date >= startDate && f.date <= endDate && (f.income > 0 || f.expense > 0));
  const tbody = document.getElementById('ledger-forecast-tbody');
  if (!tbody) return;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text3);padding:16px">해당 월에 예정 이벤트 없음</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(f => {
    const isDanger = f.balance < (state.dangerLine || 0);
    const dow = f.date.getDay();
    const names = f.events.slice(0, 2).map(e => escapeHtml(e.name)).join(', ');
    return `<tr style="${isDanger ? 'background:color-mix(in srgb, var(--red2) 6%, transparent)' : ''}">
      <td class="col-date">${f.date.getMonth()+1}/${p2(f.date.getDate())}</td>
      <td class="col-day${dow===0?' sun':dow===6?' sat':''}">${DAYS_KR[dow]}</td>
      <td class="col-in">${f.income > 0 ? '+'+fmtShort(f.income) : ''}</td>
      <td class="col-out">${f.expense > 0 ? '\u2212' + fmtShort(f.expense) : ''}</td>
      <td class="col-bal${isDanger?' danger':''}">${fmtShort(f.balance)}</td>
      <td style="font-size:11px;color:var(--text3);max-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${names}${isDanger?' ':''}</td>
    </tr>`;
  }).join('');
}

function renderLedgerCalendar() {
  const y = currentLedgerYear;
  const m = currentLedgerMonth;

  const firstDay  = new Date(y, m, 1);
  const lastDay   = new Date(y, m + 1, 0);
  const startWd   = (firstDay.getDay() + 6) % 7; // 월요일 시작
  const totalDays = lastDay.getDate();

  const ml = document.getElementById('btn-ledger-month-label');
  if (ml) ml.textContent = `${y}년 ${m + 1}월`;

  const { expense: monthExp, income: monthInc, dayMap } = getLedgerMonth(y, m);
  const spendDays = Object.keys(dayMap).length;

  // 요약 상단 수치
  const te = document.getElementById('ledger-total-spend');
  if (te) te.textContent = fmtShort(monthExp);
  const ti = document.getElementById('ledger-total-income');
  if (ti) ti.textContent = fmtShort(monthInc);
  const tn = document.getElementById('ledger-total-net');
  if (tn) {
    const net = monthInc - monthExp;
    tn.textContent = fmtSigned(net);
    tn.style.color = net >= 0 ? 'var(--green2)' : 'var(--red2)';
  }
  const ae = document.getElementById('ledger-avg-spend');
  if (ae) ae.textContent = spendDays > 0 ? fmtShort(Math.round(monthExp / spendDays)) : '-';

  // 달력 그리드
  const maxDay = Math.max(...Object.values(dayMap), 1);
  let html = '';
  for (let i = 0; i < startWd; i++) {
    html += '<div class="ledger-day empty"></div>';
  }
  for (let day = 1; day <= totalDays; day++) {
    const d   = new Date(y, m, day);
    const dk  = dateKey(d);
    const dow = d.getDay();
    const isToday    = dk === dateKey(today());
    const isSelected = dk === _selectedLedgerDate;
    const numClass   = 'ledger-day-num' + (dow === 0 ? ' sun' : dow === 6 ? ' sat' : '');

    const { expense: dayExp, income: dayInc } = getLedgerDay(dk);
    // 히트맵: 지출 많을수록 배경 진하게
    const heatPct = maxDay > 0 ? dayExp / maxDay : 0;
    const heatLevel = heatPct > 0.8 ? 4 : heatPct > 0.5 ? 3 : heatPct > 0.25 ? 2 : heatPct > 0 ? 1 : 0;

    // 고정 항목 표시 (매월 반복 항목)
    const fixedForDay = (state.entries || []).filter(e =>
      e.repeat === '매월' && Math.min(Number(e.day) || 1, totalDays) === day &&
      (!e.endMonth || parseInt(e.endMonth) >= yyyymm(new Date(y, m, 1)))
    );
    const fixedHtml = fixedForDay.slice(0, 2).map(e => {
      const sign = e.type === 'income' ? '+' : '\u2212';
      const amt = _cellAmt(e.amount || 0);
      const cls = e.type === 'income' ? 'ledger-day-fixed-inc' : 'ledger-day-fixed-exp';
      return `<div class="ledger-day-fixed ${cls}"><span class="ldf-pin" aria-label="고정"></span>${sign}${amt}</div>`;
    }).join('');

    const itemCount = (state.ledgerData?.[dk] || []).length;
    html += `
      <div class="ledger-day ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${heatLevel > 0 ? 'heat-' + heatLevel : ''}" data-dk="${dk}">
        <div class="ledger-day-top">
          <div class="${numClass}">${day}</div>
          ${itemCount > 0 ? `<div class="ledger-day-dot-count">${itemCount}</div>` : ''}
        </div>
        <div class="ledger-day-amounts">
          ${dayExp > 0 ? `<div class="ledger-day-expense">\u2212${_cellAmt(dayExp)}</div>` : ''}
          ${dayInc > 0 ? `<div class="ledger-day-income">+${_cellAmt(dayInc)}</div>` : ''}
          ${fixedHtml}
        </div>
      </div>
    `;
  }

  const grid = document.getElementById('ledger-calendar-grid');
  if (grid) grid.innerHTML = html;
}

export function renderLedgerStats() {
  // 통계 뷰의 월/연 레이블도 동기화
  const statsLbl = document.getElementById('ledger-month-label-stats');
  if (statsLbl) {
    statsLbl.textContent = _ledgerStatsTab === 'annual'
      ? `${currentLedgerYear}년`
      : `${currentLedgerYear}년 ${currentLedgerMonth + 1}월`;
  }
  if (_ledgerStatsTab === 'monthly') {
    _renderMonthlyStats();
  } else {
    _renderAnnualStats();
  }
}

function _renderMonthlyStats() {
  const y = currentLedgerYear;
  const m = currentLedgerMonth;
  const { expense, income, net, catTotals, dayMap } = getLedgerMonth(y, m);

  const now = today();
  const isCurrentMonth = (y === now.getFullYear() && m === now.getMonth());
  const totalDays = new Date(y, m + 1, 0).getDate();
  const elapsedDays = isCurrentMonth ? now.getDate() : totalDays;
  const remainingDays = totalDays - elapsedDays;
  const dailyAvg = elapsedDays > 0 ? Math.round(expense / elapsedDays) : 0;
  // 이번 달이면 요일 습관과 지난 3개월을 섞은 예상, 한 번짜리 큰 돈은 늘려 잡지 않는다
  const projected = isCurrentMonth
    ? (() => { const p = monthEndProjection(state.ledgerData || {}, state.entries || [], now); return Math.round(expense - p.spent + p.projected); })()
    : dailyAvg * totalDays;
  const savRate = income > 0 ? Math.max(0, Math.round(((income - expense) / income) * 100)) : 0;

  let prevM = m - 1, prevY = y;
  if (prevM < 0) { prevM = 11; prevY--; }
  const { expense: prevExp, income: prevInc } = getLedgerMonth(prevY, prevM);
  const expPct = prevExp > 0 ? Math.round(((expense - prevExp) / prevExp) * 100) : null;
  const incPct = prevInc > 0 ? Math.round(((income - prevInc) / prevInc) * 100) : null;

  const tagTotals = {}, tagCounts = {};
  const pfx = `${y}-${p2(m + 1)}`;
  // 요일별 지출 패턴 (0=일, 1=월, ... 6=토)
  const dowTotals = [0, 0, 0, 0, 0, 0, 0];
  const dowCounts = [0, 0, 0, 0, 0, 0, 0];
  for (const [dk, items] of Object.entries(state.ledgerData || {})) {
    if (!dk.startsWith(pfx)) continue;
    const dow = new Date(dk).getDay();
    for (const item of items) {
      if (item.type === 'expense') {
        dowTotals[dow] += item.amount;
        dowCounts[dow]++;
      }
      if (item.type === 'expense' && item.tag) {
        tagTotals[item.tag] = (tagTotals[item.tag] || 0) + item.amount;
        tagCounts[item.tag] = (tagCounts[item.tag] || 0) + 1;
      }
    }
  }
  const tagEntries = Object.entries(tagTotals).sort((a, b) => b[1] - a[1]);

  // 요일별 바 차트 (월~일 순)
  const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
  const DOW_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mon-Sun
  const maxDow = Math.max(...dowTotals, 1);
  const dowBarsHtml = DOW_ORDER.map(di => {
    const amt = dowTotals[di];
    const isWeekend = di === 0 || di === 6;
    const isMax = amt > 0 && amt === Math.max(...DOW_ORDER.map(d => dowTotals[d]));
    const h = Math.round((amt / maxDow) * 50);
    return `<div style="display:flex;flex-direction:column;align-items:center;gap:3px;flex:1">
      <div style="font-size:var(--fs-micro);color:${isMax ? 'var(--red2)' : 'var(--text3)'};font-weight:${isMax ? 700 : 400}">${amt > 0 ? fmtShort(amt) : ''}</div>
      <div style="width:100%;background:var(--bg3);border-radius:5px;height:50px;display:flex;align-items:flex-end;overflow:hidden">
        <div style="width:100%;height:${h}px;background:${isMax ? 'color-mix(in srgb, var(--red2) 75%, transparent)' : isWeekend ? 'color-mix(in srgb, var(--accent) 45%, transparent)' : 'color-mix(in srgb, var(--accent) 50%, transparent)'};border-radius:5px 5px 0 0;transition:height 0.4s ease"></div>
      </div>
      <div style="font-size:var(--fs-micro);color:${isWeekend ? 'var(--c-info)' : 'var(--text3)'};font-weight:${isWeekend ? 600 : 400}">${DOW_LABELS[di]}</div>
    </div>`;
  }).join('');

  const el = document.getElementById('ledger-stats-content');
  if (!el) return;

  // 카테고리 도넛 (140px, 저축률 표시)
  const cats = Object.entries(catTotals).sort((a, b) => b[1] - a[1]);
  const total = expense || 1;
  const R = 56, CX = 70, CY = 70;
  let donutSvg = '', donutLegend = '';
  if (cats.length > 0) {
    let angle = -Math.PI / 2;
    cats.forEach(([cat, amt]) => {
      const pct = amt / total;
      const a = pct * 2 * Math.PI;
      const x1 = CX + R * Math.cos(angle), y1 = CY + R * Math.sin(angle);
      const x2 = CX + R * Math.cos(angle + a), y2 = CY + R * Math.sin(angle + a);
      const large = a > Math.PI ? 1 : 0;
      const col = LEDGER_CAT_COLORS[cat] || 'var(--k5t)';
      donutSvg += `<path d="M${CX},${CY} L${x1.toFixed(1)},${y1.toFixed(1)} A${R},${R} 0 ${large},1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${col}" opacity="0.88"/>`;
      angle += a;
    });
    donutSvg += `<circle cx="${CX}" cy="${CY}" r="34" fill="var(--bg2)"/>`;
    donutSvg += `<text x="${CX}" y="${CY - 4}" fill="var(--text)" font-size="13" text-anchor="middle" font-family="Pretendard Variable,Pretendard,sans-serif" font-weight="900">${savRate}%</text>`;
    donutSvg += `<text x="${CX}" y="${CY + 12}" fill="var(--text3)" font-size="9" text-anchor="middle">저축률</text>`;
  }

  cats.slice(0, 7).forEach(([cat, amt], ci) => {
    const col = LEDGER_CAT_COLORS[cat] || 'var(--k5t)';
    const pct = Math.round((amt / total) * 100);
    donutLegend += `
      <div class="lstat-cat-row stagger-item" style="--stagger-idx:${ci}">
        <span class="lstat-cat-dot" style="background:${col}"></span>
        <span class="lstat-cat-name">${escapeHtml(cat)}</span>
        <div class="lstat-cat-bar"><div style="width:${pct}%;background:${col};height:100%;border-radius:4px;opacity:.85"></div></div>
        <span class="lstat-cat-amt">${fmtShort(amt)}</span>
      </div>`;
  });

  // 주별 지출 패턴
  const weeks = [0, 0, 0, 0];
  for (const [day, amt] of Object.entries(dayMap)) {
    const wk = Math.min(3, Math.floor((parseInt(day, 10) - 1) / 7));
    weeks[wk] += amt;
  }
  const maxWeek = Math.max(...weeks, 1);
  const weekLabels = ['1주', '2주', '3주', '4주'];
  const weekBars = weeks.map((amt, i) => `
    <div style="display:flex;flex-direction:column;align-items:center;gap:4px;flex:1">
      <div style="font-size:var(--fs-micro);color:${amt === Math.max(...weeks) && amt > 0 ? 'var(--red2)' : 'var(--text3)'};font-weight:700">${amt > 0 ? fmtShort(amt) : '-'}</div>
      <div style="width:100%;background:var(--bg3);border-radius:6px;height:60px;display:flex;align-items:flex-end">
        <div style="width:100%;height:${((amt / maxWeek) * 100).toFixed(0)}%;background:${amt === Math.max(...weeks) && amt > 0 ? 'color-mix(in srgb, var(--red2) 70%, transparent)' : 'color-mix(in srgb, var(--accent) 50%, transparent)'};border-radius:6px;transition:height 0.4s ease"></div>
      </div>
      <div style="font-size:10.5px;color:var(--text3)">${weekLabels[i]}</div>
    </div>`).join('');

  // 전월 비교 헬퍼
  const momRow = (label, cur, prev, pct, isExpense) => {
    const arrow = pct === null ? '' : (pct > 0 ? '▲' : '▼');
    const arrowColor = isExpense
      ? (pct > 0 ? 'var(--red2)' : 'var(--green2)')
      : (pct > 0 ? 'var(--green2)' : 'var(--red2)');
    const pctStr = pct !== null
      ? `<span style="font-size:var(--fs-micro);color:${arrowColor};font-weight:700">${arrow} ${Math.abs(pct)}%</span>` : '';
    return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid rgba(255,255,255,0.05)">
      <span style="font-size:12px;color:var(--text2)">${label}</span>
      <div style="text-align:right">
        <div style="font-size:var(--fs-label);font-weight:700;font-family:var(--mono);color:${isExpense ? 'var(--red2)' : 'var(--green2)'}">${fmtShort(cur)}</div>
        <div style="display:flex;gap:6px;justify-content:flex-end;align-items:center">
          <span style="font-size:11px;color:var(--text3)">전월 ${fmtShort(prev)}</span>
          ${pctStr}
        </div>
      </div>
    </div>`;
  };

  el.innerHTML = `
    ${isCurrentMonth && elapsedDays > 0 ? `
    <div style="background:linear-gradient(135deg,color-mix(in srgb, var(--accent) 12%, transparent),color-mix(in srgb, var(--accent) 8%, transparent));border:1px solid color-mix(in srgb, var(--accent) 20%, transparent);border-radius:16px;padding:14px;margin-bottom:12px">
      <div style="font-size:var(--fs-micro);font-weight:700;color:var(--accent2);letter-spacing:0.5px;margin-bottom:8px">이번 달 소비 속도</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
        <div>
          <div style="font-size:11px;color:var(--text3);margin-bottom:2px">경과</div>
          <div style="font-size:var(--fs-body-lg);font-weight:800;color:var(--text);font-family:var(--mono)">${elapsedDays}<span style="font-size:11px;color:var(--text3)">일</span></div>
        </div>
        <div>
          <div style="font-size:11px;color:var(--text3);margin-bottom:2px">일 평균</div>
          <div style="font-size:var(--fs-body-lg);font-weight:800;color:var(--red2);font-family:var(--mono)">${fmtShort(dailyAvg)}</div>
        </div>
        <div>
          <div style="font-size:11px;color:var(--text3);margin-bottom:2px">월말 예상</div>
          <div style="font-size:var(--fs-body-lg);font-weight:800;color:${prevExp > 0 && projected > prevExp ? 'var(--orange)' : 'var(--text)'};font-family:var(--mono)">${fmtShort(projected)}</div>
        </div>
      </div>
      ${remainingDays > 0 ? `<div style="margin-top:8px;font-size:11px;color:var(--text3)">남은 ${remainingDays}일, 하루 ${fmtShort(dailyAvg)} 페이스</div>` : ''}
    </div>` : ''}

    <div class="card" style="margin-bottom:12px">
      <div class="card-title">${y}년 ${m + 1}월 요약</div>
      ${expense === 0 && income === 0 ? '<div class="empty-state" style="padding:20px 0">이 달 기록이 아직 없어요</div>' : `
        <div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap;margin-bottom:14px">
          <svg width="140" height="140" viewBox="0 0 140 140" style="flex-shrink:0">${donutSvg}</svg>
          <div style="flex:1;min-width:140px">
            <div style="margin-bottom:10px">
              <div style="font-size:11px;color:var(--text3);margin-bottom:2px">이번 달 지출</div>
              <div style="font-size:var(--fs-title);font-weight:800;color:var(--red2);font-family:var(--mono)">${fmtShort(expense)}</div>
            </div>
            <div style="margin-bottom:10px">
              <div style="font-size:11px;color:var(--text3);margin-bottom:2px">이번 달 수입</div>
              <div style="font-size:var(--fs-heading);font-weight:800;color:var(--green2);font-family:var(--mono)">${fmtShort(income)}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <span style="font-size:var(--fs-micro);padding:3px 9px;border-radius:8px;font-weight:700;background:${savRate >= 20 ? 'color-mix(in srgb, var(--green2) 15%, transparent)' : savRate >= 10 ? 'color-mix(in srgb, var(--yellow) 15%, transparent)' : 'color-mix(in srgb, var(--red2) 15%, transparent)'};color:${savRate >= 20 ? 'var(--green2)' : savRate >= 10 ? 'var(--orange)' : 'var(--red2)'}">저축률 ${savRate}%</span>
              <span style="font-size:var(--fs-micro);padding:3px 9px;border-radius:8px;font-weight:700;background:color-mix(in srgb, var(--accent) 12%, transparent);color:var(--accent2)">순 ${fmtSigned(net)}</span>
            </div>
          </div>
        </div>
        ${donutLegend}`}
    </div>

    <div class="card" style="margin-bottom:12px">
      <div class="card-title">주별 지출 패턴</div>
      <div style="display:flex;gap:8px;align-items:flex-end;padding:4px 0">${weekBars}</div>
    </div>

    ${dowTotals.some(v => v > 0) ? `
    <div class="card" style="margin-bottom:12px">
      <div class="card-title">요일별 지출 패턴
        <span style="font-size:var(--fs-micro);color:var(--text3);font-weight:400;margin-left:4px">주말 보라색</span>
      </div>
      <div style="display:flex;gap:6px;align-items:flex-end;padding:4px 0">${dowBarsHtml}</div>
    </div>` : ''}

    <div class="card" style="margin-bottom:12px">
      <div class="card-title">전월 대비</div>
      ${momRow('지출', expense, prevExp, expPct, true)}
      ${momRow('수입', income, prevInc, incPct, false)}
    </div>

    ${tagEntries.length > 0 ? `
    <div class="card" style="margin-bottom:12px">
      <div class="card-title">소비 유형별</div>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${tagEntries.map(([tag, amt]) => {
          const pct = expense > 0 ? Math.round((amt / expense) * 100) : 0;
          const cnt = tagCounts[tag];
          return `<div class="lstat-cat-row">
            <span class="lstat-cat-name">${escapeHtml(tag)}</span>
            <div class="lstat-cat-bar"><div style="width:${pct}%;background:var(--accent);height:100%;border-radius:4px;opacity:.85"></div></div>
            <span class="lstat-cat-amt" style="min-width:80px;text-align:right">${cnt}건, ${fmtShort(amt)}</span>
          </div>`;
        }).join('')}
      </div>
    </div>` : ''}

    ${(() => {
      const cards = state.cards || [];
      if (!cards.length) return '';
      const cardTotals = {}; // cardId → { total, count }
      let cashTotal = 0, cashCount = 0;
      for (const [dk, items] of Object.entries(state.ledgerData || {})) {
        if (!dk.startsWith(pfx)) continue;
        for (const item of items) {
          if (item.type !== 'expense') continue;
          if (item.cardId) {
            if (!cardTotals[item.cardId]) cardTotals[item.cardId] = { total: 0, count: 0 };
            cardTotals[item.cardId].total += item.amount;
            cardTotals[item.cardId].count++;
          } else {
            cashTotal += item.amount;
            cashCount++;
          }
        }
      }
      const hasAny = Object.keys(cardTotals).length > 0 || cashTotal > 0;
      if (!hasAny) return '';
      const rows = cards
        .filter(c => cardTotals[c.id])
        .map(c => {
          const { total, count } = cardTotals[c.id];
          const pct = expense > 0 ? Math.round((total / expense) * 100) : 0;
          return `<div class="lstat-cat-row">
            <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${c.color || 'var(--c-accent)'};flex-shrink:0"></span>
            <span class="lstat-cat-name" style="margin-left:4px">${escapeHtml(c.name)}</span>
            <div class="lstat-cat-bar"><div style="width:${pct}%;background:${c.color || 'var(--c-accent)'};height:100%;border-radius:4px;opacity:.8"></div></div>
            <span class="lstat-cat-amt">${count}건, ${fmtShort(total)}</span>
          </div>`;
        }).join('');
      const cashRow = cashTotal > 0 ? `<div class="lstat-cat-row">
        <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--k5t);flex-shrink:0"></span>
        <span class="lstat-cat-name" style="margin-left:4px">현금/기타</span>
        <div class="lstat-cat-bar"><div style="width:${expense > 0 ? Math.round((cashTotal / expense) * 100) : 0}%;background:var(--k5t);height:100%;border-radius:4px;opacity:.6"></div></div>
        <span class="lstat-cat-amt">${cashCount}건, ${fmtShort(cashTotal)}</span>
      </div>` : '';
      return `<div class="card" style="margin-bottom:12px">
        <div class="card-title">카드별 지출</div>
        <div style="display:flex;flex-direction:column;gap:8px">${rows}${cashRow}</div>
      </div>`;
    })()}
  `;
}

function _renderAnnualStats() {
  const y = currentLedgerYear;
  const { expense: yearExp, income: yearInc, net: yearNet, monthMap } = getLedgerYear(y);
  const { expense: prevYearExp, income: prevYearInc } = getLedgerYear(y - 1);

  const yearSavRate = yearInc > 0 ? Math.max(0, Math.round(((yearInc - yearExp) / yearInc) * 100)) : 0;
  const expYoY = prevYearExp > 0 ? Math.round(((yearExp - prevYearExp) / prevYearExp) * 100) : null;
  const incYoY = prevYearInc > 0 ? Math.round(((yearInc - prevYearInc) / prevYearInc) * 100) : null;

  const el = document.getElementById('ledger-stats-content');
  if (!el) return;

  const months = Array.from({ length: 12 }, (_, i) => {
    const d = monthMap[i + 1] || { expense: 0, income: 0 };
    const savRate = d.income > 0 ? Math.max(0, Math.round(((d.income - d.expense) / d.income) * 100)) : 0;
    return { label: `${i + 1}월`, expense: d.expense, income: d.income, savRate };
  });
  const maxVal = Math.max(...months.flatMap(d => [d.expense, d.income]), 1);

  // SVG dual-bar chart with savings rate polyline
  const W = 560, H = 140, PL = 8, PR = 8, PT = 10, PB = 24;
  const chartW = W - PL - PR, chartH = H - PT - PB;
  const barW = Math.floor(chartW / 12);
  const halfW = Math.floor(barW * 0.35);

  let svgBars = '', xLabels = '', savRateLine = '';
  const savRatePts = [];
  months.forEach((mo, i) => {
    const x = PL + i * barW + barW / 2;
    const incH = Math.round((mo.income / maxVal) * chartH);
    const expH = Math.round((mo.expense / maxVal) * chartH);
    const incY = PT + chartH - incH;
    const expY = PT + chartH - expH;
    if (mo.income > 0 || mo.expense > 0) {
      svgBars += `<rect x="${(x - halfW * 2 - 1).toFixed(0)}" y="${incY}" width="${halfW}" height="${incH}" rx="2" fill="color-mix(in srgb, var(--green2) 70%, transparent)"/>`;
      svgBars += `<rect x="${(x - 1).toFixed(0)}" y="${expY}" width="${halfW}" height="${expH}" rx="2" fill="color-mix(in srgb, var(--red2) 70%, transparent)"/>`;
      if (mo.income > 0) savRatePts.push([x, PT + chartH - Math.round((mo.savRate / 100) * chartH)]);
    }
    xLabels += `<text x="${x}" y="${H - 4}" fill="var(--text3)" font-size="8" text-anchor="middle">${mo.label}</text>`;
  });
  if (savRatePts.length >= 2) {
    const pts = savRatePts.map(([x, y2]) => `${x.toFixed(0)},${y2.toFixed(0)}`).join(' ');
    savRateLine = `<polyline points="${pts}" fill="none" stroke="var(--c-info)" stroke-width="1.5" stroke-dasharray="3,2" opacity="0.7"/>`;
    savRatePts.forEach(([x, y2]) => {
      savRateLine += `<circle cx="${x.toFixed(0)}" cy="${y2.toFixed(0)}" r="2.5" fill="var(--c-info)" opacity="0.8"/>`;
    });
  }

  const expMonths = months.filter(d => d.expense > 0).sort((a, b) => b.expense - a.expense);
  const bestLabel  = expMonths.length > 0 ? expMonths[expMonths.length - 1].label : '-';
  const worstLabel = expMonths.length > 0 ? expMonths[0].label : '-';

  const yoyRow = (label, val, pct, isExpense) => {
    const base = `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid rgba(255,255,255,0.05)">
      <span style="font-size:12px;color:var(--text2)">${label}</span>
      <div style="text-align:right">
        <span style="font-size:var(--fs-label);font-weight:700;font-family:var(--mono)">${fmtShort(val)}</span>`;
    if (pct === null) return base + `</div></div>`;
    const arrow = pct > 0 ? '▲' : '▼';
    const color = isExpense ? (pct > 0 ? 'var(--red2)' : 'var(--green2)') : (pct > 0 ? 'var(--green2)' : 'var(--red2)');
    return base + `<span style="margin-left:8px;font-size:var(--fs-micro);font-weight:700;color:${color}">${arrow} ${Math.abs(pct)}%</span></div></div>`;
  };

  el.innerHTML = `
    <div class="card" style="margin-bottom:12px">
      <div style="font-size:var(--fs-micro);font-weight:700;color:var(--text3);letter-spacing:1px;margin-bottom:10px">${y}년 연간 요약</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
        <div style="background:color-mix(in srgb, var(--green2) 8%, transparent);border-radius:10px;padding:10px">
          <div style="font-size:11px;color:var(--text3);margin-bottom:2px">연간 수입</div>
          <div style="font-size:var(--fs-heading);font-weight:800;color:var(--green2);font-family:var(--mono)">${fmtShort(yearInc)}</div>
        </div>
        <div style="background:color-mix(in srgb, var(--red2) 8%, transparent);border-radius:10px;padding:10px">
          <div style="font-size:11px;color:var(--text3);margin-bottom:2px">연간 지출</div>
          <div style="font-size:var(--fs-heading);font-weight:800;color:var(--red2);font-family:var(--mono)">${fmtShort(yearExp)}</div>
        </div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <span style="font-size:var(--fs-micro);padding:3px 10px;border-radius:8px;font-weight:700;background:${yearSavRate >= 20 ? 'color-mix(in srgb, var(--green2) 15%, transparent)' : 'color-mix(in srgb, var(--yellow) 15%, transparent)'};color:${yearSavRate >= 20 ? 'var(--green2)' : 'var(--orange)'}">연 저축률 ${yearSavRate}%</span>
        <span class="info-chip success">최소: ${bestLabel}</span>
        <span class="info-chip warning">최대: ${worstLabel}</span>
      </div>
    </div>

    <div class="card" style="margin-bottom:12px">
      <div class="card-title">월별 수입 / 지출 <span style="float:right;font-size:11px;color:var(--accent2)">-- 저축률 추이</span></div>
      <div style="overflow-x:auto">
        <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="min-width:${W}px;display:block">
          <line x1="${PL}" y1="${PT + chartH}" x2="${W - PR}" y2="${PT + chartH}" stroke="rgba(255,255,255,0.07)" stroke-width="1"/>
          ${svgBars}
          ${savRateLine}
          ${xLabels}
        </svg>
      </div>
      <div style="display:flex;gap:12px;margin-top:6px;font-size:11px;color:var(--text3)">
        <span style="display:flex;align-items:center;gap:4px"><span style="width:10px;height:8px;background:color-mix(in srgb, var(--green2) 70%, transparent);border-radius:2px;display:inline-block"></span>수입</span>
        <span style="display:flex;align-items:center;gap:4px"><span style="width:10px;height:8px;background:color-mix(in srgb, var(--red2) 70%, transparent);border-radius:2px;display:inline-block"></span>지출</span>
        <span style="display:flex;align-items:center;gap:4px"><span style="width:16px;height:2px;background:var(--accent2);display:inline-block"></span>저축률</span>
      </div>
    </div>

    ${expYoY !== null || incYoY !== null ? `
    <div class="card" style="margin-bottom:12px">
      <div class="card-title">전년 대비 (${y - 1}→${y}년)</div>
      ${yoyRow('연간 수입', yearInc, incYoY, false)}
      ${yoyRow('연간 지출', yearExp, expYoY, true)}
      <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0">
        <span style="font-size:12px;color:var(--text2)">연간 남는 돈</span>
        <span style="font-size:var(--fs-body-sm);font-weight:800;font-family:var(--mono);color:${yearNet >= 0 ? 'var(--green2)' : 'var(--red2)'}">${fmtSigned(yearNet)}</span>
      </div>
    </div>` : ''}

    <div class="card" style="margin-bottom:12px">
      <div class="card-title">${y}년 지출 히트맵</div>
      <div id="ledger-heatmap" style="overflow-x:auto;padding-bottom:4px"></div>
    </div>
  `;

  _renderHeatmap(y);
}

export function changeLedgerMonth(diff) {
  currentLedgerMonth += diff;

  if (currentLedgerMonth < 0)  { currentLedgerMonth = 11; currentLedgerYear--; }
  if (currentLedgerMonth > 11) { currentLedgerMonth = 0;  currentLedgerYear++; }

  localStorage.setItem('cashflow_ledger_ym', JSON.stringify({ y: currentLedgerYear, m: currentLedgerMonth }));
  _selectedLedgerDate = null;

  renderLedger();

  // 통계 탭 연도도 같이 이동
  if (_ledgerSubTab === 'stats') renderLedgerStats();
}

/** 달력 칸처럼 좁은 곳의 금액: 1만 원 이상은 '6.5만'처럼 줄인다 */
function _cellAmt(n) {
  if (n >= 100000) return `${Math.round(n / 10000)}만`;
  if (n >= 10000) return `${(Math.round(n / 1000) / 10).toString()}만`;
  return n.toLocaleString('ko-KR');
}
