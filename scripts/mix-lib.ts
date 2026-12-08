// お試し版 2（混ぜた版）の 生成・2 つの 解き方・技の 段階化ソルバー。
//   実装 A: 技の段階化ソルバー（本編と 同じ 6 段）＋ 深さ優先。最後は src/mix.ts の 最大流で 流し方が あるかを 確かめる。
//   実装 B: 道ごとの ネズミの 数を 全部 試す 全探索（伝播も 技も 最大流も 使わない）。
// 数の無い 道の ネズミは、その道に つながる 数つきの ノードの 数 以下（生成で 必ず つなぐ）なので 1〜k で 足りる。
import { mixFeasible, type Kind, type MixDef } from '../src/mix.ts';
import { mulberry32 } from '../src/rng.ts';

export type Shape = Pick<MixDef, 'kind' | 'x' | 'y' | 'e'>;
export type Slots = Pick<MixDef, 'ns' | 'es'>;
type Def = Shape & Slots;

// ---------------------------------------------------------------- 形を作る
export function genShape(seed: number, W: number, H: number, drop: number, extra: number): Shape | null {
  const R = mulberry32(seed);
  const ri = (n: number): number => Math.floor(R() * n);
  const pts: [number, number][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) pts.push([x, y]);
  for (let d = 0; d < drop; d++) pts.splice(ri(pts.length), 1);
  const id = new Map(pts.map((p, i) => [p.join(','), i]));
  const n = pts.length;
  const cand: [number, number][] = [];
  pts.forEach(([x, y], i) => {
    const r = id.get(`${x + 1},${y}`);
    const d = id.get(`${x},${y + 1}`);
    if (r !== undefined) cand.push([i, r]);
    if (d !== undefined) cand.push([i, d]);
  });
  for (let i = cand.length - 1; i > 0; i--) {
    const j = ri(i + 1);
    [cand[i], cand[j]] = [cand[j]!, cand[i]!];
  }
  // 全域木 ＋ いくつか
  const par = Array.from({ length: n }, (_, i) => i);
  const find = (a: number): number => (par[a] === a ? a : (par[a] = find(par[a]!)));
  const und: [number, number][] = [];
  for (const [a, b] of cand) {
    if (find(a) !== find(b)) (par[find(a)] = find(b), und.push([a, b]));
    else if (R() < extra) und.push([a, b]);
  }
  if (new Set(pts.map((_, i) => find(i))).size !== 1) return null;
  // 向き: 並びの 早い → 遅い（輪が できない）。部屋が みな 道 3 本以上に なる 並びを 探す
  for (let tries = 0; tries < 3000; tries++) {
    const rank = pts.map(([x, y]) => x + y + R() * 2.5);
    const e = und.map(([a, b]) => (rank[a]! < rank[b]! ? [a, b] : [b, a]) as [number, number]);
    const indeg = new Array(n).fill(0);
    const outdeg = new Array(n).fill(0);
    for (const [a, b] of e) (outdeg[a]++, indeg[b]++);
    const kind: Kind[] = pts.map((_, v) => (indeg[v] === 0 ? 'nest' : outdeg[v] === 0 ? 'cheese' : 'room'));
    // 部屋は 道 3 本以上（2 本だと 入る = 出る で 2 本が 同じ数に なる）
    if (kind.some((k, v) => k === 'room' && indeg[v] + outdeg[v] < 3)) continue;
    const cnt = (k: Kind): number => kind.filter((x) => x === k).length;
    if (cnt('nest') < 1 || cnt('cheese') < 1 || cnt('room') < 2 || cnt('nest') > 4 || cnt('cheese') > 4) continue;
    return { kind, x: pts.map((p) => p[0]), y: pts.map((p) => p[1]), e };
  }
  return null;
}
/** 数の無い 道は、どちらかの はしが 数つきの ノード（ネズミの 数に 上限が つく） */
export const slotsOk = (d: Def): boolean => d.e.every(([a, b], i) => d.es[i] || d.ns[a] || d.ns[b]);

