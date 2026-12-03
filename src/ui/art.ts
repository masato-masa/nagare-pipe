// 絵はすべてコード製の SVG（画像ファイルは持たない）。
// パイプ = 灰青の管。水 = 水色（確定した辺に 流れる）。点 = 丸（A〜H）。数字 = 水量（管の まんなかの ふだ）。猫・キャラクターは 使わない。

export const PIPE = '#cdd5e3';
export const PIPE_EDGE = '#9aa7c2';
export const WATER = '#6ec6f0';
export const WATER_DEEP = '#3fa6dc';
export const NODE = '#fdfcf8';
export const NODE_EDGE = '#735056';
export const INK = '#3b2a3c';
export const GOOD = '#e8b73a';
export const BAD = '#d12f3a';
export const HINT = '#ff9d2e';
export const STAGE = '#eaf1f8';

const wrap = (w: number, h: number, body: string, cls = ''): string => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" class="${cls}">${body}</svg>`;

/** 点に 向かう 矢じり（先が (x,y)、向き = 角度 ang） */
export function arrowHead(x: number, y: number, ang: number, size: number, color: string): string {
  const a = (ang * 180) / Math.PI;
  return `<path d="M${-size} ${-size * 0.62} L0 0 L${-size} ${size * 0.62} Z" transform="translate(${x} ${y}) rotate(${a})" fill="${color}" />`;
}

/** ホームの 絵: 3 つの 点を つなぐ パイプに 水が 流れる */
export function heroHtml(): string {
  const body =
    `<rect x="4" y="4" width="192" height="192" rx="34" fill="${STAGE}" />` +
    // 入口 → A
    `<path d="M16 100 L58 100" stroke="${PIPE_EDGE}" stroke-width="15" stroke-linecap="round" />` +
    `<path d="M16 100 L58 100" stroke="${PIPE}" stroke-width="10" stroke-linecap="round" />` +
    `<path d="M16 100 L58 100" class="hero-flow" stroke="${WATER}" stroke-width="7" stroke-linecap="round" stroke-dasharray="9 7" />` +
    // A → B, A → C
    `<path d="M70 92 L128 52 M70 108 L128 148" stroke="${PIPE_EDGE}" stroke-width="15" stroke-linecap="round" />` +
    `<path d="M70 92 L128 52 M70 108 L128 148" stroke="${PIPE}" stroke-width="10" stroke-linecap="round" />` +
    `<path d="M70 92 L128 52 M70 108 L128 148" class="hero-flow" stroke="${WATER}" stroke-width="7" stroke-linecap="round" stroke-dasharray="9 7" />` +
    // B → 出口, C → 出口
    `<path d="M140 52 L186 52 M140 148 L186 148" stroke="${PIPE_EDGE}" stroke-width="15" stroke-linecap="round" />` +
    `<path d="M140 52 L186 52 M140 148 L186 148" stroke="${PIPE}" stroke-width="10" stroke-linecap="round" />` +
    `<path d="M140 52 L186 52 M140 148 L186 148" class="hero-flow" stroke="${WATER}" stroke-width="7" stroke-linecap="round" stroke-dasharray="9 7" />` +
    `<g font-family="inherit" font-weight="800" text-anchor="middle" fill="${INK}">` +
    `<circle cx="64" cy="100" r="17" fill="${NODE}" stroke="${NODE_EDGE}" stroke-width="3.5" /><text x="64" y="107" font-size="19">A</text>` +
    `<circle cx="134" cy="52" r="17" fill="${NODE}" stroke="${NODE_EDGE}" stroke-width="3.5" /><text x="134" y="59" font-size="19">B</text>` +
    `<circle cx="134" cy="148" r="17" fill="${NODE}" stroke="${NODE_EDGE}" stroke-width="3.5" /><text x="134" y="155" font-size="19">C</text>` +
    `<rect x="26" y="86" width="22" height="22" rx="7" fill="#fff" stroke="${WATER_DEEP}" stroke-width="2.5" /><text x="37" y="103" font-size="15">5</text>` +
    `<rect x="92" y="58" width="22" height="22" rx="7" fill="#fff" stroke="${WATER_DEEP}" stroke-width="2.5" transform="translate(-3 -3)" /><text x="100" y="75" font-size="15">2</text>` +
    `<rect x="92" y="118" width="22" height="22" rx="7" fill="#fff" stroke="${WATER_DEEP}" stroke-width="2.5" transform="translate(-3 3)" /><text x="100" y="135" font-size="15">3</text>` +
    `</g>`;
  return wrap(200, 200, body, 'hero-svg');
}

