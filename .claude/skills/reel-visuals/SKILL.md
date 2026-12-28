---
name: reel-visuals
description: Diseña y programa las escenas animadas de un reel en Remotion con el kit de open-keyframes (cámara, despieces isométricos, rejillas, flujos de partículas, contadores, comparaciones, mascota, efectos de sonido), sincronizadas palabra por palabra con la voz. Úsalo dentro de /reel después de tener timeline.json.
---

# Visuales Full Visual con el kit

Entrada: `reels/<slug>/reel.json` (campo `visual` de cada beat) y
`public/reels/<slug>/timeline.json`. Salida: `src/reels/<slug>/index.tsx` y `scenes.tsx`.
Referencia de calidad: `src/reels/pantalla-tactil/` — léelo completo antes de empezar.

## Reglas de dirección (el porqué de cada una)

1. **Una imagen nueva por beat, un evento cada 1.5-3 s.** Evento = zoom de cámara, algo
   que entra, un Callout, un contador, un corte. Por qué: el cerebro deja de prestar
   atención a una imagen que no cambia en ~3 s; `qa.py` mide esto sobre el video.
2. **Ancla cada evento a una palabra**, nunca a segundos: `const t = w("rejilla")`.
   Por qué: la voz cambia al regenerarla (otro motor, otra velocidad) y las animaciones
   se reacomodan solas. Lo que se dice y lo que se ve llegan juntos (dual coding).
3. **Nada quieto**: la cámara tiene drift, el fondo se mueve, los objetos pulsan.
4. **Zonas seguras**: lo importante entre y=260 y y=1120. Los subtítulos viven en
   y≈1250. Nada importante en x>930 (botones de la app) ni abajo de y=1540.
5. **Muestra, no escribas**: el texto en pantalla lo ponen los subtítulos. En la escena
   usa como mucho etiquetas cortas (Tag, Callout de 1-2 palabras). Excepción: el gancho,
   que va en `KineticText` grande con `captions: false` en esa escena.
6. **Una sola cosa protagonista por momento**: atenúa, aleja o saca de cuadro lo demás
   (Spotlight, `focus` de LayerStack, cámara).
7. **Loop**: la última escena termina con el encuadre EXACTO del frame 0 del gancho
   (mismos objetos, misma cámara, sin texto). Usa las mismas constantes de posición.
8. **Original**: dibuja objetos genéricos en SVG; nunca logos, marcas, personajes ni
   productos reconocibles de terceros.

### Dirección de referencia para formato corto

Al planear los beats y al revisar el preview, aplica
[dirección visual para formato corto](references/short-form-visual-direction.md):
cómo escenificar cada beat (disparador, foco, estado inicial/final, evidencia), qué
animar en la palabra clave y qué revisar antes del render.

## Elige el estilo (antes de programar)

| estilo | cuándo | configuración |
|---|---|---|
| **studio** (por defecto) | tech, ciencia, negocios: el look minimalista de los explicadores más virales del formato | `palette: "studio"`, `background: "studio"`, `captions: { style: "studio" }` |
| neón | gaming, cripto, contenido más "energético" | `palette: "midnight"` / `ember` / `lab`, `background: "grid"`, subtítulos `pop` grandes abajo |

Referencias: `src/reels/pantalla-tactil/` (studio) y `src/reels/pantalla-tactil-neon/`
(mismo guion y voz, otro estilo; usa `source: "pantalla-tactil"`).

**Reglas del estilo studio** (por qué funciona: se ve "producido", no "plantilla"):
- Fondo casi negro, UN color de acento (azul), blanco y grises. Rojo solo para alertas.
- Subtítulos ARRIBA (y≈330): el protagonista vive entre y=520 y y=1480. No pongas nada
  importante arriba de y=480.
- En el guion, 1 palabra con `*énfasis*` por frase como máximo (una sola palabra, no frases):
  sale en el recuadro de selección; varias palabras seguidas salen en recuadros sueltos.
