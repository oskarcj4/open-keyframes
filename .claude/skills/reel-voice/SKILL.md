---
name: reel-voice
description: Genera la voz en off de un reel y los tiempos de cada palabra (timeline.json) con TTS local o en la nube y alineación con whisper. Úsalo dentro de /reel después del guion, o cuando haya que cambiar voz, velocidad o pronunciación.
---

# Voz y tiempos por palabra

```bash
python3 tools/voice.py reels/<slug>/reel.json                 # usa voice.engine de reel.json
python3 tools/voice.py reels/<slug>/reel.json --engine none   # maqueta sin voz (tiempos estimados)
```

Genera `public/reels/<slug>/voice.wav` (−14 LUFS, compresión suave) y `timeline.json`
(inicio/fin de cada beat y de cada palabra). Solo re-sintetiza los beats que cambiaron
(caché en `reels/<slug>/.cache/`), así que iterar el guion es barato.

## Elegir motor (`voice.engine` en reel.json o `--engine`)

| motor | costo | calidad ES | requisitos | cuándo |
|---|---|---|---|---|
| `kokoro-onnx` | gratis, local | buena | `pip install kokoro-onnx soundfile` (modelo ~120 MB de GitHub, automático) | **por defecto**; sin PyTorch, corre bien en CPU |
| `kokoro` | gratis, local | buena | `pip install kokoro soundfile` + `espeak-ng` | versión PyTorch, más rápida con GPU |
| `piper` | gratis, local | buena | binario `piper` + modelo `.onnx` (`PIPER_MODEL`) | máquinas sin Python pesado |
| `edge` | gratis, nube | muy buena | `pip install edge-tts`, internet | mejor voz gratis en español (`es-MX-JorgeNeural`, `es-MX-DaliaNeural`) |
| `elevenlabs` | pago | excelente / clonación | `ELEVENLABS_API_KEY`, `--voice <voice_id>` | cuenta seria, voz propia clonada |
| `say` | gratis | media | macOS | prueba rápida en Mac |
| `none` | — | — | — | maquetar visuales antes de tener voz |

Voces Kokoro en español: `em_alex` (hombre), `ef_dora` (mujer), `em_santa`.
Si el motor configurado falla por dependencias, dilo en una línea y usa el siguiente
disponible (kokoro-onnx → edge → piper → say), o `none` para seguir con los visuales.

## Velocidad y ritmo

- `speed` 1.08-1.18. Objetivo: 160-185 palabras/min (voice.py lo imprime).
  Por qué: los explicadores que retienen van algo más rápido que una conversación;
  demasiado rápido (>200) se pierde y obliga a repetir.
- `pause` por beat: 0.08-0.15 normal; 0.3-0.5 después de un remate que necesita verse;
  0 en el último beat (loop).

## Pronunciación

Usa `"tts"` en el beat cuando lo que se dice difiere de lo que se lee:
- números y unidades: `"text": "100 Hz"`, `"tts": "cien hercios"`
- siglas: `"text": "SSD"`, `"tts": "ese ese de"`; marcas de chip: `"i7"` → `"i siete"`
- anglicismos: escribe la pronunciación en `tts` si el motor la destroza.
Los subtítulos siguen saliendo de `text`; los tiempos se reparten igual.

## Alineación

Con `faster-whisper` instalado (`pip install faster-whisper`), los tiempos de palabra
vienen del audio real (modelo `small` por defecto, `OK_WHISPER=medium` para más precisión).
Sin whisper, se estiman por longitud de palabra dentro de cada beat: suficiente para
maquetar, pero instala whisper antes del render final porque los subtítulos y las
animaciones ancladas se sienten "adelantados" con la estimación.

Después de regenerar la voz NO hace falta tocar las escenas: están ancladas a palabras.
Solo vuelve a renderizar.
