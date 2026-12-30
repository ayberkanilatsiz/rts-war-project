import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { target: 'esnext', chunkSizeWarningLimit: 2500 },
  optimizeDeps: { esbuildOptions: { target: 'esnext' } },
  server: { port: 5178 },
});
