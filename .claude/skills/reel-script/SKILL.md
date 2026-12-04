---
name: reel-script
description: Escribe el guion de un reel explicativo animado (reel.json) optimizado para retención: gancho de 3 segundos, beats de una idea, palabras clave para sincronizar animación, loop final y datos verificados con fuentes. Úsalo dentro de /reel o cuando pidan un guion de reel/TikTok/Short.
---

# Guion de retención (reel.json)

Lee primero `learnings.md` en la raíz: si dice que algo funciona o no en esta cuenta,
eso pesa más que las reglas generales de abajo.

## 1. Elige el ángulo antes de escribir

Un tema ("pantallas táctiles") no es un video. Un video es **una pregunta concreta con
una respuesta sorprendente** ("tu pantalla no siente tu dedo, siente tu electricidad").
Busca el dato contraintuitivo, la comparación inesperada o el "por qué" que nadie sabe.

Formatos que funcionan en Full Visual (elige uno y anótalo en `"format"`):

| formato | estructura de beats | ejemplo |
|---|---|---|
| cómo funciona | gancho → capas/partes → mecanismo → consecuencia sorprendente → loop | pantalla táctil, teclado, GPS |
| A vs B | gancho (la diferencia real no es la que crees) → 3 métricas → veredicto con matiz → loop | i5 vs i7, SSD vs HDD |
| por qué | gancho (pregunta) → causa oculta → prueba visual → implicación → loop | por qué la batería se degrada |
| mito o verdad | mito → veredicto (✓/✗) → explicación → el dato real → loop | ¿cargar de noche daña la batería? |
| qué pasa si | escenario extremo → paso 1 → paso 2 → desenlace → loop | qué pasa si un servidor se queda sin RAM |

## 2. El gancho (beat `hook`) — lo más importante del video

Por qué: la mayoría del público decide en 1-2 s si se queda. El gancho debe abrir una
pregunta que solo el resto del video cierra.

- ≤ 12 palabras, ≤ 3.5 s. Una frase (dos si la segunda remata).
- Sin saludos, sin "hoy te voy a explicar", sin contexto. Empieza en el conflicto.
- Tipos (anota en `"hook_type"` para que metrics.py aprenda cuál funciona):
  - `contradiccion`: "Tu pantalla no siente tu dedo."
  - `numero`: "Tu teclado revisa cada tecla 1000 veces por segundo."
  - `pregunta`: "¿Por qué un i7 puede ser más lento que un i5?"
  - `error`: "Estás cargando mal tu celular."
  - `visual`: la frase describe algo imposible que se está viendo.
- El visual del gancho se mueve desde el frame 0 y cumple la frase con una imagen.

## 3. Beats

- Un beat = una idea = una imagen nueva. 1-2 frases, ≤ 7 s (≈ 12-20 palabras).
- Total 30-60 s (90-170 palabras a ~170 palabras/min). Más largo solo si cada beat
  aporta algo nuevo; si dudas, corta.
- Cada beat debe contener **palabras ancla**: sustantivos o verbos concretos en los que
  la animación va a "golpear" (rejilla, condensador, roba, cien, centro). Escribe pensando
  en qué se ve cuando se dice cada ancla. Si no hay nada que mostrar, la frase sobra.
- Marca con `*asteriscos*` la palabra clave de cada frase (una sola palabra): en estilo studio
  sale en el recuadro de selección; en neón, en amarillo.
- Lenguaje hablado: frases cortas, segunda persona ("tu teclado"), verbos activos.
  Nada de "cabe destacar", "es importante mencionar".
- Números: el subtítulo puede decir "más de 100" pero si el TTS lo pronunciaría mal,
  agrega `"tts"` con la versión hablada ("más de cien").
- Tensión: cada beat debe dejar una pregunta pequeña para el siguiente
  ("...y aquí está el truco", "pero eso no explica X").

## 4. El loop (último beat `loop`)

Por qué: si el video se repite sin que se note, las plataformas lo cuentan como
re-visualización y la retención supera el 100 %.

- La última frase termina a medias y la PRIMERA frase del gancho la completa:
  "Así que la próxima vez que la toques, recuerda:" → "Tu pantalla no siente tu dedo."
- Pon `"pause": 0` en el último beat.
- En `"visual"` del loop anota que el último encuadre = primer encuadre del gancho.
- Nunca pidas seguir/likes dentro del video: va en el caption.

## 5. Verificación de datos (obligatoria)

Por qué: un dato falso en un explicador es lo que más comentarios negativos genera y
destruye la credibilidad de la cuenta.

- Cada número o afirmación técnica se verifica con WebSearch/WebFetch en fuentes
  primarias (fabricante, documentación, paper, Wikipedia con referencias).
- Pon las URLs en `"sources"`. Si no puedes verificar un dato, suavízalo
  ("cientos" en vez de "742") o elimínalo.

## 6. Formato de reels/<slug>/reel.json

```json
{
  "slug": "pantalla-tactil",
  "title": "Cómo sabe tu pantalla dónde la tocas",
  "lang": "es",
  "format": "como-funciona",
  "hook_type": "contradiccion",
  "voice": { "engine": "kokoro", "voice": "em_alex", "speed": 1.12, "pause": 0.1 },
  "beats": [
    { "id": "hook", "text": "Tu pantalla *no siente* tu dedo. Siente tu *electricidad.*",
      "visual": "Teléfono, dedo baja, chispa al tocar en 'electricidad'.", "pause": 0.15 },
    { "id": "capas", "text": "...", "visual": "..." },
    { "id": "loop", "text": "Así que la próxima vez que la toques, recuerda:", "visual": "Mismo encuadre que el gancho.", "pause": 0 }
  ],
  "cover": { "text": "Tu pantalla *NO* siente tu dedo", "at": 3.1 },
  "caption": "1-2 frases que agreguen algo (no repitan el gancho) + emoji. Puede llevar la pregunta para comentarios.",
  "hashtags": ["#tecnologia", "#comofunciona", "3-5 en total"],
  "sources": ["https://..."]
}
```

- `id`: corto, kebab o una palabra; los usa el código de escenas.
- `visual`: instrucción concreta para la etapa de visuales (qué objeto, qué pasa en qué palabra).
- `cover.text`: 3-6 palabras, distinto del caption; `*palabra*` sale en amarillo.

## Checklist antes de pasar a la voz

- [ ] El gancho se entiende sin sonido y sin contexto.
- [ ] Ningún beat > 20 palabras; cada beat tiene una imagen distinta en `visual`.
- [ ] Hay palabras ancla en cada beat y 1-3 `*énfasis*`.
- [ ] La última frase enlaza con la primera.
- [ ] Todos los datos tienen fuente.
