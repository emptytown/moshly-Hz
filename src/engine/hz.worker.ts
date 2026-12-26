import { TunerEngine, TUNER_RING, type TunerFrame } from '@emptytown/mcore/tuner';

export type WorkerIn = { type: 'start'; sampleRate: number; port: MessagePort } | { type: 'stop' };
export type WorkerOut = { type: 'ready' } | { type: 'frame'; frame: TunerFrame } | { type: 'error'; message: string };

const post = (m: WorkerOut) => (self as unknown as Worker).postMessage(m);
const ring = new Float32Array(TUNER_RING);
let engine: TunerEngine | null = null;
let port: MessagePort | null = null;
let queued = false;

/** Audio arrives in small blocks from the AudioWorklet. Blocks are appended to the ring; analysis runs once per batch, so a slow phone skips frames instead of falling behind. */
function onAudio(ev: MessageEvent<Float32Array>) {
  const chunk = ev.data;
  ring.copyWithin(0, chunk.length);
  ring.set(chunk, TUNER_RING - chunk.length);
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    if (!engine) return;
    try { post({ type: 'frame', frame: engine.analyse(ring) }); }
    catch (e) { post({ type: 'error', message: e instanceof Error ? e.message : String(e) }); }
  }, 0);
}

self.onmessage = (ev: MessageEvent<WorkerIn>) => {
  const m = ev.data;
  if (m.type === 'stop') { port?.close(); port = null; return; }
  try {
    port?.close();
    ring.fill(0);
    engine = new TunerEngine(m.sampleRate); // MCore's tuner bridge: plain TypeScript, nothing to load
    port = m.port;
    port.onmessage = onAudio;
    post({ type: 'ready' });
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
