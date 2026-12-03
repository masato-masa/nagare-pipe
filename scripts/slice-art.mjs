// ChatGPT に描かせた 3x3 の部品シート（assets-src/nagare-parts.png）を、部品ごとの WebP に切り出す。  npm run art
//
// 目分量で並んだ絵なので、等分せずに「アルファの連結成分」で切る。
//  1. アルファ >= 24 の連結成分を全体で求め、面積の小さいもの（シート縁のノイズ片）を捨てる
//  2. 残りを、中心の位置で 3x3 のどの枠に属するかに振り分ける（蛇口のしずくは枠をまたぐので、等分では切れない）
//  3. 枠ごとに外接矩形で切り、成分の外にあるにじみ（低アルファの赤・黄の点）は透明にする
//  4. ガラスパイプは 左の金具・まんなか・右の金具 の 3 枚に割る（9-slice の 3 分割。まんなかだけ伸ばす）
//  5. 木のふだは 9 分割して、盤の上で大きさを変えても金具のねじが潰れないようにする
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const SRC = 'assets-src/nagare-parts.png';
const OUT = 'public/art';
const ALPHA_MIN = 24; // 連結成分に数える しきい値
const AREA_MIN = 1500; // これより 小さい 成分は ノイズ
const COL_EDGES = [0, 512, 1024, 1536];
const ROW_EDGES = [0, 375, 680, 1024]; // 蛇口のしずくが 345 まで、2 行目は 385 から
const NAMES = [
  ['joint', 'joint-full', 'faucet'],
  ['drain', 'pipe-full', 'pipe-empty'],
  ['drop', 'valve', 'plaque'],
];

mkdirSync(OUT, { recursive: true });
const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
const A = (i) => data[i * 4 + 3];

// 連結成分（8 近傍）
const label = new Int32Array(W * H).fill(-1);
const comps = [];
const stack = [];
for (let s = 0; s < W * H; s++) {
  if (label[s] >= 0 || A(s) < ALPHA_MIN) continue;
  const id = comps.length;
  let area = 0, sx = 0, sy = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
  stack.push(s);
  label[s] = id;
  while (stack.length) {
    const p = stack.pop();
    const x = p % W, y = (p / W) | 0;
    area++; sx += x; sy += y;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const q = ny * W + nx;
      if (label[q] >= 0 || A(q) < ALPHA_MIN) continue;
      label[q] = id;
      stack.push(q);
    }
  }
  comps.push({ id, area, cx: sx / area, cy: sy / area, x0, y0, x1, y1 });
}
const keep = comps.filter((c) => c.area >= AREA_MIN);
console.log(`連結成分 ${comps.length} 個 → ノイズを捨てて ${keep.length} 個`);

const cellOf = (c) => [COL_EDGES.findIndex((e, i) => c.cx >= e && c.cx < COL_EDGES[i + 1]), ROW_EDGES.findIndex((e, i) => c.cy >= e && c.cy < ROW_EDGES[i + 1])];
const parts = {};
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) parts[NAMES[r][c]] = { ids: new Set(), x0: W, y0: H, x1: 0, y1: 0 };
for (const c of keep) {
  const [col, row] = cellOf(c);
  const p = parts[NAMES[row][col]];
  p.ids.add(c.id);
  p.x0 = Math.min(p.x0, c.x0); p.y0 = Math.min(p.y0, c.y0); p.x1 = Math.max(p.x1, c.x1); p.y1 = Math.max(p.y1, c.y1);
}

// 部品ごとに 切って、成分の外を 透明にする
const PAD = 2;
const cut = {};
for (const [name, p] of Object.entries(parts)) {
  const x0 = Math.max(0, p.x0 - PAD), y0 = Math.max(0, p.y0 - PAD);
  const w = Math.min(W, p.x1 + PAD + 1) - x0, h = Math.min(H, p.y1 + PAD + 1) - y0;
  const buf = Buffer.alloc(w * h * 4);
  // 成分から 2px 以内の画素だけ 残す（縁のにじみは 残し、離れたノイズは 消す）
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let ok = false;
    for (let dy = -2; dy <= 2 && !ok; dy++) for (let dx = -2; dx <= 2 && !ok; dx++) {
      const nx = x0 + x + dx, ny = y0 + y + dy;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H && p.ids.has(label[ny * W + nx])) ok = true;
    }
    const si = ((y0 + y) * W + (x0 + x)) * 4;
    if (!ok || data[si + 3] < 6) continue;
    buf[(y * w + x) * 4] = data[si];
    buf[(y * w + x) * 4 + 1] = data[si + 1];
    buf[(y * w + x) * 4 + 2] = data[si + 2];
    buf[(y * w + x) * 4 + 3] = data[si + 3];
  }
  cut[name] = { buf, w, h };
  console.log(`${name.padEnd(10)} ${w}x${h}`);
}

