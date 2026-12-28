import React, { useMemo } from "react";
import {
  alpha,
  ApertureIris,
  Camera,
  BenchBackdrop,
  BokehField,
  Counter,
  ease,
  Flash,
  fonts,
  GlassBlock,
  GlassLens,
  irisRadius,
  LENS_ACHROMAT,
  LENS_SINGLET,
  LensObjective,
  LightBeams3D,
  MonoLabel,
  OpticRail,
  paraxialFocus,
  parallelRays,
  Ripple,
  SensorPlane,
  Sfx,
  SLAB,
  Stage3D,
  traceRay,
  useScene,
  useTheme,
  Verdict,
  worldToScreen,
} from "../../kit";
import type { OpticElement } from "../../kit";

/*
 * Reel: cómo funciona el lente de una cámara. Plan de técnicas: reels/lente-camara/fx-plan.json
 * (fx-director). Componentes 3D en src/kit/fx (vidrio físico, trazado de rayos exacto con Snell,
 * diafragma procedural, bokeh por círculo de confusión, sensor).
 * Eje óptico = +X, la luz va de -x a +x, rayos en el plano z=0.
 */

type V3 = [number, number, number];
const svgFull: React.CSSProperties = { position: "absolute", inset: 0, overflow: "visible" };

// Encuadre del gancho y del loop (deben coincidir exacto).
const HOOK = { camZ: 8, rot: [0.12, -0.55, 0] as V3, pos: [-0.55, 0.05, 0] as V3, scale: 0.62, sensorX: 2.2 };
// Encuadre de los diagramas en corte.
const DIAG = { camZ: 13, scale: 0.78, pos: [-0.38, 0.1, 0] as V3 };
const WIDE = { scale: 0.66, pos: [-0.05, 0.1, 0] as V3 };
const wideGroup = { scale: WIDE.scale, position: WIDE.pos };
const diagGroup = { scale: DIAG.scale, position: DIAG.pos };
const toScreen = (p: V3, camZ = DIAG.camZ, group: { scale?: number; position?: V3; rotation?: V3 } = diagGroup) => worldToScreen(p, { camZ }, group);

// Lente más potente para imagen real a corta distancia (f paraxial ≈ 1.35): objeto a x=-2.3 forma imagen en pantalla.
const LENS_STRONG: OpticElement[] = [{ x: -0.3, tc: 0.6, R1: 1.2, R2: -1.2, aperture: 0.75, glass: "crown" }];
const shift = (els: OpticElement[], dx: number): OpticElement[] => els.map((e) => ({ ...e, x: e.x + dx }));

/** x donde convergen los rayos que salen de un punto (intersección de dos rayos trazados). */
const imageX = (els: OpticElement[], from: [number, number]): number => {
  const c = els[0].x + els[0].tc / 2;
  const a = traceRay(from, [c - from[0], 0.25 - from[1]], els, 587.6, { xEnd: 30 });
  const b = traceRay(from, [c - from[0], -0.25 - from[1]], els, 587.6, { xEnd: 30 });
  const seg = (r: typeof a) => {
    const p = r.points[r.points.length - 2];
    const q = r.points[r.points.length - 1];
    return { p, d: [q[0] - p[0], q[1] - p[1]] };
  };
  const A = seg(a);
  const B = seg(b);
  const den = A.d[0] * B.d[1] - A.d[1] * B.d[0];
  if (Math.abs(den) < 1e-9) return Infinity;
  const t = ((B.p[0] - A.p[0]) * B.d[1] - (B.p[1] - A.p[1]) * B.d[0]) / den;
  return A.p[0] + t * A.d[0];
};

// ─── Piezas compartidas
const Formula: React.FC<{ y: number; at: number; children: React.ReactNode; size?: number }> = ({ y, at, children, size = 54 }) => {
  const { frame } = useScene();
  const t = useTheme();
  const o = ease(frame, [at, at + 10]);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: y,
        textAlign: "center",
        fontFamily: fonts.mono,
        fontSize: size,
        fontWeight: 600,
        color: t.fg,
        opacity: o,
        transform: `translateY(${(1 - o) * 20}px)`,
        textShadow: "0 4px 20px rgba(0,0,0,.9)",
      }}
    >
      {children}
    </div>
  );
};

