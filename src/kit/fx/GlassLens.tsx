// Vidrio óptico 3D reutilizable: lente (perfil torneado con sagita real), bloque y objetivo completo.
// Todo es función de props (nada se anima solo): la escena calcula explode/glow/rotation con el frame.
// Geometría = LatheGeometry del perfil (r, x) rotada para que el eje del torno sea +X; el canto va en una
// malla aparte (pintado negro). En cutaway se revoluciona media vuelta (z<=0) y se tapa con una cara plana
// en z=0 (el perfil completo) con contorno, para ver el corte de la lente en los diagramas.
// Calidad: con envMap = transmisión real (+dispersión); en eco, vidrio semitransparente barato.
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { getQuality, qn } from "../quality";
import { useTheme } from "../theme";

export type LensElementShape = { x: number; tc: number; R1: number; R2: number; aperture: number; glass?: "crown" | "flint" };

type V3 = [number, number, number];
const GLASS = { crown: { nd: 1.5168 }, flint: { nd: 1.62 } } as const;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Sagita: x de la superficie con vértice xv y radio R a la altura y. */
const sagX = (xv: number, R: number, y: number) => (!isFinite(R) || R === 0 ? xv : xv + R - Math.sign(R) * Math.sqrt(Math.max(0, R * R - y * y)));

const warned = new Set<string>();

/** Apertura válida: dentro de |R| y con grosor de canto >= 0.02 (si no, la recorta y avisa una sola vez). */
const validAperture = (tc: number, R1: number, R2: number, aperture: number): number => {
  const edge = (a: number) => tc + sagX(0, R2, a) - sagX(0, R1, a);
  let hi = aperture;
  for (const R of [R1, R2]) if (isFinite(R) && R !== 0) hi = Math.min(hi, Math.abs(R) * 0.999);
  let a = hi;
  if (edge(a) < 0.02) {
    let lo = 0;
    let up = hi;
    for (let i = 0; i < 40; i++) {
      const m = (lo + up) / 2;
      if (edge(m) >= 0.02) lo = m;
      else up = m;
    }
    a = lo;
  }
  a = Math.max(a, 0.01);
  if (a < aperture - 1e-6) {
    const key = `${tc}|${R1}|${R2}|${aperture}`;
    if (!warned.has(key)) {
      warned.add(key);
      console.warn(`GlassLens: apertura ${aperture} no válida (R1=${R1}, R2=${R2}, tc=${tc}); se recorta a ${a.toFixed(3)}`);
    }
  }
  return a;
};

/** Material de vidrio: transmisión real con envMap; en eco, translúcido barato. */
const GlassMat: React.FC<{ ior: number; dispersion: number; tc: number; tint: string; color?: string; glow: number; accent: string }> = ({ ior, dispersion, tc, tint, color = "#ffffff", glow, accent }) => {
  const emissive = glow > 0 ? { emissive: accent, emissiveIntensity: glow * 0.18 } : {};
  if (!getQuality().envMap) {
    return <meshPhysicalMaterial color="#dff3ff" transmission={0} transparent opacity={0.28} depthWrite={false} clearcoat={1} roughness={0.05} side={THREE.DoubleSide} {...emissive} />;
  }
  const extra = { dispersion } as Record<string, unknown>;
  return (
    <meshPhysicalMaterial
      color={color}
      transmission={1}
      thickness={Math.max(tc, 0.05)}
      ior={ior}
      roughness={0.02}
      metalness={0}
      clearcoat={1}
      clearcoatRoughness={0.02}
      specularIntensity={1}
      attenuationColor={tint}
      attenuationDistance={4}
      envMapIntensity={1.3}
      side={THREE.DoubleSide}
      {...extra}
      {...emissive}
    />
  );
};

/** Libera geometrías al desmontar / cambiar. */
const useDispose = (...objs: { dispose: () => void }[]) =>
  useEffect(() => () => objs.forEach((o) => o.dispose()), objs); // eslint-disable-line react-hooks/exhaustive-deps

const outlineColor = (accent: string, glow: number) => new THREE.Color("#bfe9ff").lerp(new THREE.Color(accent), clamp(glow, 0, 1));

const LineLoopMesh: React.FC<{ geo: THREE.BufferGeometry; color: THREE.Color; opacity: number }> = ({ geo, color, opacity }) => {
  const mat = useMemo(() => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), [color, opacity]);
  useDispose(mat);
  return <primitive object={useMemo(() => new THREE.LineLoop(geo, mat), [geo, mat])} position={[0, 0, 0.002]} />;
};

export type GlassLensProps = LensElementShape & {
  ior?: number;
  dispersion?: number;
  cutaway?: boolean;
  position?: V3;
  rotation?: V3;
  tint?: string;
  edgeColor?: string;
  glow?: number;
  outline?: number;
};

