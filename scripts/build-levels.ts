// 面を 作って src/levels.json に 書く。  npm run levels   （引数なし: 10 ワールドの 候補を 並列に 作る → combine）
//   node --experimental-strip-types scripts/build-levels.ts <ワールド.スライス 例 5.2>   そのワールドの 候補プール → scripts/lv-w<n>.tmp.json（並列で 走らせて よい）
//   node --experimental-strip-types scripts/build-levels.ts combine  100 面を 通して えらぶ → src/levels.json
// 面の 番号（ワールド）→ 種 → 同じ 候補。環境変数は 読まない（同じ コマンドで 同じ 面）。
// 候補は 技の 段で 解ける ことが 確かめて ある（= 解は ひとつ）。audit の 実装 B（全探索）でも 確かめる。
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { LETTERS, WORLD_TEXT, needLevel, puzOf, solveAll, type LevelDef } from '../src/logic.ts';
import { hash2, mulberry32 } from '../src/rng.ts';
import { PER, PLAN } from './plan.ts';
import { hardOf } from './hard.ts';
import { canon } from './canon.ts';
import { genGraph, makeCand, why, type Cand } from './gen.ts';

void LETTERS;
const SEED = 20261203;
const ODDS_W = 6; // 前の 面より でたらめ成功率が 下がる 分の 重み
const H_W = 3; // 難しさの 目標（世界ごとの 分位）との ずれ（log）
const CH_W = 3; // 連鎖が 短い 分（1 − 連鎖/あきの辺）
const HI_W = 2.5; // ヒントが 多い 分
const GROW = 1.12; // 同じ ワールドの 中で 前の 面より これだけ 難しく（重み）
const M_W = 1.3; // 辺の 数が ワールドの 中の ねらい（最小 → 最大）から ずれる 分
const SAME_N = 0.8; // となりの 面と 点の 数が 同じ 分
const STEEP = 1.6; // これ より 上がる 急な 山は 避ける（重み）

interface PC extends Cand {
  hard: number;
  canon: string;
}
const here = (f: string): URL => new URL(f, import.meta.url);
const arg = process.argv[2] ?? '';

function pool(w: number, slice: number): PC[] {
  const pl = PLAN[w]!;
  const rnd = mulberry32(hash2((w + 1) * 100 + slice, SEED));
  const K = Math.ceil(pl.K / pl.slices);
  const maxTries = Math.ceil(pl.tries / pl.slices);
  const out: PC[] = [];
  const seen = new Set<string>();
  const perCanon = new Map<string, number>();
  const t0 = Date.now();
  let tries = 0;
  while (out.length < K && tries < maxTries) {
    tries++;
    const m = pl.m[0] + Math.floor(rnd() * (pl.m[1] - pl.m[0] + 1));
    const nmax = Math.min(pl.n[1], Math.floor((2 * m - 2) / 3));
    if (nmax < pl.n[0]) continue;
    const n = pl.n[0] + Math.floor(rnd() * (nmax - pl.n[0] + 1));
    const layers = pl.layers[0] + Math.floor(rnd() * (pl.layers[1] - pl.layers[0] + 1));
    const g = genGraph(rnd, { n, m, layers });
    if (!g) continue;
    const c = makeCand(g, rnd, { n: pl.n, m: pl.m, cap: pl.cap });
    if (!c || !pl.need(c)) continue;
    const cn = canon(c.def);
    const key = cn + c.def.sol.join(',') + c.def.giv.join('');
    if (seen.has(key)) continue;
    if ((perCanon.get(cn) ?? 0) >= 2) continue;
    seen.add(key);
    perCanon.set(cn, (perCanon.get(cn) ?? 0) + 1);
    out.push({ ...c, hard: hardOf({ ...c.def, id: `${w + 1}-1` }), canon: cn });
  }
  console.log(`W${w + 1}.${slice + 1} 候補=${out.length} tries=${tries} ${((Date.now() - t0) / 1000).toFixed(1)}s 形=${perCanon.size} ${JSON.stringify(why)}`);
  if (!out.length) throw new Error(`W${w + 1}.${slice + 1} が 作れない`);
  return out;
}

