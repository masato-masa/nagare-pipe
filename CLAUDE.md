# ねずみのながれ（nagare-pipe。旧名 ながれのパイプ）

点と向きのある辺（パイプ）に 1〜m を 1 回ずつ入れ、どの点でも「入る水 ＝ 出る水」にする推理パズル（流量保存・全 100 面・10 ワールド×10 面（ワールドは画面に出さない））。仕様は Vault の `Projects/nagare-pipe/spec.md`、検証は README.md。全アプリ共通の進め方は C:\claude\CLAUDE.md。

- ヘッダー・シート・ホームは shared-ui（`src/styles/shared/`・`src/ui/shared/` は生成物。直接編集しない）。
- 論理は `src/logic.ts`（実装 A: 技の段階化ソルバー = 点ごと → 1回ずつ → 和の組 → 全体 → まとまり → 仮置き、＋深さ優先）、独立の検算は `scripts/brute.ts`（実装 B: 辺を順に全部の数で試す全探索。伝播も技も使わない）。
- 面は `npm run levels`（README の固定コマンド。ワールド×スライスを並列 → combine）。設計図は `scripts/plan.ts`（`PER`=10 面/ワールド）、候補は `scripts/gen.ts`、選び方は `scripts/build-levels.ts` の `combine`（重み）。パラメータを変えたら `npm test`（audit）を必ず流す。
- `npm run levels` のあとは `node scripts/compact-ex.mjs`（入口・出口の向きを盤の外形が最小になるよう選び直す。解は不変）。
- 盤は格子（部屋＝偶数マス、道＝部屋の間の 1 マス、入口・出口＝部屋の隣）。`gen.ts` が格子上の形を作る。辺は 7〜16、部屋は 3〜8（次数 3 以上）。px/py/ex は整数の格子点。
- タッチ判定は純粋関数 `src/ui/touch.ts`、盤の座標は `src/ui/layout.ts`。測定は `scripts/touch-sim.ts`（純粋）と `scripts/touch-audit.mjs`（ブラウザ）。クリアは `scripts/touch-clear.mjs`。dev サーバーで測るときは、測定中に `src/` を編集しない・build/deploy を走らせない。
- BGM はにゃんどくと同じ曲（`src/assets/bgm/main.mp3`）を `src/ui/sfx.ts` が <audio> でループ（BGM_GAIN=0.1、`?mute` で無音、設定シートで入切、キー `nagare:bgm`）。保存キーの接頭辞は `nagare:`（現在 v2。面を作り直したら v を上げて古いキーを `KEY_SAVE_OLD` に足す）。公開は `npm run deploy`（gh-pages）。dev ポートは 5441。
- 絵は nezumi-nukemichi と共通のネズミ・あな・チーズ（`public/art/*.webp`）。`src/ui/art.ts` は並べるだけ。アイコンは `npm run icons`（旧パイプ絵のまま。差し替えは backlog）。
- 「式」「計算」の語は画面に出さない（「入る＝出る」「収支」「和の組」）。
- pwa-polish を流すと manifest の maskable アイコンが重複する。流したあと、purpose の無い maskable の行を消す。
