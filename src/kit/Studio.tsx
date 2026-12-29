import React from "react";
import { AbsoluteFill, Img, OffthreadVideo, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ease, hash, lin, pop } from "./anim";
import { Sfx } from "./Sfx";
import { alpha, fonts, shade, useTheme } from "./theme";

/**
 * Piezas del estilo "studio": minimalista, casi negro, tipografía limpia,
 * etiquetas técnicas en monoespaciada, ventanas tipo macOS, objetos realistas.
 * Es el lenguaje visual de los explicadores tech más virales del formato.
 */

/** Recuadro de "texto seleccionado" con manijas (el énfasis firma del estilo studio). */
export const SelectBox: React.FC<{ at: number; color?: string; children: React.ReactNode; pad?: number }> = ({ at, color, children, pad = 0.12 }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const c = color ?? t.accent;
  const p = ease(frame, [at, at + 6]);
  return (
    <span style={{ position: "relative", display: "inline-block" }}>
      <span
        style={{
          position: "absolute",
          left: `-${pad}em`,
          top: "-0.02em",
          bottom: "-0.06em",
          width: `calc(${p * 100}% + ${2 * pad * p}em)`,
          border: `0.045em solid ${c}`,
          background: alpha(c, 0.22),
          borderRadius: "0.06em",
          opacity: p > 0 ? 1 : 0,
        }}
      />
      {p > 0.9 && (
        <>
          <span style={{ position: "absolute", left: `-${pad + 0.07}em`, top: "-0.1em", width: "0.14em", height: "0.14em", background: c, borderRadius: "50%" }} />
          <span style={{ position: "absolute", right: `-${pad + 0.07}em`, bottom: "-0.14em", width: "0.14em", height: "0.14em", background: c, borderRadius: "50%" }} />
        </>
      )}
      <span style={{ position: "relative" }}>{children}</span>
    </span>
  );
};

