// 入口・出口（盤の外から つながる 辺）の 付く 側を、盤の 外形が いちばん 小さくなる 向きに 選び直す。
//   node scripts/compact-ex.mjs          … src/levels.json を 書きかえる（--dry で 表だけ）
// 解（sol・e・giv）は 変えない。変わるのは 部屋の 位置の 平行移動（px/py）と ex（入口・出口の 格子点）だけ。
// 条件: ex は 部屋と 隣り合う 格子点（距離 1）で、部屋・ほかの ex と かさならない。
// 評価: (max(列, 行), 列 × 行) が 小さい ほう（正方形に 近く 小さい ほど、1 マスを 大きく 描ける）。
import fs from 'node:fs';

const FILE = new URL('../src/levels.json', import.meta.url);
const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function extent(lv) {
  const pts = lv.px.map((x, i) => [x, lv.py[i]]);
  lv.e.forEach((ed, i) => {
    if (ed[0] < 0 || ed[1] < 0) pts.push(lv.ex[i]);
  });
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { cols: 2 * (Math.max(...xs) - Math.min(...xs)) + 1, rows: 2 * (Math.max(...ys) - Math.min(...ys)) + 1 };
}

export function compact(lv) {
  const rooms = lv.px.map((x, i) => [x, lv.py[i]]);
  const roomSet = new Set(rooms.map((p) => p.join(',')));
  const ext = []; // 外から つながる 辺の 番号
  lv.e.forEach((ed, i) => {
    if (ed[0] < 0 || ed[1] < 0) ext.push(i);
  });
  const opts = ext.map((i) => {
    const v = lv.e[i][0] >= 0 ? lv.e[i][0] : lv.e[i][1];
    return DIRS.map(([dx, dy]) => [rooms[v][0] + dx, rooms[v][1] + dy]).filter((p) => !roomSet.has(p.join(',')));
  });
  const score = (pts) => {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const c = 2 * (Math.max(...xs) - Math.min(...xs)) + 1;
    const r = 2 * (Math.max(...ys) - Math.min(...ys)) + 1;
    return [Math.max(c, r), c * r];
  };
  let best = null;
  let bestS = null;
  const pick = new Array(ext.length);
  const used = new Set();
  const rec = (k) => {
    if (k === ext.length) {
      const s = score([...rooms, ...pick]);
      if (!bestS || s[0] < bestS[0] || (s[0] === bestS[0] && s[1] < bestS[1])) {
        bestS = s;
        best = pick.map((p) => [...p]);
      }
      return;
    }
    for (const p of opts[k]) {
      const key = p.join(',');
      if (used.has(key)) continue;
      used.add(key);
      pick[k] = p;
      rec(k + 1);
      used.delete(key);
    }
  };
  rec(0);
  // 元の 配置も 候補（同点なら 元を 優先して 差分を 減らす）
  const orig = ext.map((i) => lv.ex[i]);
  const so = score([...rooms, ...orig]);
  if (!bestS || so[0] < bestS[0] || (so[0] === bestS[0] && so[1] <= bestS[1])) {
    best = orig.map((p) => [...p]);
  }
  const all = [...rooms, ...best];
  const mx = Math.min(...all.map((p) => p[0]));
  const my = Math.min(...all.map((p) => p[1]));
  const out = { ...lv, px: lv.px.map((x) => x - mx), py: lv.py.map((y) => y - my), ex: lv.ex.map((p) => [...p]) };
  ext.forEach((i, k) => {
    out.ex[i] = [best[k][0] - mx, best[k][1] - my];
  });
  return out;
}

if (import.meta.url === new URL(process.argv[1], 'file://').href || process.argv[1]?.endsWith('compact-ex.mjs')) {
  const dry = process.argv.includes('--dry');
  const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const rows = [];
  for (const w of data) {
    w.levels = w.levels.map((lv) => {
      const a = extent(lv);
      const out = compact(lv);
      const b = extent(out);
      rows.push([lv.id, `${(a.cols + 1) / 2}x${(a.rows + 1) / 2}`, `${(b.cols + 1) / 2}x${(b.rows + 1) / 2}`]);
      return out;
    });
  }
  const changed = rows.filter((r) => r[1] !== r[2]);
  console.log(`外形（格子点の 列x行）が 変わった 面: ${changed.length} / ${rows.length}`);
  for (const r of rows) console.log(r.join('\t'));
  if (!dry) fs.writeFileSync(FILE, JSON.stringify(data));
}
