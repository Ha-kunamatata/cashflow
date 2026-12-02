// ════════════════════════════════════════════════════════
// money/home.js — 오늘(홈) 화면
// ════════════════════════════════════════════════════════
import { DAYS_KR } from '../config';
import { getMonthBudget, getMonthActual } from '../budget';
import { computeStreak } from '../streak';
import { today, dateKey, yyyymm, p2, fmtFull, fmtShort, fmtSigned, animateNumber, escapeHtml } from '../utils';
import { state, save } from '../state';
import { buildForecast } from '../forecast';
import { getLedgerDay, getLedgerMonth } from './ledgerData';

// 주간 요약 카드
// ════════════════════════════════════════════════════════
function _getWeekExpense(offsetWeeks) {
  const now = today();
  const dow = now.getDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMon + offsetWeeks * 7);
  monday.setHours(0, 0, 0, 0);
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    if (d > now) break;
    const dk = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    total += (state.ledgerData?.[dk] || [])
      .filter(it => it.type === 'expense')
      .reduce((s, it) => s + it.amount, 0);
  }
  return total;
}






// ════════════════════════════════════════════════════════
// 이번 주 가로 날짜 스트립 (뱅크샐러드 시그니처)
// ════════════════════════════════════════════════════════
function renderWeekStrip() {
  const el = document.getElementById('home-week-strip');
  if (!el) return;
  const now = today();
  const dow = now.getDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const dayNames = ['일', '월', '화', '수', '목', '금', '토'];

  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + diffToMon + i);
    const dk = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    const items = state.ledgerData?.[dk] || [];
    const exp = items.filter(i => i.type === 'expense').reduce((s, i) => s + i.amount, 0);
    const inc = items.filter(i => i.type === 'income').reduce((s, i) => s + i.amount, 0);
    const isToday = dk === dateKey(now);
    const isFuture = d > now;
    days.push({ d, dk, exp, inc, isToday, isFuture, dayName: dayNames[d.getDay()], dowIdx: d.getDay() });
  }

  el.innerHTML = `<div class="week-strip">
    ${days.map(day => {
      const isWeekend = day.dowIdx === 0 || day.dowIdx === 6;
      const hasTx = day.exp > 0 || day.inc > 0;
      return `<div class="week-strip-day ${day.isToday ? 'today' : ''} ${day.isFuture ? 'future' : ''}" data-dk="${day.dk}">
        <div class="week-strip-name" style="color:${isWeekend ? 'var(--accent2)' : ''}">${day.dayName}</div>
        <div class="week-strip-date ${day.isToday ? 'today' : ''}">${day.d.getDate()}</div>
        ${hasTx ? `<div class="week-strip-dots">
          ${day.exp > 0 ? '<span class="week-strip-dot exp"></span>' : ''}
          ${day.inc > 0 ? '<span class="week-strip-dot inc"></span>' : ''}
        </div>` : '<div class="week-strip-dots"></div>'}
        ${day.exp > 0 && !day.isFuture ? `<div class="week-strip-amt">${fmtShort(day.exp)}</div>` : '<div class="week-strip-amt"></div>'}
      </div>`;
    }).join('')}
  </div>`;
}