export const GlassLens: React.FC<GlassLensProps> = ({
  x, tc, R1, R2, aperture, glass = "crown", ior, dispersion = 0.25, cutaway = false, position = [0, 0, 0], rotation = [0, 0, 0],
  tint = "#e6f7ff", edgeColor = "#2a2d33", glow = 0, outline = 0.7,
}) => {
  const accent = useTheme().accent;
  const n = clamp(qn(48), 24, 96);
  const seg = clamp(qn(160), 48, 256);
  const a = validAperture(tc, R1, R2, aperture);

  const geos = useMemo(() => {
    const s1: THREE.Vector2[] = [];
    const s2: THREE.Vector2[] = [];
    for (let i = 0; i <= n; i++) {
      const r = (a * i) / n;
      s1.push(new THREE.Vector2(r, sagX(x, R1, r)));
      s2.push(new THREE.Vector2(r, sagX(x + tc, R2, r)));
    }
    // Rotar -90° en Z lleva el eje Y del torno a +X. Con z = r*cos(phi): phi en [PI/2, 3PI/2] => z<=0.
    const phiStart = cutaway ? Math.PI / 2 : 0;
    const phiLen = cutaway ? Math.PI : Math.PI * 2;
    const mk = (pts: THREE.Vector2[], s = seg) => {
      const g = new THREE.LatheGeometry(pts, s, phiStart, phiLen);
      g.rotateZ(-Math.PI / 2);
      return g;
    };
    const edge = mk([new THREE.Vector2(a, s1[n].y), new THREE.Vector2(a, s2[n].y)]);
    return { g1: mk(s1), g2: mk(s2), edge };
  }, [x, tc, R1, R2, a, n, seg, cutaway]);

  const cut = useMemo(() => {
    if (!cutaway) return null;
    // contorno: s1 de abajo a arriba, s2 de arriba a abajo
    const pts: THREE.Vector2[] = [];
    for (let i = n; i >= 1; i--) pts.push(new THREE.Vector2(sagX(x, R1, (a * i) / n), -(a * i) / n));
    for (let i = 0; i <= n; i++) pts.push(new THREE.Vector2(sagX(x, R1, (a * i) / n), (a * i) / n));
    for (let i = n; i >= 0; i--) pts.push(new THREE.Vector2(sagX(x + tc, R2, (a * i) / n), (a * i) / n));
    for (let i = 1; i <= n; i++) pts.push(new THREE.Vector2(sagX(x + tc, R2, (a * i) / n), -(a * i) / n));
    const face = new THREE.ShapeGeometry(new THREE.Shape(pts));
    const line = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, p.y, 0)));
    return { face, line };
  }, [cutaway, x, tc, R1, R2, a, n]);

  useDispose(geos.g1, geos.g2, geos.edge);
  useEffect(() => () => { cut?.face.dispose(); cut?.line.dispose(); }, [cut]);

  const index = ior ?? GLASS[glass].nd;
  const cx = x + tc / 2;
  const mat = <GlassMat ior={index} dispersion={dispersion} tc={tc} tint={tint} glow={glow} accent={accent} />;
  const oc = useMemo(() => outlineColor(accent, glow), [accent, glow]);
  return (
    <group position={[position[0] + cx, position[1], position[2]]} rotation={rotation}>
      <group position={[-cx, 0, 0]}>
        <mesh geometry={geos.g1}>{mat}</mesh>
        <mesh geometry={geos.g2}>{mat}</mesh>
        {/* en cutaway el semianillo del canto se vería como una raya vertical a través de la cara: se omite */}
        {!cutaway && (
          <mesh geometry={geos.edge}>
            <meshPhysicalMaterial color={edgeColor} roughness={0.6} metalness={0.1} side={THREE.DoubleSide} />
          </mesh>
        )}
        {cut && (
          <>
            <mesh geometry={cut.face}>
              <GlassMat ior={index} dispersion={dispersion} tc={tc} tint={tint} color="#cfefff" glow={glow} accent={accent} />
            </mesh>
            <LineLoopMesh geo={cut.line} color={oc} opacity={outline} />
          </>
        )}
      </group>
    </group>
  );
};

export type GlassBlockProps = {
  x: number;
  width: number;
  height: number;
  depth?: number;
  cutaway?: boolean;
  glass?: "crown" | "flint";
  ior?: number;
  glow?: number;
  outline?: number;
  rotation?: V3;
};