// ---------------------------------------------------------------- 変数と 決まり
interface Model {
  k: number;
  nv: number;
  slot: boolean[]; // ます か（数の無い 道は false）
  typ: ('n' | 'e' | 'f')[]; // ノードの ます / 道の ます / 数の無い 道
  ref: number[]; // ノード番号 か 道番号
  cons: { vars: number[]; coef: number[]; kind: 0 | 1 | 2; mixed: boolean; free: boolean }[]; // 0 ノード / 1 全体 / 2 まとまり
  nodeVar: number[]; // ノード → 変数（無ければ -1）
  edgeVar: number[];
}
export function model(d: Def, withSub = true): Model {
  const n = d.kind.length;
  const typ: Model['typ'] = [];
  const ref: number[] = [];
  const nodeVar = new Array<number>(n).fill(-1);
  const edgeVar: number[] = [];
  for (let v = 0; v < n; v++) if (d.ns[v]) ((nodeVar[v] = typ.length), typ.push('n'), ref.push(v));
  d.e.forEach((_, i) => {
    edgeVar.push(typ.length);
    typ.push(d.es[i] ? 'e' : 'f');
    ref.push(i);
  });
  const slot = typ.map((t) => t !== 'f');
  const k = slot.filter(Boolean).length;
  const cons: Model['cons'] = [];
  const push = (terms: [number, number][], kind: 0 | 1 | 2): void => {
    const m = new Map<number, number>();
    for (const [x, c] of terms) m.set(x, (m.get(x) ?? 0) + c);
    const vars = [...m].filter(([, c]) => c !== 0).map(([x]) => x);
    const coef = vars.map((x) => m.get(x)!);
    if (!vars.length) return;
    const key = vars.map((x, i) => x * coef[i]!).sort().join();
    if (cons.some((c) => c.vars.map((x, i) => x * c.coef[i]!).sort().join() === key)) return;
    const ts = new Set(vars.map((x) => typ[x]));
    cons.push({ vars, coef, kind, mixed: ts.has('n') && ts.has('e'), free: ts.has('f') });
  };
  const ins = (v: number): number[] => d.e.flatMap(([, b], i) => (b === v ? [edgeVar[i]!] : []));
  const outs = (v: number): number[] => d.e.flatMap(([a], i) => (a === v ? [edgeVar[i]!] : []));
  for (let v = 0; v < n; v++) {
    const T = nodeVar[v]!;
    const kd = d.kind[v];
    if (kd === 'room') {
      push([...ins(v).map((x) => [x, 1] as [number, number]), ...outs(v).map((x) => [x, -1] as [number, number])], 0);
      if (T >= 0) {
        push([...ins(v).map((x) => [x, 1] as [number, number]), [T, -1]], 0);
        push([...outs(v).map((x) => [x, 1] as [number, number]), [T, -1]], 0);
      }
    } else if (T >= 0) push([...(kd === 'nest' ? outs(v) : ins(v)).map((x) => [x, 1] as [number, number]), [T, -1]], 0);
  }
  // まとまり（つながった ノードの 集まり。巣・チーズは 数つきの ときだけ 入れられる）
  const okNode = (v: number): boolean => d.kind[v] === 'room' || d.ns[v]!;
  const adj = (S: number): boolean => {
    // つながっているか
    const first = S & -S;
    let seen = first;
    let grow = true;
    while (grow) {
      grow = false;
      for (const [a, b] of d.e) {
        const A = 1 << a;
        const B = 1 << b;
        if (S & A && S & B && !(seen & A) !== !(seen & B)) ((seen |= A | B), (grow = true));
      }
    }
    return seen === S;
  };
  const full = (1 << n) - 1;
  for (let S = 1; S <= full; S++) {
    let pc = 0;
    let ok = true;
    for (let v = 0; v < n; v++) if ((S >> v) & 1) (pc++, (ok &&= okNode(v)));
    if (!ok || pc < 2) continue;
    const isWhole = S === full;
    if (!isWhole && !withSub) continue;
    if (!adj(S)) continue;
    const terms: [number, number][] = [];
    d.e.forEach(([a, b], i) => {
      const A = (S >> a) & 1;
      const B = (S >> b) & 1;
      if (B && !A) terms.push([edgeVar[i]!, 1]);
      if (A && !B) terms.push([edgeVar[i]!, -1]);
    });
    for (let v = 0; v < n; v++) {
      if (!((S >> v) & 1)) continue;
      if (d.kind[v] === 'nest') terms.push([nodeVar[v]!, -1]);
      if (d.kind[v] === 'cheese') terms.push([nodeVar[v]!, 1]);
    }
    push(terms, isWhole ? 1 : 2);
  }
  return { k, nv: typ.length, slot, typ, ref, cons, nodeVar, edgeVar };
}

