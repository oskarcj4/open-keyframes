import React, { useContext } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { pop } from "./anim";
import { alpha, shade, useTheme } from "./theme";
import { SceneCtx, useTimeline } from "./timeline";

export type Mood = "neutral" | "happy" | "surprised" | "thinking" | "sad";

/**
 * "Bit": mascota original (pantallita con antena). Habla sincronizada con la voz:
 * la boca se abre mientras suena una palabra (usa timeline.json, no requiere audio).
 * Por qué una mascota: un personaje recurrente crea reconocimiento de cuenta
 * ("es el canal del robotito") y da expresiones para reaccionar a los datos.
 * Puedes reemplazarla por la tuya manteniendo las mismas props.
 */
export const Mascot: React.FC<{
  x: number;
  y: number;
  scale?: number;
  mood?: Mood;
  look?: "center" | "left" | "right" | "up" | "down";
  enterAt?: number;
  talk?: boolean;
  color?: string;
  point?: "left" | "right" | null;
}> = ({ x, y, scale = 1, mood = "neutral", look = "center", enterAt = 0, talk = true, color, point = null }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const tl = useTimeline();
  const c = color ?? t.accent;
  const enter = pop(frame, fps, enterAt, { damping: 10 });

  // frame global para sincronizar la boca con la voz
  // dentro de una escena el frame es local: sumamos el inicio de la escena
  const scene = useContext(SceneCtx);
  const globalNow = frame / fps + (scene?.startSec ?? 0);
  const words = tl.beats.flatMap((b) => b.words);
  const speaking = talk && words.some((w) => globalNow >= w.s && globalNow < w.e);
  const mouth = speaking ? 0.35 + 0.65 * Math.abs(Math.sin(frame * 0.85)) : mood === "surprised" ? 0.8 : 0.05;

  const blink = frame % 97 < 4 ? 0.1 : 1;
  const bob = Math.sin(frame / 9) * 8;
  const lx = { center: 0, left: -14, right: 14, up: 0, down: 0 }[look];
  const ly = { center: 0, left: 0, right: 0, up: -12, down: 12 }[look];
  const eyeH = (mood === "happy" ? 22 : mood === "surprised" ? 54 : 44) * blink;
  const brow = mood === "thinking" ? -8 : mood === "sad" ? 8 : 0;

  return (
    <svg
      width={420}
      height={480}
      viewBox="-210 -260 420 480"
      style={{ position: "absolute", left: x - 210, top: y - 260, transform: `scale(${scale * enter}) translateY(${bob}px)`, overflow: "visible" }}
    >
      {/* antena */}
      <line x1={0} y1={-150} x2={0} y2={-215} stroke={shade(c, -0.2)} strokeWidth={10} strokeLinecap="round" />
      <circle cx={0} cy={-222} r={18} fill={t.accent3} style={{ filter: `drop-shadow(0 0 ${speaking ? 18 : 8}px ${t.accent3})` }} />
      {/* brazo que señala */}
      {point && (
        <path
          d={point === "right" ? "M 150 20 Q 230 0 260 -50" : "M -150 20 Q -230 0 -260 -50"}
          stroke={shade(c, -0.3)}
          strokeWidth={26}
          strokeLinecap="round"
          fill="none"
        />
      )}
      {/* cuerpo */}
      <rect x={-170} y={-150} width={340} height={300} rx={90} fill={shade(c, -0.25)} />
      <rect x={-150} y={-132} width={300} height={250} rx={74} fill={shade(t.bg, 0.05)} stroke={alpha(c, 0.8)} strokeWidth={6} />
      {/* ojos */}
      <g transform={`translate(${lx} ${ly})`}>
        {mood === "happy" ? (
          <>
            <path d="M -86 -10 Q -60 -44 -34 -10" stroke={c} strokeWidth={14} fill="none" strokeLinecap="round" />
            <path d="M 34 -10 Q 60 -44 86 -10" stroke={c} strokeWidth={14} fill="none" strokeLinecap="round" />
          </>
        ) : (
          <>
            <rect x={-80} y={-24 - eyeH / 2} width={40} height={Math.max(6, eyeH)} rx={20} fill={c} style={{ filter: `drop-shadow(0 0 10px ${c})` }} />
            <rect x={40} y={-24 - eyeH / 2} width={40} height={Math.max(6, eyeH)} rx={20} fill={c} style={{ filter: `drop-shadow(0 0 10px ${c})` }} />
          </>
        )}
        {brow !== 0 && (
          <>
            <line x1={-88} y1={-72 + brow} x2={-36} y2={-72 - brow} stroke={c} strokeWidth={9} strokeLinecap="round" />
            <line x1={36} y1={-72 - brow} x2={88} y2={-72 + brow} stroke={c} strokeWidth={9} strokeLinecap="round" />
          </>
        )}
        {/* boca */}
        <rect x={-34} y={42 - 30 * mouth} width={68} height={10 + 52 * mouth} rx={22} fill={c} opacity={0.95} />
      </g>
      {/* pies */}
      <rect x={-110} y={150} width={70} height={36} rx={16} fill={shade(c, -0.45)} />
      <rect x={40} y={150} width={70} height={36} rx={16} fill={shade(c, -0.45)} />
    </svg>
  );
};
