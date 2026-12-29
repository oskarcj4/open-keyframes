---
name: reel-media
description: Genera fotos y clips realistas con IA (imagen y imagen→vídeo) para las tomas "hero" de un reel, con el proveedor que el usuario tenga (fal, Replicate, WaveSpeed, Gemini directo o el conector MCP de Dare). Úsala cuando un beat necesite realismo de foto de producto o de rodaje que el 3D del kit no alcanza.
---

# reel-media — tomas realistas con IA, sin depender de un proveedor

**Por qué existe:** el kit (3D en tiempo real, SVG, tipografía) es imbatible para diagramas,
etiquetas que siguen piezas y ritmo sincronizado con la voz, pero no llega a "foto". Los
modelos de imagen y vídeo sí, y fallan justo en lo otro (texto ilegible, piezas inventadas,
no saben de tiempos). Así que se combinan: **la IA hace el plano, Remotion hace el reel.**

## Cuándo usarla (y cuándo no)

| beat | herramienta |
|---|---|
| producto "bonito", ambiente, escena real, gancho visual | **reel-media** (foto → opcionalmente clip) |
| despiece técnico exacto, flujo de datos, comparación, cifra | kit (`Stage3D`, `Exploded3D`, `Data`, `Flow`…) |
| objeto suelto con fondo transparente para componer | `tools/image.py` (recorta con rembg) |

Regla de presupuesto por reel de 30-60 s: **3-6 fotos y 0-3 clips**. El resto, kit.
Un reel 100 % IA cuesta 5-10x más y retiene peor (no hay etiquetas que guíen la mirada).

## Elegir proveedor

1. Si el usuario dijo uno, ese.
2. Si no: `ok.config.json → media.provider`, o `OK_MEDIA_PROVIDER`, o `fal`.
3. **Dare**: si el conector MCP de Dare está activo y el usuario lo prefiere, no uses
   `tools/media.py`: usa sus herramientas (`image_estimate`/`image_create`,
   `video_estimate`/`video_create` con `imageInputMode: first_frame`, `generation_wait`) y
   descarga el resultado a `public/reels/<slug>/media/`. Dare cobra en créditos: muestra el
   presupuesto de `*_estimate` y pide permiso antes de crear.
4. **Manual (suscripción de consumo, 0 $ de API)**: si el usuario tiene un plan tipo Google AI
   Plus/Pro (Nano Banana en la app de Gemini, vídeo en Flow), escríbele los prompts listos para
   copiar (uno por toma, pidiendo "vertical 9:16" en el texto: un 1:1 recortado pierde casi la
   mitad de la resolución) y cuando te pase los archivos impórtalos con
   `python3 tools/media.py import <slug> <nombre> <archivo> --used-prompt "..."`.
   Estos planes no incluyen saldo de API: no sirven para `image`/`video` automáticos.
   Revisa cada imagen: algunas apps añaden una marca de agua visible.
5. Compara precios con `python3 tools/media.py models`. El mismo modelo puede costar distinto
   según el proveedor (p. ej. Kling 4.5 es más barato en Dare con plan anual que en fal).

Modelos marcados "sin verificar" en `tools/media-models.json`: antes del primer uso lee la
documentación del proveedor, corrige el `map`/`endpoint` y pon `"verified": true` con la fecha.

## Flujo

1. **Plan y coste, antes de gastar.** Lista las tomas (beat → foto/clip → modelo) y suma con
   `--estimate`. Enséñale al usuario el total en una línea y espera su OK. Nunca generes sin él:
   es su dinero.
2. **Barato por defecto.** Fotos a 1K y clips a 480p mientras se experimenta. Sube a 2K/4K o
   1080p solo la toma final aprobada por el usuario, y avísale del coste.
3. **Foto primero, siempre.** Genera la foto con `image` y mírala con la herramienta de lectura
   de imágenes. Solo cuando la foto está bien, anímala: un clip malo cuesta 10-40x una foto.
   ```
   python3 tools/media.py image <slug> hero-01 "<prompt>" --aspect 9:16
   ```
4. **Prompt de foto:** sujeto concreto + composición + luz + materiales + óptica. Ej.:
   "Studio product photograph, vertical. Generic glossy white stem earbuds floating above an
   open pill-shaped charging case, soft key light upper left, rim light, black seamless
   background, 100mm macro, f/8". El script añade "no logos, no text" (regla 8: nada de marcas).
   Deja aire arriba (subtítulos) y abajo (etiquetas): pide "subject in the middle third".
5. **Clip:** borrador barato primero si el modelo lo tiene (Kling `--vres 480p`); el prompt
   describe **solo el movimiento** ("slow orbit to the right, parts drift apart slightly").
   ```
   python3 tools/media.py video <slug> hero-01 "slow push-in, soft light sweep" \
     --start public/reels/<slug>/media/hero-01.png --seconds 5
   ```
6. **En la escena** (kit): `<Photo src="reels/<slug>/media/hero-01.png" zoom={0.08} />` o
   `<Footage src="reels/<slug>/media/hero-01.mp4" />`, y encima `MonoLabel`, `Callout`,
   subtítulos. La viñeta (`shade`) ya oscurece arriba y abajo para que se lea el texto.
7. Todo queda registrado en `public/reels/<slug>/media/media.json` (prompt, modelo, coste):
   sirve para repetir una toma y para `sources.txt` ("imágenes generadas con IA").

## Reglas

- Nada de marcas, logos, personas reales ni estilos de artistas vivos en los prompts.
- Si el reel explica cómo funciona algo, la toma IA es decorativa: los datos y las piezas que
  se nombran deben verse en el kit (la IA puede inventarlas).
- Publicaciones: TikTok, Instagram y YouTube piden marcar el contenido generado con IA
  realista. Anótalo en `caption.txt` para que el usuario active la etiqueta al subir.
- Si falta la clave del proveedor: dilo en una línea, sigue con el kit y deja la toma
  pendiente en el plan; no bloquees el reel.
