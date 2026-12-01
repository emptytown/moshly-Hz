# Hz

A free chromatic and string tuner in the [Moshly](https://moshly.io) set. It shows the **hertz**, the **predicted octave** and the
**source quality** (% of input viability) of what you play. It runs on the **Tonic Engine** (Moshly's own audio engine, plain TypeScript, no WASM,
kept in [moshly-modules](https://github.com/emptytown/moshly-modules); Hz receives its core and its `hz` part) and works entirely in the browser: **no audio is uploaded or recorded**.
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
| Coarse pitch | `src/engine/tonic/clients/hz/pitch.ts` | Our own YIN (de Cheveigné & Kawahara 2002, difference function through the FFT) on the newest 4096 samples (8192 for notes under 90 Hz or unsure frames). |
| Octave check | same | If the odd harmonics of the coarse pitch are missing, the real fundamental is an octave up. |
| Fine pitch | same, `refineF0` | Our own code: a Hann window of about 12 periods (4096 to 16384 samples), zero-padded FFT (the engine's own `core/fft.ts`), log-parabolic interpolation on the first five harmonics, weighted towards the low ones so string stiffness barely pulls the reading. |
| Steady display | `src/tuner/tracker.ts` | Median of the last 5 frames; a change of more than 12 cents (pick attack, new note, a knock) is only followed after 3 agreeing frames; the last note is held for 1.6 s after it dies. |
| Signal % | `quality()` in the tracker | 35 % periodicity (YIN's confidence), 30 % harmonicity (energy on the harmonics), 20 % stability (spread of recent frames), 15 % input level; clipping costs 15 points. Labelled Clean (75+), Usable (45+) or Weak. |
| Strings | `src/tuner/tunings.ts` | Nearest string to the played pitch. Traditional instruments are matched **by note in any octave**, because their courses are often octave pairs or re-entrant, and sources disagree on octaves. |

### Measured accuracy

Synthetic plucked strings (weak fundamental, 8 harmonics, light noise), at 44.1 and 48 kHz, in `tests/integration/engine.test.ts`:
every open string of guitar 6/7 and bass 4/5 within **1 cent** (typically under 0.4), 126 Hz read as 126.0 Hz, inharmonic low E within 2 cents,
a nearly missing fundamental (55 Hz at 5 %) within 2 cents. In a real Chromium with a fake microphone (`scripts/e2e.mjs`): A2 shows 110.0 Hz, 0 cents;
B0 of a 5-string bass shows 30.87 Hz. **These are synthetic signals; no figure for real instruments and phone microphones has been measured yet.**

Worker cost on this container: about 3.6 ms per frame in Node (the Essentia-based tracker it replaced: 4.8 ms).

**Switch from Essentia to our own YIN (Tonic Engine 2.0.0, client hz 1.0.0), compared on the same 172 synthetic frames** (every semitone from B0 to C7
and stiff, weak-fundamental and noisy strings, at 44.1 and 48 kHz):

| | Essentia `PitchYinFFT` (before) | Own YIN (now) |
|---|---|---|
| Worst error against the true pitch | 1902 cents: G♭6 to B6 (1.76–1.98 kHz) read as the 3rd harmonic | **0.98 cents** |
| Voiced / unvoiced decisions | same on all 172 | same on all 172 |
| Heavy noise on low strings | 41.2 Hz at noise 0.2 and 110 Hz at noise 0.3: no reading | read within 1.1 cents |
| Periodicity (35 % of signal %) | | higher on low strings, up to +0.32 on noisy bass, so **signal % reads up to about 11 points higher** there; the Clean / Usable / Weak thresholds were not re-fitted |


## Tonic engine bridge

The engine is **not** written here. It lives in `emptytown/moshly-modules` under `modules/TonicEngine` (engine only, shared with
Tonic and LINEOUT) and is copied into `src/engine/tonic/` (never edit that folder; CI rejects hand edits). `src/engine/tonic/engine.lock.json`
records the moshly-modules commit and engine version, which the footer shows.

| How it updates | |
|---|---|
| Automatic | `.github/workflows/sync-tonic-engine.yml` runs **daily**, and **at once** when moshly-modules changes `modules/TonicEngine/**` (it sends a `repository_dispatch`). |
| Safety | It copies the engine (the core and the `hz` client only, named in `package.json` → `tonicEngine`), then runs Hz's tests, build, size budget and the browser check. Only if all pass does it open the PR `Tonic engine → x.y.z`. |
| Merge | Merge the PR to deploy. Set the repository variable `TONIC_ENGINE_AUTOMERGE` to `true` to merge such PRs automatically. |
| By hand | Actions → Sync Tonic engine → Run (any moshly-modules branch, tag or commit), or locally `node scripts/sync-engine.mjs [--ref <ref> \| --dir ../moshly-modules]`. |

One-time setup:
1. In moshly-Hz: Settings → Actions → General → allow GitHub Actions to **create pull requests**.
2. In moshly-modules: secret `MOSHLY_DISPATCH_TOKEN` (fine-grained token for `emptytown/moshly-Hz`, `moshly-tonic` and `moshly-lineout`, *Contents: read and write*) for the instant trigger.
3. Optional: the repository variable `TONIC_ENGINE_REF` makes the daily run follow another moshly-modules branch instead of its default one.

A PR is opened only when the core or the `hz` client actually changes; other commits (Tonic's or LINEOUT's parts included) are ignored.

## Load and privacy rules

| Rule | How it is met |
|---|---|
| Analysis only on the device | AudioWorklet → Web Worker. No backend, static files only. |
| No network while tuning | The pitch worker (about 2 KB gzip, no WASM) is fetched on the first **Start**; after that, zero requests (asserted in `scripts/e2e.mjs`, which also fails if any `.wasm` is requested). |
| Microphone | Only after the Start button. Stopped when the tab is hidden. `Permissions-Policy: microphone=(self "https://moshly.io")`; inside the Moshly frame the iframe also needs `allow="microphone"`. |
| Strict CSP | `public/_headers`: no eval anywhere, the pitch worker included (it used to need `'unsafe-eval' 'wasm-unsafe-eval'` for Essentia's WASM). |
| Storage | Settings only, in `localStorage`. Never audio. |

## Stack

Same as Tonic: **Vite 8 + TypeScript 7 + Preact 11**, **Vitest 5**, Playwright + Chromium for the end-to-end check.
The pitch tracker is the Tonic Engine (core + client `hz`), vendored in `src/engine/tonic/`. No runtime dependency besides Preact; essentia.js is gone.

## Build, test, run

Node 22 and pnpm 10.

```bash
pnpm install
pnpm test          # unit + pitch tests on synthetic audio, no network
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
| Pitch worker, gzip (lazy) | **2.3 KB** (budget 60 KB; was 45.3 KB plus a 527 KB WASM with Essentia) |
| WASM | none (the size check fails if a `.wasm` appears in `dist/`) |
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

Same as Tonic: build command `pnpm build`, output `dist`, Node 22, no environment variables. `public/_headers` carries the CSP,
microphone permission and cache rules. Keep the project static (do not let `wrangler` turn it into a Worker).

## Licence

AGPL-3.0-only (see `LICENSE` and `THIRD_PARTY_NOTICES.md`). Hz was AGPL because it shipped essentia.js. Since the switch to the
Tonic Engine's own YIN it ships no Essentia code, so the AGPL is no longer forced by a dependency; whether to relicense is a
decision for the owners, not for the tooling. Until they decide, the licence and the "Source (AGPL)" link stay as they are.
