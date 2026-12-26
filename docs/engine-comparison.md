# Old engine (Essentia) vs MCore tuner

Measured on 2026-12-07 before Hz moved off Essentia. Same synthetic notes fed to both engines, frame by frame, through the
same Tracker. 86 chromatic notes from B0 to C8, plucked-string envelopes, at 44.1 and 48 kHz.

| | Essentia (old) | MCore 1.5.0 |
|---|---|---|
| Accuracy, clean notes (median / p95 / max) | 0.03 / 0.2 / 0.3 cents | same |
| Accuracy, noisy notes (p95) | 0.68 to 0.81 cents | same |
| Stiff low string (median) | 0.59 cents | same |
| Wrong-octave readings, clean + weak fundamental + stiff | 8 to 11 of 86 | 0 |
| Missing fundamental, wrong octave | 8 to 11 of 86 | 1 |
| Very noisy: no reading / wrong octave | 7 / 18 to 20 | 0 / 18 |
| Jitter on a steady note | 0.02 to 0.13 cents | same |
| Time to within 5 cents at 41 / 82 / 110 / 196 / 440 / 880 Hz, 44.1 kHz | 81 / 70 / 46 / 35 / 23 / 12 ms | same |
| Same, 48 kHz | 75 / 53 / 53 / 32 / 21 / 11 ms | 75 / 64 / 53 / 32 / 21 / 11 ms |
| Compute per frame | 4.4 to 4.8 ms | 2.6 to 3.6 ms |
| Download on first Start (gzip) | about 535 KB (WASM) | 2.6 KB |

The one place MCore is slower is low E (82 Hz) at 48 kHz, by 11 ms. The comparison script needs Essentia, so it is not kept
in this repository.
