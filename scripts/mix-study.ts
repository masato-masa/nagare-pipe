// お試し版 2 の 測定: 同じ 盤の 形で「道だけに 数（本編型）」「ノードだけに 数（お試し版 1 型）」「混ぜた 版」を 作り、
// 解くのに 要る 技・ヒントの 数・入り口の 数・数の無い道 などを 比べる。
//   node --experimental-strip-types scripts/mix-study.ts [形の数=60]
import { bruteB, genShape, makeMixed, makePuzzle, rate, type Shape } from './mix-lib.ts';

const N = Number(process.argv[2] ?? 60);
type Row = { ok: boolean; k: number; hints: number; max: number; steps: number; st: number[]; mixed: number; free: number; open: number; hidden: number; ms: number };
const rows: Record<'E' | 'N' | 'X', Row[]> = { E: [], N: [], X: [] };
const one = (sh: Shape, ns: boolean[], es: boolean[], seed: number, given?: { n: number[]; e: number[] }): Row => {
  const t = Date.now();
  const d = { ...sh, ns, es };
  const p = makePuzzle(d, seed, given);
  const k = ns.filter(Boolean).length + es.filter(Boolean).length;
  if (!p) return { ok: false, k, hints: 0, max: 0, steps: 0, st: [], mixed: 0, free: 0, open: 0, hidden: 0, ms: Date.now() - t };
  const b = bruteB(d, p.gn, p.ge, 2, undefined, 2e7);
  if (b.length !== 1) throw new Error(`唯一でない ${seed}`);
  const r = rate(d, p.gn, p.ge);
  return {
    ok: true,
    k,
    hints: p.gn.filter(Boolean).length + p.ge.filter(Boolean).length,
    max: r.max,
    steps: r.log.steps,
    st: r.log.stage,
    mixed: r.log.mixed,
    free: r.log.free,
    open: r.open,
    hidden: es.filter((x) => !x).length,
    ms: Date.now() - t,
  };
};
let shapes = 0;
for (let s = 1; shapes < N; s++) {
  const sh = genShape(s * 7919, 4, 3, 1, 0.6);
  if (!sh) continue;
  const mx = makeMixed(sh, s, 7, [0.3, 0.7]);
  if (!mx) continue;
  shapes++;
  rows.X.push(one(sh, mx.ns, mx.es, s, mx));
  rows.E.push(one(sh, sh.kind.map(() => false), sh.e.map(() => true), s));
  rows.N.push(one(sh, sh.kind.map(() => true), sh.e.map(() => false), s));
  process.stderr.write('.');
}
process.stderr.write('\n');
const avg = (l: number[]): string => (l.length ? (l.reduce((a, b) => a + b, 0) / l.length).toFixed(2) : '-');
const pct = (a: number, b: number): string => (b ? `${((100 * a) / b).toFixed(0)}%` : '-');
console.log(`形 ${shapes} 個（4×3 の格子から 1 点 抜き、ノード 11）`);
console.log('| 版 | 作れた | 数を入れる所 k | ヒント | ヒント/k | 段 1〜2 で解ける | 段 3 | 段 4〜5 | 仮置き | 1 段の仮置きでも解けない | 推論の回数 | 最初に手がつく所 | 数の無い道 | 混ざった決まりでの推論 | 数の無い道を含む推論 |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const key of ['E', 'N', 'X'] as const) {
  const r = rows[key].filter((x) => x.ok);
  const name = key === 'E' ? '道だけ（本編型）' : key === 'N' ? 'ノードだけ（お試し 1 型）' : '混ぜた（お試し 2）';
  const c = (f: (x: Row) => boolean): string => pct(r.filter(f).length, r.length);
  const totSteps = r.reduce((a, x) => a + x.steps, 0);
  console.log(
    `| ${name} | ${r.length}/${rows[key].length} | ${avg(r.map((x) => x.k))} | ${avg(r.map((x) => x.hints))} | ${avg(r.map((x) => x.hints / x.k))} | ${c((x) => x.max <= 2)} | ${c((x) => x.max === 3)} | ${c((x) => x.max === 4 || x.max === 5)} | ${c((x) => x.max === 6)} | ${c((x) => x.max === 99)} | ${avg(r.map((x) => x.steps))} | ${avg(r.map((x) => x.open))} | ${avg(r.map((x) => x.hidden))} | ${pct(r.reduce((a, x) => a + x.mixed, 0), totSteps)} | ${pct(r.reduce((a, x) => a + x.free, 0), totSteps)} |`,
  );
}
