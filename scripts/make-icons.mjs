// public/icon.svg → 앱/스토어용 PNG 아이콘 생성 (node scripts/make-icons.mjs)
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';

const svg = await readFile('public/icon.svg');
// 마스커블 아이콘: 모서리 둥글기 없이 배경을 꽉 채운 버전 (런처가 직접 마스크를 씌움)
const maskable = Buffer.from(svg.toString().replace('rx="112"', 'rx="0"'));

const jobs = [
  ['public/icon-192.png', svg, 192],
  ['public/icon-512.png', svg, 512],
  ['public/icon-maskable-512.png', maskable, 512],
  ['public/apple-touch-icon.png', maskable, 180],
  ['public/favicon-32.png', svg, 32],
];
for (const [out, src, size] of jobs) {
  await sharp(src, { density: 384 }).resize(size, size).png().toFile(out);
  console.log('✓', out);
}
