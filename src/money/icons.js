// ════════════════════════════════════════════════════════
// money/icons.js — 선 아이콘과 카테고리별 아이콘, 색
// 이모지 대신 같은 굵기의 선 아이콘을 써서 테마와 어울리게 한다.
// ════════════════════════════════════════════════════════
import { LEDGER_CATEGORIES } from '../config';

const PATHS = {
  fork: '<path d="M7 2.5v19M4.5 2.5v5a2.5 2.5 0 0 0 5 0v-5M17 21.5v-19c-2.5 1-3.5 4-3.5 7.5 0 2 1.5 3 3.5 3"/>',
  cup: '<path d="M4 8h13v5a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2.5c0 1.5 1.5 1.5 1.5 3M12 2.5c0 1.5 1.5 1.5 1.5 3"/>',
  basket: '<path d="M3 9h18l-2 11H5z"/><path d="M8 9l4-6 4 6M9 13v3M15 13v3"/>',
  bus: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 18v2.5M16 18v2.5"/><circle cx="8.5" cy="14.5" r=".8"/><circle cx="15.5" cy="14.5" r=".8"/>',
  car: '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M3 16h18v3H3zM6.5 19v1.5M17.5 19v1.5M5 11h14"/>',
  plane: '<path d="M2.5 13.5 21 6l-4 14-4.5-5.5z"/><path d="M12.5 14.5 21 6"/>',
  bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
  book: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20"/>',
  pulse: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
  pill: '<rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M8.5 8.5l7 7"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  bolt: '<path d="M13 2.5 4.5 13.5H12L11 21.5l8.5-11H12z"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r=".9"/>',
  bank: '<path d="M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20.5h18"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8 7.5 9.5 4.3-1.5 7.5-5 7.5-9.5V6z"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  swap: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-1 1.3-2-.6-1.2.3-2.5 1.6-2.5H17a4 4 0 0 0 4-4c0-5.2-4-9.5-9-9.5z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  ticket: '<path d="M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 1 0-4V4H3z" transform="translate(0 2)"/><path d="M14 6v2M14 11v2M14 16v2"/>',
  game: '<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7.5 10.5v4M5.5 12.5h4"/><circle cx="15.5" cy="11.5" r=".9"/><circle cx="17.5" cy="13.5" r=".9"/>',
  paw: '<circle cx="7" cy="9" r="1.8"/><circle cx="12" cy="6.5" r="1.8"/><circle cx="17" cy="9" r="1.8"/><path d="M12 12c-3 0-5.5 3-5.5 5.5 0 1.5 1.2 2.5 2.7 2.5 1.2 0 1.8-.6 2.8-.6s1.6.6 2.8.6c1.5 0 2.7-1 2.7-2.5C17.5 15 15 12 12 12z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20.5a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.5M18.5 14.5a6.5 6.5 0 0 1 3 6"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8C10.5 4 7 4 7 6s3 2 5 2c2 0 5 0 5-2s-3.5-2-5 2"/>',
  heart: '<path d="M12 20.5s-8.5-5-8.5-11A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2.5c0 6-8.5 11-8.5 11z"/>',
  dots: '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z"/><circle cx="16" cy="14.5" r="1.3"/>',
  income: '<path d="M12 3v13M6.5 10.5 12 16l5.5-5.5M4 20.5h16"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  flame: '<path d="M12 21.5c-4 0-6.5-2.8-6.5-6.3 0-4.5 4.5-6.2 4.5-11.7 3.5 2 7.5 6 7.5 11.2 0 3.8-2.5 6.8-5.5 6.8z"/><path d="M12 21.5c-1.7 0-3-1.3-3-3 0-2.3 3-3.5 3-6 1.5 1 3 3 3 5.5 0 2-1.3 3.5-3 3.5z"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M8.5 9.5h7M8.5 13h7M10.5 7l1.5 10 1.5-10"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 3 2 20.5h20z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19M6.5 15h4"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v5M18 9.5v5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  key: '<circle cx="8" cy="14" r="4"/><path d="M11 11l9-9M17 5l2 2M15 7l2 2"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
  upload: '<path d="M12 15V3.5M7 8.5l5-5 5 5"/><path d="M4 14.5V19a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4.5"/>',
  message: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13.5h5"/>',
  file: '<path d="M6 2.5h8l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V4a1.5 1.5 0 0 1 1-1.5z"/><path d="M14 2.5V8h5M8.5 13h7M8.5 16.5h5"/>',
  repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  book2: '<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>',
};

