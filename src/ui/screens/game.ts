import { getLevel, nextLevelId, worldIndexOf, ALL_LEVELS } from '../../levels.ts';
import { LETTERS, TECH, errorsOf, hintFor, puzOf, valid, type Errs, type Hint } from '../../logic.ts';
import { BAD, HINT, INK, WATER_DEEP, arrowHead, artUrl, dropHtml, drainHtml, faucetHtml, jointHtml, pipeHtml, plaqueHtml, preloadArt } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import { TAG_W, computeLayout, type Layout, type Seg } from '../layout.ts';
import { Tap, pickButton, pickEdge, tuneNow, type Geo, type Rect } from '../touch.ts';
import type { Deps } from '../types.ts';


/** 画面の見出し用: 全ステージを通した番号（1 始まり） */
const stageNo = (id: string): number => ALL_LEVELS.findIndex((l) => l.id === id) + 1;
const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SVGNS = 'http://www.w3.org/2000/svg';
const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();

export function renderGame(root: HTMLElement, levelId: string, deps: Deps): () => void {
  const def = getLevel(levelId);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const level = def;
  const m = level.e.length;
  const P = puzOf(level);
  const wi = worldIndexOf(level.id);
  const next = nextLevelId(level.id);
  const noMotion = reduced();
  const given = level.giv.map((g, i) => (g ? level.sol[i]! : 0));

  // ---- 状態 ----
  let val = Int8Array.from(given);
  let notes = new Int32Array(m);
  let sel = -1;
  let noteMode = false;
  let undoStack: { v: Int8Array; n: Int32Array }[] = [];
  let stash: { v: Int8Array; n: Int32Array; undo: { v: Int8Array; n: Int32Array }[] } | null = null;
  let cleared = false;
  let disposed = false;
  let hintsUsed = 0;
  let curHint: Hint | null = null;
  let hintStage = 1;
  let hintTimer = 0;
  let noteTimer = 0;
  let overlayTimer = 0;
  let errs: Errs = { edges: new Set(), nodes: new Set() };
  const fresh = new Set<number>(); // いま 水が のびて いる 辺
  const saved = deps.store.progress(level.id);
  if (saved) {
    const sv = saved.s.split(',').map(Number);
    const sn = saved.n.split(',').map(Number);
    if (sv.length === m && sn.length === m && sv.every((x) => x >= 0 && x <= m)) {
      val = Int8Array.from(sv.map((x, i) => (given[i] ? given[i]! : x)));
      notes = Int32Array.from(sn);
      hintsUsed = saved.h;
    }
  }
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number): void => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  };

  // ---- DOM ----
  const cols = m <= 8 ? m : Math.ceil(m / 2);
  root.innerHTML = `
    <div class="app game-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="戻る">${iconBack()}</button></div>
          <h1 class="title">ステージ ${stageNo(level.id)}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar"><span class="stat prog" aria-label="水が通った辺"></span></div>
      </header>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。パイプをタップして選び、下の数字で水量を入れる"></svg></div></div>
      <p class="msg" aria-live="polite"></p>
      <p class="sr-only" aria-live="polite"></p>
      <div class="pad" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr))" role="group" aria-label="数字">
        ${Array.from({ length: m }, (_, i) => `<button class="pad-btn" type="button" data-v="${i + 1}">${i + 1}</button>`).join('')}
      </div>
      <footer class="footer tools">
        <button class="mode-btn memo-btn" type="button" aria-pressed="false">メモ</button>
        <button class="mode-btn clear-btn" type="button">消す</button>
        <button class="tool undo-btn" type="button" aria-label="一つ戻す" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やり直し">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <img class="message-valve" src="${artUrl('valve')}" alt="" />
          <p class="message-title">全部流れた！</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">次へ</button>
            <button class="sheet-btn quiet again-btn" type="button">もう一度</button>
            <button class="sheet-btn quiet select-btn" type="button">ステージへ</button>
          </div>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(sel2: string): T => root.querySelector<T>(sel2)!;
  const wrap = q('.board-wrap');
  const stage = q('.stage');
  const board = root.querySelector<SVGSVGElement>('.board')!;
  const msgEl = q('.msg');
  const srEl = q('.sr-only');
  const undoBtn = q<HTMLButtonElement>('.undo-btn');
  const progEl = q('.prog');
  const padEl = q('.pad');
  const padBtns = Array.from(padEl.querySelectorAll<HTMLButtonElement>('.pad-btn'));
  if (!next) q('.next-btn').setAttribute('hidden', '');

  const mk = (tag: string, attrs: Record<string, string | number>, parent?: Element): SVGElement => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, String(v));
    parent?.appendChild(e);
    return e;
  };
  preloadArt();
  // レイヤー: 管 → 水 → 蛇口・排水口 → 矢じり → 点 → ふだ → ヒント
  const gPipe = mk('g', { class: 'l-pipe', 'pointer-events': 'none' }, board);
  const gWater = mk('g', { class: 'l-water', 'pointer-events': 'none' }, board);
  const gEnd = mk('g', { class: 'l-end', 'pointer-events': 'none' }, board);
  const gArrow = mk('g', { class: 'l-arrow', 'pointer-events': 'none' }, board);
  const gNode = mk('g', { class: 'l-node', 'pointer-events': 'none' }, board);
  const gTag = mk('g', { class: 'l-tag', 'pointer-events': 'none' }, board);
  const gHint = mk('g', { class: 'l-hint', 'pointer-events': 'none' }, board);

  // ---- 形（座標。純粋な 部分は ui/layout.ts）----
  const pts: [number, number][] = level.px.map((x, i) => [x, level.py[i]!]);
  let L: Layout = computeLayout(level, 300, 300);
  let nr = L.nr;
  let segs: Seg[] = L.segs;
  let geo: Geo = L.geo;
  const toPx = (p: [number, number]): [number, number] => L.toPx(p);
  // 水の ながれる 順（入口から の 段）
  const depth: number[] = (() => {
    const d = new Array<number>(m).fill(-1);
    for (let k = 0; k < m + 2; k++)
      for (let e = 0; e < m; e++) {
        const f = level.e[e]![0];
        if (f < 0) d[e] = 0;
        else {
          const ins = level.e.map((x, i) => (x[1] === f ? i : -1)).filter((i) => i >= 0 && d[i]! >= 0);
          if (ins.length) d[e] = Math.min(...ins.map((i) => d[i]!)) + 1;
        }
      }
    return d.map((x) => Math.max(0, x));
  })();

  // ---- 計算 ----
  const edgeName = (e: number): string => {
    const [a, b] = level.e[e]!;
    return `${a < 0 ? '入口' : LETTERS[a]}→${b < 0 ? '出口' : LETTERS[b]}`;
  };
  const sumText = (list: number[]): string => {
    if (!list.length) return '0';
    const known = list.filter((e) => val[e]).reduce((a, e) => a + val[e]!, 0);
    const unk = list.filter((e) => !val[e]).length;
    const parts: string[] = [];
    for (const e of list) parts.push(val[e] ? String(val[e]) : '？');
    void known;
    void unk;
    return parts.join('＋');
  };
  const nodeLine = (v: number): string => {
    const ins = P.nodeEdges[v]!.filter((e) => level.e[e]![1] === v);
    const outs = P.nodeEdges[v]!.filter((e) => level.e[e]![0] === v);
    return `${LETTERS[v]}：入る ${sumText(ins)} ＝ 出る ${sumText(outs)}`;
  };
  const nodeDone = (v: number): boolean => P.nodeEdges[v]!.every((e) => val[e]);
  const filled = (): number => val.reduce((a, x) => a + (x ? 1 : 0), 0);
  const usedVals = (): Set<number> => new Set(Array.from(val).filter((x) => x));

  // ---- 描く ----
  const hintNodes = (): Set<number> => (curHint && curHint.kind === 'move' ? new Set(curHint.nodes) : new Set());
  const hintEdges = (): Set<number> => (curHint && curHint.kind === 'move' ? new Set(curHint.edges) : curHint && curHint.kind === 'mistake' ? new Set(curHint.edges) : new Set());
  // 管の 太さ（金具の 高さ）。点の 半径に 比例（320 幅で 約 20px）
  const pipeT = (): number => nr * 1.5;
  const drawPipes = (): void => {
    gPipe.replaceChildren();
    gWater.replaceChildren();
    gEnd.replaceChildren();
    gArrow.replaceChildren();
    const T = pipeT();
    let pipes = '';
    let waters = '';
    let ends = '';
    let arrows = '';
    level.e.forEach((ed, i) => {
      const s = segs[i]!;
      const bad = errs.edges.has(i);
      const ux = Math.cos(s.ang);
      const uy = Math.sin(s.ang);
      // 管は 点の 中心から 中心まで（点の ジョイントが 上から かぶさる）
      const a0: [number, number] = ed[0] >= 0 ? [s.a[0] - ux * nr, s.a[1] - uy * nr] : s.a;
      const b0: [number, number] = ed[1] >= 0 ? [s.b[0] + ux * nr, s.b[1] + uy * nr] : s.b;
      const len = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]);
      const flip = ux < 0; // 金具の 反射が 下に ならない よう、左向きは 180 度 回して 描く
      const deg = ((s.ang + (flip ? Math.PI : 0)) * 180) / Math.PI;
      const tf = `translate(${f1((a0[0] + b0[0]) / 2)} ${f1((a0[1] + b0[1]) / 2)}) rotate(${f1(deg)})`;
      let under = '';
      if (sel === i) under += `<rect x="${f1(-len / 2 - 4)}" y="${f1(-T / 2 - 5)}" width="${f1(len + 8)}" height="${f1(T + 10)}" rx="${f1(T / 2 + 5)}" fill="#9179d1" fill-opacity="0.42" />`;
      if (bad) under += `<rect x="${f1(-len / 2 - 3)}" y="${f1(-T / 2 - 4)}" width="${f1(len + 6)}" height="${f1(T + 8)}" rx="${f1(T / 2 + 4)}" fill="${BAD}" fill-opacity="0.42" />`;
      pipes += `<g transform="${tf}">${under}${pipeHtml(len, T, false)}</g>`;
      if (val[i]) {
        const grow = fresh.has(i);
        const cls = grow ? `wfill grow${flip ? ' rev' : ''}` : 'wfill';
        const style = grow ? ` style="--gd:${((depth[i] ?? 0) * 0.12).toFixed(2)}s"` : '';
        let body = `<g class="${cls}"${style}>${pipeHtml(len, T, true)}</g>`;
        if (bad) body += `<rect x="${f1(-len / 2)}" y="${f1(-T / 2)}" width="${f1(len)}" height="${f1(T)}" rx="${f1(T / 2)}" fill="${BAD}" fill-opacity="0.3" />`;
        else if (!grow && !noMotion) body += `<g class="bead" style="--len:${f1(len)};--dir:${flip ? -1 : 1};animation-delay:${((i * 0.37) % 2.4).toFixed(2)}s">${dropHtml(T * 0.34)}</g>`;
        waters += `<g transform="${tf}">${body}</g>`;
      }
      if (ed[0] < 0) ends += `<g transform="translate(${f1(s.a[0])} ${f1(s.a[1])})">${faucetHtml(nr * 2.2)}</g>`;
      if (ed[1] < 0) ends += `<g transform="translate(${f1(s.b[0])} ${f1(s.b[1])})">${drainHtml(nr * 2.2)}</g>`;
      // 矢じり（点に 入る 手前）。出口は 排水口が 向きを 示す
      if (ed[1] >= 0) arrows += arrowHead(s.b[0] - ux * 3, s.b[1] - uy * 3, s.ang, 9, val[i] ? '#1b6aa3' : '#7a5412');
    });
    gPipe.innerHTML = pipes;
    gWater.innerHTML = waters;
    gEnd.innerHTML = ends;
    gArrow.innerHTML = arrows;
  };
  const drawNodes = (): void => {
    gNode.replaceChildren();
    const hn = hintNodes();
    let out = '';
    for (let v = 0; v < level.n; v++) {
      const [x, y] = toPx(pts[v]!);
      const bad = errs.nodes.has(v);
      const done = nodeDone(v) && !bad;
      let g = '';
      if (hn.has(v)) g += `<circle r="${f1(nr + 9)}" fill="${HINT}" fill-opacity="0.16" stroke="${HINT}" stroke-width="2.6" stroke-dasharray="5 4" class="hint-ring" />`;
      if (bad) g += `<circle r="${f1(nr * 1.45)}" fill="${BAD}" fill-opacity="0.38" stroke="${BAD}" stroke-width="2.4" />`;
      g += jointHtml(nr * 2.25, done);
      g += `<text y="${f1(nr * 0.34)}" text-anchor="middle" font-size="${f1(nr * 0.95)}" font-weight="800" fill="${bad ? BAD : INK}" stroke="#fff" stroke-width="3.2" stroke-linejoin="round" paint-order="stroke">${LETTERS[v]}</text>`;
      out += `<g transform="translate(${f1(x)} ${f1(y)})" data-role="node" data-node="${v}">${g}</g>`;
    }
    gNode.innerHTML = out;
  };
  const drawTags = (): void => {
    gTag.replaceChildren();
    gHint.replaceChildren();
    const he = hintEdges();
    let out = '';
    level.e.forEach((_ed, i) => {
      const s = segs[i]!;
      const bad = errs.edges.has(i);
      const locked = given[i] !== 0;
      const isHintTarget = curHint && curHint.kind === 'move' && hintStage === 2 && curHint.edge === i;
      const isMistake = curHint && curHint.kind === 'mistake' && curHint.edges.includes(i);
      // ふだの まわりの わく（なにも なければ 透明。touch-audit が rect の 中心を 狙う）
      const ring = bad || isMistake ? BAD : sel === i ? '#7a62c6' : isHintTarget || he.has(i) ? HINT : locked ? WATER_DEEP : '';
      const sw = sel === i || isHintTarget || he.has(i) || bad ? 3 : 2.4;
      const nts = notes[i]!;
      const nl: number[] = [];
      for (let v = 1; v <= m; v++) if ((nts >> v) & 1) nl.push(v);
      let g = '';
      let w = TAG_W + 4;
      let h = 21.5;
      if (!val[i] && nl.length && !isHintTarget) {
        const per = 4;
        const rows = Math.ceil(nl.length / per);
        w = 40;
        h = Math.max(h, rows * 9.5 + 10);
        g += plaqueHtml(w, h);
        for (let r = 0; r < rows; r++) g += `<text y="${f1(-h / 2 + 12 + r * 9.5)}" text-anchor="middle" font-size="8.5" font-weight="800" fill="${INK}">${nl.slice(r * per, r * per + per).join(' ')}</text>`;
      } else {
        g += plaqueHtml(w, h);
        const shown = isHintTarget && curHint && curHint.kind === 'move' ? curHint.value : val[i];
        const fill = !shown ? '#6d5442' : bad ? '#a3141f' : isHintTarget ? '#8a3f00' : locked ? '#0f3a5c' : INK;
        const fs = shown && shown > 9 ? 14 : 16;
        g += `<text y="5.6" text-anchor="middle" font-size="${fs}" font-weight="800" fill="${fill}"${shown ? ' stroke="#fff" stroke-opacity="0.35" stroke-width="2" paint-order="stroke"' : ''}>${shown ? shown : '？'}</text>`;
      }
      const glow = sel === i ? `<rect x="${-w / 2 - 3}" y="${f1(-h / 2 - 3)}" width="${w + 6}" height="${f1(h + 6)}" rx="8" fill="none" stroke="#9179d1" stroke-opacity="0.45" stroke-width="3" />` : '';
      g += `${glow}<rect x="${-w / 2}" y="${f1(-h / 2)}" width="${w}" height="${f1(h)}" rx="5" fill="none" ${ring ? `stroke="${ring}" stroke-width="${sw}"` : 'stroke="none"'} />`;
      out += `<g transform="translate(${f1(s.mid[0])} ${f1(s.mid[1])})" data-role="tag" data-edge="${i}" data-val="${val[i] || 0}">${g}</g>`;
    });
    gTag.innerHTML = out;
  };
  const drawPad = (): void => {
    const u = usedVals();
    const e = sel;
    padBtns.forEach((b) => {
      const v = Number(b.dataset.v);
      const on = e >= 0 && (noteMode ? ((notes[e]! >> v) & 1) === 1 : val[e] === v);
      b.classList.toggle('used', u.has(v) && !on);
      b.classList.toggle('on', on);
      b.disabled = cleared || e < 0 || given[e] !== 0;
    });
    board.dataset.sel = String(sel);
    root.querySelector('.memo-btn')!.setAttribute('aria-pressed', String(noteMode));
    padEl.classList.toggle('memo', noteMode);
  };
  const drawProg = (): void => {
    progEl.innerHTML = `<span class="stat-label">水が通った辺</span><b class="stat-num">${filled()}</b><span class="stat-label">/ ${m}</span>`;
  };
  const redraw = (): void => {
    drawPipes();
    drawNodes();
    drawTags();
    drawPad();
    drawProg();
  };
  const layout = (): void => {
    const aw = wrap.clientWidth - 2;
    const ah = wrap.clientHeight - 2;
    L = computeLayout(level, aw, ah);
    nr = L.nr;
    segs = L.segs;
    geo = L.geo;
    const { W, H } = L;
    stage.style.width = `${W}px`;
    stage.style.height = `${H}px`;
    board.setAttribute('width', String(W));
    board.setAttribute('height', String(H));
    board.setAttribute('viewBox', `0 0 ${W} ${H}`);
    board.dataset.sc = String(Math.round(L.sc));
    redraw();
  };

  // ---- 表示 ----
  const baseMsg = (): string => (sel >= 0 ? selMsg() : wi === 0 && filled() === given.filter((x) => x).length ? WORLD_TIP() : tipFor());
  const WORLD_TIP = (): string => 'パイプ（辺）をタップして選び、下の数字で水量を入れよう';
  const tipFor = (): string => 'パイプを選んで数を入れよう（入る水 ＝ 出る水）';
  const selMsg = (): string => {
    const [a, b] = level.e[sel]!;
    const ls: string[] = [];
    if (a >= 0) ls.push(nodeLine(a));
    if (b >= 0) ls.push(nodeLine(b));
    return `${edgeName(sel)}\n${ls.join('\n')}`;
  };
  const setMsg = (text: string, note = false, ms = 0): void => {
    window.clearTimeout(noteTimer);
    msgEl.textContent = text;
    msgEl.classList.toggle('note', note);
    if (ms) noteTimer = window.setTimeout(() => setMsg(baseMsg()), ms);
  };
  const errMsg = (): string => 'ルールに合わないところがあるよ（赤いところ）';
  const refresh = (): void => {
    errs = errorsOf(P, val);
    undoBtn.disabled = (undoStack.length === 0 && !stash) || cleared;
    redraw();
  };
  const persist = (): void => {
    if (cleared) return;
    const empty = val.every((v, i) => v === given[i]) && notes.every((n) => n === 0) && hintsUsed === 0;
    if (empty) deps.store.dropSave(level.id);
    else deps.store.setProgress(level.id, { s: Array.from(val).join(','), n: Array.from(notes).join(','), h: hintsUsed });
  };
  const note = (): void => {
    if (errs.edges.size || errs.nodes.size) setMsg(errMsg(), true);
    else setMsg(baseMsg());
  };

  // ---- 水を ながす（入口から 順に）----
  const flowAll = (): void => {
    fresh.clear();
    for (let e = 0; e < m; e++) if (val[e]) fresh.add(e);
    redraw();
    fresh.clear();
  };

  // ---- クリア ----
  const win = (): void => {
    cleared = true;
    clearHint();
    window.clearTimeout(noteTimer);
    sel = -1;
    setMsg('');
    const stn = deps.store.record(level.id, hintsUsed);
    refresh();
    board.classList.add('solved');
    root.classList.add('is-cleared');
    if (!noMotion) {
      flowAll();
      const maxD = Math.max(...depth);
      for (let d = 0; d <= maxD; d++) later(() => sfx.flow(d), d * 120);
      // しずくが 盤の 下から 上って いく
      for (let i = 0; i < 12; i++) {
        const sp = document.createElement('img');
        sp.className = 'rise';
        sp.alt = '';
        sp.src = artUrl('drop');
        sp.style.left = `${6 + Math.random() * 88}%`;
        sp.style.animationDelay = `${0.25 + Math.random() * 0.9}s`;
        sp.style.width = `${12 + Math.random() * 8}px`;
        stage.appendChild(sp);
      }
    }
    later(() => sfx.clear(), noMotion ? 0 : Math.max(...depth) * 120 + 350);
    srEl.textContent = '全部流れたよ';
    overlayTimer = window.setTimeout(() => {
      if (disposed) return;
      q('.message-stars').innerHTML = stars(stn);
      q('.message-sub').textContent = hintsUsed ? `答えを見たヒント ${hintsUsed} 回` : '答えを見たヒントなし';
      q('.game-message').hidden = false;
    }, noMotion ? 300 : 1500 + Math.max(...depth) * 120);
  };

  // ---- 書きこみ ----
  const snap = (): void => {
    undoStack.push({ v: Int8Array.from(val), n: Int32Array.from(notes) });
    if (undoStack.length > 300) undoStack.shift();
    stash = null;
  };
  const afterEdit = (kind: 'put' | 'erase' | 'note', v: number, e: number): void => {
    const eb = errs.edges.size + errs.nodes.size;
    if (kind === 'put') fresh.add(e);
    refresh();
    fresh.clear();
    persist();
    if (kind === 'put' && valid(P, val)) {
      win();
      return;
    }
    if (kind === 'put') sfx.drop(v);
    else if (kind === 'erase') sfx.erase();
    else sfx.note();
    const now = errs.edges.size + errs.nodes.size;
    if (now) {
      if (now > eb || !msgEl.classList.contains('note')) {
        setMsg(errMsg(), true);
        if (now > eb) sfx.wrong();
      }
    } else if (msgEl.classList.contains('note') || sel >= 0) setMsg(baseMsg());
  };
  const press = (v: number): void => {
    if (cleared) return;
    if (sel < 0) {
      setMsg('先にパイプをタップしてえらんでね', true, 2200);
      return;
    }
    if (given[sel]) return;
    if (curHint) clearHint();
    snap();
    if (noteMode) {
      if (val[sel]) {
        undoStack.pop();
        return;
      }
      notes[sel] = notes[sel]! ^ (1 << v);
      afterEdit('note', v, sel);
    } else if (val[sel] === v) {
      val[sel] = 0;
      afterEdit('erase', v, sel);
    } else {
      val[sel] = v;
      notes[sel] = 0;
      afterEdit('put', v, sel);
    }
  };
  const eraseSel = (): void => {
    if (cleared || sel < 0 || given[sel] || (!val[sel] && !notes[sel])) return;
    clearHint();
    snap();
    val[sel] = 0;
    notes[sel] = 0;
    afterEdit('erase', 0, sel);
  };
  const select = (i: number): void => {
    if (i === sel) sel = -1;
    else sel = i;
    if (sel >= 0) sfx.pick();
    refresh();
    note();
  };

  // ---- ポインタ ----（判定は ui/touch.ts。測定は scripts/touch-sim.ts）
  let tap: Tap | null = null;
  let tapId = -1;
  const local = (ev: PointerEvent): [number, number] => {
    const r = board.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  };
  const onDown = (ev: PointerEvent): void => {
    if (cleared || tap || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    ev.preventDefault();
    const [x, y] = local(ev);
    tap = new Tap(x, y);
    tapId = ev.pointerId;
    try {
      board.setPointerCapture(ev.pointerId);
    } catch {
      /* 無視 */
    }
  };
  const onMove = (ev: PointerEvent): void => {
    if (!tap || ev.pointerId !== tapId) return;
    const evs = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : [];
    for (const e2 of evs.length ? evs : [ev]) {
      const [x, y] = local(e2);
      tap.move(x, y);
    }
  };
  const onUp = (ev: PointerEvent): void => {
    const d = tap;
    if (!d || ev.pointerId !== tapId) return;
    tap = null;
    const [x, y] = local(ev);
    const p = cleared ? null : d.up(x, y);
    if (!p) return;
    const i = pickEdge(p[0], p[1], geo, tuneNow());
    if (i >= 0) select(i);
    else if (sel >= 0) select(sel); // 何もない ところを タップ = 選択を はずす
  };
  const onCancel = (ev: PointerEvent): void => {
    if (tap && ev.pointerId === tapId) tap = null;
  };

  // 数字ボタン: 触って いる あいだの 重心に いちばん 近い ボタン
  let padTap: Tap | null = null;
  let padId = -1;
  let padUntil = 0;
  const padRects = (): Rect[] =>
    padBtns.map((b) => {
      const r = b.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    });
  const onPadDown = (ev: PointerEvent): void => {
    if (padTap || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    padTap = new Tap(ev.clientX, ev.clientY);
    padId = ev.pointerId;
  };
  const onPadMove = (ev: PointerEvent): void => {
    if (padTap && ev.pointerId === padId) padTap.move(ev.clientX, ev.clientY);
  };
  const onPadUp = (ev: PointerEvent): void => {
    const d = padTap;
    if (!d || ev.pointerId !== padId) return;
    padTap = null;
    padUntil = performance.now() + 500;
    const p = d.up(ev.clientX, ev.clientY);
    if (!p) return;
    const i = pickButton(p[0], p[1], padRects(), tuneNow());
    if (i >= 0) press(i + 1);
  };
  const onPadCancel = (ev: PointerEvent): void => {
    if (padTap && ev.pointerId === padId) padTap = null;
  };

  const restore = (v2: Int8Array, n2: Int32Array): void => {
    val = Int8Array.from(v2);
    notes = Int32Array.from(n2);
    refresh();
    persist();
    note();
  };
  const undo = (): void => {
    if (cleared) return;
    clearHint();
    if (undoStack.length) {
      const s = undoStack.pop()!;
      restore(s.v, s.n);
    } else if (stash) {
      const sh = stash;
      undoStack = sh.undo;
      stash = null;
      restore(sh.v, sh.n);
    } else return;
    sfx.back();
  };
  const retry = (): void => {
    if (cleared) return;
    clearHint();
    if (val.every((v, i) => v === given[i]) && notes.every((n) => n === 0)) return;
    stash = { v: Int8Array.from(val), n: Int32Array.from(notes), undo: undoStack };
    undoStack = [];
    sfx.back();
    restore(Int8Array.from(given), new Int32Array(m));
  };

  // ---- ヒント（2 段）----
  function clearHint(): void {
    window.clearTimeout(hintTimer);
    if (!curHint) return;
    curHint = null;
    drawNodes();
    drawTags();
  }
  const armHint = (): void => {
    window.clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => {
      clearHint();
      setMsg(baseMsg());
    }, 14000);
  };
  const nodeNames = (nodes: number[]): string => nodes.map((v) => LETTERS[v]).join('・');
  // 1 段目: 技の 名前と 見る 範囲（答えの 辺は 言わない）
  const lookText = (hh: Extract<Hint, { kind: 'move' }>): string => {
    const nn = nodeNames(hh.nodes);
    switch (hh.level) {
      case 1:
        return `点 ${nn}：分からない辺は 1 本だけ`;
      case 2:
        return hh.nodes.length ? `点 ${nn}：使った数は消える。2 本の組を考えよう` : '使った数を消して見よう';
      case 3:
        return `点 ${nn}：入る ＝ 出るの組を並べよう`;
      case 4:
        return '入口の合計 ＝ 出口の合計を見よう';
      case 5:
        return `点 ${nn} をまとめて 1 つの点と見よう`;
      case 6:
        return 'オレンジの辺に仮に数を置いて矛盾を探そう';
      default:
        return 'オレンジの辺を見てみよう';
    }
  };
  const doHint = (): void => {
    if (cleared) return;
    if (curHint && curHint.kind === 'move' && hintStage === 1) {
      hintStage = 2;
      hintsUsed++;
      sfx.hint();
      sel = curHint.edge;
      setMsg(`${edgeName(curHint.edge)} は ${curHint.value}（${TECH[curHint.level]?.name || 'ヒント'}）。★ にひびくよ`, true);
      refresh();
      persist();
      armHint();
      return;
    }
    clearHint();
    const hh = hintFor(P, val, level.sol, Math.max(level.use, 5));
    if (hh.kind === 'done') return;
    sfx.hint();
    curHint = hh;
    hintStage = 1;
    if (hh.kind === 'mistake') setMsg(hh.text, true);
    else if (hh.level > 6) {
      hintStage = 2;
      hintsUsed++;
      setMsg(`${edgeName(hh.edge)} は ${hh.value}。★ にひびくよ`, true);
    } else setMsg(`手筋「${hh.name}」― ${lookText(hh)}。もう一度で答え（★にひびく）`, true);
    drawNodes();
    drawTags();
    persist();
    armHint();
  };

  // もどすを おしつづけると 連続で もどる
  let holdTimer = 0;
  let holdRepeat = false;
  const stopHold = (): void => {
    window.clearTimeout(holdTimer);
    window.clearInterval(holdTimer);
  };
  const onHoldDown = (ev: PointerEvent): void => {
    if (!(ev.target as HTMLElement).closest('.undo-btn') || undoBtn.disabled) return;
    holdRepeat = false;
    stopHold();
    holdTimer = window.setTimeout(() => {
      holdRepeat = true;
      undo();
      holdTimer = window.setInterval(() => {
        if (undoBtn.disabled) stopHold();
        else undo();
      }, 110);
    }, 420);
  };

  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement;
    const pb = el.closest<HTMLButtonElement>('.pad-btn');
    if (pb) {
      if (performance.now() < padUntil) return; // ポインタで 処理ずみ
      press(Number(pb.dataset.v));
      return;
    }
    if (el.closest('.undo-btn') && holdRepeat) {
      holdRepeat = false;
      return;
    }
    if (el.closest('.memo-btn')) {
      noteMode = !noteMode;
      drawPad();
    } else if (el.closest('.clear-btn')) eraseSel();
    else if (el.closest('.back-btn')) deps.go({ screen: 'select' });
    else if (el.closest('.help-btn')) openHelpSheet(wi);
    else if (el.closest('.settings-btn')) openSettingsSheet();
    else if (el.closest('.undo-btn')) undo();
    else if (el.closest('.retry-btn')) retry();
    else if (el.closest('.hint-btn')) doHint();
    else if (el.closest('.next-btn') && next) deps.go({ screen: 'play', levelId: next });
    else if (el.closest('.again-btn')) deps.go({ screen: 'play', levelId: level.id });
    else if (el.closest('.select-btn')) deps.go({ screen: 'select' });
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (document.querySelector('.overlay:not([hidden]):not(.game-message)') || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === 'z') undo();
    else if (ev.key === 'n') {
      noteMode = !noteMode;
      drawPad();
    } else if (ev.key === 'Backspace' || ev.key === 'Delete') eraseSel();
    else if (/^[1-9]$/.test(ev.key)) press(Number(ev.key));
  };

  board.addEventListener('pointerdown', onDown);
  board.addEventListener('pointermove', onMove);
  board.addEventListener('pointerup', onUp);
  board.addEventListener('pointercancel', onCancel);
  padEl.addEventListener('pointerdown', onPadDown);
  padEl.addEventListener('pointermove', onPadMove);
  padEl.addEventListener('pointerup', onPadUp);
  padEl.addEventListener('pointercancel', onPadCancel);
  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onHoldDown);
  root.addEventListener('pointerup', stopHold);
  root.addEventListener('pointercancel', stopHold);
  document.addEventListener('keydown', onKey);
  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  // はじめの ヒントの 辺は 入口から 順に 水が 流れる
  if (!noMotion) for (let e = 0; e < m; e++) if (val[e]) fresh.add(e);
  layout();
  fresh.clear();
  errs = errorsOf(P, val);
  refresh();
  setMsg(baseMsg());

  return () => {
    disposed = true;
    stopHold();
    window.clearTimeout(hintTimer);
    window.clearTimeout(noteTimer);
    window.clearTimeout(overlayTimer);
    for (const id of timers) window.clearTimeout(id);
    ro.disconnect();
    document.removeEventListener('keydown', onKey);
    root.removeEventListener('click', onClick);
    root.removeEventListener('pointerdown', onHoldDown);
    root.removeEventListener('pointerup', stopHold);
    root.removeEventListener('pointercancel', stopHold);
  };
}