// ---------------------------------------------------------------- 伝播
const pc = (x: number): number => {
  let c = 0;
  for (; x; x &= x - 1) c++;
  return c;
};
const lowBit = (x: number): number => 31 - Math.clz32(x & -x);
export interface Log {
  stage: number[]; // 段ごとの 推論の 回数（1〜6）
  mixed: number; // 道の ます と ノードの ます を 両方 含む 決まりでの 推論
  free: number; // 数の無い 道を 含む 決まりでの 推論
  steps: number;
}
const newLog = (): Log => ({ stage: [0, 0, 0, 0, 0, 0, 0], mixed: 0, free: 0, steps: 0 });

/** 決まり 1 つを 組の 列挙で 絞る。変わったら true、矛盾なら null */
function gac(M: Model, D: Int32Array, ci: number, maxU: number, onlyOne: boolean): boolean | null {
  const c = M.cons[ci]!;
  const U: number[] = [];
  const cu: number[] = [];
  let sum = 0;
  for (let j = 0; j < c.vars.length; j++) {
    const x = c.vars[j]!;
    if (pc(D[x]!) === 1) sum += c.coef[j]! * lowBit(D[x]!);
    else (U.push(x), cu.push(c.coef[j]!));
  }
  if (!U.length) return sum === 0 ? false : null;
  if (U.length > maxU || (onlyOne && U.length !== 1)) return false;
  const sup = new Int32Array(U.length);
  const cur = new Array<number>(U.length).fill(0);
  // 残りの 変数で 動かせる 幅（枝刈り）
  const lo = new Array<number>(U.length + 1).fill(0);
  const hi = new Array<number>(U.length + 1).fill(0);
  for (let j = U.length - 1; j >= 0; j--) {
    const a = lowBit(D[U[j]!]!);
    const b = 31 - Math.clz32(D[U[j]!]!);
    lo[j] = lo[j + 1]! + (cu[j]! > 0 ? a : -b);
    hi[j] = hi[j + 1]! + (cu[j]! > 0 ? b : -a);
  }
  const rec = (j: number, s: number, used: number): void => {
    if (s + lo[j]! > 0 || s + hi[j]! < 0) return;
    if (j === U.length) {
      if (s === 0) for (let q = 0; q < U.length; q++) sup[q]! |= 1 << cur[q]!;
      return;
    }
    let dm = D[U[j]!]!;
    if (M.slot[U[j]!]) dm &= ~used;
    for (; dm; dm &= dm - 1) {
      const v = lowBit(dm);
      cur[j] = v;
      rec(j + 1, s + cu[j]! * v, M.slot[U[j]!] ? used | (1 << v) : used);
    }
  };
  rec(0, sum, 0);
  let ch = false;
  for (let q = 0; q < U.length; q++) {
    if (!sup[q]) return null;
    if (sup[q] !== D[U[q]!]) ((D[U[q]!] = sup[q]!), (ch = true));
  }
  return ch;
}
/** 1 回ずつ: 決まった 数を ほかの ますから 消す ＋ その数が 入る ますが 1 つだけ */
function allDiff(M: Model, D: Int32Array): boolean | null {
  let ch = false;
  let fixed = 0;
  for (let x = 0; x < M.nv; x++) if (M.slot[x] && pc(D[x]!) === 1) {
    if (fixed & D[x]!) return null;
    fixed |= D[x]!;
  }
  for (let x = 0; x < M.nv; x++) if (M.slot[x] && pc(D[x]!) > 1 && D[x]! & fixed) {
    D[x]! &= ~fixed;
    if (!D[x]) return null;
    ch = true;
  }
  for (let v = 1; v <= M.k; v++) {
    const b = 1 << v;
    let only = -1;
    let cnt = 0;
    for (let x = 0; x < M.nv; x++) if (M.slot[x] && D[x]! & b) ((cnt++), (only = x));
    if (!cnt) return null;
    if (cnt === 1 && D[only]! !== b) ((D[only] = b), (ch = true));
  }
  return ch;
}
const initDom = (M: Model, d: Def, gn: ArrayLike<number>, ge: ArrayLike<number>): Int32Array => {
  const all = ((1 << (M.k + 1)) - 1) & ~1;
  const D = new Int32Array(M.nv).fill(all);
  for (let x = 0; x < M.nv; x++) {
    const g = M.typ[x] === 'n' ? gn[M.ref[x]!]! : M.typ[x] === 'e' ? ge[M.ref[x]!]! : 0;
    if (g) D[x] = 1 << g;
  }
  void d;
  return D;
};
/** 段 st まで の 技で、1 回 進める。進んだら その 段、無ければ 0、矛盾なら -1 */
function stepOnce(M: Model, D: Int32Array, st: number, log: Log | null): number {
  const tryCons = (kinds: number[], maxU: number, onlyOne: boolean, s: number): number => {
    for (let ci = 0; ci < M.cons.length; ci++) {
      if (!kinds.includes(M.cons[ci]!.kind)) continue;
      const r = gac(M, D, ci, maxU, onlyOne);
      if (r === null) return -1;
      if (r) {
        if (log) {
          log.stage[s]!++;
          log.steps++;
          if (M.cons[ci]!.mixed) log.mixed++;
          if (M.cons[ci]!.free) log.free++;
        }
        return s;
      }
    }
    return 0;
  };
  let r = tryCons([0], 5, true, 1);
  if (r) return r;
  if (st >= 2) {
    const a = allDiff(M, D);
    if (a === null) return -1;
    if (a) {
      if (log) (log.stage[2]!++, log.steps++);
      return 2;
    }
    r = tryCons([0], 2, false, 2);
    if (r) return r;
  }
  if (st >= 3 && (r = tryCons([0], 5, false, 3))) return r;
  if (st >= 4 && (r = tryCons([1], 6, false, 4))) return r;
  if (st >= 5 && (r = tryCons([2], 5, false, 5))) return r;
  return 0;
}
const done = (M: Model, D: Int32Array): boolean => {
  for (let x = 0; x < M.nv; x++) if (M.slot[x] && pc(D[x]!) !== 1) return false;
  return true;
};
const feasibleOf = (d: Def, M: Model, D: Int32Array): boolean =>
  mixFeasible(
    d,
    d.kind.map((_, v) => (M.nodeVar[v]! >= 0 ? lowBit(D[M.nodeVar[v]!]!) : 0)),
    d.e.map((_, i) => (d.es[i] ? lowBit(D[M.edgeVar[i]!]!) : 0)),
  );
