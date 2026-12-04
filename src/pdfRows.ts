// ════════════════════════════════════════════════════════
// pdfRows.ts — 은행, 카드사 거래내역 PDF를 표(행 배열)로
//  PDF에는 '표'가 없고 글자 조각과 그 위치만 있다. 그래서
//   1) 같은 높이의 글자를 한 줄로 묶고, 가까운 글자는 한 칸으로 합친다
//   2) '거래일시, 금액' 같은 머리글 줄을 찾아 칸의 가로 위치를 기준으로 삼는다
//   3) 각 줄의 칸을 가장 가까운 머리글 칸에 넣는다 (빈 칸이 있어도 열이 밀리지 않게)
//   4) 날짜로 시작하지 않는 줄(길어서 두 줄이 된 내용, 시간)은 가장 가까운 거래 줄에 붙인다
// ════════════════════════════════════════════════════════
import { detectColumns, parseDateTime, ImportError } from './bankImport';

export interface PdfItem {
  str: string;
  x: number;
  y: number; // 페이지 아래에서 위로 (PDF 좌표)
  w: number;
  h: number;
}

interface Cell { text: string; x0: number; x1: number }
interface Line { y: number; h: number; cells: Cell[] }

export class PdfPasswordError extends ImportError {
  constructor(public wrong: boolean) {
    super(wrong ? '비밀번호가 맞지 않아요' : '비밀번호가 걸린 PDF예요');
    // 빌드하면 클래스 이름이 줄어들어서 화면 쪽은 이 이름으로 알아본다
    this.name = 'PdfPasswordError';
  }
}

const numish = (t: string) => /^[-+(]?[\d,.:/-]+\)?(원)?$/.test(t.trim());
const amountish = (t: string) => /^[-+(]?(\d{1,3}(,\d{3})+|\d+)\)?(원)?$/.test(t.trim());
/** 글자 폭 어림 (한글, 한자는 숫자, 영문의 두 배쯤) */
const charW = (ch: string) => (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af\u4e00-\u9fff]/.test(ch) ? 1 : 0.55);

/**
 * pdf.js는 가까운 칸을 '500,000 올리브영 명동'처럼 한 조각으로 줄 때가 있다.
 * 큰 공백, 숫자와 글자 사이 공백, 금액과 금액 사이 공백에서 조각을 나눈다.
 * (날짜와 시간 '2026.10.01 09:00'은 둘 다 금액 모양이 아니라 붙어 있는다)
 */
export function splitItem(it: PdfItem): PdfItem[] {
  const str = it.str;
  const toks = [...str.matchAll(/\S+/g)].map((m) => ({ t: m[0], at: m.index! }));
  if (toks.length < 2) return [it];
  const groups: { t: string; at: number; end: number }[] = [];
  for (const tk of toks) {
    const g = groups[groups.length - 1];
    const end = tk.at + tk.t.length;
    if (g) {
      const space = str.slice(g.end, tk.at);
      const lastTok = g.t.split(' ').pop()!;
      const cut = space.length >= 2 || numish(lastTok) !== numish(tk.t) || (amountish(lastTok) && amountish(tk.t));
      if (!cut) { g.t += ' ' + tk.t; g.end = end; continue; }
    }
    groups.push({ t: tk.t, at: tk.at, end });
  }
  if (groups.length < 2) return [{ ...it, str: str.trim() }];
  const weights = [...str].map(charW);
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const xAt = (i: number) => it.x + (weights.slice(0, i).reduce((a, b) => a + b, 0) / total) * it.w;
  return groups.map((g) => ({ ...it, str: g.t, x: xAt(g.at), w: xAt(g.end) - xAt(g.at) }));
}

/** 한 페이지의 글자 조각 → 줄 목록 (위에서 아래로) */
export function itemsToLines(items: PdfItem[]): Line[] {
  const its = items.filter((i) => i.str.trim()).flatMap(splitItem).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; h: number; items: PdfItem[] }[] = [];
  for (const it of its) {
    const h = it.h || 8;
    const ln = lines.find((l) => Math.abs(l.y - it.y) <= Math.max(1.5, Math.min(l.h, h) * 0.45));
    if (ln) { ln.items.push(it); ln.h = Math.max(ln.h, h); }
    else lines.push({ y: it.y, h, items: [it] });
  }
  return lines
    .sort((a, b) => b.y - a.y)
    .map((l) => {
      const sorted = l.items.sort((a, b) => a.x - b.x);
      const cells: Cell[] = [];
      for (const it of sorted) {
        const last = cells[cells.length - 1];
        // 띄어쓰기 한 번 정도로 가까우면 같은 칸. 단 금액, 날짜 같은 숫자와 글자 사이는
        // 표 안쪽 여백만큼만 떨어져 있어도 다른 칸으로 본다 ('500,000' | '올리브영')
        const gap = last ? it.x - last.x1 : Infinity;
        if (last && (gap < l.h * 0.3 || (gap < l.h * 0.5 && !numish(last.text) && !numish(it.str)))) {
          last.text += (it.x - last.x1 > l.h * 0.15 ? ' ' : '') + it.str.trim();
          last.x1 = Math.max(last.x1, it.x + it.w);
        } else {
          cells.push({ text: it.str.trim(), x0: it.x, x1: it.x + it.w });
        }
      }
      return { y: l.y, h: l.h, cells };
    });
}

