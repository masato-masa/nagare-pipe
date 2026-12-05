// 面の 候補を 作る（build-levels と 実験が 共有）。
//   ① 点を 層に 並べ、前へ 進む 辺を 交差しないように 足す（平面）→ 入口・出口を 足す → 辺の 数 m に そろえる
//   ② 1〜m を 1 回ずつ 全点で 収支が 合う 並べ方（正解）を さがす
//   ③ ヒントを ぜんぶ 入れた 状態から、技の 段 cap で 解ける 間は ランダムな 順に はずす
import { LETTERS, needLevel, newSt, profile, puzOf, randomLog10, solveWith, type LevelDef } from '../src/logic.ts';
import { brute } from './brute.ts';

export const why: Record<string, number> = {};
const no = (k: string): null => ((why[k] = (why[k] ?? 0) + 1), null);

export interface Graph {
  n: number;
  px: number[];
  py: number[];
  e: [number, number][];
  ex: [number, number][];
}

export interface GenOpt {
  n: number;
  m: number;
  layers: number;
}

export function genGraph(rnd: () => number, o: GenOpt): Graph | null {
  for (let t = 0; t < 40; t++) {
    const g = genGraph1(rnd, o);
    if (g) return g;
  }
  return null;
}
const SIDES: [number, number][] = [[0, -1], [-1, 0], [1, 0], [0, 1]];
/** 格子の 上に 並べる。部屋は 整数の 格子点、道は となりの 部屋の あいだ、入口・出口は 部屋の となりの あいた 格子点 */
function genGraph1(rnd: () => number, o: GenOpt): Graph | null {
  const { n, m } = o;
  // 部屋の 並び（つながった 形、3×3 まで）
  const cells: [number, number][] = [[0, 0]];
  const at = (x: number, y: number): number => cells.findIndex((c) => c[0] === x && c[1] === y);
  let guard = 0;
  while (cells.length < n && guard++ < 200) {
    const [cx, cy] = cells[Math.floor(rnd() * cells.length)]!;
    const [dx, dy] = SIDES[Math.floor(rnd() * 4)]!;
    const x = cx + dx;
    const y = cy + dy;
    if (at(x, y) >= 0) continue;
    const xs = cells.map((c) => c[0]).concat(x);
    const ys = cells.map((c) => c[1]).concat(y);
    if (Math.max(...xs) - Math.min(...xs) > 2 || Math.max(...ys) - Math.min(...ys) > 2) continue;
    cells.push([x, y]);
  }
  if (cells.length < n) return no('shape');
  // 流れの 向きは おおまかに 上→下・左→右（まれに 逆）
  const wx = 0.5 + rnd() * 0.5;
  const pot = cells.map((c) => c[1] + wx * c[0] + (rnd() - 0.5) * 0.9);
  const adj: [number, number][] = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (Math.abs(cells[a]![0] - cells[b]![0]) + Math.abs(cells[a]![1] - cells[b]![1]) === 1) adj.push(pot[a]! < pot[b]! ? [a, b] : [b, a]);
  // つながる 辺の 集まり（全域木 ＋ ランダムな 追加）
  const order = adj.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const comp = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => (comp[x] === x ? x : (comp[x] = find(comp[x]!)));
  const tree: [number, number][] = [];
  const rest: [number, number][] = [];
  for (const ed of order) {
    const ra = find(ed[0]);
    const rb = find(ed[1]);
    if (ra !== rb) {
      comp[ra] = rb;
      tree.push(ed);
    } else rest.push(ed);
  }
  if (tree.length !== n - 1) return no('conn');
  const extra = Math.floor(rnd() * (rest.length + 1));
  const e: [number, number][] = [...tree, ...rest.slice(0, extra)];
  if (e.length > m) return no('toomany');
  const inD = new Array<number>(n).fill(0);
  const outD = new Array<number>(n).fill(0);
  for (const [a, b] of e) (outD[a]!++, inD[b]!++);
  // 入口・出口を おく あき 場所
  const taken = new Set<string>(cells.map((c) => `${c[0]},${c[1]}`));
  const free = (v: number): [number, number][] =>
    SIDES.map(([dx, dy]) => [cells[v]![0] + dx, cells[v]![1] + dy] as [number, number]).filter(([x, y]) => !taken.has(`${x},${y}`));
  const terms: { v: number; isIn: boolean; pos: [number, number] }[] = [];
  const put = (v: number, isIn: boolean): boolean => {
    const fs = free(v);
    if (!fs.length) return false;
    // 入口は 上・左、出口は 下・右 の 側を えらびやすく
    const score = (p: [number, number]): number => {
      const d = (p[0] - cells[v]![0]) * 0.8 + (p[1] - cells[v]![1]);
      return (isIn ? -d : d) + rnd() * 1.4;
    };
    fs.sort((p, q) => score(q) - score(p));
    const pos = fs[0]!;
    taken.add(`${pos[0]},${pos[1]}`);
    terms.push({ v, isIn, pos });
    if (isIn) inD[v]!++;
    else outD[v]!++;
    return true;
  };
  for (let v = 0; v < n; v++) {
    if (inD[v] === 0 && !put(v, true)) return no('need');
    if (outD[v] === 0 && !put(v, false)) return no('need');
  }
  for (let v = 0; v < n; v++) {
    while (inD[v]! + outD[v]! < 3) {
      const isIn = inD[v]! === outD[v]! ? rnd() < 0.5 : inD[v]! < outD[v]!;
      if (!put(v, isIn)) return no('deg');
    }
  }
  if (e.length + terms.length > m) return no('over');
  let g2 = 0;
  while (e.length + terms.length < m && g2++ < 60) {
    const v = Math.floor(rnd() * n);
    if (inD[v]! + outD[v]! >= 4) continue;
    put(v, rnd() < 0.5);
  }
  if (e.length + terms.length !== m) return no('fill');
  // 座標を 0 始まりに
  const all = [...cells, ...terms.map((t) => t.pos)];
  const mx = Math.min(...all.map((c) => c[0]));
  const my = Math.min(...all.map((c) => c[1]));
  const px = cells.map((c) => c[0] - mx);
  const py = cells.map((c) => c[1] - my);
  const ex: [number, number][] = e.map(() => [0, 0]);
  for (const t of terms) {
    e.push(t.isIn ? [-1, t.v] : [t.v, -1]);
    ex.push([t.pos[0] - mx, t.pos[1] - my]);
  }
  return { n, px, py, e, ex };
}

