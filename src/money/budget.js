// ════════════════════════════════════════════════════════
// money/budget.js — 예산
// ════════════════════════════════════════════════════════
import { LEDGER_CAT_COLORS } from '../config';
import { getMonthBudget, getMonthActual } from '../budget';
import { today, p2, fmtShort, escapeHtml } from '../utils';
import { state } from '../state';
import { suggestBudgetFromHistory } from '../insights';
import { monthEndProjection } from '../projection';

/** 범위 표시용 짧은 금액: 1,033,000 → 103만 */
function _man(v) {
  return v >= 10000 ? `${Math.round(v / 10000).toLocaleString()}만` : Math.round(v).toLocaleString();
}

// 예산 탭
// ════════════════════════════════════════════════════════
export function renderBudget() {
  const container = document.getElementById('budget-page-content');
  if (!container) return;

  let budgetYear, budgetMonth;
  try {
    const uiModule = window._budgetUiRef;
    budgetYear  = uiModule?.getBudgetYear?.()  ?? new Date().getFullYear();
    budgetMonth = uiModule?.getBudgetMonth?.() ?? new Date().getMonth();
  } catch (_) {
    budgetYear  = new Date().getFullYear();
    budgetMonth = new Date().getMonth();
  }

  const labelEl = document.getElementById('budget-month-label');
  if (labelEl) labelEl.textContent = `${budgetYear}년 ${budgetMonth + 1}월`;

  const budget = getMonthBudget(state.budgets, budgetYear, budgetMonth);
  const actual = getMonthActual(state.ledgerData, budgetYear, budgetMonth);

  // 전월 실적 (트렌드 비교용)
  let prevM = budgetMonth - 1, prevY = budgetYear;
  if (prevM < 0) { prevM = 11; prevY--; }
  // 이번 달이면 지난달도 같은 날짜까지만 비교 (월초에 늘 ▼로 보이는 문제 방지)
  const _now = today();
  const prevActual = (budgetYear === _now.getFullYear() && budgetMonth === _now.getMonth())
    ? (() => {
        const out = {};
        for (let d = 1; d <= _now.getDate(); d++) {
          for (const it of state.ledgerData?.[`${prevY}-${p2(prevM + 1)}-${p2(d)}`] || []) {
            if (it.type === 'expense') out[it.category] = (out[it.category] || 0) + it.amount;
          }
        }
        return out;
      })()
    : getMonthActual(state.ledgerData, prevY, prevM);

  const allCats = new Set([...Object.keys(budget), ...Object.keys(actual)]);
  const totalBudget = Object.values(budget).reduce((s, v) => s + v, 0);
  const totalActual = Object.values(actual).reduce((s, v) => s + v, 0);
  const totalPct = totalBudget > 0 ? Math.min(100, Math.round((totalActual / totalBudget) * 100)) : 0;

  // 날짜 기반 계산
  const now = today();
  const isCurrentMonth = (budgetYear === now.getFullYear() && budgetMonth === now.getMonth());
  const totalDays = new Date(budgetYear, budgetMonth + 1, 0).getDate();
  const elapsedDays = isCurrentMonth ? now.getDate() : totalDays;
  // 이번 달이면 요일 습관과 지난 3개월을 섞은 월말 예상, 지난 달이면 실제값
  const proj = isCurrentMonth ? monthEndProjection(state.ledgerData || {}, state.entries || [], now, budget) : null;
  const projCat = new Map((proj?.cats || []).map((c) => [c.category, c]));
  const remainingDays = proj ? proj.daysLeft : 0; // 오늘 포함
  const dailyAllowance = totalBudget > 0 && remainingDays > 0
    ? Math.max(0, Math.floor((totalBudget - totalActual) / remainingDays / 100) * 100) : 0;
  const projected = proj ? Math.max(totalActual, totalActual - proj.spent + proj.projected) : totalActual;
  const projLow = proj ? totalActual - proj.spent + proj.low : projected;
  const projHigh = proj ? totalActual - proj.spent + proj.high : projected;

  // 원형 게이지 (116px)
  const gaugeR = 48, gaugeCX = 58, gaugeCY = 58;
  const circumference = 2 * Math.PI * gaugeR;
  const dashOffset = circumference * (1 - totalPct / 100);
  const gaugeColor = totalPct >= 100 ? 'var(--c-neg)' : totalPct >= 80 ? 'var(--c-warn)' : 'var(--c-pos)';
  const gaugeSvg = `
    <svg width="116" height="116" viewBox="0 0 116 116" style="flex-shrink:0">
      <circle cx="${gaugeCX}" cy="${gaugeCY}" r="${gaugeR}" fill="none" stroke="var(--c-surface2)" stroke-width="10"/>
      <circle cx="${gaugeCX}" cy="${gaugeCY}" r="${gaugeR}" fill="none" stroke="${gaugeColor}" stroke-width="10"
        stroke-dasharray="${circumference.toFixed(1)}" stroke-dashoffset="${dashOffset.toFixed(1)}"
        stroke-linecap="round" transform="rotate(-90 ${gaugeCX} ${gaugeCY})" style="transition:stroke-dashoffset 1s ease"/>
      <text x="${gaugeCX}" y="${gaugeCY - 7}" fill="var(--text)" font-size="18" text-anchor="middle" font-family="Pretendard Variable,Pretendard,sans-serif" font-weight="900">${totalPct}%</text>
      <text x="${gaugeCX}" y="${gaugeCY + 9}" fill="var(--text3)" font-size="8" text-anchor="middle">사용</text>
    </svg>`;

  // 카테고리 행 (전월 트렌드 + 초과 하이라이트)
  const catRows = [...allCats].map(cat => {
    const b = budget[cat] || 0;
    const a = actual[cat] || 0;
    const p = prevActual[cat] || 0;
    const pct = b > 0 ? Math.min(100, Math.round((a / b) * 100)) : 0;
    const over = a > b && b > 0;
    const fillColor = over ? 'var(--red2)' : pct >= 80 ? 'var(--orange)' : 'var(--green2)';
    const col = LEDGER_CAT_COLORS[cat] || 'var(--k5t)';

    let trendHtml = '';
    if (p > 0 && a > 0) {
      const trendPct = Math.round(((a - p) / p) * 100);
      const trendUp = trendPct > 0;
      trendHtml = `<span title="지난달 같은 기간 대비" style="font-size:var(--fs-micro);color:${trendUp ? 'var(--red2)' : 'var(--green2)'};font-weight:700;margin-left:4px">${trendUp ? '▲' : '▼'}${Math.abs(trendPct)}%</span>`;
    }

    return `
      <div class="budget-cat-row" id="budget-row-${escapeHtml(cat)}" data-cat="${escapeHtml(cat)}"
        style="${over ? 'background:color-mix(in srgb, var(--red2) 6%, transparent);border-radius:10px;margin:2px -4px;padding:6px 4px;' : ''}">
        <span class="lstat-cat-dot" style="background:${col}"></span>
        <span style="flex:1;font-size:var(--fs-caption);font-weight:600;color:var(--text)">${escapeHtml(cat)}</span>
        <div style="flex:1.5;min-width:80px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px">
            <span style="font-size:11px;font-family:var(--mono);color:${over ? 'var(--red2)' : 'var(--text2)'}">
              ${fmtShort(a)}${b > 0 ? `<span style="color:var(--text3)">/${fmtShort(b)}</span>` : ''}
            </span>
            ${trendHtml}
          </div>
          <div class="budget-progress">
            <div class="budget-progress-fill" style="width:${pct}%;background:${fillColor}"></div>
          </div>
          ${(() => {
            const pc = projCat.get(cat);
            if (!pc || !b || remainingDays <= 1 || over) return '';
            if (pc.projected <= b) return '';
            return `<div class="budget-proj warn">월말 ${fmtShort(pc.projected)} 예상${pc.perDay >= 1000 ? `, 남은 날 하루 ${fmtShort(pc.perDay)}면 맞춰요` : ', 이번 달은 더 안 쓰는 게 좋아요'}</div>`;
          })()}
        </div>
        <button class="icon-btn edit budget-cat-edit-btn" data-cat="${escapeHtml(cat)}" style="margin-left:6px">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4z"/></svg>
        </button>
      </div>`;
  }).join('');

  container.innerHTML = `
    <div class="card" style="margin-bottom:12px">
      <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
        ${gaugeSvg}
        <div style="flex:1">
          <div style="font-size:var(--fs-micro);font-weight:700;color:var(--text3);letter-spacing:1px;margin-bottom:4px">${budgetYear}년 ${budgetMonth + 1}월 예산</div>
          <div style="font-family:var(--mono);font-size:var(--fs-title);font-weight:800;color:var(--text)">${fmtShort(totalActual)}</div>
          <div style="font-size:12px;color:var(--text3);margin-top:2px">예산 ${fmtShort(totalBudget)} 중</div>
          ${totalActual > totalBudget && totalBudget > 0 ? `<div class="budget-over" style="margin-top:4px;font-size:11px">예산 초과 ${fmtShort(totalActual - totalBudget)}</div>` : ''}
        </div>
      </div>
      ${totalBudget > 0 && isCurrentMonth ? `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px">
        ${remainingDays > 0 ? `
        <div style="background:color-mix(in srgb, var(--accent) 10%, transparent);border-radius:10px;padding:10px">
          <div style="font-size:11px;color:var(--text3);margin-bottom:2px">오늘부터 일 한도</div>
          <div style="font-size:var(--fs-heading);font-weight:800;color:var(--accent2);font-family:var(--mono)">${fmtShort(dailyAllowance)}</div>
          <div style="font-size:11px;color:var(--text3);margin-top:1px">오늘 포함 ${remainingDays}일 남았어요</div>
        </div>` : ''}
        ${elapsedDays > 0 && remainingDays > 1 ? `
        <div style="background:${projected > totalBudget ? 'color-mix(in srgb, var(--red2) 8%, transparent)' : 'color-mix(in srgb, var(--green2) 8%, transparent)'};border-radius:10px;padding:10px">
          <div style="font-size:11px;color:var(--text3);margin-bottom:2px">월말 예상 지출</div>
          <div style="font-size:var(--fs-heading);font-weight:800;color:${projected > totalBudget ? 'var(--red2)' : 'var(--green2)'};font-family:var(--mono)">${fmtShort(projected)}</div>
          <div style="font-size:11px;color:var(--text3);margin-top:1px">${projLow !== projHigh ? `${_man(projLow)}~${_man(projHigh)}원 사이` : ''}${projected > totalBudget ? `<br>예산보다 ${fmtShort(projected - totalBudget)} 많을 듯` : ''}</div>
        </div>` : ''}
      </div>` : ''}
    </div>

    ${(() => {
      if (Object.keys(budget).length) return '';
      const { suggestion, months } = suggestBudgetFromHistory(state.ledgerData, budgetYear, budgetMonth);
      const entries = Object.entries(suggestion).sort((a, b) => b[1] - a[1]);
      if (!entries.length) return '';
      const total = entries.reduce((s, [, v]) => s + v, 0);
      return `<div class="card budget-suggest-card">
        <div class="bs-head">
          <div>
            <div class="bs-title">지난 ${months}개월 평균으로 예산을 채워드릴까요?</div>
            <div class="bs-sub">${entries.length}개 카테고리, 한 달 ${fmtShort(total)}</div>
          </div>
          <button class="btn btn-primary" id="btn-budget-suggest" type="button"><div class="ripple-container"></div>채우기</button>
        </div>
        <div class="bs-chips">${entries.slice(0, 8).map(([c, v]) => `<span>${escapeHtml(c)} <b>${fmtShort(v)}</b></span>`).join('')}${entries.length > 8 ? `<span>외 ${entries.length - 8}개</span>` : ''}</div>
        <div class="bs-foot">채운 뒤에도 연필 버튼으로 하나씩 고칠 수 있어요</div>
      </div>`;
    })()}

    <div class="card" style="margin-bottom:12px">
      <div class="card-title">카테고리별 예산
        ${Object.keys(budget).length ? '<button class="btn btn-ghost" id="btn-budget-suggest" style="font-size:11px;padding:4px 10px"><div class="ripple-container"></div>빈 곳 자동 채우기</button>' : ''}
      </div>
      ${allCats.size === 0 ? '<div class="empty-state" style="padding:20px 0">이번 달 지출이나 예산이 아직 없어요</div>' : catRows}
    </div>

    ${(() => {
      let prevM2 = budgetMonth - 1, prevY2 = budgetYear;
      if (prevM2 < 0) { prevM2 = 11; prevY2--; }
      const prevBudget2 = getMonthBudget(state.budgets, prevY2, prevM2);
      const prevActual2 = getMonthActual(state.ledgerData, prevY2, prevM2);
      const carryItems = Object.entries(prevBudget2)
        .map(([cat, b]) => ({ cat, leftover: b - (prevActual2[cat] || 0) }))
        .filter(x => x.leftover > 0);
      const totalCarry = carryItems.reduce((s, x) => s + x.leftover, 0);
      if (!totalCarry) return '';
      const ym = `${budgetYear}-${p2(budgetMonth + 1)}`;
      const alreadyApplied = !!(state.budgetCarryover?.[ym]);
      return `<div class="card" style="margin-bottom:12px;background:color-mix(in srgb, var(--accent) 6%, transparent);border-color:color-mix(in srgb, var(--accent) 20%, transparent)">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <div>
            <div style="font-size:var(--fs-micro);font-weight:700;color:var(--text3);letter-spacing:0.5px">전월 미사용 예산 이월</div>
            <div style="font-size:var(--fs-heading);font-weight:800;color:var(--accent2);font-family:var(--mono);margin-top:2px">${fmtShort(totalCarry)}</div>
          </div>
          <button class="btn ${alreadyApplied ? 'btn-ghost' : ''}" id="btn-budget-carryover" style="font-size:11px;padding:6px 12px" ${alreadyApplied ? 'disabled' : ''}>
            <div class="ripple-container"></div>${alreadyApplied ? '이월 적용됨' : '이월 적용'}
          </button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:5px">
          ${carryItems.slice(0, 6).map(x => `<span style="font-size:11px;padding:2px 8px;border-radius:6px;background:color-mix(in srgb, var(--accent) 10%, transparent);color:var(--accent2)">${escapeHtml(x.cat)} +${fmtShort(x.leftover)}</span>`).join('')}
        </div>
      </div>`;
    })()}
  `;
}
