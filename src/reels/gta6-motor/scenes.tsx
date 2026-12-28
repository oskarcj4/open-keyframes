import React from "react";
import {
  alpha,
  Burst,
  Camera,
  Counter,
  ease,
  Flash,
  FlowPath,
  fonts,
  hash,
  iso,
  IsoBox,
  IsoScene,
  LightRays,
  MonoLabel,
  Ripple,
  Sfx,
  Shake,
  Tag,
  useScene,
  useTheme,
  Window,
} from "../../kit";

/*
 * Reel: cómo funciona el motor de GTA 6 (datos del análisis de Digital Foundry, nov 2026,
 * y declaraciones de Rockstar recogidas por 80.lv). Todo es genérico y original: ni logos,
 * ni personajes, ni lugares reconocibles del juego.
 * Protagonista recurrente: una ciudad isométrica que la luz "enciende". Frame 0 del gancho = último del loop.
 */

const svgFull: React.CSSProperties = { position: "absolute", inset: 0, overflow: "visible" };
const pts = (arr: Array<[number, number]>) => arr.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");

// ─── Ciudad isométrica compartida (gancho + loop)
const CITY = { ox: 540, oy: 860, scale: 1.05 };
const N = 5;
const STEP = 92;
const BW = 70;
const SUN = { x: 880, y: 600 };
const DARK = "#1b1c21";
const LIT = "#3d4250";

// Altura determinista por manzana; orden en que se encienden (desde la esquina del sol hacia afuera).
const BLOCKS = Array.from({ length: N * N }, (_, k) => {
  const i = k % N;
  const j = Math.floor(k / N);
  const h = 40 + Math.round(hash(k * 13 + 7) * 210);
  return { i, j, h, order: i + (N - 1 - j) * 0.5 + hash(k * 3) * 0.6 };
}).sort((a, b) => a.i + a.j - (b.i + b.j)); // pintar de atrás hacia adelante
const MAX_ORDER = Math.max(...BLOCKS.map((b) => b.order));

// Recorrido del rayo en pantalla: sol → techo → muro → calle → otro muro.
const toScreen = (x: number, y: number, z: number): [number, number] => {
  const [a, b] = iso(x, y, z);
  return [CITY.ox + a * CITY.scale, CITY.oy + b * CITY.scale];
};
const B1 = toScreen(STEP * 3 + 35, STEP * 1 + 35, BLOCKS.find((b) => b.i === 3 && b.j === 1)!.h);
const B2 = toScreen(STEP * 2 + 70, STEP * 2 + 35, 60);
const B3 = toScreen(STEP * 2 + 81, STEP * 3 + 20, 0);
const B4 = toScreen(STEP * 1 + 70, STEP * 3 + 40, 90);
const RAY = `M${SUN.x},${SUN.y} L${B1[0]},${B1[1]} L${B2[0]},${B2[1]} L${B3[0]},${B3[1]} L${B4[0]},${B4[1]}`;

const City: React.FC<{ lit: number }> = ({ lit }) => (
  <IsoScene ox={CITY.ox} oy={CITY.oy} scale={CITY.scale}>
    {BLOCKS.map((b) => {
      const on = Math.min(1, Math.max(0, lit * (MAX_ORDER + 1) - b.order));
      return (
        <IsoBox
          key={`${b.i}-${b.j}`}
          x={b.i * STEP}
          y={b.j * STEP}
          w={BW}
          d={BW}
          h={b.h}
          color={on > 0.5 ? LIT : DARK}
          glow={on * 0.35}
          stroke={alpha("#ffffff", 0.08 + 0.12 * on)}
        />
      );
    })}
  </IsoScene>
);

const Sun: React.FC<{ o?: number }> = ({ o = 1 }) => {
  const { frame } = useScene();
  const t = useTheme();
  const r = 34 + 3 * Math.sin(frame / 9);
  return (
    <svg width={1080} height={1920} style={{ ...svgFull, opacity: o }}>
      <defs>
        <radialGradient id="sunglow">
          <stop offset="0" stopColor={t.accent3} stopOpacity={0.55} />
          <stop offset="1" stopColor={t.accent3} stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle cx={SUN.x} cy={SUN.y} r={r * 3.4} fill="url(#sunglow)" />
      <circle cx={SUN.x} cy={SUN.y} r={r} fill={t.accent3} style={{ filter: `drop-shadow(0 0 24px ${t.accent3})` }} />
    </svg>
  );
};

// ─── hook: ciudad a oscuras → un rayo cae, rebota entre edificios → la ciudad entera se ilumina
export const Rt: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tb = w("luz");
  const te = w("entera");
  const lit = ease(frame, [te - 4, te + 22]);
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1 }, { f: 20, zoom: 1.05 }, { f: tb + 6, x: 600, y: 900, zoom: 1.14 }, { f: te + 10, x: 540, y: 900, zoom: 1 }]}>
      {lit > 0 && <LightRays x={540} y={960} at={te} color={t.accent3} count={20} length={620} />}
      <City lit={lit} />
      <Sun />
      <FlowPath d={RAY} at={0} drawLen={Math.max(14, tb + 4)} color={t.accent3} width={6} particles={9} speed={1.6} particleSize={12} until={te + 30} />
      <Burst x={SUN.x} y={SUN.y} at={0} color={t.accent3} count={14} spread={120} sfx={false} />
      <Burst x={B1[0]} y={B1[1]} at={tb} color={t.accent3} count={10} spread={70} sfx={false} />
      <Burst x={B2[0]} y={B2[1]} at={tb + 5} color={t.accent3} count={8} spread={60} sfx={false} />
      <Burst x={B3[0]} y={B3[1]} at={tb + 10} color={t.accent3} count={8} spread={60} sfx={false} />
      <Sfx name="zap" at={tb} volume={0.3} />
      <Sfx name="riser" at={te - 12} volume={0.25} />
    </Camera>
  );
};

// ─── rtgi: corte de una habitación. El sol entra, rebota en el piso naranja y tiñe la pared; el vidrio azul proyecta su color.
const R = { ox: 540, oy: 980, s: 1.05, size: 400, hgt: 290 };
const rp = (x: number, y: number, z: number): [number, number] => {
  const [a, b] = iso(x, y, z);
  return [R.ox + a * R.s, R.oy + b * R.s];
};

