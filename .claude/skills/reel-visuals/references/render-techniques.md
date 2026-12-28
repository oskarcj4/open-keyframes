# Técnicas de render: cuándo usar cada una y cómo se aplican

Este catálogo lo usa el **director de efectos** (agente `fx-director`, el modelo más capaz)
para decidir qué técnica necesita cada beat. Los **implementadores** (`fx-implementer` y
`fx-tweaker`, modelos más pequeños) aplican solo lo que el plan les asigna. El proceso
completo está en `SKILL.md` → "Técnicas de render y delegación".

## Reglas que valen para todas

1. **La técnica sirve a la idea del beat, no al revés.** Si el beat explica "la luz rebota",
   una técnica de luz es la protagonista; si explica un número, ninguna técnica 3D hace falta.
   Máximo **3 técnicas por beat** y **una dominante**. Un reel con todo encendido se ve a demo
   de motor, no a explicador.
2. **Todo depende solo del frame.** Cada shader recibe `uTime = frame / fps` como uniform,
   cada ruido usa una semilla fija y nada guarda estado entre frames. Remotion renderiza frames
   sueltos, en paralelo y en desorden: una simulación paso a paso (física, partículas con
   integración acumulada) da un resultado distinto en cada pestaña. Usa fórmulas cerradas:
   posición = f(semilla, t).
3. **El costo se ajusta al perfil, la coreografía no.** Usa `getQuality()` / `qn()` para
   resolución de sombras, pasos de raymarching, número de instancias y muestras. El video debe
   contar lo mismo en `eco` y en `max`; solo cambia la nitidez.
4. **Sin GPU (`swangle`) el 3D por software es 5-10x más lento.** Las técnicas marcadas
   "pesada" no se usan sin GPU salvo que el usuario lo acepte (regla de la skill `reel`).
5. **Componentes reutilizables.** Una técnica nueva se construye como componente en
   `src/kit/fx/<Nombre>.tsx` (exportado desde `src/kit/index.ts`) y se documenta en la tabla
   de abajo. Nunca dentro de un solo reel.
6. **Assets con licencia verificada.** Texturas PBR y HDRIs solo de fuentes marcadas "usable"
   en `docs/assets/CATALOG.md` (Poly Haven, CC0). Nada de `public/assets/unverified/`.

Leyenda de la columna **nivel**: `small` = la aplica `fx-tweaker` (configurar algo que el kit
ya trae); `standard` = la construye `fx-implementer` (código o shader nuevo). El director puede
subir el nivel si el caso es difícil.

## Mapa: qué idea pide qué técnica

| si el beat explica / necesita… | técnica dominante | apoyos típicos |
|---|---|---|
| luz que rebota, iluminación global, "la luz tiñe" | image-based lighting + PBR | soft shadows, ambient occlusion |
| rayos de sol, niebla, polvo, "god rays" | volumetric light | raymarching, procedural noise |
| nubes, humo, fluidos, cualquier medio que se atraviesa | raymarching | procedural noise, volumetric light |
| terreno, montañas, superficies orgánicas | procedural modeling + displacement | slope masking, normal maps |
| "miles de" objetos: multitudes, árboles, autos, partículas de datos | GPU instancing | procedural noise (variación) |
| chispas, lluvia, polvo, explosión, flujo de datos | GPU particles | motion blur, volumetric light |
| algo que se rompe, impacto, colapso | procedural destruction (**solo si aplica**) | GPU particles, motion blur |
| materiales que se reconocen (metal, plástico, vidrio, piel) | PBR materials | roughness map, normal maps |
| detalle fino sin geometría (rayones, poros, tornillos) | normal maps | roughness map, ambient occlusion |
| contacto y peso ("está apoyado", "está dentro") | ambient occlusion | soft shadows |
| hora del día, cielo, exteriores | HDRI sky | image-based lighting, shadow mapping |
| reflejos en agua, piso pulido, espejo | planar reflection | PBR (roughness baja) |
| piel, cera, hojas, mármol, luz que atraviesa | subsurface scattering | PBR, soft shadows |
| velocidad, golpe, movimiento rápido de cámara | motion blur | — |
| luz que se dobla al cruzar vidrio/agua, foco, imagen invertida | refraction ray tracing | PBR (vidrio), volumetric light (halo) |
| colores que se separan: prisma, arcoíris, aberración cromática | chromatic dispersion | refraction ray tracing, PBR |
| desenfoque, bokeh, profundidad de campo, "lo lejano se borra" | depth of field (CoC) | GPU instancing, procedural modeling (diafragma) |
| calor, temperatura, "cada vatio se vuelve calor" | vista térmica (pasada en color falso) | heat haze, GPU particles (columnas de calor) |
| aire, energía o datos que fluyen por un camino; caos que se ordena | GPU particles (`FlowParticles3D`) | post-processing (bloom) |
| chispa, cortocircuito, humo, ruido que se propaga | GPU particles (`SparkBurst3D`, `SmokePuffs3D`, `PulseRings3D`) | post-processing (exposición) |
| un mundo que crece ("del escritorio al datacenter"), maqueta, miniatura | procedural modeling + cámara continua (`camAt`, zoom logarítmico) | post-processing (tilt-shift), GPU instancing |
| comparar "antes fingido / ahora real" (rasterizado vs ray tracing) | dos versiones del mismo plano: shadow mapping duro vs soft shadows + IBL | planar reflection vs cubemap |

