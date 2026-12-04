import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { pop } from "./anim";
import { SelectBox } from "./Studio";
import { alpha, CAPTION_Y, fonts, useTheme } from "./theme";
import type { Beat, Word } from "./timeline";

export type CaptionOptions = {
  y?: number;
  size?: number;
  maxWords?: number; // palabras por "golpe" (2-3 retiene mejor que frases largas)
  maxChars?: number;
  uppercase?: boolean;
  /** pop/karaoke/clean: grandes en MAYÚSCULAS abajo. studio: arriba, minúscula, palabras que aparecen al decirse y énfasis con recuadro de selección. */
  style?: "pop" | "karaoke" | "clean" | "studio";
};

type Chunk = { words: Word[]; s: number; e: number };

const buildChunks = (words: Word[], maxWords: number, maxChars: number): Chunk[] => {
  const chunks: Chunk[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) chunks.push({ words: cur, s: cur[0].s, e: cur[cur.length - 1].e });
    cur = [];
  };
  for (const w of words) {
    const len = cur.reduce((a, x) => a + x.w.length + 1, 0) + w.w.length;
    if (cur.length >= maxWords || (cur.length > 0 && len > maxChars)) flush();
    cur.push(w);
    if (/[.!?;:,…]$/.test(w.w)) flush();
  }
  flush();
  // cada chunk se queda hasta que empieza el siguiente (sin parpadeos en pausas cortas)
  for (let i = 0; i < chunks.length; i++) {
    const next = chunks[i + 1];
    chunks[i].e = next ? Math.min(next.s, chunks[i].e + 0.6) : chunks[i].e + 0.1;
  }
  return chunks;
};

/**
 * Subtítulos palabra por palabra. La palabra que suena se ilumina;
 * las palabras marcadas con *asteriscos* en el guion salen en color de énfasis.
 * Por qué: ~80% del público ve sin sonido al inicio; el texto grande y rítmico
 * es lo que sostiene los primeros segundos.
 */
export const Captions: React.FC<{
  beats: Beat[];
  hidden?: Array<[number, number]>; // rangos en segundos donde no mostrar
  opts?: CaptionOptions;
}> = ({ beats, hidden = [], opts = {} }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const style = opts.style ?? "pop";
  const studio = style === "studio";
  const {
    y = studio ? 330 : CAPTION_Y,
    size = studio ? 72 : 86,
    maxWords = studio ? 7 : 3,
    maxChars = studio ? 30 : 18,
    uppercase = !studio,
  } = opts;

  const chunks = useMemo(
    () => buildChunks(beats.flatMap((b) => b.words), maxWords, maxChars),
    [beats, maxWords, maxChars],
  );
  const now = frame / fps;
  if (hidden.some(([a, b]) => now >= a && now < b)) return null;
  const chunk = chunks.find((c) => now >= c.s && now < c.e);
  if (!chunk) return null;

  const enter = pop(frame, fps, Math.round(chunk.s * fps), { damping: 12, stiffness: 260 });

  if (studio) {
    const shown = chunk.words.filter((w) => now >= w.s - 0.02);
    return (
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        {/* degradado superior: legibilidad cuando la cámara acerca algo hasta la zona del texto */}
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: y + 200, background: `linear-gradient(180deg, ${alpha(t.bg, 0.92)} 0%, ${alpha(t.bg, 0.75)} 55%, transparent 100%)` }} />
        <div
          style={{
            position: "absolute",
            left: 90,
            right: 90,
            top: y,
            transform: "translateY(-50%)",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "0.08em 0.26em",
            fontFamily: fonts.body,
            fontSize: size,
            lineHeight: 1.18,
            letterSpacing: -0.5,
            textAlign: "center",
          }}
        >
          {shown.map((w, i) => {
            const at = Math.round(w.s * fps);
            const a = Math.min(1, (frame - at + 1) / 5);
            const active = now >= w.s && now < Math.max(w.e, w.s + 0.15);
            const txt = w.w.replace(/[*]/g, "");
            const color = w.emph || active ? t.fg : alpha(t.fg, 0.55);
            const inner = <span style={{ color, fontWeight: w.emph ? 700 : 500 }}>{txt}</span>;
            return (
              <span key={i} style={{ display: "inline-block", opacity: a, transform: `translateY(${(1 - a) * 14}px)`, textShadow: "0 4px 24px rgba(0,0,0,.6)" }}>
                {w.emph ? <SelectBox at={at}>{inner}</SelectBox> : inner}
              </span>
            );
          })}
        </div>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {/* banda oscura muy suave: legibilidad sobre visuales cargados sin "tapar" */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: y - 210,
          height: 420,
          background: "radial-gradient(ellipse 70% 50% at 50% 50%, rgba(0,0,0,0.45), transparent 75%)",
          opacity: Math.min(1, enter * 1.5),
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 70,
          right: 150,
          top: y,
          transform: `translateY(-50%) scale(${style === "clean" ? 1 : 0.82 + 0.18 * enter})`,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "0 0.3em",
          fontFamily: fonts.body,
          fontWeight: 900,
          fontSize: size,
          lineHeight: 1.08,
          letterSpacing: -1,
          textAlign: "center",
          textTransform: uppercase ? "uppercase" : "none",
        }}
      >
        {chunk.words.map((w, i) => {
          const active = now >= w.s && now < Math.max(w.e, w.s + 0.12);
          const spoken = now >= w.s;
          const color = w.emph ? t.accent3 : active && style !== "clean" ? t.accent : t.fg;
          const wp = pop(frame, fps, Math.round(w.s * fps), { damping: 10, stiffness: 300 });
          return (
            <span
              key={i}
              style={{
                color,
                opacity: style === "karaoke" ? (spoken ? 1 : 0.35) : 1,
                display: "inline-block",
                transform: active && style === "pop" ? `scale(${1 + 0.07 * wp})` : "scale(1)",
                WebkitTextStroke: "14px rgba(0,0,0,0.92)",
                paintOrder: "stroke fill",
                textShadow: "0 8px 30px rgba(0,0,0,0.55)",
              }}
            >
              {w.w.replace(/[*]/g, "")}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
