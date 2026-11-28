import './tonic/document-shim'; // must stay the first import
import { loadEssentia } from './tonic/loader';
import { PitchEngine, RING_SIZE, type RawFrame } from './tonic/pitch';

export type WorkerIn = { type: 'start'; sampleRate: number; port: MessagePort } | { type: 'stop' };
export type WorkerOut = { type: 'ready' } | { type: 'frame'; frame: RawFrame } | { type: 'error'; message: string };

const post = (m: WorkerOut) => (self as unknown as Worker).postMessage(m);
const ring = new Float32Array(RING_SIZE);
let engine: PitchEngine | null = null;
let port: MessagePort | null = null;
let queued = false;

/** Audio arrives in small blocks from the AudioWorklet. Blocks are appended to the ring; analysis runs once per batch, so a slow phone skips frames instead of falling behind. */
function onAudio(ev: MessageEvent<Float32Array>) {
  const chunk = ev.data;
  ring.copyWithin(0, chunk.length);
  ring.set(chunk, RING_SIZE - chunk.length);
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    if (!engine) return;
    try { post({ type: 'frame', frame: engine.analyse(ring) }); }
    catch (e) { post({ type: 'error', message: e instanceof Error ? e.message : String(e) }); }
  }, 0);
}

self.onmessage = async (ev: MessageEvent<WorkerIn>) => {
  const m = ev.data;
  if (m.type === 'stop') { port?.close(); port = null; return; }
  try {
    const E = await loadEssentia();
    port?.close();
    ring.fill(0);
    engine = new PitchEngine(E, m.sampleRate);
    port = m.port;
    port.onmessage = onAudio;
    post({ type: 'ready' });
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