export const Rtgi: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tg = w("global");
  const tt = w("trazado");
  const tb = w("rebota");
  const ti = w("tine");
  const tc = w("cristales");
  const orange = "#ff8a3d";
  const blue = t.accent;
  const S = R.size;
  const Hh = R.hgt;
  // ventana en la pared derecha (plano y=0), vidrio azul en la pared izquierda (plano x=0)
  const win = [rp(120, 0, 120), rp(280, 0, 120), rp(280, 0, 240), rp(120, 0, 240)];
  const glass = [rp(0, 230, 110), rp(0, 330, 110), rp(0, 330, 230), rp(0, 230, 230)];
  const hit = rp(230, 230, 0);
  const wallHit = rp(0, 140, 150);
  const tint = ease(frame, [ti - 2, ti + 14]);
  const glassOn = ease(frame, [tc - 4, tc + 10]);
  const ray1 = `M${rp(330, -260, 420)[0]},${rp(330, -260, 420)[1]} L${hit[0]},${hit[1]}`;
  const ray2 = `M${hit[0]},${hit[1]} L${wallHit[0]},${wallHit[1]}`;
  const bluePatch = [rp(80, 250, 0), rp(200, 270, 0), rp(220, 360, 0), rp(90, 350, 0)];
  return (
    <>
    <Camera focusY={900} keys={[{ f: 0, zoom: 0.95, y: 900 }, { f: tb, zoom: 1.04, y: 900 }, { f: tc, x: 480, y: 920, zoom: 1.1 }]}>
      <svg width={1080} height={1920} style={svgFull}>
        <defs>
          <radialGradient id="wallTint" cx="0.5" cy="0.6" r="0.7">
            <stop offset="0" stopColor={orange} stopOpacity={0.75} />
            <stop offset="1" stopColor={orange} stopOpacity={0} />
          </radialGradient>
        </defs>
        {/* paredes y piso */}
        <polygon points={pts([rp(0, 0, 0), rp(0, S, 0), rp(0, S, Hh), rp(0, 0, Hh)])} fill="#17181c" stroke={alpha(t.fg, 0.18)} strokeWidth={2} />
        <polygon points={pts([rp(0, 0, 0), rp(S, 0, 0), rp(S, 0, Hh), rp(0, 0, Hh)])} fill="#1d1e23" stroke={alpha(t.fg, 0.18)} strokeWidth={2} />
        <polygon points={pts([rp(0, 0, 0), rp(S, 0, 0), rp(S, S, 0), rp(0, S, 0)])} fill="#121316" stroke={alpha(t.fg, 0.18)} strokeWidth={2} />
        {/* alfombra naranja donde cae el sol */}
        <polygon points={pts([rp(170, 170, 0), rp(310, 170, 0), rp(310, 300, 0), rp(170, 300, 0)])} fill={orange} opacity={0.35 + 0.5 * ease(frame, [tb - 4, tb + 6])} />
        {/* la pared se tiñe con el rebote */}
        <polygon points={pts([rp(0, 20, 0), rp(0, 300, 0), rp(0, 300, 260), rp(0, 20, 260)])} fill="url(#wallTint)" opacity={tint} />
        {/* ventana con luz entrando */}
        <polygon points={pts(win)} fill={alpha(t.accent3, 0.25 + 0.35 * ease(frame, [tt, tt + 10]))} stroke={alpha(t.fg, 0.4)} strokeWidth={2} />
        {/* vidrio tintado y su proyección azul en el piso */}
        <polygon points={pts(glass)} fill={alpha(blue, 0.15 + 0.55 * glassOn)} stroke={alpha(blue, 0.7)} strokeWidth={2} style={{ filter: glassOn > 0 ? `drop-shadow(0 0 ${18 * glassOn}px ${blue})` : undefined }} />
        <polygon points={pts(bluePatch)} fill={blue} opacity={0.45 * glassOn} style={{ filter: "blur(6px)" }} />
      </svg>
      <FlowPath d={ray1} at={tt - 2} drawLen={10} color={t.accent3} width={5} particles={4} speed={1} particleSize={9} />
      <FlowPath d={ray2} at={tb} drawLen={10} color={orange} width={4} particles={4} speed={1} particleSize={8} />
      <Burst x={hit[0]} y={hit[1]} at={tb} color={t.accent3} count={8} spread={60} />
    </Camera>
      <MonoLabel x={110} y={1470} text="ray-traced GI" sub="luz indirecta" at={tg} dot={t.accent3} size={30} />
      <MonoLabel x={970} y={1470} text="2 rebotes" at={tb + 4} dot={orange} size={26} align="right" />
    </>
  );
};

// ─── disenado: plano de nivel tipo blueprint; las manzanas encajan alrededor del sol
export const Disenado: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const td = w("diseno");
  const tl = w("luz");
  const cx = 540;
  const cy = 880;
  const ring = Array.from({ length: 10 }, (_, k) => {
    const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
    const r = 230 + (k % 2) * 50;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.85, s: 50 + hash(k * 5) * 40, at: td + k * 2 };
  });
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1, y: 880 }, { f: w("pegaron"), zoom: 1.08, y: 880 }, { f: td, zoom: 0.96, y: 880 }, { f: w("alrededor"), zoom: 1.25, x: 540, y: 880 }]}>
      <Window x={540} y={880} w={900} h={760} title="level_design.map" at={0}>
        <svg width={900} height={760} style={{ position: "absolute", inset: 0 }}>
          {Array.from({ length: 19 }, (_, i) => (
            <line key={`v${i}`} x1={i * 50} x2={i * 50} y1={0} y2={760} stroke={alpha(t.accent, 0.12)} />
          ))}
          {Array.from({ length: 16 }, (_, i) => (
            <line key={`h${i}`} x1={0} x2={900} y1={i * 50} y2={i * 50} stroke={alpha(t.accent, 0.12)} />
          ))}
        </svg>
      </Window>
      <svg width={1080} height={1920} style={svgFull}>
        {ring.map((b, k) => {
          const p = ease(frame, [b.at, b.at + 10]);
          const lineO = ease(frame, [tl - 4 + k, tl + 6 + k]);
          return (
            <g key={k}>
              <line x1={cx} y1={cy} x2={b.x} y2={b.y} stroke={t.accent3} strokeOpacity={0.55 * lineO} strokeWidth={2} strokeDasharray="6 8" />
              <rect
                x={b.x - b.s / 2}
                y={b.y - b.s / 2 - (1 - p) * 120}
                width={b.s}
                height={b.s}
                rx={6}
                fill={alpha(t.accent, 0.18 + 0.3 * lineO)}
                stroke={t.accent}
                strokeWidth={2}
                opacity={p}
              />
            </g>
          );
        })}
        <circle cx={cx} cy={cy} r={44 + 4 * Math.sin(frame / 8)} fill={t.accent3} style={{ filter: `drop-shadow(0 0 30px ${t.accent3})` }} />
      </svg>
      <MonoLabel x={540} y={1330} text="light-first design" at={td + 4} align="center" size={30} color={t.muted} />
      <Sfx name="whoosh" at={td} volume={0.3} />
    </Camera>
  );
};

