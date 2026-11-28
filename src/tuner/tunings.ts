import { centsBetween, hzFromMidi, parseNote, pitchClass } from './notes';

export type Group = 'Guitar' | 'Bass' | 'Portuguese' | 'Asian' | 'Other';
export const GROUPS: { id: Group; label: string }[] = [
  { id: 'Guitar', label: 'Guitar' }, { id: 'Bass', label: 'Bass' }, { id: 'Portuguese', label: 'Portuguese traditional' },
  { id: 'Asian', label: 'Asian and Middle Eastern' }, { id: 'Other', label: 'Other' },
];

export interface Course {
  /** Course (string) number as players count it: 1 = highest-pitched. */
  number: number;
  /** MIDI notes of the strings in the course: one for a single string, two for a pair (unison or octave). */
  notes: number[];
}

export interface Tuning {
  id: string;
  name: string;
  group: Group;
  /** Lowest-sounding course first, which is also the left-to-right order on screen. */
  courses: Course[];
  /**
   * Traditional instruments: match by note name only, in any octave. Octave pairs, re-entrant courses and the
   * differing octaves given by different sources all then tune correctly.
   */
  octaveFree?: boolean;
  /** Shown under the name in the picker. */
  hint?: string;
}

/** Builds a tuning from notes written low course → high course; a course with an octave pair is "G3/G2". */
function t(id: string, name: string, group: Group, notes: string, opts: Partial<Tuning> = {}): Tuning {
  const list = notes.split(' ');
  return { id, name, group, courses: list.map((c, i) => ({ number: list.length - i, notes: c.split('/').map(parseNote) })), ...opts };
}

export const CHROMATIC = 'chromatic';

