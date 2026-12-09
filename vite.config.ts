import { defineConfig } from 'vite';

// base: './' supaya build bisa dibuka dari subfolder (itch.io, GitHub Pages).
export default defineConfig({
  base: './',
  server: { host: true, port: 5173 },
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
  },
});
