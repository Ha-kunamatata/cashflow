// 잘살자 캐릭터 아이콘 (학사모 + 알통 자랑 + 가슴 ㅈㅅㅈ + ₩ 챔피언 벨트)
// node scripts/brand-icon.mjs → public/icon.svg, public/icon-maskable.svg, docs/brand/*.svg
// 그다음 node scripts/make-icons.mjs 로 PNG를 만든다.
import { writeFile, mkdir } from 'node:fs/promises';

const P = { bg1: '#3CC985', bg2: '#1C9A60', fig: '#FFFDF6', cap: '#103B29', gold: '#FFC93C', buckle: '#FFCC3D' };
const G = 10; // 픽토그램 조각 사이 틈 (절반)
const JSJ = 'M6 10H94M50 10 Q48 70 6 104M50 10 Q52 70 94 104M172 8 Q170 68 128 104M172 8 Q174 68 216 104M250 10H338M294 10 Q292 70 250 104M294 10 Q296 70 338 104';
const ARM = 'M196 284 C164 292 124 294 98 290 C78 287 64 274 64 254 C64 232 68 212 76 196 C60 188 56 156 72 144 C88 132 118 134 127 148 C134 160 130 182 116 196 C113 214 113 230 116 244 C122 214 152 200 176 214 C192 223 202 240 204 256 L202 284 Z';
const TORSO = 'M194 230 C208 222 228 220 256 220 C284 220 304 222 318 230 C334 240 338 262 332 290 C326 320 316 350 306 374 L302 396 L210 396 L206 374 C196 350 186 320 180 290 C174 262 178 240 194 230 Z';
// 활짝 웃는 입 (마스크 안: 검정 = 파냄, 흰색 = 이)
const GRIN = (() => {
  const [top, bot, l, r] = [193, 213, 234, 278];
  const mid = (l + r) / 2, cy = (top + bot) / 2;
  const outer = `M${l} ${top} Q${mid} ${top + 4} ${r} ${top} Q${r - 2} ${bot} ${mid} ${bot} Q${l + 2} ${bot} ${l} ${top} Z`;
  return `<path d="${outer}" fill="#000" stroke="#000" stroke-width="3" stroke-linejoin="round"/>
    <path d="${outer}" fill="#fff" transform="translate(${mid} ${cy}) scale(0.9 0.8) translate(${-mid} ${-cy})"/>
    <path d="M${l + 5} ${cy + 1} Q${mid} ${cy + 3} ${r - 5} ${cy + 1}" fill="none" stroke="#000" stroke-width="2.4"/>`;
})();
const won = (cx, cy, s, c, w) => `<g transform="translate(${cx} ${cy}) scale(${s})" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"><polyline points="-15,-15 -8,15 0,-7 8,15 15,-15"/><path d="M-20 -4H20M-18 5H18"/></g>`;
const BELT = `<g transform="translate(256 377) scale(1.2) translate(-256 -377)">
    <rect x="202" y="362" width="108" height="30" rx="8" fill="${P.fig}"/>
    <circle cx="256" cy="377" r="33" fill="${P.bg2}"/>
    <circle cx="256" cy="377" r="29" fill="${P.buckle}"/>${won(256, 377, 0.78, P.cap, 7.4)}</g>`;
const CAP = `<path d="M222 168 C222 152 290 152 290 168 L290 180 C268 172 244 172 222 180 Z" fill="${P.cap}"/>
    <polygon points="256,128 330,152 256,176 182,152" fill="${P.cap}" stroke="${P.cap}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M327 154 L327 184" fill="none" stroke="${P.gold}" stroke-width="5" stroke-linecap="round"/>
    <path d="M321 182 h12 l4 18 h-20 z" fill="${P.gold}" stroke="${P.gold}" stroke-width="3" stroke-linejoin="round"/>`;

function figure(mouth) {
  const side = (t = '') => `<path d="${ARM}" fill="#fff" ${t}/>`;
  const defs = `<mask id="fig" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">
    ${side()}${side('transform="translate(512 0) scale(-1 1)"')}
    <path d="${TORSO}" fill="#fff" stroke="#000" stroke-width="${2 * G}" paint-order="stroke"/>
    <circle cx="256" cy="182" r="35" fill="#fff" stroke="#000" stroke-width="${2 * G}" paint-order="stroke"/>
    ${mouth ? GRIN : ''}
    <path transform="translate(201 262) scale(0.325)" d="${JSJ}" fill="none" stroke="#000" stroke-width="33" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="160" y="350" width="192" height="80" fill="#000"/>
  </mask>`;
  return { defs, body: `<rect width="512" height="512" fill="${P.fig}" mask="url(#fig)"/>${BELT}${CAP}` };
}
export function icon({ rx = 112, scale = 1.12, mouth = false } = {}) {
  const f = figure(mouth);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.bg1}"/><stop offset="1" stop-color="${P.bg2}"/></linearGradient>
  ${f.defs}</defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>
  <g transform="translate(256 256) scale(${scale}) translate(-256 -266)">${f.body}</g>
</svg>
`;
}

await mkdir('docs/brand', { recursive: true });
const out = [
  ['public/icon.svg', icon()],
  ['public/icon-maskable.svg', icon({ rx: 0, scale: 0.9 })],
  ['docs/brand/icon.svg', icon()],
  ['docs/brand/icon-grin.svg', icon({ mouth: true })],
  ['docs/brand/icon-grin-maskable.svg', icon({ rx: 0, scale: 0.9, mouth: true })],
];
for (const [p, s] of out) { await writeFile(p, s); console.log('✓', p); }
