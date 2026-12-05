// 監査（npm test）。実装 A（src/logic.ts: 技の段階化ソルバー + 深さ優先）と、まったく別の 実装 B
// （scripts/brute.ts: 辺を 順に 全ての 数で 試す 全探索）が 一致する ことを 確かめる。
//   一致させるもの: 解の数（1）・解
// そのうえで 面の 形（平面・次数）・各ワールドの 技の 必須性・ヒント完走（途中・まちがいの あと）・まちがい検出・難しさ と でたらめ成功率 の 上がり幅 を 測る。
import { readFileSync } from 'node:fs';
import { WORLD_TECH, errorsOf, hintFor, needLevel, newSt, profile, puzOf, randomLog10, solveAll, solveWith, valid, type LevelDef } from '../src/logic.ts';
import { mulberry32 } from '../src/rng.ts';
import { PER, PLAN } from './plan.ts';
import { brute } from './brute.ts';
import { canon } from './canon.ts';
import { hardOf } from './hard.ts';

const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { name: string; levels: LevelDef[] }[];
const fails: string[] = [];
const ok = (cond: boolean, msg: string): void => {
  if (!cond) fails.push(msg);
};
const giv0 = (d: LevelDef): number[] => d.giv.map((g, i) => (g ? d.sol[i]! : 0));

const NW = PLAN.length;
const NL = NW * PER;
ok(worlds.length === NW && worlds.every((w) => w.levels.length === PER), `${NW} ワールド × ${PER} 面`);

// ---- 形（平面・次数）----
type Pt = [number, number];
const cr = (a: Pt, b: Pt): number => a[0] * b[1] - a[1] * b[0];
const sb = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const crosses = (a: Pt, b: Pt, c: Pt, d: Pt): boolean => cr(sb(b, a), sb(c, a)) * cr(sb(b, a), sb(d, a)) < -1e-9 && cr(sb(d, c), sb(a, c)) * cr(sb(d, c), sb(b, c)) < -1e-9;

const all: LevelDef[] = worlds.flatMap((w) => w.levels);
const shapes = new Set<string>();
const rows: { id: string; use: number; hard: number; odds: number; oddsPerm: number; chain: number; hints: number; m: number; n: number; used: number[]; chainRatio: number }[] = [];

