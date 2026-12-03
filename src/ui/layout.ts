// 盤の 座標（画面に 依存しない 純粋な 部分）。game.ts と 測定（scripts/touch-sim.ts）が 同じ ものを 使う。
import type { LevelDef } from '../logic.ts';
import type { Geo } from './touch.ts';

export const PAD = 10;
export const TAG_W = 30;
export const TAG_H = 24;

export interface Seg {
  a: [number, number];
  b: [number, number];
  mid: [number, number];
  ang: number;
}
export interface Layout {
  W: number;
  H: number;
  sc: number; // よこの 倍率（px / 単位）
  scY: number; // たての 倍率
  nr: number; // 点の 半径
  minX: number;
  minY: number;
  ox: number;
  oy: number;
  segs: Seg[];
  geo: Geo;
  toPx(p: [number, number]): [number, number];
}

/** aw × ah の 場所に 収める。縦と 横は べつべつに のばす（平面の まま。片方が 1.5 倍までの ちがい）。 */
export function computeLayout(level: LevelDef, aw: number, ah: number): Layout {
  const pts: [number, number][] = level.px.map((x, i) => [x, level.py[i]!]);
  const all: [number, number][] = [...pts, ...level.e.flatMap((ed, i) => (ed[0] < 0 || ed[1] < 0 ? [level.ex[i]!] : []))];
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const bw = Math.max(...xs) - minX || 1;
  const bh = Math.max(...ys) - minY || 1;
  let sx = Math.min(104, (aw - 2 * PAD - 30) / bw);
  let sy = Math.min(104, (ah - 2 * PAD - 30) / bh);
  sx = Math.max(24, Math.min(sx, sy * 1.5));
  sy = Math.max(24, Math.min(sy, sx * 1.5));
  const nr = Math.max(13, Math.min(17, Math.min(sx, sy) * 0.22));
  const W = Math.round(bw * sx + 2 * PAD + 30);
  const H = Math.round(bh * sy + 2 * PAD + 30);
  const ox = PAD + 15;
  const oy = PAD + 15;
  const toPx = (p: [number, number]): [number, number] => [ox + (p[0] - minX) * sx, oy + (p[1] - minY) * sy];
  const endPt = (e: number, end: 0 | 1): [number, number] => {
    const v = level.e[e]![end];
    return v >= 0 ? pts[v]! : level.ex[e]!;
  };
  const segs: Seg[] = [];
  const geo: Geo = { seg: [], tag: [], tagW: TAG_W, tagH: TAG_H };
  level.e.forEach((ed, i) => {
    let a = toPx(endPt(i, 0));
    let b = toPx(endPt(i, 1));
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    if (ed[0] >= 0) a = [a[0] + ux * nr, a[1] + uy * nr];
    if (ed[1] >= 0) b = [b[0] - ux * nr, b[1] - uy * nr];
    const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    segs.push({ a, b, mid, ang });
    geo.seg.push([a[0], a[1], b[0], b[1]]);
    geo.tag.push(mid);
  });
  return { W, H, sc: sx, scY: sy, nr, minX, minY, ox, oy, segs, geo, toPx };
}
