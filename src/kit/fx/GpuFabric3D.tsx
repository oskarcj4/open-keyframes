import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { hash } from "../anim";
import { getQuality, qn } from "../quality";

/**
 * Dos visualizaciones de como se usan las GPUs, dentro de un <Stage3D> (no crea canvas ni luces):
 * - MigSplit3D: un dado que se parte en 7 rebanadas (computo + su memoria) con jaulas de luz.
 * - LinkTube3D / NvLinkMesh3D: tubos de luz con rayas que corren (NVLink) y la malla 8 x 4.
 * Todo es funcion de las props (t, split, progress...): los valores por frame se escriben en el
 * cuerpo del render o en useLayoutEffect, nunca acumulan estado, asi Remotion puede renderizar
 * frames sueltos. Las jaulas son UNA InstancedMesh y los tubos usan texturas DataTexture
 * procedurales (sin canvas 2D ni archivos).
 */

type V3 = [number, number, number];

export const MIG_COLORS = ["#3ad1ff", "#38e38d", "#ffd23f", "#ff8a3d", "#ff4f8b", "#a98bff", "#f2f5ff"];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ───────────────────────── MIG ─────────────────────────

const DIE_W = 0.032;
const WS = DIE_W / 7;
const DIE_Y = 0.016;
const WALL_H = 0.011;
const HBM_POS: V3[] = [-0.0255, 0.0255].flatMap((x) => [-0.0115, 0, 0.0115].map((z) => [x, DIE_Y, z] as V3));

/** Centro superior de cada jaula (coordenadas locales, antes de position/rotation/scale). */
export const migSliceAnchors = (split: number, walls: number): V3[] =>
  Array.from({ length: 7 }, (_, i) => [(i - 3) * (WS + split * 0.0032), DIE_Y + split * 0.0025 + WALL_H * walls + 0.002, 0] as V3);

