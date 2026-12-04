// ════════════════════════════════════════════════════════
// money/all.js — 전체 렌더
// ════════════════════════════════════════════════════════
import { renderHome } from './home';
import { renderForecast } from './forecast';
import { renderEntries } from './entries';
import { renderLedger } from './ledger';
import { renderReport } from './report';
import { renderGoals } from './goals';
import { renderAssets } from './assets';
import { renderLoans } from './loans';
import { renderWishlist } from './wishlist';
import { renderFinance } from './finance';

// 전체 렌더
// ════════════════════════════════════════════════════════
export function renderAll() {
  renderHome();
  renderEntries();

  const activePage = document.querySelector('.page.active');
  if (activePage?.id === 'page-forecast') renderForecast();
  if (activePage?.id === 'page-ledger') renderLedger();
  if (activePage?.id === 'page-report') renderReport();
  if (activePage?.id === 'page-goals') renderGoals();
  if (activePage?.id === 'page-assets') renderAssets();
  if (activePage?.id === 'page-loans') renderLoans();
  if (activePage?.id === 'page-wishlist') renderWishlist();
  if (activePage?.id === 'page-finance') renderFinance();
  // 잘살자 홈(허브)도 같은 데이터를 쓰니 다시 그린다 (hubPage.ts)
  document.dispatchEvent(new Event('dash:refresh'));
}
