import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [preact()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0, // the audio worklet must stay a separate, cacheable file
    sourcemap: false,
    chunkSizeWarningLimit: 700, // the worker chunk carries the engine; the initial bundle has its own budget (scripts/size.mjs)
  },
  // Classic (IIFE) worker: kept from the Essentia days (its WASM glue needed importScripts). The Tonic Engine is plain
  // TypeScript and would run in a module worker too; switching is a separate change.
  worker: { format: 'iife' },
});
