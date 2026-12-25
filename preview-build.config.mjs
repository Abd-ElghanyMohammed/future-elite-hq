import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  root: '/workspace/weapon-hold',
  base: './',
  plugins: [react()],
  build: {
    outDir: '/tmp/pv',
    emptyOutDir: true,
    chunkSizeWarningLimit: 8000,
    minify: false,
    rollupOptions: { input: '/workspace/weapon-hold/tools/preview/duel-preview.html' },
  },
});