/** Flecha 3D emisiva (el "objeto" que fotografía la cámara). */
const Arrow3D: React.FC<{ x: number; y0: number; y1: number; color?: string; glow?: number }> = ({ x, y0, y1, color = "#ffb45a", glow = 1 }) => {
  const h = y1 - y0;
  const head = Math.min(0.22, h * 0.35);
  return (
    <group position={[x, y0, 0]}>
      <mesh position={[0, (h - head) / 2, 0]}>
        <cylinderGeometry args={[0.035, 0.035, h - head, 20]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.4 * glow} />
      </mesh>
      <mesh position={[0, h - head / 2, 0]}>
        <coneGeometry args={[0.1, head, 24]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.4 * glow} />
      </mesh>
    </group>
  );
};

// ─── hook / loop: el mismo plano de vidrio + sensor
const HookFrame: React.FC<{ spin: number; image: number; flip: number; glow: number }> = ({ spin, image, flip, glow }) => (
  <Stage3D camZ={HOOK.camZ}>
    <BenchBackdrop z={-5} />
    <group rotation={HOOK.rot} position={HOOK.pos} scale={HOOK.scale}>
      <GlassLens {...LENS_SINGLET[0]} rotation={[0.1, spin, 0]} glow={glow} />
      <LightBeams3D elements={LENS_SINGLET} rays={parallelRays(5, 0.6, -3)} xEnd={HOOK.sensorX} opacity={0.55} glow={0.8} />
      <SensorPlane x={HOOK.sensorX} turn={0.55} imageOpacity={image} flip={flip} glow={0.3} />
    </group>
  </Stage3D>
);

export const Hook: React.FC = () => {
  const { frame, w } = useScene();
  const tr = w("reves");
  const tv = w("vidrio");
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1 }, { f: 16, zoom: 1.07 }, { f: tr, zoom: 1.22, x: 640, y: 900 }, { f: tv, zoom: 1.1, x: 500, y: 900 }]}>
      <HookFrame spin={frame * 0.003} image={ease(frame, [w("mundo") - 6, w("mundo") + 6])} flip={ease(frame, [tr, tr + 12])} glow={ease(frame, [tv, tv + 10])} />
      <Sfx name="whoosh" at={tr} volume={0.3} />
    </Camera>
  );
};

export const Loop: React.FC = () => {
  const { frame, dur } = useScene();
  const k = frame - (dur - 1); // termina en 0 = frame 0 del gancho
  return <HookFrame spin={k * 0.003} image={0} flip={0} glow={0} />;
};

// ─── lenta: fotones que se frenan al entrar al vidrio
export const Lenta: React.FC = () => {
  const { frame, fps, w } = useScene();
  const t = useTheme();
  const t2 = w("200");
  const top = toScreen([0.2, -1.3, 0]);
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1.2, x: 380, y: 960 }, { f: w("vidrio"), zoom: 1.3, x: 560, y: 960 }, { f: w("lenta"), zoom: 1, x: 540, y: 1000 }, { f: t2, zoom: 1.1, x: 540, y: 1000 }]}>
      <Stage3D camZ={DIAG.camZ}>
        <BenchBackdrop z={-5} />
        <group scale={DIAG.scale} position={DIAG.pos}>
          <GlassBlock x={-0.6} width={1.6} height={2.6} cutaway glow={ease(frame, [t2 - 6, t2 + 6]) * 0.6} />
          <LightBeams3D elements={SLAB(-0.6, 1.6, 2.6)} rays={[{ from: [-3, 0.35] }, { from: [-3, -0.35] }]} xEnd={3} opacity={0.4} glow={0.6} photons={{ count: 14, t: frame / fps, size: 0.1 }} />
        </group>
      </Stage3D>
      <MonoLabel x={top.x} y={top.y + 45} text="vidrio · n ≈ 1.5" at={6} align="center" size={30} dot={t.accent} />
      <MonoLabel x={190} y={top.y + 45} text="aire · n = 1" at={2} align="center" size={26} color={t.muted} />
      <Counter x={540} y={1400} from={300000} to={200000} at={t2 - 4} len={20} size={110} color={t.fg} label="km/s de la luz" />
    </Camera>
  );
};

