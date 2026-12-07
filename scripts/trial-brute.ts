// お試し版の 実装 B（独立の検算）。道の 流し方（各 1 以上）を 全部 試して、ノードの 数が 1〜n の 並べ替えに なるものを 数える。
//   src/trial.ts の 最大流は 使わない。ノードごとの 数（t）の 集合として 数える。
import type { Kind } from '../src/trial.ts';
export function trialBrute(kind: Kind[], e: [number, number][], giv: ArrayLike<number>, limit = 50): number[][] {
  const n = kind.length;
  const f = new Array<number>(e.length).fill(0);
  const sols = new Map<string, number[]>();
  const inE: number[][] = Array.from({ length: n }, () => []);
  const outE: number[][] = Array.from({ length: n }, () => []);
  e.forEach(([a, b], i) => (outE[a]!.push(i), inE[b]!.push(i)));
  const lastOf: number[] = new Array(n).fill(-1); // そのノードの 道が 全部 決まる 最後の 番号
  e.forEach(([a, b], i) => ((lastOf[a] = Math.max(lastOf[a]!, i)), (lastOf[b] = Math.max(lastOf[b]!, i))));
  const tOf = (v: number): number => {
    const s = (l: number[]): number => l.reduce((x, i) => x + f[i]!, 0);
    if (kind[v] === 'nest') return s(outE[v]!);
    if (kind[v] === 'cheese') return s(inE[v]!);
    return s(inE[v]!) === s(outE[v]!) ? s(inE[v]!) : -1; // 部屋: 入る = 出る
  };
  const rec = (k: number): void => {
    if (sols.size >= limit) return;
    if (k === e.length) {
      const t: number[] = [];
      const seen = new Set<number>();
      for (let v = 0; v < n; v++) {
        const x = tOf(v);
        if (x < 1 || x > n || seen.has(x) || (giv[v] && giv[v] !== x)) return;
        seen.add(x);
        t.push(x);
      }
      sols.set(t.join(','), t);
      return;
    }
    for (let x = 1; x <= n; x++) {
      f[k] = x;
      // 枝切り: 道が 全部 決まった ノードは すぐ 確かめる
      let ok = true;
      for (const v of [e[k]![0], e[k]![1]]) {
        if (lastOf[v] !== k) continue;
        const t = tOf(v);
        if (t < 1 || t > n || (giv[v] && giv[v] !== t)) ok = false;
      }
      if (ok) rec(k + 1);
    }
    f[k] = 0;
  };
  rec(0);
  return [...sols.values()];
}
