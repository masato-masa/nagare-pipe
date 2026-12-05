// ねずみのながれの論理。部屋と向きのある辺（道）、辺に 1〜m を 1 回ずつ。各点で 入る合計 ＝ 出る合計。
// 実装 A: 技の段階化ソルバー（点ごとの収支 → 1回ずつの消去 → 和の組の列挙 → 全体の収支 → まとまりの収支 → 仮置き）＋ 深さ優先。
// 独立の検算（実装 B）は scripts/audit.ts（全順列に近い全探索）。

export interface LevelDef {
  id: string; // 'ワールド-面'
  n: number; // 点の数
  px: number[]; // 点の座標（盤の単位）
  py: number[];
  e: [number, number][]; // 辺 [はじまり, おわり]。-1 = 点につながらない端（入口・出口）
  ex: [number, number][]; // 点につながらない端の座標（なければ [0,0]）
  sol: number[]; // 正解（辺ごと）
  giv: number[]; // 1 = はじめから入っている辺
  use: number; // 解くのに必要な技の段（1〜6）
}

export const TECH = [
  { name: '', short: '' },
  { name: '部屋ごとの収支', short: '部屋ごと' },
  { name: '1回ずつの消去', short: '1回ずつ' },
  { name: '和の組の列挙', short: '和の組' },
  { name: '全体の収支', short: '全体' },
  { name: 'まとまりの収支', short: 'まとまり' },
  { name: '仮置き', short: '仮置き' },
];
export const WORLD_TEXT = [
  { name: '一つだけ分からない', teach: '部屋に入るネズミと出るネズミは同じ数。分からない道が 1 本だけの部屋を探そう' },
  { name: '1回ずつ', teach: '数は 1 回ずつ。使った数は消えるよ。組が 1 通りしかない部屋も見つけよう' },
  { name: '組み合わせ', teach: '3 本以上分からない部屋は、和が合う組を全部並べて絞ろう' },
  { name: 'ぜんたいでみる', teach: '入口の合計 ＝ 出口の合計。部屋ごとでは見えない関係を使おう' },
  { name: 'ぜんたい ＋ 組み合わせ', teach: '全体の収支と和の組を行ったり来たり。何度も使うよ' },
  { name: 'まとまりでみる', teach: '部屋をまとめて囲むと、境界を通るネズミの出入りも同じ' },
  { name: 'かりおき', teach: '1 つ置いて見て、矛盾したらその数は入らない' },
  { name: 'いりくんだ道', teach: '道が多くてヒントはわずか。ここまでの技を全部使おう' },
  { name: 'ひろがる道', teach: '部屋も道もさらに増える。ひとつずつ確かめて、全部の技をつないでいこう' },
  { name: 'ねずみのながれ', teach: '最後は、いちばん入りくんだ道。ヒントはわずか。ここまでの技のすべてで解こう' },
];
/** 各ワールドの 1 面目で 新しく 必要になる 技の段 */
export const WORLD_TECH = [1, 2, 3, 4, 4, 5, 6, 6, 6, 6];
export const LETTERS = 'ABCDEFGH';

// ---------------------------------------------------------------- 問題
export interface Cons {
  nodes: number; // 点の集合（ビット）
  ins: number[]; // 入る辺（集合の外 → 中）
  outs: number[]; // 出る辺（中 → 外）
  kind: 0 | 1 | 2; // 0 点ごと / 1 全体 / 2 まとまり
}
export interface Puz {
  n: number;
  m: number;
  from: Int8Array;
  to: Int8Array;
  cons: Cons[];
  nodeEdges: number[][]; // 点ごとの辺（入る・出る）
  full: number; // 1..m のビット
}

const popcount = (x: number): number => {
  let c = 0;
  for (; x; x &= x - 1) c++;
  return c;
};
const bitsOf = (mask: number): number[] => {
  const o: number[] = [];
  for (let v = 1; mask >> v; v++) if ((mask >> v) & 1) o.push(v);
  return o;
};

