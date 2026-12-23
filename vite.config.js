import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The front end builds into the folder the API serves, so this repository
// produces the whole app: `npm run build` writes one self-contained
// app/static/frontend/index.html, which app/main.py mounts at /app/. One file
// means no asset routing and no second deployment.
//
// In development the dev server proxies the API instead of the app calling it
// across origins, which is also how it is served in production.
const API = process.env.FE_API || 'http://127.0.0.1:8000';

export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  build: {
    outDir: 'app/static/frontend',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    assetsInlineLimit: 100000000,
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': { target: API, changeOrigin: true },
      '/ws': { target: API, changeOrigin: true, ws: true },
    },
  },
});