export const GlassBlock: React.FC<GlassBlockProps> = ({ x, width, height, depth = 1.2, cutaway = false, glass = "crown", ior, glow = 0, outline = 0.7, rotation = [0, 0, 0] }) => {
  const accent = useTheme().accent;
  const box = useMemo(() => new RoundedBoxGeometry(width, height, depth, clamp(qn(4), 2, 8), Math.min(0.02, width / 4, height / 4, depth / 4)), [width, height, depth]);
  const line = useMemo(() => {
    const w = width / 2, h = height / 2;
    return new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-w, -h, 0), new THREE.Vector3(w, -h, 0), new THREE.Vector3(w, h, 0), new THREE.Vector3(-w, h, 0)]);
  }, [width, height]);
  useDispose(box, line);
  const oc = useMemo(() => outlineColor(accent, glow), [accent, glow]);
  const index = ior ?? GLASS[glass].nd;
  return (
    <group position={[x + width / 2, 0, 0]} rotation={rotation}>
      <mesh geometry={box} position={[0, 0, cutaway ? -depth / 2 : 0]}>
        <GlassMat ior={index} dispersion={glass === "flint" ? 0.6 : 0.25} tc={Math.min(width, depth)} tint={glass === "flint" ? "#f3f0ff" : "#e6f7ff"} color={cutaway ? "#cfefff" : "#ffffff"} glow={glow} accent={accent} />
      </mesh>
      {cutaway && <LineLoopMesh geo={line} color={oc} opacity={outline} />}
    </group>
  );
};

/** Copias de los elementos con x desplazada para el despiece (mismas posiciones que usa LensObjective). */
export const explodedElements = (els: LensElementShape[], explode: number, gap = 0.6): LensElementShape[] =>
  els.map((e, i) => ({ ...e, x: e.x + (i - (els.length - 1) / 2) * gap * explode }));

export type LensObjectiveProps = {
  elements: LensElementShape[];
  explode?: number;
  gap?: number;
  barrel?: number;
  barrelColor?: string;
  cutaway?: boolean;
  focus?: number | null;
  focusGlow?: number;
  position?: V3;
  rotation?: V3;
};

export const LensObjective: React.FC<LensObjectiveProps> = ({
  elements, explode = 0, gap = 0.6, barrel = 1, barrelColor = "#16171b", cutaway = false, focus = null, focusGlow = 1, position = [0, 0, 0], rotation = [0, 0, 0],
}) => {
  const moved = explodedElements(elements, explode, gap);
  const xMin = Math.min(...elements.map((e) => e.x)) - 0.12;
  const xMax = Math.max(...elements.map((e) => e.x + e.tc)) + 0.12;
  const rad = 1.12 * Math.max(...elements.map((e) => e.aperture));
  const len = xMax - xMin;
  const cx = (xMin + xMax) / 2;
  const seg = clamp(qn(96), 32, 160);

  const tube = useMemo(() => {
    const g = new THREE.CylinderGeometry(rad, rad, len, seg, 1, true, cutaway ? Math.PI / 2 : 0, cutaway ? Math.PI : Math.PI * 2);
    g.rotateZ(-Math.PI / 2);
    return g;
  }, [rad, len, seg, cutaway]);
  const ring = useMemo(() => {
    // eje del torus a +X; en cutaway solo el arco con z<=0
    const g = new THREE.TorusGeometry(rad, 0.025, 12, seg, cutaway ? Math.PI : Math.PI * 2);
    g.rotateZ(-Math.PI / 2);
    g.rotateY(Math.PI / 2);
    return g;
  }, [rad, seg, cutaway]);
  useDispose(tube, ring);

  return (
    <group position={[position[0] + cx, position[1], position[2]]} rotation={rotation}>
      <group position={[-cx, 0, 0]}>
        {moved.map((e, i) => (
          <GlassLens
            key={i}
            {...e}
            cutaway={cutaway}
            tint={e.glass === "flint" ? "#f3f0ff" : "#e6f7ff"}
            dispersion={e.glass === "flint" ? 0.6 : 0.25}
            glow={focus === i ? focusGlow : 0}
          />
        ))}
        {barrel > 0 && (
          <>
            <mesh geometry={tube} position={[cx, 0, 0]}>
              <meshStandardMaterial color={barrelColor} metalness={0.85} roughness={0.35} side={THREE.DoubleSide} transparent={barrel < 1} opacity={barrel} depthWrite={barrel >= 1} />
            </mesh>
            {[xMin, xMax].map((rx, i) => (
              <mesh key={i} geometry={ring} position={[rx, 0, 0]}>
                <meshStandardMaterial color={barrelColor} metalness={0.85} roughness={0.35} transparent={barrel < 1} opacity={barrel} depthWrite={barrel >= 1} />
              </mesh>
            ))}
          </>
        )}
      </group>
    </group>
  );
};
