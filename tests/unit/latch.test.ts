import { describe, expect, it } from 'vitest';
import { GreenLatch, RELEASE_FAST_MS, RELEASE_MS } from '../../src/tuner/latch';

describe('green hold', () => {
  it('enters green only inside the tolerance', () => {
    const l = new GreenLatch();
    expect(l.update(5, 45, 3, 0)).toBe(false);
    expect(l.update(2.5, 45, 3, 20)).toBe(true);
  });
  it('stays green through small wobble around the note', () => {
    const l = new GreenLatch();
    l.update(0, 45, 3, 0);
    for (let t = 20, i = 0; t < 2000; t += 20, i++) expect(l.update(i % 2 ? 7 : -6, 45, 3, t)).toBe(true);
  });
  it('leaves green after staying outside the band long enough', () => {
    const l = new GreenLatch();
    l.update(0, 45, 3, 0);
    expect(l.update(12, 45, 3, 100)).toBe(true); // brief excursion is forgiven
    expect(l.update(12, 45, 3, 100 + RELEASE_MS - 10)).toBe(true);
    expect(l.update(12, 45, 3, 100 + RELEASE_MS)).toBe(false);
  });
  it('a brief excursion then back resets the release timer', () => {
    const l = new GreenLatch();
    l.update(0, 45, 3, 0);
    l.update(12, 45, 3, 100);
    l.update(4, 45, 3, 300);
    expect(l.update(12, 45, 3, 400 + RELEASE_MS - 10)).toBe(true);
  });
  it('leaves quickly on a clear move, but not on a single spike, and drops on a new target', () => {
    const l = new GreenLatch();
    l.update(0, 45, 3, 0);
    expect(l.update(30, 45, 3, 20)).toBe(true); // one spike (pick attack)
    expect(l.update(1, 45, 3, 40)).toBe(true);
    l.update(25, 45, 3, 60);
    expect(l.update(25, 45, 3, 60 + RELEASE_FAST_MS)).toBe(false); // peg turned away
    l.update(0, 45, 3, 400);
    expect(l.update(1, 50, 3, 60)).toBe(true); // new string, inside tolerance: green again
    expect(l.update(5, 52, 3, 80)).toBe(false); // new string, outside tolerance: not green
  });
  it('scales the band with a wider tolerance', () => {
    const l = new GreenLatch();
    l.update(0, 45, 5, 0);
    expect(l.update(9.5, 45, 5, 2000)).toBe(true); // band = 10 cents
  });
});
