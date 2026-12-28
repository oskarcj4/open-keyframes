# Integrating open-keyframes with your agent

open-keyframes is not a library you install into another project: it's a **workspace**.
The skills depend on the kit (`src/kit/`), the tools (`tools/`) and the folder layout
(`reels/`, `public/`, `out/`). So the flow is always the same:

```bash
git clone https://github.com/oskarcj4/open-keyframes.git && cd open-keyframes
bash tools/setup.sh            # Windows: powershell -ExecutionPolicy Bypass -File tools\setup.ps1
```

and open your agent **inside that folder**. Each agent finds its instructions on its own:

| agent | what it reads | how to ask for a reel |
|---|---|---|
| **Claude Code** (CLI, desktop, IDE) | `CLAUDE.md` → `AGENTS.md`; skills in `.claude/skills/` (loaded automatically) | `/reel how GPS works` |
| **Codex CLI / Codex IDE** | `AGENTS.md`; skills in `.agents/skills/` | "use the reel skill: how GPS works" |
| **Cursor** | `.cursor/rules/open-keyframes.mdc` (always on) and `AGENTS.md` | "make a reel about how GPS works" |
| **Gemini CLI** | `GEMINI.md` (imports `AGENTS.md`) | "make a reel about how GPS works" |
| **GitHub Copilot** (agent mode) | `.github/copilot-instructions.md` | "make a reel about how GPS works" |
| **Windsurf, Aider, others** | `AGENTS.md` (if the agent doesn't read it by itself, say "read AGENTS.md") | "make a reel about how GPS works" |

The `reel-*` skills live in `.claude/skills/`; `.agents/skills/` links to them (symlinks) so
there's a single copy to maintain. The Remotion skills (`remotion-*`) come from
[remotion-dev/skills](https://github.com/remotion-dev/skills) (version pinned in `skills-lock.json`).

> **Windows and symlinks:** clone with `git clone -c core.symlinks=true ...` and Developer
> Mode enabled; otherwise the links in `.agents/skills/` become plain text files. Claude Code and
> Cursor don't need them (they use `.claude/skills/` and `AGENTS.md`).

The skills are written in Spanish. Agents follow them in any language and answer in yours;
scripts, voice and captions use the language you ask for.

## First run: power profile

Before the first render, the agent asks you three things and saves them in `ok.config.json`
(one file per machine, not in git):

1. **Power**: `eco` (your PC stays usable), `balanced` (default) or `max` (squeezes CPU and GPU).
2. **GPU**: `auto`, `on` or `off`.
3. **Parallelism**: `auto`, a fixed number of render tabs, or a percentage of cores.

You can also set it by hand:

```bash
node tools/power.mjs                                          # your hardware and what each level does
node tools/power.mjs --set power=max gpu=auto concurrency=auto
```

Even on `max`, `power.mjs` caps the render tabs to what fits in the RAM that is free right now:
going over doesn't make the render faster, it just makes the system start killing processes
(your agent included). `OK_FORCE=1` skips that cap if you know what you're doing.

## Asking the agent for work

- A full reel: `/reel <topic>` (or plain language). It delivers `out/<slug>/` with
  `video.mp4`, `cover.png`, `caption.txt` and `sources.txt`.
- A single stage: "write the script for a reel about X" (`reel-script`), "regenerate the voice
  slower" (`reel-voice`), "review reel X" (`reel-qa`), "give me the caption" (`reel-publish`).
- Learn from your numbers: paste your TikTok/Instagram/YouTube metrics and ask "log these
  metrics" (`reel-metrics`). Conclusions go to `learnings.md` and the next script uses them.

## Adding your own skills or adapting the existing ones

- Render techniques (PBR, IBL, raymarching, GPU instancing, particles, destruction…) are mapped in
  `.claude/skills/reel-visuals/references/render-techniques.md`. In Claude Code the work is split
  automatically: `fx-director` (most capable model) picks the techniques per beat and writes
  `reels/<slug>/fx-plan.json`; `fx-implementer` (smaller model) and `fx-tweaker` (smallest) apply
  them in parallel. Change the models in the `model` field of `.claude/agents/fx-*.md`. Agents
  without subagents follow the same steps sequentially.

- Edit `.claude/skills/<skill>/SKILL.md`: Markdown with frontmatter (`name`, `description`).
  The `description` is what the agent uses to decide when to load the skill.
- New visual components go in `src/kit/` (not in a single reel) so every future reel can use them.
  Document their API in `reel-visuals/SKILL.md`.
- A new skill: create `.claude/skills/<name>/SKILL.md`, link it into `.agents/skills/`
  (`ln -s ../../.claude/skills/<name> .agents/skills/<name>`) and add it to the table in `AGENTS.md`.
