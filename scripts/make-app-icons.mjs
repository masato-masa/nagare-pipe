// アプリアイコンとスプラッシュの元画像を作る。元は public/icon-512.png。
// App Store のアイコンは「透明なし・角丸なし」なので flatten で不透明にする。
import sharp from 'sharp';
const SRC = 'public/icon-512.png';
const { data } = await sharp(SRC).extract({ left: 4, top: 4, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
const bg = { r: data[0], g: data[1], b: data[2] };
const icon = await sharp(SRC).resize(1024, 1024, { kernel: 'lanczos3' }).flatten({ background: bg }).removeAlpha().png().toBuffer();
await sharp(icon).toFile('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
console.log('アイコンを書き出しました 背景', bg);
