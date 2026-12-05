// ════════════════════════════════════════════════════════
// money/shareCanvas.js — 결산 공유 이미지 (1080 x 1920) 그리기와 내보내기
//  연말 결산과 월간 결산이 같이 쓴다.
// ════════════════════════════════════════════════════════
import { showBadge } from '../utils';
import { SEAL_HAN, SEAL_ORDER, SHARE_INK, sealKey } from '../seal';
import { PICTO_PATHS } from '../pictos';

const FF = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif";
// 공간 색: 앱의 공간 색과 같은 이름(남색, 호박색, 산호)을 초록 바탕에 맞게 밝게 (seal.ts SHARE_INK)
const MARK_COLOR = Object.fromEntries(SEAL_ORDER.map((k) => [SEAL_HAN[k], SHARE_INK[k]]));
/** 본문 글꼴을 받아 둔다 (못 받아도 기본 글꼴로 그린다) */
async function fontsReady() {
  try { await document.fonts?.load(`800 40px ${FF}`); } catch { /* 글꼴 없으면 기본 글꼴 */ }
}

/** 공간 그림(pictos.ts)의 선들: 24칸 격자 */
const PICTO_2D = {};
function pictoPaths(k) {
  if (!PICTO_2D[k]) PICTO_2D[k] = [...PICTO_PATHS[k].matchAll(/ d="([^"]+)"/g)].map((m) => new Path2D(m[1]));
  return PICTO_2D[k];
}
/**
 * 공간 그림 하나를 글자 자리에 그린다. x, y는 글자처럼 기준선(y)과 정렬(align) 기준이다.
 * @param {CanvasRenderingContext2D} g
 */
function drawMark(g, m, x, y, size, color, align = 'left') {
  const k = sealKey(m);
  if (!k) return;
  const s = size / 24;
  const left = align === 'right' ? x - size : align === 'center' ? x - size / 2 : x;
  g.save();
  g.translate(left, y - size * 0.86);
  g.scale(s, s);
  g.strokeStyle = color; g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const p of pictoPaths(k)) g.stroke(p);
  g.restore();
}

/**
 * @param {{ title: string, subtitle: string, footer: string,
 *           tiles: { label: string, value: string, sub: string, mark?: string }[] }} o
 */
export async function drawTileImage(o) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  await fontsReady();
  const bg = '#0F6B45', fg = '#F6F3EE', soft = 'rgba(246,243,238,0.7)', card = 'rgba(246,243,238,0.09)', gold = '#E9C46A';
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
    if (mark) drawMark(g, mark, x + colW - 40, y + pad + 44, 40, MARK_COLOR[mark] || soft, 'right');
    text(fit(label, colW - (mark ? 130 : 80), 34, 600), x + 40, y + pad + 40, 34, 600, soft);
    text(fit(value, colW - 80, 64, 800), x + 40, y + pad + 124, 64, 800, i === 0 ? gold : fg);
    text(fit(sub, colW - 80, 32, 500), x + 40, y + pad + 176, 32, 500, soft);
  });
  text(o.footer, W / 2, H - 120, 40, 700, soft, 'center');
  return c;
}

/**
 * 오늘의 잘살자 링 (스토리 1080 x 1920, 정사각형 1080 x 1080)
 * @param {{ format: 'story' | 'square', date: string, footer: string, lines: string[],
 *           rings: { mark: string, progress: number, over?: boolean }[] }} o
 */
