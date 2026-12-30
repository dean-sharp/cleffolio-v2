import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Where the API serves it from.
  build: { outDir: '../api/public', emptyOutDir: true },
  server: {
    // The end-to-end tests expect this port, so fail rather than move to another.
    port: 5173,
    strictPort: true,
    // The address in apps/api/src/dev.ts.
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
});
