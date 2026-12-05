// 絵は nezumi-nukemichi と 共通の ネズミ・あな・チーズ（public/art/*.webp）。ここは 盤の 上に 並べる 文字列を 作る だけ。
export const INK = '#3b2a3c';
export const BAD = '#d12f3a';
export const HINT = '#ff9d2e';
export const STAGE = '#eaf1f8';
export const SOIL = '#d9c3a0';
export const SOIL_EDGE = '#bfa57c';
export const FLOOR = '#fff3d6';
export const FLOOR_EDGE = '#d9b46a';
export const TRAIL = '#ffc94d';
export const LOCK = '#8a5a14';

const BASE = import.meta.env.BASE_URL;
export const artUrl = (name: string): string => `${BASE}art/${name}.webp`;

/** 先に 読みこんでおく（盤を 作り直しても ちらつかない） */
export function preloadArt(): void {
  for (const n of ['hole', 'cheese', 'mouse', 'mouse-rest', 'mouse-win']) new Image().src = artUrl(n);
}

const f = (n: number): string => (Math.round(n * 100) / 100).toString();
/** 中心 (0,0)、一辺 s の 絵 */
export function pic(name: string, s: number, extra = ''): string {
  return `<image href="${artUrl(name)}" x="${f(-s / 2)}" y="${f(-s / 2)}" width="${f(s)}" height="${f(s)}" preserveAspectRatio="xMidYMid meet" ${extra}/>`;
}

/** 道の 向きを 示す 矢じり（先が (x,y)、向き = 角度 ang） */
export function arrowHead(x: number, y: number, ang: number, size: number, color: string): string {
  const a = (ang * 180) / Math.PI;
  return `<path d="M${-size} ${-size * 0.7} L0 0 L${-size} ${size * 0.7} Z" transform="translate(${f(x)} ${f(y)}) rotate(${f(a)})" fill="${color}" stroke="#fff" stroke-width="1.2" stroke-linejoin="round" paint-order="stroke" />`;
}

/** ホームの 絵: あなから ネズミが 出て、道を 走って、チーズへ */
export function heroHtml(): string {
  const u = (n: string): string => artUrl(n);
  return (
    `<div class="hero-art" aria-hidden="true">` +
    `<div class="hero-road"></div>` +
    `<img class="hero-hole" src="${u('hole')}" alt="" />` +
    `<img class="hero-mouse" src="${u('mouse')}" alt="" />` +
    `<img class="hero-cheese" src="${u('cheese')}" alt="" />` +
    `</div>`
  );
}
