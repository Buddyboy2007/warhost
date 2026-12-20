import { defineConfig } from 'vite';

// base './' so the built files load from file:// inside Electron
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
  // baked model data (src/assets/models), imported ?inline so it loads from file:// too
  assetsInclude: ['**/*.bin'],
  build: { target: 'es2022', chunkSizeWarningLimit: 2500, sourcemap: false },
  test: { environment: 'node', include: ['test/**/*.test.js'] }
});
