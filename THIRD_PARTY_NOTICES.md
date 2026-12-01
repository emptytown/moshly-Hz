# Third-party notices

Hz is licensed under the **GNU Affero General Public License v3.0 only** (see `LICENSE`).
It bundles the components below. Versions are the ones locked in `pnpm-lock.yaml`.

## Shipped to the browser

| Component | Version | Licence | Notes |
|---|---|---|---|
| [Preact](https://preactjs.com) | 11.2.0 | MIT | UI rendering. |
| Moshly design tokens (`src/styles/tokens.css`) | copy | same organisation | Colour tokens copied from `emptytown/moshly-design-tokens`. Do not edit by hand. |

AGPL-3.0 section 13 asks that users who interact with the program over a network can get its source. Hz runs entirely
in the browser, and the page footer links to the source repository: <https://github.com/emptytown/moshly-Hz>.

essentia.js (AGPL-3.0, © Music Technology Group, Universitat Pompeu Fabra) is no longer shipped or installed: up to Tonic Engine 0.3.0
Hz used its `PitchYinFFT` for the coarse pitch; it now uses the Tonic Engine's own YIN.

No fonts, analytics or CDN libraries are loaded at runtime. The interface asks for `Inter` and falls back to the system font stack.

## Build and test tooling (not shipped)

| Component | Version | Licence |
|---|---|---|
| Vite | 8.4.0 | MIT |
| @preact/preset-vite | 2.10.6 | MIT |
| TypeScript | 7.0.2 | Apache-2.0 |
| Vitest | 5.1.2 | MIT |
| @types/node | 26.6.11 | MIT |

Transitive dependencies of the tools above are covered by their own licences; run `pnpm licenses list` for the full list.
