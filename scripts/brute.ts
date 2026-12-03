// 実装 B（独立の検算）。伝播も 技も 使わない、辺を 順に 全ての 数で 試す 深さ優先。
//   点の 辺が ぜんぶ きまったら 収支を 確かめる。途中は 「残りの 数で 届くか」だけの はんいの 枝切り。
//   実装 A（src/logic.ts）とは コードを 共有しない。
export interface BruteResult {
  sols: number[][];
  nodes: number; // 探索した 数
  aborted: boolean;
}
export function brute(n: number, e: [number, number][], giv: ArrayLike<number>, limit: number, rnd?: () => number, maxNodes = 5e7): BruteResult {
  const m = e.length;
  const val = new Array<number>(m).fill(0);
  let used = 0;
  for (let i = 0; i < m; i++) if (giv[i]) {
    val[i] = giv[i]!;
    used |= 1 << giv[i]!;
  }
  const edgesOf: number[][] = Array.from({ length: n }, () => []);
  e.forEach(([a, b], i) => {
    if (a >= 0) edgesOf[a]!.push(i);
    if (b >= 0) edgesOf[b]!.push(i);
  });
  const order: number[] = [];
  const inOrder = new Set<number>();
  for (let v = 0; v < n; v++) for (const i of edgesOf[v]!) if (!inOrder.has(i)) (inOrder.add(i), order.push(i));
  const free = order.filter((i) => !val[i]);
  const sols: number[][] = [];
  let nodes = 0;
  let aborted = false;
  const sumRange = (cnt: number): [number, number] => {
    // 使われていない 数の うち、小さい cnt 個 / 大きい cnt 個 の 和
    if (!cnt) return [0, 0];
    let lo = 0;
    let hi = 0;
    let k = 0;
    for (let v = 1; v <= m && k < cnt; v++) if (!((used >> v) & 1)) (lo += v, k++);
    if (k < cnt) return [1e9, -1e9];
    k = 0;
    for (let v = m; v >= 1 && k < cnt; v--) if (!((used >> v) & 1)) (hi += v, k++);
    return [lo, hi];
  };
  const nodeOk = (v: number): boolean => {
    let sIn = 0;
    let sOut = 0;
    let uIn = 0;
    let uOut = 0;
    for (const i of edgesOf[v]!) {
      const isIn = e[i]![1] === v;
      if (val[i]) {
        if (isIn) sIn += val[i]!;
        else sOut += val[i]!;
      } else if (isIn) uIn++;
      else uOut++;
    }
    if (!uIn && !uOut) return sIn === sOut;
    // 未確定の 数は 互いに ちがう。入る側 / 出る側 の 合計の はんい（まとめて 見ると ゆるい 判定）
    const [lo, hi] = sumRange(uIn + uOut);
    void lo;
    void hi;
    const [li, hiI] = sumRange(uIn);
    const [lo2, hi2] = sumRange(uOut);
    if (sIn + li > sOut + hi2) return false;
    if (sIn + hiI < sOut + lo2) return false;
    return true;
  };
  const rec = (k: number): void => {
    if (sols.length >= limit || aborted) return;
    if (++nodes > maxNodes) {
      aborted = true;
      return;
    }
    if (k === free.length) {
      for (let v = 0; v < n; v++) if (!nodeOk(v)) return;
      sols.push(val.slice());
      return;
    }
    const i = free[k]!;
    const vals: number[] = [];
    for (let x = 1; x <= m; x++) if (!((used >> x) & 1)) vals.push(x);
    if (rnd) for (let a = vals.length - 1; a > 0; a--) {
      const b = Math.floor(rnd() * (a + 1));
      [vals[a], vals[b]] = [vals[b]!, vals[a]!];
    }
    const [a, b] = e[i]!;
    for (const x of vals) {
      val[i] = x;
      used |= 1 << x;
      if ((a < 0 || nodeOk(a)) && (b < 0 || nodeOk(b))) rec(k + 1);
      used &= ~(1 << x);
      val[i] = 0;
      if (sols.length >= limit || aborted) return;
    }
  };
  rec(0);
  return { sols, nodes, aborted };
}
