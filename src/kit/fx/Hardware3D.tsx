import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash } from "../anim";
import { getQuality, qn } from "../quality";

/**
 * Hardware generico de datacenter, modelado proceduralmente (PBR): PC gamer, modulo acelerador,
 * bandeja 2x4, servidor 8U y rack 42U. Vive DENTRO de un <Stage3D>; no crea canvas ni luces
 * globales (solo un pointLight de la PC). Todo es funcion de las props (nada de estado entre
 * frames): los valores animados se escriben en el cuerpo del render o en useLayoutEffect.
 * Para no pasarse de draw calls: aletas, ventiladores y LEDs van en InstancedMesh y las partes
 * estaticas se funden por material (mergeGeometries con color por vertice). Geometrias,
 * materiales y texturas que no cambian por instancia viven en una cache de modulo.
 * Origen de cada pieza = centro de la base (y=0 abajo); frente hacia +z. Unidades = metros.
 */

type V3 = [number, number, number];

export const HW = {
  PC: { size: [0.21, 0.47, 0.45] as V3, gpuBar: [0.1, 0.205, 0.0] as V3 },
  MODULE: { size: [0.14, 0.097, 0.11] as V3, pcbH: 0.012, dieTop: [0, 0.017, 0] as V3 },
  PACKAGE: {
    substrate: [0.075, 0.003, 0.075] as V3,
    die: [0.032, 0.002, 0.028] as V3,
    dieY: 0.015,
    hbm: { size: [0.011, 0.002, 0.008] as V3, xs: [-0.0255, 0.0255] as number[], zs: [-0.0115, 0, 0.0115] as number[] },
  },
  TRAY: {
    size: [0.42, 0.01, 0.62] as V3,
    slots: [
      [-0.115, 0.01, -0.24], [-0.115, 0.01, -0.08], [-0.115, 0.01, 0.08], [-0.115, 0.01, 0.24],
      [0.115, 0.01, -0.24], [0.115, 0.01, -0.08], [0.115, 0.01, 0.08], [0.115, 0.01, 0.24],
    ] as V3[],
    switches: [[0, 0.01, -0.24], [0, 0.01, -0.08], [0, 0.01, 0.08], [0, 0.01, 0.24]] as V3[],
    switchTop: 0.045,
  },
  SERVER: { size: [0.44, 0.3556, 0.8] as V3, trayLocal: [0, 0.16, 0.02] as V3 },
  RACK: { size: [0.6, 2.0, 1.07] as V3, plinth: 0.1, unit: 0.04445, units: 42, serverFrontZ: 0.47 },
};

/** y local de la base de la unidad u (1..42) */
export const rackUnitY = (u: number) => HW.RACK.plinth + (u - 1) * HW.RACK.unit;
/** origen del modulo i en coordenadas locales del servidor */
export const serverSlotLocal = (i: number): V3 => {
  const t = HW.SERVER.trayLocal;
  const s = HW.TRAY.slots[i];
  return [t[0] + s[0], t[1] + s[1], t[2] + s[2]];
};

// ───────────────────────── utilidades (cache, geometria, texturas) ─────────────────────────

const CACHE: Record<string, unknown> = {};
const cache = <T,>(key: string, make: () => T): T => {
  if (!(key in CACHE)) CACHE[key] = make();
  return CACHE[key] as T;
};
const isEco = () => getQuality().level === "eco";
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const DEG = Math.PI / 180;
/** sin envMap (eco) el metal puro se ve negro: se limita la metalicidad */
const mt = (m: number) => (isEco() ? Math.min(m, 0.25) : m);

/** caja con color por vertice (para fundir varias piezas en un solo mesh) */
const bx = (w: number, h: number, d: number, x: number, y: number, z: number, col = "#ffffff") => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  const n = g.attributes.position.count;
  const c = new THREE.Color(col);
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
};
const colorize = (g: THREE.BufferGeometry, col: string) => {
  const n = g.attributes.position.count;
  const c = new THREE.Color(col);
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
};
const merge = (list: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(list, false) as THREE.BufferGeometry;
  list.forEach((x) => x.dispose());
  return g;
};

const makeTex = (w: number, h: number, fn: (u: number, v: number, i: number, j: number) => [number, number, number, number], srgb: boolean) => {
  const data = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [r, g, b, a] = fn((i + 0.5) / w, (j + 0.5) / h, i, j);
      data.set([r, g, b, a], (j * w + i) * 4);
    }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** alphaMap hexagonal: 255 = chapa, 0 = agujero. cell = paso entre agujeros (m); sw/sh = tamano de la cara */
const hexTex = (apothem: number, cell: number, sw: number, sh: number) =>
  cache(`hex${apothem}_${cell}_${sw.toFixed(3)}_${sh.toFixed(3)}`, () => {
    const S3 = Math.sqrt(3);
    const centers: [number, number][] = [[0, 0], [1, 0], [0, S3], [1, S3], [0.5, S3 / 2]];
    const t = makeTex(64, 64, (u, v) => {
      const x = u, y = v * S3;
      let dmin = 9;
      for (const [cx, cy] of centers) {
        const dx = x - cx, dy = y - cy;
        const d = Math.max(Math.abs(dx), Math.abs(dx * 0.5 + dy * S3 / 2), Math.abs(-dx * 0.5 + dy * S3 / 2));
        if (d < dmin) dmin = d;
      }
      const a = Math.round(255 * smooth(apothem - 0.03, apothem + 0.03, dmin));
      return [a, a, a, 255];
    }, false);
    t.repeat.set(sw / cell, sh / (cell * S3));
    return t;
  });

