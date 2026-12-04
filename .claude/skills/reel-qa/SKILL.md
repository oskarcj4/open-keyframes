---
name: reel-qa
description: Renderiza un reel y lo revisa antes de publicar con el puntaje de retención de tools/qa.py (gancho, ritmo visual, ritmo de voz, loop, volumen) y revisión visual de la hoja de contacto; itera hasta 85/100. Úsalo dentro de /reel o cuando pidan revisar o mejorar un reel ya hecho.
---

# Render + QA de retención

```bash
node tools/power.mjs             # perfil de potencia (si no hay ok.config.json, pregúntalo: ver skill reel)
npm run render <slug>            # → out/<slug>/video.mp4  (1080x1920, H.264; CRF/preset/paralelismo según perfil)
python3 tools/qa.py <slug>       # → puntaje, qa.json y frames.png
```

Si el render falla porque Remotion no puede descargar su Chrome, `tools/render.mjs`
busca uno instalado; también puedes forzarlo con `OK_BROWSER=/ruta/a/chrome`.
Para revisar rápido antes del render completo: `npm run render <slug> -- --scale=0.5`
(o `OK_POWER=eco` para no ocupar la PC en las vueltas de prueba y `max` solo en el final).
Escenas 3D (`Exploded3D`): la GPU se detecta sola (Linux+NVIDIA → Chrome for Testing + `angle-egl`;
Windows/macOS → `angle`; sin GPU → `swangle`). Comprueba con `npx remotion gpu`; si no dice
"Hardware accelerated", prueba `OK_GL=vulkan`. Sin GPU, no hagas el render completo: avisa al usuario.

## Qué mide qa.py y por qué

| check | peso | por qué importa |
|---|---|---|
| ritmo visual: cambio fuerte cada ≤3 s | 20 | sin eventos el espectador desliza; es la causa #1 de caída a mitad de video |
| nunca congelado (>1 s sin movimiento) | 10 | un frame quieto se percibe como "se trabó" |
| movimiento desde el frame 0 | 10 | el primer frame decide el swipe |
| voz inmediata (<0.3 s) | 5 | el silencio inicial se lee como video vacío |
| gancho ≤3.5 s y ≤12 palabras | 10 | la promesa tiene que llegar antes del segundo 3 |
| 150-195 palabras/min | 10 | lento aburre, muy rápido no se entiende |
| sin silencios >0.6 s | 5 | huecos = puntos de salida |
| beats ≤7.5 s | 5 | una idea por imagen |
| duración 20-75 s | 10 | rango donde los explicadores completan más |
| loop (último ≈ primer frame) | 10 | la repetición suma tiempo de visualización |
| volumen −16 a −12 LUFS | 5 | muy bajo pierde frente al video anterior del feed |
| sin CTA dentro del video | 5 | "sígueme" al final corta el loop |

Umbral: **≥85 listo**, 70-84 corregir lo marcado, <70 no publicar.
Nota: con `--engine none` el check de volumen falla (no hay voz); es esperado al maquetar.

## Revisión a ojo (obligatoria, el puntaje no ve todo)

Abre `out/<slug>/frames.png` con la herramienta de lectura de imágenes (un cuadro por beat
+ inicio y final). Busca y corrige:

- texto cortado por los bordes o por el zoom de cámara;
- etiquetas o subtítulos encimados con el protagonista;
- algo importante abajo de y=1540 o a la derecha de x=930 (lo tapa la interfaz de la app);
- subtítulos con palabras pegadas o de más de 2 líneas;
- escenas donde no se entiende qué mirar (demasiados elementos a la vez);
- el primer y el último cuadro deben verse casi iguales.

Para mirar un momento puntual: `ffmpeg -ss 12.3 -i out/<slug>/video.mp4 -frames:v 1 /tmp/f.png`.

## Iterar

1. Arregla lo que marque qa.py (cada falla trae su "→" con la corrección sugerida).
2. Si cambiaste el guion: `tools/voice.py` otra vez (solo re-sintetiza lo cambiado).
3. Re-render y re-QA. Máximo 3 vueltas; si sigue < 85, explica al usuario qué falta y por qué.
