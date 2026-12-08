export type Route =
  | { screen: 'home' }
  | { screen: 'select' }
  | { screen: 'play'; levelId: string }
  | { screen: 'trial'; id: string } // お試し版（ノードに数字を置く版。開発者メニューから）
  | { screen: 'mix'; id: string }; // お試し版 2（道の数とノードの数を混ぜた版。開発者メニューから）

export function routeToHash(r: Route): string {
  switch (r.screen) {
    case 'home':
      return '#/';
    case 'select':
      return '#/select';
    case 'play':
      return `#/play/${r.levelId}`;
    case 'trial':
      return `#/trial/${r.id}`;
    case 'mix':
      return `#/mix/${r.id}`;
  }
}

export function hashToRoute(hash: string): Route {
  const h = hash.replace(/^#/, '');
  if (h === '/select') return { screen: 'select' };
  const m = /^\/play\/([\w-]+)$/.exec(h);
  if (m) return { screen: 'play', levelId: m[1]! };
  const t = /^\/trial\/(T\d+)$/.exec(h);
  if (t) return { screen: 'trial', id: t[1]! };
  const x = /^\/mix\/(M\d+)$/.exec(h);
  if (x) return { screen: 'mix', id: x[1]! };
  return { screen: 'home' };
}

/** location.hash を使った画面遷移。ブラウザの戻るがそのまま効く。 */
export class Router {
  private handler = (): void => this.emit();
  private listeners: ((r: Route) => void)[] = [];

  get current(): Route {
    return hashToRoute(window.location.hash);
  }

  onChange(cb: (r: Route) => void): void {
    this.listeners.push(cb);
  }

  private emit(): void {
    const r = this.current;
    for (const cb of this.listeners) cb(r);
  }

  start(): void {
    window.addEventListener('hashchange', this.handler);
    this.emit();
  }

  go(r: Route): void {
    const next = routeToHash(r);
    if (window.location.hash === next) this.emit();
    else window.location.hash = next;
  }

  stop(): void {
    window.removeEventListener('hashchange', this.handler);
  }
}