/** textura de placa (PCB) con pistas tenues, determinista */
const pcbTex = (rx: number, ry: number) =>
  cache(`pcb${rx}_${ry}`, () => {
    const t = makeTex(128, 128, (_u, _v, i, j) => {
      const ci = Math.floor(i / 8), cj = Math.floor(j / 8);
      const h = hash(ci * 13.1 + cj * 7.7 + 3);
      let k = 0;
      if (h > 0.72 && j % 8 === 3) k = 1;
      else if (h > 0.45 && h <= 0.72 && i % 8 === 4) k = 1;
      else if (h < 0.06 && i % 8 > 1 && i % 8 < 6 && j % 8 > 1 && j % 8 < 6) k = 1.6;
      const r = 20 + k * 22, g = 28 + k * 38, b = 40 + k * 46;
      return [r, g, b, 255];
    }, true);
    t.repeat.set(rx, ry);
    return t;
  });

/** riel de rack: metal con 3 agujeros cuadrados por unidad (U); repeticion = 42 U */
const railTex = () =>
  cache("rail", () => {
    const t = makeTex(32, 64, (u, v) => {
      let hole = 0;
      for (const cy of [1 / 6, 0.5, 5 / 6]) hole = Math.max(hole, 1 - smooth(0.0, 0.05, Math.max(Math.abs(u - 0.5) - 0.17, Math.abs(v - cy) - 0.07)));
      const m = [150, 156, 164];
      return [m[0] * (1 - hole) + 6 * hole, m[1] * (1 - hole) + 7 * hole, m[2] * (1 - hole) + 9 * hole, 255];
    }, true);
    t.repeat.set(1, HW.RACK.units);
    return t;
  });

const hsl = (h: number, s = 1, l = 0.55) => new THREE.Color().setHSL(((h % 1) + 1) % 1, s, l);

// ───────────────────────── ventiladores (instanciados) ─────────────────────────

