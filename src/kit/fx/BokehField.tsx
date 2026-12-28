import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { hash } from "../anim";
import { getQuality, qn } from "../quality";

/**
 * Campo de luces de fondo que se vuelven discos de bokeh al abrir la apertura.
 * Cada luz es un quad instanciado (1 draw call) cuyo radio sale del círculo de confusión
 * r = pointSize + aperture*cocScale*|d - df| (CoC en pantalla = A*|d-df|/d), sin post-procesado:
 * exacto, barato y determinista. Todo es función cerrada de (semilla, props, t): las matrices
 * se reescriben solo cuando cambian las props, sin acumular estado entre frames.
 * Ojo: todo va por atributos instanciados (vec2/vec3/float), no uniforms, ni setColorAt, ni vec4:
 * en el render headless de Remotion un uniform leído en este shader llegaba a 0 y un atributo vec4
 * instanciado dejaba oscuro el mesh PBR del Stage3D. Las opciones se reescriben al cambiar las props.
 * El fragment dibuja un SDF de círculo o polígono regular (diafragma), con borde brillante,
 * "piel de cebolla" y recorte de ojo de gato. En eco se omiten las dos últimas (versión barata).
 */

export type BokehFieldProps = {
  /** cantidad base, se escala con qn y se limita a 20..200 */
  count?: number;
  /** semilla de posiciones/colores */
  seed?: number;
  /** ancho y alto del campo en mundo a la profundidad media */
  area?: [number, number];
  /** centro del campo (x, y) */
  center?: [number, number];
  /** profundidades de las luces (z de mundo, negativas = detrás) */
  zRange?: [number, number];
  /** la misma camZ del Stage3D (d = camZ - z) */
  camZ: number;
  /** z del plano de foco */
  focusZ?: number;
  /** 0 = pinhole (todo nítido), 1 = muy abierto */
  aperture: number;
  /** escala del círculo de confusión */
  cocScale?: number;
  /** radio en mundo de una luz nítida */
  pointSize?: number;
  /** 0 = disco redondo; >=5 = polígono del diafragma */
  blades?: number;
  /** rotación del polígono (rad) */
  bladeRotation?: number;
  /** 0..1 borde más brillante (bokeh burbuja) */
  rim?: number;
  /** 0..1 recorte ojo de gato cerca del borde del encuadre */
  catEye?: number;
  /** colores de las luces */
  palette?: string[];
  /** multiplicador de brillo */
  intensity?: number;
  /** segundos (frame/fps) para deriva y parpadeo */
  t?: number;
  /** opacidad global 0..1 */
  opacity?: number;
};

const DEFAULT_PALETTE = ["#ffd28a", "#ff9f6b", "#fff3d6", "#8fd3ff", "#ff7aa8"];
const TAU = Math.PI * 2;

const VERT = /* glsl */ `
attribute float aAlpha;
attribute float aSeed;
attribute vec2 aCat;
attribute vec2 aOptA;
attribute vec2 aOptB;
attribute vec3 aColor;
varying vec4 vOpt;
varying vec2 vP;
varying vec3 vCol;
varying float vAlpha;
varying float vSeed;
varying vec2 vCat;
void main() {
  vP = position.xy * 2.0;
  vCol = aColor;
  vAlpha = aAlpha;
  vSeed = aSeed;
  vCat = aCat;
  vOpt = vec4(aOptA, aOptB);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
varying vec4 vOpt;
#ifdef OK_FULL
#define uFull 1.0
#else
#define uFull 0.0
#endif
#define uBlades vOpt.x
#define uRot vOpt.y
#define uRim vOpt.z
#define uCat vOpt.w
varying vec2 vP;
varying vec3 vCol;
varying float vAlpha;
varying float vSeed;
varying vec2 vCat;

float shape(vec2 p) {
  if (uBlades < 4.5) return length(p) - 1.0;
  float seg = 6.28318530718 / uBlades;
  float a = atan(p.y, p.x) - uRot;
  a = mod(a, seg) - 0.5 * seg;
  return length(p) * cos(a) - cos(0.5 * seg);
}

void main() {
  float f = shape(vP);
  float aa = max(fwidth(f), 1e-4) * 1.5;
  if (uFull > 0.5 && uCat > 0.0) {
    // ojo de gato: interseca con un segundo disco desplazado hacia el centro del encuadre
    float f2 = length(vP - vCat * uCat) - 1.0;
    f = max(f, f2);
  }
  float m = 1.0 - smoothstep(-aa, aa, f);
  if (m <= 0.001) discard;

  float body = 0.55;
  float edge = smoothstep(-0.28, -0.02, f);
  float v = body + uRim * 1.4 * edge * edge;
  if (uFull > 0.5) {
    float r = length(vP);
    v *= 1.0 + 0.07 * sin(r * (14.0 + 10.0 * vSeed) + vSeed * 6.2831);
  }
  float a = clamp(vAlpha * v, 0.0, 1.0) * m;
  gl_FragColor = vec4(vCol, a);
  #include <colorspace_fragment>
}`;

