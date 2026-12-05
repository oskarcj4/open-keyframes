import React from "react";
import {
  alpha,
  Counter,
  ease,
  FaceScan,
  Flash,
  FlowPath,
  fonts,
  hash,
  LightRays,
  MonoLabel,
  noiseSignal,
  ppgSignal,
  pulseAt,
  Ripple,
  Sfx,
  Tag,
  useScene,
  useTheme,
  Verdict,
  Wave,
  Window,
} from "../../kit";

/*
 * Reel: FakeCatcher (Ciftci, Demir, Yin — IEEE TPAMI 2020). Los deepfakes no conservan la señal
 * de pulso (PPG) de forma coherente entre zonas de la cara ni en el tiempo.
 * Protagonista: FaceScan (cara genérica de escáner). Frame 0 del gancho = último frame del loop.
 */
const FACE = { x: 540, y: 900, scale: 1 };
const BEATS_PER_U = 3; // latidos visibles a lo ancho de una traza
const SPEED = 0.04; // latidos por frame (72 bpm a 30 fps)
const ppgWave = (phase = 0) => (u: number, fr: number) => ppgSignal(u * BEATS_PER_U - fr * SPEED + phase);
const pulse3 = (frame: number, k = 1): [number, number, number] => {
  const p = pulseAt(frame) * k;
  return [p, p, p];
};

// ─── hook: una cara → se divide en real y falsa → solo la real late
export const Hook: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tc = w("copy");
  const th = w("heartbeat");
  const split = ease(frame, [tc, tc + 12]);
  const beat = ease(frame, [th, th + 6]);
  const xr = FACE.x - 230 * split;
  const sc = FACE.scale - 0.4 * split;
  return (
    <>
      <FaceScan x={xr} y={FACE.y - 60 * split} scale={sc} scan={ease(frame, [0, 45])} pulse={pulse3(frame, beat)} seed={1} />
      {split > 0 && <FaceScan x={FACE.x + 230 * split} y={FACE.y - 60 * split} scale={sc} glitch={0.65} opacity={split} seed={2} />}
      {split > 0.5 && (
        <>
          <MonoLabel x={310} y={1140} text="REAL" at={tc + 6} dot={t.good} align="center" size={30} />
          <MonoLabel x={770} y={1140} text="DEEPFAKE" at={tc + 6} dot={t.bad} align="center" size={30} />
        </>
      )}
      {frame >= th && (
        <>
          <Wave x={310} y={1300} w={380} amp={70} color={t.accent2} width={6} fn={ppgWave()} draw={ease(frame, [th, th + 12])} />
          <Wave x={770} y={1300} w={380} amp={14} color={t.muted} width={5} glow={false} fn={(u, fr) => noiseSignal(u, fr * 3, 4, 1)} draw={ease(frame, [th, th + 12])} />
          <Ripple x={310} y={FACE.y - 60 + 22} at={th} color={t.accent2} size={180} />
        </>
      )}
      <Sfx name="glitch" at={tc} volume={0.35} />
    </>
  );
};

// ─── pulse: corazón → sangre sube a la cara → la piel cambia de color con cada latido
const Heart: React.FC<{ x: number; y: number; s: number; color: string }> = ({ x, y, s, color }) => (
  <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0,40 C-70,-10 -80,-60 -45,-80 C-20,-94 0,-74 0,-58 C0,-74 20,-94 45,-80 C80,-60 70,-10 0,40 Z" fill={color} style={{ filter: `drop-shadow(0 0 30px ${color})` }} />
    </g>
  </svg>
);

