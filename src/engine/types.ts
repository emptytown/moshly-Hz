/** The slice of the essentia.js API (the Tonic engine) that Hz uses. Injected so the same code runs in the worker and in Node tests. */
export interface EssentiaLike {
  version: string;
  arrayToVector(a: Float32Array): any;
  vectorToArray(v: any): Float32Array;
  Windowing(frame: any, normalized?: boolean, size?: number, type?: string): any;
  Spectrum(frame: any, size?: number): any;
  PitchYinFFT(spectrum: any, frameSize?: number, interpolate?: boolean, maxFrequency?: number, minFrequency?: number, sampleRate?: number, tolerance?: number): any;
}
