# Hz

A free chromatic and string tuner in the [Moshly](https://moshly.io) set. It shows the **hertz**, the **predicted octave** and the
**source quality** (% of input viability) of what you play. It runs on **MCore**, the Moshly audio engine (plain TypeScript, the same engine as
[moshly-tonic](https://github.com/emptytown/moshly-tonic)) and works entirely in the browser: **no audio is uploaded or recorded**.
Licensed AGPL-3.0 (see [Licence](#licence)).

- **Horizontal reading:** a ruler of notes slides under a fixed centre needle. A note left of the needle means you are sharp of it.
  Below it: a ±50 cent arc, the frequency in Hz, cents with "Tune up / Tune down / In tune", and four cards: note, octave, target Hz, signal %.
- **Chromatic mode** for any instrument, and **string modes** with automatic string detection (tap a string to lock it):
  - Guitar 6 (standard, drop D, half and full step down, drop C, DADGAD, open G, open D) and guitar 7.
  - Bass 4 (standard, drop D, half step down), bass 5 (low B, high C) and bass 6.
  - Portuguese traditional: guitarra portuguesa (Lisboa, Coimbra), viola braguesa (moda nova em Dó, em Ré, moda velha),
    viola amarantina (and moda velha), viola campaniça (Dó, Ré), viola da terra, cavaquinho, bandolim.
  - Asian and Middle Eastern: sitar (Sa = C♯, Sa = D), shamisen (honchōshi, ni-agari, san-sagari), sanshin, erhu, pipa,
    guzheng (D pentatonic), koto (hirajōshi), oud (Arabic).
  - Other: ukulele, violin, viola, cello, banjo.
- **Full-screen colour in string modes:** red = out of tune (more than 15 cents), yellow = getting close, green = in tune.
  **Green is strict to enter, forgiving to leave** (`src/tuner/latch.ts`): it turns on within the in-tune window (±3 cents by default)
  and holds while the note stays within max(2 × window, 8 cents); it lets go only after 450 ms outside that band, or 150 ms beyond 20 cents.
  Vibrato, pick attack and a fading string no longer make it flicker (a ±6 cent wobble stays 100 % green in the browser check).
- **Two displays** (switch at the top right of the stage, or in Settings): the **ruler**, and a **strobe** whose three rows of bands
  stand still when in tune and drift right when sharp, left when flat, at a speed proportional to the error (1 cent is a slow, visible drift).
- **Settings:** reference A4 from 415 to 466 Hz, note names (C♯ / D♭ / Dó Ré Mi), in-tune window (±2, ±3, ±5 cents), keep screen on.
- **Any input:** the device microphone, a headset, or a **line / instrument input** through an audio interface or adapter
  (pick it under Settings → Input; the choice is remembered). On a 2-channel interface, **Auto** follows the input that carries
  the instrument, or force Input 1 / Input 2. Unplugging an interface stops the tuner with a message; a missing saved input falls back to the default.
- **No dB anywhere.** The level of the input only feeds the signal %, it is never shown as a meter.

## How the reading works

| Step | Where | What |
|---|---|---|
| Capture | `src/audio/capture.worklet.ts`, `src/audio/session.ts` | AudioWorklet on the audio thread, opened on the chosen device with up to 2 discrete channels. One channel (Auto = the one with the signal) goes as mono blocks of 1024 samples **straight to the worker** through a MessagePort. Echo cancellation, noise suppression and auto gain are switched off: they bend pitch. |
| Coarse pitch | MCore `TunerEngine` (`@emptytown/mcore/tuner`), run by `src/engine/hz.worker.ts` | YIN on the full band above 1 kHz, else YIN on a low-passed, decimated copy (30 Hz to 1 kHz) with an odd-partial octave check. |
| Octave check | same | If the odd harmonics of the coarse pitch are missing, the real fundamental is an octave up. |
| Fine pitch | same, `refineF0` | A Hann window of about 12 periods (4096 to 16384 samples), zero-padded FFT, log-parabolic interpolation on the first five harmonics, weighted towards the low ones so string stiffness barely pulls the reading. |
| Steady display | `src/tuner/tracker.ts` | Median of the last 5 frames; a change of more than 12 cents (pick attack, new note, a knock) is only followed after 3 agreeing frames; the last note is held for 1.6 s after it dies. |
| Signal % | `quality()` in the tracker | 35 % periodicity (YIN clarity), 30 % harmonicity (energy on the harmonics), 20 % stability (spread of recent frames), 15 % input level; clipping costs 15 points. Labelled Clean (75+), Usable (45+) or Weak. |
| Strings | `src/tuner/tunings.ts` | Nearest string to the played pitch. Traditional instruments are matched **by note in any octave**, because their courses are often octave pairs or re-entrant, and sources disagree on octaves. |

### Measured accuracy

Synthetic plucked strings (weak fundamental, 8 harmonics, light noise), at 44.1 and 48 kHz, in `tests/integration/engine.test.ts`:
every open string of guitar 6/7 and bass 4/5 within **1 cent** (typically under 0.4), 126 Hz read as 126.0 Hz, inharmonic low E within 2 cents,
a nearly missing fundamental (55 Hz at 5 %) within 2 cents. In a real Chromium with a fake microphone (`scripts/e2e.mjs`): A2 shows 110.0 Hz, 0 cents;
B0 of a 5-string bass shows 30.87 Hz. **These are synthetic signals; no figure for real instruments and phone microphones has been measured yet.**

Worker cost on this container: 3 to 11 ms per frame (MCore 1.5.0; lowest notes cost most). The worker is 2.7 KB gzip, no WASM.

## MCore

The tuner is **MCore**, the Moshly audio engine (`@emptytown/mcore` on GitHub Packages, source in `emptytown/moshly-modules`).
Hz uses its **tuner bridge** only (`@emptytown/mcore/tuner`); `package.json` pins the version and the footer shows it.
To take a new MCore: read its `CHANGELOG.md`, raise the version, `pnpm install`, `pnpm test`, `pnpm build`, the e2e check.
Installing needs a GitHub token with `read:packages` in `NODE_AUTH_TOKEN` (`.npmrc`); CI uses the workflow token, once the
package grants this repository read access (package settings, "Manage Actions access").

## Stack

**Vite 8 + TypeScript 7 + Preact 11**, **MCore** (`@emptytown/mcore`, tuner bridge), **Vitest 5**, Playwright + Chromium for the end-to-end check.

## Build, test, run

Node 22 and pnpm 10. MCore comes from GitHub Packages, so installing needs a token with `read:packages`:

```bash
export NODE_AUTH_TOKEN=<GitHub token with read:packages>
pnpm install
pnpm test          # unit + engine tests on synthetic audio, no network
pnpm build         # type-check + production build into dist/
pnpm size          # bundle budget report
pnpm preview       # serve dist/ on :4173 (the microphone needs localhost or HTTPS)
```

End-to-end, in Chromium with a fake microphone:

```bash
node scripts/make-fixtures.mjs fixtures
node scripts/e2e.mjs fixtures [screenshots-dir]
```

| Measure | Result |
|---|---|
| Initial bundle, gzip (HTML + JS + CSS, no worker, no WASM) | **17.2 KB** (budget 150 KB) |
| Pitch worker, gzip (lazy) | 45.3 KB |
| WASM engine, gzip (lazy, cached, shared file with Tonic) | 527 KB |
| Start tap to first reading, fake mic, warm container | about 0.4 to 1.2 s |

## Tunings to check with players

The guitar, bass and orchestral tunings are standard. For the **traditional instruments, sources disagree**, so Hz lists the most cited
variants and matches them by note name in any octave:

- Viola braguesa: moda nova Dó Sol Lá Ré Sol; em Ré (Ré Lá Si Mi Lá); moda velha (Ré Sol Si Fá♯ Lá).
- Viola amarantina: Ré Lá Si Mi Lá, and moda velha Ré Sol Si Fá♯ Lá.
- Viola campaniça: Dó Fá Dó Mi Sol, and em Ré (Lá Ré Lá Dó♯ Mi).
- Viola da terra: Dó Sol Dó Mi Lá (other regional tunings exist).
- Sitar: playing and chikari strings only (Ma Sa Pa Sa · Pa Sa Sa); sympathetic strings depend on the raga.
- Shamisen and sanshin: shown on C; the base pitch follows the singer, so pick the closest or use Chromatic.
- Bağlama and the Turkish oud are **not** included yet: their sounding pitches were not confirmed.

A player of each instrument should confirm the list before a public launch. Changing a tuning is one line in `src/tuner/tunings.ts`.

## Deploy (Cloudflare Pages)

Same as Tonic: build command `pnpm build`, output `dist`, Node 22, environment variable `NODE_AUTH_TOKEN` (a GitHub token with `read:packages`, to install MCore at build time; it is not in the bundle). `public/_headers` carries the CSP,
microphone permission and cache rules. Keep the project static (do not let `wrangler` turn it into a Worker).

## Licence

AGPL-3.0-only (see `LICENSE`). Hz was AGPL because it bundled essentia.js; it no longer does, since the tuner is MCore, our
own code. Changing the licence is a decision for the owners; until then this repository stays AGPL-3.0.