for (const [wi, w] of worlds.entries()) {
  for (const [li, d] of w.levels.entries()) {
    const id = `${wi + 1}-${li + 1}`;
    ok(d.id === id, `${id} の id`);
    const m = d.e.length;
    const P = puzOf(d);
    ok(d.n >= 3 && d.n <= 8 && m >= 7 && m <= 16, `${id} 点 ${d.n}・辺 ${m} が 範囲外`);
    // 平面（辺と 入口・出口の 線が 交差しない）
    const seg: [Pt, Pt][] = d.e.map(([a, b], i) => [a >= 0 ? [d.px[a]!, d.py[a]!] : d.ex[i]!, b >= 0 ? [d.px[b]!, d.py[b]!] : d.ex[i]!]);
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) ok(!crosses(seg[i]![0], seg[i]![1], seg[j]![0], seg[j]![1]), `${id} 辺 ${i} と ${j} が 交差`);
    // 次数 3 以上・入る辺 と 出る辺が それぞれ 1 本以上・同じ 辺の 重複なし
    for (let v = 0; v < d.n; v++) {
      const ne = P.nodeEdges[v]!;
      ok(ne.length >= 3, `${id} 点 ${v} の 次数が 3 未満`);
      ok(ne.some((e) => d.e[e]![1] === v) && ne.some((e) => d.e[e]![0] === v), `${id} 点 ${v} に 入る辺 / 出る辺が ない`);
    }
    const keys = d.e.filter(([a, b]) => a >= 0 && b >= 0).map(([a, b]) => `${a},${b}`);
    ok(new Set(keys).size === keys.length, `${id} 同じ 向きの 辺が 重なる`);
    // 格子: 部屋は 整数の 格子点、道は となりあう 点の あいだ、入口・出口は 部屋の となりの あき 点
    const spots = new Set<string>(d.px.map((x, i) => `${x},${d.py[i]}`));
    ok(spots.size === d.n && [...d.px, ...d.py].every((x) => Number.isInteger(x) && x >= 0), `${id} 部屋が 格子点に ない`);
    d.e.forEach(([a, b], i) => {
      if (a >= 0 && b >= 0) ok(Math.abs(d.px[a]! - d.px[b]!) + Math.abs(d.py[a]! - d.py[b]!) === 1, `${id} 辺 ${i} が となりあって いない`);
      else {
        const v = a >= 0 ? a : b;
        ok(Math.abs(d.px[v]! - d.ex[i]![0]) + Math.abs(d.py[v]! - d.ex[i]![1]) === 1 && !spots.has(`${d.ex[i]![0]},${d.ex[i]![1]}`), `${id} 入口・出口 ${i} の 場所`);
        spots.add(`t${d.ex[i]![0]},${d.ex[i]![1]}`);
      }
    });
    // 向きの ある 閉じた 道が ない（流れが 入口から 出口へ 進む）
    {
      const indeg = new Array<number>(d.n).fill(0);
      for (const [a, b] of d.e) if (a >= 0 && b >= 0) indeg[b]!++;
      const q2 = indeg.map((x, v) => (x === 0 ? v : -1)).filter((v) => v >= 0);
      let seen = 0;
      while (q2.length) {
        const v = q2.pop()!;
        seen++;
        for (const [a, b] of d.e) if (a === v && b >= 0 && --indeg[b]! === 0) q2.push(b);
      }
      ok(seen === d.n, `${id} 道が ぐるぐる 回る`);
    }
    ok(valid(P, d.sol), `${id} 正解が ルールを 満たさない`);
    ok([...d.sol].sort((x, y) => x - y).join() === Array.from({ length: m }, (_, i) => i + 1).join(), `${id} 正解が 1〜m の 順列でない`);
    // 唯一解: 実装 A と 実装 B
    const g = giv0(d);
    const a = solveAll(P, g, 3);
    const b = brute(d.n, d.e, g, 3);
    ok(a.length === 1 && a[0]!.join() === d.sol.join(), `${id} 実装 A: 解が ${a.length} 個`);
    ok(!b.aborted && b.sols.length === 1 && b.sols[0]!.join() === d.sol.join(), `${id} 実装 B: 解が ${b.sols.length} 個（打ち切り ${b.aborted}）`);
    // 必要な 技の 段
    const L = needLevel(P, g);
    ok(L === d.use, `${id} 必要な 技の 段 ${L} ≠ ${d.use}`);
    ok(L >= 1 && L <= WORLD_TECH[wi]! + 0 && (wi >= 7 ? L >= 5 : L === WORLD_TECH[wi]), `${id} 技の 段 ${L} が ワールドに あわない`);
    if (L > 1) ok(!solveWith(P, newSt(P, g), L - 1).ok, `${id} 1 つ 下の 段で 解けて しまう`);
    const pr = profile(P, g, L);
    ok(pr.ok, `${id} profile が 解けない`);
    if (wi === 4) ok(pr.used[4]! >= 2 && pr.used[2]! + pr.used[3]! >= 1, `${id} W5 は 全体の 収支を 2 回以上 + 消去 / 和の組`);
    const cn = canon(d);
    ok(!shapes.has(cn), `${id} 同じ 形が ほかの 面に ある`);
    shapes.add(cn);
    const hints = d.giv.filter((x) => x).length;
    const u = m - hints;
    let perm = 0;
    for (let k = 2; k <= u; k++) perm += Math.log10(k);
    rows.push({ id, use: L, hard: hardOf(d), odds: randomLog10(P, g), oddsPerm: perm, chain: pr.chain, hints, m, n: d.n, used: pr.used, chainRatio: pr.chain / u });
  }
}

// ---- ヒントで 完走（はじめから / 途中 / まちがい混入）----
let hintRuns = 0;
for (const d of all) {
  const P = puzOf(d);
  const rnd = mulberry32(Number(d.id.replace('-', '0')) * 7919);
  for (let r = 0; r < 12; r++) {
    const val = new Int8Array(P.m);
    for (let i = 0; i < P.m; i++) val[i] = d.giv[i] || (r > 0 && rnd() < 0.15 * (r % 4) && !!d.sol[i]) ? d.sol[i]! : 0;
    let wrongIn = false;
    if (r % 3 === 2) {
      const e = Array.from({ length: P.m }, (_, i) => i).filter((i) => !val[i])[0];
      if (e !== undefined) {
        val[e] = d.sol[e]! === 1 ? 2 : 1;
        wrongIn = true;
      }
    }
    let n = 0;
    let sawMistake = false;
    for (; n < 40; n++) {
      if (val.every((x, i) => x === d.sol[i])) break;
      const h = hintFor(P, val, d.sol, Math.max(d.use, 5));
      if (h.kind === 'done') break;
      if (h.kind === 'mistake') {
        sawMistake = true;
        for (const e of h.edges) val[e] = 0;
        continue;
      }
      ok(h.level >= 1 && h.level <= 6, `${d.id} ヒントが 技で 進めない（level ${h.level}）`);
      ok(h.value === d.sol[h.edge], `${d.id} ヒントの 数が 正解と ちがう`);
      ok(!val[h.edge], `${d.id} ヒントが 置いた 辺を さす`);
      val[h.edge] = h.value;
    }
    ok(val.every((x, i) => x === d.sol[i]), `${d.id} ヒントで 完走できない（run ${r}）`);
    if (wrongIn) ok(sawMistake, `${d.id} まちがいを ヒントが 見つけない`);
    hintRuns++;
  }
}

