// お試し版 2（道に数を置く 本編型 と、ノードに数を置く お試し版 1 型を 1 つの面で 混ぜた 版）。通常の 100 面・保存とは 混ぜない。
//   数を入れる場所（「ます」）は、一部の 道 と 一部の ノード（巣・部屋・チーズ）。ますが k 個なら 1〜k を 1 回ずつ。
//   道の 数 = その道を 通るネズミ。巣の数 = 出ていくネズミ、チーズの数 = 入るネズミ、部屋の数 = 通るネズミ。
//   どの部屋も 入る = 出る。数の無い 道にも 1 匹以上 通る（数は 自由で 画面に出さない）。そう流せれば 正解。
//   盤は 格子。道は 上下左右の となりの 格子点だけを つなぐので、1 つのノードから 出る道は 最大 4 本。
import data from './mix-levels.json' with { type: 'json' };

export type Kind = 'nest' | 'room' | 'cheese';
export interface MixDef {
  id: string;
  name: string;
  kind: Kind[];
  x: number[]; // 格子点（列）
  y: number[]; // 格子点（行）
  e: [number, number][]; // 道 [はじまり, おわり]
  ns: boolean[]; // ノードに 数を 入れるか
  es: boolean[]; // 道に 数を 入れるか
  gn: number[]; // はじめから 入っている ノードの 数（0 = なし）
  ge: number[]; // はじめから 入っている 道の 数（0 = なし）
  sn: number[]; // 正解（ノード。数の無い ノードは 0）
  se: number[]; // 正解（道。数の無い 道は 0）
}
export const MIXES = data as unknown as MixDef[];
export const getMix = (id: string): MixDef | undefined => MIXES.find((t) => t.id === id);
export const nextMixId = (id: string): string | null => {
  const i = MIXES.findIndex((t) => t.id === id);
  return i >= 0 && i + 1 < MIXES.length ? MIXES[i + 1]!.id : null;
};
export const slotCount = (d: Pick<MixDef, 'ns' | 'es'>): number => d.ns.filter(Boolean).length + d.es.filter(Boolean).length;

/**
 * 実装 A の 判定: ます の 数（vn: ノード、ve: 道。数の無い 所は 無視）で、数の無い 道に 1 匹以上ずつ 流して
 * 全部の 決まりが 成り立つ 流し方が あるか。下限つきの 循環流（最大流）で 確かめる。1〜k を 1 回ずつ かは 見ない。
 */
export function mixFeasible(d: Pick<MixDef, 'kind' | 'e' | 'ns' | 'es'>, vn: ArrayLike<number>, ve: ArrayLike<number>): boolean {
  const n = d.kind.length;
  const BIG = 1e6;
  // 頂点: ノード v の 入り口 2v、出口 2v+1、源 s、吸い込み t、超源 S、超吸 T
  const s = 2 * n;
  const t = 2 * n + 1;
  const S = 2 * n + 2;
  const T = 2 * n + 3;
  const V = 2 * n + 4;
  const to: number[] = [];
  const cap: number[] = [];
  const head: number[][] = Array.from({ length: V }, () => []);
  const excess = new Array<number>(V).fill(0);
  const add = (u: number, v: number, lo: number, hi: number): void => {
    if (hi < lo) {
      excess[0] = NaN; // 成り立たない 印
      return;
    }
    excess[v]! += lo;
    excess[u]! -= lo;
    head[u]!.push(to.length);
    to.push(v);
    cap.push(hi - lo);
    head[v]!.push(to.length);
    to.push(u);
    cap.push(0);
  };
  for (let v = 0; v < n; v++) {
    const k = d.kind[v]!;
    const T0 = d.ns[v] ? vn[v]! : -1;
    if (k === 'room') add(2 * v, 2 * v + 1, T0 >= 0 ? T0 : 0, T0 >= 0 ? T0 : BIG);
    else if (k === 'nest') add(s, 2 * v + 1, T0 >= 0 ? T0 : 0, T0 >= 0 ? T0 : BIG);
    else add(2 * v, t, T0 >= 0 ? T0 : 0, T0 >= 0 ? T0 : BIG);
  }
  d.e.forEach(([a, b], i) => {
    const lo = d.es[i] ? ve[i]! : 1;
    const hi = d.es[i] ? ve[i]! : BIG;
    if (lo < 1) excess[0] = NaN;
    add(2 * a + 1, 2 * b, lo, hi);
  });
  add(t, s, 0, BIG);
  if (Number.isNaN(excess[0])) return false;
  let need = 0;
  for (let v = 0; v < V - 2; v++) {
    if (excess[v]! > 0) (add(S, v, 0, excess[v]!), (need += excess[v]!));
    else if (excess[v]! < 0) add(v, T, 0, -excess[v]!);
  }
  // 最大流（増加路を 幅優先で）
  let got = 0;
  for (;;) {
    const prev = new Array<number>(V).fill(-1);
    const q = [S];
    prev[S] = -2;
    while (q.length && prev[T] === -1) {
      const u = q.shift()!;
      for (const id of head[u]!) if (cap[id]! > 0 && prev[to[id]!] === -1) ((prev[to[id]!] = id), q.push(to[id]!));
    }
    if (prev[T] === -1) break;
    let f = Infinity;
    for (let v = T; v !== S; v = to[prev[v]! ^ 1]!) f = Math.min(f, cap[prev[v]!]!);
    for (let v = T; v !== S; v = to[prev[v]! ^ 1]!) ((cap[prev[v]!]! -= f), (cap[prev[v]! ^ 1]! += f));
    got += f;
  }
  return got === need;
}
