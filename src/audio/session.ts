import workletUrl from './capture.worklet.ts?worker&url';
import type { WorkerIn, WorkerOut } from '../engine/hz.worker';
import type { TunerFrame as RawFrame } from '@emptytown/mcore/tuner';
import { t } from '../lib/lang';

/** 'auto' follows the channel with the signal; 0 / 1 force input 1 / 2 (instrument on one input of an interface). */
export type ChannelMode = 'auto' | 0 | 1;

export interface SessionOptions {
  /** A device from listInputs(); null = the system default input. */
  deviceId: string | null;
  channel: ChannelMode;
  /** Called with 1 or 2 once the input shows how many channels carry audio. */
  onChannels?: (n: number) => void;
}

export interface Session {
  stop(): void;
  setChannel(mode: ChannelMode): void;
  sampleRate: number;
  /** The device actually opened (the requested one, or the default when it was not found). */
  deviceId: string | null;
  label: string;
  /** True when the requested device was missing and the default input was used instead. */
  fellBack: boolean;
}

export interface InputDevice { deviceId: string; label: string; kind: 'line' | 'mic' }

const MIC = /microphone|\bmic\b|built-?in|headset|airpods|webcam|camera/i;
const LINE = /line|interface|usb audio|scarlett|focusrite|clarett|irig|audient|motu|presonus|behringer|umc|steinberg|apollo|universal audio|rme|babyface|tascam|zoom|roland|boss|katana|line 6|helix|digitech|ssl|arturia|minifuse|volt|hi-?z|instrument|guitar|bass|in(?:put)? ?\d/i;

/** Audio inputs (microphones, interfaces, line-ins). Labels are only filled in once microphone access was granted. */
export async function listInputs(): Promise<InputDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const all = await navigator.mediaDevices.enumerateDevices();
  return all
    .filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications')
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || t('Input {n}', { n: i + 1 }), kind: !MIC.test(d.label) && LINE.test(d.label) ? 'line' as const : 'mic' as const }));
}

let worker: Worker | null = null;
/** The worker (and with it the engine) is created on the first "Start", never before. */
const getWorker = () => (worker ??= new Worker(new URL('../engine/hz.worker.ts', import.meta.url)));

export class MicError extends Error {
  constructor(readonly kind: 'denied' | 'no-mic' | 'unsupported' | 'engine', message: string) { super(message); }
}

/**
 * Must be called from a user gesture (tap/click): iOS only lets an AudioContext start there.
 * Processing flags are off on purpose: echo cancellation, noise suppression and auto gain all bend pitch and level.
 */
export async function startSession(onFrame: (f: RawFrame) => void, onError: (e: Error) => void, opts: SessionOptions = { deviceId: null, channel: 'auto' }): Promise<Session> {
  if (!navigator.mediaDevices?.getUserMedia) throw new MicError('unsupported', t('This browser cannot use the microphone. Open Hz over HTTPS in a current browser.'));
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  if (!ctx.audioWorklet) { void ctx.close(); throw new MicError('unsupported', t('This browser has no AudioWorklet. Update it to use Hz.')); }
  const resumed = ctx.resume();

  // channelCount ideal 2: interfaces deliver both inputs, phones and laptops still give their single mic.
  const base: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } };
  let stream: MediaStream;
  let fellBack = false;
  try {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: opts.deviceId ? { ...base, deviceId: { exact: opts.deviceId } } : base });
    } catch (e) {
      const name = (e as DOMException)?.name;
      if (!opts.deviceId || (name !== 'OverconstrainedError' && name !== 'NotFoundError' && name !== 'NotReadableError')) throw e;
      fellBack = true; // the chosen interface was unplugged or is busy: use the default input
      stream = await navigator.mediaDevices.getUserMedia({ audio: base });
    }
  } catch (e) {
    void ctx.close();
    const name = (e as DOMException)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new MicError('denied', t('Microphone access was refused. Allow it in the browser settings for this site and try again.'));
    if (name === 'NotReadableError') throw new MicError('no-mic', t('The input is busy in another app. Close it there and try again.'));
    throw new MicError('no-mic', t('No microphone or audio input was found.'));
  }
  const track = stream.getAudioTracks()[0];
  const settings = track?.getSettings?.() ?? {};

  const stopAll = () => { stream.getTracks().forEach((x) => x.stop()); void ctx.close(); };
  try {
    await resumed;
    await ctx.audioWorklet.addModule(workletUrl);
    const src = ctx.createMediaStreamSource(stream);
    // 'discrete' + explicit 2 channels: the node sees input 1 and input 2 as they are, never down-mixed.
    const node = new AudioWorkletNode(ctx, 'hz-capture', {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
      channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'discrete',
      // A forced input belongs to the interface it was chosen on: a fallback or mono input has nothing on input 2.
      processorOptions: { channel: fellBack || settings.channelCount === 1 ? 'auto' : opts.channel },
    });
    node.port.onmessage = (e: MessageEvent<{ channels?: number }>) => { if (e.data.channels) opts.onChannels?.(e.data.channels); };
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
      w.onerror = (e) => { const err = new MicError('engine', e.message || t('The pitch engine crashed.')); reject(err); onError(err); };
      const start: WorkerIn = { type: 'start', sampleRate: ctx.sampleRate, port: channel.port2 };
      w.postMessage(start, [channel.port2]);
    });

    // An unplugged interface ends the track: report it so the page can fall back to another input.
    track?.addEventListener('ended', () => onError(new MicError('no-mic', t('The audio input was disconnected.'))));

    return {
      sampleRate: ctx.sampleRate,
      deviceId: (settings.deviceId as string | undefined) ?? null,
      label: track?.label || t('Default input'),
      fellBack,
      setChannel(mode: ChannelMode) { node.port.postMessage({ channel: mode }); },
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
