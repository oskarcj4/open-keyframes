import { Easing, interpolate, spring } from "remotion";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Interpola con easing suave y sin salirse del rango. */
export const ease = (
  frame: number,
  input: [number, number],
  output: [number, number] = [0, 1],
  easing: (t: number) => number = Easing.bezier(0.33, 0, 0.12, 1),
) => {
  if (input[1] <= input[0]) return frame >= input[0] ? output[1] : output[0];
  return interpolate(frame, input, output, { ...clamp, easing });
};

/** Lineal con clamp. */
export const lin = (frame: number, input: number[], output: number[]) =>
  interpolate(frame, input, output, clamp);

/** Resorte 0→1 que arranca en `at`. "Pop" con rebote ligero por defecto. */
export const pop = (
  frame: number,
  fps: number,
  at: number,
  cfg: { damping?: number; stiffness?: number; mass?: number } = {},
) =>
  spring({
    frame: frame - at,
    fps,
    config: { damping: cfg.damping ?? 13, stiffness: cfg.stiffness ?? 170, mass: cfg.mass ?? 0.7 },
  });

/** Resorte sin rebote (movimientos de cámara, desplazamientos grandes). */
export const glide = (frame: number, fps: number, at: number, durationInFrames = 18) =>
  spring({ frame: frame - at, fps, config: { damping: 200 }, durationInFrames });

/** Estilo de aparición estándar: escala + opacidad + leve subida. */
export const appear = (frame: number, fps: number, at: number, from = 0.6) => {
  const p = pop(frame, fps, at);
  return {
    opacity: Math.min(1, p * 1.6),
    transform: `translateY(${(1 - p) * 30}px) scale(${from + (1 - from) * p})`,
  } as const;
};

/** Desaparición rápida (8 frames) a partir de `at`. */
export const vanish = (frame: number, at: number, len = 8) => 1 - lin(frame, [at, at + len], [0, 1]);

/** Pulso periódico 0..1 (latidos, LEDs, energía). */
export const pulse = (frame: number, period = 30, phase = 0) =>
  0.5 + 0.5 * Math.sin(((frame + phase) / period) * Math.PI * 2);

/** Ruido determinista barato (no usar Math.random en Remotion: rompe el render). */
export const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export { Easing, interpolate, spring };
