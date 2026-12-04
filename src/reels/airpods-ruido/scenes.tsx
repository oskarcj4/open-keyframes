import React from "react";
import {
  Burst,
  Callout,
  Counter,
  Earbud3D,
  ease,
  Exploded3D,
  Flash,
  LightRays,
  MonoLabel,
  noiseSignal,
  Part3D,
  pulse,
  Ripple,
  Sfx,
  Spectrum,
  Tag,
  useScene,
  useTheme,
  Wave,
  Window,
} from "../../kit";

/*
 * Reel: cómo los auriculares con cancelación borran el ruido.
 * Protagonista recurrente: Earbud3D (auricular genérico, sin marca). Ondas = Wave.
 * Encuadre del gancho (frame 0) = encuadre final del loop: mismas constantes HOOK_*.
 */
const HOOK = { centerX: 500, centerY: 820, scale: 1.05, rotY: 25, spin: 0.15 };
const WAVE_Y = 1330;
const SEED = 3; // misma forma de ruido en todo el video

// ─── hook: protagonista auricular; ancla "borran" → anti-onda + cancelación + destello
export const Hook: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tb = w("borran");
  const k = ease(frame, [tb + 8, tb + 20]); // 0 = ruido, 1 = cancelado
  const anti = ease(frame, [tb, tb + 8]);
  return (
    <>
      <LightRays x={540} y={HOOK.centerY} at={tb} color={t.accent} />
      <Earbud3D {...HOOK} glowOuter={ease(frame, [w("ruido"), w("ruido") + 8]) * (1 - k)} />
      <Wave x={540} y={WAVE_Y} w={880} amp={95} seed={SEED} color={t.accent2} draw={ease(frame, [0, 22])} opacity={1 - k} />
      <Wave x={540} y={WAVE_Y} w={880} amp={95} seed={SEED} gain={-1} color={t.accent} draw={anti} opacity={(1 - k) * 0.95} />
      {frame >= tb + 8 && <Wave x={540} y={WAVE_Y} w={880} amp={95} seed={SEED} gain={1 - k} color={t.fg} width={6} />}
      <Flash at={tb + 18} strength={0.35} color={t.accent} />
      <Sfx name="whoosh" at={tb} volume={0.35} />
      <Sfx name="zap" at={tb + 18} volume={0.3} />
    </>
  );
};

// ─── sello + graves: aislamiento pasivo (espectro) → los graves pasan → mic externo
export const Pasivo: React.FC = () => {
  const { frame, w, beatAt } = useScene();
  const t = useTheme();
  const ts = w("sella");
  const ta = w("agudos");
  const tg = beatAt("graves");
  const tf = w("afuera");
  const drop = ease(frame, [ta, ta + 14]);
  const redPulse = frame >= tg ? 0.75 + 0.25 * pulse(frame, 10) : 0;
  const bands = 9;
  const levels = Array.from({ length: bands }, (_, i) => {
    const base = 0.95 - i * 0.04;
    if (i < 3) return base * (1 - 0.15 * drop) * (frame >= tg ? 0.9 + 0.12 * pulse(frame, 10, i * 3) : 1);
    return base * (1 - 0.85 * drop * Math.min(1, (i - 2) / 3));
  });
  const colors = levels.map((_, i) => (i < 3 ? (redPulse ? t.accent2 : t.fg) : t.accent));
  return (
    <>
      <Earbud3D
        centerX={500}
        centerY={690}
        scale={0.78}
        rotY={15}
        spin={0.06}
        glowOuter={ease(frame, [tf, tf + 8])}
        overlay={(p) => (
          <>
            <Callout x={p.tip.x} y={p.tip.y} lx={Math.min(p.tip.x + 30, 800)} ly={p.tip.y + 200} label="sello" at={ts} size={40} />
            {frame >= tf - 30 && (
              <Wave x={(70 + p.outer.x - 40) / 2} y={p.outer.y} w={Math.max(40, p.outer.x - 110)} amp={38} seed={SEED} color={t.accent2} width={5} speed={2} draw={ease(frame, [tf - 30, tf])} />
            )}
            <Ripple x={p.outer.x} y={p.outer.y} at={tf} color={t.accent} size={160} />
            {frame >= tf && <MonoLabel x={p.outer.x - 30} y={p.outer.y + 120} text="MIC EXTERNO" sub="escucha afuera" at={tf + 4} dot={t.accent} align="right" size={28} />}
          </>
        )}
      />
      <Spectrum x={540} y={1450} w={760} h={240} levels={levels} colors={colors} labels={["graves", "agudos"]} />
      {frame >= ta && <Tag x={760} y={1130} text="agudos frenados" at={ta + 6} color={t.accent} />}
      {frame >= tg && <Tag x={300} y={1130} text="graves pasan" at={tg + 4} color={t.accent2} />}
      <Sfx name="pop" at={ts} volume={0.3} />
      <Sfx name="swoosh" at={ta} volume={0.25} />
    </>
  );
};

