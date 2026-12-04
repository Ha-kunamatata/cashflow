// ════════════════════════════════════════════════════════
// money/home.js — 오늘(홈) 화면
// ════════════════════════════════════════════════════════
import { settledThisMonth, nextDue } from '../fixedSync';
import { fixedTips } from './fixedReview';
import { icon, catIcon } from './icons';
import { DAYS_KR } from '../config';
import { getMonthBudget, getMonthActual } from '../budget';
import { computeStreak } from '../streak';
import { today, dateKey, yyyymm, p2, fmtFull, fmtShort, fmtSigned, animateNumber, escapeHtml } from '../utils';
import { state, save } from '../state';
import { buildForecast } from '../forecast';
import { upcomingCardBills, ddayText } from '../cardBills';
import { upcomingLoanPayments } from '../loans';
import { onboardSteps, onboardActive, sawForecast } from '../onboard';
import { getCashOutlook, outlookHeadline } from './forecast';
import { isBalanceHidden, applyBalanceVisibility } from '../balanceMask';
import { paceAlerts, unusualPayments } from '../insights';
import { fixedMatcher } from '../spendModel';
import { yearReviewBanner } from './yearReview';
import { renderHomeReviewEntry } from './review';
import { getLedgerDay, getLedgerMonth, getMonthCashflow } from './ledgerData';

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
/** 아직 아무것도 넣지 않은 처음 상태 (잔고 0, 고정 항목, 가계부 없음): 경고 대신 안내 */
function _isFreshStart() {
  return !state.balance && !(state.entries || []).length && !Object.keys(state.ledgerData || {}).length;
}