## Catálogo

### Geometría

| técnica | qué es (en una línea, para el guion) | cómo se aplica en el kit | costo | nivel |
|---|---|---|---|---|
| **procedural modeling** | la forma se genera con reglas y números, no a mano | `BufferGeometry` construida en `useMemo` con semilla fija (`hash`); para edificios/rocas, combinar primitivas con `mergeGeometries`. Ejemplo construido: `fx/ApertureIris` (diafragma de N láminas: geometría fija, solo cambian matrices; `irisRadius()` da el radio exacto para f/N). Construidos con piezas reutilizables (todas son función de sus props, sin estado): `fx/Hardware3D` (`PcTower3D`, `GpuModule3D` SXM con disipador que se levanta, `GpuTray3D` 2×4, `Server8U3D`, `Rack42U3D`; medidas en `HW`, `rackUnitY`, `serverSlotLocal`), `fx/Facility3D` (`Desk3D`, `Containment3D` que se arma, `Crac3D` en corte con serpentín, `HairDryer3D`, `Cable3D`/`Duct3D` por un camino de puntos), `fx/House3D` (`HouseCutaway3D`: casa de muñecas en corte, sótano, elevador `lift`, terreno por capas, poste, tablero con breaker), `fx/Utility3D` (`UpsCabinet3D`, `DieselGenerator3D` con vibración cerrada, `Condenser3D`, `TransferSwitch3D`), `fx/GpuFabric3D` (`MigSplit3D`: un dado partido en 7 con `migSliceAnchors` para anclar rótulos). Genérico `fx/Procedural.tsx` (por construir) | media | standard |
| **displacement** | un mapa de alturas empuja los vértices de verdad | `meshStandardMaterial displacementMap` + geometría con suficientes segmentos (`qn(256)`), o desplazar vértices en un shader con ruido. Animar `displacementScale` con `ease` | media-pesada (segmentos) | standard |
| **procedural noise** | ruido continuo que da variación natural | CPU: `@remotion/noise` (`noise2D/3D(seed, x, y, t)`) o `simplex-noise`; GPU: función simplex en GLSL con `uTime`. Siempre semilla fija | baja | small (CPU) / standard (GLSL) |
| **slope masking** | el material cambia según la inclinación (pasto en lo plano, roca en lo empinado) | en el shader: `slope = 1.0 - dot(normalize(vNormal), vec3(0,1,0))`, mezclar dos materiales con `smoothstep`. Va junto con displacement | baja | standard |
| **normal maps** | relieve falso por píxel: parece geometría sin serlo | `normalMap` + `normalScale` en `meshStandardMaterial`/`meshPhysicalMaterial`; textura PBR CC0 o generada con ruido en un `DataTexture` | baja | small |
| **GPU instancing** | una sola orden dibuja miles de copias | `<instancedMesh args={[geo, mat, n]}>` con matrices calculadas en `useMemo` (posición = f(i, semilla)); variación de color con `setColorAt`. `n = qn(base)`. Ejemplos: `fx/BokehField` (luces de fondo, un draw call; datos por atributos instanciados); `fx/RackHall3D` (1 000 racks en 11 draw calls: onda de aparición `reveal` en metros desde `origin`, barrido de luces `lights`, contención `aisles`, muros/cerchas `building` y exterior `campus`; matrices reescritas en `useLayoutEffect` en cada render). Para ocultar una instancia, escala 0 en los TRES ejes (ver lecciones) | baja (un draw call) | standard |

### Materiales

