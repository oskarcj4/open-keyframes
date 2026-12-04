import React from "react";
import {
  alpha,
  Burst,
  Camera,
  ease,
  Exploded3D,
  Finger,
  Flash,
  FlowPath,
  Gauge,
  LightRays,
  lin,
  MonoLabel,
  Phone,
  pop,
  pulse,
  Ripple,
  Sfx,
  Shake,
  Terminal,
  useScene,
  useTheme,
  vanish,
  Verdict,
  Window,
} from "../../kit";

/**
 * Estilo STUDIO: casi negro, subtítulos arriba (los pone <Reel>), objetos con volumen,
 * etiquetas técnicas monoespaciadas, ventanas tipo macOS y un solo color de acento.
 * Layout: subtítulos en y≈330 → el protagonista vive entre y=520 y y=1480.
 */

const PHONE = { x: 540, y: 1000 };
const TOUCH = { x: 560, y: 930 };

const Wallpaper: React.FC = () => {
  const t = useTheme();
  return (
    <div style={{ position: "absolute", inset: 0, background: `radial-gradient(120% 70% at 30% 20%, ${alpha(t.accent, 0.55)}, transparent 60%), radial-gradient(90% 60% at 80% 90%, ${alpha(t.accent2, 0.35)}, transparent 60%), #050507` }}>
      <div style={{ position: "absolute", top: 120, width: "100%", textAlign: "center", fontFamily: "Inter", fontWeight: 300, fontSize: 120, color: "rgba(255,255,255,.92)", letterSpacing: -4 }}>9:41</div>
    </div>
  );
};

// ---------------------------------------------------------------- rejilla dentro de una ventana
const WIN = { x: 540, y: 900, w: 900, h: 860 };
const COLS = 8;
const ROWS = 7;
const GX = (i: number) => WIN.x - 330 + i * (660 / (COLS - 1));
const GY = (j: number) => WIN.y - 260 + 30 + j * (600 / (ROWS - 1));
const GT = { x: GX(3.6), y: GY(3.2) };
const dist = (i: number, j: number) => Math.hypot(GX(i) - GT.x, GY(j) - GT.y);

const SensorPanel: React.FC<{
  linesAt?: number;
  nodesAt?: number;
  charge: (i: number, j: number) => number;
  heat?: (i: number, j: number) => number;
  scanRow?: number | null;
  title?: string;
  winAt?: number;
}> = ({ linesAt = -100, nodesAt = -100, charge, heat, scanRow = null, title = "sensor táctil — vista superior", winAt = -100 }) => {
  const { frame, fps } = useScene();
  const t = useTheme();
  return (
    <>
      <Window x={WIN.x} y={WIN.y} w={WIN.w} h={WIN.h} title={title} at={winAt} />
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {scanRow !== null && (
          <rect x={GX(0) - 50} y={GY(scanRow) - 26} width={GX(COLS - 1) - GX(0) + 100} height={52} rx={26} fill={alpha(t.accent, 0.18)} stroke={alpha(t.accent, 0.8)} strokeWidth={2} />
        )}
        {Array.from({ length: COLS }).map((_, i) => {
          const p = ease(frame, [linesAt + i * 2, linesAt + i * 2 + 14]);
          return <line key={`c${i}`} x1={GX(i)} y1={GY(0) - 40} x2={GX(i)} y2={GY(0) - 40 + (GY(ROWS - 1) - GY(0) + 80) * p} stroke={t.accent} strokeWidth={3} strokeOpacity={0.7} />;
        })}
        {Array.from({ length: ROWS }).map((_, j) => {
          const p = ease(frame, [linesAt + 8 + j * 2, linesAt + 8 + j * 2 + 14]);
          return <line key={`r${j}`} x1={GX(0) - 40} y1={GY(j)} x2={GX(0) - 40 + (GX(COLS - 1) - GX(0) + 80) * p} y2={GY(j)} stroke={t.fg} strokeWidth={2} strokeOpacity={0.35} />;
        })}
        {Array.from({ length: COLS * ROWS }).map((_, k) => {
          const i = k % COLS;
          const j = Math.floor(k / COLS);
          const p = pop(frame, fps, nodesAt + dist(i, j) / 26, { damping: 14 });
          if (p < 0.01) return null;
          const c = charge(i, j);
          const h = heat ? heat(i, j) : 0;
          return (
            <g key={k} transform={`translate(${GX(i)} ${GY(j)}) scale(${p})`}>
              {h > 0.03 && <circle r={18 + 40 * h} fill={t.accent2} opacity={0.5 * h} />}
              <circle r={16} fill={alpha(t.accent, 0.12 + 0.3 * c)} />
              <circle r={7} fill={c > 0.5 ? t.fg : t.muted} opacity={0.35 + 0.65 * c} style={c > 0.6 ? { filter: `drop-shadow(0 0 ${8 * c}px ${t.accent})` } : undefined} />
              {c < 0.45 && <circle r={15} fill="none" stroke={t.accent2} strokeWidth={2.5} opacity={1 - c * 2} />}
            </g>
          );
        })}
      </svg>
    </>
  );
};

