# open-keyframes

![version](https://img.shields.io/badge/version-1.0.0-0a84ff) ![status](https://img.shields.io/badge/status-research%3A%20animation%20quality-ffd60a) ![license](https://img.shields.io/badge/license-MIT-30d158) ![Remotion](https://img.shields.io/badge/Remotion-4-ffffff)

**Open-source skills that let your coding agent (Claude Code, Codex, Cursor, Gemini CLI…)
produce animated explainer reels — TikTok, Instagram Reels, YouTube Shorts — end to end.**
No camera, no footage, no video editor. You give a topic; the agent researches it, writes the
script, generates the voice-over, animates every scene synced word by word, checks retention
and leaves a folder ready to upload from your phone.

```
/reel how does your screen know where you touch it
```

→ `out/<slug>/` with `video.mp4` · `cover.png` · `caption.txt` · `sources.txt`

> 🔬 **Status: active research.** v1.0.0 works end to end, but the animation quality is not yet
> at the level of the best explainers in this format. We are researching and experimenting with
> different techniques (lighting and materials, multi-shot 3D cameras, depth of field, volumetric
> waves and particles, kinetic typography, editing rhythm) to push it much further. See
> [Roadmap](#roadmap).

## Demo (v1.0.0)

*"Your AirPods don't block noise. They erase it with more noise."* — 33.7 s, retention QA 95/100,
rendered with the `max` power profile on an RTX 3050 in 85 s.
[▶ Watch the video](docs/media/v1.0.0-airpods-demo.mp4) · source in [`src/reels/airpods-ruido/`](src/reels/airpods-ruido/)

<p>
  <img src="docs/media/ref-earbud-waves.png" alt="3D earbud with noise and anti-noise waves" height="260">
  <img src="docs/media/ref-exploded-earbud.png" alt="Exploded 3D earbud with mono labels" height="260">
</p>

<details>
<summary>Contact sheets (v1.0.0 vs. early stills)</summary>

**v1.0.0** — one frame per beat, as `tools/qa.py` checks it:

<img src="docs/media/v1.0.0-contact-sheet.png" alt="v1.0.0 contact sheet" width="640">

**Early stills** — before the 3D environment-map fix (note the earbud body disappearing in some frames):

<img src="docs/media/ref-early-stills.jpg" alt="early stills" width="640">
</details>

The voice-over and captions of the bundled examples are in Spanish; the pipeline works in any
language your TTS engine supports.

## Why it exists

Paid "packs" for this format sell instructions for an agent plus templates. This repo does the
same in the open (MIT) and adds what you need to repeat results instead of promising them:

| | typical paid packs | open-keyframes |
|---|---|---|
| price | $39–$249 | free, MIT |
| engine | undocumented | Remotion (React → MP4), code you can read |
| voice ↔ animation sync | — | every event is anchored to a **word** (`w("grid")`), survives regenerating the voice |
| voice | on your own | Kokoro (local, free, no GPU needed), Piper, Edge, ElevenLabs; aligned with whisper |
| 3D | pre-baked renders | real 3D exploded views with three.js, editable in code |
| sound | — | 13 effects + a music bed synthesized in code (zero copyright issues) |
| quality control | — | `qa.py` scores hook, visual rhythm, words/min, loop and loudness **on the actual video** |
| metrics | screenshots of other accounts | `metrics.py`: your numbers vs. your median, and which decisions repeat in your best reels |
| facts | — | the script requires verified sources |

> A reel's views depend mostly on niche, consistency and the account. No pack (this one
> included) brings views. What you *can* control is **retention**: hook, rhythm, sync and loop.
> That's what this repo measures and optimizes.

## Quick start

Requirements: Node 18+, Python 3.10+, ffmpeg. Optional: a GPU (speeds up 3D and whisper; an RTX 3050 is plenty).

```bash
git clone https://github.com/oskarcj4/open-keyframes.git && cd open-keyframes
bash tools/setup.sh                 # Windows: powershell -ExecutionPolicy Bypass -File tools\setup.ps1
npm run studio                      # browse the example reels in the Remotion editor
npm run render airpods-ruido        # final render (with a GPU, 3D is fast)
```

GPU for 3D scenes is detected automatically in `remotion.config.ts`:

| system | mode | what you need |
|---|---|---|
| Linux + NVIDIA | Chrome for Testing + `angle-egl` | NVIDIA driver (`nvidia-smi` must respond) and Chrome's libs (`setup.sh` lists what's missing) |
| Windows / macOS | `angle` | nothing extra |
| Linux without GPU | `swangle` (software) | nothing, but it's slow: avoid long 3D renders |

Check with `npx remotion gpu` (it should say *WebGL: Hardware accelerated*). If it fails, force
another backend with `OK_GL=vulkan npm run render <slug>`. On Windows use `python` instead of `python3`.

### How much of your PC to use (you choose)

```bash
node tools/power.mjs                                         # your hardware + what each level does
node tools/power.mjs --set power=max gpu=auto concurrency=auto
```

| level | cores | 3D | encoding | whisper | for |
|---|---|---|---|---|---|
| `eco` | 25 % | x1, 1K shadows | x264 veryfast | base (CPU) | keep using your PC while it renders |
| `balanced` (default) | 50 % | x1.5, 2K shadows, reflections | x264 medium, CRF 18 | small | everyday use |
| `max` | 75 % | x2 supersampling, 4K shadows, motion blur | x264 slow, CRF 16 | medium (GPU) | squeezing the machine for the final render |