export function puzOf(d: { n: number; e: [number, number][] }): Puz {
  const m = d.e.length;
  const from = Int8Array.from(d.e.map((x) => x[0]));
  const to = Int8Array.from(d.e.map((x) => x[1]));
  const mk = (S: number, kind: 0 | 1 | 2): Cons | null => {
    const ins: number[] = [];
    const outs: number[] = [];
    for (let i = 0; i < m; i++) {
      const a = from[i]! >= 0 && (S >> from[i]!) & 1;
      const b = to[i]! >= 0 && (S >> to[i]!) & 1;
      if (b && !a) ins.push(i);
      else if (a && !b) outs.push(i);
    }
    return ins.length + outs.length ? { nodes: S, ins, outs, kind } : null;
  };
  const adj = new Array<number>(d.n).fill(0);
  for (let i = 0; i < m; i++) if (from[i]! >= 0 && to[i]! >= 0) {
    adj[from[i]!]! |= 1 << to[i]!;
    adj[to[i]!]! |= 1 << from[i]!;
  }
  const connected = (S: number): boolean => {
    let seen = S & -S;
    for (;;) {
      let nx = seen;
      for (let v = 0; v < d.n; v++) if ((seen >> v) & 1) nx |= adj[v]! & S;
      if (nx === seen) break;
      seen = nx;
    }
    return seen === S;
  };
  const cons: Cons[] = [];
  const sig = new Set<string>();
  const push = (c: Cons | null): void => {
    if (!c) return;
    const k = c.ins.join(',') + '|' + c.outs.join(',');
    if (sig.has(k)) return;
    sig.add(k);
    cons.push(c);
  };
  for (let v = 0; v < d.n; v++) push(mk(1 << v, 0));
  const fullS = (1 << d.n) - 1;
  push(mk(fullS, 1));
  const subs: number[] = [];
  for (let S = 1; S < fullS; S++) if (popcount(S) >= 2 && connected(S)) subs.push(S);
  subs.sort((a, b) => popcount(a) - popcount(b) || a - b);
  for (const S of subs) push(mk(S, 2));
  const nodeEdges: number[][] = Array.from({ length: d.n }, () => []);
  for (let i = 0; i < m; i++) {
    if (from[i]! >= 0) nodeEdges[from[i]!]!.push(i);
    if (to[i]! >= 0) nodeEdges[to[i]!]!.push(i);
  }
  return { n: d.n, m, from, to, cons, nodeEdges, full: ((1 << (m + 1)) - 1) & ~1 };
}

// ---------------------------------------------------------------- 状態
export interface St {
  val: Int8Array; // 0 = まだ
  cand: Int32Array; // 候補（ビット v）
  used: number;
}
export function newSt(P: Puz, given: ArrayLike<number>): St {
  const val = new Int8Array(P.m);
  let used = 0;
  for (let i = 0; i < P.m; i++) if (given[i]) {
    val[i] = given[i]!;
    used |= 1 << given[i]!;
  }
  const cand = new Int32Array(P.m);
  for (let i = 0; i < P.m; i++) cand[i] = val[i] ? 1 << val[i]! : P.full & ~used;
  return { val, cand, used };
}
export const cloneSt = (s: St): St => ({ val: Int8Array.from(s.val), cand: Int32Array.from(s.cand), used: s.used });
const placed = (st: St): number => st.val.reduce((a, v) => a + (v ? 1 : 0), 0);

function place(P: Puz, st: St, e: number, v: number): boolean {
  if (v < 1 || v > P.m || (st.used >> v) & 1 || !((st.cand[e]! >> v) & 1)) return false;
  st.val[e] = v;
  st.cand[e] = 1 << v;
  st.used |= 1 << v;
  return true;
}