export function renderHome() {
  const yrEl = document.getElementById('home-yr-banner');
  if (yrEl) { try { yrEl.innerHTML = yearReviewBanner('home'); } catch { yrEl.innerHTML = ''; } }
  const monthBadge = document.getElementById('hero-month-badge');
  if (monthBadge) monthBadge.textContent = `${today().getMonth() + 1}월`;
  const balEl = document.getElementById('balance-display');
  if (!balEl) return;

  animateNumber(balEl, state.balance, (v) => Math.abs(v) >= 10_000_000 ? fmtShort(v) : fmtFull(v));
  balEl.className = 'balance-amount' + (state.balance < state.dangerLine && !_isFreshStart() ? ' danger' : '');

  const tb = document.getElementById('topbar-balance');
  const balHidden = isBalanceHidden();
  if (tb) {
    if (balHidden) {
      tb.textContent = '●●●';
    } else {
      animateNumber(tb, state.balance, (v) => fmtShort(v));
    }
    tb.className = 'topbar-balance-amount' + (state.balance < state.dangerLine ? ' danger' : '');
  }

  // 잔고 숨김 상태 적용
  applyBalanceVisibility();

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
      _isFreshStart()
        ? '잔고 수정을 눌러 지금 통장 잔고를 넣으면 앞으로의 흐름을 계산해 드려요.'
        : state.balance < state.dangerLine
        ? '주의가 필요해요. 잔고가 위험 기준선 아래예요.'
        : net > 0
          ? '좋아요. 매달 남는 돈이 플러스를 유지하고 있어요.'
          : '고정 지출 비중이 높아요. 지출 구조를 점검해보세요.';
  }

  // ── 이번달 가계부 통계 (잔고 카드 내 3분할) ──────────────
  const heroStatsEl = document.getElementById('hero-month-stats');
  if (heroStatsEl) {
    const cf = getMonthCashflow(today().getFullYear(), today().getMonth());
    const mInc = cf.income, mExp = cf.expense;
    heroStatsEl.innerHTML = `
      <div class="hero-stats-row">
        <div class="hero-stat-item">
          <div class="hero-stat-lbl">이번 달 수입</div>
          <div class="hero-stat-val pos">${fmtShort(mInc)}</div>
        </div>
        <div class="hero-stat-sep"></div>
        <div class="hero-stat-item">
          <div class="hero-stat-lbl">이번 달 지출</div>
          <div class="hero-stat-val">${fmtShort(mExp)}</div>
        </div>
        <div class="hero-stat-sep"></div>
        <div class="hero-stat-item">
          <div class="hero-stat-lbl">저축률</div>
          <div class="hero-stat-val">${cf.savingsRate === null ? '—' : cf.savingsRate + '%'}</div>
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
      // 이번 달 월급이 벌써 들어왔으면 다음 달을, 31일 월급은 짧은 달엔 말일을 센다
      const settled = settledThisMonth(state.ledgerData || {}, state.entries, t).has(salaryEntry.id);
      const next = nextDue(salaryEntry, t, settled);
      const diff = Math.round((next - t) / 86400000);
      chips += `<span class="info-chip ${diff === 0 ? 'success' : ''}" data-chip="salary" style="cursor:pointer">${icon('calendar', 15)} ${diff === 0 ? '오늘 월급날!' : `월급까지 D-${diff}`}</span>`;
    }
    // 고정 항목이 실제 기록과 어긋나면 알려 준다 (바뀐 월급 등)
    const { fix, fresh } = fixedTips();
    const nFix = fix.length + fresh.length;
    if (nFix) {
      const salaryUpd = fix.find((t) => t.kind === 'update' && t.type === 'income');
      chips += `<span class="info-chip warning" data-chip="fixed" style="cursor:pointer">${icon('swap', 15)} ${salaryUpd ? `${escapeHtml(salaryUpd.name)} ${salaryUpd.from.amount !== salaryUpd.to.amount ? '금액이' : '입금일이'} 바뀌었어요` : `고정 항목 점검 ${nFix}건`}</span>`;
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
      chips += `<span class="info-chip success" data-chip="halbu" style="cursor:pointer">${icon('check', 15)} 할부 ${endingHalbu.length}건 종료 임박</span>`;
    }
    if (monthlyIncome > 0) {
      const remaining = monthlyIncome - monthlyExpense - checkTotal;
      chips += `<span class="info-chip ${remaining < 0 ? 'warning' : ''}" data-chip="space" style="cursor:pointer">${icon('wallet', 15)} 여유 ${remaining >= 0 ? fmtShort(remaining) : '-' + fmtShort(-remaining)}</span>`;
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
  if (netSub) netSub.textContent = net >= 0 ? '흑자 유지' : '지출 초과';

  const checkDays = Object.keys(state.ledgerData || {}).filter(dk => dk.startsWith(monthPrefix) && (state.ledgerData[dk] || []).length > 0).length;
  const scSub = document.getElementById('sum-checkcard-sub');
  if (scSub) scSub.textContent = `${checkDays}일 기록`;

  // 오늘 지출 chip 추가
  const todayKey  = dateKey(today());
  const { expense: todayExp, income: todayInc } = getLedgerDay(todayKey);
  if (todayExp > 0 || todayInc > 0) {
    const todayChip = `<span class="info-chip" data-chip="today" style="cursor:pointer">${icon('coin', 15)} 오늘 ${todayExp > 0 ? fmtShort(todayExp) + ' 지출' : '무지출'}${todayInc > 0 ? (todayExp > 0 ? ' / ' : '') + fmtShort(todayInc) + ' 수입' : ''}</span>`;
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
  try { renderHomeReviewEntry(); } catch { /* 결산 카드는 없어도 홈은 그린다 */ }

  // ── 하우스 레벨 & 스트릭 ───────────────────────────────
  renderStreak();

  const fc = buildForecast(365);
  _renderCardBillChip(fc);
  _renderLoanChip();
  const hasPlan = (state.entries || []).length > 0 && !_isFreshStart();
  const o = hasPlan ? getCashOutlook() : null;

  const warningEl = document.getElementById('balance-warning');
  if (warningEl) {
    const show = o && o.level !== 'ok';
    warningEl.style.display = show ? 'flex' : 'none';
    const warningText = document.getElementById('balance-warning-text');
    if (warningText && show) {
      const d = (o.firstBelow || o.low).date;
      warningText.textContent = `${d.getMonth() + 1}/${d.getDate()}쯤 잔고가 빠듯해져요`;
    }
  }

  // 잔고 진단 한 줄: 위험도, 최저점, 월급날까지 하루 써도 되는 돈
  const alertEl = document.getElementById('alert-banner');
  if (alertEl) {
    if (o) {
      const hl = outlookHeadline(o);
      const until = o.nextIncome ? `${escapeHtml(o.nextIncome.name)}까지` : '30일 동안';
      const safe = o.safeDaily != null ? `<span class="hoc-safe">${until} 하루 <b>${o.safeDaily === 0 ? '0원' : fmtShort(o.safeDaily)}</b></span>` : '';
      alertEl.className = `home-outlook lv-${o.level}`;
      alertEl.setAttribute('role', 'button');
      alertEl.setAttribute('tabindex', '0');
      alertEl.dataset.nav = 'forecast';
      alertEl.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alertEl.click(); } };
      alertEl.style.display = '';
      alertEl.innerHTML = `
        <span class="hoc-ic">${icon(o.level === 'ok' ? 'shield' : 'alert', 18)}</span>
        <span class="hoc-txt"><b>${hl.title}</b><small>${hl.sub}</small>${safe}</span>
        <span class="hoc-chev">${icon('chev', 16)}</span>`;
    } else {
      alertEl.style.display = 'none';
    }
  }

  // ── 최근 거래 (홈 탭) ──────────────────────────────────
  const recentEl = document.getElementById('home-recent-tx');
  if (recentEl && state.ledgerData) {
    const allItems = [];
    for (const [dk, items] of Object.entries(state.ledgerData)) {
      for (const item of items) {
        allItems.push({ ...item, _dk: dk });
      }
    }
    allItems.sort((a, b) => b._dk.localeCompare(a._dk));
    const recent = allItems.slice(0, 5);
    const onboarding = _renderOnboard();
    if (!recent.length && onboarding) {
      // 시작하기 카드에 같은 버튼이 있으니 비워 둔다
      recentEl.style.display = 'none';
      recentEl.innerHTML = '';
    } else if (!recent.length) {
      // 처음 쓰는 사람: 은행 내역을 불러오면 바로 채워진다
      recentEl.style.display = '';
      recentEl.innerHTML = `
        <div class="home-start card">
          <div class="home-start-ic">${icon('upload', 22)}</div>
          <b>은행 내역으로 바로 시작해요</b>
          <p>거래내역 파일이나 결제 문자를 넣으면 가계부, 고정 지출, 잔고까지 알아서 채워 드려요.</p>
          <div class="home-start-btns">
            <button type="button" class="home-start-primary" data-home-act="import">파일 불러오기</button>
            <button type="button" class="home-start-ghost" data-home-act="paste">문자 붙여넣기</button>
          </div>
        </div>`;
    } else {
      recentEl.style.display = '';
      const rows = recent.map((item, i) => {
        const label = item.memo || item.category || '기타';
        const dateStr = _relDay(item._dk);
        return `<div class="recent-tx-row stagger-item" style="${i > 0 ? 'border-top:1px solid var(--border);' : ''}--stagger-idx:${i}">
          ${catIcon(item.category, item.memo, item.type)}
          <div class="recent-tx-info">
            <div class="recent-tx-name">${escapeHtml(label)}</div>
            <div class="recent-tx-meta">${dateStr}<span class="meta-gap"></span>${escapeHtml((item.category || '').split('/')[0])}</div>
          </div>
          <div class="recent-tx-amount ${item.type === 'income' ? 'green' : 'red'}">${item.type === 'income' ? '+' : '-'}${fmtFull(item.amount)}</div>
        </div>`;
      }).join('');
      recentEl.innerHTML = `
        <div class="home-section-hdr sec-link" data-action="ledger" data-home-act="ledger">최근 지출 <span class="sec-more">가계부 ${icon('chev', 14)}</span></div>
        <div class="card" style="padding:0;overflow:hidden">${rows}</div>`;
    }
  }

  // 생활비 추정만 있는 날은 빼고, 실제로 잡힌 입출금이 있는 날만
  const upcoming = fc.slice(0, 30).filter((f) => f.events.length > 0);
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
            <span class="event-date">${f.date.getMonth() + 1}월 ${f.date.getDate()}일</span>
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
            ${f.expense - (f.est || 0) > 0 ? `<div class="event-delta money-strong" style="color:var(--red2)">${fmtSigned(-(f.expense - (f.est || 0)))}</div>` : ''}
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
  const pcf = getMonthCashflow(prevY, prevM);
  const { expense, income, catTotals } = pcf;
  const savRate = pcf.savingsRate === null ? 0 : pcf.savingsRate;
  const topCat = Object.entries(catTotals).sort((a, b) => b[1] - a[1])[0];
  const markSeen = () => { state.lastSeenMonth = currentYm; save(); };

  if (expense === 0 && income === 0) { markSeen(); el.style.display = 'none'; return; }

  el.style.display = '';
  el.innerHTML = `
    <div class="card recap-card">
      <div class="recap-head"><b>${prevM + 1}월 결산</b><button id="btn-close-recap" class="icon-close" aria-label="닫기">${icon('close', 16)}</button></div>
      <div class="recap-grid">
        <div><span>수입</span><b class="pos">${fmtShort(income)}</b></div>
        <div><span>지출</span><b>${fmtShort(expense)}</b></div>
        <div><span>저축률</span><b>${savRate}%</b></div>
      </div>
      ${topCat ? `<p class="recap-note">가장 많이 쓴 곳은 <b>${escapeHtml(topCat[0])}</b>, ${fmtShort(topCat[1])}이에요</p>` : ''}
      <button type="button" class="recap-share" id="btn-share-recap">${icon('chart', 16)}결산 자세히 보기</button>
    </div>`;
  document.getElementById('btn-share-recap')?.addEventListener('click', () => {
    void import('./review').then((m) => m.openReview({ kind: 'month', year: prevY, month: prevM }));
  });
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
  el.innerHTML = `${icon('flame', 15)} ${count}일 연속 기록${hasToday ? '' : ' 중'}`;
  const chipsRow = document.getElementById('home-chips');
  if (chipsRow) chipsRow.style.display = 'flex';
}

// 다른 화면에서 단계를 마치고 홈으로 돌아오면 체크리스트만 다시 그린다
document.addEventListener('onboard:refresh', () => _renderOnboard());

// 처음 쓰는 사람에게만: 남은 단계를 하나씩 안내한다. 다 하면 사라진다. 보이면 true.
function _renderOnboard() {
  const el = document.getElementById('home-onboard');
  if (!el) return false;
  const off = () => { el.style.display = 'none'; el.innerHTML = ''; return false; };
  if (!onboardActive()) return off();
  const steps = onboardSteps({
    hasLedger: Object.keys(state.ledgerData || {}).length > 0,
    balanceSet: !!state.balance,
    hasEntries: (state.entries || []).length > 0,
    sawForecast: sawForecast(),
    notif: 'Notification' in window ? Notification.permission : 'unsupported',
  });
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return off();
  const next = steps.find((s) => !s.done);
  const act = {
    import: `<div class="ob-btns"><button type="button" class="home-start-primary" data-ob="import">파일 불러오기</button><button type="button" class="home-start-ghost" data-ob="paste">문자 붙여넣기</button></div>`,
    balance: `<div class="ob-btns"><button type="button" class="home-start-primary" data-ob="balance">잔고 넣기</button></div>`,
    fixed: `<div class="ob-btns"><button type="button" class="home-start-primary" data-ob="fixed">고정 항목 보기</button></div>`,
    forecast: `<div class="ob-btns"><button type="button" class="home-start-primary" data-ob="forecast">1년 흐름 보기</button></div>`,
    notify: `<div class="ob-btns"><button type="button" class="home-start-primary" data-ob="notify">알림 켜기</button></div>`,
  };
  el.style.display = '';
  el.innerHTML = `
    <div class="card ob-card">
      <div class="ob-head">
        <div><b>잘살자 시작하기</b><span>${done}/${steps.length} 완료</span></div>
        <button type="button" class="ob-close" data-ob="dismiss" aria-label="시작하기 안내 닫기">${icon('close', 18)}</button>
      </div>
      <div class="ob-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}"><i style="width:${(done / steps.length) * 100}%"></i></div>
      <ol class="ob-steps">${steps.map((s) => `
        <li class="${s.done ? 'done' : s === next ? 'now' : ''}">
          <span class="ob-dot">${s.done ? icon('check', 13, 2.6) : ''}</span>
          <div class="ob-txt"><b>${s.title}</b>${s === next ? `<small>${s.sub}</small>${act[s.id]}` : ''}</div>
        </li>`).join('')}
      </ol>
    </div>`;
  return true;
}

// 카드 결제가 3일 안에 있으면 칩으로 알려 준다. 그날 잔고가 모자라면 경고색.
function _renderCardBillChip(fc) {
  const chipsEl = document.getElementById('home-chips');
  if (!chipsEl) return;
  chipsEl.querySelector('[data-chip="card"]')?.remove();
  const bills = upcomingCardBills(fc, 3);
  if (!bills.length) return;
  const first = bills[0];
  const sameDay = bills.filter((b) => b.daysUntil === first.daysUntil);
  const total = sameDay.reduce((s, b) => s + b.amt, 0);
  const short = first.balanceAfter < 0 || (state.dangerLine > 0 && first.balanceAfter < state.dangerLine);
  const who = sameDay.length > 1 ? `카드 ${sameDay.length}장` : escapeHtml(first.name);
  const amt = `${sameDay.some((b) => b.estimate) ? '약 ' : ''}${fmtShort(total)}`;
  const chip = document.createElement('span');
  chip.className = `info-chip${short ? ' warning' : ''}`;
  chip.dataset.chip = 'card';
  chip.style.cursor = 'pointer';
  chip.innerHTML = `${icon('card', 15)} ${ddayText(first.daysUntil)} ${who} ${amt}`;
  const streak = chipsEl.querySelector('#streak-chip-home');
  streak ? streak.after(chip) : chipsEl.prepend(chip);
  chipsEl.style.display = 'flex';
}

// 대출 상환이 3일 안에 있으면 칩으로 알려 준다. 누르면 대출 화면으로 간다.
function _renderLoanChip() {
  const chipsEl = document.getElementById('home-chips');
  if (!chipsEl) return;
  chipsEl.querySelector('[data-chip="loan"]')?.remove();
  let ups = [];
  try { ups = upcomingLoanPayments(state.loans, state.ledgerData, today(), 3); } catch { ups = []; }
  if (!ups.length) return;
  const first = ups[0];
  const sameDay = ups.filter((u) => u.dk === first.dk);
  const total = sameDay.reduce((s, u) => s + u.payment, 0);
  const who = sameDay.length > 1 ? `대출 ${sameDay.length}건` : `${escapeHtml(first.name)} 상환`;
  const chip = document.createElement('span');
  chip.className = 'info-chip';
  chip.dataset.chip = 'loan';
  chip.style.cursor = 'pointer';
  chip.innerHTML = `${icon('bank', 15)} ${ddayText(first.daysUntil)} ${who} ${fmtShort(total)}`;
  const after = chipsEl.querySelector('[data-chip="card"]') || chipsEl.querySelector('#streak-chip-home');
  after ? after.after(chip) : chipsEl.prepend(chip);
  chipsEl.style.display = 'flex';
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
  const pace = _paceHtml(now) + _unusualHtml(now);
  if (!cats.length) {
    el.innerHTML = pace + `
      <button type="button" class="card empty-cta" id="home-budget-widget-card">
        <span class="cat-ic k1">${icon('target', 20)}</span>
        <span class="empty-cta-txt"><b>이번 달 예산 정하기</b><span>카테고리별로 얼마 썼는지 한눈에 볼 수 있어요</span></span>
        ${icon('chev', 18)}
      </button>`;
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
          <span style="font-size:11px;font-family:var(--mono);font-weight:700;color:${color}">${fmtShort(act)}<span style="color:var(--text3);font-weight:400"> / ${fmtShort(bgt)}</span></span>
        </div>
        <div style="height:5px;background:var(--bg4);border-radius:6px;overflow:hidden">
          <div style="height:100%;width:${pct}%;background:${color};border-radius:6px;transition:width 0.5s ease"></div>
        </div>
      </div>`;
  }).join('');

  el.innerHTML = pace + `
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



/** 평소보다 빨리 쓰고 있는 카테고리 경고 (지난 3개월 같은 날짜 기준) */
function _paceHtml(now) {
  let alerts = [];
  try { alerts = paceAlerts(state.ledgerData, now); } catch { alerts = []; }
  if (!alerts.length) return '';
  const top = alerts.slice(0, 2);
  const rows = top.map(a => {
    const why = a.usual > 0
      ? `평소 이맘때 ${fmtShort(a.usual)}, 지금 ${fmtShort(a.spent)} (${Math.round(a.ratio * 10) / 10}배)`
      : `평소엔 거의 안 쓰는데 이번 달 ${fmtShort(a.spent)}`;
    return `<li>${catIcon(a.category, '', 'expense', 18)}<span class="pace-txt"><b>${escapeHtml(a.category)}</b><span>${why}</span></span></li>`;
  }).join('');
  return `<div class="card pace-card" role="status">
    <div class="pace-head">${icon('alert', 16)}<span>평소보다 빨리 쓰고 있어요</span></div>
    <ul>${rows}</ul>
    ${alerts.length > 2 ? `<div class="pace-more">외 ${alerts.length - 2}개 카테고리</div>` : ''}
  </div>`;
}

/** 최근 7일 중 그 카테고리 평소 금액보다 훨씬 큰 결제 */
function _unusualHtml(now) {
  let list = [];
  try { list = unusualPayments(state.ledgerData, now, { isFixed: fixedMatcher(state.entries || []) }); } catch { list = []; }
  if (!list.length) return '';
  const rows = list.slice(0, 2).map((u) => {
    const name = u.memo ? escapeHtml(u.memo.slice(0, 18)) : escapeHtml(u.category);
    const r = u.ratio >= 10 ? Math.round(u.ratio) : Math.round(u.ratio * 10) / 10;
    return `<li>${catIcon(u.category, '', 'expense', 18)}<span class="pace-txt"><b>${name} ${fmtShort(u.amount)}</b><span>${_relDay(u.date)}, ${escapeHtml(u.category)} 한 건은 보통 ${fmtShort(u.usual)}이라 ${r}배예요</span></span></li>`;
  }).join('');
  return `<div class="card pace-card unusual-card" role="status">
    <div class="pace-head">${icon('alert', 16)}<span>평소보다 큰 결제가 있었어요</span></div>
    <ul>${rows}</ul>
    <div class="pace-more">맞게 적었는지 한 번 확인해 보세요${list.length > 2 ? `, 외 ${list.length - 2}건` : ''}</div>
  </div>`;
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

/** 'YYYY-MM-DD' → 오늘 / 어제 / 12월 2일 */
function _relDay(dk) {
  const t = today();
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (dk === key(t)) return '오늘';
  const y = new Date(t); y.setDate(y.getDate() - 1);
  if (dk === key(y)) return '어제';
  return `${parseInt(dk.slice(5, 7), 10)}월 ${parseInt(dk.slice(8, 10), 10)}일`;
}