// ════════════════════════════════════════════════════════
// 홈
// ════════════════════════════════════════════════════════
export function renderHome() {
  const monthBadge = document.getElementById('hero-month-badge');
  if (monthBadge) monthBadge.textContent = `${today().getMonth() + 1}월`;
  const balEl = document.getElementById('balance-display');
  if (!balEl) return;

  animateNumber(balEl, state.balance, (v) => Math.abs(v) >= 10_000_000 ? fmtShort(v) : fmtFull(v));
  balEl.className = 'balance-amount' + (state.balance < state.dangerLine ? ' danger' : '');

  const tb = document.getElementById('topbar-balance');
  const balHidden = localStorage.getItem('balanceHidden') === '1';
  if (tb) {
    if (balHidden) {
      tb.textContent = '●●●';
    } else {
      animateNumber(tb, state.balance, (v) => fmtShort(v));
    }
    tb.className = 'topbar-balance-amount' + (state.balance < state.dangerLine ? ' danger' : '');
  }

  // 잔고 숨김 상태 적용
  if (typeof window._applyBalanceVisibility === 'function') {
    window._applyBalanceVisibility();
  }

  const todayYm = yyyymm(today());

  const monthlyIncome = state.entries
    .filter((e) => e.type === 'income' && e.repeat === '매월')
    .reduce((sum, e) => sum + e.amount, 0);

  const monthlyExpense = state.entries
    .filter((e) => e.type === 'expense' && e.repeat === '매월')
    .reduce((sum, e) => sum + e.amount, 0);

  const monthlyHalbu = state.entries
    .filter(
      (e) =>
        e.type === 'expense' &&
        e.category === '할부' &&
        e.repeat === '매월' &&
        (!e.endMonth || parseInt(e.endMonth, 10) >= todayYm)
    )
    .reduce((sum, e) => sum + e.amount, 0);

  const si = document.getElementById('sum-income');
  if (si) si.textContent = fmtShort(monthlyIncome);

  const se = document.getElementById('sum-expense');
  if (se) se.textContent = fmtShort(monthlyExpense);

  const sh = document.getElementById('sum-halbu');
  if (sh) sh.textContent = fmtShort(monthlyHalbu);

  const monthPrefix = `${today().getFullYear()}-${p2(today().getMonth() + 1)}`;
  const { expense: checkTotal } = getLedgerMonth(today().getFullYear(), today().getMonth());
  const prevMonthDate = new Date(today().getFullYear(), today().getMonth() - 1, 1);
  const { expense: prevCheckTotal } = getLedgerMonth(prevMonthDate.getFullYear(), prevMonthDate.getMonth());

  const sc = document.getElementById('sum-checkcard');
  if (sc) {
    let trendHtml = '';
    if (prevCheckTotal > 0 && checkTotal > 0) {
      const diff = checkTotal - prevCheckTotal;
      const pct = Math.round(Math.abs(diff) / prevCheckTotal * 100);
      if (pct >= 5) {
        trendHtml = diff < 0
          ? ` <span class="trend-arrow trend-down">▼${pct}%</span>`
          : ` <span class="trend-arrow trend-up">▲${pct}%</span>`;
      }
    }
    sc.innerHTML = fmtShort(checkTotal) + trendHtml;
  }

  const net = monthlyIncome - monthlyExpense;
  const netEl = document.getElementById('sum-net');
  if (netEl) {
    netEl.textContent = fmtSigned(net);
    netEl.className = 'summary-item-value ' + (net >= 0 ? 'green' : 'red');
  }

  const insightEl = document.getElementById('balance-insight');
  if (insightEl) {
    insightEl.textContent =
      state.balance < state.dangerLine
        ? '주의가 필요해요. 잔고가 위험 기준선 아래입니다.'
        : net > 0
          ? '좋아요. 월 순현금이 플러스 흐름을 유지하고 있어요.'
          : '고정 지출 비중이 높아요. 지출 구조를 점검해보세요.';
  }

  // ── 이번달 가계부 통계 (잔고 카드 내 3분할) ──────────────
  const heroStatsEl = document.getElementById('hero-month-stats');
  if (heroStatsEl) {
    const { expense: mExp, income: mInc } = getLedgerMonth(today().getFullYear(), today().getMonth());
    const savRate = mInc > 0 ? Math.max(0, Math.round((1 - mExp / mInc) * 100)) : (mExp === 0 ? 0 : -1);
    const savColor = savRate >= 20 ? 'var(--green2)' : savRate >= 0 ? '#fbbf24' : 'var(--red2)';
    heroStatsEl.innerHTML = `
      <div class="hero-stats-row">
        <div class="hero-stat-item">
          <div class="hero-stat-lbl">이번달 수입</div>
          <div class="hero-stat-val" style="color:var(--green2)">+${mInc > 0 ? mInc.toLocaleString('ko-KR') : '0'}</div>
        </div>
        <div class="hero-stat-sep"></div>
        <div class="hero-stat-item">
          <div class="hero-stat-lbl">이번달 지출</div>
          <div class="hero-stat-val" style="color:var(--red2)">-${mExp > 0 ? mExp.toLocaleString('ko-KR') : '0'}</div>
        </div>
        <div class="hero-stat-sep"></div>
        <div class="hero-stat-item">
          <div class="hero-stat-lbl">저축률</div>
          <div class="hero-stat-val" style="color:${savColor}">${savRate >= 0 ? savRate + '%' : '-'}</div>
        </div>
      </div>`;
  }

  // ── 정보 칩 (월급 D-Day, 할부 종료 임박, 예산 여유) ──────
  const chipsEl = document.getElementById('home-chips');
  if (chipsEl) {
    const salaryEntry = state.entries.find(
      (e) => e.type === 'income' && e.category === '월급' && e.repeat === '매월' && e.day,
    );
    let chips = '';
    if (salaryEntry) {
      const t = today();
      let next = new Date(t.getFullYear(), t.getMonth(), salaryEntry.day);
      if (next <= t) next = new Date(t.getFullYear(), t.getMonth() + 1, salaryEntry.day);
      const diff = Math.round((next - t) / 86400000);
      chips += `<span class="info-chip ${diff === 0 ? 'success' : ''}" data-chip="salary" style="cursor:pointer">💰 ${diff === 0 ? '오늘 월급날!' : `월급까지 D-${diff}`}</span>`;
    }
    const nextYm = yyyymm(new Date(today().getFullYear(), today().getMonth() + 1, 1));
    const endingHalbu = state.entries.filter(
      (e) =>
        e.type === 'expense' &&
        e.category === '할부' &&
        e.endMonth &&
        (parseInt(e.endMonth, 10) === todayYm || parseInt(e.endMonth, 10) === nextYm),
    );
    if (endingHalbu.length > 0) {
      chips += `<span class="info-chip success" data-chip="halbu" style="cursor:pointer">✅ 할부 ${endingHalbu.length}건 종료 임박</span>`;
    }
    if (monthlyIncome > 0) {
      const remaining = monthlyIncome - monthlyExpense - checkTotal;
      chips += `<span class="info-chip ${remaining < 0 ? 'warning' : ''}" data-chip="space" style="cursor:pointer">📊 여유 ${remaining >= 0 ? fmtShort(remaining) : '-' + fmtShort(-remaining)}</span>`;
    }
    // 연속 기록 칩 자리는 유지 (renderStreak가 채움)
    chipsEl.innerHTML = '<span class="streak-chip" id="streak-chip-home" style="display:none"></span>' + chips;
    chipsEl.style.display = chips ? 'flex' : 'none';
  }

  // ── 요약카드 서브라벨 ──────────────────────────────────
  const incomeCount = state.entries.filter((e) => e.type === 'income' && e.repeat === '매월').length;
  const siSub = document.getElementById('sum-income-sub');
  if (siSub) siSub.textContent = `${incomeCount}개 항목`;

  const expPct = monthlyIncome > 0 ? Math.round((monthlyExpense / monthlyIncome) * 100) : 0;
  const seSub = document.getElementById('sum-expense-sub');
  if (seSub) seSub.textContent = `수입의 ${expPct}%`;

  const halbuCount = state.entries.filter(
    (e) =>
      e.type === 'expense' &&
      e.category === '할부' &&
      e.repeat === '매월' &&
      (!e.endMonth || parseInt(e.endMonth, 10) >= todayYm),
  ).length;
  const shSub = document.getElementById('sum-halbu-sub');
  if (shSub) shSub.textContent = `${halbuCount}건 진행중`;

  const netSub = document.getElementById('sum-net-sub');
  if (netSub) netSub.textContent = net >= 0 ? '✓ 흑자 유지' : '⚠ 지출 초과';

  const checkDays = Object.keys(state.ledgerData || {}).filter(dk => dk.startsWith(monthPrefix) && (state.ledgerData[dk] || []).length > 0).length;
  const scSub = document.getElementById('sum-checkcard-sub');
  if (scSub) scSub.textContent = `${checkDays}일 기록`;

  // 오늘 지출 chip 추가
  const todayKey  = dateKey(today());
  const { expense: todayExp, income: todayInc } = getLedgerDay(todayKey);
  if (todayExp > 0 || todayInc > 0) {
    const todayChip = `<span class="info-chip" data-chip="today" style="cursor:pointer">💸 오늘 ${todayExp > 0 ? fmtShort(todayExp) + ' 지출' : '무지출'}${todayInc > 0 ? (todayExp > 0 ? ' / ' : '') + fmtShort(todayInc) + ' 수입' : ''}</span>`;
    if (chipsEl) chipsEl.innerHTML = todayChip + (chipsEl.innerHTML || '');
  }

  const fillEl = document.getElementById('checkcard-budget-fill');
  if (fillEl && monthlyIncome > 0) {
    const spendable = Math.max(monthlyIncome - monthlyExpense, 1);
    const pct = Math.min(100, Math.round((checkTotal / spendable) * 100));
    fillEl.style.width = `${pct}%`;
    fillEl.style.background = pct >= 100 ? 'var(--red2)' : pct >= 80 ? 'var(--orange)' : 'var(--green2)';
  }

  renderWeekStrip();
  renderHomeBudgetBars();
  _renderMonthlyRecap();

  // ── 하우스 레벨 & 스트릭 ───────────────────────────────
  renderStreak();

  const fc = buildForecast(365);
  const firstDanger = fc.find((f) => f.balance < state.dangerLine);

  const warningEl = document.getElementById('balance-warning');
  if (warningEl) {
    warningEl.style.display = firstDanger ? 'flex' : 'none';
    const warningText = document.getElementById('balance-warning-text');
    if (warningText && firstDanger) {
      warningText.textContent = `${firstDanger.date.getMonth() + 1}/${firstDanger.date.getDate()} 이후 잔고 위험 예상`;
    }
  }

  const dangerDays = fc.filter(
    (f) => f.balance < state.dangerLine && (f.income > 0 || f.expense > 0)
  );

  const alertEl = document.getElementById('alert-banner');
  if (alertEl) {
    if (dangerDays.length > 0) {
      alertEl.style.display = 'block';
      const list = dangerDays
        .slice(0, 3)
        .map((d) => `${d.date.getMonth() + 1}/${d.date.getDate()}(${fmtShort(d.balance)})`)
        .join(', ');

      alertEl.innerHTML = `🚨 앞으로 365일 중 <strong>${dangerDays.length}번</strong> 잔고 부족 예상 — ${list}${dangerDays.length > 3 ? ` 외 ${dangerDays.length - 3}건` : ''}`;
    } else {
      alertEl.style.display = 'none';
    }
  }

  // ── 최근 거래 (홈 탭) ──────────────────────────────────
  const recentEl = document.getElementById('home-recent-tx');
  if (recentEl && state.ledgerData) {
    const RECENT_ICONS = {
      '식비':'🍽️','카페':'☕','교통':'🚇','쇼핑':'🛍️','엔터':'🎬','병원':'🏥',
      '편의점':'🏪','배달':'📦','술':'🍺','미용':'✂️','운동':'💪','통신':'📱',
      '주거':'🏠','교육':'📚','여행':'✈️','문화':'🎭','구독':'📺',
    };
    const allItems = [];
    for (const [dk, items] of Object.entries(state.ledgerData)) {
      for (const item of items) {
        allItems.push({ ...item, _dk: dk });
      }
    }
    allItems.sort((a, b) => b._dk.localeCompare(a._dk));
    const recent = allItems.slice(0, 5);
    if (!recent.length) {
      recentEl.style.display = 'none';
    } else {
      recentEl.style.display = '';
      const rows = recent.map((item, i) => {
        const icon = RECENT_ICONS[item.category] || (item.type === 'income' ? '💰' : '💳');
        const label = item.memo || item.category || '기타';
        const dateStr = item._dk.slice(5).replace('-', '/');
        const quickData = JSON.stringify({ type: item.type, category: item.category, amount: item.amount, memo: item.memo || '' });
        return `<div class="recent-tx-row stagger-item" style="${i > 0 ? 'border-top:1px solid var(--border);' : ''}--stagger-idx:${i}">
          <span class="recent-tx-icon">${icon}</span>
          <div class="recent-tx-info">
            <div class="recent-tx-name">${escapeHtml(label)}</div>
            <div class="recent-tx-meta">${dateStr} · ${escapeHtml(item.category || '')}</div>
          </div>
          <div class="recent-tx-amount ${item.type === 'income' ? 'green' : 'red'}">${item.type === 'income' ? '+' : '-'}${fmtShort(item.amount)}</div>
          <button class="btn-quick-add" data-item='${quickData.replace(/'/g, "&#39;")}' title="오늘 똑같이 추가" style="flex-shrink:0;margin-left:8px;width:28px;height:28px;border-radius:8px;border:1px solid rgba(96,165,250,0.25);background:rgba(59,130,246,0.10);color:#60a5fa;font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center;line-height:1">+</button>
        </div>`;
      }).join('');
      recentEl.innerHTML = `
        <div class="home-section-hdr" style="cursor:pointer" data-action="ledger">최근 지출 <span style="color:var(--text3);font-size:10px;font-weight:400">가계부 →</span></div>
        <div class="card" style="padding:0;overflow:hidden">${rows}</div>`;
    }
  }

  const upcoming = fc.slice(0, 30).filter((f) => f.income > 0 || f.expense > 0);
  const ul = document.getElementById('upcoming-list');
  if (!ul) return;

  if (!upcoming.length) {
    ul.innerHTML = '<div class="empty-state">앞 30일 이벤트 없음</div>';
    return;
  }

  ul.innerHTML = upcoming
    .map((f, i) => {
      const isDanger = f.balance < state.dangerLine;
      const dow = f.date.getDay();
      const dayColor =
        dow === 0
          ? 'color:var(--red2)'
          : dow === 6
            ? 'color:var(--accent2)'
            : 'color:var(--text3)';

      return `
        <div class="event-row stagger-item" data-forecast-idx="${i}" style="--stagger-idx:${Math.min(i,8)}">
          <div class="event-left">
            <span class="event-date">${f.date.getMonth() + 1}/${p2(f.date.getDate())}</span>
            <span class="event-day" style="${dayColor}">${DAYS_KR[dow]}</span>
            <div class="event-tags">
              ${f.events
                .slice(0, 2)
                .map((ev) => `<span class="event-tag">${escapeHtml(ev.name)}</span>`)
                .join('')}
              ${f.events.length > 2 ? `<span class="event-tag">+${f.events.length - 2}</span>` : ''}
            </div>
          </div>
          <div class="event-right">
            ${f.income > 0 ? `<div class="event-delta money-strong" style="color:var(--green2)">${fmtSigned(f.income)}</div>` : ''}
            ${f.expense > 0 ? `<div class="event-delta money-strong" style="color:var(--red2)">${fmtSigned(-f.expense)}</div>` : ''}
            <div class="event-bal" style="color:${isDanger ? 'var(--orange)' : 'var(--text3)'}">→ ${fmtShort(f.balance)}</div>
          </div>
        </div>
      `;
    })
    .join('');
}



