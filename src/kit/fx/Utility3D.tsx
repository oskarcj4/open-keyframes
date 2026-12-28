import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { getQuality, qn } from "../quality";

/**
 * Equipos de respaldo y rechazo de calor (UPS, generador diesel, condensadora, ATS), modelados
 * proceduralmente y 100% en funcion de las props (t, run, fan...): sin estado ni fisica paso a paso,
 * asi Remotion puede renderizar frames sueltos y en desorden. Las partes repetidas (segmentos de
 * carga, lamas, rejillas, bloques de bateria) son InstancedMesh; geometrias, materiales fijos y
 * texturas procedurales (DataTexture) viven en cache de modulo. Eco: lamas como textura y cutaway
 * con bloques simples. Se usa DENTRO de un <Stage3D>. Unidades en metros, origen en el piso,
 * frente hacia +z.
 */

type V3 = [number, number, number];

export const UTILITY = {
  UPS: { size: [0.6, 1.9, 0.85], barTop: [0, 1.55, 0.43] },
  GENERATOR: { size: [2.6, 1.4, 1.1], exhaust: [-0.9, 2.45, 0], radiatorFan: [1.3, 0.75, 0], cableOut: [0, 0.15, 0.55] },
  CONDENSER: { size: [0.9, 0.8, 0.9], fanTop: [0, 0.8, 0] },
  ATS: { size: [0.45, 0.6, 0.2] },
};

// ───────────────────────── caches de modulo (perezosas, sin dispose) ─────────────────────────

const geoCache = new Map<string, THREE.BufferGeometry>();
const geo = (key: string, make: () => THREE.BufferGeometry) => {
  let g = geoCache.get(key);
  if (!g) geoCache.set(key, (g = make()));
  return g;
};
const bx = (w: number, h: number, d: number) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (r: number, h: number, seg = 20) => geo(`c${r},${h},${seg}`, () => new THREE.CylinderGeometry(r, r, h, seg));
const sph = (r: number) => geo(`s${r}`, () => new THREE.SphereGeometry(r, 16, 12));
const tor = (R: number, r: number) => geo(`t${R},${r}`, () => new THREE.TorusGeometry(R, r, 6, 56));

