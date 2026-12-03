import type { LevelDef } from '../src/logic.ts';

/** 形（点の つながり。ヒントや 数は 見ない）の 正準形。点の 並べ替えで 同じに なる 形は 同じ 文字列 */
export function canon(d: Pick<LevelDef, 'n' | 'e'>): string {
  const n = d.n;
  const sig = (v: number): string => {
    let i = 0;
    let o = 0;
    let ei = 0;
    let eo = 0;
    for (const [a, b] of d.e) {
      if (b === v) (a < 0 ? ei++ : i++);
      if (a === v) (b < 0 ? eo++ : o++);
    }
    return `${i}${o}${ei}${eo}`;
  };
  const sigs = Array.from({ length: n }, (_, v) => sig(v));
  const nodes = Array.from({ length: n }, (_, v) => v).sort((a, b) => (sigs[a]! < sigs[b]! ? -1 : sigs[a]! > sigs[b]! ? 1 : a - b));
  // 同じ 特徴の 点の 中だけ 並べ替える
  const groups: number[][] = [];
  for (const v of nodes) {
    const g = groups[groups.length - 1];
    if (g && sigs[g[0]!] === sigs[v]) g.push(v);
    else groups.push([v]);
  }
  let best = '';
  const pos = new Array<number>(n).fill(0);
  const permsOf = (a: number[]): number[][] => (a.length <= 1 ? [a] : a.flatMap((x, i) => permsOf([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])));
  const rec = (gi: number, base: number): void => {
    if (gi === groups.length) {
      const es = d.e.map(([a, b]) => `${a < 0 ? 'x' : pos[a]},${b < 0 ? 'x' : pos[b]}`).sort().join(';');
      if (!best || es < best) best = es;
      return;
    }
    for (const p of permsOf(groups[gi]!)) {
      p.forEach((v, k) => (pos[v] = base + k));
      rec(gi + 1, base + p.length);
    }
  };
  rec(0, 0);
  return `${n}|${sigs.slice().sort().join('')}|${best}`;
}
