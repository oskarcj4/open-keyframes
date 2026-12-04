import React from "react";
import { AbsoluteFill, Audio, Freeze, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Background, BackgroundKind } from "./Background";
import { CaptionOptions, Captions } from "./Captions";
import { ensureFonts } from "./fonts";
import { CameraMotionBlur } from "@remotion/motion-blur";
import { getQuality } from "./quality";
import { Sfx } from "./Sfx";
import { StudioBackdrop } from "./Studio";
import { Palette, palettes, ThemeProvider, useTheme } from "./theme";
import { Beat, ReelCtx, SceneCtx, Timeline } from "./timeline";

ensureFonts();

export type Transition = "cut" | "zoom" | "whip" | "slide" | "flash" | "blur";

export type SceneDef = {
  /** id(s) de beat de reel.json que cubre esta escena */
  beats: string | string[];
  Scene: React.FC;
  transition?: Transition;
  captions?: boolean;
  background?: BackgroundKind | "studio";
  /** motion blur real en esta escena si el perfil de potencia lo permite (max). Úsalo en escenas con movimiento rápido. */
  motionBlur?: boolean;
};

export type ReelDef = {
  slug: string;
  /** usa el guion/voz (public/reels/<source>/timeline.json) de otro reel: variantes de estilo del mismo video */
  source?: string;
  palette?: keyof typeof palettes | Palette;
  background?: BackgroundKind | "studio";
  scenes: SceneDef[];
  captions?: CaptionOptions | false;
  music?: string | null; // ruta en public/, p.ej. "music/bed.wav"
  musicVolume?: number;
  progressBar?: boolean;
  /** Overlay persistente sobre todas las escenas (marca de agua, mascota fija...) */
  Overlay?: React.FC;
};

export const defineReel = (def: ReelDef) => def;

const TRANS_LEN = 9;

const SceneShell: React.FC<{ transition: Transition; children: React.ReactNode }> = ({ transition, children }) => {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, TRANS_LEN], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const e = 1 - Math.pow(1 - p, 3);
  let style: React.CSSProperties = {};
  if (transition === "zoom") style = { transform: `scale(${1.35 - 0.35 * e})`, filter: `blur(${(1 - e) * 14}px)`, opacity: 0.3 + 0.7 * e };
  if (transition === "whip") style = { transform: `translateX(${(1 - e) * 1080}px) skewX(${(1 - e) * -12}deg)`, filter: `blur(${(1 - e) * 24}px)` };
  if (transition === "slide") style = { transform: `translateY(${(1 - e) * 1920}px)` };
  if (transition === "blur") style = { filter: `blur(${(1 - e) * 30}px)`, opacity: e };
  return (
    <AbsoluteFill style={style}>
      {children}
      {transition === "flash" && <AbsoluteFill style={{ background: "#fff", opacity: (1 - p) * 0.8 }} />}
    </AbsoluteFill>
  );
};

const ProgressBar: React.FC = () => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const t = useTheme();
  return (
    <div style={{ position: "absolute", top: 0, left: 0, height: 10, width: `${(f / durationInFrames) * 100}%`, background: t.accent, boxShadow: `0 0 20px ${t.accent}` }} />
  );
};

export type ReelProps = { slug: string; timeline?: Timeline; hideCaptions?: boolean };