const isHeader = (texts: string[]) => detectColumns([texts]) != null;

/** 두 줄에 걸친 머리글('찾으신\n금액')을 가로로 겹치는 칸끼리 합친다 */
function mergeLines(a: Line, b: Line): Line {
  const cells = a.cells.map((c) => ({ ...c }));
  for (const c of b.cells) {
    const hit = cells.find((x) => Math.min(x.x1, c.x1) - Math.max(x.x0, c.x0) > -2);
    if (hit) { hit.text += c.text; hit.x0 = Math.min(hit.x0, c.x0); hit.x1 = Math.max(hit.x1, c.x1); }
    else cells.push({ ...c });
  }
  cells.sort((p, q) => p.x0 - q.x0);
  return { y: a.y, h: Math.max(a.h, b.h), cells };
}

function findHeader(lines: Line[]): { idx: number; span: number; line: Line } | null {
  for (let i = 0; i < lines.length; i++) {
    if (isHeader(lines[i].cells.map((c) => c.text))) return { idx: i, span: 1, line: lines[i] };
    const nx = lines[i + 1];
    if (nx && lines[i].y - nx.y < Math.max(lines[i].h, nx.h) * 2.2) {
      const m = mergeLines(lines[i], nx);
      if (isHeader(m.cells.map((c) => c.text))) return { idx: i, span: 2, line: m };
    }
  }
  return null;
}

/**
 * 페이지마다의 글자 조각 → 표.
 * 첫 행은 머리글, 그다음부터 거래 한 건이 한 행이다.
 */
