// 화면에 보이는 글에 가운데 점(U+00B7)을 쓰지 않는다. 낱말을 나열할 때는 쉼표나 '과/와'를 쓴다.
// 주석과, 예전 이름을 바꾸는 표(categoryNames.ts), 사용자가 적은 글을 나누는 정규식만 예외.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOT = '\u00B7';
const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** 예외: 파일 → 그 줄에 들어 있어야 하는 글 (입력을 읽는 정규식) */
const ALLOW: Record<string, string[]> = {
  'src/oneLine/parse.ts': ['.split(/\\s*(?:\\n|;|', ".replace(/[\\s\\-_."],
};
const SKIP_FILES = new Set(['src/categoryNames.ts']);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== '__fixtures__') walk(p, out); }
    else out.push(p);
  }
  return out;
}

function stripComments(text: string, file: string): string {
  if (file.endsWith('.html')) return text.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
  let t = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  if (!file.endsWith('.css')) t = t.replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  return t;
}

describe('no middle dot in user-visible text', () => {
  it('src, index.html and public pages', () => {
    const files = [
      ...walk(join(ROOT, 'src')).filter((f) => /\.(ts|js|css|html)$/.test(f) && !/\.test\.ts$/.test(f)),
      join(ROOT, 'index.html'),
      ...readdirSync(join(ROOT, 'public')).filter((f) => f.endsWith('.html')).map((f) => join(ROOT, 'public', f)),
    ];
    expect(files.length).toBeGreaterThan(50);
    const hits: string[] = [];
    for (const f of files) {
      const rel = relative(ROOT, f).split('\\').join('/');
      if (SKIP_FILES.has(rel)) continue;
      const lines = stripComments(readFileSync(f, 'utf8'), rel).split('\n');
      lines.forEach((line, i) => {
        if (!line.includes(DOT)) return;
        if ((ALLOW[rel] || []).some((s) => line.includes(s))) return;
        hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 100)}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