export async function drawRingsImage(o) {
  const square = o.format === 'square';
  const W = 1080, H = square ? 1080 : 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  await fontsReady();
  const bg = '#0A3D2A', fg = '#F6F3EE', soft = 'rgba(246,243,238,0.72)';
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0F6B45'); grad.addColorStop(1, bg);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);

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

  // 머리
  const top = square ? 120 : 170;
  text('잘살자', 90, top, square ? 38 : 44, 800, soft);
  text('오늘의 잘살자', 90, top + (square ? 82 : 130), square ? 64 : 92, 800, fg);
  text(o.date, 90, top + (square ? 134 : 200), square ? 34 : 42, 500, soft);

  // 링: 바깥부터 智, 金, 體
  const cx = square ? 330 : W / 2;
  const cy = square ? 640 : 900;
  const outer = square ? 230 : 340;
  const sw = square ? 50 : 72;
  const gap = square ? 12 : 18;
  o.rings.forEach((r, i) => {
    const rad = outer - sw / 2 - i * (sw + gap);
    const col = MARK_COLOR[r.mark] || fg;
    g.lineWidth = sw; g.lineCap = 'round';
    g.strokeStyle = col; g.globalAlpha = 0.18;
    g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.stroke();
    g.globalAlpha = 1;
    const p = Math.max(0, Math.min(1, r.progress || 0));
    if (p > 0) {
      if (r.over) { g.shadowColor = col; g.shadowBlur = sw * 0.3; }
      g.beginPath(); g.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(p, 0.004)); g.stroke();
      g.shadowBlur = 0;
    }
  });

  // 세 줄: 한자 표시 + 짧은 문장
  const lines = o.lines.slice(0, 3);
  if (square) {
    const x = 620, maxW = W - x - 70;
    lines.forEach((s, i) => {
      const y = 470 + i * 150;
      const mark = o.rings[i]?.mark || '';
      drawMark(g, mark, x, y, 44, MARK_COLOR[mark] || soft, 'left');
      g.font = `700 32px ${FF}`;
      // 두 줄까지 접는다
      const words = s.split(' ');
      let l1 = '', l2 = '';
      for (const w of words) {
        const t = l1 ? `${l1} ${w}` : w;
        if (!l2 && g.measureText(t).width <= maxW) l1 = t; else l2 = l2 ? `${l2} ${w}` : w;
      }
      text(l1, x, y + 50, 32, 700, fg);
      if (l2) text(fit(l2, maxW, 32, 700), x, y + 92, 32, 700, fg);
    });
    text(o.footer, 90, H - 80, 34, 700, soft);
  } else {
    lines.forEach((s, i) => {
      const y = 1400 + i * 112;
      const mark = o.rings[i]?.mark || '';
      g.fillStyle = 'rgba(246,243,238,0.08)';
      g.beginPath(); g.roundRect ? g.roundRect(90, y - 66, W - 180, 92, 28) : g.rect(90, y - 66, W - 180, 92); g.fill();
      drawMark(g, mark, 140, y, 44, MARK_COLOR[mark] || soft, 'left');
      text(fit(s, W - 180 - 150, 40, 700), 220, y - 2, 40, 700, fg);
    });
    text(o.footer, W / 2, H - 120, 40, 700, soft, 'center');
  }
  return c;
}

/**
 * 주간 잘살자 (스토리 1080 x 1920): 한 문장, 아래 줄들, 이번 주 작은 링 일곱 개
 * @param {{ title: string, range: string, headline: string, marks: string[], footer: string,
 *           lines: { mark: string, text: string }[],
 *           days: { label: string, rings: { mark: string, progress: number }[] | null, all: boolean }[] }} o
 */
