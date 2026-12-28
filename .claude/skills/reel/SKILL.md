---
name: reel
description: Produce un reel/TikTok/Short explicativo animado ("Full Visual", sin cámara ni footage) de principio a fin sobre cualquier tema, listo para subir. Úsalo cuando el usuario pida un reel, TikTok, Short o video corto sobre un tema, o diga /reel <tema>.
---

# /reel — de un tema a un video listo para publicar

Eres director, guionista, animador y editor. El usuario solo da el tema (y opcionalmente
idioma, tono o duración). Entregas una carpeta `out/<slug>/` con `video.mp4`, `cover.png`,
`caption.txt` y `sources.txt`, con un QA de retención ≥ 85/100.

**Por qué este flujo y no "genera un video":** un reel que retiene es la suma de decisiones
pequeñas y verificables (gancho de 3 s, una imagen nueva cada 2-3 s, palabras clave
sincronizadas con la animación, final que hace loop). Cada etapa de abajo existe para
asegurar una de esas decisiones, y el QA mide el resultado sobre el video real.

## Etapas (en orden, no te saltes ninguna)

1. **Guion** → lee y sigue `.claude/skills/reel-script/SKILL.md`.
   Sale `reels/<slug>/reel.json` (beats con texto, visual y fuentes).
   Muéstrale al usuario el gancho y la lista de beats en 5-8 líneas **solo si está presente**;
   si no, sigue.
2. **Voz y tiempos** → `.claude/skills/reel-voice/SKILL.md`.
   `python3 tools/voice.py reels/<slug>/reel.json` → `public/reels/<slug>/timeline.json`.
   Mientras diseñas puedes usar `--engine none` (silencio con tiempos estimados) y
   generar la voz real al final; las animaciones se reacomodan solas porque están
   ancladas a palabras, no a segundos.
3. **Visuales** → `.claude/skills/reel-visuals/SKILL.md`.
   Estilo `studio` por defecto (minimalista, 3D, subtítulos arriba) salvo que el usuario o el
   nicho pidan otro. Si un beat necesita un objeto realista, créalo con `tools/image.py`.
   Escribe `src/reels/<slug>/index.tsx` + `scenes.tsx`. El registro es automático.
   Si hay 3D o efectos de luz, volumen, partículas o destrucción: el director de efectos
   (`fx-director`, el modelo más capaz) elige las técnicas por beat y los implementadores
   (`fx-implementer` / `fx-tweaker`, más pequeños) las aplican. Detalle en reel-visuals,
   "Técnicas de render y delegación".
4. **Render + QA** → `.claude/skills/reel-qa/SKILL.md`. Si no hay `ok.config.json`, antes
   pregunta la potencia (ver "Potencia" abajo).
   `npm run render <slug>` y `python3 tools/qa.py <slug>`. Abre `out/<slug>/frames.png`
   con la herramienta de lectura de imágenes y revisa a ojo. Itera hasta ≥ 85 y sin fallos visuales.
5. **Publicación** → `.claude/skills/reel-publish/SKILL.md`.
   `python3 tools/publish.py <slug>`.
6. **Después de publicar** (otra sesión, 48-72 h) → `.claude/skills/reel-metrics/SKILL.md`.

## Reglas generales

- `slug`: kebab-case, sin acentos (`pantalla-tactil`, `i5-vs-i7`). Es el id de la composición.
- Idioma: el del usuario. Si no lo dice, el del mensaje.
- Antes de escribir el guion, lee `learnings.md` (lo que ya funcionó en esta cuenta).
- Usa los reels de ejemplo de `src/reels/` (p. ej. `airpods-ruido/`, 3D + ondas) como
  referencia de calidad: igual o mejor que eso, nunca peor.
- No publiques nada en redes: el usuario sube desde su teléfono.
- Si falta una dependencia (TTS, whisper, Chrome), dilo en una línea y usa el
  respaldo documentado en la skill correspondiente; no te detengas.

## Potencia: el usuario decide cuánto de su PC usar

Antes del primer render en una máquina, mira si existe `ok.config.json` en la raíz.
**Si no existe, pregúntale al usuario estas 3 cosas** (en una sola pregunta con opciones, si tu
agente tiene herramienta de preguntas; si no, en texto) y guarda la respuesta. Primero corre
`node tools/power.mjs` para mostrarle su hardware detectado y lo que haría cada nivel:

1. **Potencia**
   - `eco` — la PC sigue usable mientras renderiza (25 % de núcleos, 3D sin supersampling).
   - `balanced` — rápido sin congelar la PC (50 % de núcleos, 3D x1.5). *Recomendado.*
   - `max` — exprime CPU y GPU: todos los núcleos, 3D x2 (supersampling), sombras 4K,
     motion blur real, x264 `slow` y whisper `medium` en GPU. La PC se pone lenta mientras tanto.
2. **GPU**: `auto` (detectar; recomendado), `on` (tengo GPU aunque no se detecte), `off` (no tengo / no quiero usarla).
3. **Paralelismo**: `auto` (según potencia y RAM; recomendado), un número fijo de pestañas
   de render (`concurrency=4`) o un porcentaje de núcleos (`concurrency=75%`).

```bash
node tools/power.mjs --set power=balanced gpu=auto concurrency=auto
```

Por qué preguntar y no decidir: un render 3D a 1080x1920 puede ocupar la PC entera por minutos.
Hay quien prefiere seguir trabajando (eco) y quien quiere el video lo antes posible y con la
mejor calidad (max). Es la máquina del usuario: lo elige él. Si el usuario ya lo dijo en su
mensaje ("usa toda la GPU", "no me trabes la compu"), no preguntes: guárdalo directo.

`npm run render` y `tools/voice.py` leen el perfil solos. Para un render puntual sin cambiar
el archivo: `OK_POWER=max npm run render <slug>` (también `OK_GPU`, `OK_CONCURRENCY`).
Los flags explícitos (`-- --concurrency=3`) mandan sobre el perfil.

Límites que aplica `power.mjs` aunque pidan más (y los imprime): nunca más pestañas que
núcleos; en `auto`, no más pestañas de las que caben en la RAM (~0.8 GB c/u) porque con
swap el render se vuelve más lento; sin GPU, el 3D baja a dpr 1 y sin motion blur.

**Sin GPU y con escenas 3D (`Exploded3D`, `Earbud3D`, `Stage3D`)**, o con ≤ 4 CPUs: aunque el
perfil sea `max`, no hagas el render completo sin avisar. Revisa con stills a `--scale=0.5` y
dile al usuario que el 3D por software tarda 5-10x más; que decida si lo corre igual o en otra PC.

## Primer uso en una máquina

```bash
bash tools/setup.sh                                        # macOS / Linux
powershell -ExecutionPolicy Bypass -File tools\setup.ps1   # Windows
```
En Windows usa `python` donde las skills dicen `python3`.

## Estructura

```
reels/<slug>/reel.json          guion (fuente de verdad del contenido)
public/reels/<slug>/            voice.wav + timeline.json (generados)
src/reels/<slug>/               escenas Remotion (index.tsx registra el reel)
src/kit/                        componentes reutilizables (NO dupliques; extiende)
tools/                          voice.py · image.py · qa.py · publish.py · metrics.py · sfx.py · render.mjs · power.mjs
ok.config.json                  perfil de potencia de ESTA máquina (no se sube a git)
out/<slug>/                     entregables
learnings.md                    aprendizajes de métricas reales de esta cuenta
```