/** 段 st までで 進めきる。矛盾なら false */
function propagate(M: Model, D: Int32Array, st: number): boolean {
  for (;;) {
    const r = stepOnce(M, D, st, null);
    void 0;
    if (r < 0) return false;
    if (!r) return true;
  }
}
/** 人の 解き方: いちばん 低い 段から 使う。解けた 最高段（解けなければ 99）と 記録 */
export function rate(d: Def, gn: ArrayLike<number>, ge: ArrayLike<number>): { max: number; log: Log; open: number } {
  const M = model(d);
  const D = initDom(M, d, gn, ge);
  const log = newLog();
  // 最初の 一手の 数（段 2 まで で すぐ 決まる ますの 数）＝ 入り口の 多さ
  const D0 = D.slice();
  propagateOneRound(M, D0);
  const open = M.slot.filter((s, x) => s && pc(D0[x]!) === 1 && pc(D[x]!) > 1).length;
  let max = 0;
  for (;;) {
    if (done(M, D)) return { max: feasibleOf(d, M, D) ? max : 99, log, open };
    let r = 0;
    for (let st = 1; st <= 5 && !r; st++) r = stepOnce(M, D, st, log);
    if (r < 0) return { max: 99, log, open };
    if (r) {
      max = Math.max(max, r);
      continue;
    }
    // 仮置き: 1 つ 置いて 段 5 まで 進めて 矛盾したら 消す
    let hit = false;
    for (let x = 0; x < M.nv && !hit; x++) {
      if (pc(D[x]!) < 2) continue;
      for (let dm = D[x]!; dm; dm &= dm - 1) {
        const T = D.slice();
        T[x] = dm & -dm;
        if (!propagate(M, T, 5) || (done(M, T) && !feasibleOf(d, M, T))) {
          D[x]! &= ~(dm & -dm);
          hit = true;
          break;
        }
      }
    }
    if (!hit) return { max: 99, log, open };
    log.stage[6]!++;
    log.steps++;
    max = 6;
  }
}
function propagateOneRound(M: Model, D: Int32Array): void {
  // 段 2 まで を 1 周（最初の 時点で 何か所 手が つくか）
  for (let ci = 0; ci < M.cons.length; ci++) if (M.cons[ci]!.kind === 0) gac(M, D, ci, 2, false);
  allDiff(M, D);
}

