# Project Handoff — OpenForge

## Current State & Version
- **Version:** `v0.13.0` (pre-release)
- **Repository:** `https://github.com/debartoloa/openforge` (branch `main`, latest commit `61e9b4d`, tag `v0.13.0`)
- **Live URL (GitHub Pages):** `https://debartoloa.github.io/openforge/`
- **Stack:** Zero-build-step Vanilla HTML5, CSS3, ES6+ JavaScript PWA.
  - Compiler: `openscad-wasm@0.0.4` (`GPL-2.0`) inside `worker.js` with local **Liberation Fonts 2.1.5** (`SIL OFL 1.1`) + `fontconfig` mounted in the Emscripten virtual FS.
  - Export: `threeMF.js` + `JSZip@3.10.1` (`MIT`) generating `.3mf` and `.stl` from a single compilation.
  - Preview: `preview3d.js` using `three@0.170.0` (`MIT`) + `OrbitControls` (Z-up, 5-point lighting with bottom fill light, `EdgesGeometry` 25°, auto-framing, snapshot capture, fullscreen modal).
  - Gallery & GitHub Sync: `gallery.js` (`models/catalog.json` + `models/*.scad` + `models/previews/*.png`) and `githubSync.js` (GitHub REST API v3 upload with local `localStorage` PAT).

## Completed in the Last Session
- Built and deployed OpenForge from initial prototype through `v0.13.0`:
  - `v0.2.0`–`v0.4.2`: Renamed to OpenForge, dual `.3mf`/`.stl` export, auto filename detection from `.scad` comments, SW auto-update toast (`SKIP_WAITING`), sticky header fix (`overflow-x: clip`).
  - `v0.5.0`–`v0.5.3`: Three.js Z-up interactive 3D preview, manual `Compila` button (no auto-download), `GET_VERSION` SW check preventing false-positive update toasts, bottom fill light calibration + stronger edges.
  - `v0.6.0`–`v0.6.2`: `Pulisci & Incolla` with heuristic SCAD clipboard validation, removed `Esempio` button with `localStorage` persistence of last code/filename, improved leading-comment title extraction.
  - `v0.7.0`: Bundled Liberation Fonts 2.1.5 + `fontconfig` in `worker.js` so `text()` renders natively (verified end-to-end on Vape Dock: `152.00 × 96.00 × 68.00 mm`, `5864` tris, `424` engraving verts, `0` fontconfig warnings), stderr classification, and `compileKey` invalidation.
  - `v0.8.0`–`v0.10.0`: Repository-backed SCAD Models Gallery (`models/`), automatic static PNG thumbnail generator (`scripts/generate_previews.mjs`), and full Board2CAD-inspired UI redesign (pill nav dock, Hero Command Banner, 3-column full-page Gallery).
  - `v0.11.0`–`v0.11.1`: Non-destructive **Fast Preview** mode enabled by default (draft view, guaranteed full-quality `.3mf`/`.stl` export), clean UI labels without `$fn <= 16`.
  - `v0.12.0`–`v0.12.1`: **Salva su GitHub** modal with local PAT storage & live WebGL snapshot upload (already used to register `starfinder.scad`!), square left `Compila` CTA, enhanced emerald/cyan GitHub button.
  - `v0.13.0`: Floating expand/collapse fullscreen modal button on the 3D preview canvas (`Esc`, backdrop click, dynamic `ResizeObserver`).
- Verified CLI test suite: `node tests/test_suite.mjs` — **26 passed, 0 failed**.
- Updated global skill `openscad-wasm-threejs-studio` with Fast Preview default prompt rule and fullscreen modal canvas pattern.

## Known Issues / Operational Notes
- When users save new models from the browser via **Salva su GitHub**, `origin/main` advances remotely; always run `git pull --rebase origin main` before pushing local code changes.
- `sw.js` `PRECACHE_ASSETS` lists the initial 5 models; newly uploaded browser models (like `starfinder.scad`) work online via `fetch`, and can optionally be added to `PRECACHE_ASSETS` if offline precaching is desired.
- Remember to keep `v0.x.x` pre-release versioning until the user explicitly confirms promotion to `v1.0.0`.

## Next Priority Steps
1. Verify `starfinder.scad` and `v0.13.0` fullscreen 3D modal live on `https://debartoloa.github.io/openforge/`.
2. Optionally add `starfinder.scad` / `starfinder.png` to `PRECACHE_ASSETS` in `sw.js` (or update `sw.js` to runtime-cache `./models/*` automatically so browser-saved models work offline too).
3. Collect user feedback on any remaining UI polish before explicit promotion to `v1.0.0`.
