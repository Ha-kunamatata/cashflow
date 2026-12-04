// ════════════════════════════════════════════════════════
// money/wishlist.js — 위시리스트
// ════════════════════════════════════════════════════════
import { icon } from './icons';
import { fmtShort, escapeHtml } from '../utils';
import { state } from '../state';
import { simulateWishPurchase } from '../forecast';

// 위시리스트 탭
// ════════════════════════════════════════════════════════
const WISH_PRIORITY_LABELS = { must: '꼭 살 것', want: '사고 싶음', maybe: '고민 중' };
const WISH_PRIORITY_COLORS = { must: 'var(--red2)', want: 'var(--accent2)', maybe: 'var(--text3)' };
let _wishFilter = '전체';
const _wishSelectedIds = new Set();  // 다중선택 ID 집합

export function setWishFilter(filter) {
  _wishFilter = filter;
  _wishSelectedIds.clear();
  renderWishlist();
}

// 다중선택 분석 바 업데이트
function _updateWishSelectBar() {
  const bar = document.getElementById('wish-multiselect-bar');
  if (!bar) return;
  // 현재 체크된 체크박스들 동기화
  document.querySelectorAll('.wish-checkbox').forEach(cb => {
    if (cb.checked) _wishSelectedIds.add(cb.dataset.id);
    else _wishSelectedIds.delete(cb.dataset.id);
  });
  const count = _wishSelectedIds.size;
  const countEl = document.getElementById('wish-select-count');
  if (countEl) countEl.textContent = count > 0 ? `${count}개 선택됨` : '항목을 선택하세요';
  bar.style.display = count > 0 ? 'flex' : 'none';
}

export function getWishSelectedIds() { return _wishSelectedIds; }
export function clearWishSelection() { _wishSelectedIds.clear(); renderWishlist(); }

