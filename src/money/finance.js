// ════════════════════════════════════════════════════════
// money/finance.js — 투자
// ════════════════════════════════════════════════════════
import { escapeHtml } from '../utils';
import { state } from '../state';

// 재테크 탭
// ════════════════════════════════════════════════════════
const _financeData = {}; // { symbol: { price, currency, name, updatedOn } } — 사용자가 입력한 현재가
let _finActiveTab = 'portfolio';
let _finMarketFilter = 'all';

export function setFinActiveTab(tab) { _finActiveTab = tab; renderFinance(); }

// ── 숫자 포맷 헬퍼 ──────────────────────────────────────
function _fmtPrice(price, currency) {
  if (currency === 'KRW') return price >= 1000 ? price.toLocaleString('ko-KR') : price.toFixed(0);
  if (currency === 'USD') return price < 10 ? price.toFixed(4) : price < 1000 ? price.toFixed(2) : price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return price.toFixed(2);
}
function _currSym(currency) { return { USD: '$', EUR: '€', GBP: '£' }[currency] || ''; }
// 원화는 기호 없이 뒤에 '원'을 붙인다
function _unit(currency) { return currency === 'KRW' || !currency ? '원' : ''; }
function _numFmt(n) { return Math.abs(n) >= 1e8 ? (n/1e8).toFixed(1)+'억' : Math.abs(n) >= 1e4 ? (n/1e4).toFixed(0)+'만' : n.toLocaleString('ko-KR'); }
function _mktBadge(market) {
  const m = { KRX:'<span class="fin-mkt-badge krx">KRX</span>', US:'<span class="fin-mkt-badge us">US</span>', CRYPTO:'<span class="fin-mkt-badge crypto">₿</span>', OTHER:'<span class="fin-mkt-badge other">기타</span>' };
  return m[market] || m.OTHER;
}

export function renderFinance() {
  const watchlist = state.watchlist || [];
  const container = document.getElementById('fin-main-container');
  if (!container) return;

  // 내부 탭 활성 상태 갱신
  document.querySelectorAll('.fin-inner-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.fintab === _finActiveTab);
  });

  const holdings = watchlist.filter(w => w.buyPrice && w.quantity);
  const watchOnly = watchlist.filter(w => !w.buyPrice || !w.quantity);

  if (_finActiveTab === 'portfolio') {
    _renderPortfolioTab(holdings, container);
  } else {
    _renderWatchlistTab(watchOnly, container);
  }
}

// ── 보유종목 탭 ────────────────────────────────────────
function _renderPortfolioTab(holdings, container) {
  if (!holdings.length) {
    container.innerHTML = `
      <div class="fin-empty">
        <div class="fin-empty-icon">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 3v18h18"/><path d="M18 9l-5 5-4-4-3 3"/></svg>
        </div>
        <div class="fin-empty-title">보유종목이 없어요</div>
        <div class="fin-empty-desc">종목을 추가하고 평균단가와 수량을<br>입력하면 수익률을 추적할 수 있어요</div>
        <button class="fin-empty-btn" id="fin-add-holding-empty">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          보유종목 추가
        </button>
      </div>`;
    container.querySelector('#fin-add-holding-empty')?.addEventListener('click', () => {
      document.getElementById('btn-add-watchlist')?.click();
      setTimeout(() => {
        document.querySelector('[data-wltype="holding"]')?.click();
      }, 100);
    });
    return;
  }

  // 포트폴리오 합계 계산
  let totalInvested = 0, totalCurrent = 0;
  for (const item of holdings) {
    const d = _financeData[item.symbol];
    if (!d?.price) continue;
    const qty = Number(item.quantity);
    totalInvested += Number(item.buyPrice) * qty;
    totalCurrent += d.price * qty;
  }
  const pnl = totalCurrent - totalInvested;
  const pnlPct = totalInvested > 0 ? (pnl / totalInvested * 100) : 0;
  const hasPrice = totalInvested > 0;

  let html = '';

  // 포트폴리오 요약 카드
  if (hasPrice) {
    const pCls = pnl >= 0 ? 'up' : 'down'; const pSign = pnl >= 0 ? '+' : '';
    html += `
      <div class="fin-port-summary">
        <div class="fin-port-bg"></div>
        <div class="fin-port-sum-top">
          <div class="fin-port-sum-label">총 평가금액</div>
          <div class="fin-port-sum-total">${_numFmt(totalCurrent)}<span>원</span></div>
        </div>
        <div class="fin-port-sum-row">
          <div class="fin-port-sum-item">
            <div class="fin-port-sum-item-label">투자금액</div>
            <div class="fin-port-sum-item-val">${_numFmt(totalInvested)}원</div>
          </div>
          <div class="fin-port-sum-divider"></div>
          <div class="fin-port-sum-item">
            <div class="fin-port-sum-item-label">평가손익</div>
            <div class="fin-port-sum-item-val ${pCls}">${pSign}${_numFmt(Math.abs(pnl))}원</div>
            <div class="fin-port-sum-item-pct ${pCls}">${pSign}${pnlPct.toFixed(2)}%</div>
          </div>
        </div>
      </div>`;
  }

  html += `<div class="fin-section-hdr">보유 종목 <span class="fin-section-count">${holdings.length}</span></div>`;
  html += holdings.map(item => _renderHoldingCard(item, totalCurrent)).join('');
  container.innerHTML = html;
  
}