const bladeGeo = (n: number) =>
  cache(`blade${n}`, () => {
    const pos: number[] = [];
    const idx: number[] = [];
    const ST = 4;
    const r0 = 0.017, r1 = 0.056;
    for (let k = 0; k < n; k++) {
      const phi = (2 * Math.PI * k) / n;
      const base = pos.length / 3;
      for (let s = 0; s <= ST; s++) {
        const f = s / ST;
        const r = r0 + (r1 - r0) * f;
        const hw = 0.009 + 0.011 * Math.sin(Math.PI * Math.min(1, f * 0.8 + 0.2));
        const sweep = 0.5 * f * f;
        for (const sg of [-1, 1]) {
          const a = phi + sweep + (sg * hw) / r;
          pos.push(r * Math.cos(a), r * Math.sin(a), sg * 0.005 * (1 - 0.4 * f));
        }
      }
      for (let s = 0; s < ST; s++) {
        const a = base + s * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
const fanFrameGeo = () =>
  cache("fanframe", () => {
    const e = 0.008, s = 0.12, d = 0.025;
    return merge([
      bx(s, e, d, 0, s / 2 - e / 2, 0), bx(s, e, d, 0, -s / 2 + e / 2, 0),
      bx(e, s - 2 * e, d, s / 2 - e / 2, 0, 0), bx(e, s - 2 * e, d, -s / 2 + e / 2, 0, 0),
    ]);
  });
const fanHubGeo = () => cache("fanhub", () => new THREE.CylinderGeometry(0.018, 0.018, 0.026, 16).rotateX(Math.PI / 2));
const fanMats = () =>
  cache("fanmats", () => ({
    frame: new THREE.MeshStandardMaterial({ color: "#0d0e11", roughness: 0.55, metalness: mt(0.4) }),
    blade: new THREE.MeshStandardMaterial({ color: "#23252b", roughness: 0.5, metalness: mt(0.3), side: THREE.DoubleSide }),
    hub: new THREE.MeshStandardMaterial({ color: "#14151a", roughness: 0.4, metalness: mt(0.6) }),
  }));

type FanSpec = { p: V3; s: number; ry: number; dir?: number };
/** N ventiladores de 0.12 m en 3 InstancedMesh (marco, aspas, buje); angle = giro de las aspas (rad) */
const FanBank: React.FC<{ fans: FanSpec[]; angle: number }> = ({ fans, angle }) => {
  const nb = isEco() ? 5 : 7;
  const mats = fanMats();
  const refs = [useRef<THREE.InstancedMesh>(null), useRef<THREE.InstancedMesh>(null), useRef<THREE.InstancedMesh>(null)];
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    refs.forEach((r, idx) => {
      const m = r.current;
      if (!m) return;
      fans.forEach((f, i) => {
        o.position.set(...f.p);
        o.scale.setScalar(f.s);
        o.rotation.set(0, f.ry, idx === 1 ? angle * (f.dir ?? 1) : 0);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    });
  });
  return (
    <>
      <instancedMesh key={`f${fans.length}`} ref={refs[0]} args={[fanFrameGeo(), mats.frame, fans.length]} frustumCulled={false} dispose={null} />
      <instancedMesh key={`b${fans.length}${nb}`} ref={refs[1]} args={[bladeGeo(nb), mats.blade, fans.length]} frustumCulled={false} dispose={null} />
      <instancedMesh key={`h${fans.length}`} ref={refs[2]} args={[fanHubGeo(), mats.hub, fans.length]} frustumCulled={false} dispose={null} />
    </>
  );
};

// ───────────────────────── LEDs instanciados (HDR para el bloom) ─────────────────────────

const ledGeo = () => cache("ledgeo", () => new THREE.BoxGeometry(1, 1, 1));
const ledMat = () => cache("ledmat", () => new THREE.MeshBasicMaterial({ color: "#ffffff" }));
/** pts = centros; size = [w,h,d]; cols = rgb lineal por LED (valores >1 = brillan con el bloom) */
const LedBank: React.FC<{ pts: V3[]; size: V3; cols: number[] }> = ({ pts, size, cols }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    pts.forEach((p, i) => {
      o.position.set(...p);
      o.scale.set(...size);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      c.setRGB(cols[i * 3], cols[i * 3 + 1], cols[i * 3 + 2]);
      m.setColorAt(i, c);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return <instancedMesh key={pts.length} ref={ref} args={[ledGeo(), ledMat(), pts.length]} frustumCulled={false} dispose={null} />;
};

// ───────────────────────── PC gamer ─────────────────────────

export interface PcTower3DProps {
  position?: V3;
  rotationY?: number;
  /** giro de las aspas (rad) */
  fanAngle?: number;
  /** fase de tono RGB en vueltas 0..1 */
  rgb?: number;
  /** 0..1.5 brillo de la GPU interna */
  glow?: number;
  /** 0..1 todas las luces */
  power?: number;
  /** pointLight que tine escritorio y pared (default true) */
  lightSpill?: boolean;
}

const RING_OFF = [0, 0.33, 0.66, 0.15, 0.5, 0.8]; // 3 frontales, CPU, RAM, GPU
const FRONT_Y = [0.11, 0.24, 0.37];

export const PcTower3D: React.FC<PcTower3DProps> = ({ position = [0, 0, 0], rotationY = 0, fanAngle = 0, rgb = 0, glow = 1, power = 1, lightSpill = true }) => {
  const eco = isEco();
  const g = useMemo(() => {
    const body = cache(`pc-body${eco}`, () =>
      merge([bx(0.21, 0.012, 0.45, 0, 0.006, 0), bx(0.21, 0.012, 0.45, 0, 0.464, 0), bx(0.21, 0.47, 0.008, 0, 0.235, -0.221), bx(0.012, 0.47, 0.012, -0.099, 0.235, 0.219), bx(0.012, 0.47, 0.012, 0.099, 0.235, 0.219)]));
    const frame = cache("pc-frame", () =>
      merge([bx(0.006, 0.47, 0.012, 0.103, 0.235, 0.219), bx(0.006, 0.47, 0.012, 0.103, 0.235, -0.219), bx(0.006, 0.012, 0.426, 0.103, 0.006, 0), bx(0.006, 0.012, 0.426, 0.103, 0.464, 0)]));
    const steel = cache("pc-steel", () => new THREE.BoxGeometry(0.004, 0.47, 0.45).translate(-0.103, 0.235, 0));
    const mb = cache("pc-mb", () => new THREE.BoxGeometry(0.004, 0.4, 0.31).translate(-0.099, 0.22, -0.07));
    const cooler = cache("pc-cooler", () => new THREE.BoxGeometry(0.075, 0.12, 0.06).translate(-0.06, 0.36, -0.1));
    const ram = cache("pc-ram", () => merge([bx(0.034, 0.13, 0.006, -0.08, 0.37, -0.03, "#15171c"), bx(0.034, 0.13, 0.006, -0.08, 0.37, -0.012, "#15171c")]));
    const ramRgb = cache("pc-ramrgb", () => merge([bx(0.006, 0.118, 0.008, -0.061, 0.37, -0.03), bx(0.006, 0.118, 0.008, -0.061, 0.37, -0.012)]));
    const gpu = cache("pc-gpu", () => merge([bx(0.118, 0.05, 0.3, 0.04, 0.2, 0, "#121316"), bx(0.002, 0.004, 0.29, 0.0995, 0.228, 0, "#2a2d33"), bx(0.002, 0.004, 0.29, 0.0995, 0.172, 0, "#2a2d33")]));
    const bar = cache("pc-bar", () => new THREE.BoxGeometry(0.004, 0.012, 0.28).translate(0.1, 0.205, 0));
    const psu = cache("pc-psu", () => merge([bx(0.18, 0.08, 0.16, 0, 0.052, -0.14, "#1b1d22"), bx(0.19, 0.005, 0.26, 0, 0.096, -0.1, "#2c3037")]));
    const ringSeg = qn(48);
    const ring = cache(`pc-ring${ringSeg}`, () => new THREE.TorusGeometry(0.055, 0.004, 8, ringSeg));
    const glassG = cache("pc-glass", () => new THREE.PlaneGeometry(0.426, 0.446).rotateY(Math.PI / 2).translate(0.103, 0.235, 0));
    const frontG = cache("pc-front", () => new THREE.PlaneGeometry(0.186, 0.446).translate(0, 0.235, 0.2265));
    return { body, frame, steel, mb, cooler, ram, ramRgb, gpu, bar, psu, ring, glassG, frontG };
  }, [eco]);

  const mats = useMemo(() => {
    const m = {
      body: new THREE.MeshPhysicalMaterial({ color: "#15171c", metalness: mt(0.8), roughness: 0.35, clearcoat: eco ? 0 : 0.3, clearcoatRoughness: 0.3, envMapIntensity: 0.4 }),
      frame: new THREE.MeshStandardMaterial({ color: "#050506", roughness: 0.5, metalness: mt(0.3) }),
      steel: new THREE.MeshStandardMaterial({ color: "#2a2d33", roughness: 0.4, metalness: mt(0.7), envMapIntensity: 0.4 }),
      mb: new THREE.MeshStandardMaterial({ color: "#ffffff", map: pcbTex(2, 2), roughness: 0.6, metalness: mt(0.2) }),
      cooler: new THREE.MeshStandardMaterial({ color: "#8c949c", roughness: 0.4, metalness: mt(0.9) }),
      ram: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.4, metalness: mt(0.5) }),
      gpu: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.35, metalness: mt(0.8) }),
      psu: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.5, metalness: mt(0.6), envMapIntensity: 0.5 }),
      glass: new THREE.MeshPhysicalMaterial({
        // vidrio ahumado: con color claro + envMap alto + la luz a 8 cm se veía blanco lechoso y tapaba la GPU
        color: "#1a2230", transparent: true, opacity: eco ? 0.2 : 0.15, roughness: 0.03, metalness: mt(0), clearcoat: eco ? 0 : 1, clearcoatRoughness: 0.03,
        envMapIntensity: 0.5, depthWrite: false, side: THREE.DoubleSide,
      }),
      front: eco
        ? new THREE.MeshStandardMaterial({ color: "#0b0c0f", roughness: 0.6, metalness: mt(0.5) })
        : new THREE.MeshStandardMaterial({ color: "#0b0c0f", roughness: 0.6, metalness: mt(0.5), transparent: true, alphaMap: hexTex(0.4, 0.008, 0.186, 0.446), depthWrite: false, side: THREE.DoubleSide }),
      rings: RING_OFF.map(() => new THREE.MeshStandardMaterial({ color: "#050507", roughness: 0.4, metalness: mt(0.2), emissive: "#ffffff", emissiveIntensity: 2.5 })),
      ramRgb: new THREE.MeshStandardMaterial({ color: "#050507", roughness: 0.4, emissive: "#ffffff", emissiveIntensity: 2.5, vertexColors: true }),
      bar: new THREE.MeshStandardMaterial({ color: "#050507", roughness: 0.4, emissive: "#ffffff", emissiveIntensity: 2.5 }),
    };
    return m;
  }, [eco]);
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => (Array.isArray(m) ? m.forEach((x) => x.dispose()) : m.dispose()));
    },
    [mats],
  );

  // colores RGB: funcion directa de la prop rgb
  const cols = RING_OFF.map((o) => hsl(rgb + o));
  mats.rings.forEach((m, i) => {
    m.emissive.copy(cols[i]);
    m.emissiveIntensity = 2.5 * power;
  });
  mats.ramRgb.emissive.copy(cols[4]);
  mats.ramRgb.emissiveIntensity = 2.5 * power;
  mats.bar.emissive.copy(cols[5]);
  mats.bar.emissiveIntensity = 2.5 * glow * power;
  const spill = new THREE.Color().copy(cols[0]).lerp(cols[1], 0.5).lerp(cols[2], 0.33);

  const fans: FanSpec[] = [
    ...FRONT_Y.map((y) => ({ p: [0, y, 0.2] as V3, s: 1, ry: 0 })),
    { p: [-0.0, 0.36, -0.1] as V3, s: 0.75, ry: Math.PI / 2 },
  ];

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={g.body} material={mats.body} dispose={null} />
      <mesh geometry={g.frame} material={mats.frame} dispose={null} />
      <mesh geometry={g.steel} material={mats.steel} dispose={null} />
      <mesh geometry={g.mb} material={mats.mb} dispose={null} />
      <mesh geometry={g.cooler} material={mats.cooler} dispose={null} />
      <mesh geometry={g.ram} material={mats.ram} dispose={null} />
      <mesh geometry={g.ramRgb} material={mats.ramRgb} dispose={null} />
      <mesh geometry={g.gpu} material={mats.gpu} dispose={null} />
      <mesh geometry={g.bar} material={mats.bar} dispose={null} />
      <mesh geometry={g.psu} material={mats.psu} dispose={null} />
      <FanBank fans={fans} angle={fanAngle} />
      {FRONT_Y.map((y, i) => (
        <mesh key={i} geometry={g.ring} material={mats.rings[i]} position={[0, y, 0.2]} dispose={null} />
      ))}
      <mesh geometry={g.ring} material={mats.rings[3]} position={[0.0, 0.36, -0.1]} rotation={[0, Math.PI / 2, 0]} scale={0.75} dispose={null} />
      <mesh geometry={g.frontG} material={mats.front} dispose={null} />
      <mesh geometry={g.glassG} material={mats.glass} dispose={null} renderOrder={2} />
      <pointLight position={[0.45, 0.25, 0]} intensity={lightSpill ? 0.9 * power : 0} distance={2.5} decay={2} color={spill} />
    </group>
  );
};

