import React from "react";
import {
  AbsoluteFill,
  alpha,
  Burst,
  Callout,
  Camera,
  Counter,
  ease,
  Finger,
  Flash,
  FlowPath,
  Glow,
  IsoScene,
  KineticText,
  LayerStack,
  lin,
  Mascot,
  Phone,
  pop,
  pulse,
  Ripple,
  Shake,
  Sfx,
  Tag,
  useScene,
  useTheme,
  vanish,
  Verdict,
} from "../../kit";

// ------------------------------------------------------------------ piezas compartidas
const PHONE = { x: 540, y: 850 };
const TOUCH = { x: 560, y: 780 };

/** Pantalla de inicio falsa (íconos genéricos) para que el teléfono se lea como teléfono. */
const HomeScreen: React.FC = () => {
  const t = useTheme();
  const cols = [t.accent, t.accent2, t.accent3, t.good, "#8f7bff", "#ff9f43"];
  return (
    <AbsoluteFill style={{ padding: "90px 34px", display: "flex", flexWrap: "wrap", gap: 26, alignContent: "flex-start" }}>
      {Array.from({ length: 16 }).map((_, i) => (
        <div key={i} style={{ width: 66, height: 66, borderRadius: 18, background: cols[i % cols.length], opacity: 0.85 }} />
      ))}
    </AbsoluteFill>
  );
};

// Rejilla de sensores vista desde arriba (escenas rejilla, toque, escaneo, guantes)
const COLS = 8;
const ROWS = 8;
const GX = (i: number) => 190 + i * 100;
const GY = (j: number) => 330 + j * 100;
const GTOUCH = { x: 545, y: 690 };
const dist = (i: number, j: number) => Math.hypot(GX(i) - GTOUCH.x, GY(j) - GTOUCH.y);

const SensorGrid: React.FC<{
  colsAt: number;
  rowsAt: number;
  nodesAt: number;
  charge: (i: number, j: number) => number; // 0..1 (brillo del nodo)
  heat?: (i: number, j: number) => number; // 0..1 mapa de calor del hueco
}> = ({ colsAt, rowsAt, nodesAt, charge, heat }) => {
  const { frame, fps } = useScene();
  const t = useTheme();
  return (
    <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
      {Array.from({ length: COLS }).map((_, i) => {
        const p = ease(frame, [colsAt + i * 2, colsAt + i * 2 + 14]);
        return <line key={`c${i}`} x1={GX(i)} y1={GY(0) - 60} x2={GX(i)} y2={GY(0) - 60 + (GY(ROWS - 1) - GY(0) + 120) * p} stroke={t.accent} strokeWidth={10} strokeOpacity={0.55} strokeLinecap="round" />;
      })}
      {Array.from({ length: ROWS }).map((_, j) => {
        const p = ease(frame, [rowsAt + j * 2, rowsAt + j * 2 + 14]);
        return <line key={`r${j}`} x1={GX(0) - 60} y1={GY(j)} x2={GX(0) - 60 + (GX(COLS - 1) - GX(0) + 120) * p} y2={GY(j)} stroke={t.accent2} strokeWidth={10} strokeOpacity={0.45} strokeLinecap="round" />;
      })}
      {Array.from({ length: COLS * ROWS }).map((_, k) => {
        const i = k % COLS;
        const j = Math.floor(k / COLS);
        const appearAt = nodesAt + dist(i, j) / 28; // oleada desde el centro
        const p = pop(frame, fps, appearAt, { damping: 12 });
        if (p <= 0.001) return null;
        const c = charge(i, j);
        const h = heat ? heat(i, j) : 0;
        return (
          <g key={k} transform={`translate(${GX(i)} ${GY(j)}) scale(${p})`}>
            {h > 0.02 && <circle r={26 + 40 * h} fill={t.accent2} opacity={0.55 * h} />}
            <circle r={22} fill={alpha(t.accent3, 0.12 + 0.25 * c)} />
            {c < 0.5 && <circle r={20} fill="none" stroke={t.accent2} strokeWidth={4} opacity={1 - c * 2} />}
            <circle r={11} fill={t.accent3} opacity={0.2 + 0.8 * c} style={c > 0.5 ? { filter: `drop-shadow(0 0 ${10 * c}px ${t.accent3})` } : undefined} />
          </g>
        );
      })}
    </svg>
  );
};

