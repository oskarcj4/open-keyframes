# Integrar open-keyframes con tu agente

open-keyframes no es una librería que se instala dentro de otro proyecto: es un **workspace**.
Las skills dependen del kit (`src/kit/`), de las herramientas (`tools/`) y de la estructura de
carpetas (`reels/`, `public/`, `out/`). Por eso el flujo es siempre el mismo:

```bash
git clone https://github.com/oskarcj4/open-keyframes.git && cd open-keyframes
bash tools/setup.sh            # Windows: powershell -ExecutionPolicy Bypass -File tools\setup.ps1
```

y abrir tu agente **dentro de esa carpeta**. Cada agente encuentra las instrucciones solo:

| agente | qué lee | cómo pedir un reel |
|---|---|---|
| **Claude Code** (CLI, escritorio, IDE) | `CLAUDE.md` → `AGENTS.md`; skills en `.claude/skills/` (se cargan solas) | `/reel cómo funciona el GPS` |
| **Codex CLI / Codex IDE** | `AGENTS.md`; skills en `.agents/skills/` | "usa la skill reel: cómo funciona el GPS" |
| **Cursor** | `.cursor/rules/open-keyframes.mdc` (siempre activa) y `AGENTS.md` | "haz un reel sobre cómo funciona el GPS" |
| **Gemini CLI** | `GEMINI.md` (importa `AGENTS.md`) | "haz un reel sobre cómo funciona el GPS" |
| **GitHub Copilot** (agent mode) | `.github/copilot-instructions.md` | "haz un reel sobre cómo funciona el GPS" |
| **Windsurf, Aider, otros** | `AGENTS.md` (si el agente no lo lee solo, pídele: "lee AGENTS.md") | "haz un reel sobre cómo funciona el GPS" |

Las skills `reel-*` viven en `.claude/skills/` y `.agents/skills/` las enlaza (symlinks),
para no mantener dos copias. Las skills de Remotion (`remotion-*`) vienen de
[remotion-dev/skills](https://github.com/remotion-dev/skills) (versión fijada en `skills-lock.json`).

> **Windows y symlinks:** clona con `git clone -c core.symlinks=true ...` y con el
> "Modo de desarrollador" activado; si no, los enlaces de `.agents/skills/` quedan como archivos
> de texto. Claude Code y Cursor no los necesitan (usan `.claude/skills/` y `AGENTS.md`).

## Primer uso: perfil de potencia

Antes del primer render, el agente te pregunta tres cosas y las guarda en `ok.config.json`
(un archivo por máquina, fuera de git):

1. **Potencia**: `eco` (la PC sigue usable), `balanced` (por defecto) o `max` (exprime CPU y GPU).
2. **GPU**: `auto`, `on` u `off`.
3. **Paralelismo**: `auto`, un número de pestañas de render o un porcentaje de núcleos.

También puedes hacerlo a mano:

```bash
node tools/power.mjs                                          # tu hardware y qué hace cada nivel
node tools/power.mjs --set power=max gpu=auto concurrency=auto
```

Aunque pidas `max`, `power.mjs` limita las pestañas a lo que cabe en la RAM libre en ese
momento: pasarse no acelera el render, solo hace que el sistema empiece a matar procesos
(incluido tu agente). `OK_FORCE=1` salta ese límite si sabes lo que haces.

## Pedirle trabajo al agente

- Un reel completo: `/reel <tema>` (o en lenguaje natural). Entrega `out/<slug>/` con
  `video.mp4`, `cover.png`, `caption.txt` y `sources.txt`.
- Solo una etapa: "escribe el guion de un reel sobre X" (`reel-script`), "regenera la voz más
  lenta" (`reel-voice`), "revisa el reel X" (`reel-qa`), "dame el caption" (`reel-publish`).
- Aprender de tus números: pega las métricas de TikTok/Instagram/YouTube y pide
  "registra estas métricas" (`reel-metrics`). Las conclusiones van a `learnings.md` y el
  siguiente guion las usa.

## Agregar tus propias skills o adaptar las existentes

- Edita `.claude/skills/<skill>/SKILL.md`: es Markdown con frontmatter (`name`, `description`).
  La `description` es lo que el agente usa para decidir cuándo cargar la skill.
- Componentes visuales nuevos van en `src/kit/` (no en el reel): así los usan todos los reels
  futuros. Documenta su API en `reel-visuals/SKILL.md`.
- Una skill nueva: crea `.claude/skills/<nombre>/SKILL.md`, enlázala en `.agents/skills/`
  (`ln -s ../../.claude/skills/<nombre> .agents/skills/<nombre>`) y agrégala a la tabla de `AGENTS.md`.
