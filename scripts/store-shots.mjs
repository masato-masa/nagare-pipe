// 【ストア用スクショ】公開版（または dev / vite preview）で 各ワールドの 1 面目と 最終面を、320×568 の タッチ（touchscreen.tap）だけで クリアする。
//   node scripts/touch-clear.mjs <url> [面,面,…]   既定: 1-1,1-5,2-1,2-5,…,8-1,8-5
// 正解の とおりに、入っていない 辺の ふだを タップ → 下の 数字を タップ。はじめの 数は 置かない。
import { readFileSync, mkdirSync } from 'node:fs';
import { launch } from './pw.mjs';
const [url = 'http://localhost:5441', list, out = 'store/screenshots'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const worlds = JSON.parse(readFileSync(new URL('../src/levels.json', import.meta.url), 'utf8'));
const levels = Object.fromEntries(worlds.flatMap((w) => w.levels.map((l) => [l.id, l])));
const ids = list ? list.split(',') : [1, 2, 3, 4, 5, 6, 7, 8].flatMap((w) => [`${w}-1`, `${w}-5`]);
const b = await launch();
const ctx = await b.newContext({ viewport: { width: 402, height: 874 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push(String(e)));
await pg.goto(`${url}/?mute#/`);
await pg.evaluate(() => localStorage.clear()); await pg.reload(); await pg.waitForTimeout(1200);
await pg.screenshot({ path: `${out}/01-home.png` });
await pg.evaluate(() => { const d = {}; for (let w = 1; w <= 8; w++) for (let l = 1; l <= 5; l++) d[`${w}-${l}`] = { stars: 1 }; localStorage.setItem('nagare:v1', JSON.stringify(d)); localStorage.removeItem('nagare:save:v1'); });
await pg.reload(); await pg.waitForTimeout(900);
await pg.goto(`${url}/?mute#/select`); await pg.waitForTimeout(700);
await pg.screenshot({ path: `${out}/02-select.png` });
let pass = 0;
for (const id of ids) {
  const l = levels[id];
  await pg.goto(`${url}/?mute#/play/${id}`);
  await pg.reload();
  await pg.waitForSelector('.board');
  await pg.waitForTimeout(500);
  await pg.screenshot({ path: `${out}/play-${id}-start.png` });
  const t0 = Date.now();
  let taps = 0;
  for (let e = 0; e < l.e.length; e++) {
    if (l.giv[e]) continue;
    const c = await pg.evaluate((i) => { const r = document.querySelector(`[data-role=tag][data-edge="${i}"] rect`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, e);
    await pg.touchscreen.tap(c[0], c[1]);
    const p = await pg.evaluate((v) => { const r = document.querySelector(`.pad-btn[data-v="${v}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, l.sol[e]);
    await pg.touchscreen.tap(p[0], p[1]);
    taps += 2;
  }
  await pg.waitForSelector('.game-message:not([hidden])', { timeout: 8000 }).catch(() => {});
  const done = await pg.evaluate(() => !document.querySelector('.game-message').hidden);
  await pg.waitForTimeout(900);
  await pg.screenshot({ path: `${out}/clear-${id}.png` });
  const stars = await pg.evaluate(() => document.querySelector('.message-stars')?.textContent ?? '');
  const ov = await pg.evaluate(() => { const r = document.querySelector('.stage').getBoundingClientRect(); return [Math.round(r.width), innerWidth, document.documentElement.scrollWidth]; });
  if (done) pass++;
  console.log(`${id} ${done ? 'クリア' : '×未クリア'} ${stars} タップ${taps} ${Date.now() - t0}ms 盤幅${ov[0]}/${ov[1]} scrollW=${ov[2]}`);
}
console.log(`${pass}/${ids.length}`, errors.length ? `pageerror: ${errors.join(' / ')}` : 'pageerror なし');
await b.close();
process.exit(pass === ids.length && !errors.length ? 0 : 1);
