// お試し版（ノードに数字を置く版）の検証。実装 A（最大流 + 全並べ替え）と 実装 B（道の 流し方の 全探索）で、唯一解を 確かめる。
import { TRIALS, trialFeasible } from '../src/trial.ts';
import { trialBrute } from './trial-brute.ts';

const perms = (n: number, cb: (p: number[]) => void): void => {
  const p = Array.from({ length: n }, (_, i) => i + 1);
  const rec = (k: number): void => {
    if (k === n) return cb(p);
    for (let i = k; i < n; i++) {
      [p[k], p[i]] = [p[i]!, p[k]!];
      rec(k + 1);
      [p[k], p[i]] = [p[i]!, p[k]!];
    }
  };
  rec(0);
};
let bad = 0;
for (const d of TRIALS) {
  const n = d.kind.length;
  const a: number[][] = [];
  perms(n, (p) => {
    if (d.giv.every((g, i) => !g || g === p[i]) && trialFeasible(d, p)) a.push(p.slice());
  });
  const b = trialBrute(d.kind, d.e, d.giv, 100);
  const okA = a.length === 1 && a[0]!.join() === d.sol.join();
  const okB = b.length === 1 && b[0]!.join() === d.sol.join();
  // 全部で 何通り か（ヒント なし）も 両実装で 合わせる
  const allA: number[][] = [];
  perms(n, (p) => {
    if (trialFeasible(d, p)) allA.push(p.slice());
  });
  const allB = trialBrute(d.kind, d.e, new Array(n).fill(0), 1e6);
  const okAll = allA.length === allB.length && allA.every((p) => allB.some((q) => q.join() === p.join()));
  const kinds = d.kind.map((k, i) => (k === 'nest' ? i : -1)).filter((i) => i >= 0);
  const cheeseIn = d.kind.map((k, v) => (k === 'cheese' ? d.e.filter((x) => x[1] === v).length : 0));
  console.log(`${d.id}: A=${a.length} B=${b.length} ヒントなし ${allA.length}/${allB.length} 巣=${kinds.length} チーズの入口数=${cheeseIn.filter((x) => x).join(',')} ${okA && okB && okAll ? 'OK' : 'NG'}`);
  if (!(okA && okB && okAll)) bad++;
}
if (bad) {
  console.error('お試し版の検証に失敗');
  process.exit(1);
}
