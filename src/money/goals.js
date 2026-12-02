// ════════════════════════════════════════════════════════
// money/goals.js — 저축 목표
// ════════════════════════════════════════════════════════
import { icon } from './icons';
import { today, yyyymm, fmtFull, fmtShort, escapeHtml } from '../utils';
import { state } from '../state';
import { getLedgerMonth } from './ledgerData';

// 목표 탭
// ════════════════════════════════════════════════════════
function _goalRing(pct, color, size) {
  const r = (size / 2) - 5;
  const circ = 2 * Math.PI * r;
  const dash = Math.min(pct / 100, 1) * circ;
  const cx = size / 2, cy = size / 2;
  return `
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="5"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="5"
        stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}"
        stroke-linecap="round" transform="rotate(-90 ${cx} ${cy})"
        style="transition:stroke-dasharray 0.8s cubic-bezier(0.4,0,0.2,1)"/>
    </svg>
    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">
      <span style="font-size:11px;font-weight:900;color:${color};font-family:var(--mono);line-height:1">${pct}%</span>
    </div>`;
}

export function renderGoals() {
  const container = document.getElementById('goals-list');
  if (!container) return;

  const goals = state.goals || [];
  if (!goals.length) {
    container.innerHTML = `<div class="empty-state">
      <div class="empty-state-illu">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>
        </svg>
      </div>
      <div class="empty-state-title">목표가 없습니다</div>
      <div class="empty-state-desc">저축 목표를 설정하면 달성률과<br>예상 완료일을 자동으로 계산해드려요</div>
    </div>`;
    return;
  }

  const now = today();
  const nowYm = yyyymm(now);

  // 전체 진행 상황 요약
  const totalSaved = goals.reduce((s, g) => s + (g.savedAmount || 0), 0);
  const totalTarget = goals.reduce((s, g) => s + (g.targetAmount || 0), 0);
  const overallPct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;
  const completedCount = goals.filter(g => (g.savedAmount || 0) >= (g.targetAmount || 1)).length;

  const summaryHtml = `
    <div class="card" style="margin-bottom:12px;background:linear-gradient(135deg,color-mix(in srgb, var(--accent) 12%, transparent),color-mix(in srgb, var(--accent) 8%, transparent));border-color:color-mix(in srgb, var(--accent) 20%, transparent)">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
        <div>
          <div style="font-size:11px;color:var(--text3);font-weight:700;letter-spacing:0.5px;margin-bottom:3px">전체 목표 달성률</div>
          <div style="font-family:var(--mono);font-size:26px;font-weight:900;color:var(--accent2)">${overallPct}%</div>
        </div>
        <div style="text-align:right">
          <div style="font-size:11px;color:var(--text3);margin-bottom:3px">${goals.length}개 목표 중 ${completedCount}개 달성</div>
          <div style="font-size:13px;font-weight:700;color:var(--text)">${fmtShort(totalSaved)} / ${fmtShort(totalTarget)}</div>
        </div>
      </div>
      <div class="goal-progress-track" style="height:8px">
        <div class="goal-progress-fill" style="width:${overallPct}%;background:linear-gradient(90deg,var(--accent2),var(--accent))"></div>
      </div>
    </div>`;

  const goalCards = goals.map((g, goalIndex) => {
    const saved = g.savedAmount || 0;
    const target = g.targetAmount || 1;
    const pct = Math.min(100, Math.round((saved / target) * 100));
    const remaining = Math.max(0, target - saved);

    let monthsLeft = 0;
    let monthlyRequired = 0;
    let daysLeft = 0;
    let urgency = '';
    if (g.targetDate) {
      const ty = parseInt(g.targetDate.slice(0, 4), 10);
      const tm = parseInt(g.targetDate.slice(4), 10) - 1;
      monthsLeft = Math.max(0, (ty - now.getFullYear()) * 12 + (tm - now.getMonth()));
      monthlyRequired = monthsLeft > 0 ? Math.ceil(remaining / monthsLeft) : remaining;
      daysLeft = Math.max(0, Math.round((new Date(ty, tm + 1, 0) - now) / 86400000));
      if (monthsLeft <= 1 && pct < 100) urgency = 'urgent';
      else if (monthsLeft <= 3 && pct < 100) urgency = 'warning';
    }
    const barColor = pct >= 100 ? 'var(--green2)' : urgency === 'urgent' ? 'var(--red2)' : urgency === 'warning' ? 'var(--orange)' : pct >= 60 ? 'var(--accent2)' : '#60a5fa';

    // 실제 저축 속도 (최근 3개월 가계부 기준)
    const now3 = today();
    let actualMonthlySavings = 0;
    let validMonths3 = 0;
    for (let mi = 1; mi <= 3; mi++) {
      let mm = now3.getMonth() - mi;
      let yy = now3.getFullYear();
      if (mm < 0) { mm += 12; yy--; }
      const ml = getLedgerMonth(yy, mm);
      if (ml.income > 0 || ml.expense > 0) {
        actualMonthlySavings += (ml.income - ml.expense);
        validMonths3++;
      }
    }
    if (validMonths3 > 0) actualMonthlySavings = Math.round(actualMonthlySavings / validMonths3);
    const monthsToFinish = actualMonthlySavings > 0 ? Math.ceil(remaining / actualMonthlySavings) : null;
    const paceOk = monthsToFinish !== null && monthsLeft > 0 && actualMonthlySavings >= monthlyRequired;
    const paceHtml = pct < 100 && validMonths3 > 0 ? (() => {
      if (!g.targetDate && monthsToFinish !== null && monthsToFinish > 0)
        return `<div style="font-size:11px;padding:7px 10px;border-radius:10px;background:color-mix(in srgb, var(--accent) 8%, transparent);border:1px solid color-mix(in srgb, var(--accent) 15%, transparent);margin-bottom:8px">
          현재 속도(${fmtShort(actualMonthlySavings)}/월)라면 약 <strong>${monthsToFinish}개월</strong> 후 달성</div>`;
      if (g.targetDate && monthsLeft > 0)
        return `<div style="font-size:11px;padding:7px 10px;border-radius:10px;background:${paceOk ? 'color-mix(in srgb, var(--green2) 8%, transparent)' : 'color-mix(in srgb, var(--red2) 8%, transparent)'};border:1px solid ${paceOk ? 'color-mix(in srgb, var(--green2) 20%, transparent)' : 'color-mix(in srgb, var(--red2) 20%, transparent)'};margin-bottom:8px">
          현재 속도 ${fmtShort(actualMonthlySavings)}/월 ${paceOk ? '— 기한 내 달성 가능' : `— ${fmtShort(monthlyRequired - actualMonthlySavings)}/월 부족`}</div>`;
      return '';
    })() : '';

    return `
      <div class="goal-card stagger-item ${urgency ? 'goal-card-' + urgency : ''}" data-goal-id="${g.id}" style="cursor:default;--stagger-idx:${goalIndex}">
        <div class="goal-card-top">
          <div class="goal-emoji">${escapeHtml(g.emoji || '🎯')}</div>
          <div class="goal-info">
            <div class="goal-name">${escapeHtml(g.name)}</div>
            ${g.targetDate ? `
              <div style="display:flex;gap:6px;align-items:center;margin-top:3px;flex-wrap:wrap">
                <div class="goal-date">${g.targetDate.slice(0, 4)}년 ${parseInt(g.targetDate.slice(4), 10)}월 목표</div>
                ${monthsLeft > 0 ? `<span style="font-size:10px;padding:1px 6px;border-radius:6px;background:${urgency === 'urgent' ? 'color-mix(in srgb, var(--red2) 15%, transparent)' : urgency === 'warning' ? 'color-mix(in srgb, var(--yellow) 15%, transparent)' : 'rgba(255,255,255,0.07)'};color:${urgency === 'urgent' ? 'var(--red2)' : urgency === 'warning' ? 'var(--orange)' : 'var(--text3)'}">D-${daysLeft}</span>` : ''}
              </div>` : ''}
          </div>
          <div style="display:flex;gap:6px;margin-left:auto;align-items:flex-start">
            <button class="icon-btn edit goal-edit-btn" data-id="${g.id}" title="수정">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4z"/></svg>
            </button>
            <button class="icon-btn del goal-del-btn" data-id="${g.id}" title="삭제">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
            </button>
          </div>
        </div>

        <!-- 원형 링 + 저축 현황 -->
        <div style="display:flex;align-items:center;gap:16px;margin:12px 0 10px">
          <div style="position:relative;width:64px;height:64px;flex-shrink:0">
            ${_goalRing(pct, barColor, 64)}
          </div>
          <div style="flex:1;min-width:0">
            <div style="font-size:10px;color:var(--text3);font-weight:700;letter-spacing:0.5px;margin-bottom:4px">저축 현황</div>
            <div style="display:flex;align-items:baseline;gap:5px;flex-wrap:wrap">
              <span style="font-family:var(--mono);font-size:20px;font-weight:900;color:var(--accent2)">${fmtFull(saved)}</span>
              <span style="font-size:11px;color:var(--text3)">/ ${fmtShort(target)}</span>
            </div>
            ${pct < 100 ? `<div style="font-size:11px;color:var(--text3);margin-top:3px">${fmtShort(remaining)} 남음</div>` : '<div style="font-size:12px;font-weight:700;color:var(--green2);margin-top:3px">달성 완료!</div>'}
          </div>
        </div>

        <!-- 월 필요 저축액 & 상태 -->
        ${pct < 100 && monthsLeft > 0 ? `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px">
          <div style="padding:8px 10px;border-radius:10px;background:var(--bg3);border:1px solid var(--border)">
            <div style="font-size:10px;color:var(--text3);font-weight:700;margin-bottom:3px">월 필요 저축액</div>
            <div style="font-family:var(--mono);font-size:14px;font-weight:900;color:${urgency === 'urgent' ? 'var(--red2)' : 'var(--text)'}">${fmtShort(monthlyRequired)}</div>
          </div>
          <div style="padding:8px 10px;border-radius:10px;background:var(--bg3);border:1px solid var(--border)">
            <div style="font-size:10px;color:var(--text3);font-weight:700;margin-bottom:3px">남은 기간</div>
            <div style="font-family:var(--mono);font-size:14px;font-weight:900;color:var(--text)">${monthsLeft}개월</div>
          </div>
        </div>
        ${urgency === 'urgent' ? `<div style="font-size:11px;color:var(--red2);padding:8px 10px;border-radius:10px;background:color-mix(in srgb, var(--red2) 8%, transparent);border:1px solid color-mix(in srgb, var(--red2) 20%, transparent);margin-bottom:8px">목표 기간이 얼마 남지 않았습니다</div>` : ''}
        ${paceHtml}
        ` : pct >= 100 ? `
        <div style="font-size:13px;color:var(--green2);padding:10px;border-radius:10px;background:color-mix(in srgb, var(--green2) 8%, transparent);border:1px solid color-mix(in srgb, var(--green2) 20%, transparent);margin-bottom:10px;text-align:center">
          목표를 달성했어요! 훌륭합니다!
        </div>
        ` : paceHtml ? paceHtml : ''}

        <!-- 공유 코드 -->
        <div class="goal-share-row" style="justify-content:space-between;align-items:center">
          <button class="goal-share-btn" data-share-id="${g.id}">${icon('link', 13)} ${g.sharedCode ? '코드 복사' : '공유 코드 만들기'}</button>
          ${g.sharedCode ? `<span class="goal-invite-code-inline">${escapeHtml(g.sharedCode)}</span>` : ''}
          ${g.sharedFrom ? `<span style="font-size:10px;color:var(--text3)">${escapeHtml(g.sharedFrom)}님과 함께</span>` : ''}
        </div>
      </div>`;
  }).join('');

  container.innerHTML = summaryHtml + goalCards;
}
