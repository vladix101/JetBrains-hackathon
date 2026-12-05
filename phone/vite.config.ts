import { defineConfig } from 'vite';

const server = 'http://localhost:8080';

export default defineConfig({
  base: '/play/',
  server: {
    host: true,
    proxy: {
      '/api': server,
      '/display/assets': server,
      '/ws': { target: server, ws: true },
    },
  },
  build: {
    outDir: '../backend/src/main/resources/static/play',
    emptyOutDir: true,
  },
});
