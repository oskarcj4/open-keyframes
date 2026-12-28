// Mobiliario e infraestructura de cuarto, modelado procedural (unidades = metros, +y arriba, frente +z):
// escritorio gamer, contención de pasillo caliente, CRAC en corte, secador, y cable / ducto que siguen un camino.
// Todo es función de las props (la escena pasa t y progresos 0..1): nada acumula estado entre frames.
// Las piezas repetidas (teclas, lamas, álabes, tubos de cobre, abrazaderas) van en InstancedMesh; las texturas
// (veta, atardecer, aletas, escarcha) son DataTexture generadas una vez con fórmula + hash y cacheadas a nivel de módulo.
// Los valores animados se escriben en el cuerpo del render o en useLayoutEffect (nunca useEffect: saldría un frame tarde).
import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { hash } from "../anim";
import { getQuality, qn } from "../quality";

type V3 = [number, number, number];
const v3 = (a: number, b: number, c: number): V3 => [a, b, c];
const p2 = (a: number, b: number): [number, number] => [a, b];

export const FACILITY = {
  DESK: { size: v3(1.8, 0.75, 0.8), monitor: v3(0.15, 0.75, -0.25), keyboard: v3(0.15, 0.75, 0.2), mouse: v3(0.48, 0.75, 0.2), pcSpot: v3(0.68, 0.75, -0.05), dropZone: { x: p2(-0.85, -0.2), z: p2(-0.35, 0.3) } },
  CONTAINMENT: { size: v3(0.7, 2.25, 1.1), vent: v3(0, 2.25, 0) },
  CRAC: { size: v3(0.85, 1.95, 0.85), returnTop: v3(0, 1.95, 0), supplyFront: v3(0, 0.26, 0.425), coilTop: v3(0, 1.55, 0), coilBottom: v3(0, 0.6, 0) },
  HAIRDRYER: { nozzle: v3(0, 0.135, 0.17) },
};

/* ----------------------------------------------------------------------------------------------- utilidades */

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const clamp01 = (v: number) => clamp(v, 0, 1);
const sstep = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
const fract = (v: number) => v - Math.floor(v);
const mixN = (a: number, b: number, k: number) => a + (b - a) * k;
const isEco = () => getQuality().level === "eco";

/** Ruido de valor 2D determinista (hash con semilla). */
const vn = (x: number, y: number, s: number) => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = sstep(x - ix);
  const fy = sstep(y - iy);
  const h = (a: number, b: number) => hash(a * 1.37 + b * 57.11 + s * 13.7);
  return mixN(mixN(h(ix, iy), h(ix + 1, iy), fx), mixN(h(ix, iy + 1), h(ix + 1, iy + 1), fx), fy);
};

type RGBA = [number, number, number, number];
const mkTex = (w: number, h: number, fill: (u: number, v: number) => RGBA, srgb: boolean, repeat: boolean) => {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) d.set(fill((x + 0.5) / w, (y + 0.5) / h), (y * w + x) * 4);
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
};

const texCache = new Map<string, THREE.DataTexture>();
const cached = (key: string, f: () => THREE.DataTexture) => {
  let t = texCache.get(key);
  if (!t) {
    t = f();
    texCache.set(key, t);
  }
  return t;
};

/** Veta de nogal oscuro: color + rugosidad (canal G). u = largo del tablero, v = ancho. */
const getWood = (eco: boolean) => {
  const W = eco ? 128 : 512;
  const H = W / 4;
  const f = (u: number, v: number) => vn(u * 4, v * 70, 1) * 0.5 + vn(u * 14, v * 200, 2) * 0.3 + vn(u * 1.5, v * 12, 3) * 0.2;
  const map = cached(`wood-c-${W}`, () =>
    mkTex(
      W,
      H,
      (u, v) => {
        const g = f(u, v);
        const k = 0.55 + 0.75 * g;
        const pore = vn(u * 40, v * 420, 4) > 0.82 ? 0.7 : 1;
        return [clamp(66 * k * pore, 0, 255), clamp(41 * k * pore, 0, 255), clamp(28 * k * pore, 0, 255), 255];
      },
      true,
      false,
    ),
  );
  const rough = cached(`wood-r-${W}`, () =>
    mkTex(
      W,
      H,
      (u, v) => {
        const r = (0.42 + 0.25 * f(u, v)) * 255;
        return [r, r, r, 255];
      },
      false,
      false,
    ),
  );
  return { map, rough };
};

const mix3 = (a: number[], b: number[], k: number) => [mixN(a[0], b[0], k), mixN(a[1], b[1], k), mixN(a[2], b[2], k)];

/** Paisaje genérico de atardecer: cielo en degradado, sol con franjas, montañas y suelo con rejilla. */
const getSunset = (eco: boolean) => {
  const W = eco ? 128 : 384;
  const H = eco ? 75 : 225;
  const HOR = 0.4;
  return cached(`sunset-${W}`, () =>
    mkTex(
      W,
      H,
      (u, v) => {
        let c: number[];
        if (v < HOR) {
          const s = (HOR - v) / HOR;
          const z = 1 / (s + 0.03);
          const gx = ((u - 0.5) * (W / H)) / (s + 0.03);
          const lh = Math.abs(fract(z * 0.9) - 0.5) > 0.44 ? 1 : 0;
          const lv = Math.abs(fract(gx * 0.9) - 0.5) > 0.46 ? 1 : 0;
          const li = Math.max(lh, lv) * clamp01(s * 3) * 0.9;
          c = mix3([22, 8, 48], [255, 70, 190], li);
        } else {
          const s = (v - HOR) / (1 - HOR);
          c = s < 0.25 ? mix3([255, 196, 92], [255, 110, 110], s / 0.25) : s < 0.6 ? mix3([255, 110, 110], [150, 50, 140], (s - 0.25) / 0.35) : mix3([150, 50, 140], [25, 14, 70], (s - 0.6) / 0.4);
          const cy = HOR + 0.2;
          const rs = 0.17;
          const du = (u - 0.5) * W;
          const dv = (v - cy) * H;
          if (Math.hypot(du, dv) < rs * H) {
            const k = (v - (cy - rs)) / (2 * rs);
            let cut = false;
            if (v < cy) {
              const q = (cy - v) / rs;
              cut = fract(q * 4) < q * 0.5;
            }
            if (!cut) c = mix3([255, 70, 140], [255, 232, 120], clamp01(k));
          }
          const r1 = HOR + 0.03 + 0.11 * (vn(u * 5, 0, 7) * 0.75 + vn(u * 14, 0, 8) * 0.25);
          const r2 = HOR + 0.012 + 0.07 * (vn(u * 9 + 3, 1, 9) * 0.8 + vn(u * 26, 1, 10) * 0.2);
          if (v < r1) c = mix3(c, [112, 36, 122], 0.9);
          if (v < r2) c = [30, 12, 56];
        }
        return [c[0], c[1], c[2], 255];
      },
      true,
      false,
    ),
  );
};

