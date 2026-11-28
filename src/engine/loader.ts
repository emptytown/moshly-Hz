// The Tonic engine loader, shared with moshly-tonic. Only the pitch worker imports it, and the worker is created on the first "Start".
// The .wasm itself is fetched by the glue code on first use, then served from the browser cache (immutable, hashed name).
import wasmUrl from 'essentia.js/dist/essentia-wasm.web.wasm?url';
import EssentiaWASM from 'essentia.js/dist/essentia-wasm.web.js';
import Essentia from 'essentia.js/dist/essentia.js-core.es.js';
import type { EssentiaLike } from './types';

let ready: Promise<EssentiaLike> | null = null;

export function loadEssentia(): Promise<EssentiaLike> {
  ready ??= (async () => {
    const wasm = await EssentiaWASM({ locateFile: () => wasmUrl, print: () => {}, printErr: () => {} });
    return new Essentia(wasm) as EssentiaLike;
  })();
  return ready;
}