- Encuadre con subtítulos arriba: al hacer zoom, cuida que lo de arriba no suba de y≈480.
  Con `focusY=900`, el punto `y` de la key debe cumplir `y ≤ topeDelObjeto + 420 / zoom`
  (mira hacia un punto más alto en vez de centrar el objeto).
- Objetos con volumen: `Exploded3D` (3D real), `Asset` (imagen realista generada con
  `tools/image.py`) o SVG cuidado. Diagramas con línea fina dentro de `Window`.
- Datos técnicos en `MonoLabel` / `Terminal` (monoespaciada), números en `Gauge` o `Counter`.
- Momentos clave con `LightRays` detrás del objeto, no con colores chillones.
- Nada de `KineticText` grande: el texto lo ponen los subtítulos.

## Estructura de archivos

```tsx
// src/reels/<slug>/index.tsx
import { defineReel } from "../../kit";
import { Hook, Partes, Loop } from "./scenes";

export default defineReel({
  slug: "<slug>",                 // = slug de reel.json
  palette: "midnight",            // midnight | ember | lab | paper | objeto Palette propio
  background: "grid",             // grid | glow | dots | plain
  music: "music/bed.wav",         // o null; va a -20 dB bajo la voz
  musicVolume: 0.1,
  captions: { y: 1250, maxWords: 3, uppercase: true, style: "pop" },  // o false
  scenes: [
    { beats: "hook", Scene: Hook, captions: false },
    { beats: ["partes", "detalle"], Scene: Partes, transition: "zoom" },  // una escena puede cubrir varios beats
    { beats: "loop", Scene: Loop, transition: "cut" },
  ],
});
```

Transiciones de entrada: `cut` (por defecto en la 1ª), `zoom` (por defecto), `whip`,
`slide`, `flash`, `blur`. Usa `cut` cuando la escena nueva continúa la anterior
(mismos objetos), `zoom`/`blur` al entrar "dentro" de algo, `whip` para un giro o
contraste, `flash` para un impacto. Las que lo necesitan traen su efecto de sonido.

```tsx
// src/reels/<slug>/scenes.tsx
import React from "react";
import { Camera, Callout, ease, useScene, useTheme /* ... */ } from "../../kit";

export const Partes: React.FC = () => {
  const { frame, fps, dur, w, wAfter, wEnd, beatAt } = useScene();
  const t = useTheme();
  const abre = w("debajo");          // frame local donde se dice "debajo"
  return (
    <Camera keys={[{ f: 0, zoom: 1 }, { f: w("sensor"), x: 540, y: 600, zoom: 1.4 }]}>
      {/* objetos en coordenadas de "mundo" 1080x1920 */}
    </Camera>
  );
};
```

## API del hook `useScene()` (frames LOCALES de la escena)

| campo | qué es |
|---|---|
| `frame`, `fps`, `dur` | frame actual, 30, duración de la escena en frames |
| `w(palabra, n=0)` | frame donde empieza la n-ésima vez que se dice la palabra (prefijo, sin acentos/mayúsculas) |
| `wAfter(palabra, desdeFrame)` | primera aparición a partir de un frame (útil para palabras repetidas) |
| `wEnd(palabra, n=0)` | frame donde termina la palabra |
| `beatAt(id)`, `beatEnd(id)` | inicio/fin de un beat dentro de una escena multi-beat |

Si una palabra no existe, `w` devuelve el `fallback` y avisa en consola: revisa que
coincida con el texto del beat.

## Animación (src/kit/anim.ts)

- `ease(frame, [a, b], [from, to])`: interpolación suave con clamp. Base de todo.
- `pop(frame, fps, at)`: resorte 0→1 con rebote (entradas). `glide(...)`: sin rebote.
- `appear(frame, fps, at)`: estilo listo `{opacity, transform}`.
- `vanish(frame, at, len)`: 1→0 (salidas rápidas).
- `pulse(frame, periodo, fase)`: 0..1 cíclico (LEDs, energía, latidos).
- `hash(n)`: pseudoaleatorio determinista.
- **Prohibido**: `Math.random()`, `setTimeout`, `useEffect` para animar, transiciones/animaciones CSS.
  Por qué: Remotion renderiza frames sueltos en paralelo; todo debe ser función del frame.

