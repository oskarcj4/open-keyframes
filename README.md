# open-keyframes

![versión](https://img.shields.io/badge/versión-1.0.0-0a84ff) ![licencia](https://img.shields.io/badge/licencia-MIT-30d158) ![Remotion](https://img.shields.io/badge/Remotion-4-ffffff)

**Skills open-source para que tu agente de código (Claude Code, Codex, Cursor, Gemini CLI…)
produzca reels explicativos animados — TikTok, Instagram Reels, YouTube Shorts — de punta a punta.**
Sin cámara, sin footage, sin editor de video. Tú das el tema; el agente investiga, escribe
el guion, genera la voz, anima cada escena sincronizada palabra por palabra, revisa la
retención y te deja la carpeta lista para subir desde el teléfono.

```
/reel cómo sabe tu pantalla dónde la tocas
```

→ `out/pantalla-tactil/` con `video.mp4` · `cover.png` · `caption.txt` · `sources.txt`

## Demo (v1.0.0)

*"Tus AirPods no bloquean el ruido. Lo borran con más ruido."* — 33.7 s, QA de retención 95/100,
renderizado con el perfil `max` en una RTX 3050 en 85 s.
[▶ Ver el video](docs/demo/airpods-ruido-v1.0.0.mp4) · código en [`src/reels/airpods-ruido/`](src/reels/airpods-ruido/)

![hoja de contacto del reel de ejemplo](docs/demo/airpods-ruido-v1.0.0-frames.png)

## Por qué existe

Los "packs" de pago de este formato venden instrucciones para un agente más plantillas.
Este repo hace lo mismo en abierto (MIT) y agrega lo que hace falta para repetir
resultados en vez de prometerlos:

| | packs de pago típicos | open-keyframes |
|---|---|---|
| precio | $39–$249 | gratis, MIT |
| motor | no se documenta | Remotion (React → MP4), código visible |
| sincronía voz ↔ animación | — | cada evento anclado a una **palabra** (`w("rejilla")`), sobrevive a cambiar la voz |
| voz | por tu cuenta | Kokoro (local, gratis, sin GPU), Piper, Edge, ElevenLabs; alineación con whisper |
| 3D | renders precocinados | despieces 3D reales con three.js, editables por código |
| sonido | — | 13 efectos + cama musical sintetizados (cero copyright) |
| control de calidad | — | `qa.py`: puntúa gancho, ritmo visual, palabras/min, loop y volumen **sobre el video real** |
| métricas | capturas de otras cuentas | `metrics.py`: tus números vs tu mediana, y qué decisiones se repiten en tus mejores reels |
| datos | — | el guion exige fuentes verificadas |

> Las vistas de un reel dependen sobre todo del nicho, la constancia y la cuenta. Ningún
> pack (este incluido) trae vistas. Lo que sí se puede controlar es la **retención**:
> gancho, ritmo, sincronía y loop. Eso es lo que este repo mide y optimiza.

## Inicio rápido

Requisitos: Node 18+, Python 3.10+, ffmpeg. Opcional: GPU (acelera el 3D y whisper; una RTX 3050 sobra).

```bash
git clone https://github.com/oskarcj4/open-keyframes.git && cd open-keyframes
bash tools/setup.sh                 # Windows: powershell -ExecutionPolicy Bypass -File tools\setup.ps1
npm run studio                      # mira los reels de ejemplo en el editor de Remotion
npm run render airpods-ruido        # render final (con GPU, el 3D va rápido)
```

La GPU para las escenas 3D se detecta sola en `remotion.config.ts`:

| sistema | modo | qué necesitas |
|---|---|---|
| Linux + NVIDIA | Chrome for Testing + `angle-egl` | driver NVIDIA (`nvidia-smi` debe responder) y las libs de Chrome (`setup.sh` te dice cuáles faltan) |
| Windows / macOS | `angle` | nada extra |
| Linux sin GPU | `swangle` (software) | nada, pero es lento: evita renders 3D largos |

### Cuánta potencia usar (tú eliges)

```bash
node tools/power.mjs                                         # tu hardware + qué hace cada nivel
node tools/power.mjs --set power=max gpu=auto concurrency=auto
```

| nivel | núcleos | 3D | codificación | whisper | para qué |
|---|---|---|---|---|---|
| `eco` | 25 % | x1, sombras 1K | x264 veryfast | base (CPU) | seguir usando la PC mientras renderiza |
| `balanced` (defecto) | 50 % | x1.5, sombras 2K, reflejos | x264 medium, CRF 18 | small | el día a día |
| `max` | 75 % | x2 supersampling, sombras 4K, motion blur | x264 slow, CRF 16 | medium (GPU) | exprimir la máquina para el render final |

`gpu=auto|on|off` (sin GPU el 3D baja de calidad solo) y `concurrency=auto|<n>|<n>%`.
El paralelismo siempre se limita a lo que cabe en la RAM libre (el 3D a x2 con motion blur
pesa ~1.3 GB por pestaña); pasarse no acelera, solo hace que el sistema mate procesos. Se guarda en
`ok.config.json` (por máquina, fuera de git). Para un render puntual: `OK_POWER=eco npm run render <slug>`.
El agente te lo pregunta la primera vez.

Verifica con `npx remotion gpu` (debe decir *WebGL: Hardware accelerated*). Si algo falla,
fuerza otro backend con `OK_GL=vulkan npm run render <slug>`. En Windows usa `python` donde dice `python3`.

## Usarlo con tu agente

Abre tu agente **dentro de la carpeta clonada**. Cada uno encuentra las instrucciones solo:

| agente | lee | cómo pedirlo |
|---|---|---|
| Claude Code | `CLAUDE.md`, `.claude/skills/` | `/reel <tema>` |
| Codex | `AGENTS.md`, `.agents/skills/` | "usa la skill reel: <tema>" |
| Cursor | `.cursor/rules/`, `AGENTS.md` | "haz un reel sobre <tema>" |
| Gemini CLI | `GEMINI.md` → `AGENTS.md` | "haz un reel sobre <tema>" |
| GitHub Copilot | `.github/copilot-instructions.md` | "haz un reel sobre <tema>" |
| otros (Windsurf, Aider…) | `AGENTS.md` | "lee AGENTS.md y haz un reel sobre <tema>" |

Guía completa (primer uso, perfil de potencia, adaptar o crear skills): [docs/AGENTES.md](docs/AGENTES.md).

Por ejemplo:

```
/reel por qué un i7 puede ser más lento que un i5
```

O a mano, etapa por etapa:

```bash
node tools/power.mjs                                        # perfil de potencia de tu PC
python3 tools/voice.py reels/pantalla-tactil/reel.json     # voz + tiempos por palabra
npm run render pantalla-tactil                              # → out/pantalla-tactil/video.mp4
python3 tools/qa.py pantalla-tactil                         # puntaje de retención + hoja de contacto
python3 tools/publish.py pantalla-tactil                    # portada, caption, registro de métricas
```

## Cómo funciona

```
tema ──► reel-script ──► reels/<slug>/reel.json   (gancho, beats, palabras ancla, loop, fuentes)
              │
              ▼
         reel-voice  ──► voice.wav + timeline.json (inicio/fin de cada palabra)
              │
              ▼
        reel-visuals ──► src/reels/<slug>/*.tsx    (escenas con el kit, ancladas a palabras)
              │
              ▼
          reel-qa    ──► video.mp4 + qa.json + frames.png  (itera hasta ≥85/100)
              │
              ▼
        reel-publish ──► cover.png, caption.txt, metrics.csv
              │
              ▼  (48-72 h después)
        reel-metrics ──► learnings.md  ──► (lo lee reel-script en el próximo guion)
```

Dos estilos incluidos, con el mismo guion y voz para comparar:
- **studio** (por defecto): minimalista casi negro, despieces **3D reales** (three.js), ventanas
  tipo macOS, terminales, medidores, etiquetas monoespaciadas y subtítulos arriba con recuadro
  de selección en la palabra clave. Objetos realistas opcionales con `tools/image.py`.
- **neón**: infografía isométrica con brillo, subtítulos grandes abajo.

El **kit** (`src/kit/`) trae: cámara virtual con zoom dirigido, escenario 3D de estudio
(`Stage3D`: reflejos reales, sombras suaves, supersampling según tu perfil), despieces 3D
en caja o disco, un auricular 3D genérico (`Earbud3D`), ondas de sonido y espectros
(`Wave`, `Spectrum`), despieces isométricos por capas, flujos de partículas, contadores,
comparaciones A vs B, callouts, chispas, ✓/✗, objetos tecnológicos en SVG (teléfono, chip,
batería, tecla mecánica, servidor, dedo), mascota original que habla con la voz, subtítulos
palabra por palabra, motion blur por escena y paletas de color.

## Estructura

```
.claude/skills/      reel · reel-script · reel-voice · reel-visuals · reel-qa · reel-publish · reel-metrics (+ remotion-*)
.agents/skills/      las mismas skills para Codex y agentes compatibles (symlinks)
AGENTS.md            instrucciones para cualquier agente (CLAUDE.md, GEMINI.md, Cursor y Copilot apuntan aquí)
docs/                guía de integración con agentes y demo de la v1.0.0
src/kit/             componentes reutilizables
src/reels/<slug>/    escenas de cada reel (registro automático)
reels/<slug>/        guiones (reel.json)
tools/               voice.py · image.py · qa.py · publish.py · metrics.py · sfx.py · render.mjs · power.mjs · setup.sh
ok.config.json       perfil de potencia de tu máquina (eco / balanced / max), fuera de git
learnings.md         lo que funciona en TU cuenta (se llena con métricas reales)
```

## Estado y límites conocidos (v1.0.0)

Funciona de punta a punta, pero la calidad visual todavía no está al nivel de los mejores
explicadores del formato: las cámaras 3D no cortan entre planos, los objetos 3D son geometría
simple sin texturas, las ondas son 2D sobre el 3D y algunos beats tienen pocos eventos
visuales. Es el foco de la siguiente versión. Ver [CHANGELOG.md](CHANGELOG.md).

## Contribuir

Lo más útil: nuevos objetos para el kit (`src/kit/Devices.tsx`), nuevos formatos de guion
(`reel-script`), nuevos checks de QA con evidencia, y reels de ejemplo en otros idiomas.

## Licencia

MIT. Las fuentes incluidas (Inter, Space Grotesk, JetBrains Mono) son OFL.
Los sonidos se generan por código y son parte del repo (MIT).
