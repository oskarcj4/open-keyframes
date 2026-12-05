import React from "react";
import { useCurrentFrame } from "remotion";
import { hash } from "./anim";
import { alpha, fonts, useTheme } from "./theme";

/**
 * Cara genérica en estilo "escáner" (original, no es nadie real): contorno, malla de contorno,
 * rasgos de línea fina, puntos de referencia y cajas de detección (frente, mejilla izq./der.).
 * Para explicar visión por computadora, detección facial, deepfakes, rPPG, reconocimiento.
 *
 *  pulse    intensidad 0..1 por región [frente, mejillaIzq, mejillaDer] (anímala con pulseAt)
 *  glitch   0..1: cortes horizontales, separación RGB y temblor (contenido sintético)
 *  scan     0..1 posición de la línea de escaneo (null = sin línea)
 *  rois     mostrar cajas de detección (0..1 = aparición)
 */
export type FaceRegion = "forehead" | "leftCheek" | "rightCheek";
export const FACE_REGIONS: FaceRegion[] = ["forehead", "leftCheek", "rightCheek"];

/** Centro de cada región en coordenadas de mundo para una cara en (x, y) con `scale`. */
export const faceRegionPos = (x: number, y: number, scale = 1) => ({
  forehead: { x, y: y - 205 * scale, w: 200 * scale, h: 80 * scale },
  leftCheek: { x: x - 112 * scale, y: y + 55 * scale, w: 110 * scale, h: 100 * scale },
  rightCheek: { x: x + 112 * scale, y: y + 55 * scale, w: 110 * scale, h: 100 * scale },
});

const HEAD =
  "M0,-330 C120,-330 205,-250 215,-120 C222,-40 214,40 196,110 C176,190 128,262 66,300 C40,316 18,322 0,322 C-18,322 -40,316 -66,300 C-128,262 -176,190 -196,110 C-214,40 -222,-40 -215,-120 C-205,-250 -120,-330 0,-330 Z";