/** Etiqueta técnica monoespaciada ("nginx :80 :443", "Paris eu-west-3"). Se escribe letra por letra. */
export const MonoLabel: React.FC<{
  x: number;
  y: number;
  text: string;
  sub?: string;
  at: number;
  color?: string;
  dot?: string; // color del puntito/ícono
  align?: "left" | "right" | "center";
  size?: number;
  typeSpeed?: number; // caracteres por frame
  sfx?: boolean;
}> = ({ x, y, text, sub, at, color, dot, align = "left", size = 34, typeSpeed = 1.6, sfx = false }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  if (frame < at) return null;
  const n = Math.floor((frame - at) * typeSpeed);
  const shown = text.slice(0, n);
  const subShown = sub ? sub.slice(0, Math.max(0, n - text.length)) : "";
  const tx = align === "left" ? "0" : align === "right" ? "-100%" : "-50%";
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(${tx}, -50%)`,
        fontFamily: fonts.mono,
        fontWeight: 500,
        fontSize: size,
        color: color ?? t.fg,
        textAlign: align,
        whiteSpace: "nowrap",
        textShadow: "0 2px 12px rgba(0,0,0,.8)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: size * 0.35, justifyContent: align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start" }}>
        {dot && <span style={{ width: size * 0.38, height: size * 0.38, borderRadius: "50%", background: dot, boxShadow: `0 0 12px ${dot}` }} />}
        <span>{shown}</span>
      </div>
      {sub && <div style={{ color: t.muted, fontSize: size * 0.8, marginTop: 4 }}>{subShown}</div>}
      {sfx && <Sfx name="tick" at={at} volume={0.2} />}
    </div>
  );
};

/** Ventana tipo macOS (tres puntos + título). El contenido va como children. */
export const Window: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  title?: string;
  at?: number;
  children?: React.ReactNode;
  glass?: boolean;
}> = ({ x, y, w, h, title, at = 0, children, glass = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const p = pop(frame, fps, at, { damping: 16, stiffness: 160 });
  return (
    <div
      style={{
        position: "absolute",
        left: x - w / 2,
        top: y - h / 2,
        width: w,
        height: h,
        borderRadius: 26,
        overflow: "hidden",
        background: glass ? alpha(shade(t.bg2, 0.05), 0.82) : t.bg2,
        border: `1.5px solid ${alpha(t.fg, 0.12)}`,
        boxShadow: "0 40px 120px rgba(0,0,0,.65), inset 0 1px 0 rgba(255,255,255,.06)",
        backdropFilter: "blur(20px)",
        opacity: Math.min(1, p * 1.4),
        transform: `translateY(${(1 - p) * 60}px) scale(${0.92 + 0.08 * p})`,
      }}
    >
      <div style={{ height: 54, display: "flex", alignItems: "center", gap: 12, padding: "0 22px", borderBottom: `1px solid ${alpha(t.fg, 0.07)}` }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <span key={c} style={{ width: 16, height: 16, borderRadius: "50%", background: c }} />
        ))}
        {title && (
          <span style={{ flex: 1, textAlign: "center", marginRight: 84, fontFamily: fonts.body, fontWeight: 600, fontSize: 24, color: t.muted }}>{title}</span>
        )}
      </div>
      <div style={{ position: "absolute", top: 54, left: 0, right: 0, bottom: 0 }}>{children}</div>
    </div>
  );
};

export type LogLine = { text: string; color?: "fg" | "muted" | "good" | "bad" | "accent" | "accent3"; at: number };

/** Ventanita de terminal con líneas que se escriben (logs, comandos, ataques, respuestas de API). */
export const Terminal: React.FC<{ x: number; y: number; w?: number; lines: LogLine[]; title?: string; at: number; size?: number }> = ({
  x,
  y,
  w = 640,
  lines,
  title = "zsh",
  at,
  size = 28,
}) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const h = 54 + 36 + lines.length * size * 1.5;
  return (
    <Window x={x} y={y} w={w} h={h} title={title} at={at}>
      <div style={{ padding: "18px 24px", fontFamily: fonts.mono, fontSize: size, lineHeight: 1.5 }}>
        {lines.map((l, i) => {
          if (frame < l.at) return null;
          const n = Math.floor((frame - l.at) * 2.2);
          const col = (t as Record<string, string>)[l.color ?? "fg"] ?? t.fg;
          return (
            <div key={i} style={{ color: col, whiteSpace: "nowrap", overflow: "hidden" }}>
              {l.text.slice(0, n)}
              {n < l.text.length && <span style={{ background: t.fg, color: t.bg }}> </span>}
            </div>
          );
        })}
      </div>
      {lines.map((l, i) => (
        <Sfx key={i} name="click" at={l.at} volume={0.18} />
      ))}
    </Window>
  );
};

/** Medidor tipo reloj con número central que cuenta (tiempos, velocidades, temperaturas). */
export const Gauge: React.FC<{
  x: number;
  y: number;
  r?: number;
  value: number; // valor mostrado en este frame (anímalo tú con ease/lin)
  max: number;
  label?: string;
  decimals?: number;
  color?: string;
  at?: number;
}> = ({ x, y, r = 230, value, max, label, decimals = 1, color, at = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const c = color ?? t.fg;
  const p = pop(frame, fps, at, { damping: 15 });
  const ticks = 60;
  const ang = (v: number) => -225 + (Math.min(v, max) / max) * 270;
  const needle = ang(value);
  return (
    <svg
      width={r * 2 + 40}
      height={r * 2 + 40}
      viewBox={`${-r - 20} ${-r - 20} ${r * 2 + 40} ${r * 2 + 40}`}
      style={{ position: "absolute", left: x - r - 20, top: y - r - 20, transform: `scale(${0.8 + 0.2 * p})`, opacity: Math.min(1, p * 1.5), overflow: "visible" }}
    >
      <defs>
        <radialGradient id="gauge-face">
          <stop offset="0" stopColor={shade(t.bg2, 0.12)} />
          <stop offset="1" stopColor={shade(t.bg2, -0.3)} />
        </radialGradient>
        <linearGradient id="gauge-ring" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d9d9de" />
          <stop offset="0.5" stopColor="#6b6b70" />
          <stop offset="1" stopColor="#cfcfd4" />
        </linearGradient>
      </defs>
      <circle r={r + 14} fill="url(#gauge-ring)" />
      <circle r={r} fill="url(#gauge-face)" />
      {Array.from({ length: ticks + 1 }).map((_, i) => {
        const a = ((-225 + (i / ticks) * 270) * Math.PI) / 180;
        const big = i % 10 === 0;
        const r1 = r - (big ? 34 : 20);
        return (
          <line
            key={i}
            x1={Math.cos(a) * r1}
            y1={Math.sin(a) * r1}
            x2={Math.cos(a) * (r - 8)}
            y2={Math.sin(a) * (r - 8)}
            stroke={big ? t.fg : alpha(t.fg, 0.4)}
            strokeWidth={big ? 5 : 2.5}
          />
        );
      })}
      {Array.from({ length: 7 }).map((_, i) => {
        const a = ((-225 + (i / 6) * 270) * Math.PI) / 180;
        return (
          <text key={i} x={Math.cos(a) * (r - 64)} y={Math.sin(a) * (r - 64) + 10} textAnchor="middle" fill={alpha(t.fg, 0.7)} fontFamily={fonts.body} fontWeight={700} fontSize={26}>
            {Math.round((max / 6) * i)}
          </text>
        );
      })}
      <g transform={`rotate(${needle + 90})`}>
        <line x1={0} y1={20} x2={0} y2={-(r - 30)} stroke={t.accent2} strokeWidth={5} strokeLinecap="round" />
      </g>
      <circle r={12} fill={t.accent2} />
      <text y={28} textAnchor="middle" fill={c} fontFamily={fonts.body} fontWeight={800} fontSize={r * 0.42} style={{ fontVariantNumeric: "tabular-nums" }}>
        {value.toFixed(decimals)}
      </text>
      {label && (
        <text y={r * 0.7} textAnchor="middle" fill={t.muted} fontFamily={fonts.mono} fontWeight={500} fontSize={Math.max(16, r * 0.11)} letterSpacing={2}>
          {label}
        </text>
      )}
    </svg>
  );
};

/** Rayos de luz radiales detrás del protagonista (momentos "épicos", revelaciones). */
export const LightRays: React.FC<{ x: number; y: number; at?: number; color?: string; count?: number; length?: number }> = ({
  x,
  y,
  at = 0,
  color,
  count = 26,
  length = 900,
}) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const c = color ?? t.accent2;
  const o = ease(frame, [at, at + 18]);
  const rot = frame * 0.12;
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, opacity: o, mixBlendMode: "screen" }}>
      <defs>
        <radialGradient id="rays-fade" cx={x} cy={y} r={length} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={c} stopOpacity={0.9} />
          <stop offset="0.6" stopColor={c} stopOpacity={0.18} />
          <stop offset="1" stopColor={c} stopOpacity={0} />
        </radialGradient>
      </defs>
      <g transform={`translate(${x} ${y}) rotate(${rot})`}>
        {Array.from({ length: count }).map((_, i) => {
          const a = (i / count) * 360 + hash(i) * 8;
          const wdt = 1.5 + hash(i + 3) * 4;
          const len = length * (0.55 + hash(i + 7) * 0.45);
          return <polygon key={i} points={`0,0 ${len},${-wdt * 6} ${len},${wdt * 6}`} fill="url(#rays-fade)" transform={`rotate(${a})`} opacity={0.35 + 0.4 * hash(i + 11)} />;
        })}
      </g>
      <circle cx={x} cy={y} r={180} fill={c} opacity={0.18} style={{ filter: "blur(40px)" }} />
    </svg>
  );
};

/**
 * Imagen de public/ (foto, render 3D, objeto recortado con fondo transparente).
 * Entra con resorte y flota suavemente. Para objetos realistas generados con tools/image.py.
 */
export const Asset: React.FC<{
  src: string; // ruta dentro de public/, p.ej. "reels/<slug>/img/servidor.png"
  x: number;
  y: number;
  w: number;
  at?: number;
  float?: number; // px de flotación
  rotate?: number;
  shadow?: boolean;
  glow?: string;
  kenBurns?: number; // zoom extra a lo largo de la escena (0.0-0.15)
  enter?: "pop" | "rise" | "fade" | "none";
  opacity?: number;
}> = ({ src, x, y, w, at = 0, float = 10, rotate = 0, shadow = true, glow, kenBurns = 0, enter = "pop", opacity = 1 }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const p = enter === "none" ? 1 : enter === "fade" ? ease(frame, [at, at + 12]) : pop(frame, fps, at, { damping: 14 });
  const dy = enter === "rise" ? (1 - p) * 120 : 0;
  const s = (enter === "pop" ? 0.7 + 0.3 * p : 1) * (1 + kenBurns * lin(frame, [0, durationInFrames], [0, 1]));
  const fl = Math.sin(frame / 22) * float;
  return (
    <Img
      src={src.startsWith("http") ? src : staticFile(src)}
      style={{
        position: "absolute",
        left: x - w / 2,
        top: y,
        width: w,
        transform: `translate(0, -50%) translateY(${dy + fl}px) scale(${s}) rotate(${rotate + Math.sin(frame / 40) * 0.6}deg)`,
        opacity: Math.min(1, p * 1.5) * opacity,
        filter: [shadow ? "drop-shadow(0 40px 60px rgba(0,0,0,.7))" : "", glow ? `drop-shadow(0 0 40px ${glow})` : ""].join(" ") || undefined,
      }}
    />
  );
};

/**
 * Globo terráqueo estilizado (SVG): esfera con meridianos que giran, atmósfera y pines con etiqueta mono.
 * Para un globo realista usa <Asset> con una foto/render; este funciona sin assets.
 */
export const Globe: React.FC<{
  x: number;
  y: number;
  r?: number;
  spin?: number; // grados por frame
  pins?: Array<{ lat: number; lon: number; label?: string; sub?: string; at: number; color?: string }>;
  arcs?: Array<{ from: [number, number]; to: [number, number]; at: number; color?: string }>;
}> = ({ x, y, r = 320, spin = 0.25, pins = [], arcs = [] }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const rot = frame * spin;
  const tilt = 18;
  const proj = (lat: number, lon: number) => {
    const la = (lat * Math.PI) / 180;
    const lo = ((lon + rot) * Math.PI) / 180;
    const ti = (tilt * Math.PI) / 180;
    let px = Math.cos(la) * Math.sin(lo);
    let py = Math.sin(la);
    let pz = Math.cos(la) * Math.cos(lo);
    const y2 = py * Math.cos(ti) - pz * Math.sin(ti);
    const z2 = py * Math.sin(ti) + pz * Math.cos(ti);
    py = y2;
    pz = z2;
    return { sx: px * r, sy: -py * r, z: pz };
  };
  // líneas visibles (cara frontal) de meridianos y paralelos, cortadas donde pasan detrás
  const paths: string[] = [];
  const addLine = (pts: Array<[number, number]>) => {
    let d = "";
    let pen = false;
    for (const [lat, lon] of pts) {
      const q = proj(lat, lon);
      if (q.z > 0) {
        d += `${pen ? "L" : "M"}${q.sx.toFixed(1)},${q.sy.toFixed(1)} `;
        pen = true;
      } else pen = false;
    }
    if (d) paths.push(d);
  };
  for (let lon = -180; lon < 180; lon += 20) addLine(Array.from({ length: 31 }, (_, k) => [-90 + k * 6, lon] as [number, number]));
  for (let lat = -60; lat <= 60; lat += 30) addLine(Array.from({ length: 61 }, (_, k) => [lat, -180 + k * 6] as [number, number]));
  const clean = (d: string) => d;
  return (
    <svg width={r * 2 + 200} height={r * 2 + 200} viewBox={`${-r - 100} ${-r - 100} ${r * 2 + 200} ${r * 2 + 200}`} style={{ position: "absolute", left: x - r - 100, top: y - r - 100, overflow: "visible" }}>
      <defs>
        <radialGradient id="globe-body" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor={shade(t.accent, -0.35)} />
          <stop offset="0.6" stopColor={shade(t.accent, -0.75)} />
          <stop offset="1" stopColor={shade(t.bg, 0)} />
        </radialGradient>
        <radialGradient id="globe-atmo" r="50%">
          <stop offset="0.82" stopColor={t.accent} stopOpacity={0} />
          <stop offset="0.9" stopColor={t.accent} stopOpacity={0.45} />
          <stop offset="1" stopColor={t.accent} stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle r={r * 1.12} fill="url(#globe-atmo)" />
      <circle r={r} fill="url(#globe-body)" />
      {paths.map((d, i) => (
        <path key={i} d={clean(d)} fill="none" stroke={alpha(t.fg, 0.16)} strokeWidth={1.6} />
      ))}
      {arcs.map((a, i) => {
        const p1 = proj(a.from[0], a.from[1]);
        const p2 = proj(a.to[0], a.to[1]);
        const pr = ease(frame, [a.at, a.at + 20]);
        const mx = (p1.sx + p2.sx) / 2;
        const my = (p1.sy + p2.sy) / 2 - r * 0.35;
        if (frame < a.at) return null;
        return <path key={i} d={`M${p1.sx},${p1.sy} Q${mx},${my} ${p2.sx},${p2.sy}`} fill="none" stroke={a.color ?? t.accent2} strokeWidth={4} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - pr} style={{ filter: `drop-shadow(0 0 8px ${a.color ?? t.accent2})` }} />;
      })}
      {pins.map((p, i) => {
        const q = proj(p.lat, p.lon);
        if (frame < p.at || q.z < 0.05) return null;
        const pp = ease(frame, [p.at, p.at + 8]);
        const c = p.color ?? t.fg;
        return (
          <g key={i} transform={`translate(${q.sx} ${q.sy})`} opacity={pp}>
            <circle r={10} fill={c} />
            <circle r={10 + 24 * ((frame - p.at) % 30) / 30} fill="none" stroke={c} strokeOpacity={1 - ((frame - p.at) % 30) / 30} strokeWidth={3} />
            {p.label && (
              <text x={0} y={-30} textAnchor="middle" fill={t.fg} fontFamily={fonts.body} fontWeight={800} fontSize={34}>
                {p.label}
              </text>
            )}
            {p.sub && (
              <text x={0} y={-2} dy={-60} textAnchor="middle" fill={t.muted} fontFamily={fonts.mono} fontSize={22} transform="translate(0 92)">
                {p.sub}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
};

/** Panel/tarjeta redondeada con profundidad (para imágenes, stats, comparaciones). */
export const Card: React.FC<{ x: number; y: number; w: number; h: number; at?: number; children?: React.ReactNode; tilt?: number }> = ({ x, y, w, h, at = 0, children, tilt = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const p = pop(frame, fps, at, { damping: 15 });
  return (
    <div
      style={{
        position: "absolute",
        left: x - w / 2,
        top: y - h / 2,
        width: w,
        height: h,
        borderRadius: 34,
        overflow: "hidden",
        background: `linear-gradient(180deg, ${shade(t.bg2, 0.08)}, ${t.bg2})`,
        border: `1.5px solid ${alpha(t.fg, 0.1)}`,
        boxShadow: "0 50px 120px rgba(0,0,0,.7)",
        opacity: Math.min(1, p * 1.4),
        transform: `perspective(1600px) rotateY(${tilt}deg) translateY(${(1 - p) * 80}px) scale(${0.9 + 0.1 * p})`,
      }}
    >
      {children}
    </div>
  );
};

/**
 * Fondo studio: casi negro con un foco suave que respira, piso con reflejo del acento,
 * viñeta y grano de película. Nunca está quieto (evita la sensación de "pantalla congelada").
 */
export const StudioBackdrop: React.FC = () => {
  const t = useTheme();
  const f = useCurrentFrame();
  const lx = 540 + Math.sin(f / 140) * 90;
  const ly = 700 + Math.cos(f / 170) * 60;
  const breathe = 0.065 + 0.015 * Math.sin(f / 55);
  const seed = f % 6;
  return (
    <AbsoluteFill style={{ background: t.bg, overflow: "hidden" }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(900px 760px at ${lx}px ${ly}px, ${alpha(t.fg, breathe)}, transparent 70%),
                       radial-gradient(1300px 700px at 50% 112%, ${alpha(t.accent, 0.13)}, transparent 70%),
                       radial-gradient(700px 500px at ${1080 - lx * 0.6}px 1500px, ${alpha(t.accent2, 0.04)}, transparent 70%),
                       linear-gradient(180deg, ${shade(t.bg, 0.02)} 0%, ${t.bg} 60%, ${shade(t.bg, -0.3)} 100%)`,
        }}
      />
      {/* línea de horizonte muy tenue: da sensación de piso / estudio */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 1330, height: 2, background: `linear-gradient(90deg, transparent, ${alpha(t.fg, 0.05)}, transparent)` }} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse 80% 62% at 50% 45%, transparent 55%, rgba(0,0,0,0.6) 100%)" }} />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, opacity: 0.06, mixBlendMode: "overlay" }}>
        <filter id={`studio-grain-${seed}`}>
          <feTurbulence type="fractalNoise" baseFrequency={0.85} numOctaves={2} seed={seed} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width={1080} height={1920} filter={`url(#studio-grain-${seed})`} />
      </svg>
    </AbsoluteFill>
  );
};