export function renderWishlist() {
  const wishlist = state.wishlist || [];
  const summaryBar = document.getElementById('wish-summary-bar');
  const summaryInner = document.getElementById('wish-summary-inner');
  const container = document.getElementById('wish-list');
  if (!container) return;

  // 요약
  const total = wishlist.filter(w => !w.bought).reduce((s, w) => s + Number(w.price || 0), 0);
  const mustTotal = wishlist.filter(w => w.priority === 'must' && !w.bought).reduce((s, w) => s + Number(w.price || 0), 0);
  const boughtCount = wishlist.filter(w => w.bought).length;

  if (wishlist.length && summaryBar && summaryInner) {
    summaryBar.style.display = '';
    summaryInner.innerHTML = `
      <div style="flex:1;min-width:100px">
        <div style="font-size:var(--fs-micro);font-weight:700;color:var(--text3);letter-spacing:0.5px">미구매 합계</div>
        <div style="font-size:var(--fs-heading);font-weight:800;color:var(--red2);font-family:var(--mono)">${fmtShort(total)}</div>
      </div>
      <div style="flex:1;min-width:100px">
        <div style="font-size:var(--fs-micro);font-weight:700;color:var(--text3);letter-spacing:0.5px">꼭 살 것</div>
        <div style="font-size:var(--fs-heading);font-weight:800;color:var(--orange);font-family:var(--mono)">${fmtShort(mustTotal)}</div>
      </div>
      <div style="flex:1;min-width:100px">
        <div style="font-size:var(--fs-micro);font-weight:700;color:var(--text3);letter-spacing:0.5px">구매 완료</div>
        <div style="font-size:var(--fs-heading);font-weight:800;color:var(--green2);font-family:var(--mono)">${boughtCount}개</div>
      </div>
    `;
  } else if (summaryBar) {
    summaryBar.style.display = 'none';
  }

  // 필터링
  let filtered = wishlist;
  if (_wishFilter === 'bought') {
    filtered = wishlist.filter(w => w.bought);
  } else if (_wishFilter !== '전체') {
    filtered = wishlist.filter(w => !w.bought && w.priority === _wishFilter);
  } else {
    filtered = wishlist.filter(w => !w.bought);
  }

  if (!filtered.length) {
    const isEmpty = !wishlist.length;
    container.innerHTML = `<div class="empty-state">
      <div class="empty-state-icon">${icon(_wishFilter === 'bought' ? 'check' : 'bag', 32, 1.5)}</div>
      <div class="empty-state-title">${_wishFilter === 'bought' ? '구매 완료 항목 없음' : '위시리스트 비어있음'}</div>
      <div class="empty-state-desc">${isEmpty ? '사고 싶은 물건을 추가하면<br>구매 가능일과 잔고 영향을 계산해 드려요' : '이 조건에 맞는 항목이 없어요'}</div>
      ${isEmpty ? '<div class="empty-state-hint">+ 추가 버튼으로 시작하세요</div>' : ''}
    </div>`;
    return;
  }

  container.innerHTML = filtered.map((w, idx) => {
    const sim = !w.bought ? simulateWishPurchase(w) : null;
    const priceStr = w.price ? fmtShort(Number(w.price)) : '가격 미입력';
    const priColor = w.bought ? 'var(--green2)' : (WISH_PRIORITY_COLORS[w.priority] || 'var(--text3)');
    const priLabel = w.bought ? '구매 완료' : (WISH_PRIORITY_LABELS[w.priority] || '사고 싶음');
    const dateStr = w.targetDate ? `목표: ${w.targetDate}` : '';

    let impactHtml = '';
    if (sim) {
      const safeStr = sim.safeDate ? `구매 가능일: ${sim.safeDate}` : '';
      const canStr = sim.canAfford ? '지금 구매 가능' : '잔고 부족';
      impactHtml = `
        <div class="wish-impact-row">
          <span class="wish-impact-badge ${sim.canAfford ? 'ok' : 'warn'}">${canStr}</span>
          <span class="wish-impact-text">${sim.impactSummary}</span>
          ${safeStr ? `<span class="wish-impact-date">${safeStr}</span>` : ''}
        </div>`;
    }

    const priBorderColor = w.bought ? 'var(--green2)' :
      (w.priority === 'must' ? 'var(--red2)' : w.priority === 'want' ? 'var(--accent2)' : 'var(--text3)');

    return `
      <div class="wish-card stagger-item ${w.bought ? 'bought' : ''}" data-id="${escapeHtml(w.id)}" data-idx="${idx}" draggable="true"
           style="border-left:3px solid ${priBorderColor};--stagger-idx:${idx}">
        <div class="wish-card-top">
          <!-- 드래그 핸들 -->
          <div class="wish-drag-handle" data-id="${escapeHtml(w.id)}" title="드래그하여 순서 변경">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" opacity="0.4"><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="18" x2="16" y2="18"/></svg>
          </div>
          <!-- 다중선택 체크박스 -->
          ${!w.bought ? `<label class="wish-select-wrap">
            <input type="checkbox" class="wish-checkbox" data-id="${escapeHtml(w.id)}" ${_wishSelectedIds.has(w.id) ? 'checked' : ''}>
          </label>` : ''}
          <div style="flex:1;min-width:0">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px">
              <span class="wish-priority-badge" style="background:${priColor}20;color:${priColor};border-color:${priColor}40">${escapeHtml(priLabel)}</span>
              ${w.category ? `<span style="font-size:11px;color:var(--text3)">${escapeHtml(w.category)}</span>` : ''}
              ${dateStr ? `<span style="font-size:11px;color:var(--text3)">${dateStr}</span>` : ''}
            </div>
            <div class="wish-name">${escapeHtml(w.name)}</div>
            <div class="wish-price">${priceStr}</div>
            ${w.notes ? `<div style="font-size:11px;color:var(--text3);margin-top:3px">${escapeHtml(w.notes)}</div>` : ''}
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end;flex-shrink:0">
            ${w.url ? `<button class="wish-link-btn" data-url="${escapeHtml(w.url)}" title="링크 열기">${icon('link', 13)} 링크</button>` : ''}
            <div style="display:flex;gap:4px">
              ${!w.bought ? `<button class="icon-btn wish-buy-btn" data-id="${escapeHtml(w.id)}" title="구매 완료 처리" style="color:var(--green2)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
              </button>` : `<button class="icon-btn wish-unbuy-btn" data-id="${escapeHtml(w.id)}" title="미구매로 되돌리기" style="color:var(--text3)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 109 9"/><polyline points="3 3 3 12 12 12"/></svg>
              </button>`}
              ${!w.bought ? `<button class="icon-btn wish-to-goal-btn" data-id="${escapeHtml(w.id)}" title="목표로 전환" aria-label="목표로 전환" style="color:var(--accent2)"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg></button>` : ''}
              <button class="icon-btn edit wish-edit-btn" data-id="${escapeHtml(w.id)}" title="수정">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4z"/></svg>
              </button>
              <button class="icon-btn delete wish-del-btn" data-id="${escapeHtml(w.id)}" title="삭제">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
              </button>
            </div>
          </div>
        </div>
        ${impactHtml}
      </div>`;
  }).join('');

  // 다중선택 바 업데이트
  _updateWishSelectBar();
}
