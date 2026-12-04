import React from "react";
import { useCurrentFrame } from "remotion";
import { ease, hash, pulse } from "./anim";
import { alpha, fonts, shade, useTheme } from "./theme";

/**
 * Objetos tecnológicos dibujados en SVG (originales, sin assets externos).
 * Todos se posicionan por su CENTRO (x,y) y aceptan `scale`.
 * Si el tema necesita otro objeto, el agente lo dibuja en SVG siguiendo
 * el mismo estilo: formas simples, 2-3 tonos del color, borde claro, brillo sutil.
 */
const Place: React.FC<{ x: number; y: number; w: number; h: number; scale?: number; rotate?: number; children: React.ReactNode }> = ({
  x,
  y,
  w,
  h,
  scale = 1,
  rotate = 0,
  children,
}) => (
  <svg
    width={w}
    height={h}
    viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`}
    style={{ position: "absolute", left: x - w / 2, top: y - h / 2, transform: `scale(${scale}) rotate(${rotate}deg)`, overflow: "visible" }}
  >
    {children}
  </svg>
);

/** Teléfono. `screen` = contenido React dentro de la pantalla (HTML). */
export const Phone: React.FC<{ x: number; y: number; scale?: number; rotate?: number; screenColor?: string; children?: React.ReactNode }> = ({
  x,
  y,
  scale = 1,
  rotate = 0,
  screenColor,
  children,
}) => {
  const t = useTheme();
  const W0 = 400;
  const H0 = 820;
  return (
    <div style={{ position: "absolute", left: x - W0 / 2, top: y - H0 / 2, width: W0, height: H0, transform: `scale(${scale}) rotate(${rotate}deg)` }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: 64,
          background: `linear-gradient(145deg, ${shade(t.bg2, 0.25)}, ${shade(t.bg2, -0.2)})`,
          boxShadow: `0 40px 120px rgba(0,0,0,.6), inset 0 0 0 3px ${alpha(t.fg, 0.18)}`,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 16,
          borderRadius: 50,
          overflow: "hidden",
          background: screenColor ?? `linear-gradient(160deg, ${shade(t.accent, -0.55)}, ${t.bg} 70%)`,
        }}
      >
        {children}
        <div style={{ position: "absolute", top: 18, left: "50%", transform: "translateX(-50%)", width: 110, height: 32, borderRadius: 20, background: "#000" }} />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(120deg, rgba(255,255,255,.12), transparent 40%)" }} />
      </div>
    </div>
  );
};

/** Procesador: encapsulado con pines y núcleos que se encienden. */
export const Chip: React.FC<{ x: number; y: number; scale?: number; cores?: number; active?: number; label?: string; color?: string }> = ({
  x,
  y,
  scale = 1,
  cores = 8,
  active = cores,
  label,
  color,
}) => {
  const t = useTheme();
  const f = useCurrentFrame();
  const c = color ?? t.accent;
  const size = 380;
  const pins = 9;
  const cols = Math.ceil(Math.sqrt(cores));
  const rows = Math.ceil(cores / cols);
  const cw = (size * 0.62) / cols;
  const ch = (size * 0.62) / rows;
  return (
    <Place x={x} y={y} w={size + 120} h={size + 120} scale={scale}>
      {Array.from({ length: pins }).map((_, i) => {
        const o = -size / 2 + ((i + 0.5) * size) / pins;
        return (
          <g key={i} fill={shade(t.muted, 0.2)}>
            <rect x={o - 8} y={-size / 2 - 44} width={16} height={44} rx={4} />
            <rect x={o - 8} y={size / 2} width={16} height={44} rx={4} />
            <rect x={-size / 2 - 44} y={o - 8} width={44} height={16} rx={4} />
            <rect x={size / 2} y={o - 8} width={44} height={16} rx={4} />
          </g>
        );
      })}
      <rect x={-size / 2} y={-size / 2} width={size} height={size} rx={34} fill={shade(t.bg2, 0.15)} stroke={alpha(t.fg, 0.25)} strokeWidth={3} />
      <rect x={-size * 0.36} y={-size * 0.36} width={size * 0.72} height={size * 0.72} rx={18} fill={shade(c, -0.75)} stroke={alpha(c, 0.6)} strokeWidth={3} />
      {Array.from({ length: cores }).map((_, i) => {
        const cx = -size * 0.31 + (i % cols) * cw;
        const cy = -size * 0.31 + Math.floor(i / cols) * ch;
        const on = i < active;
        const flicker = on ? 0.75 + 0.25 * pulse(f, 14 + (i % 5) * 3, i * 7) : 0.15;
        return (
          <rect
            key={i}
            x={cx + 4}
            y={cy + 4}
            width={cw - 8}
            height={ch - 8}
            rx={8}
            fill={on ? c : alpha(t.fg, 0.08)}
            opacity={flicker}
            style={on ? { filter: `drop-shadow(0 0 10px ${c})` } : undefined}
          />
        );
      })}
      {label && (
        <text y={size / 2 + 110} textAnchor="middle" fill={t.fg} fontFamily={fonts.body} fontWeight={900} fontSize={52}>
          {label}
        </text>
      )}
    </Place>
  );
};

/** Batería con nivel animable e iones moviéndose (charging = sentido). */
export const Battery: React.FC<{ x: number; y: number; scale?: number; level: number; charging?: "in" | "out" | null; color?: string }> = ({
  x,
  y,
  scale = 1,
  level,
  charging = null,
  color,
}) => {
  const t = useTheme();
  const f = useCurrentFrame();
  const c = color ?? (level < 0.2 ? t.bad : t.good);
  const W0 = 300;
  const H0 = 560;
  const fillH = (H0 - 40) * Math.max(0, Math.min(1, level));
  return (
    <Place x={x} y={y} w={W0 + 40} h={H0 + 80} scale={scale}>
      <rect x={-50} y={-H0 / 2 - 34} width={100} height={40} rx={10} fill={shade(t.muted, 0.1)} />
      <rect x={-W0 / 2} y={-H0 / 2} width={W0} height={H0} rx={40} fill={shade(t.bg2, 0.1)} stroke={alpha(t.fg, 0.35)} strokeWidth={6} />
      <rect x={-W0 / 2 + 20} y={H0 / 2 - 20 - fillH} width={W0 - 40} height={fillH} rx={24} fill={c} opacity={0.9} style={{ filter: `drop-shadow(0 0 20px ${c})` }} />
      {charging &&
        Array.from({ length: 10 }).map((_, i) => {
          const u = ((f / 40 + i / 10) % 1) * (charging === "in" ? 1 : -1);
          const yy = H0 / 2 - 40 - ((u + 1) % 1) * (H0 - 80);
          const xx = -W0 / 2 + 50 + hash(i) * (W0 - 100);
          return <circle key={i} cx={xx} cy={yy} r={10} fill="#fff" opacity={0.75} />;
        })}
      <text y={14} textAnchor="middle" fill={t.bg} fontFamily={fonts.display} fontWeight={700} fontSize={84} opacity={level > 0.25 ? 0.85 : 0}>
        {Math.round(level * 100)}%
      </text>
    </Place>
  );
};

/** Tecla mecánica en corte: capuchón, vástago, resorte y contacto. press 0..1 */
export const Keycap: React.FC<{ x: number; y: number; scale?: number; press: number; cutaway?: boolean; letter?: string; color?: string }> = ({
  x,
  y,
  scale = 1,
  press,
  cutaway = false,
  letter = "K",
  color,
}) => {
  const t = useTheme();
  const c = color ?? t.accent;
  const dy = press * 46;
  const coils = 7;
  const springTop = -10 + dy;
  const springBot = 150;
  const contact = press > 0.85;
  return (
    <Place x={x} y={y} w={460} h={560} scale={scale}>
      {cutaway && (
        <g>
          <rect x={-150} y={160} width={300} height={40} rx={8} fill={shade(t.good, -0.5)} stroke={alpha(t.fg, 0.2)} />
          <rect x={-30} y={140} width={20} height={22} fill={contact ? t.accent3 : t.muted} style={contact ? { filter: `drop-shadow(0 0 16px ${t.accent3})` } : undefined} />
          <rect x={10} y={140} width={20} height={22} fill={contact ? t.accent3 : t.muted} />
          <polyline
            fill="none"
            stroke={shade(t.muted, 0.4)}
            strokeWidth={8}
            strokeLinejoin="round"
            points={Array.from({ length: coils * 2 + 1 })
              .map((_, i) => `${i % 2 ? 50 : -50},${springTop + ((springBot - springTop) * i) / (coils * 2)}`)
              .join(" ")}
          />
          <rect x={-22} y={-90 + dy} width={44} height={110} rx={8} fill={c} />
          <rect x={-120} y={20} width={240} height={30} rx={6} fill={alpha(t.fg, 0.12)} />
        </g>
      )}
      <g transform={`translate(0 ${dy - (cutaway ? 160 : 0)})`}>
        <path d="M -170 -60 L 170 -60 L 150 60 L -150 60 Z" fill={shade(t.bg2, 0.25)} stroke={alpha(t.fg, 0.3)} strokeWidth={4} />
        <rect x={-140} y={-150} width={280} height={100} rx={24} fill={shade(t.bg2, 0.45)} stroke={alpha(t.fg, 0.35)} strokeWidth={4} />
        <text y={-80} textAnchor="middle" fill={t.fg} fontFamily={fonts.display} fontWeight={700} fontSize={60}>
          {letter}
        </text>
      </g>
    </Place>
  );
};

/** Rack de servidores con LEDs parpadeando. */
export const ServerRack: React.FC<{ x: number; y: number; scale?: number; units?: number; load?: number; color?: string }> = ({
  x,
  y,
  scale = 1,
  units = 6,
  load = 0.6,
  color,
}) => {
  const t = useTheme();
  const f = useCurrentFrame();
  const c = color ?? t.accent;
  const W0 = 420;
  const uh = 86;
  const H0 = units * uh + 40;
  return (
    <Place x={x} y={y} w={W0 + 40} h={H0 + 40} scale={scale}>
      <rect x={-W0 / 2} y={-H0 / 2} width={W0} height={H0} rx={20} fill={shade(t.bg2, -0.1)} stroke={alpha(t.fg, 0.25)} strokeWidth={4} />
      {Array.from({ length: units }).map((_, i) => {
        const yy = -H0 / 2 + 20 + i * uh;
        return (
          <g key={i}>
            <rect x={-W0 / 2 + 18} y={yy} width={W0 - 36} height={uh - 14} rx={10} fill={shade(t.bg2, 0.18)} />
            {Array.from({ length: 5 }).map((__, k) => {
              const on = hash(i * 13 + k + Math.floor(f / (4 + k))) < load;
              return <circle key={k} cx={-W0 / 2 + 50 + k * 30} cy={yy + (uh - 14) / 2} r={7} fill={on ? (k === 0 ? t.good : c) : alpha(t.fg, 0.12)} />;
            })}
            {Array.from({ length: 6 }).map((__, k) => (
              <rect key={k} x={40 + k * 22} y={yy + 18} width={10} height={uh - 50} rx={3} fill={alpha(t.fg, 0.12)} />
            ))}
          </g>
        );
      })}
    </Place>
  );
};

/**
 * Dedo estilizado que entra desde abajo y "toca" en (x,y).
 * approach 0..1 (0 = fuera de cuadro, 1 = tocando). glove = con guante.
 */
export const Finger: React.FC<{ x: number; y: number; approach: number; glove?: boolean; scale?: number }> = ({ x, y, approach, glove = false, scale = 1 }) => {
  const t = useTheme();
  const off = (1 - approach) * 1400;
  const skin = glove ? shade(t.muted, -0.2) : "#f2b58f";
  const dark = glove ? shade(t.muted, -0.5) : "#d48e66";
  return (
    <svg
      width={400}
      height={1000}
      viewBox="-200 -60 400 1000"
      style={{ position: "absolute", left: x - 200, top: y - 60 + off, transform: `scale(${scale})`, transformOrigin: "200px 60px", overflow: "visible" }}
    >
      <defs>
        <linearGradient id={`fg-${glove ? "g" : "s"}`} x1="0" x2="1">
          <stop offset="0" stopColor={dark} />
          <stop offset="0.45" stopColor={skin} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
      </defs>
      <path d="M -70 0 Q -70 -55 0 -55 Q 70 -55 70 0 L 82 940 L -82 940 Z" fill={`url(#fg-${glove ? "g" : "s"})`} style={{ filter: "drop-shadow(0 30px 40px rgba(0,0,0,.55))" }} />
      {!glove && <path d="M -40 -20 Q -40 -42 0 -42 Q 40 -42 40 -20 L 38 50 Q 0 64 -38 50 Z" fill="#ffd9c4" opacity={0.85} />}
      {glove &&
        Array.from({ length: 8 }).map((_, i) => (
          <line key={i} x1={-70} y1={80 + i * 60} x2={70} y2={60 + i * 60} stroke={alpha(t.fg, 0.12)} strokeWidth={6} />
        ))}
      <path d="M -60 220 Q 0 236 60 220" stroke={dark} strokeWidth={6} fill="none" opacity={0.6} />
    </svg>
  );
};

/** Barra de progreso de un proceso (carga, descarga, escaneo). */
export const ProgressRing: React.FC<{ x: number; y: number; r?: number; at: number; len: number; color?: string; label?: string }> = ({
  x,
  y,
  r = 140,
  at,
  len,
  color,
  label,
}) => {
  const f = useCurrentFrame();
  const t = useTheme();
  const c = color ?? t.accent;
  const p = ease(f, [at, at + len]);
  const circ = 2 * Math.PI * r;
  return (
    <Place x={x} y={y} w={r * 2 + 40} h={r * 2 + 40}>
      <circle r={r} fill="none" stroke={alpha(t.fg, 0.1)} strokeWidth={22} />
      <circle r={r} fill="none" stroke={c} strokeWidth={22} strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={circ * (1 - p)} transform="rotate(-90)" style={{ filter: `drop-shadow(0 0 12px ${c})` }} />
      <text y={18} textAnchor="middle" fill={t.fg} fontFamily={fonts.display} fontWeight={700} fontSize={r * 0.45}>
        {label ?? `${Math.round(p * 100)}%`}
      </text>
    </Place>
  );
};
