import './styles/base.css';
import './styles/game.css';
import './styles/menu.css';
import './styles/ads.css';
import { sfx } from './ui/sfx.ts';
import { initAds } from './native/ads.ts';
import { Router } from './ui/router.ts';
import { Progress } from './ui/storage.ts';
import { renderGame } from './ui/screens/game.ts';
import { renderHome } from './ui/screens/home.ts';
import { renderSelect } from './ui/screens/select.ts';
import { renderTrial } from './ui/screens/trial.ts';
import { renderMix } from './ui/screens/mix.ts';
import { isNativeApp } from './native/platform.ts';

const app = document.querySelector<HTMLElement>('#app')!;
const store = new Progress();
const router = new Router();
let cleanup: (() => void) | null = null;
const go = (r: Parameters<Router['go']>[0]): void => router.go(r);

router.onChange((route) => {
  cleanup?.();
  cleanup = null;
  window.scrollTo(0, 0);
  const deps = { store, go };
  if (route.screen === 'home') cleanup = renderHome(app, deps);
  else if (route.screen === 'select') cleanup = renderSelect(app, deps);
  else if (route.screen === 'trial') {
    // お試し版は 開発者メニュー（テスト用）から。アプリ版では 出さない
    if (isNativeApp || import.meta.env.MODE === 'app') router.go({ screen: 'home' });
    else cleanup = renderTrial(app, route.id, deps);
  } else if (route.screen === 'mix') {
    if (isNativeApp || import.meta.env.MODE === 'app') router.go({ screen: 'home' });
    else cleanup = renderMix(app, route.id, deps);
  } else cleanup = renderGame(app, route.levelId, deps);
});
router.start();
// アプリ版だけ: 余白は先に確保し、同意・ATT・バナーは UI が出てから少し待って始める（ブラウザ版は何もしない）。
initAds();

// 画面のボタン（ホーム・設定・メモ・次へ など）に小さな音。数字・もどす・やり直し・ヒント・消すは各自で鳴らす。
document.addEventListener(
  'click',
  (ev) => {
    const b = (ev.target as HTMLElement).closest('.home-btn, .icon-btn, .memo-btn, .sheet-btn, .sheet-link, .switch, .next-btn, .home-btn2, .dev-pill');
    if (b && !(b as HTMLButtonElement).disabled) sfx.tap();
  },
  true,
);
