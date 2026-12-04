// ════════════════════════════════════════════════════════
// money/shareCanvas.js — 결산 공유 이미지 (1080 x 1920) 그리기와 내보내기
//  연말 결산과 월간 결산이 같이 쓴다.
// ════════════════════════════════════════════════════════
import { showBadge } from '../utils';

const FF = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
const SERIF = "'Noto Serif KR', 'Nanum Myeongjo', 'Apple SD Gothic Neo', serif";
// 공간 색: 성장 보라, 자금 초록(배경과 겹치지 않게 금색), 건강 주황
const MARK_COLOR = { '智': '#B9A6F0', '金': '#E9C46A', '體': '#F2A27A' };

/**
 * @param {{ title: string, subtitle: string, footer: string,
 *           tiles: { label: string, value: string, sub: string, mark?: string }[] }} o
 */
export async function drawTileImage(o) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  try { await document.fonts?.load(`800 40px ${FF}`); } catch { /* 글꼴 없으면 기본 글꼴 */ }
  const bg = '#2F5D50', fg = '#F6F3EE', soft = 'rgba(246,243,238,0.7)', card = 'rgba(246,243,238,0.09)', gold = '#E9C46A';
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(246,243,238,0.05)';
  g.beginPath(); g.arc(W - 80, 260, 420, 0, Math.PI * 2); g.fill();

  const text = (s, x, y, size, weight = 700, color = fg, align = 'left', family = FF) => {
    g.font = `${weight} ${size}px ${family}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic';
    g.fillText(s, x, y);
  };
  const fit = (s, max, size, weight) => {
    g.font = `${weight} ${size}px ${FF}`;
    let out = s;
    while (g.measureText(out).width > max && out.length > 1) out = out.slice(0, -1);
    return out === s ? s : `${out.slice(0, -1)}…`;
  };
  const rr = (x, y, w, h, rad) => { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, rad) : g.rect(x, y, w, h); g.fill(); };

  text('잘살자', 90, 150, 44, 800, fg);
  text(o.title, 90, 300, 96, 800, fg);
  text(o.subtitle, 90, 370, 40, 500, soft);

  const list = o.tiles.slice(0, 8);
  const rows = Math.max(1, Math.ceil(list.length / 2));
  const colW = (W - 180 - 30) / 2, top = 470;
  const tileH = Math.min(300, Math.floor((H - top - 260 - (rows - 1) * 30) / rows));
  list.forEach(({ label, value, sub, mark }, i) => {
    const x = 90 + (i % 2) * (colW + 30);
    const y = top + Math.floor(i / 2) * (tileH + 30);
    g.fillStyle = card; rr(x, y, colW, tileH, 36);
    const pad = (tileH - 180) / 2;
    if (mark) text(mark, x + colW - 40, y + pad + 44, 40, 700, MARK_COLOR[mark] || soft, 'right', SERIF);
    text(fit(label, colW - (mark ? 130 : 80), 34, 600), x + 40, y + pad + 40, 34, 600, soft);
    text(fit(value, colW - 80, 64, 800), x + 40, y + pad + 124, 64, 800, i === 0 ? gold : fg);
    text(fit(sub, colW - 80, 32, 500), x + 40, y + pad + 176, 32, 500, soft);
  });
  text(o.footer, W / 2, H - 120, 40, 700, soft, 'center');
  return c;
}

/** 휴대폰이면 공유 창, 아니면 파일로 내려받기 */
export async function shareCanvas(canvas, filename, title) {
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) throw new Error('blob');
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return; } catch (err) { if (err?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  showBadge('이미지를 저장했어요');
}