// ─── clima: dos barrios; nube volumétrica con lluvia en uno, sol en el otro
const Cloud: React.FC<{ x: number; y: number; s: number; o: number }> = ({ x, y, s, o }) => {
  const { frame } = useScene();
  const puffs = [
    [-90, 10, 70],
    [-30, -30, 90],
    [50, -15, 80],
    [110, 15, 60],
    [10, 25, 85],
  ];
  return (
    <svg width={1080} height={1920} style={{ ...svgFull, opacity: o }}>
      <defs>
        <radialGradient id="puff" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#e9ecf2" />
          <stop offset="0.6" stopColor="#9aa0ad" />
          <stop offset="1" stopColor="#4b505b" />
        </radialGradient>
      </defs>
      <g transform={`translate(${x + 6 * Math.sin(frame / 25)} ${y}) scale(${s})`}>
        {puffs.map(([px, py, r], i) => (
          <circle key={i} cx={px} cy={py + 3 * Math.sin(frame / 15 + i)} r={r} fill="url(#puff)" opacity={0.92} />
        ))}
      </g>
    </svg>
  );
};

export const Clima: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tv = w("clima");
  const tbar = w("barrio");
  const tll = w("llueve");
  const tno = w("no");
  const cloudS = ease(frame, [tv - 8, tv + 10], [0.3, 1]);
  const rain = ease(frame, [tll - 4, tll + 6]);
  const sun = ease(frame, [tno - 6, tno + 6]);
  const split = ease(frame, [tbar - 4, tbar + 10]);
  // dos barrios isométricos
  const tileL = Array.from({ length: 9 }, (_, k) => ({ x: (k % 3) * 80, y: Math.floor(k / 3) * 80, h: 20 + hash(k * 9) * 90 }));
  return (
    <>
    <Camera focusY={900} keys={[{ f: 0, zoom: 1.25, x: 330, y: 820 }, { f: tv + 6, zoom: 1.4, x: 330, y: 760 }, { f: tbar, zoom: 1, x: 540, y: 900 }, { f: tll, zoom: 1.2, x: 360, y: 900 }, { f: tno, zoom: 1.2, x: 760, y: 880 }]}>
      <IsoScene ox={330} oy={980} scale={0.9}>
        {tileL.map((b, k) => (
          <IsoBox key={k} x={b.x} y={b.y} w={60} d={60} h={b.h} color={rain > 0 ? "#22303f" : DARK} />
        ))}
      </IsoScene>
      <IsoScene ox={760} oy={980} scale={0.9}>
        {tileL.map((b, k) => (
          <IsoBox key={k} x={b.x} y={b.y} w={60} d={60} h={b.h * 0.8 + 15} color={sun > 0.5 ? LIT : DARK} glow={0.25 * sun} />
        ))}
      </IsoScene>
      <svg width={1080} height={1920} style={svgFull}>
        <line x1={545} x2={545} y1={560 + (1 - split) * 500} y2={1400} stroke={alpha(t.fg, 0.5 * split)} strokeWidth={3} strokeDasharray="10 12" />
        {rain > 0 &&
          Array.from({ length: 46 }, (_, k) => {
            const x0 = 150 + hash(k) * 360;
            const yy = 720 + ((frame * 22 + hash(k * 7) * 600) % 620);
            return <line key={k} x1={x0} y1={yy} x2={x0 - 6} y2={yy + 34} stroke={t.accent} strokeOpacity={0.6 * rain} strokeWidth={3} strokeLinecap="round" />;
          })}
      </svg>
      <Cloud x={320} y={660} s={cloudS} o={ease(frame, [0, 8])} />
      {sun > 0 && (
        <>
          <LightRays x={790} y={650} at={tno - 6} color={t.accent3} count={14} length={260} />
          <svg width={1080} height={1920} style={{ ...svgFull, opacity: sun }}>
            <circle cx={790} cy={650} r={52} fill={t.accent3} style={{ filter: `drop-shadow(0 0 30px ${t.accent3})` }} />
          </svg>
        </>
      )}
      <MonoLabel x={320} y={1430} text="BARRIO A" sub="lluvia" at={tbar} align="center" size={26} dot={t.accent} />
      <MonoLabel x={770} y={1430} text="BARRIO B" sub="sol" at={tbar + 6} align="center" size={26} dot={t.accent3} />
      <Sfx name="swoosh" at={tbar} volume={0.25} />
    </Camera>
    </>
  );
};

// ─── pelo: cabeza genérica con mechones físicos; viento los inclina, la lluvia los aplasta
const Head: React.FC<{ x: number; y: number; s: number; wind: number; wet: number; strands: number; o?: number }> = ({ x, y, s, wind, wet, strands, o = 1 }) => {
  const { frame } = useScene();
  const t = useTheme();
  const hairCol = wet > 0.5 ? "#3a2a1e" : "#7a5536";
  return (
    <svg width={1080} height={1920} style={{ ...svgFull, opacity: o }}>
      <g transform={`translate(${x} ${y}) scale(${s})`}>
        {/* hombros y cuello */}
        <path d="M-150,260 C-140,190 -80,170 -40,160 L-40,110 L40,110 L40,160 C80,170 140,190 150,260 Z" fill="#2a2c33" stroke={alpha(t.fg, 0.2)} strokeWidth={2} />
        <ellipse cx={0} cy={20} rx={92} ry={115} fill="#c99a78" />
        {Array.from({ length: strands }, (_, k) => {
          const u = k / (strands - 1); // 0..1 sobre el cuero cabelludo
          const ang = Math.PI * (1.05 + 0.9 * u);
          const rx = Math.cos(ang) * 92;
          const ry = Math.sin(ang) * 112 + 10;
          const len = 95 + hash(k * 11) * 60;
          const sway = Math.sin(frame / 6 + k * 0.7) * (6 + 22 * wind) * (1 - wet * 0.8);
          const dx = (rx * 0.35 + 70 * wind + sway) * (1 - wet * 0.75);
          const dy = len * (0.45 + 0.55 * wet) - ry * 0.25;
          const cx1 = rx + dx * 0.5 + (rx < 0 ? -18 : 18) * (1 - wet);
          const cy1 = ry - 30 * (1 - wet) + dy * 0.2;
          return (
            <path
              key={k}
              d={`M${rx.toFixed(1)},${ry.toFixed(1)} Q${cx1.toFixed(1)},${cy1.toFixed(1)} ${(rx + dx).toFixed(1)},${(ry + dy).toFixed(1)}`}
              stroke={hairCol}
              strokeWidth={6 - 2 * wet}
              strokeLinecap="round"
              fill="none"
            />
          );
        })}
      </g>
    </svg>
  );
};

