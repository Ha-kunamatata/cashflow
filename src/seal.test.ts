// 공간 표시: 공간 색은 seal.css 한 곳에서만, 모든 테마에서 읽히고 서로 다르게.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seal, sealInk, sealKey, showSealIntro, SEAL_META, SEAL_ORDER, SHARE_INK } from './seal';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const SEAL_CSS = read('src/styles/seal.css');
const THEME_CSS = read('src/styles/theme.css');

// ── 색 계산 ──
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex: string) => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** a를 t만큼 b 위에 섞는다 (color-mix in srgb) */
const mix = (a: string, b: string, t: number) => {
  const A = rgb(a), B = rgb(b);
  return '#' + A.map((v, i) => Math.round((t * v + (1 - t) * B[i]) * 255).toString(16).padStart(2, '0')).join('');
};
const hue = (hex: string) => {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
const hueGap = (a: string, b: string) => { const d = Math.abs(hue(a) - hue(b)); return Math.min(d, 360 - d); };

/** 같은 선택자의 CSS 블록들(맨 앞에서 시작하는 줄)에서 --이름: 값 */
function tokens(css: string, selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  const head = `\n${selector} {`;
  for (let at = css.indexOf(head); at >= 0; at = css.indexOf(head, at + 1)) {
    const body = css.slice(at, css.indexOf('}', at));
    for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  }
  return out;
}

const base = tokens(SEAL_CSS, 'body');
const THEMES = ['warm', 'clean', 'dark'] as const;
const theme = (t: typeof THEMES[number]) => ({ ...base, ...tokens(SEAL_CSS, `body[data-theme="${t}"]`) });
const surface = (t: typeof THEMES[number]) => tokens(THEME_CSS, `body[data-theme="${t}"]`)['--c-surface'];
const bg = (t: typeof THEMES[number]) => tokens(THEME_CSS, `body[data-theme="${t}"]`)['--c-bg'];

describe('space colours (one truth in seal.css)', () => {
  for (const t of THEMES) {
    it(`${t}: ink, paper and solid seals pass AA`, () => {
      const k = theme(t);
      const paper = parseFloat(k['--seal-paper']) / 100;
      for (const sp of SEAL_ORDER) {
        const ink = k[`--seal-ink-${sp}`];
        expect(ink, `${t} ${sp}`).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(contrast(ink, surface(t)), `${t} ${sp} on surface`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(ink, mix(ink, surface(t), paper)), `${t} ${sp} on paper`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(k['--seal-on'], ink), `${t} ${sp} solid`).toBeGreaterThanOrEqual(4.5);
        // 링(그림)은 바탕 위 3:1
        expect(contrast(ink, bg(t)), `${t} ${sp} ring on bg`).toBeGreaterThanOrEqual(3);
      }
    });
    it(`${t}: the three spaces are three different hues`, () => {
      const k = theme(t);
      const [g, m, h] = SEAL_ORDER.map((sp) => k[`--seal-ink-${sp}`]);
      expect(hueGap(g, m)).toBeGreaterThan(60);
      expect(hueGap(g, h)).toBeGreaterThan(40);
      expect(hueGap(m, h)).toBeGreaterThan(30);
    });
  }

  it('share image inks stay readable on the brand green background (large text)', () => {
    for (const sp of SEAL_ORDER) expect(contrast(SHARE_INK[sp], '#0F6B45')).toBeGreaterThanOrEqual(3);
  });

  it('no other stylesheet defines a space colour or the hanja font', () => {
    const files: string[] = [];
    const walk = (d: string) => readdirSync(d).forEach((n) => { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.css')) files.push(p); });
    walk(join(ROOT, 'src'));
    const offenders = files
      .filter((f) => !f.endsWith('seal.css'))
      .filter((f) => /(--sp-(growth|money|health|han)|--ring-[gmh])\s*:/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(ROOT, f));
    expect(offenders).toEqual([]);
  });

  it('aliases point at the seal tokens', () => {
    expect(base['--sp-money']).toBe('var(--seal-ink-money)');
    expect(base['--ring-h']).toBe('var(--seal-fill-health, var(--seal-ink-health))');
  });

  it('light-theme ring fills still read as graphics (3:1 on the page)', () => {
    const fills = tokens(SEAL_CSS, 'body:not([data-theme="dark"])');
    for (const t of ['warm', 'clean'] as const) {
      for (const sp of SEAL_ORDER) expect(contrast(fills[`--seal-fill-${sp}`], bg(t)), `${t} ${sp}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('no hanja font is shipped or preloaded any more', () => {
    expect(SEAL_CSS).not.toContain('@font-face');
    expect(read('index.html')).not.toContain('jalsalja-seal');
  });
});

describe('seal markup and meaning', () => {
  it('maps hanja and keys both ways', () => {
    expect(sealKey('智')).toBe('growth');
    expect(sealKey('money')).toBe('money');
    expect(sealKey('體')).toBe('health');
    expect(sealKey('링')).toBeNull();
  });
  it('hides the hanja from screen readers unless the seal stands alone', () => {
    expect(seal('金')).toContain('aria-hidden="true"');
    expect(seal('金')).toContain('data-seal="money"');
    const alone = seal('體', { label: true, size: 'l', solid: true });
    expect(alone).toContain('role="img" aria-label="건강"');
    expect(alone).toContain('seal-l');
    expect(alone).toContain('seal-solid');
    expect(sealInk('智')).toContain('aria-hidden="true"');
  });
  it('explains each seal in short, polite Korean', () => {
    for (const sp of SEAL_ORDER) {
      const m = SEAL_META[sp];
      expect(m.reading).toMatch(/^[가-힣]+ [가-힣]$/);
      expect(m.meaning.endsWith('요')).toBe(true);
      expect(m.meaning.length).toBeLessThanOrEqual(20);
    }
  });
  it('shows the hub intro for a week, until closed', () => {
    expect(showSealIntro('2026-12-04', null)).toBe(true);
    expect(showSealIntro('2026-12-10', { first: '2026-12-04' })).toBe(true);
    expect(showSealIntro('2026-12-11', { first: '2026-12-04' })).toBe(false);
    expect(showSealIntro('2026-12-05', { first: '2026-12-04', done: true })).toBe(false);
  });
});