/** Aletas finas: franja clara + hueco oscuro que se repite (mipmaps = textura uniforme, sin moiré). */
const getFins = () => {
  const t = cached("fins", () => mkTex(4, 16, (_u, v) => (v * 16 < 10 ? [205, 212, 216, 255] : [48, 58, 64, 255]), true, true));
  t.repeat.set(1, 40);
  return t;
};
const getPleats = () => {
  const t = cached("pleats", () =>
    mkTex(
      16,
      4,
      (u) => {
        const k = 0.55 + 0.45 * Math.abs(2 * u - 1);
        return [clamp(238 * k, 0, 255), clamp(236 * k, 0, 255), clamp(226 * k, 0, 255), 255];
      },
      true,
      true,
    ),
  );
  t.repeat.set(28, 1);
  return t;
};
const getFrost = (eco: boolean) => {
  const W = eco ? 64 : 256;
  const t = cached(`frost-${W}`, () => mkTex(W, W, (u, v) => [255, 255, 255, clamp(vn(u * 40, v * 40, 11) * 160 + (hash(Math.floor(u * W) * 3.1 + Math.floor(v * W) * 91.7) > 0.86 ? 90 : 0), 0, 255)], true, true));
  t.repeat.set(3, 3);
  return t;
};
const getBars = () =>
  cached("bars", () =>
    mkTex(
      32,
      16,
      (u, v) => {
        const i = Math.floor(u * 8);
        const lit = u * 8 - i > 0.2 && v > 0.2 && v < 0.2 + 0.7 * (0.3 + 0.7 * hash(i * 7.3));
        return lit ? [90, 255, 200, 255] : [8, 34, 40, 255];
      },
      true,
      false,
    ),
  );

/** Crea recursos con dispose automático en el cleanup. */
function useDisposables<T extends Record<string, { dispose(): void }>>(factory: () => T, deps: React.DependencyList): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const o = useMemo(factory, deps);
  useEffect(
    () => () => {
      Object.values(o).forEach((v) => v.dispose());
    },
    [o],
  );
  return o;
}

const std = (color: string, rough = 0.6, metal = 0, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...o });

const Bx: React.FC<{ p?: V3; s: V3; r?: V3; m: THREE.Material; cast?: boolean; recv?: boolean }> = ({ p = [0, 0, 0], s, r, m, cast = true, recv = true }) => (
  <mesh position={p} rotation={r} material={m} castShadow={cast} receiveShadow={recv}>
    <boxGeometry args={s} />
  </mesh>
);
const Cy: React.FC<{ p?: V3; r: [number, number, number]; rot?: V3; m: THREE.Material; seg?: number; open?: boolean }> = ({ p = [0, 0, 0], r, rot, m, seg = 24, open = false }) => (
  <mesh position={p} rotation={rot} material={m} castShadow receiveShadow>
    <cylinderGeometry args={[r[0], r[1], r[2], seg, 1, open]} />
  </mesh>
);

/* ----------------------------------------------------------------------------------------------- Desk3D */

export type Desk3DProps = {
  position?: V3;
  rotationY?: number;
  /** 0..1: pantalla encendida */
  monitorOn?: number;
  /** fase de tono del arcoíris en vueltas */
  rgb?: number;
  /** 0..1: intensidad de la iluminación RGB */
  power?: number;
  t?: number;
  chair?: boolean;
};

const KB_ROWS = [15, 14, 14, 13, 12];
const KB_W = 0.42;