// ── 관심종목 탭 ────────────────────────────────────────
function _renderWatchlistTab(watchOnly, container) {
  const filters = [
    { key: 'all', label: '전체' },
    { key: 'KRX', label: '🇰🇷 KRX' },
    { key: 'US', label: '🇺🇸 미국' },
    { key: 'CRYPTO', label: '₿ 코인' },
  ];
  const filtered = _finMarketFilter === 'all' ? watchOnly : watchOnly.filter(w => w.market === _finMarketFilter);

  let html = `<div class="fin-market-filter">
    ${filters.map(f => `<button class="fin-market-pill${_finMarketFilter === f.key ? ' active' : ''}" data-filter="${f.key}">${f.label}</button>`).join('')}
  </div>`;

  if (!filtered.length) {
    html += `<div class="fin-empty">
      <div class="fin-empty-icon">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>
      </div>
      <div class="fin-empty-title">${watchOnly.length ? _finMarketFilter + ' 관심종목이 없어요' : '관심종목이 없어요'}</div>
      <div class="fin-empty-desc">${watchOnly.length ? '다른 시장 필터를 선택해 보세요' : '주식, ETF, 코인을 추가하면<br>실시간 시세를 확인할 수 있어요'}</div>
      ${!watchOnly.length ? `<button class="fin-empty-btn" id="fin-add-watch-empty">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        관심종목 추가
      </button>
      <div class="fin-empty-tips">
        <span>🇰🇷 005930 삼성전자</span><span>🇺🇸 AAPL 애플</span><span>₿ BTC-USD</span>
      </div>` : ''}
    </div>`;
  } else {
    html += filtered.map(item => _renderWatchCard(item)).join('');
  }

  container.innerHTML = html;

  container.querySelector('#fin-add-watch-empty')?.addEventListener('click', () => {
    document.getElementById('btn-add-watchlist')?.click();
  });
  container.querySelectorAll('.fin-market-pill').forEach(btn => {
    btn.addEventListener('click', () => { _finMarketFilter = btn.dataset.filter; renderFinance(); });
  });
  
}

