// 絵は ChatGPT で 描いた 部品シート（assets-src/nagare-parts.png）を scripts/slice-art.mjs で 切った WebP（public/art/）。
// ここは それを 盤の 上に 並べる 文字列を 作る だけ（SVG を 描き起こしては いない）。猫・キャラクターは 使わない。
//
// 部品: 真鍮の ジョイント（空 / 水が 満ちた）・蛇口（入口）・排水口（出口）・ガラスパイプ（空 / 水）・木の ふだ・しずく・赤い バルブ。
// ガラスパイプは 左の 金具 / まんなか / 右の 金具 の 3 分割で、まんなかだけ 伸ばす。木の ふだは 9 分割。

export const WATER = '#6ec6f0';
export const WATER_DEEP = '#3fa6dc';
export const INK = '#3b2a3c';
export const BAD = '#d12f3a';
export const HINT = '#ff9d2e';
export const STAGE = '#eaf1f8';

const BASE = import.meta.env.BASE_URL;
export const artUrl = (name: string): string => `${BASE}art/${name}.webp`;

// slice-art.mjs が 出力する 寸法（[幅, 高さ, 金具の幅 / 角の大きさ]）
const SZ = {
  joint: [168, 160],
  'joint-full': [168, 157],
  faucet: [175, 200],
  drain: [168, 134],
  drop: [91, 128],
  valve: [128, 121],
  pipe: [217, 96, 43],
  plaque: [128, 71, 22],
} as const;

/** 先に 読みこんでおく（盤を 作り直しても ちらつかない） */
export function preloadArt(): void {
  const names = ['joint', 'joint-full', 'faucet', 'drain', 'drop', 'valve', 'pipe-full-l', 'pipe-full-m', 'pipe-full-r', 'pipe-empty-l', 'pipe-empty-m', 'pipe-empty-r'];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) names.push(`plaque-${r}${c}`);
  for (const n of names) new Image().src = artUrl(n);
}

const f = (n: number): string => (Math.round(n * 100) / 100).toString();
const image = (name: string, x: number, y: number, w: number, h: number, extra = ''): string =>
  `<image href="${artUrl(name)}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" preserveAspectRatio="none" ${extra}/>`;

/** ジョイント（中心が 原点）。幅 = w */
export function jointHtml(w: number, full: boolean): string {
  const [iw, ih] = full ? SZ['joint-full'] : SZ.joint;
  const h = (w * ih) / iw;
  return image(full ? 'joint-full' : 'joint', -w / 2, -h / 2, w, h);
}
/** 蛇口（入口）。中心が 原点 */
export function faucetHtml(w: number): string {
  const [iw, ih] = SZ.faucet;
  const h = (w * ih) / iw;
  return image('faucet', -w / 2, -h / 2, w, h);
}
/** 排水口（出口）。中心が 原点 */
export function drainHtml(w: number): string {
  const [iw, ih] = SZ.drain;
  const h = (w * ih) / iw;
  return image('drain', -w / 2, -h / 2, w, h);
}
/** しずく。中心が 原点 */
export function dropHtml(w: number, extra = ''): string {
  const [iw, ih] = SZ.drop;
  const h = (w * ih) / iw;
  return image('drop', -w / 2, -h / 2, w, h, extra);
}
/** ガラスパイプ（中心が 原点、x 方向に 長さ len、太さ T）。両端の 金具は 縦横比を 保ち、まんなかだけ 伸ばす */
export function pipeHtml(len: number, T: number, full: boolean): string {
  const [iw, ih, cap0] = SZ.pipe;
  void iw;
  const cap = Math.min((T * cap0) / ih, len / 2 - 1);
  const n = full ? 'pipe-full' : 'pipe-empty';
  const x0 = -len / 2;
  return (
    image(`${n}-m`, x0 + cap - 0.6, -T / 2, len - 2 * cap + 1.2, T) +
    image(`${n}-l`, x0, -T / 2, cap + 0.6, T) +
    image(`${n}-r`, len / 2 - cap - 0.6, -T / 2, cap + 0.6, T)
  );
}
/** 木の ふだ（中心が 原点、幅 w、高さ h）。角（ねじ）は 縮尺を 保ち、辺と 中だけ 伸ばす */
export function plaqueHtml(w: number, h: number): string {
  const [pw, , c0] = SZ.plaque;
  const c = (c0 * w) / pw;
  const cx = [-w / 2, -w / 2 + c, w / 2 - c, w / 2];
  const cy = [-h / 2, -h / 2 + c, h / 2 - c, h / 2];
  const o = 0.4; // つなぎ目の すきまを 消す
  let s = '';
  for (let r = 0; r < 3; r++)
    for (let k = 0; k < 3; k++) {
      const x = cx[k]! - (k > 0 ? o : 0);
      const y = cy[r]! - (r > 0 ? o : 0);
      const ww = cx[k + 1]! - cx[k]! + (k > 0 ? o : 0) + (k < 2 ? o : 0);
      const hh = cy[r + 1]! - cy[r]! + (r > 0 ? o : 0) + (r < 2 ? o : 0);
      s += image(`plaque-${r}${k}`, x, y, ww, hh);
    }
  return s;
}