// ════════════════════════════════════════════════════════
// 월별 결산 카드 (새 달 첫 접속 시)
// ════════════════════════════════════════════════════════
function _renderMonthlyRecap() {
  const el = document.getElementById('home-monthly-recap');
  if (!el) return;
  const now = today();
  const currentYm = now.getFullYear() * 100 + (now.getMonth() + 1);
  const lastSeen = state.lastSeenMonth || 0;
  // 첫 사용: 기준 달만 기록하고 결산은 다음 달부터
  if (lastSeen === 0) {
    state.lastSeenMonth = currentYm;
    save();
    el.style.display = 'none';
    return;
  }
  // 이번 달에 이미 결산을 확인했으면 숨김
  if (lastSeen >= currentYm) { el.style.display = 'none'; return; }
  // 결산 대상은 항상 직전 달 (마지막 접속 달이 아님)
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevY = prevDate.getFullYear();
  const prevM = prevDate.getMonth();
  const { expense, income, catTotals } = getLedgerMonth(prevY, prevM);
  const savRate = income > 0 ? Math.max(0, Math.round(((income - expense) / income) * 100)) : 0;
  const topCat = Object.entries(catTotals).sort((a, b) => b[1] - a[1])[0];
  const markSeen = () => { state.lastSeenMonth = currentYm; save(); };

  if (expense === 0 && income === 0) { markSeen(); el.style.display = 'none'; return; }

  el.style.display = '';
  el.innerHTML = `
    <div style="background:linear-gradient(135deg,rgba(99,102,241,0.14),rgba(139,92,246,0.10));border:1px solid rgba(129,140,248,0.25);border-radius:16px;padding:14px;position:relative">
      <button id="btn-close-recap" style="position:absolute;top:8px;right:10px;background:none;border:none;color:var(--text3);font-size:16px;cursor:pointer;padding:4px">✕</button>
      <div style="font-size:10px;font-weight:700;color:#a78bfa;letter-spacing:0.5px;margin-bottom:10px">${prevM + 1}월 결산</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px">
        <div><div style="font-size:9px;color:var(--text3);margin-bottom:2px">수입</div><div style="font-size:15px;font-weight:900;color:var(--green2);font-family:var(--mono)">${fmtShort(income)}</div></div>
        <div><div style="font-size:9px;color:var(--text3);margin-bottom:2px">지출</div><div style="font-size:15px;font-weight:900;color:var(--red2);font-family:var(--mono)">${fmtShort(expense)}</div></div>
        <div><div style="font-size:9px;color:var(--text3);margin-bottom:2px">저축률</div><div style="font-size:15px;font-weight:900;color:${savRate >= 20 ? 'var(--green2)' : 'var(--orange)'};font-family:var(--mono)">${savRate}%</div></div>
      </div>
      ${topCat ? `<div style="font-size:11px;color:var(--text2)">가장 많이 쓴 항목: <strong style="color:var(--text)">${escapeHtml(topCat[0])}</strong> (${fmtShort(topCat[1])})</div>` : ''}
    </div>`;
  document.getElementById('btn-close-recap')?.addEventListener('click', () => {
    markSeen();
    el.style.display = 'none';
  });
}



