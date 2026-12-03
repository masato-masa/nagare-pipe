# ながれのパイプ（nagare-pipe）

点と向きのある辺（パイプ）に 1〜m を 1 回ずつ入れ、どの点でも「入る水 ＝ 出る水」にする推理パズル（流量保存・全 40 面・8 ワールド）。仕様は Vault の `Projects/nagare-pipe/spec.md`、検証は README.md。全アプリ共通の進め方は C:\claude\CLAUDE.md。

- ヘッダー・シート・ホームは shared-ui（`src/styles/shared/`・`src/ui/shared/` は生成物。直接編集しない）。
- 論理は `src/logic.ts`（実装 A: 技の段階化ソルバー = 点ごと → 1回ずつ → 和の組 → 全体 → まとまり → 仮置き、＋深さ優先）、独立の検算は `scripts/brute.ts`（実装 B: 辺を順に全部の数で試す全探索。伝播も技も使わない）。
- 面は `npm run levels`（README の固定コマンド。ワールド×スライスを並列 → combine）。設計図は `scripts/plan.ts`、候補は `scripts/gen.ts`、選び方は `scripts/build-levels.ts` の `combine`（重み）。パラメータを変えたら `npm test`（audit）を必ず流す。
- 辺の数は 6〜14（次数 3 以上が要るので、辺 5 本では点 3 つが作れない）。点は 3〜8 で n ≤ (2m−2)/3。
- タッチ判定は純粋関数 `src/ui/touch.ts`、盤の座標は `src/ui/layout.ts`。測定は `scripts/touch-sim.ts`（純粋）と `scripts/touch-audit.mjs`（ブラウザ）。クリアは `scripts/touch-clear.mjs`。dev サーバーで測るときは、測定中に `src/` を編集しない・build/deploy を走らせない。
- 保存キーの接頭辞は `nagare:`。公開は `npm run deploy`（gh-pages）。dev ポートは 5441。
- 絵は ChatGPT 製の部品シート `assets-src/nagare-parts.png`（git 管理外。元データは game-assets）を `npm run art`（`scripts/slice-art.mjs`）で `public/art/*.webp` に切り出したもの。`src/ui/art.ts` は並べるだけ（ガラスパイプは 3 分割、木のふだは 9 分割）。コードで絵を描き起こさない。アイコンは `npm run icons`。猫・キャラクターは使わない（パイプと水量だけ）。
- 「式」「計算」の語は画面に出さない（「入る＝出る」「収支」「和の組」）。
- pwa-polish を流すと manifest の maskable アイコンが重複する。流したあと、purpose の無い maskable の行を消す。