## Componentes del kit (todos posicionados en coordenadas de mundo 1080x1920)

**Cámara y composición**
- `Camera keys={[{f, x, y, zoom, rot}]} drift={1}` — cada key: "en el frame f, el punto (x,y) queda en el centro de la zona de foco". El movimiento dura ≤ 20 frames y llega en `f`. Pon `f: w("palabra")`.
- `IsoScene ox oy scale` + `IsoBox` + `iso(x,y,z)` — escenas isométricas 2.5D.
- `LayerStack layers explodeAt focus focusAt gap w d labelX` — despiece por capas (de abajo hacia arriba). `Layer.pattern`: `grid` | `pixels` | `traces`.

**Texto**
- `KineticText text y size sync="voice"|"stagger" after` — texto grande que entra palabra por palabra con la voz. `*palabra*` en color.
- `Tag x y text at color` — pastilla corta (unidades, nombres).
- `Callout x y lx ly label sub at` — línea que señala un punto + etiqueta (trae sonido pop).
- `Highlight x y w h at` — rectángulo que se dibuja alrededor de algo.

**Datos**
- `Counter x y to from at len decimals prefix suffix label` — número que cuenta (sonido ding al terminar).
- `Compare items stats ats` — A vs B con barras por métrica; `ats[i] = w("métrica i")`.
- `ProgressRing x y at len label`.

**Movimiento y efectos**
- `FlowPath d at particles speed color dashed reverse until` — partículas por un path SVG (electrones, datos, calor).
- `Ripple x y at` (toques/señales), `Burst x y at` (chispa, "¡ajá!"), `Flash at`, `Shake at amount` (envuelve), `Spotlight x y r at until`, `Glow x y r`.
- `Verdict x y at kind="yes"|"no"` — ✓/✗ con sonido.

**Objetos** (originales en SVG; centro en x,y; `scale`)
- `Phone` (children = contenido de pantalla HTML), `Chip cores active label`, `Battery level charging="in"|"out"`,
  `Keycap press cutaway letter`, `ServerRack units load`, `Finger approach glove`.
- ¿Necesitas otro objeto (router, disco duro, satélite, neurona)? Dibújalo en `scenes.tsx`
  con el mismo estilo: SVG de formas simples, 2-3 tonos del color con `shade()`, borde
  `alpha(t.fg, .25)`, brillo `drop-shadow` en lo activo, partes que se muevan con el frame.
  Si sirve para otros reels, muévelo a `src/kit/Devices.tsx`.

**Estilo studio** (`src/kit/Studio.tsx`, `src/kit/Three3D.tsx`)
- `Exploded3D parts labels explodeAt focus focusAt centerX centerY w d zoom spin labelX` — despiece 3D REAL (three.js) con
  material físico y luces de estudio; las etiquetas mono siguen a cada pieza. `Part3D`: `color h metal rough opacity emissive inset pattern("grid"|"chips")`.
  Necesita WebGL: en máquinas con GPU el render usa `angle` (rápido); sin GPU, `OK_GL=swangle` (más lento).
- `Stage3D camZ fov floorY` — escenario 3D del kit (luces de estudio, reflejos reales, sombras suaves,
  supersampling según el perfil de potencia). Mete ahí tus propios `<mesh>` en vez de crear otro `ThreeCanvas`.
- `Earbud3D centerX centerY scale rotY spin zoom glowOuter glowInner overlay` — auricular in-ear genérico 3D
  (cuerpo, punta de silicona, tallo, mic externo e interno que se iluminan). `overlay={(p) => ...}` recibe la
  posición en pantalla de `outer`, `inner`, `tip`, `center` para poner ondas o etiquetas encima.