| técnica | qué es | cómo se aplica en el kit | costo | nivel |
|---|---|---|---|---|
| **PBR materials** | materiales con física real: color base, metal, rugosidad | ya existe: `Part3D` (`metal`, `rough`, `emissive`) y `meshPhysicalMaterial` (`clearcoat`, `transmission`, `sheen`). Funciona mejor con `envMap` del perfil. Vidrio óptico: `fx/GlassLens` (`GlassLens` con sagita real R1/R2/tc, `cutaway` para diagramas, `GlassBlock`, `LensObjective` con `explode`/`barrel`); en eco cae a vidrio translúcido barato. Sensor/banco: `fx/OpticBench` (`SensorPlane` con imagen SDF `flip`/`blur`/`fringe`, `OpticRail`, `BenchBackdrop` retícula para que la transmisión refracte algo). Hardware e instalaciones: `fx/Hardware3D`, `fx/Facility3D`, `fx/Utility3D` (aluminio anodizado, chapa perforada con `alphaMap`, vidrio templado, PCB procedural). Ojo: una `pointLight` a centímetros de un vidrio transparente con `envMapIntensity` alto lo vuelve blanco lechoso y tapa lo de adentro | baja | small |
| **roughness map** | qué partes brillan y cuáles son mate | `roughnessMap` (canal G si es un ORM empaquetado) en el mismo material PBR | baja | small |
| **ambient occlusion** | oscurece rincones y contactos donde llega menos luz | barato: `aoMap` (requiere `uv2`/segundo set de UV en three 0.170: `geometry.setAttribute('uv1', uv)`); dinámico: SSAO con `EffectComposer` + `SSAOPass` de `three/examples/jsm/postprocessing` (por agregar como pasada de `fx/PostFX`, que ya existe) | baja (mapa) / pesada (SSAO) | small (mapa) / standard (SSAO) |
| **subsurface scattering** | la luz entra en el material, se dispersa y sale teñida | aproximación: `meshPhysicalMaterial` con `transmission`, `thickness`, `attenuationColor`, `sheen`; mejor: término de "wrap lighting" + translucidez en `onBeforeCompile`. No hay SSS real en three | media | standard |

### Luz, sombra y cielo

| técnica | qué es | cómo se aplica en el kit | costo | nivel |
|---|---|---|---|---|
| **shadow mapping** | la escena se dibuja desde la luz para saber qué queda a la sombra | ya existe en `Stage3D`: `castShadow`/`receiveShadow`, tamaño = `getQuality().shadowMap`. Para mundos en metros: `Stage3D lighting="world"` (hemisferio + ambiente + sol con sombra ortográfica que sigue al encuadre de `view`; `light`, `keyColor`, `keyDir`, `envIntensity`). Para explicar la técnica, mostrar el mapa de profundidad en un `Window` | baja-media | small |
| **soft shadows** | bordes de sombra difusos, como con luz real de área | ya existe: `shadows="soft"` (PCSS) y `shadow-radius` en `Stage3D`. Subir el radio para luz nublada, bajarlo para sol directo | media | small |
| **image-based lighting** | una foto 360° de luz ilumina todo el objeto | ya existe: `StudioEnv` (PMREM de `RoomEnvironment`). Para un HDRI real: `RGBELoader`/`HDRLoader` + `PMREMGenerator.fromEquirectangular` en `fx/HdriEnv.tsx` (por construir; mismo patrón de `useLayoutEffect` + `gl.resetState()` que `StudioEnv`) | media (una vez) | small (estudio) / standard (HDRI) |
| **HDRI sky** | el cielo de fondo es la misma imagen que ilumina | `GroundedSkybox` de `three/examples/jsm/objects` con el HDRI de `HdriEnv`; o cielo físico con `Sky`/`SkyMesh` (parámetros `turbidity`, `rayleigh`, posición del sol animada con `ease`) | media | standard |
| **volumetric light** | rayos de luz visibles en aire con polvo o niebla | barato: conos con material aditivo y ruido animado; barato construido: halo aditivo de `fx/LightBeams3D` (`glow`) y jaulas de luz de `MigSplit3D` (`fx/GpuFabric3D`); real: raymarching de la luz dentro de un volumen (`fx/VolumetricLight.tsx`, por construir). En 2D/SVG existe `LightRays` | media-pesada | standard |
| **raymarching** | el rayo avanza a pasos dentro de un volumen y acumula densidad | shader en un `mesh` caja (`side: BackSide`) con pasos = `qn(48)`, densidad = ruido 3D con `uTime`; componente `fx/RaymarchVolume.tsx` (por construir). Para explicarlo en 2D: la escena `Rdr2` de `src/reels/gta6-motor/` | pesada | standard |
| **fog (perspectiva aérea)** | lo lejano se funde con el aire: da escala a lo grande | ya existe: `Stage3D fog={{ color, density }}` (FogExp2, animable por frame). ~0.0025 para naves de 100-200 m | baja | small |
| **planar reflection** | la escena se dibuja otra vez reflejada en un plano | `Reflector` de `three/examples/jsm/objects` (agua, piso, espejo), resolución × `dpr`; restaurar estado del renderer como en `StudioEnv` | media-pesada (dibuja dos veces) | standard |

