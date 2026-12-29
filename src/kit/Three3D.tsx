import React, { useLayoutEffect, useMemo } from "react";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { ease } from "./anim";
import { getQuality } from "./quality";
import { MonoLabel } from "./Studio";
import { alpha } from "./theme";
import { useTheme } from "./theme";

/** Reflejos de estudio reales: un cuarto con softboxes convertido en mapa de entorno (PMREM). */
const StudioEnv: React.FC<{ intensity?: number }> = ({ intensity = 0.9 }) => {
  const { gl, scene, invalidate } = useThree();
  // PMREM dibuja con el mismo renderer: hacerlo en pleno render de React deja el estado de WebGL
  // a medias y los primeros objetos del frame salen invisibles. Por eso va en un layout effect
  // (antes de que Remotion capture el frame) y al final se restaura el estado del renderer.
  useLayoutEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const tex = pm.fromScene(room, 0.04).texture;
    pm.dispose();
    gl.setRenderTarget(null);
    gl.resetState();
    scene.environment = tex;
    (scene as unknown as { environmentIntensity: number }).environmentIntensity = intensity;
    invalidate();
    return () => {
      scene.environment = null;
      tex.dispose();
    };
  }, [gl, scene, intensity, invalidate]);
  return null;
};

/**
 * Escenario 3D compartido por todo el kit: luces de estudio de 3 puntos, sombras suaves sobre
 * un piso invisible, reflejos (envMap) y supersampling según el perfil de potencia.
 * Úsalo para tus propios objetos 3D:  <Stage3D camZ={7}> <mesh .../> </Stage3D>
 */
export const Stage3D: React.FC<{
  camZ?: number;
  fov?: number;
  floorY?: number | null; // y del piso que recibe la sombra (null = sin piso)
  children: React.ReactNode;
}> = ({ camZ = 7, fov = 30, floorY = null, children }) => {
  const { width, height } = useVideoConfig();
  const t = useTheme();
  const q = getQuality();
  const sm = q.shadowMap;
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <ThreeCanvas
        width={width}
        height={height}
        dpr={q.dpr}
        camera={{ fov, position: [0, 0, camZ] }}
        gl={{ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true }}
        shadows="soft"
      >
        {q.envMap && <StudioEnv />}
        <ambientLight intensity={q.envMap ? 0.25 : 0.55} />
        <hemisphereLight args={["#ffffff", "#202030", q.envMap ? 0.35 : 0.6]} />
        <directionalLight position={[3, 6, 4]} intensity={2.4} castShadow shadow-mapSize-width={sm} shadow-mapSize-height={sm} shadow-bias={-0.0004} shadow-radius={6}>
          <orthographicCamera attach="shadow-camera" args={[-4, 4, 4, -4, 0.5, 20]} />
        </directionalLight>
        <directionalLight position={[-4, 2, -3]} intensity={1.1} color={t.accent} />
        <pointLight position={[0, -2, 3]} intensity={0.6} color={t.accent2} />
        {floorY !== null && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, floorY, 0]} receiveShadow>
            <planeGeometry args={[30, 30]} />
            <shadowMaterial opacity={0.45} />
          </mesh>
        )}
        {children}
      </ThreeCanvas>
    </div>
  );
};

/**
 * 3D real (three.js) para el estilo studio: piezas con material físico, luces de estudio
 * y despiece. Se renderiza en el navegador de Remotion (WebGL). En equipos con GPU usa
 * --gl=angle para que vaya rápido; sin GPU funciona por software (más lento).
 */

export type Part3D = {
  name: string;
  color: string;
  h: number; // grosor
  metal?: number;
  rough?: number;
  opacity?: number;
  emissive?: string;
  emissiveIntensity?: number;
  inset?: number; // qué tanto más chica que la base (0..0.4)
  pattern?: "grid" | "chips" | "rings" | "none";
  /** box (por defecto) o disc: cilindro de diámetro w (auriculares, lentes, bocinas, sensores redondos) */
  shape?: "box" | "disc";
};

