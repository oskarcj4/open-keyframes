import { getInputProps } from "remotion";

/**
 * Calidad de render que eligió el usuario con su perfil de potencia (tools/power.mjs).
 * render.mjs la pasa como input prop `okQuality`. En el Studio (sin prop) se usa "balanced".
 *
 *  dpr        supersampling del 3D (2 = se dibuja a 2160x3840 y se reduce: bordes limpios)
 *  shadowMap  resolución de sombras 3D
 *  envMap     reflejos de estudio reales (PMREM) en materiales 3D
 *  particles  multiplicador de partículas / detalle procedural
 *  motionBlur muestras de motion blur en escenas con `motionBlur: true` (0 = apagado)
 */
export type Quality = {
  level: "eco" | "balanced" | "max";
  dpr: number;
  shadowMap: number;
  envMap: boolean;
  particles: number;
  motionBlur: number;
};

const DEFAULT: Quality = { level: "balanced", dpr: 1.5, shadowMap: 2048, envMap: true, particles: 1, motionBlur: 0 };

let cached: Quality | null = null;
export const getQuality = (): Quality => {
  if (cached) return cached;
  let q: Partial<Quality> = {};
  try {
    q = ((getInputProps() as Record<string, unknown>).okQuality as Partial<Quality>) ?? {};
  } catch {}
  cached = { ...DEFAULT, ...q };
  return cached;
};

/** Cantidad escalada por calidad (partículas, segmentos, rayos). Siempre ≥ 1. */
export const qn = (n: number) => Math.max(1, Math.round(n * getQuality().particles));