export interface Cand {
  def: LevelDef;
  odds: number; // でたらめ成功率の −log10
  chain: number;
  hints: number;
  used: number[];
}

/** 正解を 1 つ さがす（ランダム） */
export function findSolution(g: Graph, rnd: () => number): number[] | null {
  const r = brute(g.n, g.e, new Array(g.e.length).fill(0), 1, rnd, 400000);
  return r.sols[0] ?? null;
}

export interface GenParam {
  n: [number, number];
  m: [number, number];
  cap: number; // はずす とき 使って よい 技の 段
  need?: number; // この 段が ちょうど 必要（なければ 指定なし）
  ucap?: number;
}

/** ヒントを はずして 候補を 作る。cap の 段で 解ける 間は はずす（ランダムな 順） */
export function reduceHints(g: Graph, sol: number[], cap: number, rnd: () => number, ucap = 5): number[] {
  const P = puzOf(g);
  const giv = sol.slice();
  const order = Array.from({ length: P.m }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  for (const e of order) {
    const keep = giv[e]!;
    giv[e] = 0;
    if (!solveWith(P, newSt(P, giv), cap, ucap).ok) giv[e] = keep;
  }
  return giv;
}

export function makeCand(g: Graph, rnd: () => number, p: GenParam): Cand | null {
  const sol = findSolution(g, rnd);
  if (!sol) return null;
  const ucap = p.ucap ?? 5;
  const giv = reduceHints(g, sol, p.cap, rnd, ucap);
  const P = puzOf(g);
  const L = needLevel(P, giv, ucap);
  if (L > p.cap) return null;
  if (p.need !== undefined && L !== p.need) return null;
  const pr = profile(P, giv, L, ucap);
  const hints = giv.filter((x) => x).length;
  const def: LevelDef = {
    id: '',
    n: g.n,
    px: g.px.map((x) => Math.round(x * 1000) / 1000),
    py: g.py.map((x) => Math.round(x * 1000) / 1000),
    e: g.e,
    ex: g.ex.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]),
    sol,
    giv: giv.map((x) => (x ? 1 : 0)),
    use: L,
  };
  return { def, odds: randomLog10(P, giv), chain: pr.chain, hints, used: pr.used };
}
export { LETTERS };
