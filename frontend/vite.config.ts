import { defineConfig } from 'vite';

export default defineConfig({
  base: '/display/',
  build: {
    outDir: '../backend/src/main/resources/static/display',
    emptyOutDir: true,
  },
});
