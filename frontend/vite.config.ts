import { defineConfig } from 'vite';

const server = 'http://localhost:8080';

export default defineConfig({
  base: '/display/',
  server: {
    host: true,
    port: 5174,
    proxy: {
      '/api': server,
      '/ws': { target: server, ws: true },
    },
  },
  build: {
    outDir: '../backend/src/main/resources/static/display',
    emptyOutDir: true,
  },
});
