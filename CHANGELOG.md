# Changelog

## 1.0.0 — 2026-12-03

Primera versión pública.

### Pipeline
- Skills `reel`, `reel-script`, `reel-voice`, `reel-visuals`, `reel-qa`, `reel-publish`, `reel-metrics`
  para ir de un tema a un video listo para subir, con QA de retención sobre el video real.
- Integración con Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot y cualquier agente que lea
  `AGENTS.md` (ver `docs/AGENTES.md`).

### Perfil de potencia
- `tools/power.mjs` y `ok.config.json`: niveles `eco` / `balanced` / `max`, GPU `auto|on|off` y
  paralelismo `auto|<n>|<n>%`. Lo usan el render (pestañas, preset x264, CRF, calidad 3D) y la voz
  (modelo y dispositivo de whisper). El agente lo pregunta antes del primer render.
- Límite de pestañas según la RAM libre en ese momento, contando supersampling y motion blur.

### Gráficos
- `Stage3D`: escenario 3D compartido con reflejos de estudio (PMREM), sombras suaves y supersampling.
- `Earbud3D` (auricular genérico), piezas `shape: "disc"` y `pattern: "rings"` en despieces 3D.
- `Wave`, `Spectrum`, `noiseSignal` para mostrar sonido, interferencia y cancelación.
- Fondo studio animado con grano y viñeta; motion blur opcional por escena (`motionBlur: true`).

### Correcciones
- Objetos 3D que desaparecían en algunos frames al generar el mapa de entorno durante el render.
- Whisper: lectura de audio con ffmpeg (evita una incompatibilidad de PyAV) y carga de las libs CUDA
  instaladas por pip; si la GPU falla, sigue en CPU.

### Ejemplos
- `airpods-ruido` (estudio, 3D + ondas, QA 95/100) y `pantalla-tactil` en dos estilos.
