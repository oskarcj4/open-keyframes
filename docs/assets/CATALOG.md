# Catálogo de assets 3D (candidatos, sin descargar)

Fuentes revisadas el 2026-12-04. Tamaños = GLTF con texturas de 1K / 2K (lo que se descarga).

## Fuentes

| fuente | licencia | acceso | estado |
|---|---|---|---|
| [Poly Haven](https://polyhaven.com) | CC0 (dominio público) según su política; la API no devuelve el campo `license`, confirmar en cada página | API pública `api.polyhaven.com` | **usable**, es la fuente principal |
| Sketchfab | varía por modelo | API con filtro CC0 | **descartada para tecnología**: el filtro devuelve estatuas y figuras religiosas |
| Kenney | CC0 | web (sin API probada) | pendiente de verificar |
| ambientCG | CC0 (texturas PBR) | web (redirige, sin API probada) | pendiente de verificar |
| Poly Pizza | CC-BY / CC0 por modelo | no respondió | no accesible ahora |

## Modelos de tecnología (Poly Haven)

Pedidos como "electrónica / tecnología" para el nicho de reels.

| id | nombre | 1K | 2K | para qué |
|---|---|---|---|---|
| `Television_01` | Television 01 | 0.5 MB | 1.6 MB | pantallas, monitores (ligero) |
| `lightbulb_led` | Lightbulb LED | 1.2 MB | 3.8 MB | luz, eficiencia |
| `gamepad` | Gamepad | 1.3 MB | 4.0 MB | control, input |
| `retro_multimeter` | Retro Multimeter | 1.4 MB | 4.2 MB | medición, electricidad |
| `security_camera_02` | Security Camera 02 | 1.7 MB | 5.4 MB | cámaras, visión por computadora |
| `classic_laptop` | Classic Laptop | 2.2 MB | 5.9 MB | computadora portátil |
| `Camera_01` | Camera 01 | 2.4 MB | 6.2 MB | cámara fotográfica |
| `digital_wrist_watch` | Digital Wrist Watch | 2.2 MB | 6.2 MB | wearables, sensores de pulso |
| `gaming_console` | Gaming Console | 3.0 MB | 7.0 MB | consola (autor: Sean Buckley) |
| `boombox` | Boombox | 3.1 MB | 9.1 MB | audio, bocinas |
| `circuit_board` | Circuit Board | 3.3 MB | 9.9 MB | chips, PCB (útil para despieces) |
| `vintage_video_camera` | Vintage Video Camera | 2.7 MB | 8.1 MB | cámaras (estilo retro) |

**No hay en Poly Haven:** smartphone, auricular in-ear, router, GPU, servidor, chip aislado. Esos hay que
buscarlos en otra fuente con licencia verificada o modelarlos en Blender.

## HDRIs de estudio (Poly Haven, iluminación y reflejos)

| id | nombre | descargas | para qué |
|---|---|---|---|
| `brown_photostudio_02` | Brown Photostudio 02 | 788 k | estudio cálido, reflejos suaves |
| `studio_small_09` | Studio Small 09 | 717 k | estudio neutro, el mejor para el look "studio" |
| `studio_small_08` | Studio Small 08 | 602 k | alternativa neutra |
| `studio_small_03` | Studio Small 03 | 590 k | alternativa |

## Recomendación inicial

1. **Descargar primero**: `studio_small_09` (HDRI), `circuit_board`, `security_camera_02`,
   `gaming_console` y `Television_01`, todos en 2K para la calidad. Total aprox. 40 MB.
2. **Modelar en Blender**: smartphone, auricular, router, GPU. Son formas simples y
   tienen mejor resultado que un modelo genérico mal escalado.
3. **Verificar licencias** de Kenney y ambientCG antes de usarlas.

## Antes de descargar

- Guardar en `public/assets/polyhaven/<id>/` con un `ATTRIBUTION.md` por asset (fuente, autor, licencia, URL).
- Ninguno de estos assets se sube a git si pesan mucho: se puede ignorar `public/assets/` y
  dejar un script que los descargue (`tools/fetch-assets.mjs`).

## Modelos de los ejemplos de three.js (`examples/models/gltf`, repo mrdoob/three.js)

Cada modelo tiene su propia licencia (la del repo es MIT, pero los modelos son de sus autores). Verificar antes de usar.

| archivo | tamaño | relevancia para el nicho | licencia |
|---|---|---|---|
| `LittlestTokyo.glb` | 4.1 MB | escenario urbano (descargado) | CC BY, Glen Fox |
| `BoomBox.glb` | 2.3 MB | audio, bocinas | **sin licencia verificada**: instalado en `public/assets/unverified/` (no se sube) |
| `facecap.glb` | 0.3 MB | cara con blendshapes (deepfakes, expresiones) | **sin licencia verificada** (crédito: Face Cap, bannaflak.com): en `unverified/` |
| `rolex.glb` | 1.3 MB | reloj (wearables, pulso) | **sin licencia verificada**: en `unverified/` |
| `ferrari.glb` | 1.7 MB | objeto de referencia | pendiente |
| `steampunk_camera.glb` | 4.0 MB | cámara | pendiente |
| `space_ship_hallway.glb` | 2.9 MB | escenario tecnológico | CC BY 4.0, yeeyeeman (instalado en `threejs/space-ship-hallway/`) |
| `readyplayer.me.glb` | 1.8 MB | avatar humano | pendiente |
| `Xbot.glb`, `Soldier.glb`, `Michelle.glb` | 2–3 MB | personajes animados (rigs) | pendiente |
| `ShaderBall.glb` | 1.4 MB | prueba de materiales | pendiente |

El resto (~25 modelos) son objetos de prueba de materiales o escenas; no se listan aquí.