const Part: React.FC<{ part: Part3D; y: number; w: number; d: number; glow: number }> = ({ part, y, w, d, glow }) => {
  const k = 1 - (part.inset ?? 0);
  const geo = useMemo(
    () => (part.shape === "disc" ? new THREE.CylinderGeometry((w * k) / 2, (w * k) / 2, part.h, 96, 1) : new RoundedBoxGeometry(w * k, part.h, d * k, 4, Math.min(part.h / 2.2, 0.06))),
    [w, d, k, part.h, part.shape],
  );
  const transparent = (part.opacity ?? 1) < 1;
  return (
    <group position={[0, y, 0]}>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshPhysicalMaterial
          color={part.color}
          metalness={part.metal ?? 0.2}
          roughness={part.rough ?? 0.45}
          transparent={transparent}
          opacity={part.opacity ?? 1}
          transmission={transparent ? 0.6 : 0}
          clearcoat={0.6}
          clearcoatRoughness={0.25}
          thickness={transparent ? 0.4 : 0}
          ior={1.45}
          emissive={part.emissive ?? "#000000"}
          emissiveIntensity={(part.emissiveIntensity ?? 0) + glow}
        />
      </mesh>
      {part.pattern === "grid" && <GridLines w={w * 0.94} d={d * 0.94} y={part.h / 2 + 0.002} color={part.emissive ?? "#7fd4ff"} glow={glow} />}
      {part.pattern === "chips" && <Chips w={w * (part.shape === "disc" ? 0.6 : 1)} d={d * (part.shape === "disc" ? 0.6 : 1)} y={part.h / 2} />}
      {part.pattern === "rings" && <Rings r={(w * k) / 2} y={part.h / 2 + 0.003} color={part.emissive ?? "#9aa0a6"} glow={glow} />}
    </group>
  );
};