// 스트릭 칩
// ════════════════════════════════════════════════════════
export function renderStreak() {
  const el = document.getElementById('streak-chip-home');
  if (!el) return;

  const { count, hasToday } = computeStreak(state.ledgerData);
  if (count === 0) {
    el.style.display = 'none';
    return;
  }

  el.style.display = 'inline-flex';
  el.innerHTML = `🔥 ${count}일 연속 기록 중${hasToday ? ' ✓' : ''}`;
  const chipsRow = document.getElementById('home-chips');
  if (chipsRow) chipsRow.style.display = 'flex';
}

// ════════════════════════════════════════════════════════
// 홈 예산 진행 바 위젯
// ════════════════════════════════════════════════════════
export function renderHomeBudgetBars() {
  const el = document.getElementById('home-budget-widget');
  if (!el) return;

  const now = today();
  const budget = getMonthBudget(state.budgets || {}, now.getFullYear(), now.getMonth());
  const actual = getMonthActual(state.ledgerData, now.getFullYear(), now.getMonth());

  const cats = Object.keys(budget).filter(c => budget[c] > 0);
  if (!cats.length) {
    el.innerHTML = `
      <div class="card" style="padding:16px;text-align:center;cursor:pointer" id="home-budget-widget-card">
        <div style="font-size:28px;margin-bottom:8px">💰</div>
        <div style="font-size:12px;font-weight:700;color:var(--text);margin-bottom:4px">예산이 설정되지 않았어요</div>
        <div style="font-size:11px;color:var(--text3);line-height:1.5">예산을 설정하면 카테고리별<br>지출 현황을 한눈에 볼 수 있어요</div>
        <div style="margin-top:10px;font-size:11px;color:var(--accent2);font-weight:700">예산 설정하러 가기 →</div>
      </div>`;
    document.getElementById('home-budget-widget-card')?.addEventListener('click', () => {
      document.querySelector('.nav-btn[data-page="ledger"]')?.click();
      setTimeout(() => document.querySelector('.ledger-sub-tab[data-tab="budget"]')?.click(), 200);
    });
    return;
  }

  const totalBgt = cats.reduce((s, c) => s + budget[c], 0);
  const totalAct = cats.reduce((s, c) => s + (actual[c] || 0), 0);
  const totalPct = totalBgt > 0 ? Math.min(150, Math.round((totalAct / totalBgt) * 100)) : 0;
  const totalColor = totalPct >= 100 ? 'var(--red2)' : totalPct >= 80 ? 'var(--orange)' : 'var(--green2)';

  const topCats = [...cats].sort((a, b) => (budget[b] || 0) - (budget[a] || 0)).slice(0, 4);

  const rows = topCats.map(cat => {
    const bgt = budget[cat] || 0;
    const act = actual[cat] || 0;
    const pct = bgt > 0 ? Math.min(100, Math.round((act / bgt) * 100)) : 0;
    const color = pct >= 100 ? 'var(--red2)' : pct >= 80 ? 'var(--orange)' : 'var(--accent2)';
    return `
      <div style="margin-bottom:9px">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px">
          <span style="font-size:11px;color:var(--text2);font-weight:600">${escapeHtml(cat)}</span>
          <span style="font-size:10px;font-family:var(--mono);font-weight:700;color:${color}">${fmtShort(act)}<span style="color:var(--text3);font-weight:400"> / ${fmtShort(bgt)}</span></span>
        </div>
        <div style="height:5px;background:var(--bg4);border-radius:6px;overflow:hidden">
          <div style="height:100%;width:${pct}%;background:${color};border-radius:6px;transition:width 0.5s ease"></div>
        </div>
      </div>`;
  }).join('');

  el.innerHTML = `
    <div class="card" style="padding:14px 16px;cursor:pointer" id="home-budget-widget-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div style="font-size:12px;font-weight:800;color:var(--text)">이달 예산</div>
        <div style="display:flex;align-items:center;gap:6px">
          <div style="height:5px;width:52px;background:var(--bg4);border-radius:6px;overflow:hidden">
            <div style="height:100%;width:${Math.min(100, totalPct)}%;background:${totalColor};border-radius:6px"></div>
          </div>
          <span style="font-size:11px;font-weight:700;color:${totalColor}">${totalPct}%</span>
        </div>
      </div>
      ${rows}
    </div>`;

  document.getElementById('home-budget-widget-card')?.addEventListener('click', () => {
    document.querySelector('.nav-btn[data-page="ledger"]')?.click();
    setTimeout(() => document.querySelector('.ledger-sub-tab[data-tab="budget"]')?.click(), 200);
  });
}



function _roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function _fmtCanvas(n) {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}억`;
  if (n >= 10_000) return `${Math.round(n / 10_000)}만`;
  return n.toLocaleString('ko-KR') + '원';
}