export function pagesToRows(pages: PdfItem[][]): string[][] {
  let header: Line | null = null;
  let headerTexts: string[] = [];
  const out: string[][] = [];
  let anyText = false;

  for (const items of pages) {
    const lines = itemsToLines(items);
    if (lines.length) anyText = true;
    const found = findHeader(lines);
    let start = 0;
    if (found) {
      if (!header) { header = found.line; headerTexts = header.cells.map((c) => c.text); }
      start = found.idx + found.span;
    } else if (!header) continue;
    const H = header!;
    const n = H.cells.length;
    const centers = H.cells.map((c) => (c.x0 + c.x1) / 2);
    const nearestOf = (cx: number, ks: number[]) => ks.reduce((b, k) => (Math.abs(centers[k] - cx) < Math.abs(centers[b] - cx) ? k : b), ks[0]);
    // 칸 경계는 글자가 하나도 지나가지 않는 세로 빈 줄이다.
    // 숫자는 오른쪽, 글은 왼쪽, 머리글은 가운데 정렬이라 위치만으로는 칸이 밀린다.
    const body = lines.slice(start);
    const spans = [...H.cells, ...body.flatMap((l) => l.cells)]
      .map((c) => [c.x0, c.x1] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    const segs: [number, number][] = [];
    for (const [a0, a1] of spans) {
      const last = segs[segs.length - 1];
      if (last && a0 <= last[1] + 1) last[1] = Math.max(last[1], a1);
      else segs.push([a0, a1]);
    }
    const segOf = (x0: number, x1: number) => segs.findIndex(([s0, s1]) => x0 >= s0 - 1 && x1 <= s1 + 1);
    const headsIn = new Map<number, number[]>();
    H.cells.forEach((c, k) => { const g = segOf(c.x0, c.x1); headsIn.set(g, [...(headsIn.get(g) || []), k]); });
    const all = H.cells.map((_, k) => k);
    const colOf = (c: Cell) => {
      const cx = (c.x0 + c.x1) / 2;
      const ks = headsIn.get(segOf(c.x0, c.x1));
      return nearestOf(cx, ks && ks.length ? ks : all);
    };
    const cols = detectColumns([headerTexts])!;
    const numeric = new Set([cols.out, cols.in, cols.amount, cols.balance].filter((k) => k >= 0));

    // 줄마다 칸에 나눠 넣는다
    const placed = body.map((l) => {
      const row: string[] = Array(n).fill('');
      for (const c of l.cells) {
        const k = colOf(c);
        row[k] = row[k] ? `${row[k]} ${c.text}` : c.text;
      }
      return { y: l.y, h: l.h, row };
    });
    // 같은 머리글이 페이지마다 다시 나오면 건너뛴다
    const isRepeat = (r: string[]) => r.join('|').replace(/\s/g, '') === headerTexts.join('|').replace(/\s/g, '');
    const records = placed.filter((p) => !isRepeat(p.row) && parseDateTime(p.row[cols.date] || '') != null);
    const headerY = found ? found.line.y : null;
    for (const p of placed) {
      if (records.includes(p) || isRepeat(p.row)) continue;
      // 가장 가까운 거래 줄 (위아래 모두), 너무 멀면 머리말, 꼬리말로 보고 버린다
      let near: (typeof placed)[number] | null = null, dist = Infinity;
      for (const r of records) {
        const d = Math.abs(r.y - p.y);
        if (d < dist || (d === dist && r.y > p.y)) { near = r; dist = d; }
      }
      if (!near || dist > Math.max(near.h, p.h) * 2.6) continue;
      // 머리글 바로 밑에 붙은 줄('시간')은 머리글의 일부다
      if (headerY != null && p.y < headerY && headerY - p.y < dist) continue;
      // 금액 칸에 이미 값이 있는데 또 숫자가 오면 합계 줄 같은 것이니 통째로 버린다
      if (p.row.some((v, k) => v && numeric.has(k) && near!.row[k])) continue;
      p.row.forEach((v, k) => {
        if (!v) return;
        // 위에 있던 줄은 앞에, 아래 줄은 뒤에 붙인다
        near!.row[k] = near!.row[k] ? (p.y > near!.y ? `${v} ${near!.row[k]}` : `${near!.row[k]} ${v}`) : v;
      });
    }
    for (const r of records) out.push(r.row);
  }

  if (!anyText) throw new ImportError('글자가 없는 PDF예요. 스캔하거나 사진으로 만든 파일은 읽을 수 없어요. 은행 앱에서 엑셀이나 PDF로 다시 내려받아 주세요.');
  if (!header) throw new ImportError('PDF에서 거래내역 표를 찾지 못했어요. 날짜와 금액 열이 있는 거래내역서인지 확인해 주세요.');
  return [headerTexts, ...out];
}

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let _pdfjs: Promise<PdfJs> | null = null;

/** pdf.js는 1MB가 넘어서 PDF를 처음 열 때만 불러온다 */
async function loadPdfJs(): Promise<PdfJs> {
  if (!_pdfjs) {
    _pdfjs = Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    });
    _pdfjs.catch(() => { _pdfjs = null; });
  }
  return _pdfjs;
}

/** PDF 바이트 → 페이지별 글자 조각 */
export async function pdfToItems(bytes: Uint8Array, password?: string, lib?: PdfJs): Promise<PdfItem[][]> {
  const pdfjs = lib || (await loadPdfJs());
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    password,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    stopAtErrors: false,
    // 국내 은행 PDF가 자주 쓰는 한글 CMap만 public/pdfjs-cmaps에 담아 둔다
    ...(lib ? {} : { cMapUrl: `${import.meta.env.BASE_URL}pdfjs-cmaps/`, cMapPacked: true }),
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const err = e as { name?: string; code?: number };
    if (err?.name === 'PasswordException') throw new PdfPasswordError(err.code === 2);
    throw new ImportError('PDF를 열지 못했어요. 파일이 손상됐을 수 있어요.');
  }
  const pages: PdfItem[][] = [];
  const max = Math.min(doc.numPages, 60);
  for (let p = 1; p <= max; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items: PdfItem[] = [];
    for (const it of tc.items as { str?: string; transform?: number[]; width?: number; height?: number }[]) {
      if (!it.str || !it.transform) continue;
      const [a, b, , d, e, f] = it.transform;
      // 회전된 글자(세로 워터마크 등)는 표가 아니다
      if (Math.abs(b) > Math.abs(a) * 0.2) continue;
      items.push({ str: it.str, x: e, y: f, w: it.width || 0, h: Math.abs(it.height || d) || 8 });
    }
    pages.push(items);
    page.cleanup();
  }
  await doc.destroy();
  return pages;
}

export async function pdfToRows(bytes: Uint8Array, password?: string): Promise<string[][]> {
  return pagesToRows(await pdfToItems(bytes, password));
}