export const Desk3D: React.FC<Desk3DProps> = ({ position = [0, 0, 0], rotationY = 0, monitorOn = 1, rgb = 0, power = 1, t = 0, chair = true }) => {
  void t;
  const eco = isEco();
  const wood = getWood(eco);
  const sun = getSunset(eco);
  const R = useDisposables(
    () => ({
      top: new THREE.MeshStandardMaterial({ map: wood.map, roughnessMap: wood.rough, roughness: 1, metalness: 0.05 }),
      steel: std("#15171b", 0.4, 0.8),
      plastic: std("#202228", 0.45, 0.15),
      key: std("#16181d", 0.5, 0.1),
      screen: new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#ffffff", emissiveMap: sun, emissiveIntensity: 0, roughness: 0.25 }),
      pad: std("#14161b", 1, 0),
      mouseRgb: new THREE.MeshBasicMaterial({ toneMapped: false }),
      padRgb: new THREE.MeshBasicMaterial({ toneMapped: false }),
      blMat: new THREE.MeshBasicMaterial({ toneMapped: false }),
      cb: std("#1b1d22", 0.6, 0.1),
      ca: std("#c8323c", 0.55, 0.1),
      chrome: std("#8b9199", 0.3, 0.9),
      seatG: new RoundedBoxGeometry(0.5, 0.08, 0.48, 3, 0.03),
      backG: new RoundedBoxGeometry(0.48, 0.72, 0.08, 3, 0.035),
      headG: new RoundedBoxGeometry(0.3, 0.16, 0.07, 3, 0.03),
      mouseG: new RoundedBoxGeometry(0.065, 0.032, 0.115, 3, 0.014),
      caseG: new RoundedBoxGeometry(0.44, 0.025, 0.14, 2, 0.006),
      keyG: new THREE.BoxGeometry(1, 1, 1),
      blG: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    }),
    [eco],
  );

  const keys = useMemo(() => {
    const arr: { x: number; z: number; w: number; xn: number }[] = [];
    KB_ROWS.forEach((n, r) => {
      const pitch = KB_W / n;
      for (let i = 0; i < n; i++) arr.push({ x: (i - (n - 1) / 2) * pitch, z: (r - 2) * 0.0245, w: pitch, xn: (i + 0.5) / n });
    });
    return arr;
  }, []);
  const keyRef = useRef<THREE.InstancedMesh>(null);
  const blRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const k = keyRef.current;
    const b = blRef.current;
    if (!k || !b) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    keys.forEach((e, i) => {
      m.compose(new THREE.Vector3(e.x, 0.031, e.z), q, new THREE.Vector3(e.w - 0.011, 0.012, 0.0155));
      k.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(e.x, 0.0258, e.z), q, new THREE.Vector3(e.w - 0.001, 1, 0.0245));
      b.setMatrixAt(i, m);
    });
    k.instanceMatrix.needsUpdate = true;
    b.instanceMatrix.needsUpdate = true;
  }, [keys]);
  // arcoíris que corre: se reescribe en cada render (layout effect sin deps = antes de que Remotion capture)
  useLayoutEffect(() => {
    const b = blRef.current;
    if (!b) return;
    const c = new THREE.Color();
    keys.forEach((e, i) => {
      c.setHSL((((rgb + e.xn * 0.8) % 1) + 1) % 1, 1, 0.55).multiplyScalar(power * (0.7 + 0.5 * Math.sin(Math.PI * 2 * (e.xn * 2 - rgb * 10))));
      b.setColorAt(i, c);
    });
    if (b.instanceColor) b.instanceColor.needsUpdate = true;
  });

  R.screen.emissiveIntensity = 1.4 * monitorOn;
  R.mouseRgb.color.setHSL((((rgb + 0.2) % 1) + 1) % 1, 1, 0.55).multiplyScalar(power);
  R.padRgb.color.setHSL((((rgb + 0.55) % 1) + 1) % 1, 1, 0.55).multiplyScalar(power);

  const legs = [-0.85, 0.85];
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <Bx p={[0, 0.73, 0]} s={[1.8, 0.04, 0.8]} m={R.top} />
      {legs.map((sx) => (
        <group key={sx}>
          <Bx p={[sx, 0.015, 0]} s={[0.04, 0.03, 0.7]} m={R.steel} />
          <Bx p={[sx, 0.375, -0.3]} s={[0.04, 0.69, 0.04]} m={R.steel} />
          <Bx p={[sx, 0.695, 0]} s={[0.04, 0.03, 0.7]} m={R.steel} />
        </group>
      ))}
      <Bx p={[0, 0.5, -0.3]} s={[1.66, 0.04, 0.02]} m={R.steel} />

      {/* monitor */}
      <group position={FACILITY.DESK.monitor}>
        <Bx p={[0, 0.006, 0.03]} s={[0.24, 0.012, 0.17]} m={R.plastic} />
        <Bx p={[0, 0.14, -0.02]} s={[0.045, 0.2, 0.025]} m={R.plastic} />
        <Bx p={[0, 0.285, 0]} s={[0.62, 0.37, 0.025]} m={R.plastic} />
        <mesh position={[0, 0.285, 0.0135]} material={R.screen}>
          <planeGeometry args={[0.6, 0.35]} />
        </mesh>
      </group>

      {/* alfombrilla + borde RGB */}
      <Bx p={[0.24, 0.7515, 0.22]} s={[0.68, 0.003, 0.32]} m={R.pad} cast={false} />
      <Bx p={[0.24, 0.754, 0.063]} s={[0.68, 0.004, 0.006]} m={R.padRgb} cast={false} />
      <Bx p={[0.24, 0.754, 0.377]} s={[0.68, 0.004, 0.006]} m={R.padRgb} cast={false} />
      <Bx p={[-0.097, 0.754, 0.22]} s={[0.006, 0.004, 0.32]} m={R.padRgb} cast={false} />
      <Bx p={[0.577, 0.754, 0.22]} s={[0.006, 0.004, 0.32]} m={R.padRgb} cast={false} />

      {/* teclado */}
      <group position={FACILITY.DESK.keyboard}>
        <mesh position={[0, 0.0125, 0]} geometry={R.caseG} material={R.plastic} castShadow receiveShadow />
        <instancedMesh ref={blRef} args={[R.blG, R.blMat, keys.length]} frustumCulled={false} />
        <instancedMesh ref={keyRef} args={[R.keyG, R.key, keys.length]} frustumCulled={false} castShadow />
      </group>

      {/* ratón con tira RGB */}
      <group position={FACILITY.DESK.mouse}>
        <mesh position={[0, 0.016, 0]} geometry={R.mouseG} material={R.plastic} castShadow receiveShadow />
        <Bx p={[0, 0.0125, 0.06]} s={[0.05, 0.006, 0.004]} m={R.mouseRgb} cast={false} />
        <Bx p={[-0.0335, 0.011, 0]} s={[0.003, 0.006, 0.07]} m={R.mouseRgb} cast={false} />
        <Bx p={[0.0335, 0.011, 0]} s={[0.003, 0.006, 0.07]} m={R.mouseRgb} cast={false} />
        <Bx p={[0, 0.034, -0.02]} s={[0.006, 0.004, 0.02]} m={R.chrome} cast={false} />
      </group>

      {/* silla gamer (mira a -z) */}
      {chair && (
        <group position={[0.1, 0, 0.75]} rotation={[0, Math.PI, 0]}>
          <mesh position={[0, 0.48, 0]} geometry={R.seatG} material={R.cb} castShadow receiveShadow />
          <Bx p={[0, 0.505, 0.02]} s={[0.1, 0.01, 0.4]} m={R.ca} cast={false} />
          <group position={[0, 0.9, -0.25]} rotation={[-0.12, 0, 0]}>
            <mesh geometry={R.backG} material={R.cb} castShadow receiveShadow />
            <Bx p={[-0.255, 0, 0.03]} s={[0.05, 0.62, 0.08]} m={R.ca} />
            <Bx p={[0.255, 0, 0.03]} s={[0.05, 0.62, 0.08]} m={R.ca} />
            <mesh position={[0, 0.43, -0.03]} geometry={R.headG} material={R.ca} castShadow />
          </group>
          {[-1, 1].map((s) => (
            <group key={s}>
              <Bx p={[s * 0.31, 0.69, 0.02]} s={[0.07, 0.03, 0.26]} m={R.cb} />
              <Bx p={[s * 0.29, 0.6, 0.0]} s={[0.03, 0.155, 0.03]} m={R.chrome} />
            </group>
          ))}
          <Cy p={[0, 0.32, 0]} r={[0.03, 0.03, 0.24]} m={R.chrome} />
          <Cy p={[0, 0.19, 0]} r={[0.05, 0.06, 0.06]} m={R.cb} />
          {[0, 1, 2, 3, 4].map((k) => {
            const a = (k * Math.PI * 2) / 5;
            return (
              <group key={k}>
                <Bx p={[Math.cos(a) * 0.15, 0.17, Math.sin(a) * 0.15]} r={[0, -a, 0]} s={[0.3, 0.035, 0.05]} m={R.cb} />
                <mesh position={[Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3]} material={R.steel} castShadow>
                  <sphereGeometry args={[0.032, 12, 8]} />
                </mesh>
              </group>
            );
          })}
        </group>
      )}
    </group>
  );
};

