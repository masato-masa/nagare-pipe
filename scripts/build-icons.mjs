// アプリアイコン: ChatGPT で 描いた 蛇口としずく（assets-src/cut/ は scripts/slice-art.mjs が 出す）。  npm run icons
import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('sharp');

// 蛇口は 1 枚の 絵（しずく つき）。水色の 地の 中央に 置く。maskable は 外周 20% が 切られる 前提で 小さめ。
const faucet = await sharp('assets-src/cut/faucet.png').toBuffer();
const drop = await sharp('assets-src/cut/drop.png').toBuffer();
const fm = await sharp(faucet).metadata();
const dm = await sharp(drop).metadata();

async function make(size, scale, file) {
  const fh = Math.round(size * scale); // 蛇口の 高さ
  const fw = Math.round((fh * fm.width) / fm.height);
  const f = await sharp(faucet).resize(fw, fh).toBuffer();
  const dh = Math.round(fh * 0.22);
  const dw = Math.round((dh * dm.width) / dm.height);
  const d = await sharp(drop).resize(dw, dh).toBuffer();
  const left = Math.round((size - fw) / 2);
  const top = Math.round((size - fh) / 2);
  // 大きな しずくを 蛇口の 口の 下へ（蛇口の しずくの 下に もう 1 つ 落ちて くる 構図）
  const ring = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="g" cx="50%" cy="42%" r="70%"><stop offset="0" stop-color="#f4f9fd"/><stop offset="1" stop-color="#cfe3f4"/></radialGradient></defs><rect width="${size}" height="${size}" fill="url(#g)"/></svg>`);
  await sharp(ring)
    .composite([
      { input: f, left, top: top - Math.round(size * 0.03) },
      { input: d, left: left + Math.round(fw * 0.1), top: Math.min(size - dh - 2, top + fh - Math.round(dh * 0.35)) },
    ])
    .png({ compressionLevel: 9 })
    .toFile(`public/${file}`);
}
await make(192, 0.62, 'icon-192.png');
await make(512, 0.62, 'icon-512.png');
await make(180, 0.62, 'apple-touch-icon.png');
await make(64, 0.7, 'favicon.png');
await make(512, 0.46, 'icon-maskable-512.png');
console.log('icons done');