/** Viñeta inferior/superior para que subtítulos y etiquetas se lean sobre una foto o un clip. */
const MediaShade: React.FC<{ strength: number }> = ({ strength }) => (
  <AbsoluteFill
    style={{
      background: `linear-gradient(180deg, rgba(0,0,0,${0.55 * strength}) 0%, rgba(0,0,0,0) 28%, rgba(0,0,0,0) 62%, rgba(0,0,0,${0.75 * strength}) 100%)`,
    }}
  />
);

/**
 * Foto a pantalla completa (p. ej. generada con tools/media.py) con movimiento de cámara lento.
 * zoom: cuánto acerca a lo largo de la escena; pan: desplazamiento en px [x, y] de principio a fin.
 * Todo depende del frame, así el render es determinista.
 */
export const Photo: React.FC<{
  src: string;
  zoom?: number;
  pan?: [number, number];
  focus?: [number, number]; // punto de anclaje del zoom, 0-1
  shade?: number; // 0 = sin viñeta
  at?: number;
  fadeIn?: number;
}> = ({ src, zoom = 0.08, pan = [0, -30], focus = [0.5, 0.45], shade: sh = 1, at = 0, fadeIn = 8 }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const t = lin(frame, [at, durationInFrames], [0, 1]);
  const s = 1 + zoom * t;
  const o = fadeIn > 0 ? ease(frame, [at, at + fadeIn]) : 1;
  return (
    <AbsoluteFill style={{ opacity: o, overflow: "hidden" }}>
      <Img
        src={src.startsWith("http") ? src : staticFile(src)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transformOrigin: `${focus[0] * 100}% ${focus[1] * 100}%`,
          transform: `translate(${pan[0] * t}px, ${pan[1] * t}px) scale(${s})`,
        }}
      />
      {sh > 0 && <MediaShade strength={sh} />}
    </AbsoluteFill>
  );
};

/**
 * Clip de vídeo a pantalla completa (p. ej. imagen→vídeo de tools/media.py).
 * Remotion extrae cada fotograma por número (OffthreadVideo), así que sigue siendo determinista.
 * Silenciado por defecto: la voz y la música del reel mandan.
 */
export const Footage: React.FC<{
  src: string;
  from?: number; // segundo del clip donde empezar
  rate?: number;
  muted?: boolean;
  zoom?: number;
  shade?: number;
}> = ({ src, from = 0, rate = 1, muted = true, zoom = 0, shade: sh = 1 }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const s = 1 + zoom * lin(frame, [0, durationInFrames], [0, 1]);
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <OffthreadVideo
        src={src.startsWith("http") ? src : staticFile(src)}
        startFrom={Math.round(from * fps)}
        playbackRate={rate}
        muted={muted}
        style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${s})` }}
      />
      {sh > 0 && <MediaShade strength={sh} />}
    </AbsoluteFill>
  );
};
