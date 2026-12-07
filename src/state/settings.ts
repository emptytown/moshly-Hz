import type { ChannelMode } from '../audio/session';
import type { Notation } from '../tuner/notes';
import { CHROMATIC, tuningById } from '../tuner/tunings';
import { SMOOTHING_DEFAULT } from '../tuner/tracker';

export interface Settings {
  a4: number;
  notation: Notation;
  /** ± cents counted as in tune. */
  tolerance: number;
  tuningId: string;
  keepAwake: boolean;
  /** Chosen audio input (microphone, interface, line-in); null = system default. */
  inputId: string | null;
  /** Last known label of that input, shown before permission is granted again. */
  inputLabel: string | null;
  channel: ChannelMode;
  /** Ruler (sliding notes under a needle) or strobe (moving bands, still when in tune). */
  view: 'ruler' | 'strobe';
  /** How calm the reading is: 0 shows every frame (jumpy, fastest), 100 glides (steady, slower). */
  smoothing: number;
}

export const DEFAULTS: Settings = { a4: 440, notation: 'sharp', tolerance: 3, tuningId: CHROMATIC, keepAwake: true, inputId: null, inputLabel: null, channel: 'auto', view: 'ruler', smoothing: SMOOTHING_DEFAULT };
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
    if (!(typeof s.smoothing === 'number' && s.smoothing >= 0 && s.smoothing <= 100)) s.smoothing = DEFAULTS.smoothing;
    if (s.view !== 'ruler' && s.view !== 'strobe') s.view = 'ruler';
    if (!['auto', 0, 1].includes(s.channel as never)) s.channel = 'auto';
    if (typeof s.inputId !== 'string') { s.inputId = null; s.inputLabel = null; }
    if (s.tuningId !== CHROMATIC && !tuningById(s.tuningId)) s.tuningId = CHROMATIC;
    return s;
  } catch { return { ...DEFAULTS }; }
}

export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}
