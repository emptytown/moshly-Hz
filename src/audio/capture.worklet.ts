// Runs on the audio thread. Collects mono blocks of 1024 samples and sends them straight to the pitch worker
// through a MessagePort, so audio never passes through the main thread. Nothing is recorded or stored.
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor(); }
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

const BLOCK = 1024;

class HzCapture extends AudioWorkletProcessor {
  private buf = new Float32Array(BLOCK);
  private n = 0;
  private out: MessagePort | null = null;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<{ port: MessagePort }>) => { this.out = e.data.port; };
  }

  process(inputs: Float32Array[][]): boolean {
    const ch = inputs[0]?.[0];
    if (!ch || !this.out) return true;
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
