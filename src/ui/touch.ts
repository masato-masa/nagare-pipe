// タッチの 判定（画面に 依存しない 純粋な 部分）。game.ts と 測定（scripts/touch-sim.ts）が 同じ ものを 使う。
//   辺を えらぶ（タップ）: 動きが TAP_PX 以内なら タップ。触って いる あいだの 重心に いちばん 近い 辺（管の 線分までの 距離）を えらぶ。
//     R px より 遠ければ えらばない。1 番目と 2 番目が DEAD px 以内の ときは 迷うので えらばない（誤爆より 不発 の ほうが よい）。
//   数字ボタン: 触って いる あいだの 重心に いちばん 近い ボタン（ボタンの 外 PAD px まで）。
// ?naive は 最初の 素朴な 方式（指を はなした 点が 札・管の 細い 当たりの 中に あれば その 辺 / ボタンの 中に あれば その ボタン）。測定の「前」。
const q = typeof location === 'undefined' ? '' : location.search;
export const MODE: 'naive' | 'new' = /[?&]naive\b/.test(q) ? 'naive' : 'new';

export interface Tune {
  NAIVE: boolean;
  TAP_PX: number; // これ 以内 なら タップ（素朴は 無制限）
  R: number; // 辺を えらべる 距離（px）
  DEAD: number; // 1 番目と 2 番目の 差が これ 以内なら えらばない
  PAD: number; // ボタンの 外 まで えらべる 距離
}
export const TUNES: Record<string, Tune> = {
  naive: { NAIVE: true, TAP_PX: 1e9, R: 6, DEAD: 0, PAD: 0 },
  new: { NAIVE: false, TAP_PX: 48, R: 26, DEAD: 4, PAD: 6 },
};
export const tuneNow = (): Tune => TUNES[MODE]!;

export interface Geo {
  seg: [number, number, number, number][]; // 辺ごとの 管の 線分（x1,y1,x2,y2）
  tag: [number, number][]; // 辺ごとの ふだの 中心
  tagW: number; // ふだの 大きさ（素朴な 判定の 当たり）
  tagH: number;
}

export function distSeg(px: number, py: number, s: [number, number, number, number]): number {
  const dx = s[2] - s[0];
  const dy = s[3] - s[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - s[0]) * dx + (py - s[1]) * dy) / l2)) : 0;
  return Math.hypot(px - (s[0] + t * dx), py - (s[1] + t * dy));
}

/** 点(x,y) で えらぶ 辺。なければ -1 */
export function pickEdge(x: number, y: number, g: Geo, tune: Tune): number {
  if (tune.NAIVE) {
    // 札の 中、または 管の 細い 当たり（6px）の 中。重なれば 先に ある 辺
    for (let i = 0; i < g.seg.length; i++) {
      const t = g.tag[i]!;
      if (Math.abs(x - t[0]) <= g.tagW / 2 && Math.abs(y - t[1]) <= g.tagH / 2) return i;
    }
    for (let i = 0; i < g.seg.length; i++) if (distSeg(x, y, g.seg[i]!) <= tune.R) return i;
    return -1;
  }
  let b1 = 1e9;
  let b2 = 1e9;
  let bi = -1;
  for (let i = 0; i < g.seg.length; i++) {
    const t = g.tag[i]!;
    // 札の 中は 管より 近い ものと みなす（札の 外周 まで の 距離を 引く）
    const dt = Math.max(0, Math.hypot(x - t[0], y - t[1]) - Math.max(g.tagW, g.tagH) * 0.35);
    const d = Math.min(distSeg(x, y, g.seg[i]!), dt + 2);
    if (d < b1) {
      b2 = b1;
      b1 = d;
      bi = i;
    } else if (d < b2) b2 = d;
  }
  if (bi < 0 || b1 > tune.R) return -1;
  if (b2 - b1 < tune.DEAD && b1 > 4) return -1;
  return bi;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const rectDist = (x: number, y: number, r: Rect): number => Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.y - y, 0, y - (r.y + r.h)));
/** 点(x,y) で えらぶ ボタン。なければ -1 */
export function pickButton(x: number, y: number, rects: Rect[], tune: Tune): number {
  if (tune.NAIVE) return rects.findIndex((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  let bi = -1;
  let bd = 1e9;
  let bc = 1e9;
  rects.forEach((r, i) => {
    const d = rectDist(x, y, r);
    const c = Math.hypot(x - (r.x + r.w / 2), y - (r.y + r.h / 2));
    if (d < bd - 1e-9 || (Math.abs(d - bd) < 1e-9 && c < bc)) (bd = d, (bc = c), (bi = i));
  });
  return bd <= tune.PAD ? bi : -1;
}

/** 指 1 本ぶんの 動き。重心と 動いた 距離を 持つ。 */
export class Tap {
  private x0: number;
  private y0: number;
  private sx: number;
  private sy: number;
  private n = 1;
  far = 0;
  private tune: Tune;
  constructor(x: number, y: number, tune: Tune = tuneNow()) {
    this.tune = tune;
    this.x0 = this.sx = x;
    this.y0 = this.sy = y;
  }
  move(x: number, y: number): void {
    this.sx += x;
    this.sy += y;
    this.n++;
    this.far = Math.max(this.far, Math.hypot(x - this.x0, y - this.y0));
  }
  /** 指を はなす。タップなら 判定に 使う 点（素朴は はなした 点、今の 方式は 重心）、そうでなければ null */
  up(x: number, y: number): [number, number] | null {
    this.move(x, y);
    if (this.far > this.tune.TAP_PX) return null;
    return this.tune.NAIVE ? [x, y] : [this.sx / this.n, this.sy / this.n];
  }
}
