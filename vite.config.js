import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained index.html: the deploy flow is a file upload, so a build
// that is a single file with no sibling assets is the one that survives it.
//
// In development the app talks to the live API through this server instead of
// straight at it: the API refuses a browser request from localhost, and a
// proxy makes every call same-origin, which is also how the app is served in
// production (/app on the API's own host).
const API = process.env.FE_API || 'https://new-production-3a97.up.railway.app';

export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { chunkSizeWarningLimit: 2000, assetsInlineLimit: 100000000 },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': { target: API, changeOrigin: true, secure: true },
      '/ws': { target: API, changeOrigin: true, secure: true, ws: true },
    },
  },
});