const matCache = new Map<string, THREE.MeshStandardMaterial>();
const mt = (color: string, rough = 0.6, metal = 0.2, emissive?: string, ei = 0) => {
  const key = `${color}|${rough}|${metal}|${emissive}|${ei}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    if (emissive) {
      m.emissive = new THREE.Color(emissive);
      m.emissiveIntensity = ei;
    }
    matCache.set(key, m);
  }
  return m;
};

const texCache = new Map<string, THREE.DataTexture>();
/** Textura de rayas por filas (RGB por fila), con mipmaps para que no haga moire a distancia. */
const stripes = (key: string, rows: [number, number, number][], repeatY: number, wrapW = 2) => {
  let tx = texCache.get(key);
  if (!tx) {
    const h = rows.length;
    const data = new Uint8Array(wrapW * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < wrapW; x++) {
        const i = (y * wrapW + x) * 4;
        data[i] = rows[y][0];
        data[i + 1] = rows[y][1];
        data[i + 2] = rows[y][2];
        data[i + 3] = 255;
      }
    tx = new THREE.DataTexture(data, wrapW, h, THREE.RGBAFormat);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.repeat.set(1, repeatY);
    tx.magFilter = THREE.LinearFilter;
    tx.minFilter = THREE.LinearMipmapLinearFilter;
    tx.generateMipmaps = true;
    tx.anisotropy = 8;
    tx.needsUpdate = true;
    texCache.set(key, tx);
  }
  return tx;
};
const L: [number, number, number] = [150, 156, 164];
const D: [number, number, number] = [62, 66, 72];
const coilTex = () => stripes("coil", [L, L, L, L, L, D, D, D], 14);
const louverTex = () => stripes("louver", [[150, 156, 150], [150, 156, 150], [150, 156, 150], [34, 36, 38]], 16);

// ───────────────────────── piezas ─────────────────────────

const B: React.FC<{ s: V3; p: V3; r?: V3; m: THREE.Material; shadow?: boolean }> = ({ s, p, r, m, shadow = true }) => (
  <mesh geometry={bx(...s)} material={m} position={p} rotation={r} castShadow={shadow} receiveShadow />
);

type Item = { p: V3; r?: V3; s?: V3 };

/** InstancedMesh con matrices escritas en useLayoutEffect (no hay estado entre frames). */
const Inst: React.FC<{ g: THREE.BufferGeometry; m: THREE.Material; items: Item[]; count?: number; colors?: THREE.Color[]; shadow?: boolean }> = ({ g, m, items, count, colors, shadow = false }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const im = ref.current;
    if (!im) return;
    const o = new THREE.Object3D();
    items.forEach((it, i) => {
      o.position.set(...it.p);
      o.rotation.set(...(it.r ?? [0, 0, 0]));
      o.scale.set(...(it.s ?? [1, 1, 1]));
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      if (colors) im.setColorAt(i, colors[i]);
    });
    im.count = count ?? items.length;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }, [items, count, colors]);
  return <instancedMesh ref={ref} args={[g, m, items.length]} castShadow={shadow} receiveShadow frustumCulled={false} />;
};

const wrap = (position: V3 | undefined, rotationY: number | undefined, children: React.ReactNode, extra: V3 = [0, 0, 0]) => (
  <group position={[(position?.[0] ?? 0) + extra[0], (position?.[1] ?? 0) + extra[1], (position?.[2] ?? 0) + extra[2]]} rotation={[0, rotationY ?? 0, 0]}>
    {children}
  </group>
);

// ───────────────────────── 1) UPS ─────────────────────────

export type UpsCabinet3DProps = {
  position?: V3;
  rotationY?: number;
  charge?: number; // 0..1
  active?: number; // 0..1
  mode?: "online" | "battery";
  cutaway?: number; // 0..1
  t?: number;
};

const SEG = 10;
const CHG_GREEN = "#38e38d";
const CHG_AMBER = "#ffb02e";
const CHG_RED = "#ff4d4d";

export const UpsCabinet3D: React.FC<UpsCabinet3DProps> = ({ position, rotationY, charge = 1, active = 1, mode = "online", cutaway = 0, t = 0 }) => {
  const eco = getQuality().level === "eco";
  const c = Math.min(1, Math.max(0, charge));
  const cut = Math.min(1, Math.max(0, cutaway));
  const lit = Math.round(c * SEG);
  const col = c > 0.5 ? CHG_GREEN : c >= 0.2 ? CHG_AMBER : CHG_RED;

  const barItems = useMemo<Item[]>(() => Array.from({ length: SEG }, (_, i) => ({ p: [0, 1.55 - 0.025 - (SEG - 1 - i) * 0.06, 0.43] as V3 })), []);
  const slots = useMemo<Item[]>(() => Array.from({ length: 8 }, (_, i) => ({ p: [0, 0.2 + i * 0.05, 0.4265] as V3 })), []);
  const shelfY = [0.2, 0.62, 1.04, 1.46];
  const blocks = useMemo(() => {
    const it: Item[] = [];
    const colors: THREE.Color[] = [];
    const term: Item[] = [];
    shelfY.forEach((y, k) =>
      [-0.3, -0.1, 0.1, 0.3].forEach((z, j) => {
        const cy = y + 0.0075 + 0.15;
        it.push({ p: [-0.01, cy, z] });
        colors.push(new THREE.Color("#2a3c52").offsetHSL(0, 0, ((k * 4 + j) % 3) * 0.015));
        term.push({ p: [0.24, cy + 0.06, z - 0.045], r: [0, 0, Math.PI / 2] }, { p: [0.24, cy + 0.06, z + 0.045], r: [0, 0, Math.PI / 2] });
      }),
    );
    return { it, colors, term };
  }, []);
  const termColors = useMemo(() => blocks.term.map((_, i) => new THREE.Color(i % 2 ? "#c8ccd2" : "#d9822b")), [blocks]);

  const graphite = mt("#22252b", 0.55, 0.35);
  const door = mt("#2b2f36", 0.5, 0.35);
  const dark = mt("#0d0f12", 0.8, 0);
  const blink = mode === "battery" && Math.floor(t * 3) % 2 === 0;
  const ledColor = mode === "online" ? CHG_GREEN : CHG_AMBER;
  const ledOn = (mode === "online" || blink) && active > 0.01;

  return wrap(
    position,
    rotationY,
    <>
      {/* carcasa abierta por +x (el panel lateral cubre el hueco) */}
      <B s={[0.02, 1.9, 0.85]} p={[-0.29, 0.95, 0]} m={graphite} />
      <B s={[0.6, 1.9, 0.02]} p={[0, 0.95, -0.415]} m={graphite} />
      <B s={[0.6, 0.03, 0.85]} p={[0, 1.885, 0]} m={graphite} />
      <B s={[0.6, 0.1, 0.85]} p={[0, 0.05, 0]} m={dark} />
      <B s={[0.6, 1.8, 0.02]} p={[0, 1.0, 0.415]} m={door} />
      <B s={[0.02, 1.77, 0.83]} p={[0.29, 0.985 + cut * 1.9, 0]} m={graphite} />

      {/* interior: estantes y bloques de bateria (eco: solo bloques simples) */}
      {cut > 0.001 && (
        <>
          {!eco && shelfY.map((y) => <B key={y} s={[0.56, 0.015, 0.8]} p={[0, y, 0]} m={mt("#555b63", 0.5, 0.6)} shadow={false} />)}
          <Inst g={bx(0.5, 0.3, 0.17)} m={mt("#ffffff", 0.45, 0.1, "#1d4a6a", 0.35)} items={blocks.it} colors={blocks.colors} shadow />
          {!eco && <Inst g={cyl(0.02, 0.03, 10)} m={mt("#ffffff", 0.3, 0.9)} items={blocks.term} colors={termColors} />}
        </>
      )}

      {/* frente: ventilaciones, pantalla, barra de carga, LED de modo */}
      <Inst g={bx(0.4, 0.012, 0.01)} m={dark} items={slots} />
      <B s={[0.34, 0.14, 0.006]} p={[0, 1.72, 0.428]} m={dark} shadow={false} />
      <mesh position={[0, 1.72, 0.4315]} geometry={bx(0.3, 0.1, 0.002)}>
        <meshStandardMaterial color="#0b1a1f" emissive="#3ad1ff" emissiveIntensity={1.0 * active} roughness={0.3} />
      </mesh>
      <B s={[0.08, 0.64, 0.006]} p={[0, 1.265, 0.428]} m={dark} shadow={false} />
      <Inst g={bx(0.04, 0.05, 0.01)} m={mt("#1b1e23", 0.7, 0)} items={barItems} />
      <Inst g={bx(0.04, 0.05, 0.01)} m={mt(col, 0.4, 0, col, 2.8 * Math.max(0.15, active))} items={barItems} count={lit} />
      <mesh position={[0.2, 1.5, 0.43]} geometry={sph(0.014)} material={mt(ledColor, 0.4, 0, ledColor, ledOn ? 3 : 0.1)} />
    </>,
  );
};

// ───────────────────────── 2) Generador diesel ─────────────────────────

export type DieselGenerator3DProps = {
  position?: V3;
  rotationY?: number;
  run?: number; // 0..1
  start?: number; // s del arranque
  t?: number;
  shake?: number; // m
  color?: string;
};

const TAU = Math.PI * 2;

export const DieselGenerator3D: React.FC<DieselGenerator3DProps> = ({ position, rotationY, run = 0, start = 0, t = 0, shake = 0.025, color = "#c9cfc6" }) => {
  const eco = getQuality().level === "eco";
  const r = Math.min(1, Math.max(0, run));
  // vibracion cerrada + sacudida de arranque
  let vx = r * shake * Math.sin(t * TAU * 13);
  let vy = r * shake * 0.4 * Math.sin(t * TAU * 17 + 1);
  let vz = r * shake * Math.sin(t * TAU * 11 + 2);
  if (t >= start && t <= start + 0.35) {
    const k = 2 * shake * (1 - (t - start) / 0.35) * Math.sin(t * TAU * 9);
    vx += k;
    vy += k * 0.5;
    vz += k;
  }

  const slatsFront = useMemo<Item[]>(() => Array.from({ length: 16 }, (_, i) => ({ p: [0.55, 0.45 + i * 0.05, 0.543] as V3, r: [-0.5, 0, 0] as V3 })), []);
  const slatsBack = useMemo<Item[]>(() => Array.from({ length: 16 }, (_, i) => ({ p: [0.55, 0.45 + i * 0.05, -0.543] as V3, r: [0.5, 0, 0] as V3 })), []);
  const nV = qn(16);
  const grilleV = useMemo<Item[]>(() => Array.from({ length: nV }, (_, i) => ({ p: [1.305, 0.75, -0.46 + (0.92 * i) / (nV - 1)] as V3 })), [nV]);
  const grilleH = useMemo<Item[]>(() => Array.from({ length: 8 }, (_, i) => ({ p: [1.305, 0.33 + i * 0.06, 0] as V3 })), []);
  const blades = [0, 1, 2, 3, 4, 5];

  const body = mt(color, 0.5, 0.35);
  const skid = mt("#2c2f33", 0.7, 0.4);
  const dark = mt("#14161a", 0.8, 0.1);
  const steel = mt("#6c727a", 0.4, 0.8);
  const doorM = mt(new THREE.Color(color).offsetHSL(0, 0, -0.08).getStyle(), 0.5, 0.3);
  const capAngle = r * (Math.PI / 3);
  const lamas = louverTex();

  return wrap(
    position,
    rotationY,
    <>
      <B s={[2.6, 0.25, 1.1]} p={[0, 0.125, 0]} m={skid} />
      <B s={[2.52, 1.15, 1.06]} p={[-0.04, 0.825, 0]} m={body} />
      <B s={[2.56, 0.03, 1.1]} p={[-0.02, 1.4, 0]} m={doorM} />

      {/* lamas laterales: instanciadas (eco: textura) */}
      <B s={[0.84, 0.85, 0.01]} p={[0.55, 0.85, 0.532]} m={dark} shadow={false} />
      <B s={[0.84, 0.85, 0.01]} p={[0.55, 0.85, -0.532]} m={dark} shadow={false} />
      {eco ? (
        <>
          <mesh position={[0.55, 0.85, 0.54]} geometry={geo("pl", () => new THREE.PlaneGeometry(0.8, 0.8))}>
            <meshStandardMaterial map={lamas} roughness={0.6} metalness={0.3} />
          </mesh>
          <mesh position={[0.55, 0.85, -0.54]} rotation={[0, Math.PI, 0]} geometry={geo("pl", () => new THREE.PlaneGeometry(0.8, 0.8))}>
            <meshStandardMaterial map={lamas} roughness={0.6} metalness={0.3} />
          </mesh>
        </>
      ) : (
        <>
          <Inst g={bx(0.8, 0.03, 0.02)} m={doorM} items={slatsFront} />
          <Inst g={bx(0.8, 0.03, 0.02)} m={doorM} items={slatsBack} />
        </>
      )}

      {/* puerta del panel de control */}
      <B s={[0.5, 0.7, 0.015]} p={[-0.55, 0.8, 0.5375]} m={doorM} />
      <B s={[0.32, 0.16, 0.006]} p={[-0.55, 0.96, 0.547]} m={dark} shadow={false} />
      <mesh position={[-0.55, 0.96, 0.5505]} geometry={bx(0.28, 0.12, 0.002)}>
        <meshStandardMaterial color="#0b1a1f" emissive="#3ad1ff" emissiveIntensity={0.9 * (0.25 + 0.75 * r)} roughness={0.3} />
      </mesh>
      <mesh position={[-0.7, 0.72, 0.55]} geometry={sph(0.02)} material={mt("#38e38d", 0.4, 0, "#38e38d", r > 0.5 ? 3 : 0.1)} />
      <B s={[0.04, 0.12, 0.02]} p={[-0.36, 0.8, 0.55]} m={steel} shadow={false} />

      {/* radiador (+x): nucleo, ventilador detras de la rejilla */}
      <B s={[0.03, 0.9, 0.96]} p={[1.235, 0.75, 0]} m={dark} />
      <B s={[0.07, 0.04, 1.0]} p={[1.265, 1.22, 0]} m={steel} />
      <B s={[0.07, 0.04, 1.0]} p={[1.265, 0.28, 0]} m={steel} />
      <B s={[0.07, 0.94, 0.04]} p={[1.265, 0.75, 0.5]} m={steel} />
      <B s={[0.07, 0.94, 0.04]} p={[1.265, 0.75, -0.5]} m={steel} />
      <group position={[1.265, 0.75, 0]} rotation={[r * t * TAU * 8, 0, 0]}>
        <mesh geometry={cyl(0.06, 0.04, 16)} material={steel} rotation={[0, 0, Math.PI / 2]} />
        {blades.map((i) => (
          <group key={i} rotation={[(i * TAU) / blades.length, 0, 0]}>
            <mesh geometry={bx(0.012, 0.3, 0.13)} material={mt("#aab1b9", 0.5, 0.5)} position={[0, 0.2, 0]} rotation={[0, 0.45, 0]} />
          </group>
        ))}
      </group>
      <Inst g={bx(0.012, 0.9, 0.012)} m={steel} items={grilleV} />
      <Inst g={bx(0.012, 0.012, 0.96)} m={steel} items={grilleH} />
      <mesh geometry={tor(0.4, 0.012)} material={steel} position={[1.3, 0.75, 0]} rotation={[0, Math.PI / 2, 0]} />

      {/* escape: silenciador, chimenea y tapa de lluvia */}
      <mesh geometry={cyl(0.11, 0.42, 20)} material={steel} position={[-0.9, 1.61, 0]} castShadow />
      <mesh geometry={cyl(0.06, 1.05, 16)} material={mt("#3b3f45", 0.5, 0.7)} position={[-0.9, 1.925, 0]} castShadow />
      <group position={[-0.9 + 0.08, 2.46, 0]} rotation={[0, 0, -capAngle]}>
        <mesh geometry={cyl(0.1, 0.012, 20)} material={mt("#2a2d31", 0.5, 0.7)} position={[-0.08, 0.006, 0]} castShadow />
      </group>

      {/* salida de cable */}
      <mesh geometry={cyl(0.04, 0.16, 12)} material={dark} position={[0, 0.15, 0.62]} rotation={[Math.PI / 2, 0, 0]} />
    </>,
    [vx, vy, vz],
  );
};

// ───────────────────────── 3) Condensadora ─────────────────────────

export type Condenser3DProps = {
  position?: V3;
  rotationY?: number;
  fan?: number; // rad
  heat?: number; // 0..1
};

export const Condenser3D: React.FC<Condenser3DProps> = ({ position, rotationY, fan = 0, heat = 0 }) => {
  const eco = getQuality().level === "eco";
  const tex = coilTex();
  const h = Math.min(1, Math.max(0, heat));
  const rings = eco ? [0.12, 0.26, 0.4] : [0.08, 0.16, 0.24, 0.32, 0.4];
  const nSpokes = eco ? 4 : 8;
  const spokes = useMemo<Item[]>(() => Array.from({ length: nSpokes }, (_, i) => ({ p: [0, 0.805, 0] as V3, r: [0, (i * Math.PI) / nSpokes, Math.PI / 2] as V3 })), [nSpokes]);
  const legs = [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]];
  const metal = mt("#8d949c", 0.4, 0.7);
  const dark = mt("#0c0d0f", 0.9, 0);
  const sides: { p: V3; ry: number }[] = [
    { p: [0, 0.41, 0.43], ry: 0 },
    { p: [0, 0.41, -0.43], ry: Math.PI },
    { p: [0.43, 0.41, 0], ry: Math.PI / 2 },
    { p: [-0.43, 0.41, 0], ry: -Math.PI / 2 },
  ];
  return wrap(
    position,
    rotationY,
    <>
      {legs.map(([x, z], i) => <B key={i} s={[0.07, 0.06, 0.07]} p={[x, 0.03, z]} m={dark} />)}
      <B s={[0.9, 0.03, 0.9]} p={[0, 0.075, 0]} m={metal} />
      {legs.map(([x, z], i) => <B key={`p${i}`} s={[0.05, 0.74, 0.05]} p={[x * 1.07, 0.43, z * 1.07]} m={metal} />)}
      {sides.map((s, i) => (
        <group key={i} position={s.p} rotation={[0, s.ry, 0]}>
          <mesh geometry={bx(0.82, 0.62, 0.03)} castShadow receiveShadow>
            <meshStandardMaterial map={tex} emissiveMap={tex} emissive="#ff6a2a" emissiveIntensity={0.6 * h} roughness={0.5} metalness={0.5} />
          </mesh>
        </group>
      ))}
      {/* marco superior, fondo oscuro, aspas, rejilla */}
      <B s={[0.9, 0.03, 0.07]} p={[0, 0.785, 0.415]} m={metal} />
      <B s={[0.9, 0.03, 0.07]} p={[0, 0.785, -0.415]} m={metal} />
      <B s={[0.07, 0.03, 0.76]} p={[0.415, 0.785, 0]} m={metal} />
      <B s={[0.07, 0.03, 0.76]} p={[-0.415, 0.785, 0]} m={metal} />
      <B s={[0.8, 0.01, 0.8]} p={[0, 0.6, 0]} m={dark} shadow={false} />
      <group position={[0, 0.74, 0]} rotation={[0, -fan, 0]}>
        <mesh geometry={cyl(0.05, 0.06, 16)} material={metal} />
        {[0, 1, 2, 3, 4].map((i) => (
          <group key={i} rotation={[0, (i * TAU) / 5, 0]}>
            <mesh geometry={bx(0.32, 0.01, 0.12)} material={mt("#c3c9d0", 0.4, 0.5)} position={[0.2, 0, 0]} rotation={[0.4, 0, 0]} castShadow />
          </group>
        ))}
      </group>
      {rings.map((R) => <mesh key={R} geometry={tor(R, 0.009)} material={metal} position={[0, 0.8, 0]} rotation={[Math.PI / 2, 0, 0]} />)}
      <Inst g={cyl(0.009, 0.82, 6)} m={metal} items={spokes} />
    </>,
  );
};

// ───────────────────────── 4) ATS ─────────────────────────

export type TransferSwitch3DProps = {
  position?: V3;
  rotationY?: number;
  source?: "grid" | "generator" | "none";
  t?: number;
};

export const TransferSwitch3D: React.FC<TransferSwitch3DProps> = ({ position, rotationY, source = "none", t = 0 }) => {
  const grid = source === "grid";
  const gen = source === "generator";
  const lever = grid ? 0.6 : gen ? -0.6 : 0; // rotacion z: + inclina hacia -x (red)
  const warn = source === "none" && Math.floor(t * 2) % 2 === 0;
  const box = mt("#7c828a", 0.55, 0.5);
  const dark = mt("#16181c", 0.8, 0.1);
  return wrap(
    position,
    rotationY,
    <>
      <B s={[0.45, 0.6, 0.2]} p={[0, 0.3, 0]} m={box} />
      <B s={[0.41, 0.56, 0.01]} p={[0, 0.3, 0.103]} m={mt("#9aa0a8", 0.5, 0.4)} />
      <B s={[0.06, 0.1, 0.06]} p={[0, 0.65, 0]} m={dark} />
      <mesh geometry={cyl(0.025, 0.12, 12)} material={dark} position={[0, 0.66, 0]} />
      <mesh position={[-0.1, 0.5, 0.11]} geometry={sph(0.026)} material={mt("#3ad1ff", 0.4, 0, "#3ad1ff", grid ? 2.2 : 0.1)} />
      <mesh position={[0.1, 0.5, 0.11]} geometry={sph(0.026)} material={mt("#ffd23f", 0.4, 0, "#ffd23f", gen ? 2.2 : 0.1)} />
      <mesh position={[0, 0.5, 0.11]} geometry={sph(0.014)} material={mt("#ff4d4d", 0.4, 0, "#ff4d4d", warn ? 3 : 0.1)} />
      {/* ranura y palanca */}
      <B s={[0.3, 0.1, 0.008]} p={[0, 0.26, 0.11]} m={dark} shadow={false} />
      <group position={[0, 0.26, 0.115]} rotation={[0, 0, lever]}>
        <mesh geometry={cyl(0.012, 0.16, 10)} material={mt("#d9dde2", 0.3, 0.8)} position={[0, 0.08, 0]} castShadow />
        <mesh geometry={sph(0.03)} material={mt("#e0453a", 0.4, 0.2)} position={[0, 0.17, 0]} castShadow />
      </group>
      <mesh geometry={sph(0.016)} material={mt("#d9dde2", 0.3, 0.8)} position={[0, 0.26, 0.115]} />
    </>,
  );
};
