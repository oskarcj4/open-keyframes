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
| comparar "antes fingido / ahora real" (rasterizado vs ray tracing) | dos versiones del mismo plano: shadow mapping duro vs soft shadows + IBL | planar reflection vs cubemap |

## Catálogo

### Geometría

| técnica | qué es (en una línea, para el guion) | cómo se aplica en el kit | costo | nivel |
|---|---|---|---|---|
| **procedural modeling** | la forma se genera con reglas y números, no a mano | `BufferGeometry` construida en `useMemo` con semilla fija (`hash`); para edificios/rocas, combinar primitivas con `mergeGeometries`. Componente `fx/Procedural.tsx` (por construir) | media | standard |
| **displacement** | un mapa de alturas empuja los vértices de verdad | `meshStandardMaterial displacementMap` + geometría con suficientes segmentos (`qn(256)`), o desplazar vértices en un shader con ruido. Animar `displacementScale` con `ease` | media-pesada (segmentos) | standard |
| **procedural noise** | ruido continuo que da variación natural | CPU: `@remotion/noise` (`noise2D/3D(seed, x, y, t)`) o `simplex-noise`; GPU: función simplex en GLSL con `uTime`. Siempre semilla fija | baja | small (CPU) / standard (GLSL) |
| **slope masking** | el material cambia según la inclinación (pasto en lo plano, roca en lo empinado) | en el shader: `slope = 1.0 - dot(normalize(vNormal), vec3(0,1,0))`, mezclar dos materiales con `smoothstep`. Va junto con displacement | baja | standard |
| **normal maps** | relieve falso por píxel: parece geometría sin serlo | `normalMap` + `normalScale` en `meshStandardMaterial`/`meshPhysicalMaterial`; textura PBR CC0 o generada con ruido en un `DataTexture` | baja | small |
| **GPU instancing** | una sola orden dibuja miles de copias | `<instancedMesh args={[geo, mat, n]}>` con matrices calculadas en `useMemo` (posición = f(i, semilla)); variación de color con `setColorAt`. `n = qn(base)` | baja (un draw call) | standard |

### Materiales

| técnica | qué es | cómo se aplica en el kit | costo | nivel |
|---|---|---|---|---|
| **PBR materials** | materiales con física real: color base, metal, rugosidad | ya existe: `Part3D` (`metal`, `rough`, `emissive`) y `meshPhysicalMaterial` (`clearcoat`, `transmission`, `sheen`). Funciona mejor con `envMap` del perfil | baja | small |
| **roughness map** | qué partes brillan y cuáles son mate | `roughnessMap` (canal G si es un ORM empaquetado) en el mismo material PBR | baja | small |
| **ambient occlusion** | oscurece rincones y contactos donde llega menos luz | barato: `aoMap` (requiere `uv2`/segundo set de UV en three 0.170: `geometry.setAttribute('uv1', uv)`); dinámico: SSAO con `EffectComposer` + `SSAOPass` de `three/examples/jsm/postprocessing` (por construir en `fx/PostFX.tsx`) | baja (mapa) / pesada (SSAO) | small (mapa) / standard (SSAO) |
| **subsurface scattering** | la luz entra en el material, se dispersa y sale teñida | aproximación: `meshPhysicalMaterial` con `transmission`, `thickness`, `attenuationColor`, `sheen`; mejor: término de "wrap lighting" + translucidez en `onBeforeCompile`. No hay SSS real en three | media | standard |

### Luz, sombra y cielo

