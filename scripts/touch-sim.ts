// タッチ判定（src/ui/touch.ts）を 画面なしで 大量に 測る（常設）。  npm run touchsim
// ぶれモデル（仮定）: 狙いの ずれ z0 ~ N(0, σ²)、そのあと 6 歩で AR(1)（ρ=0.8、定常 σ）に ゆれて 離す。
//   辺を えらぶ: ふだ（辺の まんなか）の 中心を 狙って タップ → その 辺が えらばれたか（誤爆 = 別の 辺、不発 = 何も えらばれない）
//   数字ボタン: ボタンの 中心を 狙って タップ → その ボタンが 押されたか
// 素朴な 方式（?naive 相当）と 今の 方式を 同じ 乱数で くらべる。
import { readFileSync } from 'node:fs';
import type { LevelDef } from '../src/logic.ts';
import { computeLayout } from '../src/ui/layout.ts';
import { Tap, TUNES, pickButton, pickEdge, type Rect } from '../src/ui/touch.ts';

const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8')) as { levels: LevelDef[] }[];
const levelById = Object.fromEntries(worlds.flatMap((w) => w.levels.map((l) => [l.id, l])));
const mulberry = (a: number) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const gauss = (r: () => number): number => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const N = Number(process.env.N ?? 20000);
const AW = 318; // 320px の 画面で 盤に 使える 場所（実測: board-wrap 320×約 300）
const AH = 300;

/** ぶれた 指の 軌跡（狙い点で 6 歩）を 返す */
function trail(r: () => number, sigma: number, x: number, y: number): { first: [number, number]; moves: [number, number][] } {
  const rho = 0.8;
  const k = Math.sqrt(1 - rho * rho);
  let zx = gauss(r) * sigma;
  let zy = gauss(r) * sigma;
  const first: [number, number] = [x + zx, y + zy];
  const moves: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    zx = rho * zx + k * sigma * gauss(r);
    zy = rho * zy + k * sigma * gauss(r);
    moves.push([x + zx, y + zy]);
  }
  return { first, moves };
}

function runEdge(mode: string, sigma: number, lv: LevelDef): { ok: number; wrong: number; none: number } {
  const r = mulberry(1234 + sigma * 7);
  const tune = TUNES[mode]!;
  const L = computeLayout(lv, AW, AH);
  const res = { ok: 0, wrong: 0, none: 0 };
  for (let a = 0; a < N; a++) {
    const target = Math.floor(r() * lv.e.length);
    const [cx, cy] = L.geo.tag[target]!;
    const t = trail(r, sigma, cx, cy);
    const tap = new Tap(t.first[0], t.first[1], tune);
    for (const [x, y] of t.moves.slice(0, -1)) tap.move(x, y);
    const last = t.moves[t.moves.length - 1]!;
    const p = tap.up(last[0], last[1]);
    const i = p ? pickEdge(p[0], p[1], L.geo, tune) : -1;
    if (i === target) res.ok++;
    else if (i < 0) res.none++;
    else res.wrong++;
  }
  return res;
}
function runPad(mode: string, sigma: number, m: number): { ok: number; wrong: number; none: number } {
  const r = mulberry(99 + sigma * 7);
  const tune = TUNES[mode]!;
  const cols = m <= 8 ? m : Math.ceil(m / 2);
  const gap = 4;
  const bw = (308 - gap * (cols - 1)) / cols;
  const bh = 40;
  const rects: Rect[] = Array.from({ length: m }, (_, i) => ({ x: 6 + (i % cols) * (bw + gap), y: 400 + Math.floor(i / cols) * (bh + gap), w: bw, h: bh }));
  const res = { ok: 0, wrong: 0, none: 0 };
  for (let a = 0; a < N; a++) {
    const target = Math.floor(r() * m);
    const c = rects[target]!;
    const t = trail(r, sigma, c.x + c.w / 2, c.y + c.h / 2);
    const tap = new Tap(t.first[0], t.first[1], tune);
    for (const [x, y] of t.moves.slice(0, -1)) tap.move(x, y);
    const last = t.moves[t.moves.length - 1]!;
    const p = tap.up(last[0], last[1]);
    const i = p ? pickButton(p[0], p[1], rects, tune) : -1;
    if (i === target) res.ok++;
    else if (i < 0) res.none++;
    else res.wrong++;
  }
  return res;
}
const f = (v: number): string => ((100 * v) / N).toFixed(1);
console.log(`${N} 回ずつ（σ = 指の ぶれ px）`);
console.log('操作 | 面 | 辺/ボタン | σ | 方式 | 成功 % | 誤爆 % | 不発 %');
for (const id of (process.env.IDS ?? '2-1,5-3,8-5').split(','))
  for (const sigma of [5, 7])
    for (const mode of ['naive', 'new']) {
      const lv = levelById[id]!;
      const x = runEdge(mode, sigma, lv);
      console.log(`辺を えらぶ | ${id} | ${lv.e.length} | ${sigma} | ${mode} | ${f(x.ok)} | ${f(x.wrong)} | ${f(x.none)}`);
    }
for (const m of [7, 11, 16])
  for (const sigma of [5, 7])
    for (const mode of ['naive', 'new']) {
      const x = runPad(mode, sigma, m);
      console.log(`数字ボタン | m=${m} | ${m} | ${sigma} | ${mode} | ${f(x.ok)} | ${f(x.wrong)} | ${f(x.none)}`);
    }