// ── 보유종목 카드 ────────────────────────────────────────
function _renderHoldingCard(item, totalCurrent) {
  const data = _financeData[item.symbol];
  const name = data?.name || item.name || item.symbol;
  const qty = Number(item.quantity);
  const avg = Number(item.buyPrice);
  const curr = data?.currency || 'KRW';
  const cs = _currSym(curr);

  let priceRow = '', pnlRow = '', weightRow = '';

  if (data?.price != null) {
    const ps = _fmtPrice(data.price, curr);
    priceRow = `<div class="fin-hc-price-row">
      <span class="fin-hc-price">${cs}${ps}${_unit(curr)}</span>
      ${data.updatedOn ? `<span class="fin-hc-chg flat">${escapeHtml(data.updatedOn.slice(5).replace('-', '.'))} 기준</span>` : ''}
    </div>`;

    const currentVal = data.price * qty;
    const invested = avg * qty;
    const pnl = currentVal - invested;
    const pnlPct = invested > 0 ? (pnl / invested * 100) : 0;
    const pCls = pnl >= 0 ? 'up' : 'down';
    const pSign = pnl >= 0 ? '+' : '';
    pnlRow = `<div class="fin-hc-pnl-row">
      <span class="fin-hc-eval">평가금액 ${cs}${_fmtPrice(currentVal, curr)}${_unit(curr)}</span>
      <span class="fin-hc-pnl ${pCls}">${pSign}${_fmtPrice(Math.abs(pnl), curr)}${_unit(curr)} <span class="fin-hc-pnl-pct">(${pSign}${pnlPct.toFixed(1)}%)</span></span>
    </div>`;

    if (totalCurrent > 0) {
      const wt = (currentVal / totalCurrent * 100).toFixed(1);
      weightRow = `<div class="fin-weight-row">
        <div class="fin-weight-bar"><div class="fin-weight-fill" style="width:${Math.min(Number(wt),100)}%"></div></div>
        <span class="fin-weight-label">${wt}%</span>
      </div>`;
    }
  } else {
    priceRow = `<button class="fin-load-btn watchlist-edit-btn" data-symbol="${escapeHtml(item.symbol)}">현재가 입력</button>`;
  }

  return `
    <div class="fin-hc" data-symbol="${escapeHtml(item.symbol)}">
      <div class="fin-hc-top">
        <div class="fin-hc-info">
          <div class="fin-hc-name">${escapeHtml(name)}</div>
          <div class="fin-hc-meta">${_mktBadge(item.market)}<span class="fin-hc-ticker">${escapeHtml(item.symbol)}</span><span class="fin-hc-qty">${qty.toLocaleString()}주</span></div>
          <div class="fin-hc-avg">평균단가 ${cs}${_fmtPrice(avg, curr)}${_unit(curr)}</div>
        </div>
        <div class="fin-hc-right">
          ${priceRow}
          <div class="fin-card-actions">
            <button class="fin-action-btn watchlist-edit-btn" data-symbol="${escapeHtml(item.symbol)}" title="수정"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4z"/></svg></button>
            <button class="fin-action-btn delete watchlist-del-btn" data-symbol="${escapeHtml(item.symbol)}" title="삭제"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg></button>
          </div>
        </div>
      </div>
      ${pnlRow}
      ${weightRow}
    </div>`;
}

// ── 관심종목 카드 ────────────────────────────────────────
function _renderWatchCard(item) {
  const data = _financeData[item.symbol];
  const name = data?.name || item.name || item.symbol;

  let priceBlock = '';
  if (data?.price != null) {
    const curr = data.currency || 'USD';
    const cs = _currSym(curr);
    const ps = _fmtPrice(data.price, curr);
    priceBlock = `<div class="fin-wc-price-wrap">
      <div class="fin-wc-price">${cs}${ps}${_unit(curr)}</div>
      ${data.updatedOn ? `<div class="fin-wc-chg flat">${escapeHtml(data.updatedOn.slice(5).replace('-', '.'))} 기준</div>` : ''}
    </div>`;
  } else {
    priceBlock = `<button class="fin-load-btn watchlist-edit-btn" data-symbol="${escapeHtml(item.symbol)}">현재가 입력</button>`;
  }

  return `
    <div class="fin-wc" data-symbol="${escapeHtml(item.symbol)}">
      <div class="fin-wc-left">
        <div class="fin-wc-name">${escapeHtml(name)}</div>
        <div class="fin-wc-meta">${_mktBadge(item.market)}<span class="fin-wc-ticker">${escapeHtml(item.symbol)}</span>${item.note ? `<span class="fin-wc-note">${escapeHtml(item.note)}</span>` : ''}</div>
      </div>
      <div class="fin-wc-right">
        ${priceBlock}
        <div class="fin-card-actions">
          <button class="fin-action-btn watchlist-edit-btn" data-symbol="${escapeHtml(item.symbol)}" title="수정"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4z"/></svg></button>
          <button class="fin-action-btn delete watchlist-del-btn" data-symbol="${escapeHtml(item.symbol)}" title="삭제"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg></button>
        </div>
      </div>
    </div>`;
}



/**
 * 시세는 사용자가 직접 입력한다 (외부 시세 API/프록시 미사용).
 * 저장된 현재가(currentPrice)를 화면용 데이터로 옮긴다.
 */
const _MARKET_CURRENCY = { KRX: 'KRW', US: 'USD', CRYPTO: 'KRW', OTHER: 'KRW' };
export function refreshAllStocks() {
  for (const key of Object.keys(_financeData)) delete _financeData[key];
  for (const item of state.watchlist || []) {
    if (item.currentPrice == null || item.currentPrice === '') continue;
    _financeData[item.symbol] = {
      price: Number(item.currentPrice),
      currency: _MARKET_CURRENCY[item.market] || 'KRW',
      name: item.name || item.symbol,
      updatedOn: item.priceDate || '',
    };
  }
}