export const TUNINGS: Tuning[] = [
  t('gtr-std', 'Guitar 6 · Standard', 'Guitar', 'E2 A2 D3 G3 B3 E4', { hint: 'E A D G B E' }),
  t('gtr-dropd', 'Guitar 6 · Drop D', 'Guitar', 'D2 A2 D3 G3 B3 E4', { hint: 'D A D G B E' }),
  t('gtr-half', 'Guitar 6 · Half step down', 'Guitar', 'Eb2 Ab2 Db3 Gb3 Bb3 Eb4', { hint: 'E♭ A♭ D♭ G♭ B♭ E♭' }),
  t('gtr-full', 'Guitar 6 · Full step down', 'Guitar', 'D2 G2 C3 F3 A3 D4', { hint: 'D G C F A D' }),
  t('gtr-dropc', 'Guitar 6 · Drop C', 'Guitar', 'C2 G2 C3 F3 A3 D4', { hint: 'C G C F A D' }),
  t('gtr-dadgad', 'Guitar 6 · DADGAD', 'Guitar', 'D2 A2 D3 G3 A3 D4', { hint: 'D A D G A D' }),
  t('gtr-openg', 'Guitar 6 · Open G', 'Guitar', 'D2 G2 D3 G3 B3 D4', { hint: 'D G D G B D' }),
  t('gtr-opend', 'Guitar 6 · Open D', 'Guitar', 'D2 A2 D3 F#3 A3 D4', { hint: 'D A D F♯ A D' }),
  t('gtr-7', 'Guitar 7 · Standard', 'Guitar', 'B1 E2 A2 D3 G3 B3 E4', { hint: 'B E A D G B E' }),
  t('bass-4', 'Bass 4 · Standard', 'Bass', 'E1 A1 D2 G2', { hint: 'E A D G' }),
  t('bass-4-dropd', 'Bass 4 · Drop D', 'Bass', 'D1 A1 D2 G2', { hint: 'D A D G' }),
  t('bass-4-half', 'Bass 4 · Half step down', 'Bass', 'Eb1 Ab1 Db2 Gb2', { hint: 'E♭ A♭ D♭ G♭' }),
  t('bass-5', 'Bass 5 · Standard', 'Bass', 'B0 E1 A1 D2 G2', { hint: 'B E A D G' }),
  t('bass-5-high', 'Bass 5 · High C', 'Bass', 'E1 A1 D2 G2 C3', { hint: 'E A D G C' }),
  t('bass-6', 'Bass 6 · Standard', 'Bass', 'B0 E1 A1 D2 G2 C3', { hint: 'B E A D G C' }),
  t('gp-lisboa', 'Guitarra portuguesa · Lisboa', 'Portuguese', 'D4/D3 A3/A2 B3/B2 E4 A4 B4', { octaveFree: true, hint: 'Ré Lá Si Mi Lá Si' }),
  t('gp-coimbra', 'Guitarra portuguesa · Coimbra', 'Portuguese', 'C4/C3 G3/G2 A3/A2 D4 G4 A4', { octaveFree: true, hint: 'Dó Sol Lá Ré Sol Lá' }),
  t('braguesa-nova', 'Viola braguesa · Moda nova (Dó)', 'Portuguese', 'C4/C3 G4/G3 A4/A3 D4 G4', { octaveFree: true, hint: 'Dó Sol Lá Ré Sol' }),
  t('braguesa-re', 'Viola braguesa · em Ré', 'Portuguese', 'D4/D3 A4/A3 B4/B3 E4 A4', { octaveFree: true, hint: 'Ré Lá Si Mi Lá' }),
  t('braguesa-velha', 'Viola braguesa · Moda velha', 'Portuguese', 'D4/D3 G4/G3 B4/B3 F#4 A4', { octaveFree: true, hint: 'Ré Sol Si Fá♯ Lá' }),
  t('amarantina', 'Viola amarantina', 'Portuguese', 'D3/D2 A3/A2 B3/B2 E4 A4', { octaveFree: true, hint: 'Ré Lá Si Mi Lá' }),
  t('amarantina-velha', 'Viola amarantina · Moda velha', 'Portuguese', 'D3/D2 G3/G2 B3/B2 F#3 A3', { octaveFree: true, hint: 'Ré Sol Si Fá♯ Lá' }),
  t('campanica', 'Viola campaniça · Dó', 'Portuguese', 'C3/C2 F3/F2 C3 E3 G3', { octaveFree: true, hint: 'Dó Fá Dó Mi Sol' }),
  t('campanica-re', 'Viola campaniça · Ré', 'Portuguese', 'A2/A1 D3/D2 A2 C#3 E3', { octaveFree: true, hint: 'Lá Ré Lá Dó♯ Mi' }),
  t('viola-terra', 'Viola da terra (Açores)', 'Portuguese', 'C3/C2 G3/G2 C4 E4 A4', { octaveFree: true, hint: 'Dó Sol Dó Mi Lá' }),
  t('cavaquinho', 'Cavaquinho', 'Portuguese', 'D4 G4 B4 D5', { octaveFree: true, hint: 'Ré Sol Si Ré' }),
  t('bandolim', 'Bandolim', 'Portuguese', 'G3 D4 A4 E5', { hint: 'Sol Ré Lá Mi' }),
  // Sitar: course 1 is the baaj (Ma) string; then jora Sa, Pa, kharaj Sa, and the chikari Pa, Sa, high Sa. Sympathetic strings depend on the raga and are not listed.
  t('sitar-cs', 'Sitar · Sa = C♯', 'Asian', 'C#5 C#4 G#3 C#2 G#2 C#3 F#3', { octaveFree: true, hint: 'Ma Sa Pa Sa · chikari Pa Sa Sa' }),
  t('sitar-d', 'Sitar · Sa = D', 'Asian', 'D5 D4 A3 D2 A2 D3 G3', { octaveFree: true, hint: 'Ma Sa Pa Sa · chikari Pa Sa Sa' }),
  t('shamisen-hon', 'Shamisen · Honchōshi (C)', 'Asian', 'C3 F3 C4', { octaveFree: true, hint: '1 · 4 · 8 — base pitch follows the singer' }),
  t('shamisen-ni', 'Shamisen · Ni-agari (C)', 'Asian', 'C3 G3 C4', { octaveFree: true, hint: '1 · 5 · 8' }),
  t('shamisen-san', 'Shamisen · San-sagari (C)', 'Asian', 'C3 F3 Bb3', { octaveFree: true, hint: '1 · 4 · ♭7' }),
  t('sanshin', 'Sanshin · Honchōshi (C)', 'Asian', 'C3 F3 C4', { octaveFree: true, hint: 'Okinawa · 1 · 4 · 8' }),
  t('erhu', 'Erhu', 'Asian', 'D4 A4', { hint: 'D A' }),
  t('pipa', 'Pipa', 'Asian', 'A2 D3 E3 A3', { hint: 'A D E A' }),
  t('guzheng', 'Guzheng · D pentatonic', 'Asian', 'D3 E3 F#3 A3 B3', { octaveFree: true, hint: 'D E F♯ A B on all 21 strings' }),
  t('koto', 'Koto · Hirajōshi (D)', 'Asian', 'D3 G3 A3 Bb3 Eb4', { octaveFree: true, hint: 'D G A B♭ E♭ on all 13 strings' }),
  t('oud', 'Oud · Arabic', 'Asian', 'C2 F2 A2 D3 G3 C4', { hint: 'C F A D G C' }),
  t('ukulele', 'Ukulele', 'Other', 'G4 C4 E4 A4', { hint: 'G C E A (re-entrant)' }),
  t('violin', 'Violin', 'Other', 'G3 D4 A4 E5', { hint: 'G D A E' }),
  t('viola', 'Viola', 'Other', 'C3 G3 D4 A4', { hint: 'C G D A' }),
  t('cello', 'Cello', 'Other', 'C2 G2 D3 A3', { hint: 'C G D A' }),
  t('banjo', 'Banjo 5 · Open G', 'Other', 'G4 D3 G3 B3 D4', { hint: 'g D G B D' }),
];

export const tuningById = (id: string): Tuning | undefined => TUNINGS.find((x) => x.id === id);

export interface StringTarget {
  course: Course;
  /** The exact MIDI note aimed at (for octave-free tunings, the course's note moved to the octave being played). */
  midi: number;
  cents: number;
}

/** The course (and note in it) nearest to the played pitch. `lockedNumber` forces a course. */
export function nearestString(hz: number, tuning: Tuning, a4 = 440, lockedNumber?: number | null): StringTarget {
  const played = 69 + 12 * Math.log2(hz / a4);
  let best: StringTarget | null = null;
  for (const course of tuning.courses) {
    if (lockedNumber != null && course.number !== lockedNumber) continue;
    for (const n of course.notes) {
      const midi = tuning.octaveFree ? n + 12 * Math.round((played - n) / 12) : n;
      const cents = centsBetween(hz, hzFromMidi(midi, a4));
      if (!best || Math.abs(cents) < Math.abs(best.cents)) best = { course, midi, cents };
    }
  }
  return best!;
}

/** All courses that share the target's note (octave-free tunings often repeat a note, e.g. Sol on courses 1 and 4). */
export const coursesWithNote = (tuning: Tuning, midi: number): number[] =>
  tuning.courses.filter((c) => c.notes.some((n) => (tuning.octaveFree ? pitchClass(n) === pitchClass(midi) : n === midi))).map((c) => c.number);