export const Pulso: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tb = w("blood");
  const tt = w("tiny");
  const p = pulseAt(frame);
  return (
    <>
      <FaceScan x={540} y={780} scale={0.78} pulse={[p, p, p]} seed={3} />
      <Heart x={540} y={1360} s={1.15 + 0.18 * p} color={t.accent2} />
      <MonoLabel x={540} y={1470} text="72 BPM" at={4} align="center" size={28} color={t.muted} />
      {[-1, 1].map((sgn) => (
        <FlowPath key={sgn} d={`M540,1300 C${540 + sgn * 160},1220 ${540 + sgn * 200},1050 ${540 + sgn * 88},${780 + 45}`} at={tb} color={t.accent2} width={4} particles={7} speed={0.8} dashed />
      ))}
      <FlowPath d="M540,1290 L540,620" at={tb + 4} color={t.accent2} width={4} particles={6} speed={0.8} dashed />
      {frame >= tt && <Tag x={830} y={1080} text="amplified" at={tt} color={t.accent2} size={30} />}
      <Sfx name="tap" at={tb} volume={0.25} />
    </>
  );
};

// ─── camera: la cámara lo mide → traza PPG en una ventana
export const Camara: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tcam = w("camera");
  const tp = w("photoplethysmography");
  const tg = w("ppg");
  return (
    <>
      <Window x={540} y={860} w={940} h={600} title="rPPG · camera feed" at={tcam - 4} />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {Array.from({ length: 9 }, (_, i) => (
          <line key={i} x1={130 + i * 102.5} x2={130 + i * 102.5} y1={640} y2={1120} stroke={t.fg} strokeOpacity={0.05} />
        ))}
        <line x1={110} x2={970} y1={900} y2={900} stroke={t.fg} strokeOpacity={0.08} strokeDasharray="4 10" />
      </svg>
      <Wave x={540} y={900} w={820} amp={150} color={t.accent2} width={7} fn={ppgWave()} draw={ease(frame, [tcam, tcam + 20])} fill />
      <MonoLabel x={130} y={700} text="REC ●" at={tcam} color={t.bad} size={24} />
      <MonoLabel x={540} y={1300} text="photoplethysmography" at={tp} align="center" size={44} typeSpeed={2.4} />
      {frame >= tg && <Tag x={540} y={1400} text="PPG" at={tg} color={t.accent} size={44} />}
      <Sfx name="click" at={tcam} volume={0.3} />
    </>
  );
};

// ─── real / fake: tres regiones, tres trazas. Real: en fase. Falso: desfasadas y con ruido.
const TRACE_Y = [700, 900, 1100];
const TX = 765; // centro de las trazas
const TW = 330; // ancho: termina en x≈930 (zona segura)
const REGION_LABEL = ["forehead", "left cheek", "right cheek"];

const Traces: React.FC<{ fake: boolean; at: number; labelsAt: number[] }> = ({ fake, at, labelsAt }) => {
  const { frame } = useScene();
  const t = useTheme();
  const col = fake ? t.bad : t.good;
  return (
    <>
      {TRACE_Y.map((y, i) => (
        <React.Fragment key={i}>
          <Wave
            x={TX}
            y={y}
            w={TW}
            amp={60}
            width={5}
            color={col}
            draw={ease(frame, [at + i * 4, at + i * 4 + 14])}
            fn={fake ? (u, fr) => 0.55 * ppgSignal(u * (BEATS_PER_U + i * 0.7) - fr * SPEED * (1 + 0.35 * i) + i * 0.37) + 0.7 * noiseSignal(u, fr * 2.5, 9 + i, 1) : ppgWave()}
          />
          <MonoLabel x={TX - TW / 2} y={y - 72} text={REGION_LABEL[i]} at={labelsAt[i]} size={22} color={t.muted} />
        </React.Fragment>
      ))}
    </>
  );
};

/** x de los picos sistólicos (para guías de alineación), traza centrada en 760 de ancho 380. */
const peakXs = (frame: number) => {
  const xs: number[] = [];
  for (let n = -1; n < BEATS_PER_U + 2; n++) {
    const u = (0.16 + n + frame * SPEED) / BEATS_PER_U;
    if (u > 0.05 && u < 0.95) xs.push(TX - TW / 2 + u * TW);
  }
  return xs;
};