export const Pelo: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tp = w("peaton");
  const tm = w("mechones");
  const tv = w("viento");
  const tw = w("moja");
  const wind = ease(frame, [tv - 4, tv + 10]) * (1 - ease(frame, [tw - 6, tw + 4]));
  const wet = ease(frame, [tw - 2, tw + 12]);
  const crowd = 1 - ease(frame, [tm - 6, tm + 6]);
  return (
    <>
    <Camera focusY={900} keys={[{ f: 0, zoom: 1, y: 900 }, { f: tm, zoom: 1.35, x: 540, y: 820 }, { f: tv, zoom: 1.15, x: 500, y: 860 }, { f: tw, zoom: 1.4, x: 540, y: 800 }]}>
      {crowd > 0 &&
        [180, 330, 750, 900].map((x, k) => <Head key={k} x={x} y={890 + (k % 2) * 30} s={0.55} wind={0} wet={0} strands={22} o={0.5 * crowd * ease(frame, [tp - 6 + k * 2, tp + 4 + k * 2])} />)}
      <Head x={540} y={900} s={1.35} wind={wind} wet={wet} strands={44} />
      {wind > 0.05 &&
        Array.from({ length: 6 }, (_, k) => {
          const y = 700 + k * 55;
          const x = ((frame * 18 + k * 140) % 1100) - 60;
          return (
            <svg key={k} width={1080} height={1920} style={svgFull}>
              <line x1={x} y1={y} x2={x + 110} y2={y} stroke={alpha(t.fg, 0.35 * wind)} strokeWidth={3} strokeLinecap="round" />
            </svg>
          );
        })}
      {wet > 0 && (
        <svg width={1080} height={1920} style={svgFull}>
          {Array.from({ length: 24 }, (_, k) => {
            const x0 = 300 + hash(k * 5) * 480;
            const yy = 560 + ((frame * 20 + hash(k * 3) * 700) % 760);
            return <line key={k} x1={x0} y1={yy} x2={x0} y2={yy + 26} stroke={t.accent} strokeOpacity={0.7 * wet} strokeWidth={3} strokeLinecap="round" />;
          })}
        </svg>
      )}
    </Camera>
      <MonoLabel x={540} y={1430} text="strand-based hair" sub="cada NPC" at={tm} align="center" size={28} dot={t.accent} />
      <Sfx name="whoosh" at={tv} volume={0.25} />
    </>
  );
};

// ─── horizonte: calle en perspectiva con farolas y gente hasta el fondo; niveles de detalle (LOD) sin saltos
const VP = { x: 540, y: 640 };
export const Horizonte: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tm = w("multitudes");
  const th = w("horizonte");
  const td = w("notes") - 4;
  const reach = ease(frame, [tm, th + 6], [0.15, 1]);
  const depths = Array.from({ length: 16 }, (_, k) => 1 + k * 0.9);
  const proj = (side: number, z: number) => ({ x: VP.x + (side * 420) / z, y: VP.y + 760 / z, s: 1 / z });
  const lod = (k: number) => ease(frame, [td + k * 6, td + k * 6 + 8]);
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1, y: 860 }, { f: th, zoom: 1.18, x: 540, y: 820 }]}>
      <svg width={1080} height={1920} style={svgFull}>
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0a0c14" />
            <stop offset="1" stopColor="#2a2f45" />
          </linearGradient>
        </defs>
        
        <polygon points={`${VP.x - 6},${VP.y} ${VP.x + 6},${VP.y} ${1080 + 400},1920 ${-400},1920`} fill="#121317" />
        <line x1={VP.x} y1={VP.y} x2={540} y2={1920} stroke={alpha(t.accent3, 0.35)} strokeWidth={4} strokeDasharray="30 30" />
        {[-1, 1].map((side) =>
          depths.map((z, k) => {
            const vis = ease(reach, [k / depths.length - 0.06, k / depths.length], [0, 1]);
            const p = proj(side * 1.15, z);
            const lampH = 300 * p.s;
            const glow = 0.6 + 0.4 * Math.sin(frame / 10 + k);
            return (
              <g key={`${side}-${k}`} opacity={vis}>
                <line x1={p.x} y1={p.y} x2={p.x} y2={p.y - lampH} stroke="#555a66" strokeWidth={Math.max(1, 8 * p.s)} />
                <circle cx={p.x} cy={p.y - lampH} r={Math.max(2, 14 * p.s)} fill={t.accent3} opacity={glow} style={{ filter: `drop-shadow(0 0 ${12 * p.s + 4}px ${t.accent3})` }} />
                {Array.from({ length: 3 }, (_, n) => {
                  const pp = proj(side * (0.75 - n * 0.12), z + n * 0.3);
                  const hh = 70 * pp.s;
                  return <rect key={n} x={pp.x - (12 * pp.s) / 2} y={pp.y - hh} width={Math.max(1.5, 12 * pp.s)} height={hh} rx={4 * pp.s} fill={alpha(t.fg, 0.75)} />;
                })}
              </g>
            );
          }),
        )}
        {/* brackets de LOD */}
        {[
          { y1: 1500, y2: 1140, label: "LOD 0" },
          { y1: 1100, y2: 820, label: "LOD 1" },
          { y1: 800, y2: 650, label: "LOD 2" },
        ].map((b, k) => (
          <g key={k} opacity={lod(k)}>
            <line x1={70} x2={70} y1={b.y1} y2={b.y2} stroke={t.accent} strokeWidth={3} />
            <line x1={70} x2={95} y1={b.y1} y2={b.y1} stroke={t.accent} strokeWidth={3} />
            <line x1={70} x2={95} y1={b.y2} y2={b.y2} stroke={t.accent} strokeWidth={3} />
            <text x={110} y={(b.y1 + b.y2) / 2} fill={t.accent} fontFamily={fonts.mono} fontSize={24} dominantBaseline="middle">
              {b.label}
            </text>
          </g>
        ))}
      </svg>
      <Sfx name="riser" at={tm} volume={0.2} />
      <Sfx name="tick" at={td} volume={0.25} />
    </Camera>
  );
};

