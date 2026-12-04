import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { noise2D } from "@remotion/noise";
import { ease, hash, lin, pop } from "./anim";
import { Sfx } from "./Sfx";
import { useTheme } from "./theme";

/** Ondas que se expanden desde un punto (toques, señales, impactos). */
export const Ripple: React.FC<{ x: number; y: number; at: number; color?: string; rings?: number; size?: number; sfx?: boolean }> = ({
  x,
  y,
  at,
  color,
  rings = 3,
  size = 220,
  sfx = true,
}) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const c = color ?? t.accent;
  return (
    <>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {Array.from({ length: rings }).map((_, i) => {
          const p = lin(frame, [at + i * 6, at + i * 6 + 26], [0, 1]);
          if (p <= 0 || p >= 1) return null;
          return <circle key={i} cx={x} cy={y} r={20 + size * p} fill="none" stroke={c} strokeWidth={8 * (1 - p)} opacity={1 - p} />;
        })}
      </svg>
      {sfx && <Sfx name="tap" at={at} volume={0.45} />}
    </>
  );
};

/** Explosión de chispas (momento "¡ajá!", impacto, chispa eléctrica). */
export const Burst: React.FC<{ x: number; y: number; at: number; color?: string; count?: number; spread?: number; sfx?: boolean }> = ({
  x,
  y,
  at,
  color,
  count = 18,
  spread = 260,
  sfx = true,
}) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const c = color ?? t.accent3;
  const p = lin(frame, [at, at + 22], [0, 1]);
  if (frame < at) return null;
  return (
    <>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {p < 1 &&
          Array.from({ length: count }).map((_, i) => {
            const ang = (i / count) * Math.PI * 2 + hash(i) * 0.5;
            const dist = spread * (0.5 + hash(i + 9) * 0.5) * (1 - Math.pow(1 - p, 3));
            const x2 = x + Math.cos(ang) * dist;
            const y2 = y + Math.sin(ang) * dist;
            const x1 = x + Math.cos(ang) * dist * 0.6;
            const y1 = y + Math.sin(ang) * dist * 0.6;
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={c} strokeWidth={7 * (1 - p)} strokeLinecap="round" />;
          })}
      </svg>
      {sfx && <Sfx name="zap" at={at} volume={0.4} />}
    </>
  );
};

/** Destello a pantalla completa (corte de impacto). */
export const Flash: React.FC<{ at: number; color?: string; strength?: number }> = ({ at, color = "#ffffff", strength = 0.7 }) => {
  const frame = useCurrentFrame();
  const o = lin(frame, [at, at + 1, at + 8], [0, strength, 0]);
  if (o <= 0) return null;
  return <AbsoluteFill style={{ background: color, opacity: o, mixBlendMode: "screen" }} />;
};

/** Sacudida que decae (impactos, errores, "¡boom!"). Envuelve elementos. */
export const Shake: React.FC<{ at: number; amount?: number; len?: number; children: React.ReactNode }> = ({ at, amount = 18, len = 14, children }) => {
  const frame = useCurrentFrame();
  const k = frame >= at ? Math.max(0, 1 - (frame - at) / len) : 0;
  const dx = noise2D("sx", frame / 2, 0) * amount * k;
  const dy = noise2D("sy", 0, frame / 2) * amount * k;
  return <AbsoluteFill style={{ transform: `translate(${dx}px, ${dy}px)` }}>{children}</AbsoluteFill>;
};

/** Oscurece todo menos un círculo (dirige la mirada). */
export const Spotlight: React.FC<{ x: number; y: number; r: number; at: number; until?: number; dim?: number }> = ({
  x,
  y,
  r,
  at,
  until = Infinity,
  dim = 0.72,
}) => {
  const frame = useCurrentFrame();
  const o = ease(frame, [at, at + 10]) * (frame >= until ? 1 - ease(frame, [until, until + 10]) : 1);
  if (o <= 0) return null;
  return (
    <AbsoluteFill
      style={{ background: `radial-gradient(circle ${r}px at ${x}px ${y}px, transparent 85%, rgba(0,0,0,${dim}) 100%)`, opacity: o }}
    />
  );
};

/** Halo de luz suave detrás de algo. */
export const Glow: React.FC<{ x: number; y: number; r?: number; color?: string; intensity?: number }> = ({ x, y, r = 300, color, intensity = 0.5 }) => {
  const t = useTheme();
  const c = color ?? t.accent;
  return (
    <div
      style={{
        position: "absolute",
        left: x - r,
        top: y - r,
        width: r * 2,
        height: r * 2,
        borderRadius: "50%",
        background: `radial-gradient(circle, ${c} 0%, transparent 65%)`,
        opacity: intensity,
        filter: "blur(10px)",
      }}
    />
  );
};

/** Check ✓ o cruz ✗ animados (veredictos, mitos, comparaciones). */
export const Verdict: React.FC<{ x: number; y: number; at: number; kind: "yes" | "no"; size?: number; sfx?: boolean }> = ({
  x,
  y,
  at,
  kind,
  size = 220,
  sfx = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const c = kind === "yes" ? t.good : t.bad;
  const p = pop(frame, fps, at, { damping: 9 });
  const draw = ease(frame, [at + 3, at + 14]);
  const s = size;
  const d = kind === "yes" ? `M ${-s * 0.28} 0 L ${-s * 0.06} ${s * 0.22} L ${s * 0.3} ${-s * 0.22}` : `M ${-s * 0.24} ${-s * 0.24} L ${s * 0.24} ${s * 0.24} M ${s * 0.24} ${-s * 0.24} L ${-s * 0.24} ${s * 0.24}`;
  return (
    <>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <g transform={`translate(${x} ${y}) scale(${p})`}>
          <circle r={s / 2} fill={`${c}26`} stroke={c} strokeWidth={10} />
          <path d={d} fill="none" stroke={c} strokeWidth={s * 0.09} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
        </g>
      </svg>
      {sfx && <Sfx name={kind === "yes" ? "success" : "error"} at={at} volume={0.45} />}
    </>
  );
};