### Movimiento y efectos

| técnica | qué es | cómo se aplica en el kit | costo | nivel |
|---|---|---|---|---|
| **GPU particles** | miles de puntos animados por la tarjeta gráfica | `points` + `ShaderMaterial`: cada partícula tiene semilla en un atributo y su posición se calcula en el vertex shader con `uTime` (fórmula cerrada, nada de integrar velocidad). Cantidad `qn(base)`. Construido para óptica: fotones de `fx/LightBeams3D` (`photons={{count, t: frame/fps}}`; posición cerrada por camino óptico, velocidad c/n por tramo: se apiñan dentro del vidrio). Genérico construido: `fx/GpuParticles` — `FlowParticles3D` (puntos que recorren caminos 3D: `chaos` mezcla caos→orden, `trail`, `progress`, `density`, colores a lo largo del camino; `pathPoint`/`pathLength`), `SparkBurst3D` (balística cerrada con piso y `repeat`), `SmokePuffs3D` (billboards; `burst` oscuro al arrancar), `PulseRings3D` (frentes de onda esféricos: sonido). Tubos de luz con textura que corre: `NvLinkMesh3D`, `LinkTube3D`, `nvlinkCurves` (`fx/GpuFabric3D`). En 2D existen `Burst` y `FlowPath` | media | standard |
| **procedural destruction** (**solo si aplica**) | el objeto se parte en fragmentos generados por reglas | **solo** cuando el beat trata de un impacto, una rotura o un colapso. Fragmentos precalculados (Voronoi aproximado con planos de corte y semilla fija); trayectoria balística cerrada `p = p0 + v·t + ½g·t²` y giro = f(t). Sin motor de física. `fx/Shatter.tsx` (por construir) | media-pesada | standard |
| **motion blur** | el movimiento rápido deja estela, como en una cámara real | ya existe: `motionBlur: true` en la `SceneDef` (usa `CameraMotionBlur`, muestras = `getQuality().motionBlur`; 0 en eco/balanced). Solo en escenas con movimiento rápido: multiplica el tiempo de render. Con 3D también multiplica la memoria de GPU: monta N copias del canvas (ver lecciones) | pesada | small |

### Post-proceso (`fx/PostFX`, dentro de `Stage3D`)

| técnica | qué es | cómo se aplica en el kit | costo | nivel |
|---|---|---|---|---|
| **post-processing (bloom HDR, tilt-shift, exposición, whiteout)** | el render se retoca como en una cámara: lo emisivo brilla, el borde se desenfoca (maqueta) | ya existe: `<PostFX t bloom={{strength}} tiltShift={{focusY, band, blur}} vignette exposure whiteout chroma grain />` como hijo de `Stage3D` (toma el render con `useFrame` prioridad 1). Tilt-shift = "esto es una maqueta"; `exposure` > 1 un instante = destello; `whiteout` 0→1→0 para cerrar un loop. En eco se apagan bloom y tilt | media | small |
| **heat haze** | el aire caliente dobla lo que se ve detrás | ya existe: `PostFX haze={[{ at, radius, height, strength }]}` (hasta 4 columnas, refracción en pantalla con ruido de `t`) | baja | small |
| **vista térmica (color falso)** | la cámara ve temperatura, no color | ya existe: `useThermalMaterial({ sources, ambient, t })` + `PostFX thermal={{ material, amount, direction }}` (segunda pasada con material de reemplazo a resolución reducida, barrido arriba/abajo, paleta `ironbow`) + `ThermalScale` 2D. Lo transparente/aditivo/con transmisión no entra en la pasada. Lo más caliente satura a blanco: números encima necesitan placa oscura | pesada (dibuja dos veces) | small |

### Óptica

