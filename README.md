# Hz

A free chromatic and string tuner in the [Moshly](https://moshly.io) set. It shows the **hertz**, the **predicted octave** and the
**source quality** (% of input viability) of what you play. It runs on the **Tonic engine** (the same essentia.js WebAssembly core as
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
- **Look:** Hz follows the one chosen in Moshly (Neo Brut or Legacy Purple, day or night) through the `moshly_skin` / `moshly_theme` cookies
  (`src/lib/look.ts`) and has no picker of its own. `src/styles/app.css` draws Legacy at night, `skins.css` the other three. Use the colour roles there,
  never fixed colours. `src/styles/moshly.css`, `moshlySkins.ts` and `moshlyShell.ts` are vendored copies: do not edit them.
- **No dB anywhere.** The level of the input only feeds the signal %, it is never shown as a meter.

## How the reading works

| Step | Where | What |
|---|---|---|
| Capture | `src/audio/capture.worklet.ts`, `src/audio/session.ts` | AudioWorklet on the audio thread, opened on the chosen device with up to 2 discrete channels. One channel (Auto = the one with the signal) goes as mono blocks of 1024 samples **straight to the worker** through a MessagePort. Echo cancellation, noise suppression and auto gain are switched off: they bend pitch. |
| Coarse pitch | `src/engine/tonic/pitch.ts` | Tonic engine `PitchYinFFT` on the newest 4096 samples (8192 for notes under 90 Hz or unsure frames). |
| Octave check | same | If the odd harmonics of the coarse pitch are missing, the real fundamental is an octave up. |
| Fine pitch | same, `refineF0` | Our own code: a Hann window of about 12 periods (4096 to 16384 samples), zero-padded FFT through the engine, log-parabolic interpolation on the first five harmonics, weighted towards the low ones so string stiffness barely pulls the reading. |
| Steady display | `src/tuner/tracker.ts` | Median of the last 5 frames; a change of more than 12 cents (pick attack, new note, a knock) is only followed after 3 agreeing frames; the last note is held for 1.6 s after it dies. |
| Signal % | `quality()` in the tracker | 35 % periodicity (engine confidence), 30 % harmonicity (energy on the harmonics), 20 % stability (spread of recent frames), 15 % input level; clipping costs 15 points. Labelled Clean (75+), Usable (45+) or Weak. |
| Strings | `src/tuner/tunings.ts` | Nearest string to the played pitch. Traditional instruments are matched **by note in any octave**, because their courses are often octave pairs or re-entrant, and sources disagree on octaves. |

### Measured accuracy

Synthetic plucked strings (weak fundamental, 8 harmonics, light noise), at 44.1 and 48 kHz, in `tests/integration/engine.test.ts`:
every open string of guitar 6/7 and bass 4/5 within **1 cent** (typically under 0.4), 126 Hz read as 126.0 Hz, inharmonic low E within 2 cents,
a nearly missing fundamental (55 Hz at 5 %) within 2 cents. In a real Chromium with a fake microphone (`scripts/e2e.mjs`): A2 shows 110.0 Hz, 0 cents;
B0 of a 5-string bass shows 30.87 Hz. **These are synthetic signals; no figure for real instruments and phone microphones has been measured yet.**

Worker cost on this container: about 4 ms per frame (coarse 1.5 ms + fine 2.3 ms).

## Tonic engine bridge

The engine is **not** written here. It lives in `emptytown/moshly-tonic` under `engine/`
and is copied into `src/engine/tonic/` (never edit that folder; CI rejects hand edits). `src/engine/tonic/engine.lock.json` records the
Tonic commit and engine version, which the footer shows.

| How it updates | |
|---|---|
| Automatic | `.github/workflows/sync-tonic-engine.yml` runs **daily**, and **at once** when Tonic changes `engine/**` (Tonic sends a `repository_dispatch`). |
| Safety | It copies the engine, aligns `essentia.js` with Tonic, then runs Hz's tests, build, size budget and the browser check. Only if all pass does it open the PR `Tonic engine → x.y.z`. |
| Merge | Merge the PR to deploy. Set the repository variable `TONIC_ENGINE_AUTOMERGE` to `true` to merge such PRs automatically. |
| By hand | Actions → Sync Tonic engine → Run (any Tonic branch, tag or commit), or locally `node scripts/sync-engine.mjs [--ref <ref> \| --dir ../moshly-tonic]`. |

One-time setup:
1. In moshly-Hz: Settings → Actions → General → allow GitHub Actions to **create pull requests**.
2. In moshly-tonic: secret `MOSHLY_DISPATCH_TOKEN` (fine-grained token, only `emptytown/moshly-Hz`, *Contents: read and write*) for the instant trigger.
3. Optional: the repository variable `TONIC_ENGINE_REF` makes the daily run follow another Tonic branch instead of its default one.

A PR is opened only when the engine files or the essentia.js version actually change; other Tonic commits are ignored.

## Load and privacy rules

| Rule | How it is met |
|---|---|
| Analysis only on the device | AudioWorklet → Web Worker. No backend, static files only. |
| Moshly login | Needed, like every Moshly app. `src/main.tsx` starts the tuner only after `MoshlyGate` (`src/lib/moshlyGate.ts`, copied from `emptytown/moshly-modules`, do not edit the copy): it redeems the one-time `?token=` from moshly.io (the only call to another site, hence `connect-src https://moshly.io`), refuses a token issued for another app and keeps the user for 7 days. Signed out, it goes to `https://moshly.io/app?app=hz`. On localhost it runs without an account. |
| No network while tuning | The engine and its WASM are fetched on the first **Start**; after that, zero requests (asserted in `scripts/e2e.mjs`). |
| Microphone | Only after the Start button. Stopped when the tab is hidden. `Permissions-Policy: microphone=(self "https://moshly.io")`; inside the Moshly frame the iframe also needs `allow="microphone"`. |
| Strict CSP | `public/_headers`: the page has no eval; only the pitch worker gets `'unsafe-eval' 'wasm-unsafe-eval'` (Emscripten embind needs it), as in Tonic. |
| Storage | Settings only, in `localStorage`. Never audio. |

## Stack

Same as Tonic: **Vite 8 + TypeScript 7 + Preact 11**, **essentia.js 0.1.3** (the Tonic engine, AGPL-3.0), **Vitest 5**, Playwright + Chromium for the end-to-end check.
The engine (loader, Worker `document` shim, typed essentia surface, pitch tracker) is the shared Tonic engine, vendored in `src/engine/tonic/`.

## Build, test, run

Node 22 and pnpm 10.

```bash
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
| Initial bundle, gzip (HTML + JS + CSS, no worker, no WASM) | **27.3 KB** (budget 150 KB) |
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

Same as Tonic: build command `pnpm build`, output `dist`, Node 22, no environment variables. `public/_headers` carries the CSP,
microphone permission and cache rules. Keep the project static (do not let `wrangler` turn it into a Worker).

## Licence

AGPL-3.0-only, because the Tonic engine (essentia.js) is AGPL-3.0. See `LICENSE` and `THIRD_PARTY_NOTICES.md`.
The tuning logic, the fine-pitch refinement and the UI are our own code, but they ship together with the engine,
so the whole app is AGPL. It cannot be closed-source while it bundles essentia.js.