/* ----------------------------------------------------------------------------------------------- Containment3D */

export type Containment3DProps = {
  position?: V3;
  size?: V3;
  sides?: { left?: boolean; right?: boolean; roof?: boolean; back?: boolean; front?: boolean };
  /** 0..1: cada panel entra deslizándose 0.35 m y aparece, escalonados */
  build?: number;
  /** 0..1: giro de la puerta (+x) */
  door?: number;
  /** 0..1: tinte caliente interior */
  glow?: number;
};

const roofShape = (w: number, d: number, r: number, half: 1 | -1) => {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(-r, 0);
  if (half === 1) s.absarc(0, 0, r, Math.PI, 0, true);
  else s.absarc(0, 0, r, Math.PI, Math.PI * 2, false);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, (half * d) / 2);
  s.lineTo(-w / 2, (half * d) / 2);
  s.closePath();
  return new THREE.ShapeGeometry(s, 24);
};

export const Containment3D: React.FC<Containment3DProps> = ({ position = [0, 0, 0], size = FACILITY.CONTAINMENT.size, sides, build = 1, door = 0, glow = 0 }) => {
  const eco = isEco();
  const sd = { left: true, right: true, roof: true, back: false, front: false, ...sides };
  const [w, h, d] = size;
  const A = 0.03;
  const doorW = Math.min(0.8, d - 0.3);
  const doorH = Math.min(2.05, h - 0.2);
  const dh = doorH - 0.04;
  const rr = 0.16;
  const R = useDisposables(() => {
    const panel = () => new THREE.MeshPhysicalMaterial({ color: "#a9c4d6", roughness: 0.15, metalness: 0, transparent: true, opacity: 0.28, clearcoat: eco ? 0 : 0.6, clearcoatRoughness: 0.2, depthWrite: false, side: THREE.DoubleSide, emissive: "#ff5a2a", emissiveIntensity: 0 });
    const frame = () => new THREE.MeshStandardMaterial({ color: "#b9c0c7", metalness: 0.8, roughness: 0.35, transparent: true });
    return {
      p0: panel(), p1: panel(), p2: panel(), p3: panel(), p4: panel(),
      f0: frame(), f1: frame(), f2: frame(), f3: frame(), f4: frame(),
      kick: new THREE.MeshStandardMaterial({ color: "#8e979f", metalness: 0.5, roughness: 0.45, transparent: true }),
      hot: new THREE.MeshBasicMaterial({ color: "#ff5a2a", transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false, toneMapped: false }),
      roofA: roofShape(w, d, rr, -1),
      roofB: roofShape(w, d, rr, 1),
    };
  }, [eco, w, d]);

  const st = (k: number) => clamp01((build - k * 0.15) / 0.4);
  const P = [0, 1, 2, 3, 4].map(st);
  const slide = (p: number) => 0.35 * Math.pow(1 - p, 3);
  const pm = [R.p0, R.p1, R.p2, R.p3, R.p4];
  const fm = [R.f0, R.f1, R.f2, R.f3, R.f4];
  pm.forEach((m, i) => {
    m.opacity = 0.28 * P[i];
    m.emissiveIntensity = 0.3 * glow;
  });
  fm.forEach((m, i) => {
    m.opacity = P[i];
    m.transparent = P[i] < 0.999;
  });
  R.kick.opacity = P[2];
  R.kick.transparent = P[2] < 0.999;
  R.hot.opacity = 0.14 * glow * P[0];

  const yTop = h - A / 2;
  const pl = (mi: number, args: [number, number], pos: V3, rot: V3) => (
    <mesh position={pos} rotation={rot} material={pm[mi]} renderOrder={2}>
      <planeGeometry args={args} />
    </mesh>
  );
  const xl = -w / 2 + A / 2;
  const xr = w / 2 - A / 2;
  const hingeAng = -clamp01(door) * 1.7;
  const stripW = (d - doorW) / 2 - 1.5 * A;
  const stripZ = doorW / 2 + A / 2 + (d / 2 - A - (doorW / 2 + A / 2)) / 2 + 0.0;

  return (
    <group position={position}>
      {/* interior caliente */}
      <mesh position={[0, h / 2, 0]} material={R.hot} visible={glow * P[0] > 0.001}>
        <boxGeometry args={[w - 0.06, h - 0.06, d - 0.06]} />
      </mesh>

      {/* 0: lado izquierdo */}
      {sd.left && (
        <group position={[-slide(P[0]), 0, 0]} visible={P[0] > 0.001}>
          {[-1, 1].map((s) => (
            <Bx key={s} p={[xl, h / 2, s * (d / 2 - A / 2)]} s={[A, h, A]} m={R.f0} />
          ))}
          <Bx p={[xl, A / 2, 0]} s={[A, A, d]} m={R.f0} />
          <Bx p={[xl, yTop, 0]} s={[A, A, d]} m={R.f0} />
          {pl(0, [d - 2 * A, h - 2 * A], [xl, h / 2, 0], [0, Math.PI / 2, 0])}
        </group>
      )}

      {/* 1: marco de puerta (+x) */}
      {sd.right && (
        <group position={[slide(P[1]), 0, 0]} visible={P[1] > 0.001}>
          {[-1, 1].map((s) => (
            <Bx key={s} p={[xr, h / 2, s * (d / 2 - A / 2)]} s={[A, h, A]} m={R.f1} />
          ))}
          {[-1, 1].map((s) => (
            <Bx key={"o" + s} p={[xr, doorH / 2, s * (doorW / 2 + A / 2)]} s={[A, doorH, A]} m={R.f1} />
          ))}
          <Bx p={[xr, A / 2, 0]} s={[A, A, d]} m={R.f1} />
          <Bx p={[xr, yTop, 0]} s={[A, A, d]} m={R.f1} />
          <Bx p={[xr, doorH + A / 2, 0]} s={[A, A, d]} m={R.f1} />
          {[-1, 1].map((s) => (
            <React.Fragment key={"s" + s}>{pl(1, [stripW, h - 2 * A], [xr, h / 2, s * stripZ], [0, Math.PI / 2, 0])}</React.Fragment>
          ))}
          {pl(1, [doorW, h - doorH - 2 * A], [xr, (doorH + A + h - A) / 2, 0], [0, Math.PI / 2, 0])}
        </group>
      )}

      {/* 2: puerta con ventana y manija, bisagra en z = +doorW/2 */}
      {sd.right && (
        <group position={[xr + slide(P[2]), 0, doorW / 2]} visible={P[2] > 0.001}>
          <group rotation={[0, hingeAng, 0]}>
            {[0.015, -doorW + 0.015].map((z) => (
              <Bx key={z} p={[0, 0.02 + dh / 2, z]} s={[A, dh, A]} m={R.f2} />
            ))}
            <Bx p={[0, 0.02 + dh - A / 2, -doorW / 2]} s={[A, A, doorW]} m={R.f2} />
            <Bx p={[0, 0.02 + A / 2, -doorW / 2]} s={[A, A, doorW]} m={R.f2} />
            <Bx p={[0, 0.02 + A + 0.17, -doorW / 2]} s={[0.012, 0.34, doorW - 2 * A]} m={R.kick} />
            {pl(2, [doorW - 2 * A, dh - 2 * A - 0.34], [0, 0.02 + A + 0.34 + (dh - 2 * A - 0.34) / 2, -doorW / 2], [0, Math.PI / 2, 0])}
            <Cy p={[0.045, 1.0, -doorW + 0.075]} r={[0.012, 0.012, 0.2]} m={R.f2} seg={12} />
            <Bx p={[0.025, 0.92, -doorW + 0.075]} s={[0.04, 0.02, 0.02]} m={R.f2} />
            <Bx p={[0.025, 1.08, -doorW + 0.075]} s={[0.04, 0.02, 0.02]} m={R.f2} />
          </group>
        </group>
      )}

      {/* 3 y 4: techo en dos paneles con collar en el ducto de salida */}
      {sd.roof &&
        ([3, 4] as const).map((k) => {
          const s = k === 3 ? -1 : 1;
          return (
            <group key={k} position={[0, slide(P[k]), 0]} visible={P[k] > 0.001}>
              <Bx p={[0, yTop, s * (d / 2 - A / 2)]} s={[w, A, A]} m={fm[k]} />
              {[-1, 1].map((sx) => (
                <Bx key={sx} p={[(sx * (w / 2 + rr)) / 2, yTop, 0]} s={[w / 2 - rr, A, A]} m={fm[k]} />
              ))}
              <mesh position={[0, h - 0.008, 0]} rotation={[Math.PI / 2, 0, 0]} geometry={k === 3 ? R.roofA : R.roofB} material={pm[k]} renderOrder={2} />
              {k === 3 && (
                <group position={[0, h, 0]}>
                  <Cy p={[0, 0.03, 0]} r={[rr, rr, 0.08]} m={R.f3} seg={40} open />
                  <mesh position={[0, 0.07, 0]} rotation={[Math.PI / 2, 0, 0]} material={R.f3} castShadow>
                    <torusGeometry args={[rr, 0.012, 8, 40]} />
                  </mesh>
                </group>
              )}
            </group>
          );
        })}

      {/* back / front opcionales */}
      {sd.back && (
        <group position={[0, 0, -slide(P[1])]} visible={P[1] > 0.001}>
          <Bx p={[0, A / 2, -d / 2 + A / 2]} s={[w, A, A]} m={R.f1} />
          <Bx p={[0, yTop, -d / 2 + A / 2]} s={[w, A, A]} m={R.f1} />
          {pl(1, [w - 2 * A, h - 2 * A], [0, h / 2, -d / 2 + A / 2], [0, 0, 0])}
        </group>
      )}
      {sd.front && (
        <group position={[0, 0, slide(P[3])]} visible={P[3] > 0.001}>
          <Bx p={[0, A / 2, d / 2 - A / 2]} s={[w, A, A]} m={R.f3} />
          <Bx p={[0, yTop, d / 2 - A / 2]} s={[w, A, A]} m={R.f3} />
          {pl(3, [w - 2 * A, h - 2 * A], [0, h / 2, d / 2 - A / 2], [0, 0, 0])}
        </group>
      )}
    </group>
  );
};

