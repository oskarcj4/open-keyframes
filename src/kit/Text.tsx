import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { pop } from "./anim";
import { fonts, useTheme } from "./theme";
import { useScene } from "./timeline";

/**
 * Texto cinético grande (ganchos, títulos, remates).
 * Marca palabras con *asteriscos* para colorearlas.
 * sync="voice": cada palabra entra cuando la voz la dice (busca en la escena).
 * sync="stagger": entran escalonadas desde `at`, cada `gap` frames.
 */
export const KineticText: React.FC<{
  text: string;
  x?: number;
  y: number;
  size?: number;
  width?: number;
  sync?: "voice" | "stagger";
  at?: number;
  gap?: number;
  color?: string;
  emphColor?: string;
  align?: "center" | "left";
  font?: "display" | "body";
  weight?: number;
  after?: number; // con sync="voice": solo busca palabras dichas desde este frame
}> = ({
  text,
  x = 540,
  y,
  size = 120,
  width = 900,
  sync = "voice",
  at = 0,
  gap = 4,
  color,
  emphColor,
  align = "center",
  font = "display",
  weight = 700,
  after,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const scene = useScene();
  const tokens = text.split(/\s+/).filter(Boolean);
  // búsqueda secuencial: cada palabra se busca después de la anterior (maneja repeticiones)
  let cursor = after ?? 0;
  const starts = tokens.map((tok, i) => {
    if (sync === "stagger") return at + i * gap;
    const f = scene.wAfter(tok.replace(/\*/g, ""), cursor, -1);
    if (f < 0) return at + i * gap;
    cursor = f + 1;
    return f;
  });

  // énfasis por tramos: "*más de cien*" colorea las tres palabras
  let inEmph = false;
  const emphs = tokens.map((tok) => {
    if (tok.startsWith("*")) inEmph = true;
    const e = inEmph || tok.includes("*");
    if (tok.replace(/[.,!?;:…]+$/, "").endsWith("*")) inEmph = false;
    return e;
  });

  return (
    <div
      style={{
        position: "absolute",
        left: x - width / 2,
        width,
        top: y,
        transform: "translateY(-50%)",
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : "flex-start",
        gap: `0 ${size * 0.26}px`,
        fontFamily: font === "display" ? fonts.display : fonts.body,
        fontWeight: weight,
        fontSize: size,
        lineHeight: 1.02,
        letterSpacing: -size * 0.03,
      }}
    >
      {tokens.map((tok, i) => {
        const emph = emphs[i];
        const clean = tok.replace(/\*/g, "");
        const start = starts[i];
        const p = pop(frame, fps, start, { damping: 11, stiffness: 220 });
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              color: emph ? emphColor ?? t.accent : color ?? t.fg,
              opacity: Math.min(1, p * 2),
              transform: `translateY(${(1 - p) * size * 0.5}px) scale(${0.7 + 0.3 * p})`,
              textShadow: emph ? `0 0 40px ${emphColor ?? t.accent}66` : "0 10px 40px rgba(0,0,0,0.5)",
            }}
          >
            {clean}
          </span>
        );
      })}
    </div>
  );
};

/** Etiqueta pequeña tipo "chip" (unidades, nombres de piezas). */
export const Tag: React.FC<{
  x: number;
  y: number;
  text: string;
  color?: string;
  at?: number;
  size?: number;
  anchor?: "center" | "left" | "right";
}> = ({ x, y, text, color, at = 0, size = 38, anchor = "center" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const p = pop(frame, fps, at);
  const c = color ?? t.accent;
  const tx = anchor === "center" ? "-50%" : anchor === "right" ? "-100%" : "0";
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(${tx}, -50%) scale(${p})`,
        opacity: Math.min(1, p * 2),
        padding: `${size * 0.28}px ${size * 0.55}px`,
        borderRadius: size * 0.5,
        background: `${c}22`,
        border: `3px solid ${c}`,
        color: c,
        fontFamily: fonts.body,
        fontWeight: 800,
        fontSize: size,
        whiteSpace: "nowrap",
        boxShadow: `0 0 30px ${c}44`,
        backdropFilter: "blur(6px)",
      }}
    >
      {text}
    </div>
  );
};