/** 선 아이콘 SVG 문자열 */
export function icon(name, size = 18, stroke = 1.8) {
  const d = PATHS[name] || PATHS.dots;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}

// 세부 항목 → 아이콘
const SUB_ICON = {
  '식료품': 'basket', '외식': 'fork', '배달': 'box', '카페': 'cup', '술': 'cup', '담배': 'dots',
  '대중교통': 'bus', '주유': 'car', '주차': 'car', '택시': 'car', '항공, 기차': 'plane',
  '쇼핑': 'bag', '의류, 잡화': 'bag', '생활용품': 'basket', '가전, 가구': 'box', '도서': 'book', '구독': 'ticket',
  '병원': 'pulse', '약국': 'pill', '운동, 헬스': 'heart', '미용, 뷰티': 'heart',
  '공과금': 'bolt', '관리비': 'home', '인터넷, 통신': 'wifi', '수리, 인테리어': 'home',
  '세금': 'bank', '보험': 'shield', '저축, 투자': 'trend', '이체': 'swap',
  '취미': 'palette', '여행': 'plane', '문화, 공연': 'ticket', '게임, 앱': 'game', '반려동물': 'paw',
  '모임': 'users', '경조사': 'gift', '선물': 'gift', '데이트': 'heart',
  // 수입
  '월급': 'wallet', '부수입': 'coin', '용돈': 'gift', '환급': 'swap', '이자': 'bank', '투자수익': 'trend', '기타수입': 'income',
  // 고정 항목 카테고리
  '수당': 'wallet', '카드': 'card', '할부': 'calendar', '기타지출': 'dots',
};
const INCOME_SUBS = new Set(['월급', '부수입', '용돈', '환급', '이자', '투자수익', '기타수입', '수당']);
const GROUP_ICON = {
  '최근': 'clock', '식비/음료': 'fork', '교통/이동': 'bus', '쇼핑/생활': 'bag', '건강/의료': 'pulse',
  '주거': 'home', '금융': 'bank', '여가/취미': 'palette', '사람/관계': 'users', '기타': 'dots',
};
/** 분류 탭 아이콘 */
export function groupIcon(group, size = 18) { return icon(GROUP_ICON[group] || 'dots', size); }
/** 세부 항목 아이콘 (선택 칩, 입력 시트용) */
export function subIcon(sub, size = 20) { return icon(SUB_ICON[sub] || GROUP_ICON[SUB_GROUP[sub]] || 'dots', size); }
// 큰 분류 → 기본 아이콘과 색(k0~k5, theme.css의 --k 토큰)
const GROUP = {
  '식비/음료': ['fork', 'k0'], '교통/이동': ['bus', 'k1'], '쇼핑/생활': ['bag', 'k2'],
  '건강/의료': ['pulse', 'k4'], '주거': ['home', 'k5'], '금융': ['bank', 'k1'],
  '여가/취미': ['palette', 'k2'], '사람/관계': ['users', 'k3'], '기타': ['dots', 'k5'],
};
const SUB_GROUP = {};
for (const [g, subs] of Object.entries(LEDGER_CATEGORIES)) for (const s of subs) SUB_GROUP[s] = g;

/** 가계부 항목의 아이콘과 색: { name, tone } */
export function catVisual(category, memo, type) {
  if (type === 'income' || INCOME_SUBS.has(category)) return { name: SUB_ICON[category] || 'income', tone: 'k4' };
  const group = GROUP[category] ? category : SUB_GROUP[category] || SUB_GROUP[memo];
  const sub = SUB_ICON[memo] ? memo : SUB_ICON[category] ? category : null;
  const [gIcon, tone] = GROUP[group] || GROUP['기타'];
  return { name: sub ? SUB_ICON[sub] : gIcon, tone };
}

/** 카테고리 아이콘 원 (theme.css의 .cat-ic) */
export function catIcon(category, memo, type, size = 19) {
  const v = catVisual(category, memo, type);
  return `<span class="cat-ic ${v.tone}">${icon(v.name, size)}</span>`;
}