// ───────────────────────── modulo acelerador ─────────────────────────

export interface GpuModule3DProps {
  position?: V3;
  rotation?: V3;
  /** 0..2 tira de acento */
  glow?: number;
  /** color de la tira de acento (default '#3ad1ff') */
  accent?: string;
  /** 0..1: el disipador sube 0.12*lift y se desvanece */
  heatsinkLift?: number;
  /** false oculta dado y HBM */
  showDie?: boolean;
  /** 0..1 tinte naranja de aletas */
  heat?: number;
  /** rotacion extra en vuelo */
  tumble?: V3;
}

const FIN_N = 20;
const modGeo = () =>
  cache("mod-geo", () => {
    const P = HW.PACKAGE;
    const pcb = merge([
      bx(0.14, 0.012, 0.11, 0, 0.006, 0, "#13202e"),
      bx(0.12, 0.0126, 0.006, 0, 0.006, -0.05, "#c4c9cf"),
      bx(P.substrate[0], P.substrate[1], P.substrate[2], 0, HW.MODULE.pcbH + P.substrate[1] / 2, 0, "#1c2330"),
    ]);
    const hsBase = merge([bx(0.13, 0.01, 0.1, 0, 0.017, 0), bx(0.13, 0.004, 0.1, 0, 0.096, 0)]);
    const fin = new THREE.BoxGeometry(0.003, 0.072, 0.1);
    const hbmList: THREE.BufferGeometry[] = [];
    for (const x of P.hbm.xs) for (const z of P.hbm.zs) hbmList.push(bx(P.hbm.size[0], P.hbm.size[1], P.hbm.size[2], x, P.dieY + P.hbm.size[1] / 2, z, "#b9bec5"));
    const hbm = merge(hbmList);
    const die = new THREE.BoxGeometry(P.die[0], P.die[1], P.die[2]).translate(0, P.dieY + P.die[1] / 2, 0);
    const acc = new THREE.BoxGeometry(0.11, 0.004, 0.003).translate(0, 0.0125, 0.0525);
    return { pcb, hsBase, fin, hbm, die, acc };
  });