// ─── opuesta + anulan: osciloscopio con ruido y anti-ruido → suma = línea plana
export const Osciloscopio: React.FC = () => {
  const { frame, w, beatAt } = useScene();
  const t = useTheme();
  const to = w("opuesta");
  const tp = w("picos");
  const tA = beatAt("anulan");
  const tn = w("anulan");
  const tsil = w("silencio");
  const flip = ease(frame, [to + 2, to + 18]); // 1 → -1
  const join = ease(frame, [tA, tA + 14]); // las dos ondas bajan/suben al eje central
  const k = ease(frame, [tn, tn + 14]); // cancelación
  const yR = 700 + 230 * join;
  const yB = 1160 - 230 * join;
  const mid = 930;
  const sumOn = frame >= tA + 14;
  const level = sumOn ? 1 - k : 1;
  return (
    <>
      <Window x={540} y={930} w={960} h={900} title="osciloscopio" at={0} />
      {/* eje central y guías */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {[700, mid, 1160].map((y, i) => (
          <line key={i} x1={110} x2={970} y1={y} y2={y} stroke={t.fg} strokeOpacity={i === 1 ? 0.12 : 0.06} strokeDasharray="4 10" strokeWidth={2} />
        ))}
        {frame >= tp &&
          [0.18, 0.41, 0.64].map((u, i) => {
            const x = 110 + u * 860;
            const o = ease(frame, [tp + i * 4, tp + i * 4 + 8]) * (1 - join);
            return <line key={i} x1={x} x2={x} y1={560} y2={1300} stroke={t.accent3} strokeOpacity={0.5 * o} strokeWidth={2} strokeDasharray="6 8" />;
          })}
      </svg>
      {!sumOn && (
        <>
          <Wave x={540} y={yR} w={860} amp={110} seed={SEED} color={t.accent2} draw={ease(frame, [4, 24])} />
          {frame >= to && <Wave x={540} y={yB} w={860} amp={110} seed={SEED} gain={1 - 2 * flip} color={t.accent} draw={ease(frame, [to, to + 6])} />}
          <MonoLabel x={130} y={yR - 150} text="RUIDO" at={6} dot={t.accent2} size={28} />
          {frame >= to && <MonoLabel x={130} y={yB + 150} text="ANTI-RUIDO" at={to + 2} dot={t.accent} size={28} />}
        </>
      )}
      {sumOn && <Wave x={540} y={mid} w={860} amp={110} seed={SEED} gain={1 - k} color={k > 0.9 ? t.fg : "#c8b6ff"} width={k > 0.9 ? 5 : 7} />}
      {sumOn && <MonoLabel x={130} y={mid - 150} text="SUMA" at={tA + 14} dot={t.fg} size={28} />}
      {/* medidor de ruido */}
      <div style={{ position: "absolute", left: 150, top: 1430, width: 780, height: 18, borderRadius: 9, background: "rgba(255,255,255,.08)" }}>
        <div style={{ width: `${8 + 92 * level}%`, height: "100%", borderRadius: 9, background: level > 0.5 ? t.accent2 : t.good, boxShadow: `0 0 20px ${level > 0.5 ? t.accent2 : t.good}` }} />
      </div>
      <MonoLabel x={150} y={1405} text="NIVEL DE RUIDO" at={8} size={24} color={t.muted} />
      {frame >= tn && <LightRays x={540} y={mid} at={tn + 8} color={t.good} count={20} length={700} />}
      <Flash at={tn + 12} strength={0.25} color={t.good} />
      {frame >= tsil && <Tag x={540} y={1250} text="silencio" at={tsil} color={t.good} />}
      <Sfx name="swoosh" at={to + 2} volume={0.3} />
      <Sfx name="success" at={tn + 12} volume={0.3} />
    </>
  );
};

// ─── interno: despiece 3D en discos, foco en el mic interno; onda residual que se corrige
const PARTS: Part3D[] = [
  { name: "carcasa", color: "#f2f2f4", h: 0.32, rough: 0.2, shape: "disc" },
  { name: "mic-ext", color: "#1c1c21", h: 0.08, inset: 0.35, shape: "disc", metal: 0.5 },
  { name: "chip", color: "#16351f", h: 0.1, inset: 0.15, shape: "disc", pattern: "chips", metal: 0.3 },
  { name: "bocina", color: "#2a2a30", h: 0.14, inset: 0.05, shape: "disc", pattern: "rings", emissive: "#9aa0a6" },
  { name: "mic-int", color: "#1c1c21", h: 0.08, inset: 0.4, shape: "disc", emissive: "#0a84ff" },
  { name: "punta", color: "#c9ccd2", h: 0.26, inset: 0.18, shape: "disc", opacity: 0.55, rough: 0.6 },
];

export const Interno: React.FC = () => {
  const { frame, w, dur } = useScene();
  const t = useTheme();
  const td = w("dentro");
  const te = w("escapo");
  const tc = w("corrige");
  const residual = frame >= te ? 1 - ease(frame, [tc, tc + 16]) : 0;
  return (
    <>
      <Exploded3D
        parts={PARTS}
        explodeAt={2}
        explodeLen={22}
        gap={0.3}
        w={1.3}
        d={1.3}
        tiltX={28}
        spin={0.25}
        centerX={400}
        centerY={970}
        labelX={660}
        focus={4}
        focusAt={td}
        zoom={0.78 + 0.06 * ease(frame, [td, dur])}
        labels={[
          { text: "carcasa", at: 10 },
          { text: "mic externo", at: 14 },
          { text: "chip", at: 18 },
          { text: "bocina", at: 22 },
          { text: "mic interno", at: td, dot: t.accent },
          { text: "punta", at: 26 },
        ]}
      />
      {frame >= te && (
        <>
          <Wave x={540} y={1400} w={760} amp={55 * residual + 2} seed={SEED + 4} rough={1} color={residual > 0.2 ? t.accent2 : t.good} width={5} draw={ease(frame, [te, te + 10])} />
          <MonoLabel x={160} y={1310} text={residual > 0.2 ? "RESIDUO" : "CORREGIDO"} at={te} dot={residual > 0.2 ? t.accent2 : t.good} size={26} />
        </>
      )}
      <Sfx name="pop" at={td} volume={0.3} />
      <Sfx name="ding" at={tc + 14} volume={0.25} />
    </>
  );
};

// ─── velocidad: contador 48 000 con ondas que se refrescan detrás
export const Velocidad: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tn = w("48");
  return (
    <>
      {[0, 1, 2].map((i) => (
        <Wave key={i} x={540} y={1180 + i * 90} w={860} amp={26 - i * 6} seed={SEED + i} speed={9} rough={1} color={i === 0 ? t.accent : t.muted} width={3} glow={i === 0} opacity={0.6 - i * 0.15} fn={(u, fr) => noiseSignal(u, fr * 9, SEED + i, 1) * (0.3 + 0.7 * Math.abs(Math.sin(fr / 2 + i)))} />
      ))}
      <Counter x={540} y={820} to={48000} at={tn} len={26} size={210} color={t.fg} label="veces por segundo" />
      <Burst x={540} y={820} at={tn + 26} color={t.accent} spread={380} />
      <MonoLabel x={540} y={1530 - 70} text="ajuste continuo" at={tn + 4} align="center" size={26} color={t.muted} />
    </>
  );
};

// ─── loop: termina EXACTO en el encuadre del frame 0 del gancho (mismo ángulo, sin ondas)
export const Loop: React.FC = () => {
  const { dur } = useScene();
  return <Earbud3D {...HOOK} rotY={HOOK.rotY - HOOK.spin * dur} float={0} />;
};
