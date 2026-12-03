import { defineConfig } from 'vite';

// GitHub Pages のプロジェクトページは /nagare-pipe/ 配下。本番ビルドだけベースパスを付ける。
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/nagare-pipe/' : '/',
}));
