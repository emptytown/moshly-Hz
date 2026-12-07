import { describe, expect, it } from 'vitest';
import type { TunerFrame as RawFrame } from '@emptytown/mcore/tuner';
import { Tracker, quality, qualityWord } from '../../src/tuner/tracker';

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
