import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { ease, pop } from "./anim";
import { Sfx } from "./Sfx";
import { fonts, useTheme } from "./theme";

/**
 * Señala un punto con una línea que se dibuja y una etiqueta.
 * (x,y) = punto señalado; (lx,ly) = dónde va la etiqueta.
 */
export const Callout: React.FC<{
  x: number;
  y: number;
  lx: number;
  ly: number;
  label: string;
  sub?: string;
  at: number;
  color?: string;
  size?: number;
  sfx?: boolean;
}> = ({ x, y, lx, ly, label, sub, at, color, size = 44, sfx = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const c = color ?? t.accent;
  const draw = ease(frame, [at, at + 10]);
  const dot = pop(frame, fps, at);
  const lab = pop(frame, fps, at + 7);
  const ex = x + (lx - x) * draw;
  const ey = y + (ly - y) * draw;
  const right = lx >= x;

  return (
    <>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        <circle cx={x} cy={y} r={14 * dot} fill={c} />
        <circle cx={x} cy={y} r={14 + 26 * dot} fill="none" stroke={c} strokeOpacity={0.35 * (1 - (frame - at) / 40)} strokeWidth={3} />
        <line x1={x} y1={y} x2={ex} y2={ey} stroke={c} strokeWidth={4} strokeLinecap="round" />
      </svg>
      <div
        style={{
          position: "absolute",
          left: lx,
          top: ly,
          transform: `translate(${right ? "12px" : "calc(-100% - 12px)"}, -50%) scale(${lab})`,
          transformOrigin: right ? "left center" : "right center",
          opacity: Math.min(1, lab * 2),
          textAlign: right ? "left" : "right",
          fontFamily: fonts.body,
          background: "rgba(0,0,0,0.6)",
          border: `2px solid ${c}55`,
          borderRadius: 18,
          padding: "10px 20px",
          backdropFilter: "blur(8px)",
        }}
      >
        <div style={{ color: c, fontWeight: 900, fontSize: size, whiteSpace: "nowrap", textShadow: "0 4px 20px rgba(0,0,0,.6)" }}>
          {label}
        </div>
        {sub && (
          <div style={{ color: t.muted, fontWeight: 700, fontSize: size * 0.6, marginTop: 4, whiteSpace: "nowrap" }}>{sub}</div>
        )}
      </div>
      {sfx && <Sfx name="pop" at={at + 7} volume={0.35} />}
    </>
  );
};

/** Anillo/rectángulo que se dibuja alrededor de algo para resaltarlo. */
export const Highlight: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  at: number;
  color?: string;
  radius?: number;
}> = ({ x, y, w, h, at, color, radius = 24 }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const c = color ?? t.accent3;
  const p = ease(frame, [at, at + 14]);
  const perim = 2 * (w + h);
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
      <rect
        x={x - w / 2}
        y={y - h / 2}
        width={w}
        height={h}
        rx={radius}
        fill="none"
        stroke={c}
        strokeWidth={6}
        strokeDasharray={perim}
        strokeDashoffset={perim * (1 - p)}
        style={{ filter: `drop-shadow(0 0 14px ${c})` }}
      />
    </svg>
  );
};