// ─── snell: el rayo se quiebra al entrar
const SNELL_FROM: [number, number] = [-2.6, 1.2];
const SNELL_HIT: [number, number] = [-0.6, 0];
export const Snell: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const ta = w("al");
  const td = w("dobla");
  const ts = w("snell");
  const ti = w("inclina");
  const els = SLAB(-0.6, 1.6, 2.6);
  const tr = useMemo(() => traceRay(SNELL_FROM, [SNELL_HIT[0] - SNELL_FROM[0], SNELL_HIT[1] - SNELL_FROM[1]], els, 587.6, { xEnd: 3 }), []);
  const lens = tr.points.slice(1).reduce((acc, p, k) => {
    acc.push(acc[k] + Math.hypot(p[0] - tr.points[k][0], p[1] - tr.points[k][1]));
    return acc;
  }, [0] as number[]);
  const fHit = lens[1] / lens[lens.length - 1];
  const progress = frame < td ? ease(frame, [ta, td], [0, fHit]) : ease(frame, [td, td + 40], [fHit, 1]);
  const hit = toScreen([SNELL_HIT[0], SNELL_HIT[1], 0]);
  const pin = toScreen([SNELL_FROM[0], SNELL_FROM[1], 0]);
  const pout = toScreen([tr.points[2][0], tr.points[2][1], 0]);
  const a1 = Math.atan2(pin.y - hit.y, pin.x - hit.x); // hacia atrás, arriba-izquierda
  const a2 = Math.atan2(pout.y - hit.y, pout.x - hit.x);
  const r = 110;
  const arc = (from: number, to: number) => {
    const x1 = hit.x + r * Math.cos(from);
    const y1 = hit.y + r * Math.sin(from);
    const x2 = hit.x + r * Math.cos(to);
    const y2 = hit.y + r * Math.sin(to);
    return `M${x1},${y1} A${r},${r} 0 0 ${to > from ? 1 : 0} ${x2},${y2}`;
  };
  const show = ease(frame, [td, td + 8]);
  const hl = ease(frame, [ti - 4, ti + 6]);
  return (
    <>
    <Camera focusY={900} keys={[{ f: 0, zoom: 1 }, { f: td, zoom: 1.3, x: hit.x, y: hit.y }, { f: ts, zoom: 1, x: 540, y: 1000 }, { f: ti, zoom: 1.2, x: hit.x, y: hit.y + 80 }]}>
      <Stage3D camZ={DIAG.camZ}>
        <BenchBackdrop z={-5} />
        <group scale={DIAG.scale} position={DIAG.pos}>
          <GlassBlock x={-0.6} width={1.6} height={2.6} cutaway />
          <LightBeams3D elements={els} rays={[{ from: SNELL_FROM, to: SNELL_HIT }]} xEnd={3} progress={progress} width={0.02} />
        </group>
      </Stage3D>
      <svg width={1080} height={1920} style={{ ...svgFull, opacity: show }}>
        <line x1={hit.x - 220} y1={hit.y} x2={hit.x + 220} y2={hit.y} stroke={alpha(t.fg, 0.6)} strokeWidth={3} strokeDasharray="10 10" />
        <path d={arc(Math.PI, a1)} fill="none" stroke={t.accent3} strokeWidth={5} />
        <path d={arc(0, a2)} fill="none" stroke={t.accent} strokeWidth={5 + 4 * hl} style={{ filter: hl > 0 ? `drop-shadow(0 0 12px ${t.accent})` : undefined }} />
        <text x={hit.x - r - 70} y={hit.y - 40} fill={t.accent3} fontFamily={fonts.mono} fontSize={40}>θ₁</text>
        <text x={hit.x + r + 20} y={hit.y + 50} fill={t.accent} fontFamily={fonts.mono} fontSize={40}>θ₂</text>
      </svg>
      <Sfx name="click" at={td} volume={0.3} />
    </Camera>
    <Formula y={1330} at={ts}>
      <span style={{ color: t.accent3 }}>n₁</span>·sen θ₁ = <span style={{ color: t.accent }}>n₂</span>·sen θ₂
    </Formula>
    <MonoLabel x={540} y={1440} text="ley de Snell" at={ts + 6} align="center" size={26} color={t.muted} />
    </>
  );
};