export interface Step {
  level: number; // 技の段
  cons: number; // 使った まとまり（なければ -1）
  edge: number; // 置いた / 絞った 辺（仮置きは 置いてみた 辺）
  value: number; // 置いた 数（消去だけなら 0）
  placed: boolean;
  probe?: number; // 仮置きで 置いてみた 数
}
const BAD = 'bad' as const;
type Res = Step | null | typeof BAD;

/** 1 つの まとまりの 和の組を 列挙して 候補を 絞る。未確定が ucap 本より 多い ときは 何もしない */
function gac(P: Puz, st: St, ci: number, ucap: number, minU = 0): Res {
  const c = P.cons[ci]!;
  const U: number[] = [];
  const sg: number[] = [];
  let K = 0;
  for (const e of c.ins) if (st.val[e]) K += st.val[e]!;
  else (U.push(e), sg.push(1));
  for (const e of c.outs) if (st.val[e]) K -= st.val[e]!;
  else (U.push(e), sg.push(-1));
  const k = U.length;
  if (k === 0) return K === 0 ? null : BAD;
  if (k > ucap || k < minU) return null;
  // Σ sg*x = -K
  const T = -K;
  const sup = new Int32Array(k);
  const cd = U.map((e) => st.cand[e]! & ~st.used);
  const xs = new Int32Array(k);
  const rec = (i: number, sum: number, usedL: number): void => {
    if (i === k - 1) {
      const x = sg[i]! * (T - sum);
      if (x < 1 || x > P.m || (usedL >> x) & 1 || !((cd[i]! >> x) & 1)) return;
      xs[i] = x;
      for (let j = 0; j < k; j++) sup[j]! |= 1 << xs[j]!;
      return;
    }
    for (let x of bitsOf(cd[i]!)) {
      if ((usedL >> x) & 1) continue;
      xs[i] = x;
      rec(i + 1, sum + sg[i]! * x, usedL | (1 << x));
    }
  };
  rec(0, 0, 0);
  let changed = -1;
  for (let j = 0; j < k; j++) {
    const nc = cd[j]! & sup[j]!;
    if (!nc) return BAD;
    if (nc !== (st.cand[U[j]!]! & ~st.used)) changed = j;
  }
  if (changed < 0) return null;
  let first = -1;
  for (let j = 0; j < k; j++) {
    const nc = cd[j]! & sup[j]!;
    if (nc !== (st.cand[U[j]!]! & ~st.used)) {
      st.cand[U[j]!] = nc;
      if (first < 0) first = U[j]!;
    }
  }
  const lvl = c.kind === 0 ? (k === 1 ? 1 : k === 2 ? 2 : 3) : c.kind === 1 ? 4 : 5;
  return { level: lvl, cons: ci, edge: first, value: 0, placed: false };
}

