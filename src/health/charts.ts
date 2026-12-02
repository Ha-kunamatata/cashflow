// 건강 모듈 SVG 차트 (의존성 없음). 색은 CSS 변수 --hl-s1, --hl-s2 를 따른다.
import * as D from './date';
import type { WPoint } from './analytics';

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

function niceTicks(min: number, max: number, maxCount = 5) {
  const span = max - min || 1;
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50];
  const step = steps.find((s) => span / s <= maxCount - 1) || 100;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(2));
  return { lo, hi, ticks, step };
}

function tooltip(el: HTMLElement) {
  let tip = el.querySelector('.hl-tip') as HTMLElement | null;
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'hl-tip';
    tip.setAttribute('role', 'status');
    el.appendChild(tip);
  }
  const t = tip;
  return {
    show(html: string, x: number, y: number, W: number) {
      t.innerHTML = html;
      t.style.display = 'block';
      const w = t.offsetWidth;
      t.style.left = `${Math.min(Math.max(x - w / 2, 0), W - w)}px`;
      t.style.top = `${Math.max(y - t.offsetHeight - 12, 0)}px`;
    },
    hide() { t.style.display = 'none'; },
  };
}

/** 체중(점·선) + 추세 체중(선) + 목표선 */
export function weightChart(el: HTMLElement, pts: WPoint[], goal: number | null) {
  el.innerHTML = '';
  if (pts.length < 2) {
    el.innerHTML = '<p class="hl-empty">체중 기록이 2개 이상이면 그래프가 표시돼요.</p>';
    return;
  }
  const W = Math.max(280, el.clientWidth);
  const H = 230;
  const m = { t: 14, r: 14, b: 28, l: 42 };
  const x0 = D.toNum(pts[0].date), x1 = D.toNum(pts[pts.length - 1].date);
  let lo = Math.min(...pts.map((p) => Math.min(p.w, p.trend ?? p.w)));
  let hi = Math.max(...pts.map((p) => Math.max(p.w, p.trend ?? p.w)));
  if (goal != null) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
  const pad = Math.max(0.3, (hi - lo) * 0.08);
  const t = niceTicks(lo - pad, hi + pad);
  const X = (d: string) => m.l + ((D.toNum(d) - x0) / (x1 - x0 || 1)) * (W - m.l - m.r);
  const Y = (v: number) => m.t + (1 - (v - t.lo) / (t.hi - t.lo || 1)) * (H - m.t - m.b);
  const dec = t.step < 1 ? 1 : 0;

  const grid = t.ticks.map((v) => `
    <line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/>
    <text x="${m.l - 8}" y="${Y(v)}" class="axis" text-anchor="end" dominant-baseline="middle">${v.toFixed(dec)}</text>`).join('');
  const idx = [...new Set([0, Math.floor((pts.length - 1) / 2), pts.length - 1])];
  const xl = idx.map((i, k) => {
    const anchor = k === 0 ? 'start' : k === idx.length - 1 ? 'end' : 'middle';
    return `<text x="${X(pts[i].date)}" y="${H - 8}" class="axis" text-anchor="${anchor}">${D.short(pts[i].date)}</text>`;
  }).join('');
  const path = (key: 'w' | 'trend') => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.date).toFixed(1)},${Y((p[key] ?? p.w) as number).toFixed(1)}`).join('');
  const dots = pts.length <= 60 ? pts.map((p) => `<circle cx="${X(p.date)}" cy="${Y(p.w)}" r="4" class="dot s1"/>`).join('') : '';
  const goalLine = goal != null ? `
    <line x1="${m.l}" x2="${W - m.r}" y1="${Y(goal)}" y2="${Y(goal)}" class="goal-line"/>
    <text x="${W - m.r}" y="${Y(goal) - 6}" class="axis" text-anchor="end">목표 ${goal}kg</text>` : '';

  el.innerHTML = `
    <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="체중 추이 그래프">
      ${grid}${xl}${goalLine}
      <path d="${path('w')}" class="line s1 thin"/>
      ${dots}
      <path d="${path('trend')}" class="line s2"/>
      <g class="hover" style="display:none">
        <line class="crosshair" y1="${m.t}" y2="${H - m.b}"/>
        <circle r="5" class="dot s2 ring hv-t"/>
        <circle r="5" class="dot s1 ring hv-w"/>
      </g>
      <rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>
    </svg>`;

  const svg = el.querySelector('svg') as SVGSVGElement;
  const hover = svg.querySelector('.hover') as SVGGElement;
  const tip = tooltip(el);
  const move = (ev: PointerEvent) => {
    const r = svg.getBoundingClientRect();
    const px = ev.clientX - r.left;
    let best = 0, bd = Infinity;
    pts.forEach((p, i) => {
      const dd = Math.abs(X(p.date) - px);
      if (dd < bd) { bd = dd; best = i; }
    });
    const p = pts[best];
    const cx = X(p.date);
    hover.style.display = '';
    const ch = hover.querySelector('.crosshair')!;
    ch.setAttribute('x1', String(cx)); ch.setAttribute('x2', String(cx));
    const hw = hover.querySelector('.hv-w')!; hw.setAttribute('cx', String(cx)); hw.setAttribute('cy', String(Y(p.w)));
    const ht = hover.querySelector('.hv-t')!; ht.setAttribute('cx', String(cx)); ht.setAttribute('cy', String(Y(p.trend ?? p.w)));
    tip.show(`<strong>${esc(D.label(p.date))}</strong>
      <div><i class="hl-key s1"></i>체중 <b>${p.w.toFixed(1)}kg</b></div>
      <div><i class="hl-key s2"></i>추세 <b>${(p.trend ?? p.w).toFixed(1)}kg</b></div>`, cx, Math.min(Y(p.w), Y(p.trend ?? p.w)), W);
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', () => { hover.style.display = 'none'; tip.hide(); });
}

function barPath(x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h);
  if (h <= 0) return '';
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export interface Bar { label: string; title: string; rate: number | null; done: number; scheduled: number }

/** 운동 달성률 막대 (0~100%) */
export function completionChart(el: HTMLElement, bars: Bar[]) {
  el.innerHTML = '';
  if (!bars.some((b) => b.rate != null)) {
    el.innerHTML = '<p class="hl-empty">이 기간에 예정된 운동이 없어요.</p>';
    return;
  }
  const W = Math.max(280, el.clientWidth);
  const H = 180;
  const m = { t: 12, r: 8, b: 26, l: 42 };
  const band = (W - m.l - m.r) / bars.length;
  const bw = Math.max(2, Math.min(28, band - 2));
  const Y = (v: number) => m.t + (1 - v) * (H - m.t - m.b);
  const grid = [0, 0.5, 1].map((v) => `
    <line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/>
    <text x="${m.l - 8}" y="${Y(v)}" class="axis" text-anchor="end" dominant-baseline="middle">${v * 100}%</text>`).join('');
  const every = Math.ceil(bars.length / 7);
  const labels = bars.map((b, i) => ((i % every === 0 && bars.length - 1 - i >= every) || i === bars.length - 1)
    ? `<text x="${m.l + band * i + band / 2}" y="${H - 8}" class="axis" text-anchor="middle">${esc(b.label)}</text>` : '').join('');
  const rects = bars.map((b, i) => {
    const x = m.l + band * i + (band - bw) / 2;
    const body = b.rate == null
      ? `<line x1="${x}" x2="${x + bw}" y1="${Y(0)}" y2="${Y(0)}" class="none-mark"/>`
      : b.rate === 0
        ? `<line x1="${x}" x2="${x + bw}" y1="${Y(0) - 1}" y2="${Y(0) - 1}" class="zero-mark"/>`
        : `<path d="${barPath(x, Y(b.rate), bw, Y(0) - Y(b.rate), 4)}" class="bar s1"/>`;
    return `<g class="bar-g" data-i="${i}">${body}<rect x="${m.l + band * i}" y="${m.t}" width="${band}" height="${H - m.t - m.b}" fill="transparent"/></g>`;
  }).join('');
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="운동 달성률 그래프">${grid}${rects}${labels}</svg>`;

  const svg = el.querySelector('svg') as SVGSVGElement;
  const tip = tooltip(el);
  const clear = () => svg.querySelectorAll('.bar-g.active').forEach((n) => n.classList.remove('active'));
  svg.addEventListener('pointermove', (ev) => {
    const g = (ev.target as Element).closest('.bar-g') as SVGGElement | null;
    clear();
    if (!g) return tip.hide();
    g.classList.add('active');
    const i = Number(g.dataset.i);
    const b = bars[i];
    const body = b.rate == null ? '예정된 운동 없음' : `달성 <b>${b.done}/${b.scheduled}</b> (${Math.round(b.rate * 100)}%)`;
    tip.show(`<strong>${esc(b.title)}</strong><div>${body}</div>`, m.l + band * i + band / 2, Y(b.rate ?? 0), W);
  });
  svg.addEventListener('pointerleave', () => { clear(); tip.hide(); });
}
