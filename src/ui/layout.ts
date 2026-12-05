// 盤の 座標（画面に 依存しない 純粋な 部分）。game.ts と 測定（scripts/touch-sim.ts）が 同じ ものを 使う。
// 盤は マス目。部屋・入口・出口は 偶数番目の マス、その あいだの 奇数番目の マスが 道（1 マス）。
//   level.px / py … 部屋の 格子点（整数）。level.ex … 入口・出口の 格子点。格子点 s は マス 2s。
import type { LevelDef } from '../logic.ts';
import type { Geo } from './touch.ts';

export const TAG_W = 22;
export const TAG_H = 20;
const MAX_CS = 72;

export interface Seg {
  a: [number, number]; // はじまりの マスの 中心
  b: [number, number]; // おわりの マスの 中心
  mid: [number, number]; // 道の マスの 中心
  ang: number; // 流れる 向き（ラジアン。0 = 右、π/2 = 下）
  cell: [number, number]; // 道の マス（列, 行）
}
export interface Layout {
  W: number;
  H: number;
  cs: number; // 1 マスの 大きさ（px）
  cols: number; // マスの 列数
  rows: number;
  nr: number; // 部屋の 半分の 大きさ
  segs: Seg[];
  geo: Geo;
  /** 格子点 → マスの 中心（px） */
  toPx(p: [number, number]): [number, number];
  /** マス（列, 行）→ 左上（px） */
  cellXY(c: number, r: number): [number, number];
}

/** aw × ah の 場所に 収める */
export function computeLayout(level: LevelDef, aw: number, ah: number): Layout {
  const slots: [number, number][] = level.px.map((x, i) => [x, level.py[i]!]);
  for (const [i, ed] of level.e.entries()) if (ed[0] < 0 || ed[1] < 0) slots.push(level.ex[i]!);
  const cols = 2 * Math.max(...slots.map((p) => p[0])) + 1;
  const rows = 2 * Math.max(...slots.map((p) => p[1])) + 1;
  const cs = Math.max(20, Math.min(MAX_CS, Math.floor(Math.min(aw / cols, ah / rows))));
  const W = cs * cols;
  const H = cs * rows;
  const toPx = (p: [number, number]): [number, number] => [(2 * p[0] + 0.5) * cs, (2 * p[1] + 0.5) * cs];
  const cellXY = (c: number, r: number): [number, number] => [c * cs, r * cs];
  const endPt = (e: number, end: 0 | 1): [number, number] => {
    const v = level.e[e]![end];
    return v >= 0 ? [level.px[v]!, level.py[v]!] : level.ex[e]!;
  };
  const segs: Seg[] = [];
  const geo: Geo = { seg: [], tag: [], tagW: Math.max(TAG_W, cs * 0.56), tagH: Math.max(TAG_H, cs * 0.5) };
  level.e.forEach((_ed, i) => {
    const sa = endPt(i, 0);
    const sb = endPt(i, 1);
    const a = toPx(sa);
    const b = toPx(sb);
    const ang = Math.atan2(sb[1] - sa[1], sb[0] - sa[0]);
    const cell: [number, number] = [sa[0] + sb[0], sa[1] + sb[1]];
    const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    segs.push({ a, b, mid, ang, cell });
    // 当たりは 道の マスの 中だけ（部屋に はみ出さない）
    const ux = Math.cos(ang);
    const uy = Math.sin(ang);
    geo.seg.push([mid[0] - ux * cs * 0.5, mid[1] - uy * cs * 0.5, mid[0] + ux * cs * 0.5, mid[1] + uy * cs * 0.5]);
    geo.tag.push(mid);
  });
  return { W, H, cs, cols, rows, nr: cs * 0.5, segs, geo, toPx, cellXY };
}