const modMats = () =>
  cache(`mod-mats${isEco()}`, () => ({
    pcb: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.5, metalness: mt(0.4) }),
    hbm: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.4, metalness: mt(0.5) }),
    die: new THREE.MeshPhysicalMaterial({ color: "#2a3340", metalness: mt(0.9), roughness: 0.2, iridescence: isEco() ? 0 : 0.6, iridescenceIOR: 1.8 }),
  }));
const ORANGE = new THREE.Color("#ff7a2a");

export const GpuModule3D: React.FC<GpuModule3DProps> = ({
  position = [0, 0, 0], rotation = [0, 0, 0], glow = 0.6, accent = "#3ad1ff", heatsinkLift = 0, showDie = true, heat = 0, tumble = [0, 0, 0],
}) => {
  const G = modGeo();
  const M = modMats();
  const own = useMemo(
    () => ({
      fin: new THREE.MeshStandardMaterial({ color: "#9aa4ad", metalness: mt(0.9), roughness: 0.4, envMapIntensity: 0.6 }),
      cap: new THREE.MeshStandardMaterial({ color: "#b8c0c8", metalness: mt(1), roughness: 0.35, envMapIntensity: 0.6 }),
      acc: new THREE.MeshStandardMaterial({ color: "#0a1218", roughness: 0.4, emissive: "#3ad1ff", emissiveIntensity: 2 }),
    }),
    [],
  );
  useEffect(
    () => () => {
      Object.values(own).forEach((m) => m.dispose());
    },
    [own],
  );
  const finRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = finRef.current;
    if (!m) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < FIN_N; i++) {
      o.position.set((i - (FIN_N - 1) / 2) * 0.0065, 0.058, 0);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });

  const lift = clamp01(heatsinkLift);
  const tr = lift > 0.001;
  for (const m of [own.fin, own.cap]) {
    if (m.transparent !== tr) {
      m.transparent = tr;
      m.depthWrite = !tr;
      m.needsUpdate = true;
    }
    m.opacity = 1 - lift;
  }
  own.fin.color.set("#9aa4ad").lerp(ORANGE, heat * 0.75);
  own.fin.emissive.copy(ORANGE).multiplyScalar(heat * 0.35);
  own.cap.color.set("#b8c0c8").lerp(ORANGE, heat * 0.3);
  own.acc.emissive.set(accent);
  own.acc.emissiveIntensity = glow * 2;
  const hsOn = lift < 0.999;
  const rot: V3 = [rotation[0] + tumble[0], rotation[1] + tumble[1], rotation[2] + tumble[2]];

  return (
    <group position={position} rotation={rot}>
      <mesh geometry={G.pcb} material={M.pcb} dispose={null} />
      <mesh geometry={G.acc} material={own.acc} dispose={null} />
      {showDie && lift > 0.001 && (
        <>
          <mesh geometry={G.hbm} material={M.hbm} dispose={null} />
          <mesh geometry={G.die} material={M.die} dispose={null} />
        </>
      )}
      {hsOn && (
        <group position={[0, 0.12 * lift, 0]}>
          <mesh geometry={G.hsBase} material={own.cap} dispose={null} />
          <instancedMesh ref={finRef} args={[G.fin, own.fin, FIN_N]} frustumCulled={false} dispose={null} />
        </group>
      )}
    </group>
  );
};

// ───────────────────────── bandeja 2x4 ─────────────────────────

export interface GpuTray3DProps {
  position?: V3;
  /** 0..8 modulos asentados en los slots i < modules */
  modules?: number;
  moduleProps?: (i: number) => Partial<GpuModule3DProps>;
  /** 0..1 brillo de pistas */
  traces?: number;
}

const trayGeo = () =>
  cache("tray-geo", () => {
    const T = HW.TRAY;
    const board = new THREE.BoxGeometry(T.size[0], T.size[1], T.size[2]).translate(0, T.size[1] / 2, 0);
    const sw = merge(
      T.switches.flatMap((s) => [bx(0.045, 0.006, 0.045, s[0], s[1] + 0.003, s[2], "#1a1c20"), bx(0.036, T.switchTop - 0.01 - 0.006, 0.036, s[0], s[1] + 0.006 + (T.switchTop - 0.016) / 2, s[2], "#7d858d")]),
    );
    const tl: THREE.BufferGeometry[] = [];
    T.switches.forEach((s, ci) =>
      T.slots.forEach((p, si) => {
        const dx = p[0] - s[0], dz = p[2] - s[2];
        const len = Math.hypot(dx, dz);
        const g = new THREE.BoxGeometry(len, 0.002, 0.002);
        g.rotateY(-Math.atan2(dz, dx));
        g.translate((s[0] + p[0]) / 2, 0.011 + 0.0002 * ((ci + si) % 3), (s[2] + p[2]) / 2);
        tl.push(g);
      }),
    );
    return { board, sw, traces: merge(tl) };
  });

