---
name: reel-publish
description: Prepara la carpeta de publicación de un reel ya aprobado por QA (video, portada, caption con hashtags, fuentes) y lo registra en metrics.csv. Úsalo al final de /reel o cuando pidan el caption, la portada o "dejarlo listo para subir".
---

# Dejar el reel listo para subir

```bash
python3 tools/publish.py <slug>          # exige QA ≥ 70 (usa --force bajo tu responsabilidad)
```

Crea en `out/<slug>/`: `video.mp4`, `cover.png`, `caption.txt`, `sources.txt`, `post.json`,
y agrega filas vacías a `metrics.csv` (una por plataforma) para llenarlas después.

## Caption (campo `caption` de reel.json)

- 1-2 frases. No repitas el gancho: agrega un dato extra o una pregunta que invite a
  comentar ("¿sabías que con un salchicha también funciona?"). Por qué: los comentarios
  y compartidos pesan más que los likes en la distribución.
- 3-5 hashtags: 1-2 amplios del nicho (#tecnologia), 2-3 específicos (#pantallatactil).
  Más hashtags no ayudan y se ve a spam.
- CTA solo aquí, nunca en el video (rompe el loop).

## Portada

Composición automática `<slug>-cover`: congela un frame (por defecto el final del gancho)
y pone `cover.text` encima. Ajusta `cover.at` (segundos) en reel.json para elegir el frame
más claro. Por qué: en el perfil la gente elige qué ver por la portada; 3-6 palabras
grandes + un objeto reconocible.

## Al entregar al usuario

Dile que suba desde la app del teléfono (TikTok, Instagram, YouTube) con el video y la
portada de la carpeta, pegue el caption, y que en 48-72 h anote las métricas con
`python3 tools/metrics.py add ...` (skill reel-metrics). No publiques ni automatices la
subida: las apps oficiales evitan penalizaciones y dejan elegir portada y audio nativos.