export async function drawWeeklyImage(o) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  await fontsReady();
  const fg = '#F6F3EE', soft = 'rgba(246,243,238,0.72)', gold = '#E9C46A';
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0F6B45'); grad.addColorStop(1, '#0A3D2A');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(246,243,238,0.05)';
  g.beginPath(); g.arc(W - 60, 240, 400, 0, Math.PI * 2); g.fill();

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
  /** 띄어쓰기 기준으로 줄을 접는다 (max줄까지) */
  const wrap = (s, max, size, weight, maxLines) => {
    g.font = `${weight} ${size}px ${FF}`;
    const lines = [];
    let cur = '';
    for (const w of s.split(' ')) {
      const t = cur ? `${cur} ${w}` : w;
      if (g.measureText(t).width <= max || !cur) cur = t;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      const keep = lines.slice(0, maxLines);
      keep[maxLines - 1] = fit(`${keep[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, max, size, weight);
      return keep;
    }
    return lines;
  };

  text('잘살자', 90, 150, 44, 800, soft);
  text(o.title, 90, 280, 92, 800, fg);
  text(o.range, 90, 345, 40, 500, soft);

  // 한 문장
  let y = 520;
  if (o.marks.length) {
    o.marks.forEach((m, i) => drawMark(g, m, 90 + i * 64, y - 70, 48, MARK_COLOR[m] || soft, 'left'));
  }
  for (const l of wrap(o.headline, W - 180, 72, 800, 4)) { text(l, 90, y + 30, 72, 800, gold); y += 96; }

  // 작은 링 일곱 개
  y += 60;
  const cell = (W - 180) / 7;
  o.days.forEach((d, i) => {
    const cx = 90 + cell * i + cell / 2, cy = y + 52;
    if (d.rings) {
      d.rings.forEach((r, k) => {
        const rad = 50 - k * 15;
        const col = MARK_COLOR[r.mark] || fg;
        g.lineWidth = 11; g.lineCap = 'round';
        g.strokeStyle = col; g.globalAlpha = 0.2;
        g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 1;
        const p = Math.max(0, Math.min(1, r.progress || 0));
        if (p > 0) { g.beginPath(); g.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(p, 0.01)); g.stroke(); }
      });
    } else {
      g.lineWidth = 34; g.strokeStyle = 'rgba(246,243,238,0.08)';
      g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.stroke();
    }
    text(d.label, cx, cy + 104, 32, d.all ? 800 : 600, d.all ? fg : soft, 'center');
  });
  y += 210;

  // 아래 줄들
  const rows = o.lines.slice(0, 5);
  rows.forEach((l) => {
    const ls = wrap(l.text, W - 180 - 160, 36, 700, 2);
    const h = ls.length > 1 ? 152 : 104;
    g.fillStyle = 'rgba(246,243,238,0.08)';
    g.beginPath(); g.roundRect ? g.roundRect(90, y, W - 180, h, 28) : g.rect(90, y, W - 180, h); g.fill();
    if (l.mark === '링') text('링', 140, y + 66, 34, 800, gold);
    else drawMark(g, l.mark, 140, y + 68, 42, MARK_COLOR[l.mark] || soft, 'left');
    ls.forEach((t, i) => text(t, 216, y + 65 + i * 48, 36, 700, fg));
    y += h + 20;
  });
  text(o.footer, W / 2, H - 110, 40, 700, soft, 'center');
  return c;
}

// 결산 스토리 카드의 배경 (공간마다 짙은 바탕, 글씨는 공간의 한자 색)
const STORY_BG = {
  growth: ['#2C2458', '#17132E'],
  money: ['#0F6B45', '#0B3324'],
  health: ['#5A2635', '#2A1219'],
  all: ['#0F6B45', '#1B1F2E'],
};
const STORY_ACCENT = { growth: MARK_COLOR['智'], money: MARK_COLOR['金'], health: MARK_COLOR['體'], all: '#F6F3EE' };

/**
 * 결산 스토리 카드 한 장 (1080 x 1920)
 * @param {{ year: number, index: number, total: number,
 *           card: { id: string, space: 'growth'|'money'|'health'|'all', seal: string, kicker: string, big: string,
 *                   unit?: string, line: string, note?: string, sentence?: boolean, chips?: { seal: string, text: string }[] } }} o
 */
export async function drawStoryImage(o) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  await fontsReady();
  const card = o.card;
  const [top, bottom] = STORY_BG[card.space] || STORY_BG.all;
  const accent = STORY_ACCENT[card.space] || '#F6F3EE';
  const fg = '#F6F3EE', soft = 'rgba(246,243,238,0.72)', faint = 'rgba(246,243,238,0.5)';
  const grad = g.createLinearGradient(0, 0, W * 0.4, H);
  grad.addColorStop(0, top); grad.addColorStop(1, bottom);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);

  let dry = false; // true면 그리지 않고 높이만 잰다
  const text = (s, x, y, size, weight = 700, color = fg, align = 'left', family = FF) => {
    if (dry) return;
    g.font = `${weight} ${size}px ${family}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic';
    g.fillText(s, x, y);
  };
  /** 띄어쓰기로 줄을 접는다. 한 낱말이 너무 길면 글자 단위로 */
  const wrap = (s, max, size, weight, family = FF) => {
    g.font = `${weight} ${size}px ${family}`;
    const out = [];
    let line = '';
    for (const w of String(s).split(' ')) {
      const t = line ? `${line} ${w}` : w;
      if (g.measureText(t).width <= max) { line = t; continue; }
      if (line) out.push(line);
      line = '';
      let piece = '';
      for (const ch of w) {
        if (g.measureText(piece + ch).width > max && piece) { out.push(piece); piece = ''; }
        piece += ch;
      }
      line = piece;
    }
    if (line) out.push(line);
    return out;
  };

  // 큰 한자 무늬 (한 공간 카드와 발견 카드만)
  const water = card.seal.length === 1 ? card.seal : card.id === 'finding' ? [...card.seal][0] : '';
  if (water) {
    g.save();
    g.globalAlpha = 0.07;
    drawMark(g, water, W + 60, H - 140, 760, accent, 'right');
    g.restore();
  }

  // 머리: 진행 점과 브랜드
  const segW = (W - 180 - (o.total - 1) * 12) / o.total;
  for (let i = 0; i < o.total; i++) {
    g.fillStyle = i <= o.index ? 'rgba(246,243,238,0.85)' : 'rgba(246,243,238,0.22)';
    g.beginPath(); g.roundRect ? g.roundRect(90 + i * (segW + 12), 96, segW, 8, 4) : g.rect(90 + i * (segW + 12), 96, segW, 8); g.fill();
  }
  text('잘살자', 90, 210, 46, 800, fg);
  text(`${o.year}년 결산`, 260, 210, 40, 600, soft);

  // 본문: 한 번 재고, 남는 높이의 가운데에 그린다
  const SEAL_Y = 470, TOP = 300, BOTTOM = H - 220;
  const content = () => {
    // 한자 표시
    let sx = 90;
    for (const s of [...card.seal]) {
      drawMark(g, s, sx, SEAL_Y, 64, s === '智' ? MARK_COLOR['智'] : s === '金' ? MARK_COLOR['金'] : s === '體' ? MARK_COLOR['體'] : accent, 'left');
      sx += 84;
    }
    let y = 580;
    for (const l of wrap(card.kicker, W - 180, 50, 700)) { text(l, 90, y, 50, 700, soft); y += 66; }
    y += 40;

    if (card.sentence) {
      for (const l of wrap(card.big, W - 180, 84, 800).slice(0, 5)) { y += 104; text(l, 90, y, 84, 800, fg); }
    } else if (card.id === 'summary') {
      for (const l of wrap(card.big, W - 180, 124, 900).slice(0, 3)) { y += 150; text(l, 90, y, 124, 900, accent === '#F6F3EE' ? '#E9C46A' : accent); }
    } else {
      // 숫자는 크게, 이름 같은 긴 글은 넓이에 맞춰 줄인다
      let size = 260;
      g.font = `900 ${size}px ${FF}`;
      const unitW = () => { g.font = `800 ${Math.round(size * 0.34)}px ${FF}`; return card.unit ? g.measureText(card.unit).width + 24 : 0; };
      const bigW = () => { g.font = `900 ${size}px ${FF}`; return g.measureText(card.big).width; };
      while (size > 110 && bigW() + unitW() > W - 180) size -= 10;
      const lines = bigW() + unitW() > W - 180 ? wrap(card.big, W - 180, size, 900).slice(0, 2) : [card.big];
      for (const l of lines) { y += Math.round(size * 0.98); text(l, 90, y, size, 900, accent === '#F6F3EE' ? '#E9C46A' : accent); }
      if (card.unit) {
        g.font = `900 ${size}px ${FF}`;
        const w = g.measureText(lines[lines.length - 1]).width;
        text(card.unit, 90 + w + 20, y, Math.round(size * 0.34), 800, fg);
      }
    }
    y += 120;
    for (const l of wrap(card.line, W - 180, 58, 700).slice(0, 3)) { text(l, 90, y, 58, 700, fg); y += 78; }

    if (card.chips?.length) {
      y += 40;
      for (const ch of card.chips) {
        if (!dry) {
          g.fillStyle = 'rgba(246,243,238,0.1)';
          g.beginPath(); g.roundRect ? g.roundRect(90, y - 70, W - 180, 104, 28) : g.rect(90, y - 70, W - 180, 104); g.fill();
        }
        drawMark(g, ch.seal, 140, y, 52, MARK_COLOR[ch.seal] || accent, 'left');
        text(ch.text, 230, y - 2, 48, 700, fg);
        y += 128;
      }
    }
    if (card.note) {
      y += 30;
      for (const l of wrap(card.note, W - 180, 38, 500).slice(0, 4)) { text(l, 90, y, 38, 500, faint); y += 54; }
    }
    return y;
  };
  dry = true;
  const end = content();
  dry = false;
  const first = SEAL_Y - 64; // 한자 표시의 윗선
  const off = TOP + Math.max(0, (BOTTOM - TOP - (end - first)) / 2) - first;
  g.save();
  g.translate(0, Math.round(Math.min(off, BOTTOM - end)));
  content();
  g.restore();
  if (card.id !== 'summary') text(`${o.year + 1}년에도 잘 살아봐요`, W / 2, H - 110, 40, 700, soft, 'center');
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