- `Part3D.shape: "disc"` (despieces redondos: auriculares, bocinas, lentes) y `pattern: "rings"` (membranas, conos).
- `Window x y w h title at` — ventana tipo macOS; mete diagramas, rejillas o capturas dentro.
- `Terminal x y w lines=[{text, color, at}] title at` — logs/comandos que se escriben solos.
- `MonoLabel x y text sub at dot align` — etiqueta técnica que se teclea ("nginx :80 :443").
- `Gauge x y r value max label` — reloj/medidor con número (anima `value` con `lin`/`ease`).
- `LightRays x y at color` — rayos de luz radiales detrás del protagonista.
- `Asset src x y w at float glow kenBurns enter` — imagen de `public/` (objeto recortado, foto, render).
  Genera objetos con `python3 tools/image.py <slug> <nombre> "<objeto>"` (OpenAI, Replicate, fal o ComfyUI local + recorte con rembg).
- `Globe x y r spin pins arcs` — globo estilizado con meridianos, pines con etiqueta mono y arcos de conexión.
- `Card x y w h at tilt`, `SelectBox at` (el recuadro de selección, para usar en tus propios textos), `StudioBackdrop`.

**Sonido visible** (`src/kit/Wave.tsx`)
- `Wave x y w amp gain draw color seed rough speed fn` — onda de sonido que viaja. `gain=-1` la invierte
  (anti-ruido), `gain=0` la aplana (cancelación); anima `gain` con `ease()` para mostrar la inversión.
  `fn(u, frame)` para otra forma; `noiseSignal(u, frame, seed)` es la señal de ruido por defecto
  (suma dos `Wave` con `fn` para mostrar interferencia).
- `Spectrum x y w h levels colors labels` — barras graves→agudos (aislamiento, ecualizador, filtros).
- `ppgSignal(t)` / `pulseAt(frame, fps, bpm, phase)` — forma de onda de pulso (latido) e intensidad 0..1 por frame;
  úsalas con `Wave fn` para trazas de ritmo cardiaco o para hacer latir algo en sincronía.

**Caras** (`src/kit/Face.tsx`)
- `FaceScan x y scale pulse glitch scan rois labels pulseColor` — cara genérica tipo escáner (malla, rasgos de
  línea fina, puntos de referencia). `pulse=[frente, mejillaIzq, mejillaDer]` las hace "ruborizarse" (0..1);
  `rois` muestra cajas de detección; `glitch` añade cortes y separación RGB (contenido sintético/deepfake);
  `scan` es la línea de escaneo 0..1. `faceRegionPos(x, y, scale)` da la posición de cada región para
  anclar trazas, callouts o flujos. Original: no representa a ninguna persona real.

**Calidad según la PC** (`getQuality()`, `qn(n)`): el perfil de potencia llega a las escenas.
`qn(40)` escala partículas/detalle (eco 0.6x, max 1.6x). Escenas con movimiento rápido: pon
`motionBlur: true` en su `SceneDef` y en `max` llevan motion blur real (cuesta 5x frames de render).
No condiciones la *coreografía* a la calidad: solo detalle y nitidez, el video debe contar lo mismo.

**Personaje**
- `Mascot x y scale mood look point enterAt` — "Bit", mascota original que habla sincronizada con la voz
  (moods: neutral, happy, surprised, thinking, sad). Úsala para reaccionar a un dato o en el loop,
  no en todas las escenas. Debe estar fuera de cuadro al final si el gancho no la tiene.

**Sonido**
- `Sfx name at volume` — whoosh, swoosh, pop, click, tick, ding, riser, boom, glitch, tap, zap, success, error.
  Un sonido por evento importante, volumen 0.2-0.5. Muchos componentes ya traen el suyo (`sfx={false}` para quitarlo).

**Tema**: `useTheme()` → `bg, bg2, fg, muted, line, accent, accent2, accent3, good, bad`.
`accent` = lo que se explica, `accent2` = contraste, `accent3` = números/énfasis.
Constantes: `W, H, FPS, SAFE, FOCUS, CAPTION_Y`.

## Técnicas de render y delegación (automático)

Catálogo completo: [técnicas de render](references/render-techniques.md). Cubre procedural
modeling, displacement, procedural noise, slope masking, normal maps, GPU instancing, PBR
materials, roughness map, ambient occlusion, subsurface scattering, shadow mapping, soft shadows,
image-based lighting, HDRI sky, volumetric light, raymarching, planar reflection, GPU particles,
procedural destruction (solo si aplica) y motion blur: qué idea pide cada una, cómo se aplica
con el kit, su costo por perfil y quién la implementa.