// ─── convexa: rayos paralelos convergen en el foco
export const Convexa: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tl = w("lente");
  const tj = w("juntan");
  const tf = w("foco");
  const fx = useMemo(() => paraxialFocus(LENS_SINGLET), []);
  const F = toScreen([fx, 0, 0]);
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1 }, { f: w("dobla"), zoom: 1.2, x: 430, y: 960 }, { f: w("distinto"), zoom: 1.1, x: 520, y: 960 }, { f: tj, zoom: 1.35, x: F.x, y: F.y }, { f: tf + 8, zoom: 1, x: 540, y: 1000 }]}>
      <Stage3D camZ={DIAG.camZ}>
        <BenchBackdrop z={-5} />
        <group scale={DIAG.scale} position={DIAG.pos}>
          <GlassLens {...LENS_SINGLET[0]} cutaway outline={0.8} />
          <LightBeams3D elements={LENS_SINGLET} rays={parallelRays(7, 0.4, -2.4)} xEnd={2.6} progress={ease(frame, [tl - 4, tj])} stagger={0.25} focusGlow={ease(frame, [tj, tj + 8])} />
        </group>
      </Stage3D>
      <Ripple x={F.x} y={F.y} at={tj} color={t.accent3} size={160} />
      <MonoLabel x={F.x} y={F.y + 90} text="F" sub="foco" at={tf} align="center" size={44} color={t.accent3} />
      <Formula y={1390} at={tf} size={40}>
        lente convexa → <span style={{ color: t.accent3 }}>converge</span>
      </Formula>
    </Camera>
  );
};

