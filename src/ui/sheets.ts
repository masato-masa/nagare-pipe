// 遊びかた・設定・開発者メニュー。素の DOM で、開くときに作って body に足し、閉じるときに外す。
import { isBgmOn, isOn, setBgmOn, setOn } from './sfx.ts';
import { isPrivacyOptionsRequired, openPrivacyOptions } from '../native/ads.ts';
import { TRIALS } from '../trial.ts';
import { MIXES } from '../mix.ts';
import type { Route } from './router.ts';
import type { Progress } from './storage.ts';

function openSheet(body: string, wire?: (root: HTMLElement, close: () => void) => void): void {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="sheet">${body}</div>`;
  document.body.appendChild(overlay);
  const close = (): void => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t === overlay || t.closest('.sheet-close')) close();
  });
  wire?.(overlay, close);
}

const HELP_RULES = [
  '道にネズミの数を入れます。矢印の向きにネズミが走ります。',
  'どの部屋でも、入ってくる数の合計と出ていく数の合計は同じです。',
  '数は 1 から道の数まで、1 回ずつ使います。',
  '最初から入っている数（青いふだ）がヒントです。',
];
const HELP_CONTROLS = [
  '入れ方は 2 通りです。①道のふだをタップして選び、下の数字をタップします。②下の数字を先に選び、入れたい道を続けてタップします（数字をもう一度タップすると選びなおせます）。',
  '数字が入っている道に同じ数字をもう一度入れると、消えます。',
  'メモを押すと、数字ボタンで候補を小さく書けます。',
];

export function openHelpSheet(_wi = 0): void {
  openSheet(
    `<h2 class="sheet-title">遊びかた</h2>
     <ul class="help-list">${HELP_RULES.map((r) => `<li>${r}</li>`).join('')}</ul>
     <h3 class="sheet-subtitle">操作</h3>
     <ul class="help-list">${HELP_CONTROLS.map((r) => `<li>${r}</li>`).join('')}</ul>
     <button class="sheet-btn sheet-close" type="button">とじる</button>`,
  );
}

export function openSettingsSheet(): void {
  openSheet(
    `<h2 class="sheet-title">設定</h2>
     <div class="sheet-row static">
       <span>効果音</span>
       <button class="switch mute-toggle" type="button" role="switch" aria-checked="${isOn()}" aria-label="効果音の入切"></button>
     </div>
     <div class="sheet-row static">
       <span>BGM</span>
       <button class="switch bgm-toggle" type="button" role="switch" aria-checked="${isBgmOn()}" aria-label="BGMの入切"></button>
     </div>
     ${isPrivacyOptionsRequired() ? '<button class="sheet-link privacy-options" type="button">広告とプライバシーの設定</button>' : ''}
     <button class="sheet-btn sheet-close" type="button">とじる</button>`,
    (root) => {
      root.querySelector('.privacy-options')?.addEventListener('click', () => void openPrivacyOptions());
      const t = root.querySelector<HTMLButtonElement>('.mute-toggle')!;
      t.addEventListener('click', () => {
        const next = !isOn();
        setOn(next);
        t.setAttribute('aria-checked', String(next));
      });
      const b = root.querySelector<HTMLButtonElement>('.bgm-toggle')!;
      b.addEventListener('click', () => {
        const next = !isBgmOn();
        setBgmOn(next);
        b.setAttribute('aria-checked', String(next));
      });
    },
  );
}

export const TRIAL_NOTE =
  'お試し版：巣・部屋・チーズに 1 から順に、1 回ずつ数を入れます。巣の数は出ていくネズミ、チーズの数は入るネズミ、部屋の数は通るネズミ。どの道にも 1 匹以上 通り、部屋は 入る数 ＝ 出る数 です。青いふだがヒント。';

export const MIX_NOTE =
  'お試し版 2：？に 1 から順に、1 回ずつ数を入れます。道の数はそこを通るネズミ、巣の数は出ていく・チーズの数は入る・部屋の数は通るネズミ。部屋は 入る ＝ 出る。数の無い道にも 1 匹以上 通ります（何匹かは自由）。青いふだがヒント。';

export function openDevSheet(store: Progress, refresh: () => void, go?: (r: Route) => void): void {
  openSheet(
    `<h2 class="sheet-title">テストツール</h2>
     <p class="dev-note">本番では使わない、動作確認用のボタンです。</p>
     <button class="sheet-row unlock-all" type="button">全ステージ開放</button>
     ${go ? '<button class="sheet-row trial-open" type="button">お試し版</button>' : ''}
     <button class="sheet-row danger clear-all" type="button">記録を全部消す</button>
     <p class="dev-status"></p>
     <button class="sheet-link sheet-close" type="button">とじる</button>`,
    (root, close) => {
      const status = root.querySelector<HTMLElement>('.dev-status')!;
      root.querySelector('.trial-open')?.addEventListener('click', () => {
        close();
        openSheet(
          `<h2 class="sheet-title">お試し版</h2>
           <p class="dev-note">${TRIAL_NOTE}</p>
           ${TRIALS.map((t) => `<button class="sheet-row trial-go" type="button" data-id="${t.id}">${t.name}（${t.kind.length} ノード）</button>`).join('')}
           <p class="dev-note">お試し版 2（道の数とノードの数を混ぜた版）</p>
           ${MIXES.map((t) => `<button class="sheet-row mix-go" type="button" data-id="${t.id}">${t.name}（ノード ${t.kind.length}・道 ${t.e.length}）</button>`).join('')}
           <button class="sheet-link sheet-close" type="button">とじる</button>`,
          (r2, close2) => {
            r2.querySelectorAll<HTMLElement>('.mix-go').forEach((b) =>
              b.addEventListener('click', () => {
                close2();
                go?.({ screen: 'mix', id: b.dataset.id! });
              }),
            );
            r2.querySelectorAll<HTMLElement>('.trial-go').forEach((b) =>
              b.addEventListener('click', () => {
                close2();
                go?.({ screen: 'trial', id: b.dataset.id! });
              }),
            );
          },
        );
      });
      root.querySelector('.unlock-all')!.addEventListener('click', () => {
        store.unlockAll();
        status.textContent = '全ステージを開放しました。';
        refresh();
      });
      root.querySelector('.clear-all')!.addEventListener('click', () => {
        if (!window.confirm('記録を全部消しますか？')) return;
        store.clear();
        status.textContent = '記録を消しました。';
        refresh();
      });
    },
  );
}
