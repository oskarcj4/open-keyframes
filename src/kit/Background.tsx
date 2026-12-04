import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { noise2D } from "@remotion/noise";
import { alpha, H, useTheme, W } from "./theme";

export type BackgroundKind = "grid" | "glow" | "dots" | "plain";

/**
 * Fondo vivo: nunca un color plano quieto. El movimiento lento del fondo
 * evita que el ojo perciba "pantalla congelada" entre animaciones.
 */
export const Background: React.FC<{ kind?: BackgroundKind; grain?: boolean }> = ({
  kind = "grid",
  grain = true,
}) => {
  const t = useTheme();
  const f = useCurrentFrame();
  const b1x = 540 + noise2D("bx", f / 240, 0) * 260;
  const b1y = 620 + noise2D("by", 0, f / 240) * 220;
  const b2x = 540 + noise2D("cx", f / 300, 3) * 300;
  const b2y = 1300 + noise2D("cy", 3, f / 300) * 200;

  return (
    <AbsoluteFill style={{ background: t.bg, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(900px 900px at ${b1x}px ${b1y}px, ${alpha(t.accent, 0.13)}, transparent 70%),
                       radial-gradient(800px 800px at ${b2x}px ${b2y}px, ${alpha(t.accent2, 0.09)}, transparent 70%),
                       linear-gradient(180deg, ${t.bg2} 0%, ${t.bg} 75%)`,
        }}
      />
      {kind === "grid" && <Grid offset={(f * 0.6) % 90} color={t.line} />}
      {kind === "dots" && <Dots offset={(f * 0.4) % 60} color={t.line} />}
      {/* viñeta: concentra la mirada en el centro */}
      <AbsoluteFill
        style={{ background: "radial-gradient(ellipse 75% 60% at 50% 42%, transparent 55%, rgba(0,0,0,0.55) 100%)" }}
      />
      {grain && <Grain seed={f % 8} />}
    </AbsoluteFill>
  );
};

const Grid: React.FC<{ offset: number; color: string }> = ({ offset, color }) => (
  <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
    <defs>
      <pattern id="ok-grid" width={90} height={90} patternUnits="userSpaceOnUse" y={offset}>
        <path d="M 90 0 L 0 0 0 90" fill="none" stroke={color} strokeWidth={1.2} />
      </pattern>
      <radialGradient id="ok-grid-fade" cx="50%" cy="40%" r="70%">
        <stop offset="0%" stopColor="white" stopOpacity={1} />
        <stop offset="100%" stopColor="white" stopOpacity={0} />
      </radialGradient>
      <mask id="ok-grid-mask">
        <rect width={W} height={H} fill="url(#ok-grid-fade)" />
      </mask>
    </defs>
    <rect width={W} height={H} fill="url(#ok-grid)" mask="url(#ok-grid-mask)" />
  </svg>
);

const Dots: React.FC<{ offset: number; color: string }> = ({ offset, color }) => (
  <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
    <defs>
      <pattern id="ok-dots" width={60} height={60} patternUnits="userSpaceOnUse" y={offset}>
        <circle cx={30} cy={30} r={2.2} fill={color} />
      </pattern>
    </defs>
    <rect width={W} height={H} fill="url(#ok-dots)" />
  </svg>
);

const Grain: React.FC<{ seed: number }> = ({ seed }) => (
  <svg width={W} height={H} style={{ position: "absolute", inset: 0, opacity: 0.07, mixBlendMode: "overlay" }}>
    <filter id={`ok-grain-${seed}`}>
      <feTurbulence type="fractalNoise" baseFrequency={0.9} numOctaves={2} seed={seed} stitchTiles="stitch" />
      <feColorMatrix type="saturate" values="0" />
    </filter>
    <rect width={W} height={H} filter={`url(#ok-grain-${seed})`} />
  </svg>
);