/** 実装 A: 解の 数（上限 lim）。ますの 数の 並びを 返す（ノード、道） */
export function solveA(d: Def, gn: ArrayLike<number>, ge: ArrayLike<number>, lim = 2): { n: number[]; e: number[] }[] {
  const M = model(d, false);
  const out: { n: number[]; e: number[] }[] = [];
  const rec = (D: Int32Array): void => {
    if (out.length >= lim) return;
    if (!propagate(M, D, 4)) return;
    let best = -1;
    for (let x = 0; x < M.nv; x++) if (M.slot[x] && pc(D[x]!) > 1 && (best < 0 || pc(D[x]!) < pc(D[best]!))) best = x;
    if (best < 0) {
      const vn = d.kind.map((_, v) => (M.nodeVar[v]! >= 0 ? lowBit(D[M.nodeVar[v]!]!) : 0));
      const ve = d.e.map((_, i) => (d.es[i] ? lowBit(D[M.edgeVar[i]!]!) : 0));
      if (mixFeasible(d, vn, ve)) out.push({ n: vn, e: ve });
      return;
    }
    for (let dm = D[best]!; dm; dm &= dm - 1) {
      const T = D.slice();
      T[best] = dm & -dm;
      rec(T);
    }
  };
  rec(initDom(M, d, gn, ge));
  return out;
}

