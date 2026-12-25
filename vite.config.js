import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { buildMetaPlugin } from './tools/build-meta.mjs';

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
  /* The build writes config.json and version.json beside the bundle: the
   * dashboard is served by a static host, so the API host has to be in the
   * build, and the version file has to name the build that made it. */
  plugins: [react(), buildMetaPlugin()],
  build: {
    outDir: 'app/static/frontend',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    assetsInlineLimit: 4096,
    /* three.js and React are the same bytes in every build, so they go in
     * their own content-hashed files: a new build changes the app chunk and
     * leaves the vendor files alone, and those are cached forever. Without
     * this a single chunk carries both and every build invalidates all of it. */
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('three')) return 'vendor-three';
          if (id.includes('react') || id.includes('scheduler')) return 'vendor-react';
          if (id.includes('agora')) return 'vendor-agora';
          return 'vendor';
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      // Looking at the greeter in the preview harness without the app behind it:
      // the answer store answers on its own port, so its two paths go straight
      // there. Production goes through the app's own /api/greeter proxy.
      '/api/greeter': {
        target: process.env.GREETER_SERVICE || 'http://127.0.0.1:8099',
        changeOrigin: true,
        rewrite: (path) => path.replace('/api/greeter/audio/', '/audio/').replace('/api/greeter/ask', '/ask'),
      },
      '/api': { target: API, changeOrigin: true },
      '/ws': { target: API, changeOrigin: true, ws: true },
    },
  },
});
