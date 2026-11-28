/** Note maths. Pure, no audio, unit-tested. Octaves use scientific pitch notation: A4 = MIDI 69, middle C = C4. */

export type Notation = 'sharp' | 'flat' | 'solfege';

const LETTERS: Record<Notation, [string, string][]> = {
  sharp: [['C', ''], ['C', '♯'], ['D', ''], ['D', '♯'], ['E', ''], ['F', ''], ['F', '♯'], ['G', ''], ['G', '♯'], ['A', ''], ['A', '♯'], ['B', '']],
  flat: [['C', ''], ['D', '♭'], ['D', ''], ['E', '♭'], ['E', ''], ['F', ''], ['G', '♭'], ['G', ''], ['A', '♭'], ['A', ''], ['B', '♭'], ['B', '']],
  solfege: [['Dó', ''], ['Dó', '♯'], ['Ré', ''], ['Ré', '♯'], ['Mi', ''], ['Fá', ''], ['Fá', '♯'], ['Sol', ''], ['Sol', '♯'], ['Lá', ''], ['Lá', '♯'], ['Si', '']],
};

export const midiFromHz = (hz: number, a4 = 440): number => 69 + 12 * Math.log2(hz / a4);
export const hzFromMidi = (midi: number, a4 = 440): number => a4 * 2 ** ((midi - 69) / 12);
export const centsBetween = (hz: number, targetHz: number): number => 1200 * Math.log2(hz / targetHz);
export const pitchClass = (midi: number): number => ((Math.round(midi) % 12) + 12) % 12;
export const octaveOf = (midi: number): number => Math.floor(Math.round(midi) / 12) - 1;

export interface NoteParts { name: string; accidental: string; octave: number }

export function noteParts(midi: number, notation: Notation = 'sharp'): NoteParts {
  const [name, accidental] = LETTERS[notation][pitchClass(midi)];
  return { name, accidental, octave: octaveOf(midi) };
}

export const noteLabel = (midi: number, notation: Notation = 'sharp', withOctave = true): string => {
  const p = noteParts(midi, notation);
  return `${p.name}${p.accidental}${withOctave ? p.octave : ''}`;
};

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "E2", "F#3", "Bb1", "C♯4" → MIDI number. */
export function parseNote(s: string): number {
  const m = /^([A-G])([#♯b♭]?)(-?\d)$/.exec(s.trim());
  if (!m) throw new Error(`Bad note ${s}`);
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  return (Number(m[3]) + 1) * 12 + PC[m[1]] + acc;
}

/** Signed cents with a plus sign, rounded: "+38", "−4", "0". */
export function fmtCents(c: number): string {
  const r = Math.round(c);
  return r > 0 ? `+${r}` : r < 0 ? `−${-r}` : '0';
}

/** Two decimals under 100 Hz (bass strings need them), one above. */
export const fmtHz = (hz: number): string => (hz < 100 ? hz.toFixed(2) : hz.toFixed(1));