// ─── animacion: la misma pose se adapta a tres cuerpos distintos; luego uno se sienta en un auto
type Body = { x: number; y: number; h: number; wd: number };
const Skeleton: React.FC<{ b: Body; phase: number; hold: number; seat: number; color: string }> = ({ b, phase, hold, seat, color }) => {
  const sw = Math.sin(phase);
  const hip = { x: b.x, y: b.y - b.h * 0.48 + 150 * seat };
  const neck = { x: b.x, y: hip.y - b.h * 0.34 };
  const head = { x: b.x, y: neck.y - b.h * 0.09 };
  const leg = (s: number) => {
    const knee = seat > 0.5 ? { x: hip.x + b.h * 0.22, y: hip.y } : { x: hip.x + s * sw * b.h * 0.08, y: hip.y + b.h * 0.24 };
    const foot = seat > 0.5 ? { x: knee.x + 4, y: knee.y + b.h * 0.22 } : { x: hip.x + s * sw * b.h * 0.16, y: b.y };
    return [knee, foot];
  };
  const arm = (s: number) => {
    const sh = { x: neck.x + s * b.wd * 0.5, y: neck.y + 8 };
    const el = hold > 0.5 ? { x: sh.x + s * 10, y: sh.y + b.h * 0.14 } : { x: sh.x - s * sw * b.h * 0.07 + s * 6, y: sh.y + b.h * 0.15 };
    const hand = hold > 0.5 ? { x: b.x + s * b.wd * 0.32, y: el.y + 6 } : { x: el.x - s * sw * b.h * 0.05, y: el.y + b.h * 0.14 };
    return [sh, el, hand];
  };
  const bones: Array<Array<{ x: number; y: number }>> = [
    [hip, neck],
    [hip, ...leg(1)],
    [hip, ...leg(-1)],
    [{ x: neck.x - b.wd * 0.5, y: neck.y + 8 }, { x: neck.x + b.wd * 0.5, y: neck.y + 8 }],
    arm(1),
    arm(-1),
  ];
  return (
    <g>
      {bones.map((ch, k) => (
        <polyline key={k} points={ch.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} fill="none" stroke={color} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {bones.flat().map((p, k) => (
        <circle key={`j${k}`} cx={p.x} cy={p.y} r={7} fill="#0b0b0d" stroke={color} strokeWidth={3} />
      ))}
      <circle cx={head.x} cy={head.y - b.h * 0.04} r={b.h * 0.07} fill="none" stroke={color} strokeWidth={6} />
      {hold > 0 && (
        <rect x={b.x - b.wd * 0.36} y={neck.y + b.h * 0.27} width={b.wd * 0.72} height={b.h * 0.12} rx={6} fill={alpha("#ff8a3d", 0.85)} opacity={hold} />
      )}
    </g>
  );
};

export const Animacion: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tc = w("cuerpo");
  const to = w("objeto");
  const tv = w("vehiculo");
  const bodies: Body[] = [
    { x: 230, y: 1250, h: 560, wd: 70 },
    { x: 540, y: 1250, h: 440, wd: 120 },
    { x: 850, y: 1250, h: 360, wd: 80 },
  ];
  const show = (k: number) => ease(frame, [tc - 8 + k * 5, tc + 2 + k * 5]);
  const hold = ease(frame, [to, to + 6]);
  const seat = ease(frame, [tv, tv + 8]);
  const car = ease(frame, [tv - 6, tv + 8]);
  const phase = frame / 5;
  return (
    <>
      <svg width={1080} height={1920} style={svgFull}>
        <line x1={80} x2={1000} y1={1255} y2={1255} stroke={alpha(t.fg, 0.15)} strokeWidth={2} />
        {bodies.map((b, k) => (
          <g key={k} opacity={show(k) * (k === 1 ? 1 : 1 - 0.7 * seat)}>
            <Skeleton b={b} phase={phase + k * 0.0} hold={k === 1 ? hold * (1 - seat) : hold} seat={k === 1 ? seat : 0} color={k === 1 ? t.accent : alpha(t.fg, 0.85)} />
          </g>
        ))}
        {car > 0 && (
          <g opacity={car} transform={`translate(${540 + (1 - car) * 400} 0)`}>
            <path d="M330,1250 L330,1140 C360,1080 440,1060 520,1060 L650,1060 C700,1060 730,1100 760,1140 L760,1250 Z" fill={alpha("#0b0b0d", 0.55)} stroke={t.accent} strokeWidth={4} transform="translate(-540 0)" />
            <circle cx={-130} cy={1250} r={40} fill="#0b0b0d" stroke={t.accent} strokeWidth={4} />
            <circle cx={130} cy={1250} r={40} fill="#0b0b0d" stroke={t.accent} strokeWidth={4} />
          </g>
        )}
      </svg>
      <MonoLabel x={540} y={1400} text="runtime retargeting" at={tc} align="center" size={28} color={t.muted} />
      <Tag x={540} y={560} text="misma animación" at={tc + 6} color={t.accent} size={30} />
      <Sfx name="pop" at={to} volume={0.25} />
      <Sfx name="whoosh" at={tv - 6} volume={0.25} />
    </>
  );
};

// ─── dano: el impacto depende de la zona; un coche abollado tuerce su trayectoria
export const Dano: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tdo = w("donde");
  const tco = w("coche");
  const tab = w("abollado");
  const tdi = w("distinto");
  const limp = ease(frame, [tdo, tdo + 8]);
  const carIn = ease(frame, [tco - 8, tco + 4]);
  const dent = ease(frame, [tab, tab + 5]);
  const figO = 1 - ease(frame, [tco - 10, tco - 2]);
  // carrocería vista lateral: el frente se hunde con `dent`
  const nose = 860 - 50 * dent;
  const carPath = `M200,1100 L200,1010 C240,950 330,930 420,930 L600,930 C680,930 740,980 780,1010 Q${nose},${1020 + 30 * dent} ${nose},1060 L${nose - 10 * dent},1100 Z`;
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1, y: 900 }, { f: tdo, zoom: 1.15, x: 560, y: 1000 }, { f: tco, zoom: 1, x: 540, y: 1000 }, { f: tab, zoom: 1.2, x: 700, y: 1020 }, { f: tdi, zoom: 1.1, x: 560, y: 1200 }]}>
      {figO > 0 && (
        <svg width={1080} height={1920} style={{ ...svgFull, opacity: figO }}>
          <g transform={`rotate(${8 * limp} 540 1250)`}>
            <circle cx={540} cy={640} r={62} fill="#2a2c33" stroke={alpha(t.fg, 0.3)} strokeWidth={3} />
            <rect x={470} y={715} width={140} height={250} rx={40} fill="#2a2c33" stroke={alpha(t.fg, 0.3)} strokeWidth={3} />
            <rect x={480} y={970} width={50} height={260} rx={22} fill="#2a2c33" stroke={alpha(t.fg, 0.3)} strokeWidth={3} />
            <rect x={550} y={970} width={50} height={260} rx={22} fill={limp > 0 ? alpha(t.bad, 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(frame / 3))) : "#2a2c33"} stroke={limp > 0 ? t.bad : alpha(t.fg, 0.3)} strokeWidth={3} />
            {/* zonas de impacto */}
            {[
              { x: 540, y: 640, l: "cabeza" },
              { x: 540, y: 840, l: "torso" },
              { x: 575, y: 1100, l: "pierna" },
            ].map((z, k) => (
              <circle key={k} cx={z.x} cy={z.y} r={30} fill="none" stroke={k === 2 && limp > 0 ? t.bad : alpha(t.accent, 0.6)} strokeWidth={3} strokeDasharray="6 6" />
            ))}
          </g>
        </svg>
      )}
      {figO > 0.6 && <Ripple x={575} y={1100} at={tdo} color={t.bad} size={160} />}
      {figO > 0 && <div style={{ position: "absolute", inset: 0, opacity: figO }}><MonoLabel x={640} y={1180} text="hit zone: pierna" at={tdo + 4} size={24} color={t.bad} /></div>}
      {carIn > 0 && (
        <Shake at={tab} amount={14} len={12}>
          <svg width={1080} height={1920} style={{ ...svgFull, opacity: carIn }}>
            <g transform={`translate(${(1 - carIn) * -500} 0)`}>
              <path d={carPath} fill={alpha(t.accent, 0.15)} stroke={t.accent} strokeWidth={4} strokeLinejoin="round" />
              <circle cx={320} cy={1100} r={50} fill="#0b0b0d" stroke={t.accent} strokeWidth={4} />
              <circle cx={680} cy={1100} r={50} fill="#0b0b0d" stroke={t.accent} strokeWidth={4} />
            </g>
          </svg>
        </Shake>
      )}
      {carIn > 0 && <Burst x={nose} y={1040} at={tab} color={t.accent3} count={10} spread={80} />}
      {frame >= tdi - 4 && (
        <>
          <FlowPath d="M520,1260 L520,1500" at={tdi - 4} color={alpha(t.fg, 0.3)} width={3} particles={0} dashed />
          <FlowPath d="M520,1260 C520,1360 560,1420 700,1480" at={tdi} color={t.accent3} width={5} particles={4} speed={1} />
        </>
      )}
      <Sfx name="boom" at={tab} volume={0.35} />
      <Flash at={tab} strength={0.18} color={t.accent3} />
    </Camera>
  );
};