/** 実装 B: 道の ネズミの 数を 全部 試す。ますの 数の 並び（重なりなし）を 返す */
export function bruteB(d: Def, gn: ArrayLike<number>, ge: ArrayLike<number>, lim = 2, order?: () => number, budget = Infinity): { n: number[]; e: number[] }[] {
  let calls = 0;
  const n = d.kind.length;
  const k = d.ns.filter(Boolean).length + d.es.filter(Boolean).length;
  const m = d.e.length;
  // 道を はじまりの 並び順で（部屋の 入る道が 出る道より 先に 決まる）
  const topo: number[] = [];
  const indeg = d.kind.map((_, v) => d.e.filter((x) => x[1] === v).length);
  const q = d.kind.map((_, v) => v).filter((v) => indeg[v] === 0);
  while (q.length) {
    const u = q.shift()!;
    topo.push(u);
    for (const [a, b] of d.e) if (a === u && --indeg[b]! === 0) q.push(b);
  }
  const pos = new Array<number>(n);
  topo.forEach((v, i) => (pos[v] = i));
  const ord = d.e.map((_, i) => i).sort((i, j) => pos[d.e[i]![0]]! - pos[d.e[j]![0]]! || pos[d.e[i]![1]]! - pos[d.e[j]![1]]!);
  const lastIn = new Array<number>(n).fill(-1);
  const lastAll = new Array<number>(n).fill(-1);
  ord.forEach((ei, t) => {
    const [a, b] = d.e[ei]!;
    lastIn[b] = Math.max(lastIn[b]!, t);
    lastAll[a] = Math.max(lastAll[a]!, t);
    lastAll[b] = Math.max(lastAll[b]!, t);
  });
  const f = new Array<number>(m).fill(0);
  const inS = new Array<number>(n).fill(0);
  const outS = new Array<number>(n).fill(0);
  const outLeft = d.kind.map((_, v) => d.e.filter((x) => x[0] === v).length);
  const found = new Map<string, { n: number[]; e: number[] }>();
  let used = 0; // 使った 数（ビット）
  const nodeVal = (v: number): number => (d.kind[v] === 'nest' ? outS[v]! : inS[v]!);
  const rec = (t: number): void => {
    if (found.size >= lim || ++calls > budget) return;
    if (t === m) {
      const vn = d.kind.map((_, v) => (d.ns[v] ? nodeVal(v) : 0));
      const ve = d.e.map((_, i) => (d.es[i] ? f[i]! : 0));
      found.set(`${vn}|${ve}`, { n: vn, e: ve });
      return;
    }
    const ei = ord[t]!;
    const [a, b] = d.e[ei]!;
    const vals = Array.from({ length: k }, (_, i) => i + 1);
    if (order) for (let i = k - 1; i > 0; i--) {
      const j = Math.floor(order() * (i + 1));
      [vals[i], vals[j]] = [vals[j]!, vals[i]!];
    }
    for (const x of vals) {
      if (d.es[ei] && ((used >> x) & 1 || (ge[ei] && ge[ei] !== x))) continue;
      f[ei] = x;
      outS[a]! += x;
      inS[b]! += x;
      outLeft[a]!--;
      let addMask = d.es[ei] ? 1 << x : 0;
      let ok = true;
      // 部屋: 入る道が 決まったら、出る道の 残りが 足りるか
      for (const v of [a, b]) {
        if (!ok) break;
        if (d.kind[v] === 'room' && lastIn[v]! <= t) {
          if (outS[v]! + outLeft[v]! > inS[v]!) ok = false;
          if (outLeft[v] === 0 && outS[v] !== inS[v]) ok = false;
        }
        if (d.ns[v] && nodeVal(v) > k) ok = false;
        if (ok && d.ns[v] && lastAll[v] === t) {
          const T = nodeVal(v);
          const g = gn[v]!;
          if ((used | addMask) & (1 << T) || (g && g !== T)) ok = false;
          else addMask |= 1 << T;
        }
      }
      if (ok) {
        const save = used;
        used |= addMask;
        rec(t + 1);
        used = save;
      }
      f[ei] = 0;
      outS[a]! -= x;
      inS[b]! -= x;
      outLeft[a]!++;
      if (found.size >= lim) return;
    }
  };
  rec(0);
  return [...found.values()];
}

/** 正解を 1 つ 決めて、ヒントを 減らす（実装 A で 唯一解を 保つ）。最小 ではなく 極小 */
export function makePuzzle(d: Def, seed: number, given?: { n: number[]; e: number[] }): { sn: number[]; se: number[]; gn: number[]; ge: number[] } | null {
  const R = mulberry32(seed);
  const zero = (len: number): number[] => new Array(len).fill(0);
  const sol = given ? [given] : bruteB(d, zero(d.kind.length), zero(d.e.length), 1, R, 3e5);
  if (!sol.length) return null;
  const { n: sn, e: se } = sol[0]!;
  const gn = sn.slice();
  const ge = se.slice();
  const slots: ['n' | 'e', number][] = [...sn.flatMap((x, v) => (x ? [['n', v] as ['n', number]] : [])), ...se.flatMap((x, i) => (x ? [['e', i] as ['e', number]] : []))];
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [slots[i], slots[j]] = [slots[j]!, slots[i]!];
  }
  for (const [t, i] of slots) {
    const arr = t === 'n' ? gn : ge;
    const keep = arr[i]!;
    arr[i] = 0;
    if (solveA(d, gn, ge, 2).length !== 1) arr[i] = keep;
  }
  return { sn, se, gn, ge };
}