// ─── invertida: la punta de la flecha cae abajo y la base arriba
const OBJ = { x: -2.3, y0: -0.05, y1: 0.75 };
const AIM = [0.25, 0.08, -0.08, -0.25];
export const Invertida: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tA = w("arriba");
  const tB = w("abajo", 1);
  const tI = w("invertida");
  const sx = useMemo(() => imageX(LENS_STRONG, [OBJ.x, OBJ.y1]), []);
  const c = LENS_STRONG[0].x + LENS_STRONG[0].tc / 2;
  const tipRays = AIM.map((y) => ({ from: [OBJ.x, OBJ.y1] as [number, number], to: [c, y] as [number, number], color: "#ffb45a" }));
  const baseRays = AIM.map((y) => ({ from: [OBJ.x, OBJ.y0] as [number, number], to: [c, y] as [number, number], color: "#7fc8ff" }));
  const sens = toScreen([sx, -1.05, 0], DIAG.camZ, wideGroup);
  // y de la imagen de la punta y de la base (final de rayos trazados hasta el sensor)
  const endY = (from: [number, number]) => {
    const r = traceRay(from, [c - from[0], 0.08 - from[1]], LENS_STRONG, 587.6, { xEnd: sx });
    return r.points[r.points.length - 1][1];
  };
  const tipY = endY([OBJ.x, OBJ.y1]);
  const baseY = endY([OBJ.x, OBJ.y0]);
  const img = ease(frame, [tI - 4, tI + 8]);
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1 }, { f: tA, zoom: 1.15, x: 420, y: 930 }, { f: tB, zoom: 1.15, x: 640, y: 960 }, { f: tI, zoom: 1.35, x: sens.x - 80, y: 950 }]}>
      <Stage3D camZ={DIAG.camZ}>
        <BenchBackdrop z={-5} />
        <group scale={WIDE.scale} position={WIDE.pos}>
          <Arrow3D x={OBJ.x} y0={OBJ.y0} y1={OBJ.y1} />
          <GlassLens {...LENS_STRONG[0]} cutaway outline={0.8} />
          <LightBeams3D elements={LENS_STRONG} rays={tipRays} xEnd={sx} progress={ease(frame, [tA - 6, tA + 24])} width={0.014} />
          <LightBeams3D elements={LENS_STRONG} rays={baseRays} xEnd={sx} progress={ease(frame, [tB - 6, tB + 24])} width={0.014} />
          <SensorPlane x={sx} turn={0} image="none" height={2} glow={0.4} />
        </group>
      </Stage3D>
      {img > 0 && (() => {
        const pb = toScreen([sx - 0.12, baseY, 0], DIAG.camZ, wideGroup);
        const pt = toScreen([sx - 0.12, tipY, 0], DIAG.camZ, wideGroup);
        const yTip = pb.y + (pt.y - pb.y) * img;
        return (
          <svg width={1080} height={1920} style={svgFull}>
            <line x1={pb.x} y1={pb.y} x2={pb.x} y2={yTip + 20} stroke="#ff7a3d" strokeWidth={9} strokeLinecap="round" style={{ filter: "drop-shadow(0 0 12px #ff7a3d)" }} />
            <polygon points={`${pb.x - 18},${yTip - 4} ${pb.x + 18},${yTip - 4} ${pb.x},${yTip + 26}`} fill="#ff7a3d" style={{ filter: "drop-shadow(0 0 12px #ff7a3d)" }} />
          </svg>
        );
      })()}
      <MonoLabel x={sens.x} y={sens.y + 70} text="sensor" at={tI} align="center" size={28} dot={t.accent} />
      <Flash at={tI} strength={0.15} color={t.accent3} />
      <Sfx name="pop" at={tI} volume={0.3} />
    </Camera>
  );
};

