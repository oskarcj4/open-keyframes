import React, { useMemo } from "react";
import { useCurrentFrame } from "remotion";
import { evolvePath, getLength, getPointAtLength } from "@remotion/paths";
import { ease } from "./anim";
import { useTheme } from "./theme";

/**
 * Trayectoria que se dibuja + partículas que viajan por ella
 * (electrones, datos, calor, corriente, señales).
 */
export const FlowPath: React.FC<{
  d: string;
  at?: number;
  drawLen?: number;
  color?: string;
  width?: number;
  particles?: number;
  speed?: number; // vueltas por segundo aprox
  particleSize?: number;
  reverse?: boolean;
  dashed?: boolean;
  showPath?: boolean;
  until?: number; // frame en que se detiene el flujo
}> = ({
  d,
  at = 0,
  drawLen = 14,
  color,
  width = 6,
  particles = 6,
  speed = 0.6,
  particleSize = 10,
  reverse = false,
  dashed = false,
  showPath = true,
  until = Infinity,
}) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const c = color ?? t.accent;
  const len = useMemo(() => getLength(d), [d]);
  const p = ease(frame, [at, at + drawLen]);
  const evo = evolvePath(p, d);
  const active = frame >= at + drawLen * 0.5 && frame < until;
  const fade = frame >= until ? Math.max(0, 1 - (frame - until) / 10) : 1;
  const local = (frame - at) / 30;

  return (
    <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
      {showPath && (
        <path
          d={d}
          fill="none"
          stroke={c}
          strokeOpacity={0.35}
          strokeWidth={width}
          strokeLinecap="round"
          strokeDasharray={dashed ? "4 14" : evo.strokeDasharray}
          strokeDashoffset={dashed ? -frame * 2 : evo.strokeDashoffset}
          opacity={dashed ? p : 1}
        />
      )}
      {(active || fade < 1) &&
        Array.from({ length: particles }).map((_, i) => {
          let u = (local * speed + i / particles) % 1;
          if (reverse) u = 1 - u;
          const pt = getPointAtLength(d, u * len) ?? { x: 0, y: 0 };
          const edge = Math.min(1, u * 8, (1 - u) * 8);
          return (
            <circle
              key={i}
              cx={pt.x}
              cy={pt.y}
              r={particleSize}
              fill={c}
              opacity={edge * fade}
              style={{ filter: `drop-shadow(0 0 ${particleSize}px ${c})` }}
            />
          );
        })}
    </svg>
  );
};