// ─── costo: de 60 a 30 FPS; presupuesto de 33 ms por cuadro lleno de sistemas
export const Costo: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tp = w("precio");
  const tr = w("1440");
  const t30 = w("30");
  const tpro = w("pro");
  const parts = [
    { l: "luz RT", v: 0.34, c: t.accent3 },
    { l: "pelo", v: 0.2, c: "#ff8a3d" },
    { l: "multitudes", v: 0.22, c: t.accent },
    { l: "clima", v: 0.14, c: t.good },
    { l: "física", v: 0.1, c: t.accent2 },
  ];
  let acc = 0;
  const bx = 120;
  const bw = 840;
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1.35, x: 540, y: 760 }, { f: tp + 4, zoom: 1, x: 540, y: 900 }, { f: tr, zoom: 1.12, x: 540, y: 820 }, { f: t30, zoom: 1.2, x: 540, y: 780 }, { f: tpro, zoom: 1, x: 540, y: 950 }]}>
      <Counter x={540} y={760} from={60} to={30} at={t30 - 6} len={16} size={240} suffix=" FPS" color={t.fg} />
      <MonoLabel x={540} y={540} text="1440p → reconstruido" at={tr} align="center" size={30} dot={t.accent} />
      <svg width={1080} height={1920} style={svgFull}>
        <rect x={bx} y={1030} width={bw} height={70} rx={14} fill="#151517" stroke={alpha(t.fg, 0.2)} strokeWidth={2} />
        {parts.map((p, k) => {
          const g = ease(frame, [tp + k * 5, tp + k * 5 + 10]);
          const x = bx + acc * bw;
          acc += p.v;
          return <rect key={k} x={x + 3} y={1033} width={Math.max(0, p.v * bw * g - 6)} height={64} rx={10} fill={p.c} opacity={0.85} />;
        })}
      </svg>
      {parts.map((p, k) => {
        const start = parts.slice(0, k).reduce((s, q) => s + q.v, 0);
        return <MonoLabel key={k} x={bx + (start + p.v / 2) * bw} y={k % 2 ? 1150 : 990} text={p.l} at={tp + k * 5 + 6} align="center" size={20} color={t.muted} />;
      })}
      <MonoLabel x={540} y={1210} text="33.3 ms por cuadro" at={tp + 30} align="center" size={26} color={t.fg} />
      <Tag x={540} y={1340} text="PS5 Pro: 30 FPS" at={tpro} color={t.accent2} size={34} />
      <Flash at={t30 + 10} strength={0.15} color={t.accent2} />
      <Sfx name="whoosh" at={tp} volume={0.25} />
    </Camera>
  );
};

// ═══════════════ Historia de RAGE ═══════════════

// ─── Mesa de ping-pong isométrica (gancho + loop + tenis)
const TABLE = { ox: 540, oy: 820, s: 1.25 };
const BALL_PERIOD = 26; // frames por golpe
/** Posición de la pelota en coordenadas de mundo para un tiempo t (frames), determinista. */
const ballAt = (t: number) => {
  const k = Math.floor(t / BALL_PERIOD);
  const u = (t - k * BALL_PERIOD) / BALL_PERIOD; // 0..1 dentro de un golpe
  const dir = k % 2 === 0 ? 1 : -1;
  const x0 = dir > 0 ? 30 : 330;
  const x = x0 + dir * 300 * u;
  const y = 70 + 60 * hash(k * 7) * u + 60 * hash(k * 7 + 1) * (1 - u);
  const zArc = Math.abs(Math.sin(u * Math.PI * 2)) * 70; // dos botes por golpe
  return { x, y, z: 156 + zArc };
};

const Table: React.FC<{ t: number; trail?: number; o?: number; ox?: number; oy?: number; s?: number }> = ({ t, trail = 0, o = 1, ox = TABLE.ox, oy = TABLE.oy, s = TABLE.s }) => {
  const th = useTheme();
  const sp = (x: number, y: number, z: number): [number, number] => {
    const [a, b] = iso(x, y, z);
    return [ox + a * s, oy + b * s];
  };
  const b = ballAt(t);
  const [bx, by] = sp(b.x, b.y, b.z);
  const [sx, sy] = sp(b.x, b.y, 151);
  const trailPts = Array.from({ length: 10 }, (_, k) => {
    const q = ballAt(Math.max(0, t - k * 1.5));
    return sp(q.x, q.y, q.z);
  });
  return (
    <div style={{ position: "absolute", inset: 0, opacity: o }}>
      <IsoScene ox={ox} oy={oy} scale={s}>
        {[
          [20, 20],
          [340, 20],
          [20, 180],
          [340, 180],
        ].map(([x, y], k) => (
          <IsoBox key={k} x={x - 6} y={y - 6} w={12} d={12} h={140} color="#2a2c33" />
        ))}
        <IsoBox x={0} y={0} z={140} w={360} d={200} h={10} color="#0f4c8a" stroke={alpha("#ffffff", 0.5)} />
        <IsoBox x={178} y={-10} z={150} w={4} d={220} h={26} color="#d8d8de" opacity={0.85} />
      </IsoScene>
      <svg width={1080} height={1920} style={svgFull}>
        {trail > 0 && (
          <polyline points={pts(trailPts)} fill="none" stroke={th.accent3} strokeOpacity={0.7 * trail} strokeWidth={8} strokeLinecap="round" style={{ filter: `drop-shadow(0 0 10px ${th.accent3})` }} />
        )}
        <ellipse cx={sx} cy={sy} rx={10 * s} ry={5 * s} fill="#000" opacity={0.4} />
        <circle cx={bx} cy={by} r={11 * s} fill={trail > 0.5 ? th.accent3 : "#f5f5f7"} style={{ filter: `drop-shadow(0 0 ${6 + 14 * trail}px ${trail > 0.5 ? th.accent3 : "#ffffff"})` }} />
      </svg>
    </div>
  );
};

