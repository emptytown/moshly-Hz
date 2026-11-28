// Runs on the audio thread. Picks one channel (or the louder one) of the input and sends mono blocks of 1024 samples
// straight to the pitch worker through a MessagePort, so audio never passes through the main thread.
// Nothing is recorded or stored.
//
// Channel modes: 'auto' follows the channel carrying the signal (an instrument on input 2 of an interface, input 1 empty),
// with hysteresis so it does not flip; 0 or 1 force input 1 or 2.
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor(options?: { processorOptions?: unknown }); }
declare function registerProcessor(name: string, ctor: new (options?: { processorOptions?: unknown }) => AudioWorkletProcessor): void;

export type ChannelMode = 'auto' | 0 | 1;
const BLOCK = 1024;

class HzCapture extends AudioWorkletProcessor {
  private buf = new Float32Array(BLOCK);
  private n = 0;
  private out: MessagePort | null = null;
  private mode: ChannelMode;
  private pick = 0;
  private energy = [0, 0];
  private reported = -1;

  constructor(options?: { processorOptions?: unknown }) {
    super(options);
    this.mode = ((options?.processorOptions as { channel?: ChannelMode })?.channel) ?? 'auto';
    this.port.onmessage = (e: MessageEvent<{ port?: MessagePort; channel?: ChannelMode }>) => {
      if (e.data.port) this.out = e.data.port;
      if (e.data.channel !== undefined) this.mode = e.data.channel;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const chans = inputs[0];
    if (!chans || !chans.length || !this.out) return true;
    // Tell the page how many channels really carry audio, once per change (a mono mic arrives as 1).
    const live = chans.length > 1 && chans[1].some((x) => x !== 0) ? 2 : 1;
    if (live > this.reported) { this.reported = live; this.port.postMessage({ channels: live }); }

    if (this.mode === 'auto') {
      for (let c = 0; c < Math.min(2, chans.length); c++) {
        let e = 0; const ch = chans[c];
        for (let i = 0; i < ch.length; i++) e += ch[i] * ch[i];
        this.energy[c] = this.energy[c] * 0.97 + e * 0.03;
      }
      const other = 1 - this.pick;
      if (chans.length > other && this.energy[other] > 2 * this.energy[this.pick] + 1e-9) this.pick = other;
    } else this.pick = this.mode;

    const ch = chans[Math.min(this.pick, chans.length - 1)];
    for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === BLOCK) {
        this.out.postMessage(this.buf, [this.buf.buffer]);
        this.buf = new Float32Array(BLOCK);
        this.n = 0;
      }
    }
    return true;
  }
}

registerProcessor('hz-capture', HzCapture);
