import { describe, expect, it } from 'vitest';
import { centsBetween, fmtCents, fmtHz, hzFromMidi, midiFromHz, noteLabel, octaveOf, parseNote } from '../../src/tuner/notes';
import { TUNINGS, coursesWithNote, nearestString, tuningById } from '../../src/tuner/tunings';

describe('notes', () => {
  it('maps A4 and its reference', () => {
    expect(midiFromHz(440)).toBe(69);
    expect(hzFromMidi(69, 432)).toBe(432);
    expect(midiFromHz(432, 432)).toBe(69);
  });
  it('names notes with the predicted octave', () => {
    expect(noteLabel(parseNote('E2'))).toBe('E2');
    expect(noteLabel(parseNote('B0'))).toBe('B0');
    expect(noteLabel(61, 'flat')).toBe('D♭4');
    expect(noteLabel(69, 'solfege')).toBe('Lá4');
    expect(octaveOf(midiFromHz(30.87))).toBe(0);
    expect(octaveOf(midiFromHz(261.63))).toBe(4);
  });
  it('rounds the octave with the note, not the raw pitch (B3 at +45 cents is still octave 3)', () => {
    expect(octaveOf(parseNote('B3') + 0.45)).toBe(3);
    expect(octaveOf(parseNote('B3') + 0.55)).toBe(4); // closer to C4 now
  });
  it('measures cents', () => {
    expect(centsBetween(126, hzFromMidi(parseNote('B2')))).toBeCloseTo(35.1, 1);
    expect(fmtCents(-4.4)).toBe('−4');
    expect(fmtCents(38)).toBe('+38');
    expect(fmtHz(41.2034)).toBe('41.20');
    expect(fmtHz(440.04)).toBe('440.0');
  });
});

describe('tunings', () => {
  it('has valid, uniquely identified tunings with courses numbered from 1 = highest', () => {
    const ids = new Set(TUNINGS.map((t) => t.id));
    expect(ids.size).toBe(TUNINGS.length);
    for (const t of TUNINGS) {
      expect(t.courses.at(-1)!.number).toBe(1);
      expect(t.courses[0].number).toBe(t.courses.length);
    }
  });
  it('covers guitar, bass 4/5, Portuguese and Asian instruments', () => {
    for (const id of ['gtr-std', 'bass-4', 'bass-5', 'braguesa-nova', 'campanica', 'gp-lisboa', 'cavaquinho', 'sitar-cs', 'shamisen-hon', 'erhu', 'pipa', 'oud']) expect(tuningById(id)).toBeTruthy();
    expect(tuningById('bass-5')!.courses[0].notes[0]).toBe(parseNote('B0'));
  });
  it('finds the nearest guitar string', () => {
    const g = tuningById('gtr-std')!;
    const r = nearestString(hzFromMidi(parseNote('A2')) * 2 ** (-20 / 1200), g);
    expect(r.course.number).toBe(5);
    expect(r.cents).toBeCloseTo(-20, 5);
    expect(nearestString(330, g).course.number).toBe(1);
  });
  it('a locked string measures against that string only', () => {
    const g = tuningById('gtr-std')!;
    const r = nearestString(100, g, 440, 6);
    expect(r.course.number).toBe(6);
    expect(r.cents).toBeCloseTo(335, 0);
  });
  it('octave-free tunings match the note in any octave and list every course with it', () => {
    const b = tuningById('braguesa-nova')!; // Dó Sol Lá Ré Sol
    const g2 = hzFromMidi(parseNote('G2')) * 2 ** (5 / 1200);
    const r = nearestString(g2, b);
    expect(r.midi).toBe(parseNote('G2'));
    expect(r.cents).toBeCloseTo(5, 5);
    expect(coursesWithNote(b, r.midi).sort()).toEqual([1, 4]);
  });
  it('respects the reference pitch', () => {
    const g = tuningById('gtr-std')!;
    expect(nearestString(432 / 4, g, 432).cents).toBeCloseTo(0, 6); // A2 at A4 = 432
  });
});
