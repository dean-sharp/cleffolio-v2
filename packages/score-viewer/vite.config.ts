import { alphaTab } from '@coderline/alphatab-vite';
import { defineConfig } from 'vite';

/** Serves the demo page. The app builds this package with its own config. */
export default defineConfig({
  root: 'demo',
  // The demo imports the fonts it needs, so the plugin has nothing to copy.
  plugins: [alphaTab({ assetOutputDir: false })],
  server: {
    // The end-to-end tests expect this port, so fail rather than move to another.
    port: 5174,
    strictPort: true,
  },
  preview: { port: 5174, strictPort: true },
  // Verovio and alphaTab are this big, and are only loaded when a score needs them.
  build: { chunkSizeWarningLimit: 10_000 },
});
