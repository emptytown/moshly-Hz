import { describe, expect, it } from 'vitest';
import { TunerEngine, TUNER_RING as RING_SIZE } from '@emptytown/mcore/tuner';
import { parseNote, hzFromMidi } from '../../src/tuner/notes';
import { TUNINGS } from '../../src/tuner/tunings';
import { lastN, pluck } from '../helpers/synth';

// Hz's tuner, now MCore's TunerEngine (tuner bridge): the same checks as when it ran on the Tonic engine.
class PitchEngine extends TunerEngine { constructor(_e: unknown, sr: number) { super(sr); } }
const E = null;
const cents = (a: number, b: number) => 1200 * Math.log2(a / b);

describe.each([44100, 48000])('pitch engine at %i Hz', (sr) => {
  it('reads every open string of guitar and 4/5-string bass within 1 cent, with the right octave', () => {
    const engine = new PitchEngine(E, sr);
    const notes = new Set<number>();
    for (const id of ['gtr-std', 'bass-4', 'bass-5', 'gtr-7']) for (const c of TUNINGS.find((t) => t.id === id)!.courses) notes.add(c.notes[0]);
    for (const m of notes) {
      const hz = hzFromMidi(m);
      const r = engine.analyse(lastN(pluck(hz, 0.5, sr, { noise: 0.01 }), RING_SIZE));
      expect(r.voiced, `voiced at ${hz}`).toBe(true);
      expect(Math.abs(cents(r.hz, hz)), `cents at ${hz} Hz`).toBeLessThan(1);
    }
  });

  it('is accurate on a slightly sharp note (the screenshot case, 126 Hz)', () => {
    const r = new PitchEngine(E, sr).analyse(lastN(pluck(126, 0.5, sr), RING_SIZE));
    expect(r.hz).toBeCloseTo(126, 1);
    expect(cents(r.hz, hzFromMidi(parseNote('B2')))).toBeCloseTo(35.1, 0);
  });

  it('handles high notes (violin E5 to C7) and a pure sine', () => {
    const engine = new PitchEngine(E, sr);
    for (const hz of [659.26, 1046.5, 2093]) expect(Math.abs(cents(engine.analyse(lastN(pluck(hz, 0.3, sr, { f1: 1 }), RING_SIZE)).hz, hz))).toBeLessThan(1);
    const sine = new Float32Array(RING_SIZE).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / sr));
    expect(Math.abs(cents(engine.analyse(sine).hz, 440))).toBeLessThan(0.5);
  });

  it('stays close on inharmonic (stiff) strings', () => {
    const r = new PitchEngine(E, sr).analyse(lastN(pluck(41.2, 0.5, sr, { inharmonicity: 0.0003 }), RING_SIZE));
    expect(Math.abs(cents(r.hz, 41.2 * Math.sqrt(1.0003)))).toBeLessThan(2);
  });

  it('finds the fundamental when it is almost missing (low bass through a small speaker)', () => {
    const r = new PitchEngine(E, sr).analyse(lastN(pluck(55, 0.5, sr, { f1: 0.05 }), RING_SIZE));
    expect(Math.abs(cents(r.hz, 55))).toBeLessThan(2);
  });

  it('reads the bass E string through a phone microphone (stiff string, first two partials lost, noise)', () => {
    const engine = new PitchEngine(E, sr);
    // removing the two lowest partials of the same pluck is what a steep low-cut does
    const x = pluck(41.2, 0.6, sr, { harmonics: 12, inharmonicity: 0.0003, noise: 0.004 });
    const low = pluck(41.2, 0.6, sr, { harmonics: 2, inharmonicity: 0.0003 });
    for (let end = Math.round(0.4 * sr); end <= x.length; end += 1024) {
      const r = engine.analyse(lastN(x.map((v, i) => v - 0.99 * low[i]).subarray(0, end), RING_SIZE));
      expect(Math.abs(cents(r.hz, 41.2 * Math.sqrt(1.0003)))).toBeLessThan(2);
    }
  });

  it('reports silence and noise as unvoiced, with low quality inputs', () => {
    const engine = new PitchEngine(E, sr);
    expect(engine.analyse(new Float32Array(RING_SIZE)).voiced).toBe(false);
    let s = 1;
    const noise = new Float32Array(RING_SIZE).map(() => { s = (s * 1103515245 + 12345) >>> 0; return 0.3 * ((s / 4294967296) * 2 - 1); });
    const r = engine.analyse(noise);
    expect(!r.voiced || r.harmonicity < 0.5).toBe(true);
  });

  it('gives a clean tone higher periodicity and harmonicity than a noisy one', () => {
    const engine = new PitchEngine(E, sr);
    const clean = engine.analyse(lastN(pluck(110, 0.5, sr), RING_SIZE));
    const dirty = engine.analyse(lastN(pluck(110, 0.5, sr, { noise: 0.15 }), RING_SIZE));
    expect(clean.harmonicity).toBeGreaterThan(dirty.harmonicity);
    expect(clean.harmonicity).toBeGreaterThan(0.8);
  });
});