export const FaceScan: React.FC<{
  x: number;
  y: number;
  scale?: number;
  pulse?: [number, number, number];
  pulseColor?: string;
  glitch?: number;
  scan?: number | null;
  rois?: number;
  labels?: boolean;
  color?: string;
  opacity?: number;
  seed?: number;
}> = ({ x, y, scale = 1, pulse = [0, 0, 0], pulseColor, glitch = 0, scan = null, rois = 0, labels = false, color, opacity = 1, seed = 1 }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const c = color ?? t.fg;
  const pc = pulseColor ?? t.accent2;
  const id = `face-${seed}`;
  // temblor y cortes deterministas, cambian cada 2 frames
  const g = glitch;
  const fr = Math.floor(frame / 2);
  const jx = g * (hash(fr * 7 + seed) - 0.5) * 26;
  const slices = g > 0.02 ? Array.from({ length: 5 }, (_, i) => ({ y: -320 + hash(fr * 13 + i + seed) * 640, h: 8 + hash(fr * 5 + i) * 40, dx: (hash(fr * 3 + i * 11) - 0.5) * 90 * g })) : [];
  const R = faceRegionPos(0, 0, 1);
  const regions = FACE_REGIONS.map((k, i) => ({ k, ...R[k], p: pulse[i] }));
  const label: Record<FaceRegion, string> = { forehead: "FOREHEAD", leftCheek: "L CHEEK", rightCheek: "R CHEEK" };

  const body = (stroke: string, dx = 0) => (
    <g transform={`translate(${dx} 0)`}>
      <path d={HEAD} fill={alpha(t.bg2, 0.9)} stroke={stroke} strokeWidth={3} />
      {/* malla de contorno: líneas horizontales recortadas a la cabeza */}
      <g clipPath={`url(#${id}-clip)`} stroke={alpha(stroke, 0.12)} strokeWidth={1.5} fill="none">
        {Array.from({ length: 18 }, (_, i) => {
          const yy = -320 + i * 38;
          const bend = 26 * Math.sin((i / 17) * Math.PI);
          return <path key={i} d={`M-230,${yy} Q0,${yy + bend} 230,${yy}`} />;
        })}
        {Array.from({ length: 9 }, (_, i) => {
          const xx = -200 + i * 50;
          return <path key={`v${i}`} d={`M${xx},-340 Q${xx * 0.82},0 ${xx * 0.6},330`} />;
        })}
      </g>
      {/* rasgos */}
      <g fill="none" stroke={alpha(stroke, 0.85)} strokeWidth={3} strokeLinecap="round">
        <path d="M-130,-92 Q-88,-112 -42,-96" />
        <path d="M42,-96 Q88,-112 130,-92" />
        <path d="M-128,-46 Q-86,-74 -44,-46 Q-86,-26 -128,-46 Z" />
        <path d="M44,-46 Q86,-74 128,-46 Q86,-26 44,-46 Z" />
        <path d="M0,-40 L-16,70 Q0,84 18,72" />
        <path d="M-64,160 Q0,192 64,160" />
        <path d="M-50,150 Q0,140 50,150" strokeOpacity={0.5} />
      </g>
      <circle cx={-86} cy={-47} r={10} fill={alpha(stroke, 0.9)} />
      <circle cx={86} cy={-47} r={10} fill={alpha(stroke, 0.9)} />
      {/* puntos de referencia */}
      {Array.from({ length: 46 }, (_, i) => {
        const a = (i / 46) * Math.PI * 2;
        const px = Math.sin(a) * 205 * (0.9 + 0.1 * hash(i));
        const py = -Math.cos(a) * 320 * (0.92 + 0.06 * hash(i + 3));
        return <circle key={i} cx={px} cy={py} r={3.2} fill={t.accent} opacity={0.7} />;
      })}
    </g>
  );

  return (
    <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible", opacity }}>
      <defs>
        <clipPath id={`${id}-clip`}>
          <path d={HEAD} />
        </clipPath>
        <radialGradient id={`${id}-blush`}>
          <stop offset="0" stopColor={pc} stopOpacity={0.85} />
          <stop offset="1" stopColor={pc} stopOpacity={0} />
        </radialGradient>
      </defs>
      <g transform={`translate(${x + jx} ${y}) scale(${scale})`}>
        {g > 0.02 && (
          <>
            <g opacity={0.55 * g} style={{ mixBlendMode: "screen" }}>{body("#ff3b6b", -10 * g)}</g>
            <g opacity={0.55 * g} style={{ mixBlendMode: "screen" }}>{body("#3bd6ff", 10 * g)}</g>
          </>
        )}
        {body(c)}
        {/* flujo de sangre: rubor que late en cada región */}
        <g clipPath={`url(#${id}-clip)`}>
          {regions.map((r) => (
            <ellipse key={r.k} cx={r.x} cy={r.y} rx={r.w * 0.75} ry={r.h * 0.75} fill={`url(#${id}-blush)`} opacity={r.p} />
          ))}
        </g>
        {slices.map((s, i) => (
          <g key={i} clipPath={`url(#${id}-clip)`}>
            <rect x={-230 + s.dx} y={s.y} width={460} height={s.h} fill={alpha(i % 2 ? "#3bd6ff" : "#ff3b6b", 0.35 * g)} />
          </g>
        ))}
        {rois > 0 &&
          regions.map((r, i) => {
            const k = Math.min(1, rois * 1.2 - i * 0.1);
            if (k <= 0) return null;
            const L = 22;
            const x0 = r.x - r.w / 2;
            const y0 = r.y - r.h / 2;
            const x1 = r.x + r.w / 2;
            const y1 = r.y + r.h / 2;
            const st = { stroke: t.accent, strokeWidth: 4, fill: "none", opacity: k } as const;
            return (
              <g key={r.k}>
                <path d={`M${x0},${y0 + L} V${y0} H${x0 + L} M${x1 - L},${y0} H${x1} V${y0 + L} M${x1},${y1 - L} V${y1} H${x1 - L} M${x0 + L},${y1} H${x0} V${y1 - L}`} {...st} />
                <rect x={x0} y={y0} width={r.w} height={r.h} fill={t.accent} opacity={0.08 * k} />
                {labels && (
                  <text x={r.x} y={y0 - 12} textAnchor="middle" fill={t.accent} fontFamily={fonts.mono} fontSize={20} opacity={k} letterSpacing={1}>
                    {label[r.k]}
                  </text>
                )}
              </g>
            );
          })}
        {scan !== null && scan > 0 && scan < 1 && (
          <g clipPath={`url(#${id}-clip)`}>
            <rect x={-240} y={-340 + scan * 680 - 60} width={480} height={60} fill={alpha(t.accent, 0.18)} />
            <line x1={-240} x2={240} y1={-340 + scan * 680} y2={-340 + scan * 680} stroke={t.accent} strokeWidth={3} />
          </g>
        )}
      </g>
    </svg>
  );
};