// ---------------------------------------------------------------- 1. GANCHO
export const Hook: React.FC = () => {
  const { frame, w } = useScene();
  const t = useTheme();
  const touch = w("dedo");
  const zap = w("electricidad");
  return (
    <>
      <LightRays x={TOUCH.x} y={TOUCH.y} at={zap} color={t.accent} />
      <Camera keys={[{ f: 0, x: 540, y: 980, zoom: 1 }, { f: zap, x: TOUCH.x, y: TOUCH.y + 20, zoom: 1.35 }]} focusY={980}>
        <Shake at={zap} amount={10}>
          <Phone x={PHONE.x} y={PHONE.y} scale={1.02} screenColor="#050507">
            <Wallpaper />
          </Phone>
          <Finger x={TOUCH.x} y={TOUCH.y} approach={ease(frame, [0, touch])} />
          <Ripple x={TOUCH.x} y={TOUCH.y} at={touch} color={t.fg} />
          <Burst x={TOUCH.x} y={TOUCH.y} at={zap} color={t.accent} spread={280} />
        </Shake>
      </Camera>
      <Flash at={zap} strength={0.25} />
    </>
  );
};

// ---------------------------------------------------------------- 2. CAPAS (3D real)
export const Capas: React.FC = () => {
  const { w, frame } = useScene();
  const t = useTheme();
  const open = w("debajo");
  const grid = w("rejilla");
  const z = ease(frame, [grid, grid + 20], [1, 1.12]);
  return (
    <>
      <Exploded3D
        explodeAt={open}
        explodeLen={26}
        focus={2}
        focusAt={grid}
        centerY={980}
        centerX={470}
        w={1.05}
        d={0.7}
        camZ={7.5}
        zoom={z}
        labelX={770}
        gap={0.48}
        parts={[
          { name: "placa", color: "#1f5c3c", h: 0.07, pattern: "chips", inset: 0.08, rough: 0.6 },
          { name: "pantalla", color: "#0d0f1c", h: 0.05, emissive: "#22197a", emissiveIntensity: 0.12, rough: 0.2 },
          { name: "sensor", color: "#7fd4ff", h: 0.02, opacity: 0.5, pattern: "grid", emissive: t.accent, emissiveIntensity: 0.15 },
          { name: "vidrio", color: "#d8ecff", h: 0.045, opacity: 0.22, rough: 0.04 },
        ]}
        labels={[
          { text: "placa", sub: "chip táctil", at: open + 16, dot: t.good },
          { text: "pantalla", sub: "OLED", at: open + 12, dot: "#8f7bff" },
          { text: "sensor", sub: "electrodos ITO", at: open + 8, dot: t.accent },
          { text: "vidrio", sub: "protección", at: open + 4, dot: t.fg },
        ]}
      />
      <Sfx name="whoosh" at={open} volume={0.4} />
      <Sfx name="ding" at={grid} volume={0.25} />
      <MonoLabel x={540} y={1500} text="transparente · casi invisible" at={w("invisible")} align="center" color={t.muted} size={28} />
    </>
  );
};