/** 1 つだけ 技を 当てる（いちばん 軽い 技から）。進んだら Step、進まなければ null、矛盾なら BAD。 */
export function stepOnce(P: Puz, st: St, maxLevel: number, ucap = 5): Res {
  // L1: 未確定が 1 本の 点
  for (let ci = 0; ci < P.cons.length; ci++) {
    const c = P.cons[ci]!;
    if (c.kind !== 0) break;
    let un = -1;
    let cnt = 0;
    let K = 0;
    for (const e of c.ins) if (st.val[e]) K += st.val[e]!;
    else (un = e, cnt++);
    for (const e of c.outs) if (st.val[e]) K -= st.val[e]!;
    else (un = e, cnt++);
    if (cnt === 0 && K !== 0) return BAD;
    if (cnt !== 1) continue;
    const isIn = c.ins.includes(un);
    const v = isIn ? -K : K;
    if (!place(P, st, un, v)) return BAD;
    return { level: 1, cons: ci, edge: un, value: v, placed: true };
  }
  if (maxLevel < 2) return null;
  // L2: 使った 数を 消す / 1 つに 絞られた 辺 / その数が 入る辺が 1 本だけ
  let first = -1;
  for (let e = 0; e < P.m; e++)
    if (!st.val[e] && st.cand[e]! & st.used) {
      st.cand[e] = st.cand[e]! & ~st.used;
      if (first < 0) first = e;
    }
  for (let e = 0; e < P.m; e++) if (!st.val[e] && !st.cand[e]) return BAD;
  for (let e = 0; e < P.m; e++) {
    if (st.val[e]) continue;
    const cd = st.cand[e]!;
    if ((cd & (cd - 1)) === 0) {
      const v = Math.log2(cd);
      if (!place(P, st, e, v)) return BAD;
      return { level: 2, cons: -1, edge: e, value: v, placed: true };
    }
  }
  for (let v = 1; v <= P.m; v++) {
    if ((st.used >> v) & 1) continue;
    let at = -1;
    let cnt = 0;
    for (let e = 0; e < P.m; e++) if (!st.val[e] && (st.cand[e]! >> v) & 1) (at = e, cnt++);
    if (cnt === 0) return BAD;
    if (cnt === 1) {
      if (!place(P, st, at, v)) return BAD;
      return { level: 2, cons: -1, edge: at, value: v, placed: true };
    }
  }
  if (first >= 0) return { level: 2, cons: -1, edge: first, value: 0, placed: false };
  // 点ごとの 和の組（2 本まで = 1回ずつの消去、それ以上 = 和の組の列挙）
  const tier = (from: number, to: number, ucap2: number, minU: number): Res => {
    for (let ci = from; ci < to; ci++) {
      const r = gac(P, st, ci, ucap2, minU);
      if (r) return r;
    }
    return null;
  };
  const nNode = P.cons.filter((c) => c.kind === 0).length;
  const nAll = nNode + P.cons.filter((c) => c.kind === 1).length;
  let r = tier(0, nNode, 2, 2);
  if (r) return r;
  if (maxLevel < 3) return null;
  r = tier(0, nNode, ucap, 3);
  if (r) return r;
  if (maxLevel < 4) return null;
  r = tier(nNode, nAll, ucap, 0);
  if (r) return r;
  if (maxLevel < 5) return null;
  r = tier(nAll, P.cons.length, ucap, 0);
  if (r) return r;
  if (maxLevel < 6) return null;
  // L6: 仮置き。置いてみて（技の段 5 までで）矛盾が出たら、その数は入らない
  const order: number[] = [];
  for (let e = 0; e < P.m; e++) if (!st.val[e]) order.push(e);
  order.sort((a, b) => popcount(st.cand[a]!) - popcount(st.cand[b]!));
  for (const e of order) {
    for (const v of bitsOf(st.cand[e]!)) {
      const t = cloneSt(st);
      let bad = !place(P, t, e, v);
      while (!bad) {
        const s = stepOnce(P, t, 5, ucap);
        if (s === BAD) bad = true;
        else if (!s) break;
      }
      if (bad) {
        st.cand[e] = st.cand[e]! & ~(1 << v);
        if (!st.cand[e]) return BAD;
        return { level: 6, cons: -1, edge: e, value: 0, placed: false, probe: v };
      }
    }
  }
  return null;
}

export interface Solved {
  ok: boolean; // 全部 置けた
  bad: boolean;
  steps: Step[];
}
/** 技の段 maxLevel まで 使って、進める 限り 進める */
export function solveWith(P: Puz, st: St, maxLevel: number, ucap = 5): Solved {
  const steps: Step[] = [];
  for (let g = 0; g < 2000; g++) {
    const s = stepOnce(P, st, maxLevel, ucap);
    if (s === BAD) return { ok: false, bad: true, steps };
    if (!s) break;
    steps.push(s);
    if (placed(st) === P.m) break;
  }
  return { ok: placed(st) === P.m && valid(P, st.val), bad: false, steps };
}
/** 全部置いた状態が ルールを 満たすか */
export function valid(P: Puz, val: ArrayLike<number>): boolean {
  const seen = new Set<number>();
  for (let i = 0; i < P.m; i++) {
    if (!val[i] || val[i]! > P.m || seen.has(val[i]!)) return false;
    seen.add(val[i]!);
  }
  for (const c of P.cons) {
    if (c.kind !== 0) continue;
    let s = 0;
    for (const e of c.ins) s += val[e]!;
    for (const e of c.outs) s -= val[e]!;
    if (s !== 0) return false;
  }
  return true;
}

