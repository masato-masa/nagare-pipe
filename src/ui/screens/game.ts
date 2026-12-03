import { getLevel, nextLevelId, worldIndexOf } from '../../levels.ts';
import { LETTERS, TECH, errorsOf, hintFor, puzOf, valid, type Errs, type Hint } from '../../logic.ts';
import { BAD, GOOD, HINT, INK, NODE, NODE_EDGE, PIPE, PIPE_EDGE, WATER, WATER_DEEP, arrowHead } from '../art.ts';
import { iconBack, iconGear, iconHelp, iconHint, iconReset, iconUndo } from '../icons.ts';
import { openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import { TAG_H, TAG_W, computeLayout, type Layout, type Seg } from '../layout.ts';
import { Tap, pickButton, pickEdge, tuneNow, type Geo, type Rect } from '../touch.ts';
import type { Deps } from '../types.ts';

const stars = (n: number): string => [0, 1, 2].map((i) => `<span class="star${i < n ? ' on' : ''}">★</span>`).join('');
const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SVGNS = 'http://www.w3.org/2000/svg';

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
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="もどる">${iconBack()}</button></div>
          <h1 class="title">ステージ ${level.id}</h1>
          <div class="header-actions">
            <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
            <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
          </div>
        </div>
        <div class="status-bar"><span class="stat prog" aria-label="水が 通った 辺"></span></div>
      </header>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。パイプを タップして えらび、下の 数字で 水量を 入れる"></svg></div></div>
      <p class="msg" aria-live="polite"></p>
      <p class="sr-only" aria-live="polite"></p>
      <div class="pad" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr))" role="group" aria-label="数字">
        ${Array.from({ length: m }, (_, i) => `<button class="pad-btn" type="button" data-v="${i + 1}">${i + 1}</button>`).join('')}
      </div>
      <footer class="footer tools">
        <button class="mode-btn memo-btn" type="button" aria-pressed="false">メモ</button>
        <button class="mode-btn clear-btn" type="button">けす</button>
        <button class="tool undo-btn" type="button" aria-label="ひとつもどす" disabled>${iconUndo()}</button>
        <button class="tool retry-btn" type="button" aria-label="やりなおし">${iconReset()}</button>
        <button class="tool hint-btn" type="button" aria-label="ヒント">${iconHint()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="sheet message-card">
          <p class="message-title">ぜんぶ 流れた！</p>
          <p class="message-stars"></p>
          <p class="message-sub"></p>
          <div class="message-buttons">
            <button class="sheet-btn next-btn" type="button">つぎへ</button>
            <button class="sheet-btn quiet again-btn" type="button">もういちど</button>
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
  // レイヤー: 管 → 水 → 矢じり → 点 → ふだ → ヒント
  const gPipe = mk('g', { class: 'l-pipe', 'pointer-events': 'none' }, board);
  const gWater = mk('g', { class: 'l-water', 'pointer-events': 'none' }, board);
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
  const drawPipes = (): void => {
    gPipe.replaceChildren();
    gWater.replaceChildren();
    gArrow.replaceChildren();
    level.e.forEach((ed, i) => {
      const s = segs[i]!;
      const bad = errs.edges.has(i);
      const dpath = `M${s.a[0]} ${s.a[1]} L${s.b[0]} ${s.b[1]}`;
      if (sel === i) mk('path', { d: dpath, stroke: '#9179d1', 'stroke-width': 22, 'stroke-linecap': 'round', 'stroke-opacity': 0.4, fill: 'none' }, gPipe);
      mk('path', { d: dpath, stroke: bad ? '#e9a5ab' : PIPE_EDGE, 'stroke-width': 15, 'stroke-linecap': 'round', fill: 'none' }, gPipe);
      mk('path', { d: dpath, stroke: PIPE, 'stroke-width': 10, 'stroke-linecap': 'round', fill: 'none' }, gPipe);
      if (val[i]) {
        const w = mk('path', { d: dpath, stroke: bad ? '#f0a39a' : WATER, 'stroke-width': 7, 'stroke-linecap': 'round', fill: 'none', 'data-role': 'water', 'data-edge': i }, gWater);
        if (fresh.has(i)) {
          w.setAttribute('pathLength', '1');
          w.classList.add('grow');
          w.style.setProperty('--gd', `${(depth[i] ?? 0) * 0.12}s`);
        } else if (!noMotion && !bad) {
          mk('path', { d: dpath, stroke: '#ffffff', 'stroke-opacity': 0.55, 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none', 'stroke-dasharray': '2 11', class: 'drift' }, gWater);
        }
      }
      // 矢じり（点に 入る 手前）
      const ax = s.b[0] - Math.cos(s.ang) * (level.e[i]![1] >= 0 ? 3 : 0);
      const ay = s.b[1] - Math.sin(s.ang) * (level.e[i]![1] >= 0 ? 3 : 0);
      gArrow.insertAdjacentHTML('beforeend', `<g>${arrowHead(ax, ay, s.ang, 8, val[i] ? WATER_DEEP : PIPE_EDGE)}</g>`);
      // 入口・出口の しるし
      if (ed[0] < 0) mk('circle', { cx: s.a[0], cy: s.a[1], r: 6.5, fill: WATER_DEEP, stroke: '#fff', 'stroke-width': 2 }, gArrow);
      if (ed[1] < 0) mk('circle', { cx: s.b[0], cy: s.b[1], r: 6.5, fill: '#fff', stroke: WATER_DEEP, 'stroke-width': 3 }, gArrow);
    });
  };
  const drawNodes = (): void => {
    gNode.replaceChildren();
    const hn = hintNodes();
    for (let v = 0; v < level.n; v++) {
      const [x, y] = toPx(pts[v]!);
      const bad = errs.nodes.has(v);
      const done = nodeDone(v) && !bad;
      const g = mk('g', { transform: `translate(${x} ${y})`, 'data-role': 'node', 'data-node': v }, gNode);
      if (hn.has(v)) mk('circle', { r: nr + 7, fill: HINT, 'fill-opacity': 0.16, stroke: HINT, 'stroke-width': 2.6, 'stroke-dasharray': '5 4', class: 'hint-ring' }, g);
      mk('circle', { r: nr, fill: bad ? '#fbe3e4' : done ? '#fff3cf' : NODE, stroke: bad ? BAD : done ? GOOD : NODE_EDGE, 'stroke-width': bad ? 3.4 : 3 }, g);
      const t = mk('text', { y: nr * 0.36, 'text-anchor': 'middle', 'font-size': nr * 1.05, 'font-weight': 800, fill: bad ? BAD : INK }, g);
      t.textContent = LETTERS[v]!;
    }
  };
  const drawTags = (): void => {
    gTag.replaceChildren();
    gHint.replaceChildren();
    const he = hintEdges();
    level.e.forEach((_ed, i) => {
      const s = segs[i]!;
      const bad = errs.edges.has(i);
      const g = mk('g', { transform: `translate(${s.mid[0]} ${s.mid[1]})`, 'data-role': 'tag', 'data-edge': i, 'data-val': val[i] || 0 }, gTag);
      const locked = given[i] !== 0;
      const isHintTarget = curHint && curHint.kind === 'move' && hintStage === 2 && curHint.edge === i;
      const isMistake = curHint && curHint.kind === 'mistake' && curHint.edges.includes(i);
      const stroke = bad || isMistake ? BAD : sel === i ? '#7a62c6' : isHintTarget ? HINT : he.has(i) ? HINT : locked ? WATER_DEEP : '#b7bfd3';
      const sw = sel === i || isHintTarget || he.has(i) || bad ? 3 : 2.2;
      const nts = notes[i]!;
      const nl: number[] = [];
      for (let v = 1; v <= m; v++) if ((nts >> v) & 1) nl.push(v);
      if (!val[i] && nl.length && !isHintTarget) {
        const per = 4;
        const rows = Math.ceil(nl.length / per);
        const h = Math.max(TAG_H, rows * 9.5 + 8);
        mk('rect', { x: -19, y: -h / 2, width: 38, height: h, rx: 7, fill: '#fff', stroke, 'stroke-width': sw, 'stroke-dasharray': sel === i ? '0' : '3 2' }, g);
        for (let r = 0; r < rows; r++) {
          const t = mk('text', { y: -h / 2 + 11 + r * 9.5, 'text-anchor': 'middle', 'font-size': 8.5, 'font-weight': 700, fill: '#7d6f86' }, g);
          t.textContent = nl.slice(r * per, r * per + per).join(' ');
        }
      } else {
        mk('rect', { x: -TAG_W / 2, y: -TAG_H / 2, width: TAG_W, height: TAG_H, rx: 8, fill: locked ? '#eaf6fd' : isHintTarget ? '#fff0dc' : '#fff', stroke, 'stroke-width': sw, 'stroke-dasharray': !val[i] && !isHintTarget ? '3 2' : '0' }, g);
        const shown = isHintTarget && curHint && curHint.kind === 'move' ? curHint.value : val[i];
        const t = mk('text', { y: 5.6, 'text-anchor': 'middle', 'font-size': shown && shown > 9 ? 14 : 16, 'font-weight': 800, fill: bad ? BAD : isHintTarget ? '#c4650a' : locked ? '#2a7aa8' : INK }, g);
        t.textContent = shown ? String(shown) : '？';
        if (!shown) t.setAttribute('fill', '#b3a8b8');
      }
    });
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
    progEl.innerHTML = `<span class="stat-label">水が 通った 辺</span><b class="stat-num">${filled()}</b><span class="stat-label">/ ${m}</span>`;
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
  const WORLD_TIP = (): string => 'パイプ（辺）を タップして えらび、下の 数字で 水量を 入れよう';
  const tipFor = (): string => 'パイプを えらんで 数を 入れよう（入る 水 ＝ 出る 水）';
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
  const errMsg = (): string => 'ルールに あわない ところが あるよ（赤い ところ）';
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
      for (let i = 0; i < 14; i++) {
        const sp = document.createElement('i');
        sp.className = 'spark';
        sp.style.left = `${6 + Math.random() * 88}%`;
        sp.style.top = `${6 + Math.random() * 88}%`;
        sp.style.animationDelay = `${0.5 + Math.random() * 0.5}s`;
        sp.textContent = '✦';
        stage.appendChild(sp);
      }
    }
    later(() => sfx.clear(), noMotion ? 0 : Math.max(...depth) * 120 + 350);
    srEl.textContent = 'ぜんぶ 流れたよ';
    overlayTimer = window.setTimeout(() => {
      if (disposed) return;
      q('.message-stars').innerHTML = stars(stn);
      q('.message-sub').textContent = hintsUsed ? `答えを 見た ヒント ${hintsUsed} 回` : '答えを 見たヒントなし';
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
      setMsg('先に パイプを タップして えらんでね', true, 2200);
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
        return `点 ${nn}：わからない 辺は 1 本だけ`;
      case 2:
        return hh.nodes.length ? `点 ${nn}：使った 数は 消える。2 本の 組を 考えよう` : '使った 数を 消して 見よう';
      case 3:
        return `点 ${nn}：入る ＝ 出る の 組を 並べよう`;
      case 4:
        return '入口の 合計 ＝ 出口の 合計 を 見よう';
      case 5:
        return `点 ${nn} を まとめて 1 つの 点と 見よう`;
      case 6:
        return 'だいだいの 辺に 仮に 数を 置いて 矛盾を さがそう';
      default:
        return 'だいだいの 辺を 見てみよう';
    }
  };
  const doHint = (): void => {
    if (cleared) return;
    if (curHint && curHint.kind === 'move' && hintStage === 1) {
      hintStage = 2;
      hintsUsed++;
      sfx.hint();
      sel = curHint.edge;
      setMsg(`${edgeName(curHint.edge)} は ${curHint.value}（${TECH[curHint.level]?.name || 'ヒント'}）。★ に ひびくよ`, true);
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
      setMsg(`${edgeName(hh.edge)} は ${hh.value}。★ に ひびくよ`, true);
    } else setMsg(`手筋「${hh.name}」― ${lookText(hh)}。もう 一度で 答え（★に ひびく）`, true);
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
