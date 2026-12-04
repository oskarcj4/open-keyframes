import React from "react";
import { Audio, Sequence, staticFile } from "remotion";

/**
 * Efectos de sonido generados por tools/sfx.py (propios, sin licencias).
 * Nombres: whoosh, swoosh, pop, click, tick, ding, riser, boom, glitch, tap, zap, success, error
 */
export type SfxName =
  | "whoosh"
  | "swoosh"
  | "pop"
  | "click"
  | "tick"
  | "ding"
  | "riser"
  | "boom"
  | "glitch"
  | "tap"
  | "zap"
  | "success"
  | "error";

export const Sfx: React.FC<{ name: SfxName; at: number; volume?: number }> = ({ name, at, volume = 0.5 }) => {
  if (at < 0) return null;
  return (
    <Sequence from={Math.round(at)} durationInFrames={90} layout="none" name={`sfx:${name}`}>
      <Audio src={staticFile(`sfx/${name}.wav`)} volume={volume} />
    </Sequence>
  );
};