// ---------------------------------------------------------------- 3. REJILLA
export const Rejilla: React.FC = () => {
  const { w, frame } = useScene();
  const t = useTheme();
  const lines = w("lineas");
  const charged = w("carga");
  const capF = w("condensador");
  return (
    <>
      <Camera keys={[{ f: 0, zoom: 0.96, x: 540, y: 900 }, { f: capF, zoom: 1.22, x: GX(5), y: 810 }, { f: charged + 6, zoom: 1, x: 540, y: 900 }]} focusY={900}>
        <SensorPanel
          winAt={0}
          linesAt={Math.max(2, lines - 6)}
          nodesAt={w("cada")}
          charge={(i, j) => ease(frame, [charged + dist(i, j) / 28, charged + dist(i, j) / 28 + 10]) * (0.85 + 0.15 * pulse(frame, 24, i * 5 + j * 3))}
        />
      </Camera>
      <MonoLabel x={540} y={1440} text={`${ROWS} filas × ${COLS} columnas aquí · cientos en un teléfono real`} at={w("cientos")} align="center" size={26} color={t.muted} />
      {frame >= capF && (
        <div style={{ opacity: vanish(frame, charged + 4, 8) }}>
          <MonoLabel x={700} y={560} text="cruce = condensador" sub="C ≈ pocos pF" at={capF} dot={t.accent} size={32} />
        </div>
      )}
    </>
  );
};

// ---------------------------------------------------------------- 4. TOQUE
export const Toque: React.FC = () => {
  const { w, frame } = useScene();
  const t = useTheme();
  const near = w("acercar");
  const steal = w("roba");
  const drop = (i: number, j: number) => Math.exp(-Math.pow(dist(i, j) / 130, 2)) * ease(frame, [steal, steal + 14]);
  const closest = Array.from({ length: COLS * ROWS }, (_, k) => ({ i: k % COLS, j: Math.floor(k / COLS) }))
    .sort((a, b) => dist(a.i, a.j) - dist(b.i, b.j))
    .slice(0, 6);
  return (
    <>
      <Camera keys={[{ f: 0, zoom: 1, x: 540, y: 900 }, { f: steal, zoom: 1.15, x: GT.x, y: 830 }]} focusY={900}>
        <SensorPanel charge={(i, j) => 1 - 0.92 * drop(i, j)} />
        <Finger x={GT.x} y={GT.y} approach={ease(frame, [Math.max(0, near - 18), near + 8])} scale={0.8} />
        {closest.map((n, k) => (
          <FlowPath
            key={k}
            d={`M ${GX(n.i)} ${GY(n.j)} Q ${(GX(n.i) + GT.x) / 2} ${(GY(n.j) + GT.y) / 2 - 60} ${GT.x} ${GT.y - 20}`}
            at={steal}
            color={t.accent}
            width={3}
            particles={5}
            speed={1.3}
            particleSize={7}
            dashed
          />
        ))}
        <Ripple x={GT.x} y={GT.y} at={near + 8} color={t.fg} />
      </Camera>
      <MonoLabel x={110} y={1440} text="cuerpo humano → conductor" at={w("conduce")} dot={t.good} size={28} />
      <MonoLabel x={110} y={1490} text="carga ▼ en los cruces más cercanos" at={steal + 8} dot={t.accent2} size={28} color={t.accent2} />
      <Sfx name="riser" at={steal - 6} volume={0.22} />
    </>
  );
};