// ─── enfoque: el lente se desliza hasta que la imagen cae en el sensor
const FOCUS_OBJ: [number, number] = [-2.3, 0.45];
const SENSOR_X = 2.35;
const lensImageAt = (dx: number) => imageX(shift(LENS_STRONG, dx), FOCUS_OBJ);
export const Enfoque: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const te = w("enfocar");
  const tm = w("mueve");
  const ts = w("sensor");
  // posición exacta de enfoque (bisección sobre dx): imagen justo en el sensor
  const dxFocus = useMemo(() => {
    let lo = -1.2;
    let hi = 1.2;
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      if (lensImageAt(mid) > SENSOR_X) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }, []);
  const dx = ease(frame, [tm, ts], [-0.9, dxFocus]);
  const els = shift(LENS_STRONG, dx);
  const ix = lensImageAt(dx);
  const blur = Math.min(1, Math.abs(ix - SENSOR_X) * 0.9);
  const c = els[0].x + els[0].tc / 2;
  const rays = AIM.map((y) => ({ from: FOCUS_OBJ, to: [c, y] as [number, number], color: "#ffb45a" }));
  const pObj = toScreen([FOCUS_OBJ[0], -1.2, 0], DIAG.camZ, wideGroup);
  const pLens = toScreen([c, -1.2, 0], DIAG.camZ, wideGroup);
  const pSen = toScreen([SENSOR_X, -1.2, 0], DIAG.camZ, wideGroup);
  const dimO = ease(frame, [te + 8, te + 18]);
  return (
    <>
      <Stage3D camZ={DIAG.camZ}>
        <BenchBackdrop z={-5} />
        <group scale={WIDE.scale} position={WIDE.pos}>
          <Arrow3D x={FOCUS_OBJ[0]} y0={-0.1} y1={FOCUS_OBJ[1] + 0.05} glow={0.6} />
          <OpticRail from={-2.6} to={2.6} carriageX={c} y={-1.3} glow={ease(frame, [tm, tm + 8]) * 0.5} />
          <GlassLens {...els[0]} cutaway outline={0.8} />
          <LightBeams3D elements={els} rays={rays} xEnd={SENSOR_X} width={0.014} />
          <SensorPlane x={SENSOR_X} turn={0} blur={blur} flip={1} imageScale={0.3} height={2} glow={ease(frame, [ts, ts + 8]) * 0.6} />
        </group>
      </Stage3D>
      <svg width={1080} height={1920} style={{ ...svgFull, opacity: dimO }}>
        {[
          { a: pObj, b: pLens, l: "o", c: t.accent3 },
          { a: pLens, b: pSen, l: "i", c: t.accent },
        ].map((s, k) => (
          <g key={k}>
            <line x1={s.a.x} y1={s.a.y + 40} x2={s.b.x} y2={s.b.y + 40} stroke={s.c} strokeWidth={3} />
            <line x1={s.a.x} y1={s.a.y + 28} x2={s.a.x} y2={s.a.y + 52} stroke={s.c} strokeWidth={3} />
            <line x1={s.b.x} y1={s.b.y + 28} x2={s.b.x} y2={s.b.y + 52} stroke={s.c} strokeWidth={3} />
            <text x={(s.a.x + s.b.x) / 2} y={s.a.y + 90} fill={s.c} fontFamily={fonts.mono} fontSize={38} textAnchor="middle">{s.l}</text>
          </g>
        ))}
      </svg>
      <Formula y={1420} at={te + 6}>
        1/f = 1/<span style={{ color: t.accent3 }}>o</span> + 1/<span style={{ color: t.accent }}>i</span>
      </Formula>
      <Sfx name="success" at={ts} volume={0.25} />
    </>
  );
};

// ─── apertura: diafragma de 7 hojas; f/2 deja entrar 4 veces más luz que f/4
const PX_PER_UNIT_8 = 1920 / (2 * 8 * Math.tan((15 * Math.PI) / 180));
export const Apertura: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tc = w("cierra");
  const t2 = w("con");
  const t4 = w("con", 1);
  const tq = w("cuatro");
  const R = 0.85;
  const fN = frame < t2 - 6 ? 2.8 + (8 - 2.8) * ease(frame, [tc - 4, tc + 10]) : 8 + (2 - 8) * ease(frame, [t2 - 6, t2 + 6]);
  const r2 = irisRadius({ fNumber: 2, radius: R }) * PX_PER_UNIT_8 * 0.55;
  const r4 = irisRadius({ fNumber: 4, radius: R }) * PX_PER_UNIT_8 * 0.55;
  const split = ease(frame, [tq - 2, tq + 10]);
  const c2 = { x: 320, y: 1300 };
  const c4 = { x: 770, y: 1300 };
  return (
    <>
      <Stage3D camZ={8}>
        <BenchBackdrop z={-5} />
        <ApertureIris fNumber={fN} radius={R} blades={7} light={1} markings position={[0, 0.38, 0]} />
      </Stage3D>
      <MonoLabel x={540} y={1110} text={`f/${fN.toFixed(1)}`} at={0} align="center" size={34} color={t.accent3} />
      <svg width={1080} height={1920} style={svgFull}>
        <g opacity={ease(frame, [t2, t2 + 8])}>
          <circle cx={c2.x} cy={c2.y} r={r2} fill={alpha("#fff2d6", 0.85 * (1 - 0.6 * split))} />
          {split > 0 &&
            [
              [-1, -1],
              [1, -1],
              [-1, 1],
              [1, 1],
            ].map(([sx, sy], k) => {
              const p = ease(frame, [tq + k * 3, tq + k * 3 + 8]);
              const off = r4 * 0.98;
              return <circle key={k} cx={c2.x + sx * off} cy={c2.y + sy * off} r={r4 * p} fill="none" stroke={t.accent3} strokeWidth={4} />;
            })}
          <text x={c2.x} y={c2.y + r2 + 50} fill={t.fg} fontFamily={fonts.mono} fontSize={34} textAnchor="middle">f/2</text>
        </g>
        <g opacity={ease(frame, [t4, t4 + 8])}>
          <circle cx={c4.x} cy={c4.y} r={r4} fill={alpha("#fff2d6", 0.85)} />
          <text x={c4.x} y={c2.y + r2 + 50} fill={t.fg} fontFamily={fonts.mono} fontSize={34} textAnchor="middle">f/4</text>
        </g>
      </svg>
      <Formula y={1500} at={tq + 8} size={44}>
        luz ∝ 1/N²
      </Formula>
      <Sfx name="ding" at={tq} volume={0.3} />
    </>
  );
};

