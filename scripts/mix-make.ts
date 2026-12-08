// お試し版 2 の 面を 作って src/mix-levels.json に 書く（決定的。同じ 種なら 同じ 面）。
//   node --experimental-strip-types scripts/mix-make.ts
// 選び方: ノードの ます・道の ます とも 3 つ以上、解くのに 道の数と ノードの数を 両方 含む 決まり（混ざった 決まり）を 2 回以上 使う、
// 技の段階化ソルバーで 仮置き 1 段 までに 解ける、2 実装（A: 段階化 + 深さ優先 + 最大流 / B: 全探索）で 唯一解。
import { writeFileSync } from 'node:fs';
import type { MixDef } from '../src/mix.ts';
import { bruteB, genShape, makeMixed, makePuzzle, rate, solveA } from './mix-lib.ts';

const PLAN = [
  { id: 'M1', name: 'まぜた 1', W: 3, H: 3, drop: 0, extra: 0.7, minK: 6, maxStage: 2 },
  { id: 'M2', name: 'まぜた 2', W: 4, H: 3, drop: 1, extra: 0.6, minK: 8, maxStage: 3 },
  { id: 'M3', name: 'まぜた 3', W: 4, H: 4, drop: 2, extra: 0.6, minK: 9, maxStage: 6 },
];
const out: MixDef[] = [];
for (const P of PLAN) {
  let best: { def: MixDef; score: number } | null = null;
  for (let s = 1; s <= 400; s++) {
    const sh = genShape(s * 104729 + P.W * 7 + P.H, P.W, P.H, P.drop, P.extra);
    if (!sh) continue;
    const mx = makeMixed(sh, s, P.minK, [0.35, 0.65]);
    if (!mx) continue;
    const nN = mx.ns.filter(Boolean).length;
    const nE = mx.es.filter(Boolean).length;
    if (nN < 3 || nE < 3) continue;
    const d = { ...sh, ns: mx.ns, es: mx.es };
    const p = makePuzzle(d, s, mx);
    if (!p) continue;
    const r = rate(d, p.gn, p.ge);
    if (r.max > P.maxStage || r.log.mixed < 2) continue;
    const hints = p.gn.filter(Boolean).length + p.ge.filter(Boolean).length;
    // 点: 混ざった 推論が 多く、ヒントが 少なく、ちょうど 目標の 段
    const score = r.log.mixed * 2 - hints * 1.5 + (r.max === P.maxStage ? 4 : 0) + Math.min(nN, nE);
    if (!best || score > best.score)
      best = { def: { id: P.id, name: P.name, kind: sh.kind, x: sh.x, y: sh.y, e: sh.e, ns: mx.ns, es: mx.es, gn: p.gn, ge: p.ge, sn: p.sn, se: p.se }, score };
  }
  if (!best) throw new Error(`${P.id} が 作れない`);
  const d = best.def;
  const a = solveA(d, d.gn, d.ge, 3);
  const b = bruteB(d, d.gn, d.ge, 3);
  if (a.length !== 1 || b.length !== 1) throw new Error(`${P.id} が 唯一解で ない`);
  const r = rate(d, d.gn, d.ge);
  console.log(`${P.id}: ノード ${d.kind.length}・道 ${d.e.length}・ます ${d.ns.filter(Boolean).length}+${d.es.filter(Boolean).length}・ヒント ${d.gn.filter(Boolean).length + d.ge.filter(Boolean).length}・段 ${r.max}・推論 ${r.log.stage.join(',')}・混ざった ${r.log.mixed}`);
  out.push(d);
}
writeFileSync(new URL('../src/mix-levels.json', import.meta.url), JSON.stringify(out) + '\n');