export const GpuTray3D: React.FC<GpuTray3DProps> = ({ position = [0, 0, 0], modules = 8, moduleProps, traces = 0.6 }) => {
  const G = trayGeo();
  const mats = useMemo(
    () => ({
      board: new THREE.MeshStandardMaterial({ color: "#ffffff", map: pcbTex(3, 4), roughness: 0.6, metalness: mt(0.2) }),
      sw: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.4, metalness: mt(0.8) }),
      traces: new THREE.MeshStandardMaterial({ color: "#06121a", roughness: 0.5, emissive: "#2fd0ff", emissiveIntensity: 0.1 }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  mats.traces.emissiveIntensity = 0.1 + 1.6 * traces;
  const n = Math.max(0, Math.min(8, Math.round(modules)));
  return (
    <group position={position}>
      <mesh geometry={G.board} material={mats.board} dispose={null} />
      <mesh geometry={G.sw} material={mats.sw} dispose={null} />
      <mesh geometry={G.traces} material={mats.traces} dispose={null} />
      {HW.TRAY.slots.slice(0, n).map((s, i) => (
        <GpuModule3D key={i} position={s} {...(moduleProps ? moduleProps(i) : {})} />
      ))}
    </group>
  );
};

// ───────────────────────── servidor 8U ─────────────────────────

export interface Server8U3DProps {
  position?: V3;
  rotationY?: number;
  /** 1 = cerrada (default), 0 = abierta */
  lid?: number;
  modules?: number;
  moduleProps?: (i: number) => Partial<GpuModule3DProps>;
  /** 0..1 LEDs */
  leds?: number;
  fanAngle?: number;
  /** segundos (parpadeo discreto de LEDs) */
  t?: number;
}

const SV = HW.SERVER.size;
const serverGeo = () =>
  cache("server-geo", () => {
    const [W, H, D] = SV;
    const chassis = merge([
      bx(W, 0.004, D, 0, 0.002, 0),
      bx(W, 0.03, 0.012, 0, H - 0.015, D / 2 - 0.006), bx(W, 0.01, 0.012, 0, 0.005, D / 2 - 0.006),
      bx(0.01, H, 0.012, -W / 2 + 0.005, H / 2, D / 2 - 0.006), bx(0.01, H, 0.012, W / 2 - 0.005, H / 2, D / 2 - 0.006),
    ]);
    const walls = merge([bx(0.004, H, D, -W / 2 + 0.002, H / 2, 0), bx(0.004, H, D, W / 2 - 0.002, H / 2, 0), bx(W, H, 0.004, 0, H / 2, -D / 2 + 0.002)]);
    const hw = merge([
      bx(0.0226, H, 0.004, -0.2313, H / 2, D / 2 - 0.002), bx(0.0226, H, 0.004, 0.2313, H / 2, D / 2 - 0.002),
      bx(0.012, 0.12, 0.008, -0.205, 0.17, D / 2 + 0.014), bx(0.012, 0.12, 0.008, 0.205, 0.17, D / 2 + 0.014),
      bx(0.01, 0.008, 0.014, -0.205, 0.11, D / 2 + 0.006), bx(0.01, 0.008, 0.014, -0.205, 0.23, D / 2 + 0.006),
      bx(0.01, 0.008, 0.014, 0.205, 0.11, D / 2 + 0.006), bx(0.01, 0.008, 0.014, 0.205, 0.23, D / 2 + 0.006),
    ]);
    const psus: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const x = -0.165 + i * 0.11;
      psus.push(bx(0.095, 0.07, 0.075, x, 0.065, -D / 2 + 0.0375 - 0.005, "#3a3e45"), bx(0.05, 0.008, 0.012, x - 0.008, 0.108, -D / 2 - 0.012, "#a0a6ad"));
    }
    const psu = merge(psus);
    const bezelG = new THREE.PlaneGeometry(W - 0.02, H - 0.04).translate(0, 0.01 + (H - 0.04) / 2, D / 2);
    const lidG = new THREE.BoxGeometry(W, 0.004, D).translate(0, 0.002, D / 2);
    // 6 ventiladores 3x2 detras del bisel
    const fans: FanSpec[] = [];
    for (const y of [0.09, 0.265]) for (const x of [-0.14, 0, 0.14]) fans.push({ p: [x, y, D / 2 - 0.0475], s: 1, ry: 0 });
    // LEDs: 8 de estado + 8 de actividad (frente) + 4 de fuentes (atras)
    const pts: V3[] = [];
    for (let i = 0; i < 8; i++) pts.push([-0.18 + i * 0.025, H - 0.015, D / 2 + 0.0012]);
    for (let i = 0; i < 8; i++) pts.push([0.03 + i * 0.02, H - 0.015, D / 2 + 0.0012]);
    for (let i = 0; i < 4; i++) pts.push([-0.165 + i * 0.11 + 0.028, 0.095, -D / 2 - 0.0095]);
    return { chassis, walls, hw, psu, bezelG, lidG, fans, pts };
  });

export const Server8U3D: React.FC<Server8U3DProps> = ({ position = [0, 0, 0], rotationY = 0, lid = 1, modules = 8, moduleProps, leds = 1, fanAngle = 0, t = 0 }) => {
  const eco = isEco();
  const G = serverGeo();
  const mats = useMemo(
    () => ({
      steel: new THREE.MeshStandardMaterial({ color: "#1e2127", roughness: 0.5, metalness: mt(0.7) }),
      metal: new THREE.MeshStandardMaterial({ color: "#8d949b", roughness: 0.4, metalness: mt(0.9) }),
      psu: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.5, metalness: mt(0.6), envMapIntensity: 0.5 }),
      bezel: eco
        ? new THREE.MeshStandardMaterial({ color: "#0c0d10", roughness: 0.6, metalness: mt(0.5), side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({ color: "#0c0d10", roughness: 0.6, metalness: mt(0.5), transparent: true, alphaMap: hexTex(0.38, 0.008, SV[0] - 0.02, SV[1] - 0.04), depthWrite: false, side: THREE.DoubleSide }),
      lid: new THREE.MeshStandardMaterial({ color: "#22252c", roughness: 0.45, metalness: mt(0.75) }),
    }),
    [eco],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  const L = clamp01(lid);
  const open = 1 - L;
  const fl = Math.floor(t * 12);
  const cols: number[] = [];
  G.pts.forEach((_p, i) => {
    let c: [number, number, number];
    if (i < 8) c = [0.1, 1, 0.55].map((v) => v * 3.5) as [number, number, number];
    else if (i < 16) {
      const on = hash(fl * 1.7 + i * 17.3) > 0.45;
      c = on ? [4, 2.6, 0.5] : [0.15, 0.1, 0.03];
    } else c = [0.2, 1, 0.3].map((v) => v * 3.5) as [number, number, number];
    cols.push(c[0] * leds, c[1] * leds, c[2] * leds);
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={G.chassis} material={mats.steel} dispose={null} />
      {/* corte: con la tapa abierta las paredes bajan a ~0.55 para que se vean los modulos desde arriba */}
      <mesh geometry={G.walls} material={mats.steel} scale={[1, 0.55 + 0.45 * L, 1]} dispose={null} />
      <mesh geometry={G.hw} material={mats.metal} dispose={null} />
      <mesh geometry={G.psu} material={mats.psu} dispose={null} />
      <FanBank fans={G.fans} angle={fanAngle} />
      <LedBank pts={G.pts} size={[0.007, 0.007, 0.003]} cols={cols} />
      <mesh geometry={G.bezelG} material={mats.bezel} dispose={null} renderOrder={1} />
      <group visible={L < 0.999}>
        <GpuTray3D position={HW.SERVER.trayLocal} modules={modules} moduleProps={moduleProps} />
      </group>
      <group position={[0, SV[1], -SV[2] / 2]} rotation={[-open * 100 * DEG, 0, 0]}>
        <mesh geometry={G.lidG} material={mats.lid} dispose={null} />
      </group>
    </group>
  );
};

// ───────────────────────── rack 42U ─────────────────────────

export interface Rack42U3DProps {
  position?: V3;
  rotationY?: number;
  /** 0 cerrada .. 1 abierta 110 grados */
  door?: number;
  leds?: number;
  t?: number;
  /** [uInicio, cantidad] de tapas 1U; default todas menos 17..24 y 41 */
  blanks?: Array<[number, number]>;
}

const DEFAULT_BLANKS: Array<[number, number]> = [[1, 16], [25, 16], [42, 1]];
const RU = HW.RACK.unit;
const FZ = HW.RACK.serverFrontZ;

const rackStatic = () =>
  cache("rack-static", () => {
    const [W, , D] = HW.RACK.size;
    const px = 0.2713;
    const body = merge([
      bx(W, HW.RACK.plinth, D, 0, HW.RACK.plinth / 2, 0, "#14161a"),
      bx(W, 0.02, D, 0, 1.99, 0, "#1b1e24"),
      bx(0.004, 1.88, D, -W / 2 + 0.002, 1.04, 0, "#2a2e36"), bx(0.004, 1.88, D, W / 2 - 0.002, 1.04, 0, "#2a2e36"),
      ...[-1, 1].flatMap((sx) => [bx(0.04, 1.9, 0.04, sx * px, 1.04, FZ - 0.02, "#2a2d33"), bx(0.04, 1.9, 0.04, sx * px, 1.04, -0.45, "#2a2d33")]),
    ]);
    const rails = [[-1, FZ + 0.0006, 0], [1, FZ + 0.0006, 0], [-1, -0.43 + 0.0006, Math.PI], [1, -0.43 + 0.0006, Math.PI]].map(([sx, z, ry]) => {
      const g = new THREE.PlaneGeometry(0.02, RU * HW.RACK.units);
      if (ry) g.rotateY(Math.PI);
      g.translate(sx * 0.2413, HW.RACK.plinth + (RU * HW.RACK.units) / 2, z);
      return g;
    });
    const railG = mergeGeometries(rails, false) as THREE.BufferGeometry;
    // switch 1U en U41
    const y41 = rackUnitY(41);
    const sw: THREE.BufferGeometry[] = [bx(0.4826, 0.0405, 0.3, 0, y41 + 0.02, FZ - 0.15, "#23262c")];
    const swPts: V3[] = [];
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 12; c++) {
        const x = -0.154 + c * 0.028;
        const y = y41 + (r === 0 ? 0.028 : 0.012);
        sw.push(bx(0.012, 0.008, 0.004, x, y, FZ + 0.002, "#050506"));
        swPts.push([x + 0.0105, y, FZ + 0.0012]);
      }
    const switchG = merge(sw);
    // 2 regletas verticales atras + LEDs
    const pdu = merge([bx(0.04, 1.6, 0.04, -0.27, 1.0, -0.5, "#2b2e34"), bx(0.04, 1.6, 0.04, 0.27, 1.0, -0.5, "#2b2e34")]);
    const pduPts: V3[] = [];
    for (const sx of [-1, 1]) for (let i = 0; i < 16; i++) pduPts.push([sx * 0.2495, 0.3 + i * 0.09, -0.5]);
    // cables traseros (tubos)
    const palette = ["#0a0a0c", "#1b3a5c", "#0f0f12", "#7a5a12"];
    const tubes: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 8; i++) {
      const x = -0.19 + (0.38 * i) / 7;
      const j = hash(i * 3.1 + 1) * 0.06;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, y41 + 0.02, FZ - 0.3),
        new THREE.Vector3(x, 1.92, -0.2),
        new THREE.Vector3(x * 1.15, 1.6, -0.42 - j),
        new THREE.Vector3(x * 0.8, 1.3, -0.4 - j),
        new THREE.Vector3(x * 0.9, 1.1 + j, -0.34),
      ]);
      const tg = new THREE.TubeGeometry(curve, 24, 0.006, 6, false);
      tubes.push(colorize(tg, palette[i % palette.length]));
    }
    const cables = merge(tubes);
    return { body, railG, switchG, pdu, cables, swPts, pduPts };
  });

