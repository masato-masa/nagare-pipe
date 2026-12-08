// お試し版 2: 道に 数（本編型）と ノードに 数（お試し版 1 型）を 1 つの 面で 混ぜた 版。
// 通常の 100 面・保存データ・ステージ選択には 混ぜない（保存もしない）。盤は 本編と 同じ マス目（ノード = 偶数マス、道 = あいだの 1 マス）。
import { artUrl, arrowHead, pic, preloadArt, BAD, FLOOR, FLOOR_EDGE, INK, TRAIL } from '../art.ts';
import { iconBack, iconGear, iconReset } from '../icons.ts';
import { MIX_NOTE, openSettingsSheet } from '../sheets.ts';
import { sfx } from '../sfx.ts';
import { getMix, mixFeasible, nextMixId, slotCount } from '../../mix.ts';
import type { Deps } from '../types.ts';

const SVGNS = 'http://www.w3.org/2000/svg';
const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();

export function renderMix(root: HTMLElement, id: string, deps: Deps): () => void {
  const def = getMix(id);
  if (!def) {
    deps.go({ screen: 'home' });
    return () => {};
  }
  const t = def;
  const n = t.kind.length;
  const m = t.e.length;
  const k = slotCount(t);
  const next = nextMixId(t.id);
  // ます: 's' + 番号。ノードは 0..n-1、道は n..n+m-1
  const vals = Int8Array.from([...t.gn, ...t.ge]);
  const given = [...t.gn, ...t.ge];
  const isSlot = [...t.ns, ...t.es];
  let sel = -1;
  let cleared = false;
  let disposed = false;
  let overlayTimer = 0;
  const cols = k <= 8 ? k : Math.ceil(k / 2);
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
      <p class="trial-note">${MIX_NOTE}</p>
      <div class="board-wrap"><div class="stage"><svg class="board" xmlns="${SVGNS}" role="img" aria-label="盤。？のふだをタップして選び、下の数字を入れる"></svg></div></div>
      <p class="msg" aria-live="polite"></p>
      <div class="pad" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr))" role="group" aria-label="数字">
        ${Array.from({ length: k }, (_, i) => `<button class="pad-btn" type="button" data-v="${i + 1}">${i + 1}</button>`).join('')}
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

  // 赤くする もの: 同じ数の かさなり / 道が 足りない ノードの 数 / 数の入った 道で 収支が 合わない 部屋（道が 全部 数つきの とき）
  const problems = (): Set<number> => {
    const bad = new Set<number>();
    const at = new Map<number, number[]>();
    vals.forEach((x, s) => {
      if (x) (at.get(x) ?? at.set(x, []).get(x)!).push(s);
    });
    for (const l of at.values()) if (l.length > 1) l.forEach((s) => bad.add(s));
    for (let v = 0; v < n; v++) {
      const x = vals[v]!;
      if (!t.ns[v] || !x) continue;
      const need = t.kind[v] === 'nest' ? outdeg[v]! : t.kind[v] === 'cheese' ? indeg[v]! : Math.max(indeg[v]!, outdeg[v]!);
      if (x < need) bad.add(v);
    }
    // 道が 全部 数つきで 埋まった ノード
    for (let v = 0; v < n; v++) {
      const ins = t.e.flatMap(([, b], i) => (b === v ? [i] : []));
      const outs = t.e.flatMap(([a], i) => (a === v ? [i] : []));
      const sum = (l: number[]): number | null => (l.every((i) => t.es[i] && vals[n + i]) ? l.reduce((a, i) => a + vals[n + i]!, 0) : null);
      const si = sum(ins);
      const so = sum(outs);
      const T = t.ns[v] && vals[v] ? vals[v]! : null;
      const wrong =
        (t.kind[v] === 'room' && si !== null && so !== null && si !== so) ||
        (T !== null && t.kind[v] !== 'nest' && si !== null && si !== T) ||
        (T !== null && t.kind[v] !== 'cheese' && so !== null && so !== T);
      if (wrong) {
        if (t.ns[v]) bad.add(v);
        for (const i of [...ins, ...outs]) if (t.es[i]) bad.add(n + i);
      }
    }
    return bad;
  };
  const filled = (): number => vals.reduce((a, x, s) => a + (isSlot[s] && x ? 1 : 0), 0);

  let cs = 60;
  const ctr = (v: number): [number, number] => [(2 * t.x[v]! + 0.5) * cs, (2 * t.y[v]! + 0.5) * cs];
  const tag = (x: number, y: number, s: number, bad: Set<number>, w: number, h: number, fs: number): string => {
    const locked = given[s] !== 0;
    const shown = vals[s];
    const isBad = bad.has(s);
    const picked = sel === s;
    const ring = isBad ? BAD : picked ? '#7a62c6' : locked ? '#2f7fb5' : '#b58a3c';
    const sw = picked || isBad ? 3 : locked ? 2.2 : 1.4;
    const fill = locked ? '#d4ebfa' : shown ? '#fffdf6' : '#f4e6c4';
    const ink = isBad ? '#a3141f' : locked ? '#0f3a5c' : shown ? INK : '#6d5442';
    return `<g transform="translate(${f1(x)} ${f1(y)})">${picked ? `<rect x="${f1(-w / 2 - 4)}" y="${f1(-h / 2 - 4)}" width="${f1(w + 8)}" height="${f1(h + 8)}" rx="7" fill="#9179d1" fill-opacity="0.45" />` : ''}<rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="5" fill="${fill}" stroke="${ring}" stroke-width="${sw}" /><text y="${f1(fs * 0.34)}" text-anchor="middle" font-size="${f1(fs)}" font-weight="800" fill="${ink}">${shown ? shown : '？'}</text></g>`;
  };
  const draw = (): void => {
    const bad = problems();
    const bh = cs * 0.62;
    const tw = Math.max(22, cs * 0.54);
    const th = Math.max(20, cs * 0.44);
    const fs = Math.max(14, Math.min(20, cs * 0.3));
    let roads = '';
    let arrows = '';
    let tags = '';
    let hits = '';
    t.e.forEach(([a, b], i) => {
      const [ax, ay] = ctr(a);
      const [bx, by] = ctr(b);
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      const ang = Math.atan2(by - ay, bx - ax);
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      const tf = `translate(${f1(mx)} ${f1(my)}) rotate(${f1((ang * 180) / Math.PI)})`;
      const s = n + i;
      const flow = cleared || (t.es[i] && vals[s]);
      roads += `<g transform="${tf}"><rect x="${f1(-cs / 2 - 0.5)}" y="${f1(-bh / 2)}" width="${f1(cs + 1)}" height="${f1(bh)}" fill="${FLOOR}" /><path d="M${f1(-cs / 2 - 0.5)} ${f1(-bh / 2)} H${f1(cs / 2 + 0.5)} M${f1(-cs / 2 - 0.5)} ${f1(bh / 2)} H${f1(cs / 2 + 0.5)}" stroke="${FLOOR_EDGE}" stroke-width="2" />${flow ? `<rect x="${f1(-cs / 2 - 0.5)}" y="${f1(-bh * 0.3)}" width="${f1(cs + 1)}" height="${f1(bh * 0.6)}" fill="${TRAIL}" fill-opacity="0.85" />` : ''}</g>`;
      arrows += arrowHead(mx + ux * cs * 0.47, my + uy * cs * 0.47, ang, cs * 0.17, flow ? '#b2400f' : '#c9701f');
      if (t.es[i]) {
        tags += tag(mx, my, s, bad, tw, th, fs);
        hits += `<rect x="${f1(mx - cs / 2)}" y="${f1(my - cs / 2)}" width="${f1(cs)}" height="${f1(cs)}" fill="transparent" data-slot="${s}" />`;
      }
    });
    let nodes = '';
    for (let v = 0; v < n; v++) {
      const [x, y] = ctr(v);
      const kd = t.kind[v]!;
      const isBad = bad.has(v);
      const picked = sel === v;
      const stroke = isBad ? BAD : picked ? '#7a62c6' : kd === 'room' ? '#c58a2b' : FLOOR_EDGE;
      const fill = isBad ? '#ffd4d4' : kd === 'room' ? '#ffe2a3' : FLOOR;
      let g = `<rect x="${f1(-cs * 0.47)}" y="${f1(-cs * 0.47)}" width="${f1(cs * 0.94)}" height="${f1(cs * 0.94)}" rx="${f1(cs * 0.18)}" fill="${fill}" stroke="${stroke}" stroke-width="${picked || isBad ? 3 : 2.2}" />`;
      const p = kd === 'nest' ? 'hole' : kd === 'cheese' ? 'cheese' : cleared ? 'mouse-win' : 'mouse';
      if (t.ns[v]) {
        g += `<g transform="translate(0 ${f1(-cs * 0.15)})">${pic(p, cs * 0.58)}</g>`;
        nodes += `<g transform="translate(${f1(x)} ${f1(y)})">${g}</g>`;
        tags += tag(x, y + cs * 0.24, v, bad, tw * 0.92, th * 0.84, fs * 0.92);
        hits += `<rect x="${f1(x - cs / 2)}" y="${f1(y - cs / 2)}" width="${f1(cs)}" height="${f1(cs)}" fill="transparent" data-slot="${v}" />`;
      } else {
        g += `<g transform="translate(0 ${f1(cs * 0.03)})">${pic(p, cs * 0.8)}</g>`;
        nodes += `<g transform="translate(${f1(x)} ${f1(y)})">${g}</g>`;
      }
    }
    board.innerHTML = `${roads}${arrows}${nodes}${tags}${hits}`;
    const used = new Set(Array.from(vals).filter((x) => x));
    padBtns.forEach((b) => {
      const v = Number(b.dataset.v);
      const on = sel >= 0 && vals[sel] === v;
      b.classList.toggle('used', used.has(v) && !on);
      b.classList.toggle('free', !used.has(v) && !on && !cleared);
      b.classList.toggle('on', on);
      b.disabled = cleared || (sel >= 0 && given[sel] !== 0);
    });
    progEl.innerHTML = `<img class="stat-cat" alt="" draggable="false" src="${artUrl('mouse')}"><span class="stat-num stat-now">${filled()}</span><span class="stat-slash">/</span><span class="stat-num stat-total">${k}</span>`;
    board.classList.toggle('solved', cleared);
  };
  const layout = (): void => {
    const aw = wrap.clientWidth - 2;
    const ah = wrap.clientHeight - 2;
    const c2 = 2 * Math.max(...t.x) + 1;
    const r2 = 2 * Math.max(...t.y) + 1;
    cs = Math.max(24, Math.min(80, Math.floor(Math.min(aw / c2, ah / r2))));
    const W = cs * c2;
    const H = cs * r2;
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
    if (filled() < k) return setMsg('');
    if (problems().size) return setMsg('赤いところを見直そう', true);
    if (mixFeasible(t, vals.slice(0, n), vals.slice(n))) return win();
    setMsg('数は入ったけど、ネズミが流れきらないよ。どこかが違う', true);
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
    if (sel < 0 || given[sel]) return sfx.nope();
    if (vals[sel] === v) {
      vals[sel] = 0;
      sfx.erase();
    } else {
      vals[sel] = v;
      sfx.drop(v);
    }
    draw();
    check();
  };
  const onClick = (ev: Event): void => {
    const el = ev.target as Element;
    const sl = el.closest('[data-slot]');
    if (sl && board.contains(sl)) {
      if (cleared) return;
      const s = Number(sl.getAttribute('data-slot'));
      sel = sel === s ? -1 : s;
      if (sel >= 0) sfx.pick();
      else sfx.deselect();
      setMsg('');
      draw();
      return;
    }
    const pb = el.closest<HTMLButtonElement>('.pad-btn');
    if (pb) return press(Number(pb.dataset.v));
    if (el.closest('.clear-btn')) {
      if (cleared) return;
      if (sel < 0 || given[sel] || !vals[sel]) return sfx.nope();
      vals[sel] = 0;
      sfx.erase();
      setMsg('');
      draw();
    } else if (el.closest('.retry-btn')) {
      if (cleared) return;
      given.forEach((g, s) => (vals[s] = g));
      sel = -1;
      sfx.back();
      setMsg('');
      draw();
    } else if (el.closest('.back-btn') || el.closest('.home-btn2')) deps.go({ screen: 'home' });
    else if (el.closest('.settings-btn')) openSettingsSheet();
    else if (el.closest('.next-btn') && next) deps.go({ screen: 'mix', id: next });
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
