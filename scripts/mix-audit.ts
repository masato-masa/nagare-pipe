// お試し版 2 の 検証: 2 実装で 唯一解・正解と 一致、道は 上下左右の となりだけ（1 ノード 4 本まで）、数は 1〜k を 1 回ずつ。
import { MIXES, mixFeasible, slotCount } from '../src/mix.ts';
import { bruteB, rate, slotsOk, solveA } from './mix-lib.ts';

let bad = 0;
for (const d of MIXES) {
  const errs: string[] = [];
  const k = slotCount(d);
  const deg = d.kind.map((_, v) => d.e.filter(([a, b]) => a === v || b === v).length);
  if (Math.max(...deg) > 4) errs.push(`道 ${Math.max(...deg)} 本の ノード`);
  if (d.e.some(([a, b]) => Math.abs(d.x[a]! - d.x[b]!) + Math.abs(d.y[a]! - d.y[b]!) !== 1)) errs.push('となりでない 道');
  if (!slotsOk(d)) errs.push('数つきノードに つながらない 数の無い道');
  const used = [...d.sn.filter((_, v) => d.ns[v]), ...d.se.filter((_, i) => d.es[i])].sort((a, b) => a - b);
  if (used.join() !== Array.from({ length: k }, (_, i) => i + 1).join()) errs.push('正解が 1〜k で ない');
  if (!mixFeasible(d, d.sn, d.se)) errs.push('正解が 流れない');
  const a = solveA(d, d.gn, d.ge, 3);
  const b = bruteB(d, d.gn, d.ge, 3);
  const same = (s: { n: number[]; e: number[] }): boolean => s.n.join() === d.sn.join() && s.e.join() === d.se.join();
  if (a.length !== 1 || !same(a[0]!)) errs.push(`実装 A ${a.length} 通り`);
  if (b.length !== 1 || !same(b[0]!)) errs.push(`実装 B ${b.length} 通り`);
  const r = rate(d, d.gn, d.ge);
  console.log(`${d.id}: ノード ${d.kind.length}・道 ${d.e.length}（最大 ${Math.max(...deg)} 本）・ます ${k}・A=${a.length} B=${b.length}・段 ${r.max} ${errs.length ? 'NG ' + errs.join(' / ') : 'OK'}`);
  if (errs.length) bad++;
}
if (bad) {
  console.error('お試し版 2 の検証に失敗');
  process.exit(1);
}
