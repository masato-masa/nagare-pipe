// お試し版（ノードに数字を置く版）の面と判定。通常の 100 面・保存データとは 混ぜない。
//   巣・部屋・チーズ（= ノード）に 1〜n を 1 回ずつ入れる。巣の数 = 出ていくネズミ、チーズの数 = 入るネズミ、部屋の数 = 通るネズミ。
//   どの道にも 1 匹以上 通る（道ごとの数は 自由）。そう なる 道の 流し方が あれば 成り立つ。
export type Kind = 'nest' | 'room' | 'cheese';
export interface TrialDef {
  id: string;
  name: string;
  kind: Kind[];
  x: number[]; // 格子点（列）
  y: number[]; // 格子点（行）
  e: [number, number][]; // 道 [はじまり, おわり]（ノードの 番号）
  giv: number[]; // はじめから 入っている 数（0 = なし）
  sol: number[]; // 正解（ノードごと）
}

/** 実装 A: 数の 並び t（ノードごと）で 道に 1 匹以上ずつ 流して 収支が 合う 流し方が あるか（最大流） */
export function trialFeasible(d: Pick<TrialDef, 'kind' | 'e'>, t: ArrayLike<number>): boolean {
  const n = d.kind.length;
  const indeg = new Array<number>(n).fill(0);
  const outdeg = new Array<number>(n).fill(0);
  for (const [a, b] of d.e) (outdeg[a]!++, indeg[b]!++);
  // 道から 1 匹ずつ ひいた 残りを、出る 側（out）の 要求 と 入る 側（in）の 要求 で 結ぶ
  const need = (v: number, side: 'out' | 'in'): number => {
    const k = d.kind[v]!;
    if (side === 'out') return k === 'cheese' ? 0 : t[v]! - outdeg[v]!;
    return k === 'nest' ? 0 : t[v]! - indeg[v]!;
  };
  let sumOut = 0;
  let sumIn = 0;
  for (let v = 0; v < n; v++) {
    const o = need(v, 'out');
    const i = need(v, 'in');
    if (o < 0 || i < 0) return false;
    sumOut += o;
    sumIn += i;
  }
  if (sumOut !== sumIn) return false;
  // 輸送問題: out(u) → in(v)（道 u→v）。容量は 無限。単純な 増加路で 最大流を 求める
  const rem = Array.from({ length: n }, (_, v) => need(v, 'out'));
  const want = Array.from({ length: n }, (_, v) => need(v, 'in'));
  const flow = d.e.map(() => 0);
  const dfs = (u: number, seen: Set<number>): boolean => {
    // 出る 側の u から、入る 側の どこかへ 1 つ 運ぶ。入る 側が いっぱいなら 戻して 別へ 回す
    for (let k = 0; k < d.e.length; k++) {
      const [a, b] = d.e[k]!;
      if (a !== u || seen.has(b)) continue;
      seen.add(b);
      if (want[b]! > 0) {
        want[b]!--;
        flow[k]!++;
        return true;
      }
      // b の 入る 側に 流れている 別の 道を 外して 出る 側 w を 回す
      for (let j = 0; j < d.e.length; j++) {
        if (d.e[j]![1] !== b || flow[j]! === 0 || j === k) continue;
        const w = d.e[j]![0];
        flow[j]!--;
        if (dfs(w, seen)) {
          flow[k]!++;
          return true;
        }
        flow[j]!++;
      }
    }
    return false;
  };
  for (let u = 0; u < n; u++) while (rem[u]! > 0) {
    if (!dfs(u, new Set())) return false;
    rem[u]!--;
  }
  return want.every((x) => x === 0);
}

const K = { N: 'nest', R: 'room', C: 'cheese' } as const;
const ks = (s: string): Kind[] => [...s].map((c) => K[c as keyof typeof K]);

// ステージ T1: 巣 2・部屋 2・チーズ 2（6 ノード、数は 1〜6）。チーズ 1 は 2 つの道から 入る。
// ステージ T2: 巣 2・部屋 4・チーズ 3（9 ノード、数は 1〜9）。チーズ 2・3 は 2 つの道から 入る。
export const TRIALS: TrialDef[] = [
  {
    id: 'T1',
    name: 'お試し 1',
    kind: ks('NNRRCC'),
    x: [0, 1, 0, 2, 1, 2],
    y: [0, 0, 1, 1, 2, 2],
    e: [[0, 2], [1, 2], [1, 3], [2, 4], [3, 4], [3, 5]],
    giv: [0, 6, 0, 4, 0, 0],
    sol: [1, 6, 3, 4, 5, 2],
  },
  {
    id: 'T2',
    name: 'お試し 2',
    kind: ks('NNRRRRCCC'),
    x: [0, 2, 0, 1, 2, 1, 0, 2, 1],
    y: [0, 0, 1, 1, 1, 2, 2, 2, 3],
    e: [[0, 2], [0, 3], [1, 3], [1, 4], [2, 5], [3, 5], [4, 5], [2, 6], [5, 6], [5, 8], [4, 7], [5, 7]],
    giv: [4, 0, 0, 0, 2, 0, 5, 0, 0],
    sol: [4, 8, 3, 7, 2, 9, 5, 6, 1],
  },
];
export const getTrial = (id: string): TrialDef | undefined => TRIALS.find((t) => t.id === id);
export const nextTrialId = (id: string): string | null => {
  const i = TRIALS.findIndex((t) => t.id === id);
  return i >= 0 && i + 1 < TRIALS.length ? TRIALS[i + 1]!.id : null;
};