/* ----------------------------------------------------------------------------------------------- Crac3D */

export type Crac3DProps = {
  position?: V3;
  rotationY?: number;
  /** 0..1: el panel lateral +x se desliza 0.5 m y se desvanece */
  cutaway?: number;
  /** giro de la turbina (rad) */
  fan?: number;
  /** 0..1: aletas del serpentín frías (cian + escarcha) */
  coil?: number;
  /** 0..1: brillo de la pantalla frontal */
  display?: number;
  /** 0..1: LEDs de la caja eléctrica */
  power?: number;
};

export const Crac3D: React.FC<Crac3DProps> = ({ position = [0, 0, 0], rotationY = 0, cutaway = 0, fan = 0, coil = 0, display = 1, power = 1 }) => {
  const eco = isEco();
  const H = 1.95;
  const fins = getFins();
  const pleats = getPleats();
  const frost = getFrost(eco);
  const bars = getBars();
  const rows = Math.max(4, 2 * Math.round(qn(12) / 2));
  const nBlade = qn(24);
  const nSlat = qn(14);
  const nSlot = qn(12);
  const L = Math.hypot(0.95, 0.33);
  const R = useDisposables(
    () => ({
      shell: std("#d9dde2", 0.5, 0.05),
      side: std("#d9dde2", 0.5, 0.05, { transparent: true }),
      dark: std("#14161a", 0.7, 0.2),
      plinth: std("#8f969d", 0.6, 0.3),
      steel: std("#9aa3aa", 0.4, 0.7),
      copper: std("#b86f3a", 0.3, 0.9),
      comp: std("#2f3b47", 0.45, 0.5),
      box: std("#aab0b6", 0.5, 0.3),
      water: std("#4a7f9e", 0.1, 0, { transparent: true, opacity: 0.6 }),
      filter: new THREE.MeshStandardMaterial({ map: pleats, roughness: 0.95, metalness: 0 }),
      fin: new THREE.MeshStandardMaterial({ color: "#7d8a92", map: fins, roughness: 0.5, metalness: 0.3, emissive: "#7fe8ff", emissiveMap: fins, emissiveIntensity: 0 }),
      frost: eco ? new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, toneMapped: false }) : new THREE.MeshBasicMaterial({ map: frost, color: "#ffffff", transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      disp: new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#ffffff", emissiveMap: bars, emissiveIntensity: 0 }),
      ledG: new THREE.MeshBasicMaterial({ color: "#44ff88", toneMapped: false }),
      ledO: new THREE.MeshBasicMaterial({ color: "#ffaa33", toneMapped: false }),
      bladeM: std("#3b434b", 0.4, 0.7),
      bladeG: new THREE.BoxGeometry(0.4, 0.07, 0.012),
      tubeG: new THREE.CylinderGeometry(0.009, 0.009, 0.74, 8),
      uG: new THREE.TorusGeometry((L / rows) / 2, 0.009, 8, 16, Math.PI),
      slatG: new THREE.BoxGeometry(0.7, (0.37 / nSlat) * 0.6, 0.03),
      slotG: new THREE.PlaneGeometry(0.6, 0.02).rotateX(-Math.PI / 2),
    }),
    [eco, rows, nSlat, L],
  );
  const e = sstep(cutaway);
  R.side.opacity = 1 - e;
  R.fin.emissiveIntensity = 0.9 * coil;
  R.frost.opacity = (eco ? 0.18 : 0.85) * coil;
  R.disp.emissiveIntensity = 2 * display;
  R.ledG.color.set("#44ff88").multiplyScalar(power);
  R.ledO.color.set("#ffaa33").multiplyScalar(power);

  const bladeRef = useRef<THREE.InstancedMesh>(null);
  const tubeRef = useRef<THREE.InstancedMesh>(null);
  const uRef = useRef<THREE.InstancedMesh>(null);
  const slatRef = useRef<THREE.InstancedMesh>(null);
  const slotRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const eu = new THREE.Euler();
    const b = bladeRef.current;
    if (b)
      for (let i = 0; i < nBlade; i++) {
        const a = (i / nBlade) * Math.PI * 2;
        q.setFromEuler(eu.set(a + 0.35, 0, 0));
        m.compose(new THREE.Vector3(0, Math.cos(a) * 0.125, Math.sin(a) * 0.125), q, one);
        b.setMatrixAt(i, m);
      }
    if (b) b.instanceMatrix.needsUpdate = true;
    const t = tubeRef.current;
    const u = uRef.current;
    let ti = 0;
    let ui = 0;
    [1, -1].forEach((j) => {
      const alpha = -j * Math.atan(0.33 / 0.95);
      for (let i = 0; i < rows; i++) {
        const f = (i + 0.5) / rows;
        if (t) {
          q.setFromEuler(eu.set(0, 0, Math.PI / 2));
          m.compose(new THREE.Vector3(0, 0.6 + f * 0.95, j * 0.33 * (1 - f)), q, one);
          t.setMatrixAt(ti++, m);
        }
        if (i % 2 === 0 && u) {
          const fm = (i + 1) / rows;
          q.setFromEuler(eu.set(alpha, 0, 0));
          const qz = new THREE.Quaternion().setFromEuler(eu.clone().set(0, 0, -Math.PI / 2));
          q.multiply(qz);
          m.compose(new THREE.Vector3(0.37, 0.6 + fm * 0.95, j * 0.33 * (1 - fm)), q, one);
          u.setMatrixAt(ui++, m);
        }
      }
    });
    if (t) t.instanceMatrix.needsUpdate = true;
    if (u) {
      u.count = ui;
      u.instanceMatrix.needsUpdate = true;
    }
    const s = slatRef.current;
    if (s)
      for (let i = 0; i < nSlat; i++) {
        q.setFromEuler(eu.set(-0.5, 0, 0));
        m.compose(new THREE.Vector3(0, 0.08 + ((i + 0.5) * 0.37) / nSlat, 0.432), q, one);
        s.setMatrixAt(i, m);
      }
    if (s) s.instanceMatrix.needsUpdate = true;
    const o = slotRef.current;
    if (o)
      for (let i = 0; i < nSlot; i++) {
        m.compose(new THREE.Vector3(0, H + 0.0015, -0.36 + ((i + 0.5) * 0.72) / nSlot), new THREE.Quaternion(), one);
        o.setMatrixAt(i, m);
      }
    if (o) o.instanceMatrix.needsUpdate = true;
  }, [rows, nBlade, nSlat, nSlot]);

  const alphaFor = (j: number) => -j * Math.atan(0.33 / 0.95);
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* gabinete */}
      <Bx p={[0, H / 2, -0.415]} s={[0.85, H, 0.02]} m={R.shell} />
      <Bx p={[-0.415, H / 2, 0]} s={[0.02, H, 0.85]} m={R.shell} />
      <Bx p={[0, 0.04, 0]} s={[0.85, 0.08, 0.85]} m={R.plinth} />
      <Bx p={[0, H - 0.01, 0]} s={[0.85, 0.02, 0.85]} m={R.shell} />
      <Bx p={[0, 1.015, 0.415]} s={[0.85, H - 0.08, 0.02]} m={R.shell} />
      <instancedMesh ref={slotRef} args={[R.slotG, R.dark, nSlot]} frustumCulled={false} />
      {/* puerta: bisagras, manija, rejilla de inyección, pantalla */}
      {[0.4, 1.0, 1.6].map((y) => (
        <Cy key={y} p={[-0.43, y, 0.43]} r={[0.012, 0.012, 0.1]} m={R.steel} seg={10} />
      ))}
      <Bx p={[0.34, 1.0, 0.44]} s={[0.03, 0.2, 0.02]} m={R.steel} />
      <Bx p={[0, 0.265, 0.4265]} s={[0.7, 0.4, 0.003]} m={R.dark} cast={false} />
      <instancedMesh ref={slatRef} args={[R.slatG, R.shell, nSlat]} frustumCulled={false} castShadow />
      <Bx p={[0.18, 1.5, 0.427]} s={[0.22, 0.14, 0.01]} m={R.dark} />
      <mesh position={[0.18, 1.5, 0.433]} material={R.disp}>
        <planeGeometry args={[0.18, 0.1]} />
      </mesh>

      {/* panel lateral +x */}
      <group position={[0.415 + 0.5 * e, H / 2, 0]} visible={e < 0.999}>
        <mesh material={R.side} castShadow={e < 0.05} receiveShadow>
          <boxGeometry args={[0.02, H, 0.85]} />
        </mesh>
      </group>

      {/* interior */}
      <Bx p={[0, 1.72, 0]} s={[0.78, 0.1, 0.78]} m={R.filter} />
      {[1, -1].map((j) => (
        <group key={j}>
          <mesh position={[0, 1.075, j * 0.165]} rotation={[alphaFor(j), 0, 0]} material={R.fin} castShadow receiveShadow>
            <boxGeometry args={[0.7, L, 0.012]} />
          </mesh>
          <mesh position={[0, 1.075, j * 0.165]} rotation={[alphaFor(j), 0, 0]} material={R.frost} renderOrder={3}>
            <group />
            <planeGeometry args={[0.7, L]} />
          </mesh>
        </group>
      ))}
      <instancedMesh ref={tubeRef} args={[R.tubeG, R.copper, rows * 2]} frustumCulled={false} castShadow />
      <instancedMesh ref={uRef} args={[R.uG, R.copper, rows]} frustumCulled={false} castShadow />
      {/* bandeja de condensado */}
      <Bx p={[0, 0.545, 0]} s={[0.76, 0.02, 0.76]} m={R.steel} />
      {[-1, 1].map((s) => (
        <React.Fragment key={s}>
          <Bx p={[s * 0.38, 0.575, 0]} s={[0.012, 0.04, 0.76]} m={R.steel} />
          <Bx p={[0, 0.575, s * 0.38]} s={[0.76, 0.04, 0.012]} m={R.steel} />
        </React.Fragment>
      ))}
      <mesh position={[0, 0.557, 0]} material={R.water} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.74, 0.74]} />
      </mesh>
      {/* turbina */}
      <group position={[0, 0.29, 0.1]} rotation={[fan, 0, 0]}>
        <instancedMesh ref={bladeRef} args={[R.bladeG, R.bladeM, nBlade]} frustumCulled={false} castShadow />
        <Cy r={[0.04, 0.04, 0.42]} rot={[0, 0, Math.PI / 2]} m={R.steel} seg={16} />
        {[-0.205, 0.205].map((x) => (
          <mesh key={x} position={[x, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={R.bladeM}>
            <ringGeometry args={[0.1, 0.17, 32]} />
          </mesh>
        ))}
      </group>
      {/* compresor y caja eléctrica */}
      <Cy p={[-0.2, 0.21, -0.27]} r={[0.1, 0.1, 0.38]} m={R.comp} seg={28} />
      <mesh position={[-0.2, 0.4, -0.27]} material={R.comp} castShadow>
        <sphereGeometry args={[0.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <Cy p={[-0.2, 0.52, -0.27]} r={[0.01, 0.01, 0.1]} m={R.copper} seg={8} />
      <Bx p={[0.25, 0.35, -0.36]} s={[0.26, 0.36, 0.08]} m={R.box} />
      <Bx p={[0.2, 0.46, -0.318]} s={[0.025, 0.025, 0.006]} m={R.ledG} cast={false} />
      <Bx p={[0.25, 0.46, -0.318]} s={[0.025, 0.025, 0.006]} m={R.ledO} cast={false} />
      <Bx p={[0.3, 0.46, -0.318]} s={[0.025, 0.025, 0.006]} m={R.ledG} cast={false} />
    </group>
  );
};

/* ----------------------------------------------------------------------------------------------- HairDryer3D */

export type HairDryer3DProps = {
  position?: V3;
  rotation?: V3;
  /** 0..1: anillo de la boquilla encendido + vibración */
  on?: number;
  color?: string;
  t?: number;
};

export const HairDryer3D: React.FC<HairDryer3DProps> = ({ position = [0, 0, 0], rotation = [0, 0, 0], on = 0, color = "#e8e4f0", t = 0 }) => {
  const eco = isEco();
  const R = useDisposables(
    () => ({
      body: new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, metalness: 0.05, clearcoat: eco ? 0 : 1, clearcoatRoughness: 0.08 }),
      dark: std("#23252b", 0.5, 0.2),
      ring: new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#ff7a2a", emissiveIntensity: 0 }),
      cord: std("#17181c", 0.6, 0),
      cordG: new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0.02), new THREE.Vector3(0, -0.035, -0.02), new THREE.Vector3(0, -0.05, -0.09), new THREE.Vector3(0, -0.03, -0.17)]), 16, 0.006, 8, false),
    }),
    [color, eco],
  );
  R.ring.emissiveIntensity = 2.5 * on;
  const vib = 0.0015 * on * Math.sin(t * Math.PI * 2 * 19);
  return (
    <group position={position} rotation={rotation}>
      <group position={[0, vib, 0]}>
        <Cy p={[0, 0.135, 0.065]} r={[0.0425, 0.0425, 0.21]} rot={[Math.PI / 2, 0, 0]} m={R.body} seg={32} />
        <Cy p={[0, 0.135, 0.205]} r={[0.033, 0.0425, 0.07]} rot={[Math.PI / 2, 0, 0]} m={R.body} seg={32} />
        <mesh position={[0, 0.135, 0.2415]} material={R.ring}>
          <circleGeometry args={[0.029, 32]} />
        </mesh>
        <mesh position={[0, 0.135, 0.2418]} material={R.dark}>
          <ringGeometry args={[0.029, 0.034, 32]} />
        </mesh>
        <Cy p={[0, 0.135, -0.045]} r={[0.0435, 0.0435, 0.02]} rot={[Math.PI / 2, 0, 0]} m={R.dark} seg={32} />
        <Bx p={[0, 0.135, -0.057]} s={[0.07, 0.004, 0.003]} m={R.body} cast={false} />
        <Bx p={[0, 0.135, -0.057]} s={[0.004, 0.07, 0.003]} m={R.body} cast={false} />
        <Cy p={[0, 0.062, 0.02]} r={[0.02, 0.018, 0.13]} m={R.body} seg={20} />
        <Bx p={[0, 0.18, 0.02]} s={[0.02, 0.008, 0.03]} m={R.dark} />
        <mesh geometry={R.cordG} material={R.cord} castShadow />
      </group>
    </group>
  );
};