export const Rack42U3D: React.FC<Rack42U3DProps> = ({ position = [0, 0, 0], rotationY = 0, door = 0, leds = 1, t = 0, blanks }) => {
  const eco = isEco();
  const G = rackStatic();
  const bl = blanks ?? DEFAULT_BLANKS;
  const blKey = JSON.stringify(bl);
  const blankG = useMemo(() => {
    const list: THREE.BufferGeometry[] = [];
    for (const [u0, n] of bl) for (let k = 0; k < n; k++) list.push(bx(0.4826, RU - 0.003, 0.012, 0, rackUnitY(u0 + k) + RU / 2, FZ - 0.006));
    return list.length ? merge(list) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blKey]);
  const doorG = useMemo(() => {
    const [W] = HW.RACK.size;
    const H = 1.88, b = 0.03;
    const frame = merge([
      bx(W, b, 0.02, W / 2, 1.04 + H / 2 - b / 2, -0.01, "#14161a"), bx(W, b, 0.02, W / 2, 1.04 - H / 2 + b / 2, -0.01, "#14161a"),
      bx(b, H, 0.02, b / 2, 1.04, -0.01, "#14161a"), bx(b, H, 0.02, W - b / 2, 1.04, -0.01, "#14161a"),
      bx(0.02, 0.2, 0.03, W - 0.05, 1.04, 0.005, "#a0a6ad"),
    ]);
    const pw = W - 2 * b, ph = H - 2 * b;
    const panel = new THREE.PlaneGeometry(pw, ph).translate(W / 2, 1.04, -0.008);
    return { frame, panel, pw, ph };
  }, []);
  const mats = useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.6, metalness: mt(0.6) }),
      rail: new THREE.MeshStandardMaterial({ color: "#ffffff", map: railTex(), roughness: 0.4, metalness: mt(0.8) }),
      blank: new THREE.MeshStandardMaterial({ color: "#15171c", roughness: 0.5, metalness: mt(0.6) }),
      sw: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.5, metalness: mt(0.6), envMapIntensity: 0.5 }),
      cable: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.7, metalness: mt(0.1) }),
      door: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.5, metalness: mt(0.6), envMapIntensity: 0.5 }),
      doorPanel: eco
        ? new THREE.MeshStandardMaterial({ color: "#0c0d10", roughness: 0.6, metalness: mt(0.5), side: THREE.DoubleSide })
        : new THREE.MeshStandardMaterial({ color: "#0a0b0e", roughness: 0.6, metalness: mt(0.5), transparent: true, alphaMap: hexTex(0.36, 0.01, doorG.pw, doorG.ph), depthWrite: false, side: THREE.DoubleSide }),
    }),
    [eco, doorG],
  );
  useEffect(
    () => () => {
      Object.values(mats).forEach((m) => m.dispose());
      blankG?.dispose();
      doorG.frame.dispose();
      doorG.panel.dispose();
    },
    [mats, blankG, doorG],
  );

  const D = clamp01(door);
  const ledPts = useMemo(() => [...G.swPts, ...G.pduPts], [G]);
  const fl = Math.floor(t * 6);
  const cols: number[] = [];
  ledPts.forEach((_p, i) => {
    const on = hash(fl * 1.3 + i * 9.7) > (i < 24 ? 0.3 : 0.15);
    const amber = hash(i * 5.1) > 0.85;
    const c = on ? (amber ? [4, 2.4, 0.4] : [0.3, 3.6, 0.8]) : [0.05, 0.08, 0.05];
    cols.push(c[0] * leds, c[1] * leds, c[2] * leds);
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh geometry={G.body} material={mats.body} dispose={null} />
      <mesh geometry={G.railG} material={mats.rail} dispose={null} />
      {blankG && <mesh geometry={blankG} material={mats.blank} dispose={null} />}
      <mesh geometry={G.switchG} material={mats.sw} dispose={null} />
      <mesh geometry={G.pdu} material={mats.sw} dispose={null} />
      <mesh geometry={G.cables} material={mats.cable} dispose={null} />
      <LedBank pts={ledPts} size={[0.008, 0.008, 0.003]} cols={cols} />
      <group position={[-HW.RACK.size[0] / 2, 0, HW.RACK.size[2] / 2]} rotation={[0, -D * 110 * DEG, 0]}>
        <mesh geometry={doorG.frame} material={mats.door} dispose={null} />
        <mesh geometry={doorG.panel} material={mats.doorPanel} dispose={null} renderOrder={1} />
      </group>
    </group>
  );
};
