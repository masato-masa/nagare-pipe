// お試し版: ノード（巣・部屋・チーズ）に 数字を 置く 版。通常の 100 面・保存データ・ステージ選択には 混ぜない（保存もしない）。
import { artUrl, arrowHead, pic, preloadArt, BAD, FLOOR, FLOOR_EDGE, INK } from '../art.ts';
import { iconBack, iconGear, iconReset } from '../icons.ts';
import { openSettingsSheet, TRIAL_NOTE } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import { getTrial, nextTrialId, trialFeasible } from '../../trial.ts';
import type { Deps } from '../types.ts';

const SVGNS = 'http://www.w3.org/2000/svg';
const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();
const KIND_NAME = { nest: '巣', room: '部屋', cheese: 'チーズ' } as const;

export function renderTrial(root: HTMLElement, id: string, deps: Deps): () => void {
  const def = getTrial(id);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const t = def;
  const n = t.kind.length;
  const next = nextTrialId(t.id);
  const val = Int8Array.from(t.giv);
  let sel = -1;
  let cleared = false;
  let disposed = false;
  let overlayTimer = 0;
  const cols = n <= 8 ? n : Math.ceil(n / 2);
  const indeg = t.kind.map((_, v) => t.e.filter((x) => x[1] === v).length);
  const outdeg = t.kind.map((_, v) => t.e.filter((x) => x[0] === v).length);

  root.innerHTML = `
    <div class="app game-screen trial-screen">
      <header class="header">
        <div class="header-row">
          <div class="header-left"><button class="icon-btn back-btn" type="button" aria-label="ホームへ戻る">${iconBack()}</button></div>
          <h1 class="title">${t.name}</h1>
          <div class="header-actions"><button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button></div>
        </div>
        <div class="status-bar"><span class="stat prog"></span></div>
      </header>
      <p class="trial-note">${TRIAL_NOTE}</p>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。巣・部屋・チーズをタップして選び、下の数字を入れる"></svg></div></div>
      <p class="msg" aria-live="polite"></p>
      <div class="pad" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr))" role="group" aria-label="数字">
        ${Array.from({ length: n }, (_, i) => `<button class="pad-btn" type="button" data-v="${i + 1}">${i + 1}</button>`).join('')}
      </div>
      <footer class="footer tools">
        <button class="mode-btn clear-btn" type="button">消す</button>
        <button class="tool retry-btn" type="button" aria-label="やり直し">${iconReset()}</button>
      </footer>
      <div class="overlay game-message" hidden>
        <div class="banner-card">
          <div class="banner-cat"><img class="banner-cat-img" src="${artUrl('mouse-win')}" alt="" /></div>
          <h2>クリア！</h2>
          <p class="message-sub">${t.name} 突破</p>
          <button class="sheet-btn next-btn" type="button">次へ</button>
          <button class="sheet-link home-btn2" type="button">ホームへ</button>
        </div>
      </div>
    </div>`;
  const q = <T extends HTMLElement>(s: string): T => root.querySelector<T>(s)!;
  const wrap = q('.board-wrap');
  const stage = q('.stage');
  const board = root.querySelector<SVGSVGElement>('.board')!;
  const msgEl = q('.msg');
  const progEl = q('.prog');
  const padBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('.pad-btn'));
  if (!next) q('.next-btn').setAttribute('hidden', '');
  preloadArt();

  // 赤くする もの: 同じ数の かさなり / 1 匹以上 通る 道が 足りない 数（巣・チーズ・部屋）
  const problems = (): Set<number> => {
    const bad = new Set<number>();
    const at = new Map<number, number[]>();
    for (let v = 0; v < n; v++) if (val[v]) (at.get(val[v]!) ?? at.set(val[v]!, []).get(val[v]!)!).push(v);
    for (const l of at.values()) if (l.length > 1) l.forEach((v) => bad.add(v));
    for (let v = 0; v < n; v++) {
      const x = val[v]!;
      if (!x) continue;
      const need = t.kind[v] === 'nest' ? outdeg[v]! : t.kind[v] === 'cheese' ? indeg[v]! : Math.max(indeg[v]!, outdeg[v]!);
      if (x < need) bad.add(v);
    }
    return bad;
  };
  const filled = (): number => val.reduce((a, x) => a + (x ? 1 : 0), 0);

  let cs = 100; // 1 格子点 あたりの 大きさ
  const ctr = (v: number): [number, number] => [(t.x[v]! + 0.5) * cs, (t.y[v]! + 0.5) * cs];
  const draw = (): void => {
    const bad = problems();
    const half = cs * 0.34; // ノードの 半分の 大きさ
    let roads = '';
    let arrows = '';
    t.e.forEach(([a, b]) => {
      const [ax, ay] = ctr(a);
      const [bx, by] = ctr(b);
      const ang = Math.atan2(by - ay, bx - ax);
      const len = Math.hypot(bx - ax, by - ay);
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      // 四角の ふちまで（斜めは 少し 長め）
      const edge = half / Math.max(Math.abs(ux), Math.abs(uy));
      const x1 = ax + ux * edge;
      const y1 = ay + uy * edge;
      const x2 = bx - ux * edge;
      const y2 = by - uy * edge;
      const w = cs * 0.2;
      roads += `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${FLOOR_EDGE}" stroke-width="${f1(w + 4)}" stroke-linecap="butt" /><line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${FLOOR}" stroke-width="${f1(w)}" stroke-linecap="butt" />`;
      if (len > edge * 2) arrows += arrowHead(x2, y2, ang, cs * 0.11, '#c9701f');
    });
    let nodes = '';
    for (let v = 0; v < n; v++) {
      const [x, y] = ctr(v);
      const locked = t.giv[v] !== 0;
      const isBad = bad.has(v);
      const picked = sel === v;
      const k = t.kind[v]!;
      const fill = isBad ? '#ffd4d4' : k === 'room' ? '#ffe2a3' : k === 'nest' ? '#e6d7f5' : '#fff1b8';
      const stroke = isBad ? BAD : picked ? '#7a62c6' : locked ? '#2f7fb5' : '#c58a2b';
      let g = '';
      if (picked) g += `<rect x="${f1(-half - 5)}" y="${f1(-half - 5)}" width="${f1(half * 2 + 10)}" height="${f1(half * 2 + 10)}" rx="${f1(cs * 0.14)}" fill="#9179d1" fill-opacity="0.45" />`;
      g += `<rect x="${f1(-half)}" y="${f1(-half)}" width="${f1(half * 2)}" height="${f1(half * 2)}" rx="${f1(cs * 0.12)}" fill="${fill}" stroke="${stroke}" stroke-width="${picked || isBad ? 3.4 : 2.4}" />`;
      const pict = k === 'nest' ? 'hole' : k === 'cheese' ? 'cheese' : 'mouse';
      g += `<g transform="translate(0 ${f1(-cs * 0.06)})">${pic(pict, cs * 0.46)}</g>`;
      g += `<text y="${f1(-half + cs * 0.11)}" text-anchor="middle" font-size="${f1(cs * 0.1)}" font-weight="700" fill="#7a5a2a">${KIND_NAME[k]}</text>`;
      // 数の ふだ（下）
      const tw = cs * 0.34;
      const th = cs * 0.24;
      const shown = val[v];
      g += `<g transform="translate(0 ${f1(half - th * 0.15)})"><rect x="${f1(-tw / 2)}" y="${f1(-th / 2)}" width="${f1(tw)}" height="${f1(th)}" rx="6" fill="${locked ? '#d4ebfa' : shown ? '#fffdf6' : '#f4e6c4'}" stroke="${isBad ? BAD : locked ? '#2f7fb5' : '#b58a3c'}" stroke-width="${locked || isBad ? 2.4 : 1.6}" /><text y="${f1(cs * 0.075)}" text-anchor="middle" font-size="${f1(cs * 0.22)}" font-weight="800" fill="${isBad ? '#a3141f' : locked ? '#0f3a5c' : shown ? INK : '#6d5442'}">${shown ? shown : '？'}</text></g>`;
      nodes += `<g transform="translate(${f1(x)} ${f1(y)})" data-node="${v}">${g}</g>`;
    }
    board.innerHTML = `${roads}${arrows}${nodes}`;
    // 数字パッド
    const used = new Set(Array.from(val).filter((x) => x));
    padBtns.forEach((b) => {
      const v = Number(b.dataset.v);
      const on = sel >= 0 && val[sel] === v;
      b.classList.toggle('used', used.has(v) && !on);
      b.classList.toggle('free', !used.has(v) && !on && !cleared);
      b.classList.toggle('on', on);
      b.disabled = cleared || (sel >= 0 && t.giv[sel] !== 0);
    });
    progEl.innerHTML = `<img class="stat-cat" alt="" draggable="false" src="${artUrl('mouse')}"><span class="stat-num stat-now">${filled()}</span><span class="stat-slash">/</span><span class="stat-num stat-total">${n}</span>`;
    board.classList.toggle('solved', cleared);
  };
  const layout = (): void => {
    const aw = wrap.clientWidth - 2;
    const ah = wrap.clientHeight - 2;
    const cols2 = Math.max(...t.x) + 1;
    const rows = Math.max(...t.y) + 1;
    cs = Math.max(40, Math.min(130, Math.floor(Math.min(aw / cols2, ah / rows))));
    const W = cs * cols2;
    const H = cs * rows;
    stage.style.width = `${W}px`;
    stage.style.height = `${H}px`;
    board.setAttribute('width', String(W));
    board.setAttribute('height', String(H));
    board.setAttribute('viewBox', `0 0 ${W} ${H}`);
    draw();
  };

  const setMsg = (s: string, note = false): void => {
    msgEl.textContent = s;
    msgEl.classList.toggle('note', note);
  };
  const check = (): void => {
    if (filled() < n) return setMsg('');
    if (problems().size) return setMsg('赤いところを見直そう', true);
    if (trialFeasible(t, val)) return win();
    setMsg('数は入ったけど、道にネズミが流れきらないよ。どこかが違う', true);
  };
  const win = (): void => {
    cleared = true;
    sel = -1;
    setMsg('');
    draw();
    sfx.clear();
    overlayTimer = window.setTimeout(() => {
      if (!disposed) q('.game-message').hidden = false;
    }, 700);
  };
  const press = (v: number): void => {
    if (cleared) return;
    if (sel < 0 || t.giv[sel]) return sfx.nope();
    if (val[sel] === v) {
      val[sel] = 0;
      sfx.erase();
    } else {
      val[sel] = v;
      sfx.drop(v);
    }
    draw();
    check();
  };
  const onClick = (ev: Event): void => {
    const el = ev.target as HTMLElement | SVGElement;
    const nd = (el as Element).closest('[data-node]');
    if (nd && board.contains(nd)) {
      if (cleared) return;
      const v = Number(nd.getAttribute('data-node'));
      sel = sel === v ? -1 : v;
      if (sel >= 0) sfx.pick();
      else sfx.deselect();
      setMsg('');
      draw();
      return;
    }
    const pb = (el as Element).closest<HTMLButtonElement>('.pad-btn');
    if (pb) return press(Number(pb.dataset.v));
    if ((el as Element).closest('.clear-btn')) {
      if (cleared) return;
      if (sel < 0 || t.giv[sel] || !val[sel]) return sfx.nope();
      val[sel] = 0;
      sfx.erase();
      setMsg('');
      draw();
    } else if ((el as Element).closest('.retry-btn')) {
      if (cleared) return;
      for (let v = 0; v < n; v++) val[v] = t.giv[v]!;
      sel = -1;
      sfx.back();
      setMsg('');
      draw();
    } else if ((el as Element).closest('.back-btn') || (el as Element).closest('.home-btn2')) deps.go({ screen: 'home' });
    else if ((el as Element).closest('.settings-btn')) openSettingsSheet();
    else if ((el as Element).closest('.next-btn') && next) deps.go({ screen: 'trial', id: next });
  };
  root.addEventListener('click', onClick);
  const ro = new ResizeObserver(() => layout());
  ro.observe(wrap);
  layout();
  return () => {
    disposed = true;
    window.clearTimeout(overlayTimer);
    ro.disconnect();
    root.removeEventListener('click', onClick);
  };
}