const GridLines: React.FC<{ w: number; d: number; y: number; color: string; glow: number }> = ({ w, d, y, color, glow }) => {
  const geo = useMemo(() => {
    const pts: number[] = [];
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const x = -w / 2 + (w * i) / n;
      pts.push(x, 0, -d / 2, x, 0, d / 2);
      const z = -d / 2 + (d * i) / n;
      pts.push(-w / 2, 0, z, w / 2, 0, z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [w, d]);
  return (
    <lineSegments geometry={geo} position={[0, y, 0]}>
      <lineBasicMaterial color={color} transparent opacity={0.35 + 0.65 * glow} />
    </lineSegments>
  );
};

const Chips: React.FC<{ w: number; d: number; y: number }> = ({ w, d, y }) => {
  const items: Array<[number, number, number, number, string]> = [
    [-0.2, -0.1, 0.32, 0.32, "#2b2b30"],
    [0.22, -0.18, 0.18, 0.12, "#1f1f24"],
    [0.22, 0.12, 0.2, 0.2, "#26262b"],
    [-0.25, 0.25, 0.12, 0.1, "#c9a24a"],
  ];
  return (
    <>
      {items.map(([x, z, sw, sd, c], i) => (
        <mesh key={i} position={[x * w, y + 0.02, z * d]} castShadow>
          <boxGeometry args={[sw * w, 0.04, sd * d]} />
          <meshStandardMaterial color={c} metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
    </>
  );
};

/** Anillos concéntricos (cono de bocina, membranas, lentes). */
const Rings: React.FC<{ r: number; y: number; color: string; glow: number }> = ({ r, y, color, glow }) => (
  <group position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
    {[0.32, 0.52, 0.72, 0.9].map((f, i) => (
      <mesh key={i}>
        <ringGeometry args={[r * f - 0.012, r * f, 96]} />
        <meshBasicMaterial color={color} transparent opacity={0.35 + 0.6 * glow} side={THREE.DoubleSide} />
      </mesh>
    ))}
  </group>
);

/** Proyecta un punto 3D (ya transformado por el grupo) a píxeles del canvas. */
export const projector =(fov: number, camZ: number, width: number, height: number) => {
  const cam = new THREE.PerspectiveCamera(fov, width / height, 0.1, 100);
  cam.position.set(0, 0, camZ);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return (v: THREE.Vector3) => {
    const q = v.clone().project(cam);
    return { x: ((q.x + 1) / 2) * width, y: ((1 - q.y) / 2) * height };
  };
};

export type Label3D = { text: string; sub?: string; at: number; dot?: string };

/**
 * Despiece 3D: piezas apiladas (de abajo hacia arriba) que se separan.
 * explode 0..1 desde explodeAt; focus = índice que brilla; labels = etiqueta mono por pieza,
 * con línea guía que sigue a la pieza mientras gira.
 * centerY = altura en pantalla (px) donde queda el centro del objeto.
 */
export const Exploded3D: React.FC<{
  parts: Part3D[];
  labels?: Array<Label3D | null>;
  explodeAt: number;
  explodeLen?: number;
  gap?: number;
  w?: number;
  d?: number;
  focus?: number | null;
  focusAt?: number;
  rotY?: number;
  spin?: number; // grados por frame
  tiltX?: number;
  centerY?: number;
  centerX?: number;
  camZ?: number;
  zoom?: number; // acercamiento animable (1 = normal)
  labelX?: number; // x en pantalla de las etiquetas
}> = ({
  parts,
  labels = [],
  explodeAt,
  explodeLen = 24,
  gap = 0.5,
  w = 1.6,
  d = 1.0,
  focus = null,
  focusAt = 0,
  rotY = -32,
  spin = 0.12,
  tiltX = 26,
  centerY = 680,
  centerX = 540,
  camZ = 7,
  zoom = 1,
  labelX = 760,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = useTheme();
  const fov = 30;
  const p = ease(frame, [explodeAt, explodeAt + explodeLen]);
  const f = focus === null ? 0 : ease(frame, [focusAt, focusAt + 12]);
  const ys: number[] = [];
  let acc = 0;
  parts.forEach((pt, i) => {
    ys.push(acc + pt.h / 2 + i * gap * p);
    acc += pt.h;
  });
  const total = ys[ys.length - 1] ?? 0;
  const cz = camZ / zoom;
  const visH = 2 * cz * Math.tan(((fov / 2) * Math.PI) / 180);
  const shiftY = ((height / 2 - centerY) / height) * visH;
  const shiftX = ((centerX - width / 2) / width) * visH * (width / height);
  const rot = new THREE.Euler((tiltX * Math.PI) / 180, ((rotY + frame * spin) * Math.PI) / 180, 0);
  const groupPos = new THREE.Vector3(shiftX, -total / 2 + shiftY, 0);
  const project = projector(fov, cz, width, height);
  const anchors = parts.map((pt, i) => {
    const iw = (w * (1 - (pt.inset ?? 0))) / 2;
    const id = ((pt.shape === "disc" ? w : d) * (1 - (pt.inset ?? 0))) / 2;
    const cands = [
      [iw, ys[i], id],
      [iw, ys[i], -id],
      [-iw, ys[i], id],
      [-iw, ys[i], -id],
    ].map(([x, y, z]) => project(new THREE.Vector3(x, y, z).applyEuler(rot).add(groupPos)));
    return cands.reduce((a, b) => (b.x > a.x ? b : a));
  });
  return (
    <>
      <div style={{ position: "absolute", inset: 0 }}>
        <Stage3D camZ={cz} fov={fov}>
          <group rotation={rot} position={groupPos}>
            {parts.map((pt, i) => (
              <Part key={pt.name} part={pt} y={ys[i]} w={w} d={pt.shape === "disc" ? w : d} glow={focus === i ? f * 0.9 : 0} />
            ))}
          </group>
        </Stage3D>
      </div>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        {labels.map((l, i) => {
          if (!l || frame < l.at) return null;
          const a = anchors[i];
          const o = ease(frame, [l.at, l.at + 8]);
          const dim = focus !== null && i !== focus ? 1 - 0.55 * f : 1;
          return <line key={i} x1={a.x + 8} y1={a.y} x2={labelX - 16} y2={a.y} stroke={alpha(t.fg, 0.35 * o * dim)} strokeWidth={2} strokeDasharray="3 7" />;
        })}
      </svg>
      {labels.map((l, i) =>
        l ? (
          <div key={i} style={{ opacity: focus !== null && i !== focus ? 1 - 0.55 * f : 1 }}>
            <MonoLabel x={labelX} y={anchors[i].y} text={l.text} sub={l.sub} at={l.at} dot={l.dot} size={30} />
          </div>
        ) : null,
      )}
    </>
  );
};

export type EarbudPoints = { outer: { x: number; y: number }; inner: { x: number; y: number }; tip: { x: number; y: number }; center: { x: number; y: number } };

/** Perfil (lathe) de la punta de silicona: hongo hueco que sella el canal auditivo. */
const tipProfile = () => {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    // de la base (ancha) a la boca (estrecha), con panza
    const r = 0.17 + 0.2 * Math.sin(Math.PI * (0.15 + 0.7 * u)) * (1 - 0.35 * u);
    pts.push(new THREE.Vector2(r, u * 0.36));
  }
  return pts;
};

/**
 * Auricular in-ear genérico en 3D (diseño original: cuerpo redondo, punta de silicona, tallo).
 * Micrófono externo (cara de afuera) e interno (junto a la punta) que se iluminan con glowOuter/glowInner.
 * `overlay` recibe la posición en pantalla de las piezas para dibujar ondas/etiquetas encima.
 *
 *   <Earbud3D centerY={760} spin={0.2} glowOuter={ease(frame,[t,t+10])} overlay={(p) => <Ripple x={p.outer.x} .../>} />
 */
export const Earbud3D: React.FC<{
  centerX?: number;
  centerY?: number;
  scale?: number;
  rotY?: number;
  spin?: number;
  tiltX?: number;
  tiltZ?: number;
  zoom?: number;
  glowOuter?: number;
  glowInner?: number;
  color?: string;
  float?: number;
  overlay?: (p: EarbudPoints) => React.ReactNode;
}> = ({ centerX = 540, centerY = 760, scale = 1, rotY = 25, spin = 0.15, tiltX = 8, tiltZ = -12, zoom = 1, glowOuter = 0, glowInner = 0, color = "#f2f2f4", float = 1, overlay }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const t = useTheme();
  const fov = 30;
  const camZ = 7 / zoom;
  const visH = 2 * camZ * Math.tan(((fov / 2) * Math.PI) / 180);
  const fy = Math.sin(frame / 26) * 0.04 * float;
  const shift = new THREE.Vector3(((centerX - width / 2) / width) * visH * (width / height), ((height / 2 - centerY) / height) * visH + fy, 0);
  const rot = new THREE.Euler((tiltX * Math.PI) / 180, ((rotY + frame * spin) * Math.PI) / 180, (tiltZ * Math.PI) / 180);
  const tipGeo = useMemo(() => new THREE.LatheGeometry(tipProfile(), 96), []);
  const project = projector(fov, camZ, width, height);
  const P = (x: number, y: number, z: number) => project(new THREE.Vector3(x, y, z).multiplyScalar(scale).applyEuler(rot).add(shift));
  const pts: EarbudPoints = { outer: P(-0.56, 0.08, 0), inner: P(0.62, 0.16, 0.1), tip: P(1.0, 0.05, 0), center: P(0, 0, 0) };
  const mic = (g: number) => (
    <meshStandardMaterial color={g > 0.01 ? t.accent : "#1b1b1f"} emissive={t.accent} emissiveIntensity={g * 2.2} metalness={0.4} roughness={0.5} />
  );
  return (
    <>
      <Stage3D camZ={camZ} fov={fov}>
        <group position={shift} rotation={rot} scale={scale}>
          {/* cuerpo */}
          <mesh scale={[1, 0.92, 0.86]} castShadow receiveShadow>
            <sphereGeometry args={[0.56, 128, 96]} />
            <meshPhysicalMaterial color={color} roughness={0.22} metalness={0} clearcoat={1} clearcoatRoughness={0.08} />
          </mesh>
          {/* boquilla hacia el oído (+x) */}
          <mesh position={[0.56, 0.05, 0]} rotation={[0, 0, -Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.2, 0.24, 0.3, 64]} />
            <meshPhysicalMaterial color={color} roughness={0.25} clearcoat={0.8} />
          </mesh>
          {/* punta de silicona */}
          <mesh geometry={tipGeo} position={[0.66, 0.05, 0]} rotation={[0, 0, -Math.PI / 2]} castShadow>
            <meshPhysicalMaterial color="#c9ccd2" roughness={0.55} transmission={0.25} thickness={0.3} side={THREE.DoubleSide} sheen={0.6} sheenColor="#ffffff" />
          </mesh>
          {/* rejilla de la boquilla */}
          <mesh position={[1.03, 0.05, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <cylinderGeometry args={[0.1, 0.1, 0.01, 48]} />
            <meshStandardMaterial color="#2a2a2f" roughness={0.8} />
          </mesh>
          {/* tallo */}
          <mesh position={[-0.12, -0.78, 0]} rotation={[0, 0, 0.12]} castShadow>
            <capsuleGeometry args={[0.12, 0.85, 16, 48]} />
            <meshPhysicalMaterial color={color} roughness={0.22} clearcoat={1} clearcoatRoughness={0.08} />
          </mesh>
          {/* micrófono externo: rejilla ovalada en la cara de afuera */}
          <mesh position={[-0.5, 0.08, 0]} rotation={[0, 0, Math.PI / 2]} scale={[1, 1, 1.5]}>
            <cylinderGeometry args={[0.11, 0.11, 0.12, 48]} />
            {mic(glowOuter)}
          </mesh>
          {/* micrófono interno: junto a la boquilla */}
          <mesh position={[0.6, 0.27, 0.06]}>
            <sphereGeometry args={[0.05, 32, 32]} />
            {mic(glowInner)}
          </mesh>
          {/* micrófono de voz en la punta del tallo */}
          <mesh position={[-0.22, -1.32, 0]}>
            <sphereGeometry args={[0.045, 24, 24]} />
            <meshStandardMaterial color="#1b1b1f" />
          </mesh>
        </group>
      </Stage3D>
      {overlay?.(pts)}
    </>
  );
};