// ---------------------------------------------------------------- 5. ESCANEO
export const Escaneo: React.FC = () => {
  const { w, frame } = useScene();
  const t = useTheme();
  const scan = w("revisa");
  const hz = w("cien");
  const calc = w("calcula");
  const center = w("centro");
  const drop = (i: number, j: number) => Math.exp(-Math.pow(dist(i, j) / 130, 2));
  const row = frame >= scan && frame < calc ? Math.floor(((frame - scan) / 2.2) % ROWS) : null;
  const lock = ease(frame, [calc, center]);
  const cx = GX(0.5) + (GT.x - GX(0.5)) * lock;
  const cy = GY(0.5) + (GT.y - GY(0.5)) * lock;
  const gaugeOut = vanish(frame, calc - 2, 8);
  return (
    <>
      <Camera keys={[{ f: 0, zoom: 1.15, x: GT.x, y: 830 }, { f: scan + 6, zoom: 0.78, x: 540, y: 1010 }, { f: calc, zoom: 0.92, x: 540, y: 960 }]} focusY={900}>
        <SensorPanel charge={(i, j) => 1 - 0.92 * drop(i, j)} heat={(i, j) => drop(i, j) * ease(frame, [calc, calc + 12])} scanRow={row} title="controlador táctil — escaneando" />
        {frame >= calc && (
          <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
            <g transform={`translate(${cx} ${cy})`} opacity={ease(frame, [calc, calc + 6])}>
              <circle r={56} fill="none" stroke={t.fg} strokeWidth={3} />
              <line x1={-90} x2={-34} stroke={t.fg} strokeWidth={3} />
              <line x1={34} x2={90} stroke={t.fg} strokeWidth={3} />
              <line y1={-90} y2={-34} stroke={t.fg} strokeWidth={3} />
              <line y1={34} y2={90} stroke={t.fg} strokeWidth={3} />
              <circle r={7} fill={t.accent2} />
            </g>
          </svg>
        )}
      </Camera>
      {frame >= scan - 4 && (
        <div style={{ opacity: gaugeOut }}>
          <Gauge x={540} y={1360} r={175} value={lin(frame, [hz - 10, hz + 14], [0, 100])} max={120} decimals={0} label="ESCANEOS / SEG" at={scan - 4} />
        </div>
      )}
      {frame >= calc - 2 && (
        <Terminal
          x={540}
          y={1400}
          w={820}
          at={calc - 2}
          title="touch-controller"
          size={26}
          lines={[
            { text: "scan #4812 · cruces con caída: 6", color: "muted", at: calc + 2 },
            { text: "centro de la caída: fila 3 · col 4", color: "fg", at: calc + 10 },
            { text: `touch → x=512  y=1188`, color: "accent", at: center },
          ]}
        />
      )}
      {row !== null && <Sfx name="tick" at={scan} volume={0.18} />}
      <Sfx name="click" at={center} volume={0.45} />
    </>
  );
};

// ---------------------------------------------------------------- 6. GUANTES
export const Guantes: React.FC = () => {
  const { w, frame } = useScene();
  const t = useTheme();
  const glove = w("guantes");
  const contact = glove + 10;
  const cloth = w("tela");
  const nada = w("nota");
  return (
    <>
      <Shake at={nada} amount={12}>
        <Camera
          keys={[
            { f: 0, zoom: 0.96, x: 540, y: 900 },
            { f: contact, zoom: 1.1, x: GT.x, y: 845 },
            { f: cloth, zoom: 1.12, x: GT.x, y: 840 },
            { f: nada, zoom: 1.0, x: 540, y: 900 },
          ]}
          focusY={900}
        >
          <SensorPanel charge={(i, j) => 0.9 + 0.1 * pulse(frame, 20, i * 3 + j * 7)} />
          <Finger x={GT.x} y={GT.y} approach={ease(frame, [Math.max(0, glove - 16), contact])} glove scale={0.85} />
          <Ripple x={GT.x} y={GT.y} at={contact} color={t.muted} rings={2} />
        </Camera>
      </Shake>
      {frame >= cloth - 2 && (
        <Terminal
          x={540}
          y={1420}
          w={820}
          at={cloth - 2}
          title="touch-controller"
          size={26}
          lines={[
            { text: "scan #9177 · cruces con caída: 0", color: "muted", at: cloth + 2 },
            { text: "no touch detected", color: "bad", at: nada },
          ]}
        />
      )}
      <Verdict x={800} y={600} at={nada} kind="no" size={200} />
    </>
  );
};

// ---------------------------------------------------------------- 7. LOOP: termina en el frame 0 del gancho
export const Loop: React.FC = () => {
  const { dur } = useScene();
  return (
    <Camera keys={[{ f: 0, x: 540, y: 980, zoom: 1.2 }, { f: dur - 6, x: 540, y: 980, zoom: 1 }]} drift={0} focusY={980}>
      <Phone x={PHONE.x} y={PHONE.y} scale={1.02} screenColor="#050507">
        <Wallpaper />
      </Phone>
    </Camera>
  );
};