`gpu=auto|on|off` (without a GPU the 3D quality lowers itself) and `concurrency=auto|<n>|<n>%`.
Parallelism is always capped to what fits in the RAM that is free right now (x2 3D with motion
blur needs ~1.3 GB per render tab): going over doesn't speed anything up, it just makes the OS
start killing processes — including your agent. Saved in `ok.config.json` (per machine, not in
git). One-off render: `OK_POWER=eco npm run render <slug>`. The agent asks you the first time.

## Use it with your agent

Open your agent **inside the cloned folder**. Each one finds its instructions on its own:

| agent | reads | how to ask |
|---|---|---|
| Claude Code | `CLAUDE.md`, `.claude/skills/` | `/reel <topic>` |
| Codex | `AGENTS.md`, `.agents/skills/` | "use the reel skill: <topic>" |
| Cursor | `.cursor/rules/`, `AGENTS.md` | "make a reel about <topic>" |
| Gemini CLI | `GEMINI.md` → `AGENTS.md` | "make a reel about <topic>" |
| GitHub Copilot | `.github/copilot-instructions.md` | "make a reel about <topic>" |
| others (Windsurf, Aider…) | `AGENTS.md` | "read AGENTS.md and make a reel about <topic>" |

Full guide (first run, power profile, adapting or creating skills): [docs/INTEGRATION.md](docs/INTEGRATION.md).

Or run it by hand, stage by stage:

```bash
node tools/power.mjs                                        # your PC's power profile
python3 tools/voice.py reels/pantalla-tactil/reel.json     # voice + per-word timings
npm run render pantalla-tactil                              # → out/pantalla-tactil/video.mp4
python3 tools/qa.py pantalla-tactil                         # retention score + contact sheet
python3 tools/publish.py pantalla-tactil                    # cover, caption, metrics log
```

## How it works

```
topic ──► reel-script ──► reels/<slug>/reel.json   (hook, beats, anchor words, loop, sources)
               │
               ▼
          reel-voice  ──► voice.wav + timeline.json (start/end of every word)
               │
               ▼
         reel-visuals ──► src/reels/<slug>/*.tsx    (scenes built with the kit, anchored to words)
               │
               ▼
           reel-qa    ──► video.mp4 + qa.json + frames.png  (iterates until ≥85/100)
               │
               ▼
         reel-publish ──► cover.png, caption.txt, metrics.csv
               │
               ▼  (48-72 h later)
         reel-metrics ──► learnings.md  ──► (read by reel-script for the next script)
```

Two bundled styles, with the same script and voice so you can compare:
- **studio** (default): minimal near-black look, **real 3D** exploded views (three.js), macOS-style
  windows, terminals, gauges, monospace labels and captions on top with a selection box on the
  key word. Optional realistic objects with `tools/image.py`.
- **neon**: glowing isometric infographics, big captions at the bottom.

The **kit** (`src/kit/`) includes: a virtual camera with directed zoom, a shared 3D studio stage
(`Stage3D`: real reflections, soft shadows, supersampling based on your profile), 3D exploded
views in box or disc shapes, a generic 3D earbud (`Earbud3D`), sound waves and spectrums
(`Wave`, `Spectrum`), isometric layer stacks, particle flows, counters, A-vs-B comparisons,
callouts, sparks, ✓/✗, tech objects drawn in SVG (phone, chip, battery, mechanical key, server,
finger), an original mascot that lip-syncs to the voice, word-by-word captions, per-scene motion
blur and color palettes.

## Structure

```
.claude/skills/      reel · reel-script · reel-voice · reel-visuals · reel-qa · reel-publish · reel-metrics (+ remotion-*)
.agents/skills/      the same skills for Codex and compatible agents (symlinks)
AGENTS.md            instructions for any agent (CLAUDE.md, GEMINI.md, Cursor and Copilot point here)
docs/                agent integration guide, demo and reference images
src/kit/             reusable components
src/reels/<slug>/    each reel's scenes (registered automatically)
reels/<slug>/        scripts (reel.json)
tools/               voice.py · image.py · qa.py · publish.py · metrics.py · sfx.py · render.mjs · power.mjs · setup.sh
ok.config.json       your machine's power profile (eco / balanced / max), not in git
learnings.md         what works on YOUR account (filled from real metrics)
```

The skills themselves are written in Spanish; agents follow them fine in any language and reply
in the user's language.

## Roadmap

**Now — research on animation quality (v1.1).** Known gaps in v1.0.0, visible in the reference
images above:

- 3D cameras don't cut between shots; only the object spins.
- 3D objects are simple geometry, without textures or fine detail.
- Sound waves are flat 2D overlays on top of the 3D instead of living in the scene.
- Some beats have too few visual events (e.g. the counter scene waits on an almost empty frame).
- Out-of-focus parts in exploded views turn flat gray instead of staying readable.

We are building short experimental variants of the same reel, one technique at a time, and
comparing them side by side before folding the winners into the kit and the `reel-visuals` skill.

## Contributing

Most useful: new objects for the kit (`src/kit/Devices.tsx`), new script formats (`reel-script`),
new QA checks backed by evidence, example reels in other languages, and — right now — experiments
that raise animation quality.

## License

MIT. Bundled fonts (Inter, Space Grotesk, JetBrains Mono) are OFL.
Sounds are generated in code and are part of the repo (MIT).
