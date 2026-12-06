import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained index.html: the deploy flow is a file upload, so a build
// that is a single file with no sibling assets is the one that survives it.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { chunkSizeWarningLimit: 2000, assetsInlineLimit: 100000000 },
});
