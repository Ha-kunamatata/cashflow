// 건강 모듈 SVG 차트 (의존성 없음). 색은 CSS 변수 --hl-s1, --hl-s2 를 따른다.
import * as D from './date';
import type { WPoint } from './analytics';
import { emptyState } from '../emptyState';

const chartIcon = '<svg class="hl-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-6"/></svg>';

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
    el.innerHTML = emptyState({ compact: true, icon: chartIcon, title: '체중을 두 번 이상 기록하면 그래프가 보여요' });
    return;
  }
  const W = Math.max(280, el.clientWidth);
  const H = 236;
  const m = { t: 22, r: 14, b: 28, l: 42 };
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
    <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(weightSummary(pts, goal))}">
      ${unitLabel('kg', m.l)}${grid}${xl}${goalLine}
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

const unitLabel = (unit: string, left: number) => `<text x="${left - 8}" y="9" class="axis unit" text-anchor="end">${unit}</text>`;

/** 화면 읽기 프로그램용 체중 그래프 요약 */
export function weightSummary(pts: WPoint[], goal: number | null): string {
  if (!pts.length) return '체중 추이 그래프';
  const a = pts[0], z = pts[pts.length - 1];
  const t0 = a.trend ?? a.w, t1 = z.trend ?? z.w;
  const d = Math.round((t1 - t0) * 10) / 10;
  const dir = d === 0 ? '변화 없음' : `${Math.abs(d).toFixed(1)}kg ${d < 0 ? '감소' : '증가'}`;
  return `체중 추이 그래프, ${D.label(a.date)}부터 ${D.label(z.date)}까지 추세 체중 ${t0.toFixed(1)}kg에서 ${t1.toFixed(1)}kg, ${dir}${goal != null ? `, 목표 ${goal}kg` : ''}`;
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
    el.innerHTML = emptyState({ compact: true, icon: chartIcon, title: '이 기간에 예정된 운동이 없어요' });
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

const kgTxt = (v: number) => String(+v.toFixed(1));
const bigNum = (v: number) => (v >= 10000 ? `${+(v / 1000).toFixed(v >= 100000 ? 0 : 1)}k` : Math.round(v).toLocaleString('ko-KR'));

export interface LiftPoint { date: string; e1rm: number; best: number }

/** 근력 종목 추정 1RM 추이 (세션 최고값 선 + 지금까지 최고 기록 계단선) */
export function liftChart(el: HTMLElement, pts: LiftPoint[]) {
  el.innerHTML = '';
  if (pts.length < 2) {
    el.innerHTML = emptyState({ compact: true, icon: chartIcon, title: '2번 이상 기록하면 추정 1RM 그래프가 보여요' });
    return;
  }
  const W = Math.max(260, el.clientWidth);
  const H = 178;
  const m = { t: 20, r: 12, b: 26, l: 40 };
  const lo0 = Math.min(...pts.map((p) => p.e1rm)), hi0 = Math.max(...pts.map((p) => p.best));
  const pad = Math.max(1, (hi0 - lo0) * 0.1);
  const t = niceTicks(lo0 - pad, hi0 + pad, 4);
  const n = pts.length;
  // 세션 간격이 들쭉날쭉해도 읽기 쉽게 순서대로 같은 간격으로 놓는다
  const X = (i: number) => m.l + (i / (n - 1)) * (W - m.l - m.r);
  const Y = (v: number) => m.t + (1 - (v - t.lo) / (t.hi - t.lo || 1)) * (H - m.t - m.b);
  const grid = t.ticks.map((v) => `
    <line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/>
    <text x="${m.l - 8}" y="${Y(v)}" class="axis" text-anchor="end" dominant-baseline="middle">${v}</text>`).join('');
  const idx = [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
  const xl = idx.map((i, k) => `<text x="${X(i)}" y="${H - 8}" class="axis" text-anchor="${k === 0 ? 'start' : k === idx.length - 1 ? 'end' : 'middle'}">${D.short(pts[i].date)}</text>`).join('');
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.e1rm).toFixed(1)}`).join('');
  const step = pts.map((p, i) => (i ? `H${X(i).toFixed(1)}V${Y(p.best).toFixed(1)}` : `M${X(0).toFixed(1)},${Y(p.best).toFixed(1)}`)).join('');
  const isTop = (p: LiftPoint) => p.e1rm >= p.best - 1e-9;
  const dots = n <= 40 ? pts.map((p, i) => `<circle cx="${X(i)}" cy="${Y(p.e1rm)}" r="${isTop(p) ? 4.5 : 3.5}" class="dot ${isTop(p) ? 's2' : 's1'}"/>`).join('') : '';
  el.innerHTML = `
    <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="추정 1RM 추이 그래프">
      ${unitLabel('kg', m.l)}${grid}${xl}
      <path d="${step}" class="line s2 thin dash"/>
      <path d="${line}" class="line s1"/>
      ${dots}
      <g class="hover" style="display:none"><line class="crosshair" y1="${m.t}" y2="${H - m.b}"/><circle r="5" class="dot s1 ring hv"/></g>
      <rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/>
    </svg>`;
  const svg = el.querySelector('svg') as SVGSVGElement;
  const hover = svg.querySelector('.hover') as SVGGElement;
  const tip = tooltip(el);
  const move = (ev: PointerEvent) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / (r.width || W)) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((px - m.l) / (W - m.l - m.r)) * (n - 1))));
    const p = pts[i];
    hover.style.display = '';
    const ch = hover.querySelector('.crosshair')!;
    ch.setAttribute('x1', String(X(i))); ch.setAttribute('x2', String(X(i)));
    const hv = hover.querySelector('.hv')!; hv.setAttribute('cx', String(X(i))); hv.setAttribute('cy', String(Y(p.e1rm)));
    tip.show(`<strong>${esc(D.label(p.date))}</strong><div><i class="hl-key s1"></i>추정 1RM <b>${kgTxt(p.e1rm)}kg</b></div><div><i class="hl-key s2"></i>최고 기록 <b>${kgTxt(p.best)}kg</b></div>`, X(i), Y(p.e1rm), W);
  };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', () => { hover.style.display = 'none'; tip.hide(); });
}

export interface VolBar { label: string; title: string; volume: number; sets: number; current?: boolean }

/** 주간 볼륨 막대 (무게 × 횟수 합). 이번 주는 강조색 */
export function volumeChart(el: HTMLElement, bars: VolBar[]) {
  el.innerHTML = '';
  const max = Math.max(0, ...bars.map((b) => b.volume));
  if (max <= 0) {
    el.innerHTML = emptyState({ compact: true, icon: chartIcon, title: '최근 8주 동안 무게를 든 기록이 없어요' });
    return;
  }
  const W = Math.max(260, el.clientWidth);
  const H = 188;
  const m = { t: 20, r: 8, b: 26, l: 44 };
  const mag = 10 ** Math.floor(Math.log10(max));
  const stepV = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => max / s <= 4) || 10 * mag;
  const hi = Math.ceil(max / stepV) * stepV;
  const ticks: number[] = [];
  for (let v = 0; v <= hi + stepV / 2; v += stepV) ticks.push(v);
  const band = (W - m.l - m.r) / bars.length;
  const bw = Math.max(4, Math.min(30, band - 8));
  const Y = (v: number) => m.t + (1 - v / hi) * (H - m.t - m.b);
  const grid = ticks.map((v) => `
    <line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/>
    <text x="${m.l - 8}" y="${Y(v)}" class="axis" text-anchor="end" dominant-baseline="middle">${bigNum(v)}</text>`).join('');
  const every = Math.ceil(bars.length / 4);
  const labels = bars.map((b, i) => ((bars.length - 1 - i) % every === 0
    ? `<text x="${m.l + band * i + band / 2}" y="${H - 8}" class="axis" text-anchor="middle">${esc(b.label)}</text>` : '')).join('');
  const rects = bars.map((b, i) => {
    const x = m.l + band * i + (band - bw) / 2;
    const body = b.volume > 0
      ? `<path d="${barPath(x, Y(b.volume), bw, Y(0) - Y(b.volume), 4)}" class="bar ${b.current ? 's2' : 's1'}"/>`
      : `<line x1="${x}" x2="${x + bw}" y1="${Y(0)}" y2="${Y(0)}" class="none-mark"/>`;
    return `<g class="bar-g" data-i="${i}">${body}<rect x="${m.l + band * i}" y="${m.t}" width="${band}" height="${H - m.t - m.b}" fill="transparent"/></g>`;
  }).join('');
  el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="주간 근력 운동 볼륨 그래프">${unitLabel('kg', m.l)}${grid}${rects}${labels}</svg>`;
  const svg = el.querySelector('svg') as SVGSVGElement;
  const tip = tooltip(el);
  const clear = () => svg.querySelectorAll('.bar-g.active').forEach((g) => g.classList.remove('active'));
  svg.addEventListener('pointermove', (ev) => {
    const g = (ev.target as Element).closest('.bar-g') as SVGGElement | null;
    clear();
    if (!g) return tip.hide();
    g.classList.add('active');
    const i = Number(g.dataset.i);
    const b = bars[i];
    tip.show(`<strong>${esc(b.title)}</strong><div>${b.volume > 0 ? `볼륨 <b>${Math.round(b.volume).toLocaleString('ko-KR')}kg</b>, ${b.sets}세트` : '기록 없음'}</div>`, m.l + band * i + band / 2, Y(b.volume), W);
  });
  svg.addEventListener('pointerleave', () => { clear(); tip.hide(); });
}