/** 点に 向かう 矢じり（先が (x,y)、向き = 角度 ang）。水の 向きを 示す 記号 */
export function arrowHead(x: number, y: number, ang: number, size: number, color: string): string {
  const a = (ang * 180) / Math.PI;
  return `<path d="M${-size} ${-size * 0.62} L0 0 L${-size} ${size * 0.62} Z" transform="translate(${x} ${y}) rotate(${a})" fill="${color}" stroke="#fff" stroke-width="1.4" stroke-linejoin="round" paint-order="stroke" />`;
}

const wrap = (w: number, h: number, body: string, cls = ''): string => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" class="${cls}">${body}</svg>`;

/** ホームの 絵: 蛇口から しずくが 落ち、ジョイント → 水の パイプ → 排水口へ 流れる */
export function heroHtml(): string {
  const u = (n: string): string => artUrl(n);
  return (
    `<div class="hero-art" aria-hidden="true">` +
    `<img class="hero-faucet" src="${u('faucet')}" alt="" />` +
    `<img class="hero-drop" src="${u('drop')}" alt="" />` +
    `<img class="hero-joint" src="${u('joint-full')}" alt="" />` +
    `<div class="hero-pipe"><img src="${u('pipe-full-l')}" alt="" /><img class="m" src="${u('pipe-full-m')}" alt="" /><img src="${u('pipe-full-r')}" alt="" /><img class="hero-bead" src="${u('drop')}" alt="" /></div>` +
    `<img class="hero-drain" src="${u('drain')}" alt="" />` +
    `</div>`
  );
}

/** 遊びかたの 小さな 絵 */
export function pieceSvg(kind: 'node' | 'pipe' | 'water' | 'note' | 'hint'): string {
  const base = (b: string): string => wrap(40, 40, b, 'lg-svg');
  const txt = (s: string, y: number, size: number, extra = ''): string =>
    `<text x="0" y="${y}" text-anchor="middle" font-size="${size}" font-weight="800" fill="${INK}" ${extra}>${s}</text>`;
  if (kind === 'node') return base(`<g transform="translate(20 20)">${jointHtml(36, false)}${txt('A', 5.5, 14, 'stroke="#fff" stroke-width="3" paint-order="stroke"')}</g>`);
  if (kind === 'pipe') return base(`<g transform="translate(20 20)">${pipeHtml(38, 18, true)}</g>`);
  if (kind === 'water') return base(`<g transform="translate(20 20)">${plaqueHtml(38, 24)}${txt('6', 5.6, 15)}</g>`);
  if (kind === 'note') return base(`<g transform="translate(20 20)">${plaqueHtml(38, 28)}${txt('2 3 5', -1, 8.5)}${txt('7 8', 9, 8.5)}</g>`);
  return base(`<circle cx="20" cy="20" r="14" fill="none" stroke="${HINT}" stroke-width="3" stroke-dasharray="5 4" />`);
}

/** あそびかたの 例（点 A に 入口から 5、出口へ 2 と 3） */
export function demoSvg(): string {
  const txt = (x: number, y: number, s: string, size = 13): string => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" font-weight="800" fill="${INK}">${s}</text>`;
  const pipe = (x1: number, y1: number, x2: number, y2: number): string => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const a = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    return `<g transform="translate(${(x1 + x2) / 2} ${(y1 + y2) / 2}) rotate(${a})">${pipeHtml(len, 14, true)}</g>`;
  };
  const tag = (x: number, y: number, s: string): string => `<g transform="translate(${x} ${y})">${plaqueHtml(26, 17)}${txt(0, 4.6, s, 12)}</g>`;
  const body =
    pipe(12, 40, 52, 40) +
    pipe(52, 40, 100, 14) +
    pipe(52, 40, 100, 66) +
    `<g transform="translate(52 40)">${jointHtml(30, true)}${txt(0, 4.8, 'A', 13).replace('fill=', 'stroke="#fff" stroke-width="3" paint-order="stroke" fill=')}</g>` +
    tag(24, 40, '5') +
    tag(78, 27, '2') +
    tag(78, 53, '3');
  return `<svg class="demo" viewBox="0 0 112 80" aria-label="入る 5 ＝ 出る 2 ＋ 3">${body}</svg><p class="demo-cap">入る 5 ＝ 出る 2 ＋ 3</p>`;
}
