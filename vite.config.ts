import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [preact()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0, // the audio worklet must stay a separate, cacheable file
    sourcemap: false,
    rollupOptions: { output: { entryFileNames: 'assets/hz-[hash].js' } },
    chunkSizeWarningLimit: 700, // the worker chunk carries the engine; the initial bundle has its own budget (scripts/size.mjs)
  },
  // Classic (IIFE) worker: works in every browser Hz supports. MCore (the tuner bridge) is plain TypeScript, no WASM.
  worker: { format: 'iife' },
});
