// 320px タッチの 誤爆を ブラウザで 測る（常設の 監査）。純粋な 判定の 大量測定は scripts/touch-sim.ts。
//   node scripts/touch-audit.mjs <url> [面] [回数]   例: node scripts/touch-audit.mjs http://localhost:5441 8-5 200
//   NAIVE=1 を つけると ?naive（最初の 素朴な 方式）を 測る。
// ぶれモデル（仮定）: 狙いの ずれ z0 ~ N(0, σ²)、そのあと 6 歩で AR(1)（ρ=0.8、定常 σ）に ゆれて 離す。CDP の タッチで 送る。
//   辺を えらぶ: ふだの 中心を 狙う → えらばれた 辺（board.dataset.sel）が 狙った 辺か
//   数字ボタン: 辺を えらんでおき、ボタンの 中心を 狙う → その 辺に 入った 数が 狙った 数か
import { launch } from './pw.mjs';
import { readFileSync } from 'node:fs';
const [url = 'http://localhost:5441', id = '8-5', count = '200'] = process.argv.slice(2);
const SIGMAS = (process.env.SIGMAS ?? '5,7').split(',').map(Number);
const q = process.env.NAIVE ? 'naive&mute' : 'mute';
const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8'));
const lv = Object.fromEntries(worlds.flatMap((w) => w.levels.map((l) => [l.id, l])))[id];
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

const b = await launch();
const ctx = await b.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const pg = await ctx.newPage();
await pg.goto(`${url}/?${q}#/`);
await pg.evaluate(() => { const d = {}; for (let w = 1; w <= 8; w++) for (let l = 1; l <= 5; l++) d[`${w}-${l}`] = { stars: 1 }; localStorage.setItem('nagare:v1', JSON.stringify(d)); localStorage.removeItem('nagare:save:v1'); });
await pg.goto(`${url}/?${q}#/play/${id}`);
await pg.reload();
await pg.waitForSelector('.board');
await pg.waitForTimeout(500);
const cdp = await ctx.newCDPSession(pg);
const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
const gesture = async (pts, sigma, r) => {
  const rho = 0.8, k = Math.sqrt(1 - rho * rho);
  let zx = gauss(r) * sigma, zy = gauss(r) * sigma;
  await touch('touchStart', pts[0][0] + zx, pts[0][1] + zy);
  for (const [px, py] of pts.slice(1)) { zx = rho * zx + k * sigma * gauss(r); zy = rho * zy + k * sigma * gauss(r); await touch('touchMove', px + zx, py + zy); }
  await touch('touchEnd', 0, 0);
};
const centre = (sel) => pg.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
const sel = () => pg.evaluate(() => +document.querySelector('.board').dataset.sel);
const valOf = (e) => pg.evaluate((i) => +document.querySelector(`[data-role=tag][data-edge="${i}"]`).dataset.val, e);
const free = lv.e.map((_, i) => i).filter((i) => !lv.giv[i]);
const m = lv.e.length;
const out = { id, m, naive: !!process.env.NAIVE, edge: {}, pad: {} };
const N = +count;
for (const sigma of SIGMAS) {
  const r = mulberry(1234 + sigma);
  let ok = 0, wrong = 0, none = 0;
  for (let a = 0; a < N; a++) {
    const tg = free[Math.floor(r() * free.length)];
    const [mx, my] = await centre(`[data-role=tag][data-edge="${tg}"] rect`);
    await gesture([[mx, my], ...Array(6).fill([mx, my])], sigma, r);
    await pg.waitForTimeout(4);
    const s = await sel();
    if (s === tg) ok++; else if (s < 0) none++; else wrong++;
    // 次に 備えて 選択を はずす
    if (s >= 0) { const [cx, cy] = await centre(`[data-role=tag][data-edge="${s}"] rect`); await pg.touchscreen.tap(cx, cy); } // もう 一度 タップで 選択を はずす
    await pg.waitForTimeout(4);
  }
  out.edge[sigma] = { N, ok, wrong, none, okPct: +(100 * ok / N).toFixed(1), wrongPct: +(100 * wrong / N).toFixed(1), nonePct: +(100 * none / N).toFixed(1) };
}
// 数字ボタン: 先に 1 本 えらぶ
const e0 = free[0];
const [tx, ty] = await centre(`[data-role=tag][data-edge="${e0}"] rect`);
for (const sigma of SIGMAS) {
  const r = mulberry(99 + sigma);
  let ok = 0, wrong = 0, none = 0;
  for (let a = 0; a < N; a++) {
    if ((await sel()) !== e0) await pg.touchscreen.tap(tx, ty);
    const v = 1 + Math.floor(r() * m);
    const [bx, by] = await centre(`.pad-btn[data-v="${v}"]`);
    await gesture([[bx, by], ...Array(6).fill([bx, by])], sigma, r);
    await pg.waitForTimeout(4);
    const got = await valOf(e0);
    if (got === v) ok++; else if (got === 0) none++; else wrong++;
    await pg.evaluate(() => document.querySelector('.clear-btn').click());
    await pg.waitForTimeout(4);
  }
  out.pad[sigma] = { N, ok, wrong, none, okPct: +(100 * ok / N).toFixed(1), wrongPct: +(100 * wrong / N).toFixed(1), nonePct: +(100 * none / N).toFixed(1) };
}
console.log(JSON.stringify(out));
await b.close();
