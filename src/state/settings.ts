import type { Notation } from '../tuner/notes';
import { CHROMATIC, tuningById } from '../tuner/tunings';

export interface Settings {
  a4: number;
  notation: Notation;
  /** ± cents counted as in tune. */
  tolerance: number;
  tuningId: string;
  keepAwake: boolean;
}

export const DEFAULTS: Settings = { a4: 440, notation: 'sharp', tolerance: 3, tuningId: CHROMATIC, keepAwake: true };
export const A4_MIN = 415, A4_MAX = 466;
const KEY = 'moshly-hz:settings:v1';

/** Settings only (never audio) in localStorage. Private windows or blocked storage fall back to the defaults. */
export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    const s = { ...DEFAULTS, ...raw };
    if (!(s.a4 >= A4_MIN && s.a4 <= A4_MAX)) s.a4 = DEFAULTS.a4;
    if (!['sharp', 'flat', 'solfege'].includes(s.notation)) s.notation = DEFAULTS.notation;
    if (![2, 3, 5].includes(s.tolerance)) s.tolerance = DEFAULTS.tolerance;
    if (s.tuningId !== CHROMATIC && !tuningById(s.tuningId)) s.tuningId = CHROMATIC;
    return s;
  } catch { return { ...DEFAULTS }; }
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}
