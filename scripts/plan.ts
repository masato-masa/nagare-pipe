import type { Cand } from './gen.ts';

// 面の 設計図（build-levels と audit が 共有）。 1 ワールド = 10 面（PER）。10 ワールドで 100 面。
export interface Plan {
  n: [number, number]; // 点の 数（辺の 数 m から 上限が きまる: n ≤ (2m−2)/3）
  m: [number, number]; // 辺の 数
  layers: [number, number]; // 層の 数（盤の 形）
  cap: number; // ヒントを はずす とき 使って よい 技の 段
  need: (c: Cand) => boolean; // 候補に する 条件（そのワールドの 技が ちょうど 必要）
  K: number; // 集める 候補の 数
  tries: number; // 試す グラフの 上限
  slices: number; // 候補づくりを 分ける 数（並列で 走らせる。K と tries は 全体の 数）
}
const exactly = (L: number) => (c: Cand): boolean => c.def.use === L;
export const PER = 10; // 1 ワールドの 面の 数
export const PLAN: Plan[] = [
  { n: [3, 5], m: [7, 9], layers: [2, 3], cap: 1, need: exactly(1), K: 200, tries: 30000, slices: 1 },
  { n: [3, 5], m: [8, 10], layers: [2, 4], cap: 2, need: exactly(2), K: 200, tries: 30000, slices: 1 },
  { n: [3, 5], m: [9, 11], layers: [2, 4], cap: 3, need: exactly(3), K: 200, tries: 40000, slices: 2 },
  { n: [4, 6], m: [9, 12], layers: [2, 4], cap: 4, need: exactly(4), K: 200, tries: 40000, slices: 2 },
  // W5: 全体の 収支を 2 回以上 + 和の組・消去も 使う（1 回きりの W4 と 区別）
  { n: [4, 6], m: [10, 13], layers: [3, 4], cap: 4, need: (c) => c.def.use === 4 && c.used[4]! >= 2 && c.used[2]! + c.used[3]! >= 1, K: 200, tries: 100000, slices: 3 },
  { n: [5, 7], m: [11, 13], layers: [3, 4], cap: 5, need: exactly(5), K: 200, tries: 60000, slices: 3 },
  { n: [5, 7], m: [12, 13], layers: [3, 4], cap: 6, need: exactly(6), K: 240, tries: 80000, slices: 4 },
  { n: [5, 8], m: [13, 14], layers: [3, 4], cap: 6, need: (c) => c.def.use >= 6, K: 320, tries: 80000, slices: 4 },
  { n: [6, 8], m: [14, 15], layers: [3, 4], cap: 6, need: (c) => c.def.use >= 6, K: 320, tries: 80000, slices: 4 },
  { n: [6, 8], m: [15, 16], layers: [3, 4], cap: 6, need: (c) => c.def.use >= 6, K: 320, tries: 80000, slices: 4 },
];
