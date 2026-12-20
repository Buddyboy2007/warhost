import { defineConfig } from 'vite';

// base './' so the built files load from file:// inside Electron
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500, sourcemap: false },
  test: { environment: 'node', include: ['test/**/*.test.js'] }
});