export const BokehField: React.FC<BokehFieldProps> = ({
  count = 70,
  seed = 7,
  area = [6, 9],
  center = [0, 0],
  zRange = [-9, -3],
  camZ,
  focusZ = 0,
  aperture,
  cocScale = 0.22,
  pointSize = 0.025,
  blades = 0,
  bladeRotation = 0,
  rim = 0.35,
  catEye = 0.3,
  palette = DEFAULT_PALETTE,
  intensity = 1,
  t = 0,
  opacity = 1,
}) => {
  const q = getQuality();
  const full = q.envMap;
  const n = Math.min(200, Math.max(20, qn(count)));
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const fovRad = ((camera.fov ?? 30) * Math.PI) / 180;
  const aspect = camera.aspect || 9 / 16;
  const paletteKey = palette.join(",");

  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute("aAlpha", new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    g.setAttribute("aOptA", new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute("aOptB", new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute("aColor", new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aCat", new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2));
    return g;
  }, [n]);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        side: THREE.DoubleSide,
        defines: full ? { OK_FULL: "" } : {},
      }),
    [full],
  );

  useEffect(
    () => () => {
      geo.dispose();
    },
    [geo],
  );
  useEffect(() => () => mat.dispose(), [mat]);

  // Datos estáticos por semilla (color, brillo, posición normalizada, profundidad)
  const base = useMemo(() => {
    const cols = (palette.length ? palette : DEFAULT_PALETTE).map((c) => new THREE.Color(c));
    return Array.from({ length: n }, (_, i) => {
      const h = (k: number) => hash(seed * 1000 + i * 7 + k);
      return {
        u: h(1) - 0.5,
        v: h(2) - 0.5,
        z: zRange[0] + (zRange[1] - zRange[0]) * h(3),
        col: cols[Math.floor(h(4) * cols.length) % cols.length],
        bright: 0.6 + 0.4 * h(5),
        seed: h(6),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, seed, zRange[0], zRange[1], paletteKey]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const aAlpha = geo.getAttribute("aAlpha") as THREE.InstancedBufferAttribute;
    const aSeed = geo.getAttribute("aSeed") as THREE.InstancedBufferAttribute;
    const aCat = geo.getAttribute("aCat") as THREE.InstancedBufferAttribute;
    const aColor = geo.getAttribute("aColor") as THREE.InstancedBufferAttribute;
    const aOptA = geo.getAttribute("aOptA") as THREE.InstancedBufferAttribute;
    const aOptB = geo.getAttribute("aOptB") as THREE.InstancedBufferAttribute;
    const nb = blades >= 5 ? Math.round(blades) : 0;
    const zMid = (zRange[0] + zRange[1]) / 2;
    const dMid = camZ - zMid;
    const df = camZ - focusZ;
    const halfH = Math.tan(fovRad / 2);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const b = base[i];
      const d = camZ - b.z;
      const persp = d / dMid; // el campo llena el encuadre a cada profundidad
      const x = center[0] + b.u * area[0] * persp + 0.04 * Math.sin(t * 0.6 + TAU * hash(i + 11));
      const y = center[1] + b.v * area[1] * persp + 0.04 * Math.sin(t * 0.5 + TAU * hash(i + 17));
      const r = pointSize + aperture * cocScale * Math.abs(d - df);
      const alpha = Math.min(1, Math.max(0.12, (pointSize * 3 / r) ** 2)) * intensity * opacity;
      const flick = 0.9 + 0.1 * Math.sin(t * 1.3 + TAU * hash(i + 23));
      m.makeScale(2 * r, 2 * r, 1).setPosition(x, y, b.z);
      mesh.setMatrixAt(i, m);
      c.copy(b.col).multiplyScalar(b.bright * flick);
      aColor.setXYZ(i, c.r, c.g, c.b);
      aAlpha.setX(i, alpha);
      aSeed.setX(i, b.seed);
      aOptA.setXY(i, nb, bladeRotation);
      aOptB.setXY(i, rim, full ? catEye : 0);
      // dirección hacia el centro del encuadre (pantalla) en unidades del disco, 0..1
      const nx = x / (d * halfH * aspect);
      const ny = y / (d * halfH);
      const len = Math.hypot(nx, ny);
      const k = len > 1e-4 ? Math.min(1, Math.max(0, len - 0.35) / 0.9) / len : 0;
      aCat.setXY(i, -nx * k, -ny * k);
    }
    mesh.instanceMatrix.needsUpdate = true;
    aColor.needsUpdate = true;
    aAlpha.needsUpdate = true;
    aSeed.needsUpdate = true;
    aCat.needsUpdate = true;
    aOptA.needsUpdate = true;
    aOptB.needsUpdate = true;
  }, [geo, base, n, area[0], area[1], center[0], center[1], zRange[0], zRange[1], camZ, focusZ, aperture, cocScale, pointSize, intensity, t, fovRad, aspect, blades, bladeRotation, rim, catEye, opacity, full]);

  return <instancedMesh key={n} ref={meshRef} args={[geo, mat, n]} frustumCulled={false} />;
};
