/**
 * Hold on green. Entering "in tune" stays strict (|cents| ≤ tolerance), but once green the state is released only when the
 * note leaves the perceptibly-in-tune zone for a while, or clearly moves away. Real strings waver by a few cents
 * (vibrato, pick attack, fading note), and a strict exit made the screen flicker green/yellow.
 */
export const RELEASE_MIN_CENTS = 8; // the hold band is max(2 × tolerance, 8 cents): about where most ears start to hear beating
export const RELEASE_MS = 450; // must stay outside the band this long to leave green
export const RELEASE_FAST_CENTS = 20; // beyond this, leave sooner (the player is turning the peg)…
export const RELEASE_FAST_MS = 150; // …but not on a single pick attack or knock

export class GreenLatch {
  private on = false;
  private target: number | null = null;
  private outSince: number | null = null;

  reset() { this.on = false; this.target = null; this.outSince = null; }

  /** `target` identifies the note or string aimed at; changing it drops the hold. Returns true while green. */
  update(cents: number, target: number, tolerance: number, now: number): boolean {
    const a = Math.abs(cents);
    if (this.target !== target) { this.on = false; this.outSince = null; this.target = target; }
    if (!this.on) {
      if (a <= tolerance) { this.on = true; this.outSince = null; }
      return this.on;
    }
    const band = Math.max(2 * tolerance, RELEASE_MIN_CENTS);
    if (a <= band) { this.outSince = null; return true; }
    this.outSince ??= now;
    if (now - this.outSince >= (a > RELEASE_FAST_CENTS ? RELEASE_FAST_MS : RELEASE_MS)) { this.on = false; this.outSince = null; }
    return this.on;
  }
}
