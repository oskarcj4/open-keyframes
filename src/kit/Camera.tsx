import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { noise2D } from "@remotion/noise";
import { FOCUS, W } from "./theme";

export type CamKey = { f: number; x?: number; y?: number; zoom?: number; rot?: number };

/**
 * Cámara virtual sobre un "mundo" de 1080x1920.
 * Cada key dice: en el frame f, mira al punto (x,y) con este zoom.
 * El punto mirado queda centrado en la zona de foco (encima de los subtítulos).
 *
 *   <Camera keys={[{ f: 0, zoom: 1 }, { f: w("sensor"), x: 540, y: 600, zoom: 1.8 }]}>
 *
 * Por qué: el zoom dirigido es la forma más barata de crear "cambio visual"
 * cada 2-3 s sin inventar escenas nuevas, y guía el ojo a lo que se explica.
 */
export const Camera: React.FC<{
  keys: CamKey[];
  drift?: number; // 0 = fija, 1 = "cámara en mano" sutil
  focusY?: number;
  children: React.ReactNode;
}> = ({ keys, drift = 1, focusY = FOCUS.cy, children }) => {
  const frame = useCurrentFrame();
  const ks = [...keys].sort((a, b) => a.f - b.f);
  const filled: Required<CamKey>[] = [];
  let prev: Required<CamKey> = { f: 0, x: W / 2, y: focusY, zoom: 1, rot: 0 };
  for (const k of ks) {
    prev = { f: k.f, x: k.x ?? prev.x, y: k.y ?? prev.y, zoom: k.zoom ?? prev.zoom, rot: k.rot ?? prev.rot };
    filled.push(prev);
  }
  if (filled.length === 0) filled.push(prev);

  const val = (prop: "x" | "y" | "zoom" | "rot") => {
    if (filled.length === 1) return filled[0][prop];
    const i = filled.findIndex((k) => k.f > frame);
    if (i === -1) return filled[filled.length - 1][prop];
    if (i === 0) return filled[0][prop];
    const a = filled[i - 1];
    const b = filled[i];
    // cada movimiento dura como máximo 20 frames (~0.66 s): rápido y decidido
    const start = Math.max(a.f, b.f - 20);
    return interpolate(frame, [start, b.f], [a[prop], b[prop]], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.65, 0, 0.2, 1),
    });
  };

  // Para que la cámara LLEGUE en f (cuando se dice la palabra), el movimiento termina en f.
  const zoom = val("zoom");
  const x = val("x") + noise2D("camx", frame / 90, 0) * 6 * drift;
  const y = val("y") + noise2D("camy", 0, frame / 90) * 6 * drift;
  const rot = val("rot") + noise2D("camr", frame / 120, 7) * 0.25 * drift;
  const tx = W / 2 - x * zoom;
  const ty = focusY - y * zoom;

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          transformOrigin: "0 0",
          transform: `translate(${tx}px, ${ty}px) scale(${zoom}) rotate(${rot}deg)`,
        }}
      >
        {children}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