/** アプリアイコン（100×100 の 中身だけ） */
export function iconSvg(): string {
  return (
    `<rect width="100" height="100" fill="#f6f5ef" />` +
    `<rect x="6" y="6" width="88" height="88" rx="22" fill="${STAGE}" />` +
    `<path d="M16 50 L36 50 M44 44 L72 26 M44 56 L72 74 M80 26 L90 26 M80 74 L90 74" stroke="${PIPE_EDGE}" stroke-width="9" stroke-linecap="round" fill="none" />` +
    `<path d="M16 50 L36 50 M44 44 L72 26 M44 56 L72 74 M80 26 L90 26 M80 74 L90 74" stroke="${WATER}" stroke-width="5" stroke-linecap="round" fill="none" />` +
    `<circle cx="40" cy="50" r="11" fill="${NODE}" stroke="${NODE_EDGE}" stroke-width="3" />` +
    `<circle cx="76" cy="26" r="9" fill="${NODE}" stroke="${NODE_EDGE}" stroke-width="3" />` +
    `<circle cx="76" cy="74" r="9" fill="${NODE}" stroke="${NODE_EDGE}" stroke-width="3" />`
  );
}

/** 遊びかたの 小さな 絵 */
export function pieceSvg(kind: 'node' | 'pipe' | 'water' | 'note' | 'hint'): string {
  const base = (b: string): string => wrap(40, 40, b, 'lg-svg');
  if (kind === 'node') return base(`<circle cx="20" cy="20" r="12" fill="${NODE}" stroke="${NODE_EDGE}" stroke-width="3" /><text x="20" y="25.5" text-anchor="middle" font-size="15" font-weight="800" fill="${INK}">A</text>`);
  if (kind === 'pipe') return base(`<path d="M4 20 L36 20" stroke="${PIPE_EDGE}" stroke-width="11" stroke-linecap="round" /><path d="M4 20 L36 20" stroke="${PIPE}" stroke-width="7" stroke-linecap="round" /><path d="M26 13 L33 20 L26 27 Z" fill="${PIPE_EDGE}" />`);
  if (kind === 'water') return base(`<rect x="6" y="11" width="28" height="18" rx="7" fill="#fff" stroke="${WATER_DEEP}" stroke-width="3" /><text x="20" y="25" text-anchor="middle" font-size="15" font-weight="800" fill="${INK}">6</text>`);
  if (kind === 'note') return base(`<rect x="4" y="6" width="32" height="28" rx="7" fill="#fff" stroke="${PIPE_EDGE}" stroke-width="2.5" /><text x="20" y="18" text-anchor="middle" font-size="9" font-weight="700" fill="#8a7b8f">2 3 5</text><text x="20" y="29" text-anchor="middle" font-size="9" font-weight="700" fill="#8a7b8f">7 8</text>`);
  return base(`<circle cx="20" cy="20" r="14" fill="none" stroke="${HINT}" stroke-width="3" stroke-dasharray="5 4" />`);
}

/** あそびかたの 例（点 A に 入口から 5、出口へ 2 と 3） */
export function demoSvg(): string {
  const body =
    `<path d="M6 40 L40 40" stroke="${PIPE_EDGE}" stroke-width="11" stroke-linecap="round" /><path d="M6 40 L40 40" stroke="${WATER}" stroke-width="7" stroke-linecap="round" />` +
    `<path d="M62 32 L104 12 M62 48 L104 68" stroke="${PIPE_EDGE}" stroke-width="11" stroke-linecap="round" /><path d="M62 32 L104 12 M62 48 L104 68" stroke="${WATER}" stroke-width="7" stroke-linecap="round" />` +
    `<g font-weight="800" text-anchor="middle" fill="${INK}" font-size="13">` +
    `<circle cx="52" cy="40" r="13" fill="${NODE}" stroke="${NODE_EDGE}" stroke-width="3" /><text x="52" y="45">A</text>` +
    `<rect x="12" y="29" width="20" height="20" rx="6" fill="#fff" stroke="${WATER_DEEP}" stroke-width="2" /><text x="22" y="44">5</text>` +
    `<rect x="66" y="12" width="20" height="20" rx="6" fill="#fff" stroke="${WATER_DEEP}" stroke-width="2" /><text x="76" y="27">2</text>` +
    `<rect x="66" y="48" width="20" height="20" rx="6" fill="#fff" stroke="${WATER_DEEP}" stroke-width="2" /><text x="76" y="63">3</text>` +
    `</g>`;
  return `<svg class="demo" viewBox="0 0 112 80" aria-label="入る 5 ＝ 出る 2 ＋ 3">${body}</svg><p class="demo-cap">入る 5 ＝ 出る 2 ＋ 3</p>`;
}
