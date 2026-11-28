import workletUrl from './capture.worklet.ts?worker&url';
import type { WorkerIn, WorkerOut } from '../engine/hz.worker';
import type { RawFrame } from '../engine/pitch';

export interface Session { stop(): void; sampleRate: number }

let worker: Worker | null = null;
/** The worker (and with it the engine and its WASM) is created on the first "Start", never before. */
const getWorker = () => (worker ??= new Worker(new URL('../engine/hz.worker.ts', import.meta.url)));

export class MicError extends Error {
  constructor(readonly kind: 'denied' | 'no-mic' | 'unsupported' | 'engine', message: string) { super(message); }
}

/**
 * Must be called from a user gesture (tap/click): iOS only lets an AudioContext start there.
 * Processing flags are off on purpose: echo cancellation, noise suppression and auto gain all bend pitch and level.
 */
export async function startSession(onFrame: (f: RawFrame) => void, onError: (e: Error) => void): Promise<Session> {
  if (!navigator.mediaDevices?.getUserMedia) throw new MicError('unsupported', 'This browser cannot use the microphone. Open Hz over HTTPS in a current browser.');
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  if (!ctx.audioWorklet) { void ctx.close(); throw new MicError('unsupported', 'This browser has no AudioWorklet. Update it to use Hz.'); }
  const resumed = ctx.resume();

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  } catch (e) {
    void ctx.close();
    const name = (e as DOMException)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new MicError('denied', 'Microphone access was refused. Allow it in the browser settings for this site and try again.');
    throw new MicError('no-mic', 'No microphone was found.');
  }

  const stopAll = () => { stream.getTracks().forEach((t) => t.stop()); void ctx.close(); };
  try {
    await resumed;
    await ctx.audioWorklet.addModule(workletUrl);
    const src = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, 'hz-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    src.connect(node);
    node.connect(ctx.destination); // outputs silence; keeps the node pulled by the graph in every browser

    const w = getWorker();
    const channel = new MessageChannel();
    node.port.postMessage({ port: channel.port1 }, [channel.port1]);

    await new Promise<void>((resolve, reject) => {
      const onMsg = (ev: MessageEvent<WorkerOut>) => {
        const m = ev.data;
        if (m.type === 'ready') resolve();
        else if (m.type === 'frame') onFrame(m.frame);
        else { const err = new MicError('engine', m.message); reject(err); onError(err); }
      };
      w.onmessage = onMsg;
      w.onerror = (e) => { const err = new MicError('engine', e.message || 'The pitch engine crashed.'); reject(err); onError(err); };
      const start: WorkerIn = { type: 'start', sampleRate: ctx.sampleRate, port: channel.port2 };
      w.postMessage(start, [channel.port2]);
    });

    return {
      sampleRate: ctx.sampleRate,
      stop() {
        const stop: WorkerIn = { type: 'stop' };
        w.postMessage(stop);
        w.onmessage = null;
        try { src.disconnect(); node.disconnect(); } catch { /* already gone */ }
        stopAll();
      },
    };
  } catch (e) {
    stopAll();
    throw e instanceof MicError ? e : new MicError('engine', e instanceof Error ? e.message : String(e));
  }
}
