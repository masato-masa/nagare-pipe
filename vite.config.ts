import { defineConfig } from 'vite';

// GitHub Pages のプロジェクトページは /nagare-pipe/ 配下。本番ビルドだけベースパスを付ける。
// `vite build --mode app` は iPhone アプリ（Capacitor）用: base を相対にして dist-app/ に出す。
export default defineConfig(({ command, mode }) => {
  const app = mode === 'app';
  return {
    base: app ? './' : command === 'build' ? '/nagare-pipe/' : '/',
    build: { outDir: app ? 'dist-app' : 'dist' },
  };
});
