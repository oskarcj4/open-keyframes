# Changelog

## Unreleased — research

Researching and experimenting with techniques to raise animation quality (multi-shot 3D cameras,
lighting and materials, depth of field, waves and particles inside the 3D scene, kinetic
typography, editing rhythm). See the Roadmap in the README.

### Added
- English example reel `deepfake-pulso`: how FakeCatcher (Ciftci, Demir, Yin — IEEE TPAMI 2020)
  detects deepfakes from facial blood-flow (PPG) signals. QA 100/100.
- Kit: `FaceScan` (generic scanner-style face with pulsing detection regions and glitch),
  `ppgSignal` / `pulseAt` (heartbeat waveform).

### Fixed
- `voice.py` alignment: words whisper splits or abbreviates ("deep fakes", "fake catcher", "%")
  are merged back so they keep real timings instead of interpolated ones.

## 1.0.0 — 2026-12-03

First public release.

### Pipeline
- Skills `reel`, `reel-script`, `reel-voice`, `reel-visuals`, `reel-qa`, `reel-publish`, `reel-metrics`
  to go from a topic to a ready-to-upload video, with retention QA on the actual video.
- Works with Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot and any agent that reads
  `AGENTS.md` (see `docs/INTEGRATION.md`).

### Power profile
- `tools/power.mjs` and `ok.config.json`: `eco` / `balanced` / `max` levels, GPU `auto|on|off` and
  parallelism `auto|<n>|<n>%`. Used by the render (tabs, x264 preset, CRF, 3D quality) and the voice
  step (whisper model and device). The agent asks for it before the first render.
- Render tabs capped by the RAM free at that moment, accounting for supersampling and motion blur.

### Graphics
- `Stage3D`: shared 3D stage with studio reflections (PMREM), soft shadows and supersampling.
- `Earbud3D` (generic earbud), `shape: "disc"` and `pattern: "rings"` parts in 3D exploded views.
- `Wave`, `Spectrum`, `noiseSignal` to show sound, interference and cancellation.
- Animated studio backdrop with grain and vignette; optional per-scene motion blur (`motionBlur: true`).

### Fixes
- 3D objects disappearing in some frames when the environment map was built during React render.
- Whisper: audio decoded with ffmpeg (avoids a PyAV incompatibility) and CUDA libs installed via pip
  are preloaded; if the GPU fails it falls back to CPU.

### Examples
- `airpods-ruido` (studio, 3D + waves, QA 95/100) and `pantalla-tactil` in two styles.
