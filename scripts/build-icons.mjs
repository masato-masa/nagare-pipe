// アプリアイコン: チーズを掲げるネズミ（ChatGPT の絵。scripts/art/mouse-cheese.png）と しずく。  npm run icons
// 蛇口の旧アイコンは 2026-12-11 に差し替えた（ネズミのゲームなのに蛇口に見えるため）。
import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('sharp');

const mouse = await sharp('scripts/art/mouse-cheese.png').toBuffer();
const drop = await sharp('assets-src/cut/drop.png').toBuffer();
const mm = await sharp(mouse).metadata();
const dm = await sharp(drop).metadata();

function bg(size, round) {
  const wave = (y, amp, color, op) =>
    `<path d="M0 ${y} Q ${size * 0.125} ${y - amp} ${size * 0.25} ${y} T ${size * 0.5} ${y} T ${size * 0.75} ${y} T ${size} ${y} V ${size} H 0 Z" fill="${color}" fill-opacity="${op}"/>`;
  const inner = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9f5ff"/><stop offset="1" stop-color="#b9dcf5"/></linearGradient></defs>` +
    `<rect width="${size}" height="${size}" fill="url(#g)"/>` +
    wave(size * 0.80, size * 0.04, '#7fbfe8', 0.55) + wave(size * 0.88, size * 0.04, '#4aa3dc', 0.6);
  if (!round) return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${inner}</svg>`);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><clipPath id="c"><rect x="${size * 0.05}" y="${size * 0.05}" width="${size * 0.9}" height="${size * 0.9}" rx="${size * 0.22}"/></clipPath></defs>` +
      `<rect width="${size}" height="${size}" fill="#f1f6fa"/><g clip-path="url(#c)">${inner}</g>` +
      `<rect x="${size * 0.05}" y="${size * 0.05}" width="${size * 0.9}" height="${size * 0.9}" rx="${size * 0.22}" fill="none" stroke="#8fc2e6" stroke-width="${size * 0.02}"/></svg>`,
  );
}

async function make(size, scale, file, round) {
  const mh = Math.round(size * scale);
  const mw = Math.round((mh * mm.width) / mm.height);
  const m = await sharp(mouse).resize(mw, mh).toBuffer();
  const dh = Math.round(size * 0.17);
  const dw = Math.round((dh * dm.width) / dm.height);
  const d = await sharp(drop).resize(dw, dh).toBuffer();
  const left = Math.round((size - mw) / 2);
  const top = Math.round((size - mh) / 2 - size * 0.02);
  await sharp(bg(size, round))
    .composite([
      { input: d, left: Math.round(size * 0.74), top: Math.round(size * 0.12) },
      { input: d, left: Math.round(size * 0.10), top: Math.round(size * 0.55) },
      { input: m, left, top },
    ])
    .png({ compressionLevel: 9 })
    .toFile(`public/${file}`);
}
await make(192, 0.74, 'icon-192.png', true);
await make(512, 0.74, 'icon-512.png', true);
await make(180, 0.74, 'apple-touch-icon.png', true);
await make(64, 0.74, 'favicon.png', true); // 64px 以下は下の しずくが 縮みすぎるので 同じ構図
await make(512, 0.6, 'icon-maskable-512.png', false);
console.log('icons done');