// アイコン用に 切り出したままの 大きさ（縮小も 加工も していない）の PNG を 残す（scripts/build-icons.mjs が 使う）
mkdirSync('assets-src/cut', { recursive: true });
for (const name of ['faucet', 'drop']) await sharp(cut[name].buf, { raw: { width: cut[name].w, height: cut[name].h, channels: 4 } }).png().toFile(`assets-src/cut/${name}.png`);

const img = (name) => sharp(cut[name].buf, { raw: { width: cut[name].w, height: cut[name].h, channels: 4 } });
const save = async (s, file) => {
  const out = await s.webp({ quality: 88, alphaQuality: 100, effort: 6 }).toBuffer();
  await sharp(out).toFile(`${OUT}/${file}.webp`);
  return out.length;
};
const sizes = {};

// 単体の部品: 盤での 最大 表示（約 50px × 3 倍）に 足りる 大きさに そろえる
const SINGLE = { joint: 168, 'joint-full': 168, faucet: 200, drain: 168, drop: 128, valve: 128 };
const meta = {};
for (const [name, long] of Object.entries(SINGLE)) {
  const { w, h } = cut[name];
  const k = long / Math.max(w, h);
  const rw = Math.round(w * k), rh = Math.round(h * k);
  const out = await img(name).resize(rw, rh).webp({ quality: 88, alphaQuality: 100, effort: 6 }).toBuffer();
  await sharp(out).toFile(`${OUT}/${name}.webp`);
  sizes[name] = out.length;
  meta[name] = [rw, rh];
}

// ガラスパイプ: 高さ 96px に そろえて、左の金具 / まんなか / 右の金具 に 割る
const PIPE_H = 96;
const CAP_FRAC = 0.2; // 金具の 幅（全長に対する 割合）。目で 見て 決めた 値（下で 確かめる）
for (const name of ['pipe-full', 'pipe-empty']) {
  const { w, h } = cut[name];
  const k = PIPE_H / h;
  const rw = Math.round(w * k);
  const full = await img(name).resize(rw, PIPE_H).png().toBuffer();
  const cap = Math.round(rw * CAP_FRAC);
  // まんなかは、泡や 反射が 無い 細い 帯（中央の 12px）だけを 使い、横に 伸ばす
  const midW = 12;
  const mx = Math.round((rw - midW) / 2);
  const pieces = { l: [0, cap], m: [mx, midW], r: [rw - cap, cap] };
  for (const [k2, [x, ww]] of Object.entries(pieces)) {
    const out = await sharp(full).extract({ left: x, top: 0, width: ww, height: PIPE_H }).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toBuffer();
    await sharp(out).toFile(`${OUT}/${name}-${k2}.webp`);
    sizes[`${name}-${k2}`] = out.length;
  }
  meta[name] = [rw, PIPE_H, cap];
}

// 木のふだ: 幅 128px に そろえて 9 分割（角 = ねじの 金具は そのまま、辺と 中だけ 伸ばす）
{
  const { w, h } = cut.plaque;
  const PW = 128;
  const ph = Math.round((h * PW) / w);
  const full = await img('plaque').resize(PW, ph).png().toBuffer();
  const C = 22; // 角の 大きさ（ねじが 入る）
  const xs = [0, C, PW - C, PW], ys = [0, C, ph - C, ph];
  let total = 0;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const out = await sharp(full).extract({ left: xs[c], top: ys[r], width: xs[c + 1] - xs[c], height: ys[r + 1] - ys[r] }).webp({ quality: 90, alphaQuality: 100, effort: 6 }).toBuffer();
    await sharp(out).toFile(`${OUT}/plaque-${r}${c}.webp`);
    total += out.length;
  }
  sizes['plaque-9'] = total;
  meta.plaque = [PW, ph, C];
}

console.log('\nメタ（コードに 写す 寸法）');
console.log(JSON.stringify(meta));
console.log('\n容量');
let sum = 0;
for (const [k, v] of Object.entries(sizes)) { console.log(`${k.padEnd(12)} ${(v / 1024).toFixed(1)} KB`); if (k !== 'plaque-9') sum += v; }
console.log(`合計 ${(sum / 1024).toFixed(1)} KB（plaque 全体を 含み、9 分割は 別カウント）`);