// ------------------------------------------------------------------ 1. GANCHO
export const Hook: React.FC = () => {
  const { frame, w, wAfter } = useScene();
  const touch = w("dedo");
  const zap = w("electricidad");
  const second = w("siente", 1);
  return (
    <>
      <Camera keys={[{ f: 0, x: 540, y: 690, zoom: 1 }, { f: zap, x: TOUCH.x, y: TOUCH.y - 60, zoom: 1.45 }]}>
        <Glow x={TOUCH.x} y={TOUCH.y} r={380} intensity={0.25 + 0.5 * ease(frame, [touch, touch + 10])} />
        <Shake at={zap} amount={14}>
          <Phone x={PHONE.x} y={PHONE.y} scale={0.92}>
            <HomeScreen />
          </Phone>
          <Finger x={TOUCH.x} y={TOUCH.y} approach={ease(frame, [0, touch])} />
          <Ripple x={TOUCH.x} y={TOUCH.y} at={touch} />
          <Burst x={TOUCH.x} y={TOUCH.y} at={zap} spread={300} />
        </Shake>
      </Camera>
      <Flash at={zap} strength={0.35} />
      {/* Texto fijo a pantalla (fuera de la cámara). Dos golpes de texto, cada uno sincronizado con la voz. */}
      <div style={{ opacity: vanish(frame, second - 2, 4) }}>
        <KineticText text="Tu pantalla *no siente* tu dedo." y={300} size={108} />
      </div>
      {frame >= second - 2 && <KineticText text="Siente tu *electricidad.*" y={300} size={120} after={wAfter("siente", 1)}  />}
    </>
  );
};

// ------------------------------------------------------------------ 2. CAPAS
export const Capas: React.FC = () => {
  const { w } = useScene();
  const t = useTheme();
  const open = w("debajo");
  const grid = w("rejilla");
  return (
    <Camera
      keys={[
        { f: 0, x: 540, y: 700, zoom: 1.1 },
        { f: open + 6, x: 540, y: 700, zoom: 0.95 },
        { f: grid, x: 540, y: 680, zoom: 1.04 },
      ]}
    >
      <IsoScene ox={370} oy={600} scale={1.15}>
        <LayerStack
          explodeAt={open}
          focus={1}
          focusAt={grid}
          gap={150}
          w={380}
          d={260}
          labelX={330}
          layers={[
            { name: "Pantalla", sub: "la imagen", color: "#2a2f5a", h: 22, pattern: "pixels" },
            { name: "Sensor", sub: "electrodos", color: t.accent, h: 10, opacity: 0.9, pattern: "grid", patternColor: "#ffffff" },
            { name: "Vidrio", sub: "protege", color: "#9fdcff", h: 16, opacity: 0.45 },
          ]}
        />
      </IsoScene>
      <Sfx name="whoosh" at={open} volume={0.4} />
      <Sfx name="ding" at={grid} volume={0.25} />
    </Camera>
  );
};

// ------------------------------------------------------------------ 3. REJILLA
export const Rejilla: React.FC = () => {
  const { w, frame } = useScene();
  const t = useTheme();
  const lines = w("lineas");
  const cross = w("cruzan");
  const nodes = w("cada");
  const charged = w("carga");
  const capF = w("condensador");
  return (
    <>
    <Camera keys={[{ f: 0, zoom: 0.92, x: 540, y: 690 }, { f: capF, zoom: 1.45, x: GX(5), y: GY(2) }, { f: charged + 4, zoom: 1, x: 540, y: 690 }]}>
      <SensorGrid
        colsAt={Math.max(0, lines - 4)}
        rowsAt={cross}
        nodesAt={nodes}
        charge={(i, j) => ease(frame, [charged + dist(i, j) / 30, charged + dist(i, j) / 30 + 10]) * (0.85 + 0.15 * pulse(frame, 24, i * 5 + j * 3))}
      />
      <Callout x={GX(5)} y={GY(2)} lx={GX(5) + 70} ly={GY(2) - 120} label="condensador" sub="guarda carga" at={capF} color={t.accent3} size={46} />
    </Camera>
    <Tag x={540} y={250} text="cientos de cruces" at={w("cientos")} color={t.accent2} />
    </>
  );
};