| técnica | qué es | cómo se aplica en el kit | costo | nivel |
|---|---|---|---|---|
| **refraction ray tracing** | se sigue cada rayo y se dobla con la ley de Snell en cada superficie | ya existe: `fx/LightBeams3D` — `traceRay()` (intersección exacta esfera/plano + Snell vectorial, viñeta y TIR), `paraxialFocus()`, presets `LENS_SINGLET`/`LENS_ACHROMAT`/`SLAB`, generadores `parallelRays`/`fanRays`, `worldToScreen()` para anclar SVG/etiquetas. `<LightBeams3D progress stagger focusGlow>` dibuja cilindros instanciados. Ojo: con apertura/R grande hay aberración esférica real; para afirmar "todos se juntan en un punto" usar alturas de rayo ≤ ~0,4·R | baja | small |
| **chromatic dispersion** | el índice depende del color: el azul se dobla más que el rojo | ya existe: `iorAt()` (Cauchy ajustado a nd/Vd) + `spectrum` 0→1 y `boost` (exagera solo la dispersión; rotular "×N para que se vea") en `LightBeams3D`; `dispersion` del material en `GlassLens`; `fringe` en `SensorPlane`. El doblete `LENS_ACHROMAT` junta 486/656 nm | baja | small |
| **depth of field (CoC)** | lo que no está a la distancia de foco se ve como un disco (círculo de confusión) | ya existe: `fx/BokehField` (radio en mundo = punto + apertura·k·\|d−d_f\|, forma del diafragma con `blades`, borde y ojo de gato en max) para fondos de luces; `SensorPlane blur` para la imagen del sensor. DOF de escena completa con post-proceso (`BokehPass`): por agregar como pasada de `fx/PostFX` | baja (BokehField) / pesada (post) | small / standard |

Nota headless (angle-egl): en `BokehField` un uniform de `ShaderMaterial` llegaba a 0; se resolvió pasando todo por atributos instanciados. Si un shader nuevo sale negro/vacío solo en el render, probar ese patrón.

Cámara 3D en metros (`Three3D`): `Stage3D view={cam}` con `Cam3D` (`target`, `dist`, `yaw`, `pitch`, `fov`, `screenY`, `shake`); `camAt(keys, t, orbit)` interpola keys que llegan en su `t` (zoom logarítmico, sin estado) y `projectToScreen(p, cam)` / `pxPerMeter` anclan rótulos 2D al mundo. Un solo `World(g)` con `g` global hace invisibles los cortes entre escenas.

### Lecciones de render 3D (datacenter-gpu)

- **angle-egl pierde draw calls.** En Linux + NVIDIA, con `lighting="world"` (sol con sombra + varias `pointLight`) angle-egl dejó de dibujar objetos enteros en algunos frames, sin error en el log. Con `--gl=vulkan` (Chrome for Testing) sale completo. `tools/render.mjs` solo cambia de backend cuando el contexto no se crea, no cuando faltan objetos: si en un still desaparecen piezas, forzar `OK_GL=vulkan`.
- **Motion blur × pestañas × dpr agota la VRAM.** `CameraMotionBlur` monta una copia del subárbol por muestra, o sea un contexto WebGL más por muestra, cada uno con sus render targets HalfFloat del `PostFX` (≈0,5-0,7 GB por contexto a dpr 2). 3 pestañas × dpr 2 × 3 muestras con 1 000 racks se pasó de 8 GB: contexto WebGL perdido cerca del frame 1875. Con 3D pesado: motion blur solo con `--concurrency=1` o dpr 1; si no, sin motion blur (y lo dice el `index.tsx`).
- **Escala 0 en un solo eje = NaN = bloques negros.** El shader de instancing de three divide la normal por `dot(columna, columna)`; con `sy = 0` (p. ej. un muro de altura `H·b` con `b = 0`) la cara de arriba sigue teniendo área, su normal sale NaN y el bloom HalfFloat la esparce en bloques negros escalonados que tapan media pantalla (determinista: sale igual en cada render). Para ocultar: los tres ejes a 0, o `max(1e-4, …)`. Lo mismo vale para mallas sueltas con `scale` 0 en un eje.
- **`ShaderPass` clona los uniforms.** Una textura de render target pasada en el constructor queda en `null` (aviso `UniformsUtils: Textures of render targets cannot be cloned`). Asignarla después: `pass.uniforms.tX.value = rt.texture`.
- **Cámara continua: revisar a mitad de cada movimiento, no solo en las keys.** La trayectoria interpolada puede atravesar geometría (un ducto llenó el cuadro entero en un acercamiento). Ocultar lo que no participa del beat antes de mover la cámara.

## Presupuesto por perfil

| perfil | técnicas "pesadas" por escena | notas |
|---|---|---|
| `eco` | 0 | sustituir: raymarching → conos con ruido; planar reflection → `envMap`; SSAO → `aoMap` o nada |
| `balanced` | 1 | pasos de raymarching `qn(48)`, reflexión a media resolución |
| `max` | 2 | motion blur real, SSAO, reflexión a resolución completa. Motion blur con mucho 3D: mirar la VRAM (lecciones) |

Si la escena supera el presupuesto, el director elige la técnica que mejor cuenta la idea y
degrada las demás a su versión barata; nunca recorta la coreografía.
