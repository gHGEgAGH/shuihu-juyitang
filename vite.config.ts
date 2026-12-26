import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // 相对路径：同一份构建产物既能部署在域名根目录，也能部署在 GitHub Pages 子路径（/shuihu-juyitang/）下
  base: './',
  plugins: [react()],
});