export const makeReelComponent = (def: ReelDef): React.FC<ReelProps> => {
  const Comp: React.FC<ReelProps> = ({ timeline, hideCaptions }) => {
    const { fps } = useVideoConfig();
    if (!timeline) {
      throw new Error(`Falta public/reels/${def.slug}/timeline.json. Corre: python3 tools/voice.py reels/${def.slug}/reel.json`);
    }
    const palette = typeof def.palette === "object" ? def.palette : palettes[def.palette ?? "midnight"];
    // duración desde el timeline (no desde la composición): así la portada de 1 frame usa los mismos rangos
    const durationInFrames = Math.max(2, Math.ceil(timeline.duration * fps));
    const byId = new Map<string, Beat>(timeline.beats.map((b) => [b.id, b]));

    // Rango de cada escena: desde su primer beat hasta el inicio de la siguiente escena.
    const ranges = def.scenes.map((s) => {
      const ids = Array.isArray(s.beats) ? s.beats : [s.beats];
      const beats = ids.map((id) => {
        const b = byId.get(id);
        if (!b) throw new Error(`La escena usa el beat "${id}", que no existe en timeline.json`);
        return b;
      });
      return { def: s, beats, start: Math.min(...beats.map((b) => b.start)) };
    });
    ranges.sort((a, b) => a.start - b.start);
    ranges[0].start = 0; // la primera escena arranca en el frame 0: sin pantalla vacía
    const hidden: Array<[number, number]> = [];

    const seqs = ranges.map((r, i) => {
      const from = Math.round(r.start * fps);
      const to = i + 1 < ranges.length ? Math.round(ranges[i + 1].start * fps) : durationInFrames;
      if (r.def.captions === false) hidden.push([r.start, i + 1 < ranges.length ? ranges[i + 1].start : 1e9]);
      return { ...r, from, len: Math.max(1, to - from) };
    });

    return (
      <ThemeProvider value={palette}>
        <ReelCtx.Provider value={{ timeline }}>
          <AbsoluteFill style={{ background: palette.bg }}>
            {def.background === "studio" ? <StudioBackdrop /> : <Background kind={def.background ?? "grid"} />}
            {seqs.map((s, i) => {
              const tr = s.def.transition ?? (i === 0 ? "cut" : "zoom");
              return (
                <Sequence key={i} from={s.from} durationInFrames={s.len} name={`escena:${(Array.isArray(s.def.beats) ? s.def.beats : [s.def.beats]).join("+")}`}>
                  <SceneCtx.Provider
                    value={{ beats: s.beats, words: s.beats.flatMap((b) => b.words), startSec: s.from / fps, startFrame: s.from, durationInFrames: s.len }}
                  >
                    {s.def.background && s.def.background !== def.background && (s.def.background === "studio" ? <StudioBackdrop /> : <Background kind={s.def.background} />)}
                    <SceneShell transition={tr}>
                      {s.def.motionBlur && getQuality().motionBlur > 0 ? (
                        <CameraMotionBlur samples={getQuality().motionBlur} shutterAngle={180}>
                          <s.def.Scene />
                        </CameraMotionBlur>
                      ) : (
                        <s.def.Scene />
                      )}
                    </SceneShell>
                  </SceneCtx.Provider>
                  {i > 0 && (tr === "whip" || tr === "zoom" || tr === "slide") && <Sfx name={tr === "zoom" ? "swoosh" : "whoosh"} at={0} volume={0.35} />}
                  {i > 0 && tr === "flash" && <Sfx name="boom" at={0} volume={0.4} />}
                </Sequence>
              );
            })}
            {def.Overlay && <def.Overlay />}
            {def.captions !== false && !hideCaptions && <Captions beats={timeline.beats} hidden={hidden} opts={def.captions ?? {}} />}
            {def.progressBar && <ProgressBar />}
            {timeline.audio && <Audio src={staticFile(timeline.audio)} />}
            {def.music && (
              <Audio
                src={staticFile(def.music)}
                loop
                volume={(f) =>
                  (def.musicVolume ?? 0.12) *
                  (durationInFrames > 60
                    ? interpolate(f, [0, 15, durationInFrames - 20, durationInFrames], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
                    : 1)
                }
              />
            )}
          </AbsoluteFill>
        </ReelCtx.Provider>
      </ThemeProvider>
    );
  };
  return Comp;
};

/**
 * Portada (cover) del reel: congela un frame del video y pone el título encima.
 * Se registra sola como composición "<slug>-cover". Por qué: la portada decide
 * el clic en el perfil/grid; un frame fuerte + 3-5 palabras grandes funciona mejor.
 */
export const makeCoverComponent = (def: ReelDef): React.FC<ReelProps> => {
  const Reel = makeReelComponent(def);
  const Cover: React.FC<ReelProps> = (props) => {
    const { fps } = useVideoConfig();
    const tl = props.timeline;
    if (!tl) return null;
    const palette = typeof def.palette === "object" ? def.palette : palettes[def.palette ?? "midnight"];
    const hook = tl.beats[0];
    const at = tl.cover?.at ?? (hook ? Math.max(0, hook.end - 0.25) : 1);
    const text = (tl.cover?.text ?? tl.title ?? "").trim();
    const words = text.split(/\s+/);
    return (
      <AbsoluteFill>
        <Freeze frame={Math.round(at * fps)}>
          <Reel {...props} hideCaptions />
        </Freeze>
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,.82) 0%, rgba(0,0,0,.35) 40%, transparent 60%)" }} />
        <div
          style={{
            position: "absolute",
            top: 260,
            left: 70,
            right: 70,
            textAlign: "center",
            fontFamily: "Inter",
            fontWeight: 900,
            fontSize: words.length > 5 ? 104 : 128,
            lineHeight: 1.02,
            letterSpacing: -2,
            textTransform: "uppercase",
            color: palette.fg,
            WebkitTextStroke: "16px #000",
            paintOrder: "stroke fill",
          }}
        >
          {words.map((wd, i) => (
            <span key={i} style={{ color: wd.includes("*") ? palette.accent3 : palette.fg }}>
              {wd.replace(/\*/g, "")}{" "}
            </span>
          ))}
        </div>
      </AbsoluteFill>
    );
  };
  return Cover;
};
