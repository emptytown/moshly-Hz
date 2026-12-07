import { describe, expect, it } from 'vitest';
import type { TunerFrame as RawFrame } from '@emptytown/mcore/tuner';
import { Tracker, quality, qualityWord, smoothingParams } from '../../src/tuner/tracker';

const f = (hz: number, over: Partial<RawFrame> = {}): RawFrame => ({ voiced: true, hz, periodicity: 0.95, harmonicity: 0.9, level: 0.8, clipped: false, ...over });
const silent: RawFrame = { voiced: false, hz: 0, periodicity: 0, harmonicity: 0, level: 0, clipped: false };

describe('tracker', () => {
  it('takes the median and ignores a single outlier', () => {
    const t = new Tracker();
    for (const hz of [110, 110.1, 109.9, 110]) t.push(f(hz), 0);
    const r = t.push(f(220), 10)!; // one octave glitch
    expect(r.hz).toBeCloseTo(110, 0);
  });
  it('follows a real new note after a few agreeing frames', () => {
    const t = new Tracker();
    for (let i = 0; i < 5; i++) t.push(f(110), i);
    t.push(f(146.8), 10); t.push(f(146.8), 11);
    expect(t.push(f(146.8), 12)!.hz).toBeCloseTo(146.8, 1);
  });
  it('shows nothing until the first frames agree, then follows small peg turns at once', () => {
    const t = new Tracker();
    expect(t.push(f(107), 0)).toBeNull(); // attack transient
    expect(t.push(f(110), 1)).toBeNull();
    t.push(f(110), 2);
    expect(t.push(f(110), 3)!.hz).toBeCloseTo(110, 1);
    for (let i = 0; i < 6; i++) t.push(f(110.3), 4 + i);
    expect(t.push(f(110.3), 20)!.hz).toBeCloseTo(110.3, 1);
  });
  it('holds the last note briefly, then clears', () => {
    const t = new Tracker();
    for (let i = 0; i < 3; i++) t.push(f(82.41), i);
    expect(t.push(silent, 500)!.held).toBe(true);
    expect(t.push(silent, 3000)).toBeNull();
  });
  it('scores source quality from 0 to 100', () => {
    expect(quality(f(110), 0)).toBeGreaterThanOrEqual(90);
    expect(quality(f(110, { periodicity: 0.4, harmonicity: 0.3, level: 0.1 }), 10)).toBeLessThan(45);
    expect(quality(f(110, { clipped: true }), 0)).toBeLessThan(quality(f(110), 0));
    expect(qualityWord(80)).toBe('Clean');
    expect(qualityWord(50)).toBe('Usable');
    expect(qualityWord(10)).toBe('Weak');
  });
});

describe('smoothing', () => {
  // A string with +-6 cent wobble around 110 Hz, one frame every 20 ms.
  const wobble = (t: Tracker, n: number) => {
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const r = t.push(f(110 * 2 ** ((6 * Math.sin(i * 1.3)) / 1200)), i * 20);
      if (r) out.push(1200 * Math.log2(r.hz / 110));
    }
    return out.slice(10);
  };
  const range = (a: number[]) => Math.max(...a) - Math.min(...a);

  it('50 is the tuned default (median 5, 3 agreeing frames, no glide)', () => {
    expect(smoothingParams(50)).toEqual({ median: 5, confirm: 3, glideMs: 0 });
    expect(smoothingParams(0)).toEqual({ median: 1, confirm: 1, glideMs: 0 });
    expect(smoothingParams(100).glideMs).toBe(400);
  });
  it('raw shows every frame, smooth calms the wobble', () => {
    const raw = range(wobble(new Tracker(440, 0), 80));
    const def = range(wobble(new Tracker(440, 50), 80));
    const calm = range(wobble(new Tracker(440, 100), 80));
    expect(raw).toBeGreaterThan(10);
    expect(def).toBeLessThan(raw);
    expect(calm).toBeLessThan(def / 2);
  });
  it('raw shows the first frame at once', () => {
    expect(new Tracker(440, 0).push(f(110), 0)!.hz).toBeCloseTo(110, 1);
  });
  it('a new note is shown without gliding, even when smoothest', () => {
    const t = new Tracker(440, 100);
    for (let i = 0; i < 10; i++) t.push(f(110), i * 20);
    let r = null;
    for (let i = 0; i < 10 && !(r && Math.abs(r.hz - 146.83) < 0.1); i++) r = t.push(f(146.83), 200 + i * 20);
    expect(r!.hz).toBeCloseTo(146.83, 1);
  });
  it('can change while a note is held', () => {
    const t = new Tracker(440, 50);
    for (let i = 0; i < 5; i++) t.push(f(110), i * 20);
    t.smoothing = 0;
    expect(t.push(f(110.5), 120)!.hz).toBeCloseTo(110.5, 1);
  });
});