/* ----------------------------------------------------------------------------------------------- Cable3D / Duct3D */

type TubeData = { geo: THREE.BufferGeometry; curve: THREE.CatmullRomCurve3; frames: { tangents: THREE.Vector3[]; normals: THREE.Vector3[]; binormals: THREE.Vector3[] }; length: number };

/** Tubo propio (redondo suave o cuadrado plano). Los índices/vértices van en orden de segmento: setDrawRange hace crecer el tubo. */
const buildTube = (pts: V3[], radius: number, segments: number, radial: number, square: boolean): TubeData => {
  const curve = new THREE.CatmullRomCurve3(
    pts.map((p) => new THREE.Vector3(...p)),
    false,
    "centripetal",
    0.5,
  );
  const fr = curve.computeFrenetFrames(segments, false);
  const P = Array.from({ length: segments + 1 }, (_, i) => curve.getPointAt(i / segments));
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const dir = (i: number, a: number) => new THREE.Vector3().addScaledVector(fr.normals[i], Math.cos(a)).addScaledVector(fr.binormals[i], Math.sin(a));
  if (!square) {
    for (let i = 0; i <= segments; i++)
      for (let j = 0; j <= radial; j++) {
        const dv = dir(i, (j / radial) * Math.PI * 2);
        pos.push(P[i].x + radius * dv.x, P[i].y + radius * dv.y, P[i].z + radius * dv.z);
        nor.push(dv.x, dv.y, dv.z);
        uv.push(i / segments, j / radial);
      }
    for (let i = 0; i < segments; i++)
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = (i + 1) * (radial + 1) + j;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
  } else {
    // cuatro caras con normales propias; esquinas a 45° y radio r*sqrt2 (lado = 2r)
    let v = 0;
    for (let i = 0; i < segments; i++)
      for (let j = 0; j < 4; j++) {
        const a0 = Math.PI / 4 + (j * Math.PI) / 2;
        const a1 = a0 + Math.PI / 2;
        const rc = radius * Math.SQRT2;
        const c: [number, number, number, number][] = [
          [i, a0, 0, 0],
          [i, a1, 0, 1],
          [i + 1, a0, 1, 0],
          [i + 1, a1, 1, 1],
        ];
        c.forEach(([ii, a, u, w]) => {
          const dv = dir(ii, a);
          pos.push(P[ii].x + rc * dv.x, P[ii].y + rc * dv.y, P[ii].z + rc * dv.z);
          const n = dir(i, a0 + Math.PI / 4);
          nor.push(n.x, n.y, n.z);
          uv.push((i + u) / segments, w);
        });
        idx.push(v, v + 2, v + 1, v + 2, v + 3, v + 1);
        v += 4;
      }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return { geo, curve, frames: { tangents: fr.tangents, normals: fr.normals, binormals: fr.binormals }, length: curve.getLength() };
};

/** La geometría solo depende de points/radius/segments/square: grow y heat nunca la recrean. */
const useTube = (points: V3[], radius: number, segmentsProp: number | undefined, radial: number, square: boolean) => {
  const segments = segmentsProp ?? clamp(qn(64), 32, 160);
  const key = JSON.stringify(points) + "|" + radius + "|" + segments + "|" + radial + "|" + (square ? 1 : 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => buildTube(points, radius, segments, radial, square), [key]);
  useEffect(() => () => data.geo.dispose(), [data]);
  return { data, segments };
};

const HEAT_A = new THREE.Color("#ff7a2a");
const HEAT_B = new THREE.Color("#ffd0a0");

export type Cable3DProps = {
  points: V3[];
  radius?: number;
  /** 0..1: crece desde el primer punto */
  grow?: number;
  color?: string;
  /** 0..1: 0 nada, 0.5 naranja, 1 al rojo-blanco */
  heat?: number;
  segments?: number;
};

export const Cable3D: React.FC<Cable3DProps> = ({ points, radius = 0.025, grow = 1, color = "#1d1f24", heat = 0, segments }) => {
  const { data, segments: seg } = useTube(points, radius, segments, 10, false);
  const R = useDisposables(() => ({ mat: new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, emissive: "#000000", emissiveIntensity: 0, side: THREE.DoubleSide }) }), [color]);
  data.geo.setDrawRange(0, Math.floor(clamp01(grow) * seg) * 10 * 6);
  const h = clamp01(heat);
  if (h <= 0) R.mat.emissiveIntensity = 0;
  else if (h <= 0.5) {
    R.mat.emissive.copy(HEAT_A);
    R.mat.emissiveIntensity = mixN(0, 1.2, h / 0.5);
  } else {
    R.mat.emissive.copy(HEAT_A).lerp(HEAT_B, (h - 0.5) / 0.5);
    R.mat.emissiveIntensity = mixN(1.2, 3.5, (h - 0.5) / 0.5);
  }
  return <mesh geometry={data.geo} material={R.mat} castShadow receiveShadow frustumCulled={false} />;
};