// ─── bokeh: abrir el diafragma desenfoca el fondo en discos de 7 lados
export const Bokeh: React.FC = () => {
  const { frame, fps, w } = useScene();
  const t = useTheme();
  const ta = w("abierto");
  const td = w("desenfoca");
  const tb = w("bokeh");
  const ap = ease(frame, [ta - 8, td + 15]);
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1.15 }, { f: w("lejos"), zoom: 1, x: 540, y: 900 }, { f: td, zoom: 1.25, x: 540, y: 960 }, { f: tb, zoom: 1, x: 540, y: 900 }]}>
      <Stage3D camZ={8}>
        <BokehField camZ={8} focusZ={0} aperture={ap} blades={7} cocScale={0.065} count={45} intensity={0.75} t={frame / fps} />
        <Arrow3D x={0} y0={-0.6} y1={0.6} />
        <ApertureIris fNumber={8 - 6.6 * ap} radius={0.3} blades={7} light={0.8} position={[0.72, 0.78, 0.5]} />
      </Stage3D>
      <Flash at={td} strength={0.12} color="#ffe9b0" />
      <MonoLabel x={540} y={1340} text="bokeh" at={tb} align="center" size={48} dot={t.accent3} />
      <MonoLabel x={540} y={1420} text="fondo fuera de foco · diafragma abierto" typeSpeed={3} at={w("ese")} align="center" size={22} color={t.muted} />
    </Camera>
  );
};

// ─── colores: dispersión cromática (azul enfoca antes que rojo)
export const Colores: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const ts = w("separa");
  const tc = w("colores");
  const ta = w("azul");
  const tm = w("mas");
  const tr = w("rojo");
  const tp = w("prisma");
  const fB = useMemo(() => paraxialFocus(LENS_SINGLET, 450, 8), []);
  const fR = useMemo(() => paraxialFocus(LENS_SINGLET, 650, 8), []);
  const pB = toScreen([fB, 0, 0]);
  const pR = toScreen([fR, 0, 0]);
  return (
    <Camera focusY={900} keys={[{ f: 0, zoom: 1 }, { f: ts, zoom: 1.15, x: 460, y: 960 }, { f: ta, zoom: 1.4, x: (pB.x + pR.x) / 2, y: pB.y }, { f: tr, zoom: 1.25, x: pR.x, y: pR.y }, { f: tp, zoom: 1, x: 540, y: 1050 }]}>
      <Stage3D camZ={DIAG.camZ}>
        <BenchBackdrop z={-5} />
        <group scale={DIAG.scale} position={DIAG.pos}>
          <GlassLens {...LENS_SINGLET[0]} cutaway dispersion={1} outline={0.8} />
          <LightBeams3D elements={LENS_SINGLET} rays={parallelRays(5, 0.4, -2.4)} xEnd={2.7} boost={8} spectrum={ease(frame, [ts, tc + 6])} focusGlow={ease(frame, [ta, ta + 8])} width={0.012} />
        </group>
      </Stage3D>
      <MonoLabel x={pB.x - 20} y={pB.y - 120} text="azul" at={ta} align="center" size={30 + 8 * ease(frame, [tm, tm + 6])} color="#5aa0ff" />
      <MonoLabel x={pR.x + 40} y={pR.y + 190} text="rojo" at={tr - 4} align="center" size={30} color="#ff5a4a" />
      <svg width={1080} height={1920} style={{ ...svgFull, opacity: ease(frame, [tp - 4, tp + 8]) }}>
        <polygon points="540,1310 470,1430 610,1430" fill="none" stroke={t.fg} strokeWidth={4} />
        {["#ff5a4a", "#ffb13b", "#ffe14d", "#5ad16b", "#5aa0ff", "#9a6bff"].map((c, k) => (
          <line key={k} x1={575} y1={1370} x2={700} y2={1350 + k * 14} stroke={c} strokeWidth={4} />
        ))}
        <line x1={380} y1={1380} x2={505} y2={1370} stroke={t.fg} strokeWidth={4} />
      </svg>
      <MonoLabel x={540} y={1490} text="dispersión ×8 para que se vea" at={ts + 10} align="center" size={24} color={t.muted} />
    </Camera>
  );
};

