# open-keyframes — instrucciones para agentes

Este repo convierte un tema en un reel explicativo animado (9:16, 30-60 s) listo para
subir a TikTok, Instagram Reels y YouTube Shorts. Funciona con cualquier agente que
lea archivos y ejecute comandos (Claude Code, Codex, Cursor, Gemini CLI, etc.).

Cuando el usuario pida un reel / TikTok / Short / video corto sobre un tema, sigue
`.claude/skills/reel/SKILL.md` y, en cada etapa, la skill que indica:

| etapa | skill |
|---|---|
| guion (reel.json) | `.claude/skills/reel-script/SKILL.md` |
| voz y tiempos | `.claude/skills/reel-voice/SKILL.md` |
| escenas Remotion | `.claude/skills/reel-visuals/SKILL.md` |
| técnicas de render 3D/efectos | `.claude/skills/reel-visuals/references/render-techniques.md` + agentes `.claude/agents/fx-*.md` |
| render + QA | `.claude/skills/reel-qa/SKILL.md` |
| publicación | `.claude/skills/reel-publish/SKILL.md` |
| métricas | `.claude/skills/reel-metrics/SKILL.md` |

Reglas duras:
- Todas las animaciones dependen solo del frame (`useCurrentFrame`), nunca de
  `Math.random`, timers o animaciones CSS.
- No dupliques componentes de `src/kit/`; extiéndelos.
- Verifica los datos con fuentes antes de ponerlos en un guion.
- No subas nada a redes sociales; deja los archivos en `out/<slug>/`.
- Primer uso: `bash tools/setup.sh` (Windows: `powershell -ExecutionPolicy Bypass -File tools\setup.ps1`; usa `python` en vez de `python3`).
- Potencia: antes del primer render, si no existe `ok.config.json`, pregunta al usuario
  nivel (`eco`/`balanced`/`max`), si tiene GPU (`auto`/`on`/`off`) y paralelismo (`auto`/número/%),
  y guárdalo con `node tools/power.mjs --set ...` (detalle en la skill `reel`).
- Sin GPU y con escenas 3D: no hagas el render completo sin avisar; revisa con stills y deja que el usuario decida.
