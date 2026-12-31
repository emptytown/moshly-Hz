import type { TunerFrame as RawFrame } from '@emptytown/mcore/tuner';
import { t } from '../lib/lang';
import { midiFromHz } from './notes';

export interface Reading {
  hz: number;
  /** Continuous MIDI pitch (A4 = 69 at the reference). */
  midi: number;
  /** Source quality, 0..100. */
  quality: number;
  /** True while the last note is being held on screen after the sound stopped. */
  held: boolean;
  clipped: boolean;
}

const HOLD_MS = 1600;
const STEP_CENTS = 12; // a change larger than this needs a few frames of agreement before the display follows

/** The user's smoothing, 0 (raw: every frame shown) to 100 (calm). 50 is the tuned default. */
export const SMOOTHING_DEFAULT = 50;

/**
 * What a smoothing value means. Up to 50 it only widens the median and the frames a new note must agree on
 * (50 = median of 5, 3 frames). Above 50 an exponential glide is added on top, up to 400 ms at 100.
 */
export function smoothingParams(smoothing: number) {
  const s = Math.max(0, Math.min(100, smoothing)) / 100;
  return {
    median: 1 + Math.round(s * 8),
    confirm: 1 + Math.round(s * 4),
    glideMs: s <= 0.5 ? 0 : (s - 0.5) * 2 * 400,
  };
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

/**
 * Turns raw engine frames into a steady reading: median of the last frames, outlier and octave-jump rejection,
 * a short hold when the note dies, and the source-quality score.
 */
export class Tracker {
  private hist: number[] = []; // cents from A4
  private pending: number[] = [];
  private last: Reading | null = null;
  private lastVoiced = -Infinity;
  private shown: number | null = null; // displayed cents, after the glide
  private p = smoothingParams(SMOOTHING_DEFAULT);

  constructor(public a4 = 440, smoothing = SMOOTHING_DEFAULT) { this.smoothing = smoothing; }

  /** Changes take effect on the next frame; the current note is kept. */
  set smoothing(v: number) { this.p = smoothingParams(v); }

  reset() { this.hist = []; this.pending = []; this.last = null; this.lastVoiced = -Infinity; this.shown = null; }

  push(f: RawFrame, now: number): Reading | null {
    if (!f.voiced) {
      if (this.last && now - this.lastVoiced < HOLD_MS) return { ...this.last, held: true };
      this.hist = []; this.pending = []; this.last = null; this.shown = null;
      return null;
    }
    const c = 1200 * Math.log2(f.hz / this.a4);
    const ref = this.hist.length ? median(this.hist) : null;
    if (ref === null || Math.abs(c - ref) > STEP_CENTS) {
      // First sound, a new note or a glitch (pick attack, a knock): follow only once a few frames agree with each other.
      if (this.pending.length && Math.abs(c - median(this.pending)) > STEP_CENTS) this.pending = [];
      this.pending.push(c);
      if (this.pending.length < this.p.confirm) return this.last ? { ...this.last, held: false } : null;
      this.hist = this.pending.slice(-this.p.median);
      this.pending = [];
      this.shown = null; // a new note is shown at once, never glided into
    } else {
      // Small moves (turning a peg) are followed at once, through the median.
      this.pending = [];
      this.hist.push(c);
      while (this.hist.length > this.p.median) this.hist.shift();
    }

    const target = median(this.hist);
    const dt = Math.max(0, now - this.lastVoiced);
    const cents = this.shown === null || this.p.glideMs === 0 ? target : this.shown + (target - this.shown) * (1 - Math.exp(-dt / this.p.glideMs));
    this.shown = cents;
    const hz = this.a4 * 2 ** (cents / 1200);
    this.lastVoiced = now;
    this.last = { hz, midi: midiFromHz(hz, this.a4), quality: quality(f, spread(this.hist)), held: false, clipped: f.clipped };
    return this.last;
  }
}

/** Largest deviation, in cents, of the recent frames from their median. */
function spread(h: number[]): number {
  if (h.length < 2) return 6;
  const m = median(h);
  return Math.max(...h.map((x) => Math.abs(x - m)));
}

/**
 * Source quality ("% of input viability"): how much the reading can be trusted.
 * 35 % periodicity, 30 % harmonicity, 20 % stability, 15 % level; clipping costs 15 points.
 */
export function quality(f: RawFrame, spreadCents: number): number {
  const stability = Math.max(0, 1 - spreadCents / 12);
  const q = 0.35 * f.periodicity + 0.3 * f.harmonicity + 0.2 * stability + 0.15 * f.level - (f.clipped ? 0.15 : 0);
  return Math.round(100 * Math.max(0, Math.min(1, q)));
}

export const qualityWord = (q: number): string => (q >= 75 ? t('Clean') : q >= 45 ? t('Usable') : t('Weak'));