// ─── elementos: objetivo de varios vidrios; el doblete acromático junta los colores
const FRONT_MENISCUS: OpticElement = { x: -0.95, tc: 0.14, R1: 1.6, R2: 3.2, aperture: 0.58, glass: "crown" };
export const Elementos: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const tv = w("varios");
  const tg = w("vidrios");
  const tc = w("corrigen");
  const to = w("otros");
  const phaseB = frame >= tc;
  const ex = ease(frame, [tv - 4, tv + 14]);
  const OBJ_ROT: V3 = [0.15, -0.75, 0];
  const objGroup = { scale: 0.68, position: [0.15, 0, 0] as V3, rotation: OBJ_ROT };
  const lbl = (x: number) => toScreen([x, 0.7, 0], 8, objGroup);
  const fA = useMemo(() => paraxialFocus(LENS_ACHROMAT), []);
  const pF = toScreen([fA, 0, 0]);
  return (
    <>
      {!phaseB ? (
        <Stage3D camZ={8}>
          <BenchBackdrop z={-5} />
          <group scale={objGroup.scale} position={objGroup.position} rotation={OBJ_ROT}>
            <LensObjective elements={[FRONT_MENISCUS, ...LENS_ACHROMAT]} explode={ex} gap={0.7} barrel={1 - 0.85 * ex} />
          </group>
        </Stage3D>
      ) : (
        <Stage3D camZ={DIAG.camZ}>
          <BenchBackdrop z={-5} />
          <group scale={DIAG.scale} position={DIAG.pos}>
            <LensObjective elements={LENS_ACHROMAT} cutaway barrel={0} />
            <LightBeams3D elements={LENS_ACHROMAT} rays={parallelRays(5, 0.5, -2.4)} xEnd={2.7} boost={8} spectrum={1} progress={ease(frame, [tc, to])} focusGlow={ease(frame, [to - 4, to + 6])} width={0.012} />
          </group>
        </Stage3D>
      )}
      {!phaseB && (
        <>
          <MonoLabel x={lbl(-1.58).x} y={lbl(-1.58).y - 40} text="crown" at={tg} align="center" size={26} dot={t.accent} />
          <MonoLabel x={lbl(0.0).x} y={lbl(0.0).y - 40} text="crown" at={tg + 4} align="center" size={26} dot={t.accent} />
          <MonoLabel x={lbl(1.12).x} y={lbl(1.12).y - 40} text="flint" at={tg + 8} align="center" size={26} dot={t.accent2} />
        </>
      )}
      {phaseB && <Flash at={tc} strength={0.2} color="#ffffff" />}
      {phaseB && <Verdict x={pF.x} y={pF.y - 200} at={to} kind="yes" size={110} />}
      {phaseB && <MonoLabel x={540} y={1400} text="doblete acromático: un solo foco" typeSpeed={3} at={tc + 15} align="center" size={26} color={t.fg} />}
    </>
  );
};
