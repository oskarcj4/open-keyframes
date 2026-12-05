import React from "react";
import { useCurrentFrame } from "remotion";
import { hash } from "./anim";
import { qn } from "./quality";
import { useTheme } from "./theme";

/**
 * Señal de "ruido" determinista: suma de senos con fases fijas (graves + algo de agudos).
 * u = posición 0..1 a lo largo de la onda, time = frame (la onda viaja).
 * Devuelve aprox. -1..1.
 */
export const noiseSignal = (u: number, time = 0, seed = 1, rough = 0.5) => {
  let v = 0;
  let norm = 0;
  const harmonics = [
    [2.0, 1.0],
    [3.3, 0.7],
    [5.1, 0.45 * (0.4 + rough)],
    [8.7, 0.3 * rough],
    [13.9, 0.22 * rough],
  ];
  harmonics.forEach(([f, a], i) => {
    const ph = hash(seed * 31 + i) * Math.PI * 2;
    v += a * Math.sin(u * f * Math.PI * 2 - time * (0.08 + 0.03 * i) + ph);
    norm += a;
  });
  return v / norm;
};

/**
 * Onda de sonido en SVG (ruido, anti-ruido, suma). Se dibuja de izquierda a derecha con `draw`.
 *  fn(u, frame) → -1..1 define la forma (por defecto noiseSignal). gain multiplica la amplitud:
 *  gain = -1 invierte la onda (anti-ruido), gain = 0 la aplana (cancelación).
 */
export const Wave: React.FC<{
  x: number; // centro
  y: number;
  w?: number;
  amp?: number;
  gain?: number;
  draw?: number;
  color?: string;
  width?: number;
  glow?: boolean;
  seed?: number;
  rough?: number;
  speed?: number;
  fill?: boolean;
  opacity?: number;
  dashed?: boolean;
  fn?: (u: number, frame: number) => number;
}> = ({ x, y, w = 820, amp = 120, gain = 1, draw = 1, color, width = 7, glow = true, seed = 1, rough = 0.5, speed = 1, fill = false, opacity = 1, dashed = false, fn }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const c = color ?? t.accent;
  const n = qn(240);
  const f = fn ?? ((u: number, fr: number) => noiseSignal(u, fr * speed, seed, rough));
  const pts: string[] = [];
  const last = Math.max(1, Math.round(n * Math.max(0, Math.min(1, draw))));
  for (let i = 0; i <= last; i++) {
    const u = i / n;
    // bordes suaves: la onda nace y muere en cero
    const env = Math.sin(Math.PI * u) ** 0.6;
    pts.push(`${(x - w / 2 + u * w).toFixed(1)},${(y - f(u, frame) * amp * gain * env).toFixed(1)}`);
  }
  if (draw <= 0) return null;
  const d = `M${pts.join(" L")}`;
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible", opacity }}>
      {fill && <path d={`${d} L${x - w / 2 + (last / n) * w},${y} L${x - w / 2},${y} Z`} fill={c} opacity={0.12} />}
      {glow && <path d={d} fill="none" stroke={c} strokeWidth={width * 3.2} strokeLinecap="round" strokeLinejoin="round" opacity={0.18} style={{ filter: "blur(10px)" }} />}
      <path d={d} fill="none" stroke={c} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashed ? `${width * 2} ${width * 2.4}` : undefined} />
    </svg>
  );
};

/** Barras de espectro (graves → agudos). levels[i] 0..1 por banda; animalas tú con ease(). */
export const Spectrum: React.FC<{
  x: number;
  y: number; // línea base
  w?: number;
  h?: number;
  levels: number[];
  colors?: string[];
  labels?: [string, string];
  opacity?: number;
}> = ({ x, y, w = 760, h = 300, levels, colors, labels, opacity = 1 }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const n = levels.length;
  const gap = 10;
  const bw = (w - gap * (n - 1)) / n;
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible", opacity }}>
      {levels.map((lv, i) => {
        const jitter = 0.92 + 0.08 * Math.sin(frame / 3 + i * 1.7);
        const bh = Math.max(6, h * lv * jitter);
        const c = colors?.[i] ?? t.accent;
        return (
          <g key={i}>
            <rect x={x - w / 2 + i * (bw + gap)} y={y - bh} width={bw} height={bh} rx={bw * 0.25} fill={c} />
            <rect x={x - w / 2 + i * (bw + gap)} y={y - bh} width={bw} height={Math.min(10, bh)} rx={4} fill="#fff" opacity={0.35} />
          </g>
        );
      })}
      {labels && (
        <>
          <text x={x - w / 2} y={y + 48} fill={t.muted} fontFamily="JetBrains Mono" fontSize={28}>
            {labels[0]}
          </text>
          <text x={x + w / 2} y={y + 48} fill={t.muted} fontFamily="JetBrains Mono" fontSize={28} textAnchor="end">
            {labels[1]}
          </text>
        </>
      )}
    </svg>
  );
};

/**
 * Forma de onda de pulso (PPG / fotopletismografía): subida rápida sistólica, muesca dicrótica
 * y bajada lenta. t en "latidos" (1 = un latido completo). Devuelve aprox. -1..1.
 */
export const ppgSignal = (t: number) => {
  const p = t - Math.floor(t);
  const sys = Math.exp(-(((p - 0.16) / 0.075) ** 2));
  const dic = 0.38 * Math.exp(-(((p - 0.46) / 0.1) ** 2));
  return (sys + dic) * 1.6 - 0.75;
};

/** Intensidad del pulso (0..1) en un frame, a `bpm` latidos/min, con desfase `phase` (en latidos). */
export const pulseAt = (frame: number, fps = 30, bpm = 72, phase = 0) => (ppgSignal((frame / fps) * (bpm / 60) + phase) + 0.75) / 1.6;