**Cuándo se activa:** siempre que algún beat tenga 3D (`Stage3D`, `Exploded3D`, `Earbud3D`) o un
efecto de luz, volumen, partículas o destrucción. Si el reel es solo SVG 2D, sáltalo.

**Reparto de trabajo** (el agente que sigue esta skill lo hace solo, sin preguntar):

| rol | agente (`.claude/agents/`) | modelo | hace |
|---|---|---|---|
| director de efectos | `fx-director` | el más capaz (`opus`) | elige técnicas por beat, escribe `reels/<slug>/fx-plan.json`, revisa y aprueba |
| implementador | `fx-implementer` | más pequeño (`sonnet`) | construye un componente nuevo en `src/kit/fx/` por tarea `standard` |
| ajustes | `fx-tweaker` | el más pequeño (`haiku`) | configura lo que el kit ya trae, tareas `small` |

Por qué así: elegir qué técnica cuenta mejor una idea, con qué presupuesto y en qué palabra, es
la decisión difícil y la que más cambia el resultado; implementar una tarea ya especificada no
necesita el modelo más caro, y en paralelo es más rápido. Para cambiar de modelo, edita el campo
`model` del agente.

1. Lanza `fx-director` con el slug. Espera `fx-plan.json`.
2. Lanza en paralelo un `fx-implementer` por cada tarea `standard` y un `fx-tweaker` por cada
   tarea `small`, pasándole a cada uno su tarea completa (id, file, spec, acceptance). El plan
   garantiza que dos tareas no tocan el mismo archivo.
3. Integra tú: exporta los componentes nuevos desde `src/kit/index.ts`, úsalos en
   `scenes.tsx` anclados a las palabras del plan (`integration`), `npx tsc --noEmit`.
4. Vuelve a llamar a `fx-director` con la lista de archivos para la revisión. Aplica sus cambios
   (o relanza al implementador de esa tarea) hasta que apruebe. Máximo 2 vueltas.
5. Sigue con el proceso normal (stills, render, QA).

**Agentes sin subagentes** (Codex, Cursor, Gemini, etc.): haz los mismos pasos tú en orden:
primero el plan completo con los criterios del director (`.claude/agents/fx-director.md`),
después cada tarea con las reglas de `fx-implementer.md` / `fx-tweaker.md`, y al final la
revisión.

## Proceso

1. Para cada beat escribe en un comentario: protagonista, palabras ancla → evento, cámara.
   Si hay 3D o efectos, primero el plan de técnicas (sección anterior).
2. Programa escena por escena. Reutiliza piezas entre escenas (la misma rejilla, el mismo teléfono):
   la continuidad visual se siente "producida" y es más barata de renderizar.
3. `npx tsc --noEmit` debe pasar.
4. Revisa con stills antes del render completo (rápido):
   `OK_BROWSER=/usr/bin/google-chrome npx remotion still src/index.ts <slug> out/<slug>/f.png --frame=N --scale=0.5`
   (OK_BROWSER solo si Remotion no pudo bajar su navegador). Mira el PNG con la herramienta de imágenes.
   Revisa sobre todo: texto cortado por bordes o por la cámara, cosas tapadas por los subtítulos,
   elementos encimados, contraste.
5. Si algo se corta al hacer zoom, saca los textos fijos (Tag, KineticText) FUERA de `<Camera>`.

## Errores comunes

- Callout/Tag dentro de la cámara con zoom → se cortan. Pon fuera los elementos "de interfaz".
- Remate en la última palabra del beat → dura 0.3 s en pantalla. Ánclalo a una palabra anterior
  o sube `pause` de ese beat a 0.4-0.5.
- Varias cosas entrando en el mismo frame → ninguna se lee. Escalona 4-8 frames.
- Escena vacía en la zona baja (y 900-1150) mientras arriba está saturado → baja o agranda el protagonista.
