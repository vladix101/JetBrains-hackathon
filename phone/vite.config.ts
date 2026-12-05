import { defineConfig } from 'vite';

export default defineConfig({
  base: '/play/',
  build: {
    outDir: '../backend/src/main/resources/static/play',
    emptyOutDir: true,
  },
});