// ------------------------------------------------------------------ 4. TOQUE
export const Toque: React.FC = () => {
  const { w, frame } = useScene();
  const t = useTheme();
  const near = w("acercar");
  const steal = w("roba");
  const drop = (i: number, j: number) => Math.exp(-Math.pow(dist(i, j) / 150, 2)) * ease(frame, [steal, steal + 14]);
  // nodos más cercanos al dedo: de ellos sale la carga
  const closest = Array.from({ length: COLS * ROWS }, (_, k) => ({ i: k % COLS, j: Math.floor(k / COLS) }))
    .sort((a, b) => dist(a.i, a.j) - dist(b.i, b.j))
    .slice(0, 6);
  return (
    <>
    <Camera keys={[{ f: 0, zoom: 1, x: 540, y: 690 }, { f: steal, zoom: 1.22, x: GTOUCH.x, y: GTOUCH.y + 40 }]}>
      <SensorGrid colsAt={-100} rowsAt={-100} nodesAt={-100} charge={(i, j) => 1 - 0.9 * drop(i, j)} />
      <Finger x={GTOUCH.x} y={GTOUCH.y} approach={ease(frame, [Math.max(0, near - 18), near + 8])} scale={0.85} />
      {closest.map((n, k) => (
        <FlowPath
          key={k}
          d={`M ${GX(n.i)} ${GY(n.j)} Q ${(GX(n.i) + GTOUCH.x) / 2} ${(GY(n.j) + GTOUCH.y) / 2 - 60} ${GTOUCH.x} ${GTOUCH.y - 20}`}
          at={steal}
          color={t.accent3}
          width={5}
          particles={5}
          speed={1.3}
          particleSize={9}
          dashed
        />
      ))}
      <Ripple x={GTOUCH.x} y={GTOUCH.y} at={near + 8} />
      <Sfx name="riser" at={steal - 6} volume={0.25} />
      <Callout x={GTOUCH.x + 30} y={GTOUCH.y - 50} lx={GTOUCH.x + 150} ly={GTOUCH.y - 250} label="carga ↓" at={steal + 10} color={t.accent3} />
    </Camera>
    <Tag x={540} y={250} text="⚡ tu cuerpo conduce" at={w("conduce")} color={t.accent} />
    </>
  );
};

// ------------------------------------------------------------------ 5. ESCANEO
export const Escaneo: React.FC = () => {
  const { w, frame, fps } = useScene();
  const t = useTheme();
  const scan = w("revisa");
  const hz = w("cien");
  const calc = w("calcula");
  const center = w("centro");
  const drop = (i: number, j: number) => Math.exp(-Math.pow(dist(i, j) / 150, 2));
  const rowSweep = frame >= scan ? ((frame - scan) / 2.2) % ROWS : -1; // barrido rápido fila por fila
  const lock = pop(frame, fps, center, { damping: 14 });
  const cross = ease(frame, [calc, center]);
  const cx = 300 + (GTOUCH.x - 300) * cross;
  const cy = 420 + (GTOUCH.y - 420) * cross;
  const counterOut = vanish(frame, calc - 4, 8);
  return (
    <>
      <Camera keys={[{ f: 0, zoom: 1.35, x: GTOUCH.x, y: GTOUCH.y + 60 }, { f: scan + 8, zoom: 0.8, x: 540, y: 560 }, { f: calc, zoom: 1.0, x: 540, y: 700 }]}>
        <SensorGrid
          colsAt={-100}
          rowsAt={-100}
          nodesAt={-100}
          charge={(i, j) => 1 - 0.9 * drop(i, j)}
          heat={(i, j) => drop(i, j) * ease(frame, [calc, calc + 12])}
        />
        <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
          {rowSweep >= 0 && frame < calc && (
            <rect x={GX(0) - 70} y={GY(Math.floor(rowSweep)) - 30} width={GX(COLS - 1) - GX(0) + 140} height={60} rx={30} fill={alpha(t.accent, 0.22)} stroke={t.accent} strokeWidth={3} />
          )}
          {frame >= calc && (
            <g transform={`translate(${cx} ${cy}) scale(${1 + 0.5 * (1 - lock)}) rotate(${(1 - lock) * 90})`} opacity={ease(frame, [calc, calc + 6])}>
              <circle r={70} fill="none" stroke={t.fg} strokeWidth={6} />
              <line x1={-110} x2={-40} stroke={t.fg} strokeWidth={6} />
              <line x1={40} x2={110} stroke={t.fg} strokeWidth={6} />
              <line y1={-110} y2={-40} stroke={t.fg} strokeWidth={6} />
              <line y1={40} y2={110} stroke={t.fg} strokeWidth={6} />
              <circle r={10} fill={t.accent2} />
            </g>
          )}
        </svg>
        {frame >= center && <Tag x={GTOUCH.x} y={GTOUCH.y + 170} text={`X ${Math.round(lin(frame, [center, center + 15], [0, 512]))} · Y ${Math.round(lin(frame, [center, center + 15], [0, 1188]))}`} at={center} color={t.fg} size={36} />}
      </Camera>
      {frame >= scan && (
        <div style={{ opacity: counterOut }}>
          <Counter x={540} y={330} to={100} prefix="+" at={hz} len={18} label="veces por segundo" size={150} />
        </div>
      )}
      {frame >= scan && frame < calc && (
        <>
          <Sfx name="tick" at={scan} volume={0.2} />
          <Sfx name="tick" at={scan + 4} volume={0.2} />
          <Sfx name="tick" at={scan + 8} volume={0.2} />
        </>
      )}
      <Sfx name="click" at={center} volume={0.5} />
    </>
  );
};