// ---- まちがい検出 ----
for (const d of all) {
  const P = puzOf(d);
  const rnd = mulberry32(Number(d.id.replace('-', '0')) * 31 + 5);
  // 正解の 一部だけの 状態で 赤が 出ない
  for (let r = 0; r < 60; r++) {
    const val = Int8Array.from(d.sol, (x) => (rnd() < 0.5 ? x : 0));
    const e = errorsOf(P, val);
    ok(e.edges.size === 0 && e.nodes.size === 0, `${d.id} 正解の 一部に 偽の 赤`);
  }
  // 同じ 数を 2 本に 入れる → 両方 赤
  const val = new Int8Array(P.m);
  val[0] = 3;
  val[1] = 3;
  ok(errorsOf(P, val).edges.size === 2, `${d.id} 同じ 数が 赤に ならない`);
  // 1 つの 点の 辺を ぜんぶ 入れて 収支が 合わない → その 点が 赤
  const v0 = 0;
  const v2 = Int8Array.from(d.sol);
  const ne = P.nodeEdges[v0]!;
  const swap = ne.find((e) => d.sol[e] !== d.sol[ne[0]!]);
  if (swap !== undefined) {
    v2[ne[0]!] = d.sol[swap]!;
    v2[swap] = d.sol[ne[0]!]!;
    ok(errorsOf(P, v2).nodes.size > 0 || errorsOf(P, v2).edges.size > 0, `${d.id} 収支の 狂いが 赤に ならない`);
  }
}

// ---- 表 ----
const avg = (a: number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
console.log('\n## ワールドごと（5 面）');
console.log('W | 必要な技(段) | 辺 | 点 | ヒント | でたらめ 一様 | でたらめ 順列 | 難しさ | 連鎖 | 連鎖/あき | 技の回数 1/2/3/4/5/6');
const W: { hard: number; odds: number; use: number }[] = [];
for (let wi = 0; wi < NW; wi++) {
  const r = rows.slice(wi * PER, wi * PER + PER);
  const usedSum = [1, 2, 3, 4, 5, 6].map((l) => avg(r.map((x) => x.used[l]!)).toFixed(1)).join('/');
  W.push({ hard: avg(r.map((x) => x.hard)), odds: avg(r.map((x) => x.odds)), use: avg(r.map((x) => x.use)) });
  console.log(`${wi + 1} | ${r.map((x) => x.use).join('')} | ${avg(r.map((x) => x.m)).toFixed(1)} | ${avg(r.map((x) => x.n)).toFixed(1)} | ${avg(r.map((x) => x.hints)).toFixed(1)} | ${avg(r.map((x) => x.odds)).toFixed(2)} | ${avg(r.map((x) => x.oddsPerm)).toFixed(2)} | ${W[wi]!.hard.toFixed(1)} | ${avg(r.map((x) => x.chain)).toFixed(1)} | ${avg(r.map((x) => x.chainRatio)).toFixed(2)} | ${usedSum}`);
}
console.log('\n面ごと: 面 | 辺 | 点 | ヒント | 技 | 難しさ | でたらめ(−log10) | 連鎖');
for (const r of rows) console.log(`${r.id} | ${r.m} | ${r.n} | ${r.hints} | ${r.use} | ${r.hard.toFixed(1)} | ${r.odds.toFixed(2)} | ${r.chain}`);

// ---- 単調（ワールド平均）と 上がり幅（面ごと）----
for (let wi = 1; wi < NW; wi++) {
  ok(W[wi]!.hard > W[wi - 1]!.hard, `難しさの ワールド平均が 上がらない（W${wi} → W${wi + 1}）`);
  ok(W[wi]!.odds >= W[wi - 1]!.odds - 1e-9, `でたらめ成功率の ワールド平均が 下がる（W${wi} → W${wi + 1}）`);
  ok(W[wi]!.use >= W[wi - 1]!.use - 1e-9, `必要な 技の 段の ワールド平均が 下がる（W${wi} → W${wi + 1}）`);
}
for (let t = 1; t < NL; t++) {
  const a = rows[t - 1]!;
  const b = rows[t]!;
  ok(b.hard <= a.hard * (t % PER === 0 ? 4.2 : 1.9) + 1, `${b.id} 難しさが 急に 上がる（${a.hard.toFixed(1)} → ${b.hard.toFixed(1)}）`);
  ok(b.hard >= a.hard * 0.85 - 0.5, `${b.id} 難しさが 前の 面より 下がる（${a.hard.toFixed(1)} → ${b.hard.toFixed(1)}）`);
  ok(b.odds >= a.odds - 2.5 && b.odds <= a.odds + 4, `${b.id} でたらめ成功率の 上がり幅（${a.odds.toFixed(1)} → ${b.odds.toFixed(1)}）`);
}

// 通しで 見て、これまでの 最高から 8% を こえて 下がらない（逆転を 作らない）
{
  let top = 0;
  for (const r of rows) {
    top = Math.max(top, r.hard);
    ok(r.hard >= top * 0.92 - 0.5, `${r.id} 難しさが これまでの 最高（${top.toFixed(1)}）から 下がりすぎ（${r.hard.toFixed(1)}）`);
  }
}

console.log(`\nヒント完走 ${hintRuns} 回。`);
if (fails.length) {
  console.error(`\n× ${fails.length} 件:\n` + fails.slice(0, 60).join('\n'));
  process.exit(1);
}
console.log('すべて 通った。');