export type Duct3DProps = {
  points: V3[];
  radius?: number;
  /** sección cuadrada (lado 2*radius) */
  square?: boolean;
  grow?: number;
  color?: string;
  /** 0..1: tinte naranja emissive */
  heat?: number;
};

export const Duct3D: React.FC<Duct3DProps> = ({ points, radius = 0.15, square = false, grow = 1, color = "#aeb6bd", heat = 0 }) => {
  const eco = isEco();
  const radial = square ? 4 : 32;
  const { data, segments: seg } = useTube(points, radius, undefined, radial, square);
  const clamps = useMemo(() => {
    const out: { t: number; m: THREE.Matrix4 }[] = [];
    for (let s = 0.5; s < data.length - 0.1; s += 1) {
      const t = data.curve.getUtoTmapping(0, s);
      const i = clamp(Math.round(t * seg), 0, seg);
      const T = data.frames.tangents[i];
      const N = data.frames.normals[i];
      const B = data.frames.binormals[i];
      out.push({ t, m: new THREE.Matrix4().makeBasis(N, B, T).setPosition(data.curve.getPointAt(s / data.length)) });
    }
    return out;
  }, [data, seg]);
  const R = useDisposables(() => {
    let ringG: THREE.BufferGeometry;
    if (square) {
      const o = radius * 1.01 + 0.02;
      const hh = radius * 1.01;
      const sh = new THREE.Shape([new THREE.Vector2(-o, -o), new THREE.Vector2(o, -o), new THREE.Vector2(o, o), new THREE.Vector2(-o, o)]);
      sh.holes.push(new THREE.Path([new THREE.Vector2(-hh, -hh), new THREE.Vector2(-hh, hh), new THREE.Vector2(hh, hh), new THREE.Vector2(hh, -hh)]));
      ringG = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false }).translate(0, 0, -0.02);
    } else ringG = new THREE.TorusGeometry(radius * 1.03, 0.014, 8, 40);
    return {
      mat: new THREE.MeshStandardMaterial({ color, metalness: eco ? 0.5 : 0.8, roughness: 0.4, emissive: "#ff6a20", emissiveIntensity: 0, side: THREE.DoubleSide }),
      clampM: std("#5b636a", 0.4, 0.8),
      ringG,
    };
  }, [square, radius, color, eco]);
  const cRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const c = cRef.current;
    if (!c) return;
    clamps.forEach((e, i) => c.setMatrixAt(i, e.m));
    c.instanceMatrix.needsUpdate = true;
  }, [clamps, R]);
  const g = clamp01(grow);
  useLayoutEffect(() => {
    const c = cRef.current;
    if (c) c.count = clamps.filter((e) => e.t <= g).length;
  });
  data.geo.setDrawRange(0, Math.floor(g * seg) * radial * 6);
  R.mat.emissiveIntensity = 1.4 * clamp01(heat);
  return (
    <group>
      <mesh geometry={data.geo} material={R.mat} castShadow receiveShadow frustumCulled={false} />
      <instancedMesh key={clamps.length + (square ? "s" : "r")} ref={cRef} args={[R.ringG, R.clampM, Math.max(1, clamps.length)]} frustumCulled={false} castShadow />
    </group>
  );
};