// ------------------------------------------------------------------ 6. GUANTES
export const Guantes: React.FC = () => {
  const { w, frame } = useScene();
  const t = useTheme();
  const glove = w("guantes");
  const contact = glove + 10;
  const cloth = w("tela");
  const nada = w("nota");
  return (
    <>
      <Shake at={nada} amount={16}>
        <Camera
          keys={[
            { f: 0, zoom: 0.95, x: 540, y: 690 },
            { f: contact, zoom: 1.25, x: GTOUCH.x, y: GTOUCH.y + 40 },
            { f: cloth, zoom: 1.5, x: GTOUCH.x, y: GTOUCH.y + 120 },
            { f: nada, zoom: 1.0, x: 540, y: 700 },
          ]}
        >
          <SensorGrid colsAt={-100} rowsAt={-100} nodesAt={-100} charge={(i, j) => 0.9 + 0.1 * pulse(frame, 20, i * 3 + j * 7)} />
          <Finger x={GTOUCH.x} y={GTOUCH.y} approach={ease(frame, [Math.max(0, glove - 16), contact])} glove scale={0.9} />
          <Ripple x={GTOUCH.x} y={GTOUCH.y} at={contact} color={t.muted} rings={2} />
        </Camera>
      </Shake>
      <Tag x={540} y={250} text="🧤 la tela no conduce" at={cloth} color={t.muted} />
      <Verdict x={780} y={440} at={nada} kind="no" size={240} />
    </>
  );
};

// ------------------------------------------------------------------ 7. LOOP (vuelve al encuadre exacto del gancho)
export const Loop: React.FC = () => {
  const { frame, dur, w } = useScene();
  const t = useTheme();
  const out = dur - 14; // todo lo que no está en el frame 0 del gancho sale antes del final
  return (
    <>
      <Camera keys={[{ f: 0, x: 540, y: 690, zoom: 1.18 }, { f: dur - 6, x: 540, y: 690, zoom: 1 }]} drift={0}>
        <Glow x={TOUCH.x} y={TOUCH.y} r={380} intensity={0.25} />
        <Phone x={PHONE.x} y={PHONE.y} scale={0.92}>
          <HomeScreen />
        </Phone>
      </Camera>
      {frame < out + 10 && (
        <div style={{ opacity: vanish(frame, out, 8) }}>
          <Mascot x={190} y={1060} scale={0.68} mood="happy" enterAt={2} point="right" />
          <Tag x={540} y={300} text="recuerda 👇" at={w("recuerda")} color={t.accent3} />
        </div>
      )}
    </>
  );
};
