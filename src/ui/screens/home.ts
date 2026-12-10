import { artUrl } from '../art.ts';
import { ALL_LEVELS } from '../../levels.ts';
import { iconGear, iconHelp } from '../icons.ts';
import { openDevSheet, openHelpSheet, openSettingsSheet } from '../sheets.ts';
import { isNativeApp } from '../../native/platform.ts';
import type { Deps } from '../types.ts';

const stageNo = (id: string): number => ALL_LEVELS.findIndex((l) => l.id === id) + 1;

export function renderHome(root: HTMLElement, deps: Deps): () => void {
  const { store } = deps;
  const draw = (): void => {
    const total = store.total();
    root.innerHTML = `
      <div class="app app-home home-screen">
        <div class="home-top">
          <button class="icon-btn help-btn" type="button" aria-label="遊びかた">${iconHelp()}</button>
          <button class="icon-btn settings-btn" type="button" aria-label="設定">${iconGear()}</button>
        </div>
        <div class="home">
          <div class="home-art"><img class="home-art-img" src="${artUrl('mouse')}" alt="" /></div>
          <h1 class="home-title">ねずみのながれ</h1>
          <div class="home-buttons">
            <button class="home-btn primary resume-btn" type="button">${total > 0 ? `続きから<span class="home-btn-sub">ステージ ${stageNo(store.firstUncleared())}</span>` : '始める'}</button>
            <button class="home-btn select-btn" type="button">ステージを選ぶ</button>
          </div>
        </div>
        ${isNativeApp || import.meta.env.MODE === 'app' ? '' : '<button class="dev-pill" type="button">テスト用</button>'}
      </div>`;
  };
  draw();
  const onClick = (ev: Event): void => {
    const t = ev.target as HTMLElement;
    if (t.closest('.resume-btn')) deps.go({ screen: 'play', levelId: store.firstUncleared() });
    else if (t.closest('.select-btn')) deps.go({ screen: 'select' });
    else if (t.closest('.help-btn')) openHelpSheet();
    else if (t.closest('.settings-btn')) openSettingsSheet();
    else if (t.closest('.dev-pill')) openDevSheet(store, draw, deps.go);
  };
  root.addEventListener('click', onClick);
  return () => root.removeEventListener('click', onClick);
}