| técnica | qué es | cómo se aplica en el kit | costo | nivel |
|---|---|---|---|---|
| **shadow mapping** | la escena se dibuja desde la luz para saber qué queda a la sombra | ya existe en `Stage3D`: `castShadow`/`receiveShadow`, tamaño = `getQuality().shadowMap`. Para explicar la técnica, mostrar el mapa de profundidad en un `Window` | baja-media | small |
| **soft shadows** | bordes de sombra difusos, como con luz real de área | ya existe: `shadows="soft"` (PCSS) y `shadow-radius` en `Stage3D`. Subir el radio para luz nublada, bajarlo para sol directo | media | small |
| **image-based lighting** | una foto 360° de luz ilumina todo el objeto | ya existe: `StudioEnv` (PMREM de `RoomEnvironment`). Para un HDRI real: `RGBELoader`/`HDRLoader` + `PMREMGenerator.fromEquirectangular` en `fx/HdriEnv.tsx` (por construir; mismo patrón de `useLayoutEffect` + `gl.resetState()` que `StudioEnv`) | media (una vez) | small (estudio) / standard (HDRI) |
| **HDRI sky** | el cielo de fondo es la misma imagen que ilumina | `GroundedSkybox` de `three/examples/jsm/objects` con el HDRI de `HdriEnv`; o cielo físico con `Sky`/`SkyMesh` (parámetros `turbidity`, `rayleigh`, posición del sol animada con `ease`) | media | standard |
| **volumetric light** | rayos de luz visibles en aire con polvo o niebla | barato: conos con material aditivo y ruido animado; real: raymarching de la luz dentro de un volumen (`fx/VolumetricLight.tsx`, por construir). En 2D/SVG existe `LightRays` | media-pesada | standard |
| **raymarching** | el rayo avanza a pasos dentro de un volumen y acumula densidad | shader en un `mesh` caja (`side: BackSide`) con pasos = `qn(48)`, densidad = ruido 3D con `uTime`; componente `fx/RaymarchVolume.tsx` (por construir). Para explicarlo en 2D: la escena `Rdr2` de `src/reels/gta6-motor/` | pesada | standard |
| **planar reflection** | la escena se dibuja otra vez reflejada en un plano | `Reflector` de `three/examples/jsm/objects` (agua, piso, espejo), resolución × `dpr`; restaurar estado del renderer como en `StudioEnv` | media-pesada (dibuja dos veces) | standard |

### Movimiento y efectos

| técnica | qué es | cómo se aplica en el kit | costo | nivel |
|---|---|---|---|---|
| **GPU particles** | miles de puntos animados por la tarjeta gráfica | `points` + `ShaderMaterial`: cada partícula tiene semilla en un atributo y su posición se calcula en el vertex shader con `uTime` (fórmula cerrada, nada de integrar velocidad). Cantidad `qn(base)`. Componente `fx/GpuParticles.tsx` (por construir). En 2D existen `Burst` y `FlowPath` | media | standard |
| **procedural destruction** (**solo si aplica**) | el objeto se parte en fragmentos generados por reglas | **solo** cuando el beat trata de un impacto, una rotura o un colapso. Fragmentos precalculados (Voronoi aproximado con planos de corte y semilla fija); trayectoria balística cerrada `p = p0 + v·t + ½g·t²` y giro = f(t). Sin motor de física. `fx/Shatter.tsx` (por construir) | media-pesada | standard |
| **motion blur** | el movimiento rápido deja estela, como en una cámara real | ya existe: `motionBlur: true` en la `SceneDef` (usa `CameraMotionBlur`, muestras = `getQuality().motionBlur`; 0 en eco/balanced). Solo en escenas con movimiento rápido: multiplica el tiempo de render | pesada | small |

## Presupuesto por perfil

| perfil | técnicas "pesadas" por escena | notas |
|---|---|---|
| `eco` | 0 | sustituir: raymarching → conos con ruido; planar reflection → `envMap`; SSAO → `aoMap` o nada |
| `balanced` | 1 | pasos de raymarching `qn(48)`, reflexión a media resolución |
| `max` | 2 | motion blur real, SSAO, reflexión a resolución completa |

Si la escena supera el presupuesto, el director elige la técnica que mejor cuenta la idea y
degrada las demás a su versión barata; nunca recorta la coreografía.