export const Real: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tf = w("forehead");
  const tch = w("cheeks");
  const ts = w("sync");
  const p = pulseAt(frame);
  const guides = ease(frame, [ts - 6, ts + 4]);
  return (
    <>
      <FaceScan x={300} y={900} scale={0.7} pulse={[p, p, p]} rois={ease(frame, [tf - 4, tch + 8])} labels seed={5} />
      <Traces fake={false} at={tf - 6} labelsAt={[tf, tch, tch + 4]} />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {peakXs(frame).map((x, i) => (
          <line key={i} x1={x} x2={x} y1={620} y2={1150} stroke={t.good} strokeOpacity={0.45 * guides} strokeWidth={2} strokeDasharray="6 8" />
        ))}
      </svg>
      <Verdict x={TX} y={1330} at={ts} kind="yes" size={150} />
      {frame >= ts && <MonoLabel x={TX} y={1450} text="IN PHASE" at={ts + 6} align="center" size={26} color={t.good} />}
    </>
  );
};

export const Falso: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tn = w("noise");
  const tg = w("generated");
  const g = ease(frame, [tg - 6, tg + 6]);
  const p = (i: number) => pulseAt(frame + i * 9, 30, 72 + i * 23) * (0.5 + 0.5 * hash(Math.floor(frame / 3) + i * 17));
  return (
    <>
      <FaceScan x={300} y={900} scale={0.7} pulse={[p(0) * g, p(1) * g, p(2) * g]} pulseColor={t.bad} rois={1} labels glitch={0.15 + 0.6 * g} seed={6} />
      <Traces fake at={0} labelsAt={[0, 0, 0]} />
      <MonoLabel x={TX - TW / 2} y={590} text="frame-by-frame synthesis" at={tg} size={22} color={t.bad} />
      <Verdict x={TX} y={1330} at={tn} kind="no" size={150} />
      {frame >= tn && <MonoLabel x={TX} y={1450} text="NO COHERENT PULSE" at={tn + 6} align="center" size={26} color={t.bad} />}
      <Sfx name="glitch" at={0} volume={0.35} />
    </>
  );
};

// ─── maps: señales → mapas (coherente vs revuelto) → red neuronal → REAL / FAKE
const PPGMap: React.FC<{ x: number; y: number; fake: boolean; at: number; label: string }> = ({ x, y, fake, at, label }) => {
  const { frame } = useScene();
  const t = useTheme();
  const cols = 18;
  const rows = 9;
  const cw = 22;
  const ch = 22;
  const o = ease(frame, [at, at + 10]);
  return (
    <>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, opacity: o }}>
        {Array.from({ length: rows }, (_, r) =>
          Array.from({ length: cols }, (_, c) => {
            const v = fake
              ? (ppgSignal(c / 6 - frame * SPEED * (1 + hash(r) * 0.8) + hash(r * 7)) + 0.75) / 1.6 * 0.5 + 0.5 * hash(r * 31 + c * 7 + Math.floor(frame / 4))
              : (ppgSignal(c / 6 - frame * SPEED) + 0.75) / 1.6;
            const appearRow = ease(frame, [at + r * 2, at + r * 2 + 6]);
            return <rect key={`${r}-${c}`} x={x + c * cw} y={y + r * ch} width={cw - 3} height={ch - 3} rx={3} fill={fake ? t.bad : t.good} opacity={(0.12 + 0.88 * v) * appearRow} />;
          }),
        )}
      </svg>
      <MonoLabel x={x} y={y - 30} text={label} at={at} size={22} color={fake ? t.bad : t.good} />
    </>
  );
};