/** 必要な 技の段（1〜6。6 でも 解けなければ 7） */
export function needLevel(P: Puz, giv: ArrayLike<number>, ucap = 5): number {
  for (let L = 1; L <= 6; L++) {
    const st = newSt(P, giv);
    if (solveWith(P, st, L, ucap).ok) return L;
  }
  return 7;
}

/** 技の使った 回数（段ごと）と 連鎖の 長さ。連鎖 = 置いた 辺が 前に 置いた 辺に（絞った 候補を 通して も）頼る 段数の いちばん 長い もの（近似） */
export function profile(P: Puz, giv: ArrayLike<number>, L: number, ucap = 5): { used: number[]; chain: number; ok: boolean } {
  const used = [0, 0, 0, 0, 0, 0, 0];
  const st = newSt(P, giv);
  const dp = new Array<number>(P.m).fill(0);
  const cd = new Array<number>(P.m).fill(0);
  let chain = 0;
  let maxP = 0;
  for (let g = 0; g < 2000 && placed(st) < P.m; g++) {
    const before = Int8Array.from(st.val);
    const s = stepOnce(P, st, L, ucap);
    if (!s || s === BAD) return { used, chain, ok: false };
    used[s.level]!++;
    if (s.cons >= 0) {
      const c = P.cons[s.cons]!;
      let mx = 0;
      for (const e of [...c.ins, ...c.outs]) {
        if (e === s.edge && s.placed) continue;
        mx = Math.max(mx, before[e] ? dp[e]! : cd[e]!);
      }
      const d = mx + (s.placed ? 1 : 0);
      if (s.placed) {
        dp[s.edge] = d;
        chain = Math.max(chain, d);
        maxP = Math.max(maxP, d);
      } else for (const e of [...c.ins, ...c.outs]) if (!before[e]) cd[e] = Math.max(cd[e]!, d);
    } else if (s.placed) {
      const d = Math.max(maxP, cd[s.edge]!) + 1;
      dp[s.edge] = d;
      chain = Math.max(chain, d);
      maxP = Math.max(maxP, d);
    }
  }
  return { used, chain, ok: placed(st) === P.m };
}

// ---------------------------------------------------------------- 全探索（実装 A: 伝播 + 深さ優先）
export function solveAll(P: Puz, giv: ArrayLike<number>, limit = 2): number[][] {
  const out: number[][] = [];
  const rec = (st: St): void => {
    if (out.length >= limit) return;
    for (;;) {
      const s = stepOnce(P, st, 5, 6);
      if (s === BAD) return;
      if (!s) break;
    }
    let best = -1;
    let bc = 99;
    for (let e = 0; e < P.m; e++) {
      if (st.val[e]) continue;
      const c = popcount(st.cand[e]! & ~st.used);
      if (c < bc) (bc = c, best = e);
    }
    if (best < 0) {
      if (valid(P, st.val)) out.push(Array.from(st.val));
      return;
    }
    for (const v of bitsOf(st.cand[best]! & ~st.used)) {
      const t = cloneSt(st);
      if (!place(P, t, best, v)) continue;
      rec(t);
      if (out.length >= limit) return;
    }
  };
  rec(newSt(P, giv));
  return out;
}

