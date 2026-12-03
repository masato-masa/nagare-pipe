// 面の 候補を 作る（build-levels と 実験が 共有）。
//   ① 点を 層に 並べ、前へ 進む 辺を 交差しないように 足す（平面）→ 入口・出口を 足す → 辺の 数 m に そろえる
//   ② 1〜m を 1 回ずつ 全点で 収支が 合う 並べ方（正解）を さがす
//   ③ ヒントを ぜんぶ 入れた 状態から、技の 段 cap で 解ける 間は ランダムな 順に はずす
import { LETTERS, needLevel, newSt, profile, puzOf, randomLog10, solveWith, type LevelDef } from '../src/logic.ts';
import { brute } from './brute.ts';

type Pt = [number, number];
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const cross = (a: Pt, b: Pt): number => a[0] * b[1] - a[1] * b[0];
/** 線分 ab と cd が 端点以外で 交わる（または ほぼ 重なる） */
function segCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(sub(b, a), sub(c, a));
  const d2 = cross(sub(b, a), sub(d, a));
  const d3 = cross(sub(d, c), sub(a, c));
  const d4 = cross(sub(d, c), sub(b, c));
  return d1 * d2 < -1e-9 && d3 * d4 < -1e-9;
}
function distPS(p: Pt, a: Pt, b: Pt): number {
  const ab = sub(b, a);
  const l2 = ab[0] * ab[0] + ab[1] * ab[1];
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / l2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * ab[0]), p[1] - (a[1] + t * ab[1]));
}
/** 2 本の 線分の 最短 距離（交差しないとき） */
function distSS(a: Pt, b: Pt, c: Pt, d: Pt): number {
  return Math.min(distPS(a, c, d), distPS(b, c, d), distPS(c, a, b), distPS(d, a, b));
}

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
function genGraph1(rnd: () => number, o: GenOpt): Graph | null {
  const { n, m } = o;
  // 層ごとの 点の 数
  const L = Math.min(o.layers, n);
  const cnt = new Array<number>(L).fill(1);
  for (let i = L; i < n; i++) {
    let k = Math.floor(rnd() * L);
    for (let t = 0; t < L && cnt[k]! >= 3; t++) k = (k + 1) % L;
    cnt[k]!++;
  }
  const px: number[] = [];
  const py: number[] = [];
  const layer: number[] = [];
  for (let l = 0; l < L; l++) {
    for (let r = 0; r < cnt[l]!; r++) {
      layer.push(l);
      px.push(l * 1.1 + (rnd() - 0.5) * 0.16);
      py.push(((r + 0.5) * 2.8) / cnt[l]! + (rnd() - 0.5) * 0.22);
    }
  }
  const P = (i: number): Pt => [px[i]!, py[i]!];
  const segs: [Pt, Pt][] = [];
  const e: [number, number][] = [];
  const has = new Set<string>();
  const okSeg = (a: Pt, b: Pt, skipNodes: number[]): boolean => {
    for (const [c, d] of segs) {
      if (segCross(a, b, c, d)) return false;
      if (distSS(a, b, c, d) < 0.16 && !(Math.hypot(a[0] - c[0], a[1] - c[1]) < 1e-9 || Math.hypot(a[0] - d[0], a[1] - d[1]) < 1e-9 || Math.hypot(b[0] - c[0], b[1] - c[1]) < 1e-9 || Math.hypot(b[0] - d[0], b[1] - d[1]) < 1e-9)) return false;
    }
    for (let v = 0; v < n; v++) if (!skipNodes.includes(v) && distPS(P(v), a, b) < 0.3) return false;
    return true;
  };
  // 内部の 辺 の 数 k（外部の 辺を 引いた 残り）。入口・出口は あとで 数える
  const pairs: [number, number][] = [];
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (layer[a]! < layer[b]!) pairs.push([a, b]);
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pairs[i], pairs[j]] = [pairs[j]!, pairs[i]!];
  }
  // 隣の 層を 優先
  pairs.sort((p, q) => layer[p[1]]! - layer[p[0]]! - (layer[q[1]]! - layer[q[0]]!) + (rnd() - 0.5) * 1.6);
  // 必要な 外部の 辺（入口・出口）: 入る辺・出る辺が 1 本ずつ 以上、次数 3 以上。点ごとに 入口 1 本・出口 1 本まで
  const planExt = (list: [number, number][], lenient = false): { v: number; isIn: boolean }[] | null => {
    const inD = new Array<number>(n).fill(0);
    const outD = new Array<number>(n).fill(0);
    for (const [a, b] of list) (outD[a]!++, inD[b]!++);
    const out: { v: number; isIn: boolean }[] = [];
    for (let v = 0; v < n; v++) {
      let ei = inD[v]! === 0 ? 1 : 0;
      let eo = outD[v]! === 0 ? 1 : 0;
      if (inD[v]! + outD[v]! + ei + eo < 3) {
        if (ei && eo) {
          if (!lenient) return null;
          out.push({ v, isIn: true }, { v, isIn: false });
          continue;
        }
        if (ei) eo = 1;
        else if (eo) ei = 1;
        else if (rnd() < 0.5) ei = 1;
        else eo = 1;
      }
      if (ei) out.push({ v, isIn: true });
      if (eo) out.push({ v, isIn: false });
    }
    return out;
  };
  const total = (list: [number, number][]): number => {
    const p = planExt(list, true);
    return p ? list.length + p.length : 99;
  };
  for (const [a, b] of pairs) {
    const key = `${a},${b}`;
    if (has.has(key)) continue;
    if (!okSeg(P(a), P(b), [a, b])) continue;
    const nx = [...e, [a, b] as [number, number]];
    if (total(nx) > m) continue;
    e.push([a, b]);
    has.add(key);
    segs.push([P(a), P(b)]);
    if (total(e) === m && planExt(e)) break;
  }
  const ext0 = planExt(e);
  if (!ext0) return no('deg');
  const ext = ext0.slice();
  const hasIn = new Array<boolean>(n).fill(false);
  const hasOut = new Array<boolean>(n).fill(false);
  for (const x of ext) (x.isIn ? (hasIn[x.v] = true) : (hasOut[x.v] = true));
  let guard = 0;
  while (e.length + ext.length < m && guard++ < 80) {
    const v = Math.floor(rnd() * n);
    const isIn = rnd() < 0.5;
    if (isIn ? hasIn[v] : hasOut[v]) continue;
    ext.push({ v, isIn });
    if (isIn) hasIn[v] = true;
    else hasOut[v] = true;
  }
  if (e.length + ext.length !== m) return no('extfill');
  // 外部の 端の 位置（交差しない 向きを さがす）
  const ex: [number, number][] = e.map(() => [0, 0]);
  const anchors: Pt[] = [];
  const extEdges: [number, number][] = [];
  const extPos: [number, number][] = [];
  for (const x of ext) {
    const c = P(x.v);
    const R = 0.72;
    const dirsIn: Pt[] = [[-1, 0], [-0.75, -0.7], [0, -1], [-0.75, 0.7], [0, 1]];
    const dirsOut: Pt[] = [[1, 0], [0.75, 0.7], [0, 1], [0.75, -0.7], [0, -1]];
    const ds = (x.isIn ? dirsIn : dirsOut).slice();
    for (let i = ds.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [ds[i], ds[j]] = [ds[j]!, ds[i]!];
    }
    // 先頭の 向きを ひかえめに: 左右が 自然
    let done = false;
    for (const d of ds) {
      const len = Math.hypot(d[0], d[1]);
      const a: Pt = [c[0] + (d[0] / len) * R, c[1] + (d[1] / len) * R];
      if (!okSeg(a, c, [x.v])) continue;
      if (anchors.some((q) => Math.hypot(q[0] - a[0], q[1] - a[1]) < 0.5)) continue;
      let near = false;
      for (let v = 0; v < n; v++) if (v !== x.v && Math.hypot(P(v)[0] - a[0], P(v)[1] - a[1]) < 0.45) near = true;
      if (near) continue;
      anchors.push(a);
      segs.push([a, c]);
      extEdges.push(x.isIn ? [-1, x.v] : [x.v, -1]);
      extPos.push(a);
      done = true;
      break;
    }
    if (!done) return no('stub');
  }
  extEdges.forEach((ed, i) => {
    e.push(ed);
    ex.push(extPos[i]!);
  });
  // 数字の ふだ（辺の まんなか）が ぶつからない・点に 近すぎない
  const mids: Pt[] = e.map(([a, b], i) => (a >= 0 && b >= 0 ? [(px[a]! + px[b]!) / 2, (py[a]! + py[b]!) / 2] : [(ex[i]![0] + (a >= 0 ? px[a]! : px[b]!)) / 2, (ex[i]![1] + (a >= 0 ? py[a]! : py[b]!)) / 2]));
  for (let i = 0; i < mids.length; i++) {
    for (let j = i + 1; j < mids.length; j++) if (Math.hypot(mids[i]![0] - mids[j]![0], mids[i]![1] - mids[j]![1]) < 0.5) return no('mid');
    for (let v = 0; v < n; v++) if (Math.hypot(mids[i]![0] - px[v]!, mids[i]![1] - py[v]!) < 0.32) return no('midnode');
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