export const Mapas: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tm = w("maps");
  const tn = w("network");
  const td = w("difference");
  const layers = [
    { x: 640, n: 5 },
    { x: 740, n: 4 },
    { x: 830, n: 3 },
  ];
  const node = (l: number, i: number) => ({ x: layers[l].x, y: 900 + (i - (layers[l].n - 1) / 2) * 90 });
  const outReal = ease(frame, [td, td + 8]);
  return (
    <>
      <MonoLabel x={110} y={560} text="FakeCatcher" at={0} size={30} dot={t.accent} />
      <PPGMap x={110} y={660} fake={false} at={tm - 4} label="real · PPG map" />
      <PPGMap x={110} y={940} fake at={tm + 6} label="fake · PPG map" />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {layers.slice(0, -1).map((L, l) =>
          Array.from({ length: L.n }, (_, i) =>
            Array.from({ length: layers[l + 1].n }, (_, j) => {
              const a = node(l, i);
              const b = node(l + 1, j);
              const o = ease(frame, [tn + l * 4, tn + l * 4 + 8]);
              return <line key={`${l}-${i}-${j}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={alpha(t.fg, 0.16 * o)} strokeWidth={2} />;
            }),
          ),
        )}
        {layers.map((L, l) =>
          Array.from({ length: L.n }, (_, i) => {
            const n = node(l, i);
            const o = ease(frame, [tn + l * 4, tn + l * 4 + 8]);
            const act = 0.3 + 0.7 * ((Math.sin(frame / 4 + i * 1.7 + l) + 1) / 2);
            return <circle key={`n${l}-${i}`} cx={n.x} cy={n.y} r={16 * o} fill={t.accent} opacity={act * o} style={{ filter: `drop-shadow(0 0 8px ${t.accent})` }} />;
          }),
        )}
      </svg>
      <FlowPath d="M520,760 C580,760 590,880 640,900" at={tn} color={t.good} width={3} particles={4} speed={1} showPath={false} />
      <FlowPath d="M520,1040 C580,1040 590,920 640,900" at={tn} color={t.bad} width={3} particles={4} speed={1} showPath={false} />
      <div style={{ position: "absolute", left: 700, top: 1180, width: 220, display: "flex", flexDirection: "column", gap: 14, opacity: ease(frame, [tn + 10, tn + 18]) }}>
        {[
          { txt: "REAL", c: t.good, on: outReal * (Math.floor(frame / 20) % 2 === 0 ? 1 : 0.25) },
          { txt: "FAKE", c: t.bad, on: outReal * (Math.floor(frame / 20) % 2 === 1 ? 1 : 0.25) },
        ].map((o) => (
          <div key={o.txt} style={{ fontFamily: fonts.mono, fontSize: 30, padding: "8px 18px", borderRadius: 12, border: `2px solid ${o.c}`, color: o.c, background: alpha(o.c, 0.08 + 0.25 * o.on), boxShadow: `0 0 ${30 * o.on}px ${alpha(o.c, 0.6)}`, textAlign: "center" }}>
            {o.txt}
          </div>
        ))}
      </div>
      <Sfx name="swoosh" at={tn} volume={0.25} />
      <Sfx name="ding" at={td} volume={0.25} />
    </>
  );
};

// ─── result: precisión publicada en el paper (abstract)
export const Resultado: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const t96 = w("96");
  const t91 = w("91");
  return (
    <>
      <LightRays x={540} y={760} at={t96} color={t.good} count={22} length={650} />
      <Counter x={540} y={740} to={96} at={t96} len={20} size={230} color={t.fg} suffix="%" label="FaceForensics" />
      <Counter x={540} y={1120} to={91} at={t91} len={20} size={170} color={t.fg} suffix="%" label="Deep Fakes Dataset (in the wild)" />
      <MonoLabel x={540} y={1400} text="Ciftci, Demir, Yin · IEEE TPAMI 2020" at={t96 + 10} align="center" size={24} color={t.muted} />
      <Flash at={t96 + 20} strength={0.2} color={t.good} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 1450, textAlign: "center", fontFamily: fonts.mono, fontSize: 20, color: alpha(t.fg, 0.35 * ease(frame, [t91, t91 + 10])) }}>
        accuracy on the paper's test sets
      </div>
    </>
  );
};

// ─── loop: vuelve exacto al frame 0 del gancho (una cara, centrada, sin escaneo al final)
export const Loop: React.FC = () => {
  const { frame, dur } = useScene();
  return <FaceScan x={FACE.x} y={FACE.y} scale={FACE.scale} scan={1 - ease(frame, [0, dur - 2])} seed={1} />;
};