/** でたらめ成功率の log10（あいている辺に 1〜m を 一様に でたらめに 入れて 全部 当たる 確率の −log10） */
export function randomLog10(P: Puz, giv: ArrayLike<number>): number {
  let u = 0;
  for (let i = 0; i < P.m; i++) if (!giv[i]) u++;
  return u * Math.log10(P.m);
}

// ---------------------------------------------------------------- 画面で 使う（誤り・ヒント）
export interface Errs {
  edges: Set<number>; // 同じ数が かさなった 辺
  nodes: Set<number>; // 収支が 成り立たない 点
}
export function errorsOf(P: Puz, val: ArrayLike<number>): Errs {
  const edges = new Set<number>();
  const nodes = new Set<number>();
  const at = new Map<number, number[]>();
  for (let i = 0; i < P.m; i++) if (val[i]) (at.get(val[i]!) ?? at.set(val[i]!, []).get(val[i]!)!).push(i);
  for (const l of at.values()) if (l.length > 1) for (const e of l) edges.add(e);
  const st = newSt(P, new Array(P.m).fill(0));
  for (let ci = 0; ci < P.cons.length; ci++) {
    const c = P.cons[ci]!;
    if (c.kind !== 0) break;
    // 置いた 数だけで この点が 成り立つか（残りを 使われていない 数で 組めるか）
    const s2 = cloneSt(st);
    for (let i = 0; i < P.m; i++) if (val[i]) {
      s2.val[i] = val[i]!;
      s2.cand[i] = 1 << val[i]!;
      s2.used |= 1 << val[i]!;
    }
    for (let i = 0; i < P.m; i++) if (!s2.val[i]) s2.cand[i] = P.full & ~s2.used;
    if (gac(P, s2, ci, 9) === BAD) nodes.add(Math.round(Math.log2(c.nodes)));
  }
  return { edges, nodes };
}

export type Hint =
  | { kind: 'done' }
  | { kind: 'mistake'; edges: number[]; text: string }
  | { kind: 'move'; level: number; name: string; cons: number; nodes: number[]; edges: number[]; edge: number; value: number; probe?: number };

/** いまの 状態（置いた 数は 正解と 合って いる）から 次に 置ける 辺を 1 つ。いちばん 軽い 技で 置ける 辺。 */
export function hintFor(P: Puz, val: ArrayLike<number>, sol: ArrayLike<number>, maxLevel: number, ucap = 5): Hint {
  const wrong: number[] = [];
  for (let i = 0; i < P.m; i++) if (val[i] && val[i] !== sol[i]) wrong.push(i);
  if (wrong.length) return { kind: 'mistake', edges: wrong, text: '違う数が入っている道があるよ（赤いところ）' };
  const st = newSt(P, val);
  if (placed(st) === P.m) return { kind: 'done' };
  let lvl = 0;
  let lastCons = -1;
  let lastEdges: number[] = [];
  for (let g = 0; g < 500; g++) {
    const s = stepOnce(P, st, maxLevel, ucap);
    if (s === BAD || !s) break;
    lvl = Math.max(lvl, s.level);
    if (s.cons >= 0) lastCons = s.cons;
    if (s.placed) {
      const c = lastCons >= 0 ? P.cons[lastCons]! : null;
      const nodes = c ? Array.from({ length: P.n }, (_, i) => i).filter((i) => (c.nodes >> i) & 1) : [];
      lastEdges = c ? [...c.ins, ...c.outs] : [s.edge];
      return { kind: 'move', level: s.level === 1 ? 1 : Math.max(lvl, s.level), name: TECH[Math.max(lvl, s.level)]!.name, cons: lastCons, nodes, edges: lastEdges, edge: s.edge, value: s.value, probe: s.probe };
    }
  }
  // 技で 進めない とき: 正解の 辺を 1 つ 教える
  const e = Array.from({ length: P.m }, (_, i) => i).find((i) => !val[i])!;
  return { kind: 'move', level: 7, name: '', cons: -1, nodes: [], edges: [e], edge: e, value: sol[e]! };
}