/** Textura de la jaula: lineas horizontales finas + reticula hexagonal tenue (alpha). Teselable. */
const makeCageMap = () => {
  const W = 64;
  const H = 64;
  const s = W / 3; // radio del hexagono: periodo en x = 3s, en y = sqrt(3)s
  const py = Math.sqrt(3) * s;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5;
      const qy = ((y + 0.5) / H) * py;
      // distancia al borde del hexagono mas cercano (hexagonos de punta plana)
      let hmin = 1e9;
      const i0 = Math.floor(px / (1.5 * s));
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        const cx = 1.5 * s * i;
        const j0 = Math.floor(qy / py - 0.5 * (i & 1));
        for (let j = j0 - 1; j <= j0 + 1; j++) {
          const cy = py * (j + 0.5 * (((i % 2) + 2) % 2));
          const dx = Math.abs(px - cx);
          const dy = Math.abs(qy - cy);
          hmin = Math.min(hmin, Math.max(dx * 0.866 + dy * 0.5, dy));
        }
      }
      const edge = 1 - smooth(0, 1.6, Math.abs(hmin - 0.866 * s));
      const row = y % 4;
      const line = row === 0 ? 1 : row === 1 || row === 3 ? 0.25 : 0;
      const n = 0.9 + 0.1 * hash(x * 7 + y * 131);
      const a = clamp(Math.max(line * 0.75, edge * 0.4) * n);
      const k = (y * W + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = 255;
      data[k + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.repeat.set(2, 3);
  tex.needsUpdate = true;
  return tex;
};

/** Degradado vertical (canal G): brillante en la base, se apaga arriba. */
const makeGradient = () => {
  const H = 64;
  const data = new Uint8Array(4 * H * 4);
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const g = Math.round(255 * Math.pow(1 - v, 1.6) * 0.95 + 255 * 0.02);
    for (let x = 0; x < 4; x++) {
      const k = (y * 4 + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = g;
      data[k + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, 4, H, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
};

export type MigSplit3DProps = {
  position?: V3;
  rotation?: V3;
  scale?: number;
  split?: number;
  lit?: number;
  walls?: number;
  colors?: string[];
  busy?: number[];
  t?: number;
};

export const MigSplit3D: React.FC<MigSplit3DProps> = ({
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  split = 0,
  lit = 0,
  walls = 0,
  colors = MIG_COLORS,
  busy = [],
  t = 0,
}) => {
  const eco = getQuality().level === "eco";
  const gap = split * 0.0032;
  const yS = DIE_Y + split * 0.0025;

  const res = useMemo(() => {
    const geoC = new THREE.BoxGeometry(WS * 0.92, 0.002, 0.02);
    const geoM = new THREE.BoxGeometry(WS * 0.92, 0.0016, 0.006);
    const geoH = new THREE.BoxGeometry(0.011, 0.002, 0.008);
    const geoW = new THREE.PlaneGeometry(1, 1);
    geoW.translate(0, 0.5, 0);
    const matH = new THREE.MeshStandardMaterial({ color: "#2b3447", metalness: 0.55, roughness: 0.4, transparent: true });
    const cMats = Array.from({ length: 7 }, () => new THREE.MeshStandardMaterial({ color: "#232b3d", metalness: 0.55, roughness: 0.34 }));
    const mMats = Array.from({ length: 7 }, () => new THREE.MeshStandardMaterial({ color: "#2f3a52", metalness: 0.5, roughness: 0.38 }));
    const map = eco ? null : makeCageMap();
    const alphaMap = makeGradient();
    const matW = new THREE.MeshBasicMaterial({
      map,
      alphaMap,
      transparent: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
      depthWrite: false,
      opacity: 0.95,
    });
    return { geoC, geoM, geoH, geoW, matH, cMats, mMats, map, alphaMap, matW };
  }, [eco]);

  useLayoutEffect(
    () => () => {
      res.geoC.dispose();
      res.geoM.dispose();
      res.geoH.dispose();
      res.geoW.dispose();
      res.matH.dispose();
      res.cMats.forEach((m) => m.dispose());
      res.mMats.forEach((m) => m.dispose());
      res.matW.dispose();
      res.map?.dispose();
      res.alphaMap.dispose();
    },
    [res]
  );

  // El campo de fuerza "corre": map.offset en el cuerpo del render (las jaulas de eco no animan).
  if (res.map) res.map.offset.y = -t * 0.5;
  res.matH.opacity = 1 - split;

  const wallsRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpC = useMemo(() => new THREE.Color(), []);
  // Matrices y color por instancia: cada render, en layout effect (nunca en useEffect).
  useLayoutEffect(() => {
    const im = wallsRef.current;
    if (!im) return;
    const h = Math.max(1e-5, WALL_H * walls);
    for (let i = 0; i < 7; i++) {
      const xi = (i - 3) * (WS + gap);
      tmpC.set(colors[i % colors.length]);
      for (let k = 0; k < 4; k++) {
        const side = k % 2 === 0 ? -1 : 1;
        if (k < 2) {
          dummy.position.set(xi + side * (WS / 2 + gap * 0.45), yS, 0);
          dummy.rotation.set(0, Math.PI / 2, 0);
          dummy.scale.set(0.029, h, 1);
        } else {
          dummy.position.set(xi, yS, side * 0.0145);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(WS + gap * 0.9, h, 1);
        }
        dummy.updateMatrix();
        im.setMatrixAt(i * 4 + k, dummy.matrix);
        im.setColorAt(i * 4 + k, tmpC);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  });

  // Emisivo por rebanada (propiedades de material escritas en el cuerpo del render).
  for (let i = 0; i < 7; i++) {
    const c = colors[i % colors.length];
    const lit_i = clamp(lit * 7 - i, 0, 1);
    const b = busy[i] ?? 0;
    const e = (0.15 + 2.2 * lit_i) * (1 + 0.35 * b * (0.5 + 0.5 * Math.sin(t * 6 + i)));
    res.cMats[i].emissive.set(c);
    res.cMats[i].emissiveIntensity = e;
    res.mMats[i].emissive.set(c);
    res.mMats[i].emissiveIntensity = e * 0.75;
  }

  return (
    <group position={position} rotation={rotation} scale={scale}>
      {split < 0.99 &&
        HBM_POS.map((p, i) => <mesh key={i} position={p} geometry={res.geoH} material={res.matH} />)}
      {Array.from({ length: 7 }, (_, i) => {
        const xi = (i - 3) * (WS + gap);
        return (
          <group key={i} position={[xi, yS, 0]}>
            <mesh position={[0, 0, -0.004]} geometry={res.geoC} material={res.cMats[i]} />
            <mesh position={[0, 0, 0.011]} geometry={res.geoM} material={res.mMats[i]} />
          </group>
        );
      })}
      <instancedMesh
        ref={wallsRef}
        args={[res.geoW, res.matW, 28]}
        visible={walls >= 0.01}
        frustumCulled={false}
        renderOrder={5}
      />
    </group>
  );
};

// ───────────────────────── NVLink ─────────────────────────

const quadCurve = (from: V3, to: V3, arc?: number) => {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const len = a.distanceTo(b);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  mid.y += arc ?? 0.25 * len;
  return { curve: new THREE.QuadraticBezierCurve3(a, mid, b), len };
};

/** Polilineas muestreadas de las mismas curvas de NvLinkMesh3D; indice = n*hubs.length + h. */
export const nvlinkCurves = (nodes: V3[], hubs: V3[], arc = 0.06, samples = 24): V3[][] => {
  const out: V3[][] = [];
  for (const n of nodes)
    for (const h of hubs) {
      const { curve } = quadCurve(n, h, arc);
      out.push(curve.getPoints(Math.max(1, samples - 1)).map((p) => [p.x, p.y, p.z] as V3));
    }
  return out;
};

/** Raya: 1-2 guiones con cola (la cabeza apunta a +u, de from a to) sobre una base tenue. */
const makeStripeMap = () => {
  const W = 64;
  const H = 4;
  const data = new Uint8Array(W * H * 4);
  for (let x = 0; x < W; x++) {
    const u = x / W;
    const d1 = u > 0.08 && u < 0.4 ? Math.pow((u - 0.08) / 0.32, 1.5) : 0;
    const d2 = u > 0.6 && u < 0.72 ? 0.45 * ((u - 0.6) / 0.12) : 0;
    const a = clamp(0.14 + Math.max(d1, d2));
    for (let y = 0; y < H; y++) {
      const k = (y * W + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = 255;
      data[k + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
};

export type LinkTube3DProps = {
  from: V3;
  to: V3;
  arc?: number;
  radius?: number;
  color?: string;
  progress?: number;
  flow?: number;
  t?: number;
  stripe?: number;
  opacity?: number;
  glow?: number;
  halo?: boolean;
};

const RADIAL = 8;

export const LinkTube3D: React.FC<LinkTube3DProps> = ({
  from,
  to,
  arc,
  radius = 0.0025,
  color = "#7cf3ff",
  progress = 1,
  flow = 0,
  t = 0,
  stripe = 0.02,
  opacity = 1,
  glow = 1.6,
  halo,
}) => {
  const eco = getQuality().level === "eco";
  const withHalo = (halo ?? true) && !eco;
  const key = `${from.join(",")}|${to.join(",")}|${arc}|${radius}|${withHalo}`;

  const res = useMemo(() => {
    const { curve, len } = quadCurve(from, to, arc);
    const tubular = clamp(qn(48), 24, 96);
    const geo = new THREE.TubeGeometry(curve, tubular, radius, RADIAL, false);
    const map = makeStripeMap();
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false });
    const hGeo = withHalo ? new THREE.TubeGeometry(curve, tubular, radius * 3, RADIAL, false) : null;
    const hMat = withHalo ? new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false }) : null;
    return { geo, map, mat, hGeo, hMat, len, tubular };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useLayoutEffect(
    () => () => {
      res.geo.dispose();
      res.map.dispose();
      res.mat.dispose();
      res.hGeo?.dispose();
      res.hMat?.dispose();
    },
    [res]
  );

  // Todo por frame, en el cuerpo del render.
  const col = new THREE.Color(color).multiplyScalar(glow);
  res.map.repeat.x = res.len / stripe;
  const off = -((t * flow) / stripe);
  res.map.offset.x = off - Math.floor(off);
  res.mat.color.copy(col);
  res.mat.opacity = opacity;
  const segs = Math.floor(clamp(progress) * res.tubular + 1e-6);
  const count = segs * RADIAL * 6;
  res.geo.setDrawRange(0, count);
  res.hGeo?.setDrawRange(0, count);
  if (res.hMat) {
    res.hMat.color.copy(col);
    res.hMat.opacity = 0.25 * opacity;
  }
  const vis = segs > 0 && opacity > 0.001;

  return (
    <group visible={vis}>
      <mesh geometry={res.geo} material={res.mat} frustumCulled={false} renderOrder={6} />
      {res.hGeo && res.hMat && <mesh geometry={res.hGeo} material={res.hMat} frustumCulled={false} renderOrder={6} />}
    </group>
  );
};

export type NvLinkMesh3DProps = {
  nodes: V3[];
  hubs: V3[];
  progress?: number;
  stagger?: number;
  flow?: number;
  t?: number;
  color?: string;
  radius?: number;
  arc?: number;
  glow?: number;
  highlight?: number | null;
};

export const NvLinkMesh3D: React.FC<NvLinkMesh3DProps> = ({
  nodes,
  hubs,
  progress = 1,
  stagger = 0.4,
  flow = 0.5,
  t = 0,
  color = "#7cf3ff",
  radius = 0.0025,
  arc = 0.06,
  glow = 1.6,
  highlight = null,
}) => {
  const total = nodes.length * hubs.length;
  return (
    <group>
      {nodes.flatMap((n, ni) =>
        hubs.map((h, hi) => {
          const k = ni * hubs.length + hi;
          const start = (k / total) * stagger;
          const p = clamp((progress - start) / Math.max(1e-4, 1 - stagger));
          return (
            <LinkTube3D
              key={k}
              from={n}
              to={h}
              arc={arc}
              radius={radius}
              color={color}
              progress={p}
              flow={flow}
              t={t}
              glow={glow * (highlight === ni ? 1.6 : 1)}
            />
          );
        })
      )}
    </group>
  );
};