// ─── hook: una pelota de ping-pong rebota desde el frame 0; en "ping-pong" deja estela de luz
export const Hook: React.FC = () => {
  const { frame, w } = useScene();
  const tp = w("ping");
  const tm = w("motor");
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1 }, { f: tm + 8, zoom: 1.08, x: 540, y: 880 }, { f: tp, zoom: 1.2, x: 560, y: 860 }]}>
      <Table t={frame} trail={ease(frame, [tp - 4, tp + 6])} />
      <Sfx name="tap" at={0} volume={0.3} />
      <Sfx name="tap" at={BALL_PERIOD} volume={0.3} />
      <Sfx name="tap" at={BALL_PERIOD * 2} volume={0.3} />
    </Camera>
  );
};

// ─── origen: RenderWare se tacha (EA, 2004) → nace RAGE
const EngineBlock: React.FC<{ x: number; y: number; label: string; sub: string; color: string; at: number; strike?: number; glow?: number }> = ({ x, y, label, sub, color, at, strike = 0, glow = 0 }) => {
  const { frame } = useScene();
  const p = ease(frame, [at, at + 10]);
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        width: 640,
        transform: `translate(-50%, -50%) scale(${0.8 + 0.2 * p})`,
        opacity: p,
        border: `3px solid ${color}`,
        borderRadius: 22,
        padding: "34px 0",
        textAlign: "center",
        background: alpha(color, 0.1 + 0.15 * glow),
        boxShadow: `0 0 ${60 * glow}px ${alpha(color, 0.7)}`,
      }}
    >
      <div style={{ fontFamily: fonts.mono, fontSize: 64, fontWeight: 700, color, position: "relative", display: "inline-block" }}>
        {label}
        {strike > 0 && <div style={{ position: "absolute", left: -10, top: "52%", height: 8, width: `${(100 + 6) * strike}%`, background: "#ff453a", borderRadius: 4 }} />}
      </div>
      <div style={{ fontFamily: fonts.mono, fontSize: 26, color: "#8e8e93", marginTop: 8 }}>{sub}</div>
    </div>
  );
};

export const Origen: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tr = w("renderware");
  const tc = w("compro");
  const tro = w("rockstar");
  const tg = w("rage");
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1, x: 540, y: 900 }, { f: tr, zoom: 1.35, x: 540, y: 740 }, { f: tc + 6, zoom: 1.15, x: 540, y: 800 }, { f: tro, zoom: 1.3, x: 540, y: 640 }, { f: tg, zoom: 1, x: 540, y: 900 }]}>
      <EngineBlock x={540} y={720} label="RenderWare" sub="motor de terceros · Criterion" color={t.fg} at={tr - 6} strike={ease(frame, [tc + 4, tc + 12])} />
      <MonoLabel x={540} y={860} text="EA compra Criterion · 2004" at={tc + 4} align="center" size={28} color={t.bad} />
      {frame >= tro && <Tag x={540} y={560} text="Rockstar" at={tro} color={t.muted} size={30} />}
      {frame >= tg && <LightRays x={540} y={1100} at={tg} color={t.accent} count={18} length={420} />}
      <EngineBlock x={540} y={1100} label="RAGE" sub="Rockstar Advanced Game Engine" color={t.accent} at={tg - 2} glow={ease(frame, [tg, tg + 10])} />
      <Burst x={540} y={1100} at={tg} color={t.accent} count={12} spread={160} />
      <Sfx name="error" at={tc + 4} volume={0.25} />
      <Flash at={tc + 6} strength={0.18} color={t.bad} />
    </Camera>
  );
};

// ─── tenis: línea de tiempo 2006 → 2008; la mesa da paso a la ciudad
export const Tenis: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const t06 = w("2006");
  const tdos = w("anos");
  const tg = w("gta");
  const swap = ease(frame, [tg - 8, tg + 8]);
  const tickX = [260, 820];
  const tp = w("prueba");
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1, x: 540, y: 900 }, { f: tp, zoom: 1.3, x: 560, y: 760 }, { f: t06, zoom: 1.1, x: 420, y: 1100 }, { f: tdos, zoom: 1, x: 540, y: 900 }, { f: tg + 8, zoom: 1.1, x: 600, y: 960 }]}>
      <Table t={frame + 40} o={1 - swap} oy={780 - 60 * swap} />
      <div style={{ position: "absolute", inset: 0, opacity: swap, transform: `translateY(${(1 - swap) * 80 - 120}px)` }}>
        <City lit={0.35 * swap} />
      </div>
      <svg width={1080} height={1920} style={svgFull}>
        <line x1={160} x2={920} y1={1420} y2={1420} stroke={alpha(t.fg, 0.25)} strokeWidth={3} />
        <line x1={tickX[0]} x2={tickX[0] + (tickX[1] - tickX[0]) * ease(frame, [tdos, tg])} y1={1420} y2={1420} stroke={t.accent} strokeWidth={5} />
        {tickX.map((x, k) => (
          <circle key={k} cx={x} cy={1420} r={12} fill={(k === 0 ? frame >= t06 : frame >= tg) ? t.accent : "#2a2c33"} stroke={t.accent} strokeWidth={3} />
        ))}
      </svg>
      <MonoLabel x={tickX[0]} y={1480} text="2006" sub="Table Tennis" at={t06} align="center" size={30} />
      <MonoLabel x={tickX[1]} y={1480} text="2008" sub="GTA IV" at={tg} align="center" size={30} dot={t.accent} />
      <Sfx name="whoosh" at={tg - 6} volume={0.3} />
    </Camera>
  );
};

