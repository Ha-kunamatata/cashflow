// public/icon.svg, public/icon-maskable.svg → 앱/스토어용 PNG 아이콘 생성 (node scripts/make-icons.mjs)
// 아이콘 그림 자체는 scripts/brand-icon.mjs에서 만든다.
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';

const svg = await readFile('public/icon.svg');
// 마스커블: 배경을 꽉 채우고 그림을 안전 영역(가운데 원) 안으로 줄인 버전. 런처가 직접 모양을 자른다.
const maskable = await readFile('public/icon-maskable.svg');
// 플레이 스토어 아이콘: 모서리 없는 정사각형 (스토어가 둥글게 자른다), 그림 크기는 앱 아이콘과 같게
const play = Buffer.from(svg.toString().replace('rx="112"', 'rx="0"'));
const grin = await readFile('docs/brand/icon-grin.svg');

const jobs = [
  ['public/icon-192.png', svg, 192],
  ['public/icon-512.png', svg, 512],
  ['public/icon-maskable-512.png', maskable, 512],
  ['public/apple-touch-icon.png', maskable, 180],
  ['public/favicon-32.png', svg, 32],
  ['docs/store/play-icon-512.png', play, 512],
  ['docs/brand/icon-1024.png', svg, 1024],
  ['docs/brand/icon-grin-1024.png', grin, 1024],
];
for (const [out, src, size] of jobs) {
  let img = sharp(src, { density: 384 }).resize(size, size);
  if (out.includes('play-icon')) img = img.flatten({ background: '#1C9A60' });
  await img.png().toFile(out);
  console.log('✓', out);
}
