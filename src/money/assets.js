// ════════════════════════════════════════════════════════
// money/assets.js — 자산
// ════════════════════════════════════════════════════════
import { icon } from './icons';
import { ASSET_TYPES, PURPOSE_COLORS, getTotalAssets, getUsableMoney, getAssetsByPurpose, liquidAssets, monthlyFixedExpense, runway, negativeAssets, upsertNetWorth, netWorthSeries } from '../assets';
import { loanStatus } from '../loans';
import { getSpendModel } from '../forecast';
import { today, fmtShort, escapeHtml } from '../utils';
import { state } from '../state';

// 자산 탭
// ════════════════════════════════════════════════════════
export function renderAssets() {
  const container = document.getElementById('assets-page-content');
  if (!container) return;

  const assets = state.assets || [];
  const total = getTotalAssets(assets);
  const usable = getUsableMoney(assets);
  const byPurpose = getAssetsByPurpose(assets);

  // Purpose donut SVG
  const purposes = Object.entries(byPurpose).sort((a, b) => b[1] - a[1]);
  let donutSvg = '';
  const R = 40, CX = 48, CY = 48;
  if (purposes.length > 0 && total > 0) {
    let angle = -Math.PI / 2;
    purposes.forEach(([purpose, amt]) => {
      const pct = amt / total;
      const a = pct * 2 * Math.PI;
      const x1 = CX + R * Math.cos(angle);
      const y1 = CY + R * Math.sin(angle);
      const x2 = CX + R * Math.cos(angle + a);
      const y2 = CY + R * Math.sin(angle + a);
      const large = a > Math.PI ? 1 : 0;
      const col = PURPOSE_COLORS[purpose] || 'var(--k5t)';
      donutSvg += `<path d="M${CX},${CY} L${x1.toFixed(1)},${y1.toFixed(1)} A${R},${R} 0 ${large},1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${col}" opacity="0.88"/>`;
      angle += a;
    });
    donutSvg += `<circle cx="${CX}" cy="${CY}" r="24" fill="var(--bg2)"/>`;
    donutSvg += `<text x="${CX}" y="${CY + 4}" fill="var(--text)" font-size="9" text-anchor="middle" font-family="Pretendard Variable,Pretendard,sans-serif" font-weight="700">${fmtShort(total)}</text>`;
  }

  const purposeLegend = purposes.map(([p, amt]) => {
    const col = PURPOSE_COLORS[p] || 'var(--k5t)';
    return `<div style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text2)">
      <span style="width:8px;height:8px;border-radius:50%;background:${col};flex-shrink:0"></span>
      <span>${escapeHtml(p)}</span>
      <span style="margin-left:auto;font-family:var(--mono);font-weight:700">${fmtShort(amt)}</span>
    </div>`;
  }).join('');

  // Asset list
  const assetItems = assets.map(a => {
    const typeInfo = ASSET_TYPES[a.type] || ASSET_TYPES.other;
    const col = PURPOSE_COLORS[a.purpose] || 'var(--k5t)';
    return `
      <div class="asset-card">
        <div class="asset-icon cat-ic ${ASSET_TONE[a.type] || 'k5'}">${icon(ASSET_ICON[a.type] || 'box', 19)}</div>
        <div class="asset-info">
          <div class="asset-name">${escapeHtml(a.name)}</div>
          <div style="display:flex;gap:6px;align-items:center;margin-top:3px">
            <span class="purpose-tag" style="background:color-mix(in srgb, ${col} 14%, transparent);color:${col};border-color:transparent">${escapeHtml(a.purpose)}</span>
            <span style="font-size:11px;color:var(--text3)">${escapeHtml(typeInfo.label)}</span>
          </div>
          ${a.memo ? `<div style="font-size:11px;color:var(--text3);margin-top:3px">${escapeHtml(a.memo)}</div>` : ''}
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px">
          <span class="asset-amount">${fmtShort(a.amount)}</span>
          <div style="display:flex;gap:4px">
            <button class="icon-btn edit asset-edit-btn" data-id="${a.id}">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4z"/></svg>
            </button>
            <button class="icon-btn del asset-del-btn" data-id="${a.id}">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>
            </button>
          </div>
        </div>
      </div>`;
  }).join('');

  // 순자산 = 자산 − 대출 남은 원금
  const now = today();
  const loanList = Array.isArray(state.loans) ? state.loans : [];
  const debt = loanList.reduce((sum, l) => sum + loanStatus(l, now).balance, 0);
  const net = total - debt;
  const hasDebt = debt > 0;

  // 순자산 히스토리 스냅샷 저장 (자산과 부채를 따로 적어 둔다)
  if (assets.length > 0 || hasDebt) {
    const ym2 = now.getFullYear() * 100 + (now.getMonth() + 1);
    state.netWorthHistory = upsertNetWorth(state.netWorthHistory, ym2, total, debt);
  }

  // 순자산 히스토리 미니 차트
  // 대출을 빼기 전 기록은 그달 대출 잔액을 추정해 뺀다
  const history = netWorthSeries(state.netWorthHistory, loanList, now).slice(-12).map(h => ({ ym: h.ym, total: h.net, estimated: h.estimated }));
  let historyChart = '';
  if (history.length >= 2) {
    const W = 280, H = 60;
    const minV = Math.min(...history.map(h => h.total));
    const maxV = Math.max(...history.map(h => h.total));
    const range = Math.max(maxV - minV, 1);
    const pts = history.map((h, i) => {
      const x = (i / (history.length - 1)) * W;
      const y = H - ((h.total - minV) / range) * (H - 8) - 4;
      return [x.toFixed(1), y.toFixed(1)];
    });
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0]},${p[1]}`).join(' ');
    const areaD = `${lineD} L${pts[pts.length-1][0]},${H} L${pts[0][0]},${H} Z`;
    const trend = history[history.length-1].total - history[0].total;
    const trendColor = trend >= 0 ? 'var(--c-pos)' : 'var(--c-neg)';
    historyChart = `
      <div style="margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,0.06)">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <span style="font-size:11px;font-weight:700;color:var(--text3)">${history.length}개월 순자산 추이</span>
          <span style="font-size:11px;font-weight:700;color:${trendColor}">${trend >= 0 ? '▲' : '▼'} ${fmtShort(Math.abs(trend))}</span>
        </div>
        <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="width:100%;overflow:visible">
          <defs>
            <linearGradient id="nwGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${trendColor}" stop-opacity="0.3"/>
              <stop offset="100%" stop-color="${trendColor}" stop-opacity="0"/>
            </linearGradient>
          </defs>
          <path d="${areaD}" fill="url(#nwGrad)"/>
          <path d="${lineD}" fill="none" stroke="${trendColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="${pts[pts.length-1][0]}" cy="${pts[pts.length-1][1]}" r="3" fill="${trendColor}"/>
        </svg>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text3);margin-top:2px">
          <span>${Math.floor(history[0].ym / 100)}/${history[0].ym % 100}월</span>
          <span>${Math.floor(history[history.length-1].ym / 100)}/${history[history.length-1].ym % 100}월</span>
        </div>
        ${hasDebt && history.some(h => h.estimated) ? '<div class="nw-note">대출을 넣기 전 달은 상환 일정으로 남은 원금을 추정해 뺐어요</div>' : ''}
      </div>`;
  }

  container.innerHTML = `
    <div class="card" style="margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">
        <div>
          <div style="font-size:11px;font-weight:700;color:var(--text3);letter-spacing:1px">${hasDebt ? '순자산' : '총 자산'}</div>
          <div style="font-family:var(--mono);font-size:28px;font-weight:900;color:var(--text)">${net < 0 ? '-' : ''}${fmtShort(Math.abs(net))}</div>
        </div>
        <div style="text-align:right">
          <div style="font-size:11px;color:var(--text3)">사용 가능</div>
          <div class="bal-amt" style="font-family:var(--mono);font-size:18px;font-weight:700;color:var(--accent2)">${fmtShort(usable)}</div>
        </div>
      </div>
      ${hasDebt ? `<div class="nw-lines">
        <div class="nw-line"><span>자산</span><b>${fmtShort(total)}</b></div>
        <button type="button" class="nw-line nw-debt" data-nw-loans><span>부채 <small>대출 남은 원금</small></span><b>-${fmtShort(debt)}</b></button>
      </div>` : ''}
      ${_doubleDebtHint(assets, hasDebt)}
      ${purposes.length > 0 ? `
      <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
        <svg width="96" height="96" viewBox="0 0 96 96" style="flex-shrink:0">${donutSvg}</svg>
        <div style="flex:1;display:flex;flex-direction:column;gap:6px;min-width:140px">${purposeLegend}</div>
      </div>` : ''}
      ${historyChart}
    </div>

    ${_runwayHtml(assets)}

    <div class="card" style="margin-bottom:12px">
      <div class="card-title">자산 목록</div>
      ${assets.length === 0 ? `<div class="empty-state">
        <div class="empty-state-illu">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/>
          </svg>
        </div>
        <div class="empty-state-title">아직 등록한 자산이 없어요</div>
        <div class="empty-state-desc">예금, 투자, 부동산 같은 자산을 등록하면<br>순자산을 추적할 수 있어요</div>
      </div>` : `<div class="assets-list">${assetItems}</div>`}
    </div>

  `;
}

/** 마이너스 자산이 대출 탭의 대출과 같은 빚이면 두 번 빠진다. 단정하지 않고 알려만 준다 */
function _doubleDebtHint(assets, hasDebt) {
  if (!hasDebt) return '';
  const neg = negativeAssets(assets);
  if (!neg.length) return '';
  const names = neg.slice(0, 2).map(a => `'${escapeHtml(a.name)}'`).join(', ') + (neg.length > 2 ? ` 외 ${neg.length - 2}개` : '');
  return `<div class="nw-hint">마이너스로 적은 자산 ${names}이 대출 탭에 넣은 대출과 같은 빚이면 순자산에서 두 번 빠져요. 같은 빚이라면 자산에서 지워 주세요.</div>`;
}

/** 비상금 지수: 수입이 끊겨도 몇 달 버틸 수 있나 */
function _runwayHtml(assets) {
  const now = today();
  const fixed = monthlyFixedExpense(state.entries, now.getFullYear() * 100 + now.getMonth() + 1);
  let living = 0;
  try { const m = getSpendModel(); if (m.ok) living = Math.round(m.daily * 30.44); } catch { living = 0; }
  // 생활비 통장은 잔고와 같은 돈일 때가 많아 따로 더하지 않는다
  const extra = liquidAssets((assets || []).filter((a) => a.purpose !== '생활비'));
  const liquid = Math.max(0, state.balance || 0) + extra;
  const r = runway(liquid, fixed + living);
  if (!r) return '';
  const shown = r.months >= 24 ? '24+' : r.months < 10 ? r.months.toFixed(1) : String(Math.round(r.months));
  const pct = Math.min(100, (r.months / 12) * 100);
  const msg = r.level === 'low'
    ? `3개월치(${fmtShort(r.need * 3)})는 모아두는 걸 권해요. <span class="bal-amt">${fmtShort(Math.max(0, r.need * 3 - liquid))}</span> 더 있으면 돼요.`
    : r.level === 'ok' ? '기본은 갖췄어요. 6개월치면 이직이나 큰 병원비에도 든든해요.' : '넉넉해요. 남는 돈은 투자나 목표 저축으로 돌려도 좋아요.';
  return `<div class="card runway-card ${r.level}">
    <div class="rw-head"><span class="rw-title">비상금 지수</span><span class="rw-val"><b>${shown}</b>개월</span></div>
    <div class="rw-bar" role="img" aria-label="12개월 중 ${shown}개월"><i style="width:${pct.toFixed(1)}%"></i><span class="rw-mark" style="left:25%"></span><span class="rw-mark" style="left:50%"></span></div>
    <div class="rw-scale"><span>0</span><span style="left:25%">3개월</span><span style="left:50%">6개월</span><span style="right:0">12개월</span></div>
    <div class="rw-msg">${msg}</div>
    <div class="rw-calc">잔고${extra ? '와 예적금, 현금' : ''} <span class="bal-amt">${fmtShort(liquid)}</span> ÷ 한 달 필요한 돈 ${fmtShort(r.need)} (고정 지출 ${fmtShort(fixed)}${living ? `, 생활비 ${fmtShort(living)}` : ''})</div>
  </div>`;
}

const ASSET_ICON = { bank: 'bank', savings: 'coin', investment: 'trend', cash: 'cash', crypto: 'coin', real_estate: 'home', other: 'box' };
const ASSET_TONE = { bank: 'k1', savings: 'k4', investment: 'k2', cash: 'k0', crypto: 'k0', real_estate: 'k5', other: 'k5' };