/**
 * 混ぜた 版の 正解と ますを 先に 作る: 巣 → チーズの 道筋を 重ねて 流し方を 作り（どの道も 1 匹以上）、
 * 数が ちょうど 1〜k に なるように 道と ノードから ますを 選ぶ。数の無い 道は 数つきの ノードに つながる。
 * fracN: ノードの ますの 割合の 目安（0〜1）。
 */
export function makeMixed(sh: Shape, seed: number, minK: number, fracN: [number, number]): ({ ns: boolean[]; es: boolean[]; n: number[]; e: number[] }) | null {
  const R = mulberry32(seed);
  const ri = (n: number): number => Math.floor(R() * n);
  const n = sh.kind.length;
  const m = sh.e.length;
  const outE = (v: number): number[] => sh.e.flatMap(([a], i) => (a === v ? [i] : []));
  const inE = (v: number): number[] => sh.e.flatMap(([, b], i) => (b === v ? [i] : []));
  for (let tries = 0; tries < 400; tries++) {
    const f = new Array<number>(m).fill(0);
    const addPath = (i: number): void => {
      const path = [i];
      for (let v = sh.e[i]![0]; sh.kind[v] !== 'nest'; ) {
        const l = inE(v);
        const j = l[ri(l.length)]!;
        path.push(j);
        v = sh.e[j]![0];
      }
      for (let v = sh.e[i]![1]; sh.kind[v] !== 'cheese'; ) {
        const l = outE(v);
        const j = l[ri(l.length)]!;
        path.push(j);
        v = sh.e[j]![1];
      }
      for (const j of path) f[j]!++;
    };
    for (let i = 0; i < m; i++) if (!f[i]) addPath(i);
    const extra = ri(m);
    for (let t = 0; t < extra; t++) addPath(ri(m));
    const tv = sh.kind.map((k, v) => (k === 'nest' ? outE(v) : inE(v)).reduce((s, i) => s + f[i]!, 0));
    // 数 → 候補（['n', v] / ['e', i]）
    const items: ['n' | 'e', number, number][] = [...tv.map((x, v) => ['n', v, x] as ['n', number, number]), ...f.map((x, i) => ['e', i, x] as ['e', number, number])];
    const maxV = Math.max(...items.map((x) => x[2]));
    for (let k = maxV; k >= minK; k--) {
      const by: ['n' | 'e', number][][] = Array.from({ length: k + 1 }, () => []);
      for (const [t, i, x] of items) if (x <= k) by[x]!.push([t, i]);
      if (by.slice(1).some((l) => !l.length)) continue;
      let best: { ns: boolean[]; es: boolean[] } | null = null;
      let budget = 4000;
      const ns = new Array<boolean>(n).fill(false);
      const es = new Array<boolean>(m).fill(false);
      const rec = (v: number): void => {
        if (best || --budget < 0) return;
        if (v > k) {
          const cN = ns.filter(Boolean).length / k;
          if (cN < fracN[0] || cN > fracN[1]) return;
          if (sh.e.every(([a, b], i) => es[i] || ns[a] || ns[b])) best = { ns: ns.slice(), es: es.slice() };
          return;
        }
        const l = by[v]!.slice();
        for (let i = l.length - 1; i > 0; i--) {
          const j = ri(i + 1);
          [l[i], l[j]] = [l[j]!, l[i]!];
        }
        for (const [t, i] of l) {
          (t === 'n' ? ns : es)[i] = true;
          rec(v + 1);
          (t === 'n' ? ns : es)[i] = false;
          if (best) return;
        }
      };
      rec(1);
      if (best) {
        const b = best as { ns: boolean[]; es: boolean[] };
        return { ...b, n: tv.map((x, v) => (b.ns[v] ? x : 0)), e: f.map((x, i) => (b.es[i] ? x : 0)) };
      }
    }
  }
  return null;
}
