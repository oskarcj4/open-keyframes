import { createContext, useContext } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";

/** Formato de public/reels/<slug>/timeline.json (tiempos en segundos). */
export type Word = { w: string; s: number; e: number; emph?: boolean };
export type Beat = { id: string; text: string; start: number; end: number; words: Word[] };
export type Timeline = {
  slug: string;
  title?: string;
  cover?: { text?: string; at?: number | null };
  fps: number;
  duration: number;
  audio?: string | null; // ruta relativa a public/
  engine?: string;
  beats: Beat[];
};

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9ñ%]+/g, "");

type ReelCtxValue = { timeline: Timeline };
export const ReelCtx = createContext<ReelCtxValue | null>(null);

type SceneCtxValue = {
  beats: Beat[];
  words: Word[];
  startSec: number;
  startFrame: number;
  durationInFrames: number;
};
export const SceneCtx = createContext<SceneCtxValue | null>(null);

export const useTimeline = () => {
  const c = useContext(ReelCtx);
  if (!c) throw new Error("useTimeline() fuera de un <Reel>");
  return c.timeline;
};

/**
 * Hook principal para escenas. Todo en frames LOCALES de la escena.
 *
 *   const { frame, dur, w, wEnd, beatAt } = useScene();
 *   const t = w("electrodos");      // frame donde se dice "electrodos"
 *   const t2 = w("carga", 1);       // segunda vez que se dice "carga"
 *
 * Así cada animación cae exactamente cuando la voz dice la palabra.
 */
export const useScene = () => {
  const c = useContext(SceneCtx);
  if (!c) throw new Error("useScene() solo funciona dentro de una escena del Reel");
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const toLocal = (sec: number) => Math.round((sec - c.startSec) * fps);

  const find = (query: string, nth = 0): Word | null => {
    const q = norm(query);
    let k = 0;
    for (const word of c.words) {
      if (norm(word.w).startsWith(q)) {
        if (k === nth) return word;
        k++;
      }
    }
    return null;
  };

  /** Frame local donde EMPIEZA la palabra. Si no existe, avisa y devuelve fallback. */
  const w = (query: string, nth = 0, fallback = 0): number => {
    const word = find(query, nth);
    if (!word) {
      console.warn(`[open-keyframes] palabra no encontrada en la escena: "${query}" (#${nth})`);
      return fallback;
    }
    return toLocal(word.s);
  };
  /** Como w(), pero solo busca palabras dichas a partir del frame local `after`. */
  const wAfter = (query: string, after: number, fallback = after): number => {
    const q = norm(query);
    for (const word of c.words) {
      const f = toLocal(word.s);
      if (f >= after && norm(word.w).startsWith(q)) return f;
    }
    return fallback;
  };
  const wEnd = (query: string, nth = 0, fallback = 0): number => {
    const word = find(query, nth);
    return word ? toLocal(word.e) : fallback;
  };
  /** Frame local donde empieza el beat con ese id (para escenas que abarcan varios beats). */
  const beatAt = (id: string): number => {
    const b = c.beats.find((x) => x.id === id);
    return b ? toLocal(b.start) : 0;
  };
  const beatEnd = (id: string): number => {
    const b = c.beats.find((x) => x.id === id);
    return b ? toLocal(b.end) : c.durationInFrames;
  };

  return {
    frame,
    fps,
    dur: c.durationInFrames,
    progress: Math.min(1, frame / Math.max(1, c.durationInFrames)),
    globalFrame: frame + c.startFrame,
    beats: c.beats,
    words: c.words,
    w,
    wAfter,
    wEnd,
    beatAt,
    beatEnd,
    sec: (s: number) => Math.round(s * fps),
  };
};