// ─── gtav: 4155 llamadas de dibujo por cuadro + el cubemap de 6 caras que se renderiza cada cuadro
export const GtaV: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tn = w("4000");
  const tl = w("llamadas");
  const tf = w("fingia");
  const tc = w("cubo");
  const ts = w("seis");
  const unfold = ease(frame, [ts - 4, ts + 14]);
  const S = 150;
  const cx = 540;
  const cy = 1150;
  // cruz del cubemap: [col, fila]
  const cross: Array<{ c: number; r: number; l: string; sky: number }> = [
    { c: 1, r: 0, l: "+Y", sky: 1 },
    { c: 0, r: 1, l: "-X", sky: 0.5 },
    { c: 1, r: 1, l: "+Z", sky: 0.5 },
    { c: 2, r: 1, l: "+X", sky: 0.5 },
    { c: 3, r: 1, l: "-Z", sky: 0.5 },
    { c: 1, r: 2, l: "-Y", sky: 0 },
  ];
  const cubeIn = ease(frame, [tc - 6, tc + 6]);
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1.2, x: 540, y: 800 }, { f: tl, zoom: 1, x: 540, y: 900 }, { f: tc, zoom: 1, x: 540, y: 980 }, { f: ts + 10, zoom: 1.08, x: 540, y: 1080 }]}>
      <Counter x={540} y={720} to={4155} at={tn - 4} len={22} size={170} color={t.fg} label="draw calls por cuadro · GTA V PC" />
      {frame >= tf && <Tag x={540} y={910} text="reflejos falsos" at={tf} color={t.accent2} size={30} />}
      <svg width={1080} height={1920} style={{ ...svgFull, opacity: cubeIn }}>
        <defs>
          <linearGradient id="face" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3a6ea8" />
            <stop offset="0.55" stopColor="#d9a066" />
            <stop offset="0.56" stopColor="#2a2c33" />
            <stop offset="1" stopColor="#141518" />
          </linearGradient>
        </defs>
        {cross.map((f, k) => {
          const tx = cx + (f.c - 1.5) * S * unfold - S / 2 + 0;
          const ty = cy + (f.r - 1) * S * unfold - S / 2;
          const fill = f.sky === 1 ? "#3a6ea8" : f.sky === 0 ? "#141518" : "url(#face)";
          return (
            <g key={k} transform={`translate(${tx + (1 - unfold) * (k * 4)} ${ty - (1 - unfold) * k * 4})`}>
              <rect width={S - 6} height={S - 6} rx={6} fill={fill} stroke={t.accent} strokeWidth={3} />
              <text x={(S - 6) / 2} y={(S - 6) / 2} fill={t.fg} fontFamily={fonts.mono} fontSize={26} textAnchor="middle" dominantBaseline="middle" opacity={unfold}>
                {f.l}
              </text>
            </g>
          );
        })}
      </svg>
      <MonoLabel x={540} y={1490} text="cubemap · 6 caras · 128×128" at={ts + 6} align="center" size={26} color={t.muted} />
      <Sfx name="whoosh" at={ts - 4} volume={0.3} />
    </Camera>
  );
};

// ─── lod: colinas lejanas = 2500 triángulos en una sola llamada de dibujo
const HILL = (() => {
  const cols = 16;
  const rows = 6;
  const P: Array<[number, number]> = [];
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const v = r / rows; // 0 = cresta, 1 = base
      const ridge = 140 * Math.sin(u * Math.PI * 1.3 + 0.4) + 90 * Math.sin(u * Math.PI * 3.1) * 0.6 + 40 * hash(c * 3 + r);
      const x = 110 + u * 860;
      const y = 1080 - (1 - v) * (220 + ridge * 0.9) + v * 120;
      P.push([x, y]);
    }
  const T: Array<[number, number, number]> = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 1;
      const e = d + 1;
      T.push([a, b, d], [b, e, d]);
    }
  return { P, T };
})();

export const Lod: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tc = w("colinas");
  const tl = w("lejos");
  const tn = w("2500");
  const tg = w("golpe");
  const draw = ease(frame, [tc - 6, tl + 10]);
  const filled = ease(frame, [tg - 4, tg + 6]);
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1.25, x: 400, y: 900 }, { f: tl, zoom: 1, x: 540, y: 900 }, { f: tg, zoom: 1.12, x: 560, y: 920 }]}>
      <svg width={1080} height={1920} style={svgFull}>
        {HILL.T.map(([a, b, c], k) => {
          const on = ease(draw, [k / HILL.T.length - 0.05, k / HILL.T.length + 0.02]);
          const shade = 0.25 + 0.5 * hash(k * 13);
          return (
            <polygon
              key={k}
              points={pts([HILL.P[a], HILL.P[b], HILL.P[c]])}
              fill={alpha(t.accent, 0.05 + 0.3 * shade * filled)}
              stroke={alpha(t.accent, 0.75 * on)}
              strokeWidth={1.6}
              strokeLinejoin="round"
              opacity={on}
            />
          );
        })}
      </svg>
      <Counter x={540} y={1330} to={2500} at={tn - 6} len={18} size={120} color={t.fg} label="triángulos" />
      {frame >= tg && <Tag x={540} y={560} text="1 draw call" at={tg} color={t.accent} size={34} />}
      {frame >= tg && <Flash at={tg} strength={0.15} color={t.accent} />}
    </Camera>
  );
};

// ─── rdr2: nube volumétrica atravesada por rayos con muestras paso a paso (raymarching)
export const Rdr2: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tv = w("volumetricas");
  const tr = w("rayos");
  const tp = w("paso");
  const tn = w("niebla");
  const rays = [760, 830, 900, 970, 1040];
  const steps = 9;
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1, x: 540, y: 900 }, { f: tv, zoom: 1.1, x: 540, y: 880 }, { f: tp, zoom: 1.3, x: 600, y: 900 }, { f: tn, zoom: 1.05, x: 540, y: 900 }]}>
      <Cloud x={560} y={900} s={ease(frame, [0, 14], [1.6, 2.2])} o={1} />
      <svg width={1080} height={1920} style={svgFull}>
        {rays.map((y, k) => {
          const g = ease(frame, [tr + k * 3, tr + k * 3 + 10]);
          return (
            <g key={k}>
              <line x1={80} y1={y} x2={80 + 900 * g} y2={y - 60} stroke={t.accent3} strokeOpacity={0.55} strokeWidth={3} strokeDasharray="4 8" />
              {Array.from({ length: steps }, (_, n) => {
                const at = tp + k * 2 + n * 3;
                const o = ease(frame, [at, at + 4]);
                const x = 240 + n * 72;
                const yy = y - ((x - 80) / 900) * 60;
                const dens = Math.max(0, 1 - Math.abs(x - 560) / 380);
                return <circle key={n} cx={x} cy={yy} r={6 + 8 * dens * o} fill={t.accent3} opacity={o * (0.35 + 0.65 * dens)} />;
              })}
            </g>
          );
        })}
      </svg>
      <MonoLabel x={540} y={560} text="raymarching" at={tp} align="center" size={34} dot={t.accent3} />
      <MonoLabel x={540} y={1330} text="Rockstar · SIGGRAPH 2019" at={tv + 6} align="center" size={24} color={t.muted} />
      <Sfx name="riser" at={tr} volume={0.2} />
    </Camera>
  );
};

// ─── loop: vuelve a la mesa de ping-pong, la pelota llega a la posición exacta del frame 0 del gancho
export const Loop: React.FC = () => {
  const { frame, dur } = useScene();
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1 }]}>
      <Table t={frame - (dur - 1)} />
    </Camera>
  );
};