function combine(): void {
  const pools: PC[][] = PLAN.map((_, i) => i + 1).map((w) => Array.from({ length: PLAN[w - 1]!.slices }, (_, s) => JSON.parse(readFileSync(here(`./lv-w${w}.${s + 1}.tmp.json`), 'utf8')) as PC[]).flat());
  for (const p of pools) for (const c of p) c.hard = hardOf({ ...c.def, id: '1-1' }); // 重みを 変えても 古い 値を 使わない
  // 同じ ワールドの 中では 同じ 形を 1 つだけ（連鎖が 長い・ヒントが 少ない ほうを 残す）
  for (let w = 0; w < PLAN.length; w++) {
    const best = new Map<string, PC>();
    for (const c of pools[w]!) {
      const b = best.get(c.canon);
      if (!b || c.chain / c.def.e.length - c.hints / c.def.e.length > b.chain / b.def.e.length - b.hints / b.def.e.length) best.set(c.canon, c);
    }
    pools[w] = [...best.values()];
  }
  const q = (a: number[], f: number): number => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.max(0, Math.floor(f * a.length)))]!;
  const lv: PC[][] = pools.flatMap((p) => Array.from({ length: PER }, () => p));
  // 難しさの 目標: ワールドごとの 候補の 分位（下 6% → 上 94%）を 通しで つなぎ、前の ワールドの おわりより 下げない（逆転を 作らない）
  const tgt: number[] = [];
  {
    let prev = 0;
    for (let w = 0; w < PLAN.length; w++) {
      const hs = pools[w]!.map((c) => c.hard);
      const lo = Math.max(q(hs, 0.06), prev);
      const hi = Math.max(q(hs, 0.9), lo * 1.06);
      for (let j = 0; j < PER; j++) tgt.push(lo * Math.pow(hi / lo, j / (PER - 1)));
      prev = hi;
    }
  }
  const hardT = (t: number): number => tgt[t]!;
  const unary = (t: number, c: PC): number => {
    const u = c.def.giv.filter((g) => !g).length;
    const pl = PLAN[Math.floor(t / PER)]!;
    const mT = pl.m[0] + ((pl.m[1] - pl.m[0]) * (t % PER)) / (PER - 1);
    return M_W * Math.abs(c.def.e.length - mT) + H_W * Math.abs(Math.log(Math.max(0.5, c.hard) / Math.max(0.5, hardT(t)))) + CH_W * (1 - Math.min(1, c.chain / u)) + HI_W * (c.hints / c.def.e.length);
  };
  const trans = (t: number, a: PC, b: PC): number => {
    let c = ODDS_W * Math.max(0, a.odds - b.odds);
    if (a === b) c += 1e6;
    if (a.def.n === b.def.n) c += SAME_N;
    c += 12 * Math.max(0, Math.log(a.hard / b.hard));
    c += 300 * Math.max(0, Math.log(a.hard / b.hard) - 0.06); // 6% を こえて 下がる 逆転は ほぼ 許さない（audit は 15% まで）
    c += 8 * Math.max(0, Math.log(b.hard / a.hard) - Math.log(STEEP));
    if (t % PER > 0) c += 1.5 * Math.abs(Math.log(b.hard / (a.hard * GROW)));
    return c;
  };
  const NL = PLAN.length * PER;
  const bad = new Set<PC>();
  const forb = new Set<string>(); // 同じ ワールドで 同じ 候補を 2 度 使った とき、あとの 面では 使わない
  const used = new Set<string>();
  const dp = (): PC[] => {
    const best: number[][] = [];
    const from: number[][] = [];
    for (let t = 0; t < NL; t++) {
      best.push([]);
      from.push([]);
      lv[t]!.forEach((c, i) => {
        if (bad.has(c) || forb.has(`${t}:${i}`)) {
          best[t]![i] = 1e18;
          from[t]![i] = -1;
          return;
        }
        if (t === 0) {
          best[t]![i] = unary(t, c);
          from[t]![i] = -1;
          return;
        }
        let bv = 1e18;
        let bi = -1;
        lv[t - 1]!.forEach((a, k) => {
          const v = best[t - 1]![k]! + trans(t, a, c);
          if (v < bv) (bv = v, (bi = k));
        });
        best[t]![i] = bv + unary(t, c);
        from[t]![i] = bi;
      });
    }
    let bi = best[NL - 1]!.indexOf(Math.min(...best[NL - 1]!));
    const out: PC[] = [];
    for (let t = NL - 1; t >= 0; t--) {
      out[t] = lv[t]![bi]!;
      bi = from[t]![bi]!;
    }
    return out;
  };
  void used;
  // 同じ 候補・同じ 形が 2 度 出たら、あとの ほうを はずして やりなおす
  let pick = dp();
  for (let round = 0; round < 400; round++) {
    const seenS = new Map<string, number>();
    let again = false;
    pick.forEach((c, t) => {
      const w0 = Math.floor(t / PER);
      const first = pick.findIndex((x, k) => x === c && Math.floor(k / PER) === w0);
      if (first !== t) {
        forb.add(`${t}:${lv[t]!.indexOf(c)}`);
        again = true;
      }
    });
    pick.forEach((c, t) => {
      const w0 = Math.floor(t / PER);
      const prev = seenS.get(c.canon);
      if (prev !== undefined && prev !== w0) {
        bad.add(c);
        again = true;
      }
      if (prev === undefined) seenS.set(c.canon, w0);
    });
    if (!again) break;
    if (round % 20 === 0) console.log("round", round, "bad", bad.size);
    pick = dp();
  }
  // 同じ ワールドの 10 面は 難しさの 順に ならべる（えらんだ 顔ぶれは そのまま）
  for (let w = 0; w < PLAN.length; w++) pick.splice(w * PER, PER, ...pick.slice(w * PER, w * PER + PER).sort((a, b) => Math.log(a.hard) + 0.04 * a.odds - (Math.log(b.hard) + 0.04 * b.odds)));
  const out = PLAN.map((_, w) => ({
    name: WORLD_TEXT[w]!.name,
    levels: pick.slice(w * PER, w * PER + PER).map((c, j) => ({ ...c.def, id: `${w + 1}-${j + 1}` })),
  }));
  for (const [t, c] of pick.entries()) {
    const d = out[Math.floor(t / PER)]!.levels[t % PER]! as LevelDef;
    const sols = solveAll(puzOf(d), d.giv.map((g, i) => (g ? d.sol[i]! : 0)), 2);
    if (sols.length !== 1 || sols[0]!.join() !== d.sol.join()) throw new Error(`${d.id} 解が ${sols.length} 個`);
    console.log(`${d.id} n=${d.n} m=${d.e.length} ヒント=${c.hints} 技=${d.use} 難=${c.hard.toFixed(1)} 連鎖=${c.chain} でたらめ=${c.odds.toFixed(1)} 使=${c.used.slice(1).join('/')}`);
  }
  void needLevel;
  writeFileSync(here('../src/levels.json'), JSON.stringify(out));
  console.log('combined');
}

const jobs = PLAN.flatMap((p, w) => Array.from({ length: p.slices }, (_, s) => `${w + 1}.${s + 1}`));
if (arg === 'combine') combine();
else if (/^\d+\.\d$/.test(arg)) {
  const [w, s] = arg.split('.').map(Number) as [number, number];
  writeFileSync(here(`./lv-w${w}.${s}.tmp.json`), JSON.stringify(pool(w - 1, s - 1)));
} else {
  // 全部の 候補づくりを 別々の プロセスで 並列に 走らせてから combine
  const runs = jobs.map(
    (j) =>
      new Promise<void>((res, rej) => {
        const p = spawn(process.execPath, ['--experimental-strip-types', 'scripts/build-levels.ts', j], { stdio: 'inherit' });
        p.on('exit', (c) => (c === 0 ? res() : rej(new Error(`${j} 失敗`))));
      }),
  );
  await Promise.all(runs);
  await new Promise<void>((res, rej) => {
    const p = spawn(process.execPath, ['--experimental-strip-types', 'scripts/build-levels.ts', 'combine'], { stdio: 'inherit' });
    p.on('exit', (c) => (c === 0 ? res() : rej(new Error('combine 失敗'))));
  });
}
