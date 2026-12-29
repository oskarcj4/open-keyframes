import React, { useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { MonoLabel, projector, Stage3D, alpha, useCurrentFrame, useTheme, useVideoConfig } from "../../kit";

/*
 * Tres fotogramas fijos para la demo. Todo es función del frame (regla del repo), pero aquí
 * la cámara casi no se mueve: lo que importa es el modelado, los materiales y la luz.
 * Cada escena usa el Stage3D del kit (luces de estudio, reflejos PBR, sombras suaves).
 */

const FOV = 30;
const CAMZ = 7;
const deg = (d: number) => (d * Math.PI) / 180;

/* ---------- materiales ---------- */

const M = {
  whiteGloss: { color: "#f4f4f6", roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.2 },
  whiteSatin: { color: "#ececef", roughness: 0.34, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.2 },
  chrome: { color: "#e8eaee", roughness: 0.08, metalness: 1 },
  steel: { color: "#b6bbc3", roughness: 0.26, metalness: 1 },
  steelDark: { color: "#7d838c", roughness: 0.32, metalness: 1 },
  alu: { color: "#c3c7ce", roughness: 0.38, metalness: 0.95 },
  aluCast: { color: "#a9adb4", roughness: 0.55, metalness: 0.85 },
  black: { color: "#141417", roughness: 0.55, metalness: 0.1 },
  blackGloss: { color: "#0d0d10", roughness: 0.12, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 },
  rubber: { color: "#1b1b1e", roughness: 0.85, metalness: 0 },
  leather: { color: "#1d1e21", roughness: 0.7, metalness: 0.05 },
  mesh: { color: "#202024", roughness: 0.9, metalness: 0.3 },
  pcb: { color: "#0f2f22", roughness: 0.45, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.3 },
  gold: { color: "#d8b25a", roughness: 0.22, metalness: 1 },
  copper: { color: "#c9825a", roughness: 0.3, metalness: 1 },
  ceramic: { color: "#ddd8cc", roughness: 0.5, metalness: 0 },
  silicone: { color: "#d9dbe0", roughness: 0.6, metalness: 0, sheen: 0.8, sheenColor: "#ffffff", transmission: 0.2, thickness: 0.2 },
  glass: { color: "#eef6ff", roughness: 0.02, metalness: 0, transmission: 1, thickness: 0.18, ior: 1.52, iridescence: 0.35, iridescenceIOR: 1.3, clearcoat: 1, transparent: true },
  battery: { color: "#28303c", roughness: 0.45, metalness: 0.4, clearcoat: 0.4 },
  wrinkle: { color: "#18181b", roughness: 0.78, metalness: 0.2 },
  red: { color: "#b3261e", roughness: 0.4, metalness: 0.3, clearcoat: 0.8 },
} as const;
type MatKey = keyof typeof M;
const Mat: React.FC<{ m: MatKey; emissive?: string; ei?: number }> = ({ m, emissive, ei = 0 }) => (
  <meshPhysicalMaterial {...(M[m] as object)} emissive={emissive ?? "#000000"} emissiveIntensity={ei} />
);

/* ---------- geometrías auxiliares ---------- */

const rbox = (w: number, h: number, d: number, r: number, seg = 6) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) / 2 - 1e-3));

/** Quaternion que lleva el eje Y del cilindro a la dirección `dir`. */
const alignY = (dir: [number, number, number]) => new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize()));

/** Proyección a pantalla de puntos del grupo principal (para etiquetas que siguen a las piezas). */
const useGroupProjector = (pos: THREE.Vector3, rot: THREE.Euler, scale: number) => {
  const { width, height } = useVideoConfig();
  const project = projector(FOV, CAMZ, width, height);
  const obj = new THREE.Object3D();
  obj.position.copy(pos);
  obj.rotation.copy(rot);
  obj.scale.setScalar(scale);
  obj.updateMatrixWorld(true);
  return (x: number, y: number, z: number) => project(new THREE.Vector3(x, y, z).applyMatrix4(obj.matrixWorld));
};

/** Píxeles de pantalla → unidades de mundo en el plano z=0. */
const toWorld = (px: number, py: number, width: number, height: number) => {
  const visH = 2 * CAMZ * Math.tan(deg(FOV / 2));
  return new THREE.Vector3(((px - width / 2) / height) * visH, ((height / 2 - py) / height) * visH, 0);
};

type Lbl = { text: string; sub?: string; anchor: [number, number, number]; side: "left" | "right"; dy?: number };

/** Etiquetas mono con guía punteada; side decide de qué lado de la foto viven. */
const Labels: React.FC<{ items: Lbl[]; P: (x: number, y: number, z: number) => { x: number; y: number }; leftX?: number; rightX?: number }> = ({ items, P, leftX = 70, rightX = 1010 }) => {
  const t = useTheme();
  const { width, height } = useVideoConfig();
  const pts = items.map((l) => P(...l.anchor));
  return (
    <>
      <svg width={width} height={height} style={{ position: "absolute", inset: 0 }}>
        {items.map((l, i) => {
          const a = pts[i];
          const ly = a.y + (l.dy ?? 0);
          const ex = l.side === "right" ? rightX - 250 : leftX + 250;
          return (
            <g key={i}>
              <polyline points={`${a.x},${a.y} ${l.side === "right" ? ex - 30 : ex + 30},${ly} ${ex},${ly}`} fill="none" stroke={alpha(t.fg, 0.45)} strokeWidth={2} strokeDasharray="3 7" />
              <circle cx={a.x} cy={a.y} r={5} fill={t.accent} style={{ filter: `drop-shadow(0 0 8px ${t.accent})` }} />
            </g>
          );
        })}
      </svg>
      {items.map((l, i) => (
        <MonoLabel key={i} x={l.side === "right" ? rightX : leftX} y={pts[i].y + (l.dy ?? 0)} text={l.text} sub={l.sub} at={0} typeSpeed={99} size={28} align={l.side === "right" ? "right" : "left"} />
      ))}
    </>
  );
};

/* =====================================================================
 * 1) AURICULARES: par de auriculares in-ear genéricos y su estuche abierto
 * ===================================================================== */

/** Perfil de la punta de silicona: campana ancha junto a la boquilla, cierra en cúpula. */
const tipProfile = () => {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.001, 0)];
  const N = 48;
  for (let i = 0; i <= N; i++) {
    const u = i / N; // 0 = lado de la boquilla, 1 = entrada del oído
    const bell = 0.112 * Math.pow(Math.cos((u * Math.PI) / 2), 0.55);
    const r = Math.max(0.038, bell);
    pts.push(new THREE.Vector2(r, u * 0.17));
  }
  pts.push(new THREE.Vector2(0.03, 0.172));
  return pts;
};

/** Caja redondeada aplanada a una altura: base y tapa del estuche salen de la misma forma. */
const splitBox = (W: number, H: number, D: number, r: number, split: number, keep: "below" | "above") => {
  const g = rbox(W, H, D, r, 12);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const out = keep === "below" ? y > split : y < split;
    if (!out) continue;
    p.setY(i, split);
    if (Math.abs(n.getY(i)) > 0.6) n.setXYZ(i, 0, keep === "below" ? 1 : -1, 0);
  }
  p.needsUpdate = true;
  n.needsUpdate = true;
  return g;
};

// boquilla: apunta hacia el centro de la foto (-x) y hacia la cámara (+z)
const NOZ = new THREE.Vector3(-0.72, -0.12, 0.68).normalize();

/** Un auricular (el de la derecha de la foto). El izquierdo es su reflejo en x. */
const Earbud: React.FC = () => {
  const tipGeo = useMemo(() => new THREE.LatheGeometry(tipProfile(), 160), []);
  const nr = useMemo(() => alignY([NOZ.x, NOZ.y, NOZ.z]), []);
  const at = (k: number) => [NOZ.x * k, NOZ.y * k, NOZ.z * k] as [number, number, number];
  return (
    <group>
      {/* cabeza: dos volúmenes fundidos dan la forma de "frijol" */}
      <mesh scale={[1, 0.88, 0.86]} castShadow receiveShadow>
        <sphereGeometry args={[0.26, 192, 128]} />
        <Mat m="whiteGloss" />
      </mesh>
      <mesh position={at(0.1)} scale={[1, 0.9, 1]} castShadow>
        <sphereGeometry args={[0.2, 160, 120]} />
        <Mat m="whiteGloss" />
      </mesh>
      {/* boquilla */}
      <mesh position={at(0.24)} rotation={nr} castShadow>
        <cylinderGeometry args={[0.078, 0.1, 0.12, 96]} />
        <Mat m="whiteGloss" />
      </mesh>
      {/* punta de silicona, mate y algo translúcida */}
      <mesh geometry={tipGeo} position={at(0.27)} rotation={nr} castShadow>
        <meshPhysicalMaterial color="#e3e5ea" roughness={0.55} sheen={1} sheenColor="#ffffff" sheenRoughness={0.4} transmission={0.25} thickness={0.25} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={at(0.443)} rotation={nr}>
        <cylinderGeometry args={[0.028, 0.028, 0.004, 48]} />
        <meshPhysicalMaterial color="#26272b" roughness={0.9} />
      </mesh>
      {/* sensor óptico y rejilla de micrófono, visibles desde la cámara */}
      <mesh position={[-0.05, -0.1, 0.215]} rotation={[deg(70), 0, 0]} scale={[1, 1, 1.5]}>
        <cylinderGeometry args={[0.02, 0.02, 0.006, 40]} />
        <Mat m="blackGloss" />
      </mesh>
      <mesh position={[0.11, 0.17, 0.12]} rotation={alignY([0.45, 0.65, 0.55])} scale={[1.9, 1, 1]}>
        <cylinderGeometry args={[0.03, 0.03, 0.006, 48]} />
        <meshPhysicalMaterial color="#9c9ea4" roughness={0.75} metalness={0.6} />
      </mesh>
      {/* tallo: baja de la cabeza con leve inclinación hacia la cámara */}
      <group position={[0.05, -0.1, 0.0]} rotation={[deg(-6), 0, deg(4)]}>
        <mesh position={[0, -0.4, 0]} scale={[1, 1, 0.82]} castShadow receiveShadow>
          <capsuleGeometry args={[0.07, 0.72, 32, 128]} />
          <Mat m="whiteGloss" />
        </mesh>
        {/* punta metálica (carga + micrófono de voz) */}
        <mesh position={[0, -0.775, 0]} scale={[1, 1, 0.82]}>
          <cylinderGeometry args={[0.0712, 0.0712, 0.07, 128]} />
          <Mat m="chrome" />
        </mesh>
        <mesh position={[0, -0.81, 0]} scale={[1, 1, 0.82]}>
          <sphereGeometry args={[0.0712, 96, 48, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
          <Mat m="chrome" />
        </mesh>
        <mesh position={[0, -0.74, 0]} scale={[1, 1, 0.82]}>
          <torusGeometry args={[0.0712, 0.0025, 8, 128]} />
          <meshPhysicalMaterial color="#9a9da3" roughness={0.4} metalness={0.6} />
        </mesh>
      </group>
    </group>
  );
};

const Case: React.FC = () => {
  const W = 1.5;
  const H = 1.3;
  const D = 0.64;
  const R = 0.3;
  const split = -H / 2 + 0.9; // la línea de cierre: base 0.9, tapa 0.4
  const base = useMemo(() => splitBox(W, H, D, R, split, "below"), []);
  const lid = useMemo(() => splitBox(W, H, D, R, split, "above"), []);
  return (
    <group>
      <mesh geometry={base} castShadow receiveShadow>
        <Mat m="whiteSatin" />
      </mesh>
      {/* alojamientos de los auriculares (cabeza + ranura del tallo) */}
      {[-1, 1].map((sx) => (
        <group key={sx} position={[sx * 0.34, split + 0.001, 0.02]}>
          <mesh scale={[1, 1, 0.66]}>
            <cylinderGeometry args={[0.2, 0.2, 0.003, 128]} />
            <meshPhysicalMaterial color="#121215" roughness={0.7} />
          </mesh>
          <mesh rotation={[deg(90), 0, 0]} scale={[1, 0.66, 1]}>
            <torusGeometry args={[0.2, 0.006, 8, 128]} />
            <meshPhysicalMaterial color="#d0d0d4" roughness={0.4} />
          </mesh>
          <mesh position={[sx * 0.1, 0.0005, 0.06]} scale={[1, 1, 0.82]}>
            <cylinderGeometry args={[0.075, 0.075, 0.003, 64]} />
            <meshPhysicalMaterial color="#050506" roughness={0.6} />
          </mesh>
        </group>
      ))}
      {/* LED de estado */}
      <mesh position={[0, split - 0.3, D / 2 - 0.001]} rotation={[deg(90), 0, 0]}>
        <cylinderGeometry args={[0.016, 0.016, 0.004, 32]} />
        <meshStandardMaterial color="#30d158" emissive="#30d158" emissiveIntensity={3} />
      </mesh>
      {/* bisagra */}
      <mesh position={[0, split, -D / 2 + 0.03]} rotation={[0, 0, deg(90)]}>
        <cylinderGeometry args={[0.028, 0.028, 0.4, 48]} />
        <Mat m="chrome" />
      </mesh>
      {/* tapa abierta: gira sobre la bisagra trasera */}
      <group position={[0, split, -D / 2]} rotation={[deg(-100), 0, 0]}>
        <mesh geometry={lid} position={[0, -split, D / 2]} castShadow receiveShadow>
          <Mat m="whiteSatin" />
        </mesh>
        <mesh position={[0, -0.002, D / 2]} rotation={[deg(90), 0, 0]}>
          <planeGeometry args={[W - 0.3, D - 0.2]} />
          <meshPhysicalMaterial color="#d6d6da" roughness={0.6} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
};

export const Auriculares: React.FC = () => {
  const frame = useCurrentFrame();
  const drift = Math.sin(frame / 40) * 0.01;
  return (
    <Stage3D camZ={CAMZ} fov={FOV} floorY={-1.62}>
      <group position={[0, 0.25 + drift, 0]} rotation={[deg(16), deg(-14), 0]} scale={1.08}>
        <group position={[0, -1.0, 0]}>
          <Case />
        </group>
        {/* izquierdo (reflejo) */}
        <group position={[-0.4, 0.42, 0.34]} rotation={[deg(4), deg(-8), deg(-11)]} scale={[-1, 1, 1]}>
          <Earbud />
        </group>
        {/* derecho */}
        <group position={[0.42, 0.3, 0.42]} rotation={[deg(-2), deg(10), deg(13)]}>
          <Earbud />
        </group>
      </group>
    </Stage3D>
  );
};

/* =====================================================================
 * 2) CÁMARA DESARMADA: mirrorless genérica en despiece a lo largo del eje óptico
 * ===================================================================== */

const knurl = (r: number, h: number, n = 72) => {
  // cilindro con estrías: perfil en estrella suave para diales y anillos
  const shape = new THREE.Shape();
  for (let i = 0; i <= n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const rr = r * (i % 2 === 0 ? 1 : 0.965);
    const x = Math.cos(a) * rr;
    const y = Math.sin(a) * rr;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -h / 2);
  return g;
};

const ring = (rOut: number, rIn: number, h: number, seg = 128) => {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 3, curveSegments: seg });
  g.translate(0, 0, -h / 2);
  return g;
};

/** Lente convexa (dos casquetes esféricos), eje en z. */
const lensGeo = (r: number, sag: number) => {
  const pts: THREE.Vector2[] = [];
  const R = (r * r + sag * sag) / (2 * sag);
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const y = (i / n) * r;
    const z = Math.sqrt(R * R - y * y) - (R - sag);
    pts.push(new THREE.Vector2(y, z + 0.012));
  }
  for (let i = n; i >= 0; i--) {
    const y = (i / n) * r;
    const z = Math.sqrt(R * R - y * y) - (R - sag);
    pts.push(new THREE.Vector2(y, -z - 0.012));
  }
  const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p.x, p.y)), 128);
  g.rotateX(Math.PI / 2);
  return g;
};

// posiciones en z (eje óptico) de cada pieza, ya en despiece
const CZ = { lcd: -1.25, back: -0.92, pcb: -0.58, bat: -0.26, sensor: 0.08, front: 0.42, mount: 0.82, rear: 1.06, barrel: 1.42, mid: 1.78, frontEl: 2.12 };

const CameraModel: React.FC = () => {
  const lcd = useMemo(() => rbox(1.12, 0.7, 0.05, 0.02), []);
  const back = useMemo(() => rbox(1.42, 0.92, 0.1, 0.05), []);
  const front = useMemo(() => rbox(1.42, 0.92, 0.3, 0.07), []);
  const grip = useMemo(() => rbox(0.36, 0.9, 0.5, 0.15), []);
  const top = useMemo(() => rbox(1.44, 0.16, 0.44, 0.05), []);
  const bat = useMemo(() => rbox(0.4, 0.72, 0.22, 0.04), []);
  const dial = useMemo(() => knurl(0.1, 0.08), []);
  const mountRing = useMemo(() => ring(0.34, 0.27, 0.05), []);
  const bayonet = useMemo(() => ring(0.33, 0.24, 0.06), []);
  const focus = useMemo(() => knurl(0.37, 0.24, 110), []);
  const barrel = useMemo(() => ring(0.37, 0.3, 0.34), []);
  const frontRing = useMemo(() => ring(0.36, 0.3, 0.1), []);
  const l1 = useMemo(() => lensGeo(0.2, 0.045), []);
  const l2 = useMemo(() => lensGeo(0.26, 0.05), []);
  const l3 = useMemo(() => lensGeo(0.29, 0.07), []);
  const lx = -0.1; // eje óptico desplazado del centro del cuerpo (lado de la empuñadura en +x)
  return (
    <group>
      {/* pantalla trasera */}
      <group position={[-0.04, 0, CZ.lcd]}>
        <mesh geometry={lcd} castShadow receiveShadow>
          <Mat m="blackGloss" emissive="#0b3a78" ei={0.35} />
        </mesh>
        <mesh position={[0, 0, 0.027]}>
          <planeGeometry args={[1.0, 0.6]} />
          <meshPhysicalMaterial color="#0a1020" emissive="#1a5fb4" emissiveIntensity={0.55} roughness={0.05} clearcoat={1} />
        </mesh>
      </group>
      {/* tapa trasera */}
      <group position={[0, 0, CZ.back]}>
        <mesh geometry={back} castShadow receiveShadow>
          <Mat m="black" />
        </mesh>
        {[0.52, 0.52, 0.6].map((x, i) => (
          <mesh key={i} position={[x, 0.22 - i * 0.16, 0.055]} rotation={[deg(90), 0, 0]}>
            <cylinderGeometry args={[0.045, 0.045, 0.02, 40]} />
            <Mat m="steelDark" />
          </mesh>
        ))}
      </group>
      {/* placa principal */}
      <group position={[0, 0, CZ.pcb]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.26, 0.8, 0.028]} />
          <Mat m="pcb" />
        </mesh>
        {(
          [
            [-0.25, 0.08, 0.3, 0.3, "blackGloss"],
            [0.18, 0.16, 0.18, 0.18, "black"],
            [0.2, -0.16, 0.22, 0.12, "black"],
            [-0.32, -0.26, 0.2, 0.1, "black"],
            [0.48, 0.0, 0.1, 0.5, "gold"],
            [-0.52, 0.24, 0.08, 0.2, "copper"],
          ] as Array<[number, number, number, number, MatKey]>
        ).map(([x, y, w, h, m], i) => (
          <mesh key={i} position={[x, y, 0.028]} castShadow>
            <boxGeometry args={[w, h, 0.03]} />
            <Mat m={m} />
          </mesh>
        ))}
        {Array.from({ length: 14 }).map((_, i) => (
          <mesh key={`p${i}`} position={[-0.55 + i * 0.085, -0.37, 0.016]}>
            <boxGeometry args={[0.04, 0.03, 0.006]} />
            <Mat m="gold" />
          </mesh>
        ))}
      </group>
      {/* batería (lado de la empuñadura) */}
      <group position={[0.5, -0.02, CZ.bat]}>
        <mesh geometry={bat} castShadow receiveShadow>
          <Mat m="battery" />
        </mesh>
        <mesh position={[0, 0.12, 0.111]}>
          <planeGeometry args={[0.32, 0.28]} />
          <meshPhysicalMaterial color="#d5d9e0" roughness={0.5} />
        </mesh>
        {[-0.08, 0, 0.08].map((x) => (
          <mesh key={x} position={[x, 0.362, 0]}>
            <boxGeometry args={[0.04, 0.008, 0.08]} />
            <Mat m="gold" />
          </mesh>
        ))}
      </group>
      {/* sensor de imagen en su encapsulado cerámico */}
      <group position={[lx - 0.05, 1.08, CZ.sensor - 0.1]} rotation={[deg(-12), 0, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.64, 0.5, 0.04]} />
          <Mat m="ceramic" />
        </mesh>
        <mesh position={[0, 0, 0.026]}>
          <boxGeometry args={[0.5, 0.36, 0.012]} />
          <meshPhysicalMaterial color="#2a1f55" metalness={0.9} roughness={0.12} iridescence={1} iridescenceIOR={1.7} iridescenceThicknessRange={[200, 900]} clearcoat={1} />
        </mesh>
        <mesh position={[0, 0, 0.036]}>
          <boxGeometry args={[0.56, 0.42, 0.006]} />
          <meshPhysicalMaterial color="#ffffff" transmission={1} roughness={0.02} thickness={0.01} transparent />
        </mesh>
        {Array.from({ length: 12 }).map((_, i) => (
          <mesh key={i} position={[-0.29 + i * 0.053, -0.255, 0]}>
            <boxGeometry args={[0.02, 0.012, 0.03]} />
            <Mat m="gold" />
          </mesh>
        ))}
      </group>
      {/* frente del cuerpo + empuñadura + montura */}
      <group position={[0, 0, CZ.front]}>
        <mesh geometry={front} castShadow receiveShadow>
          <Mat m="leather" />
        </mesh>
        <mesh geometry={grip} position={[0.56, -0.01, 0.12]} castShadow receiveShadow>
          <Mat m="rubber" />
        </mesh>
        <mesh geometry={mountRing} position={[lx, 0, 0.16]} castShadow>
          <Mat m="chrome" />
        </mesh>
        <mesh position={[lx, 0, 0.152]} rotation={[deg(90), 0, 0]}>
          <cylinderGeometry args={[0.27, 0.27, 0.004, 96]} />
          <meshPhysicalMaterial color="#050506" roughness={0.9} />
        </mesh>
        <mesh position={[lx + 0.38, 0.28, 0.16]} rotation={[deg(90), 0, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 0.03, 32]} />
          <Mat m="steel" />
        </mesh>
      </group>
      {/* placa superior con diales: sale hacia arriba */}
      <group position={[0, 0.545, CZ.front - 0.02]}>
        <mesh geometry={top} castShadow receiveShadow>
          <Mat m="black" />
        </mesh>
        <mesh geometry={dial} position={[0.46, 0.12, 0]} rotation={[deg(-90), 0, 0]} castShadow>
          <Mat m="alu" />
        </mesh>
        <mesh geometry={dial} position={[-0.48, 0.12, -0.04]} rotation={[deg(-90), 0, 0]} castShadow>
          <Mat m="alu" />
        </mesh>
        <mesh position={[0.24, 0.11, 0.1]} castShadow>
          <cylinderGeometry args={[0.05, 0.055, 0.06, 48]} />
          <Mat m="chrome" />
        </mesh>
        <mesh position={[lx, 0.1, 0.0]} castShadow>
          <boxGeometry args={[0.34, 0.05, 0.3]} />
          <Mat m="black" />
        </mesh>
      </group>
      {/* objetivo en despiece */}
      <group position={[lx, 0, 0]}>
        <mesh geometry={bayonet} position={[0, 0, CZ.mount]} castShadow>
          <Mat m="chrome" />
        </mesh>
        <mesh geometry={l1} position={[0, 0, CZ.rear]} castShadow>
          <meshPhysicalMaterial {...(M.glass as object)} />
        </mesh>
        <mesh geometry={barrel} position={[0, 0, CZ.barrel]} castShadow receiveShadow>
          <Mat m="black" />
        </mesh>
        <mesh geometry={focus} position={[0, 0, CZ.barrel + 0.05]} castShadow>
          <Mat m="rubber" />
        </mesh>
        <mesh geometry={l2} position={[0, 0, CZ.mid]} castShadow>
          <meshPhysicalMaterial {...(M.glass as object)} />
        </mesh>
        <mesh geometry={frontRing} position={[0, 0, CZ.frontEl - 0.02]} castShadow>
          <Mat m="black" />
        </mesh>
        <mesh geometry={l3} position={[0, 0, CZ.frontEl + 0.1]} castShadow>
          <meshPhysicalMaterial {...(M.glass as object)} />
        </mesh>
      </group>
    </group>
  );
};

export const Camara: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const rot = new THREE.Euler(deg(40), deg(-24) + Math.sin(frame / 60) * deg(0.4), deg(-4));
  const s = 0.64;
  const pos = toWorld(520, 940, width, height);
  const P = useGroupProjector(pos, rot, s);
  const lx = -0.1;
  return (
    <>
      <Stage3D camZ={CAMZ} fov={FOV}>
        <group position={pos} rotation={rot} scale={s}>
          <CameraModel />
        </group>
      </Stage3D>
      <Labels
        P={P}
        items={[
          { text: "pantalla", sub: "OLED 3.0\"", anchor: [0.48, 0.28, CZ.lcd + 0.03], side: "right", dy: -60 },
          { text: "placa base", sub: "procesador", anchor: [0.5, 0.3, CZ.pcb + 0.04], side: "right", dy: -40 },
          { text: "batería", anchor: [0.5, -0.15, CZ.bat + 0.12], side: "right", dy: 110 },
          { text: "dial de modos", anchor: [-0.48, 0.71, CZ.front - 0.06], side: "left", dy: 40 },
          { text: "sensor", sub: "full frame", anchor: [lx - 0.3, 1.18, CZ.sensor - 0.06], side: "left", dy: -30 },
          { text: "lentes", sub: "3 grupos", anchor: [lx - 0.2, -0.2, CZ.frontEl + 0.1], side: "left", dy: 170 },
        ]}
      />
    </>
  );
};

/* =====================================================================
 * 3) MOTOR EN PIEZAS: 4 cilindros en línea, despiece vertical
 * ===================================================================== */

const BORES = [-0.6, -0.2, 0.2, 0.6];
// y de cada pieza ya en despiece (de abajo hacia arriba)
const EY = { pan: -1.62, crank: -1.12, block: -0.42, pistons: 0.42, gasket: 0.78, head: 1.04, cams: 1.42, cover: 1.78 };

const Crankshaft: React.FC = () => {
  const cw = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.2, 0.2, 0.05, 64, 1, false, Math.PI / 2, Math.PI);
    g.rotateZ(Math.PI / 2);
    return g;
  }, []);
  const throws = [0.11, -0.11, -0.11, 0.11];
  return (
    <group>
      {/* apoyos de bancada */}
      {[-0.8, -0.4, 0, 0.4, 0.8].map((x) => (
        <mesh key={x} position={[x, 0, 0]} rotation={[0, 0, deg(90)]} castShadow>
          <cylinderGeometry args={[0.065, 0.065, 0.14, 64]} />
          <Mat m="chrome" />
        </mesh>
      ))}
      {BORES.map((x, i) => (
        <group key={x} position={[x, 0, 0]}>
          {/* muñequilla */}
          <mesh position={[0, throws[i], 0]} rotation={[0, 0, deg(90)]} castShadow>
            <cylinderGeometry args={[0.06, 0.06, 0.14, 64]} />
            <Mat m="chrome" />
          </mesh>
          {/* brazos + contrapesos */}
          {[-0.1, 0.1].map((dx) => (
            <group key={dx} position={[dx, 0, 0]}>
              <mesh position={[0, throws[i] / 2, 0]} castShadow>
                <boxGeometry args={[0.055, Math.abs(throws[i]) + 0.14, 0.16]} />
                <Mat m="steel" />
              </mesh>
              <mesh geometry={cw} rotation={[throws[i] > 0 ? Math.PI : 0, 0, 0]} castShadow>
                <Mat m="steel" />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      {/* volante */}
      <mesh position={[1.0, 0, 0]} rotation={[0, 0, deg(90)]} castShadow receiveShadow>
        <cylinderGeometry args={[0.36, 0.36, 0.06, 128]} />
        <Mat m="steelDark" />
      </mesh>
      <mesh position={[1.0, 0, 0]} rotation={[0, deg(90), 0]}>
        <torusGeometry args={[0.36, 0.018, 12, 160]} />
        <Mat m="steel" />
      </mesh>
      {/* polea delantera */}
      <mesh position={[-0.98, 0, 0]} rotation={[0, 0, deg(90)]} castShadow>
        <cylinderGeometry args={[0.12, 0.12, 0.1, 64]} />
        <Mat m="black" />
      </mesh>
    </group>
  );
};

const Piston: React.FC<{ up: number }> = ({ up }) => (
  <group position={[0, up, 0]}>
    <mesh castShadow receiveShadow>
      <cylinderGeometry args={[0.15, 0.15, 0.17, 96]} />
      <Mat m="alu" />
    </mesh>
    <mesh position={[0, 0.088, 0]}>
      <cylinderGeometry args={[0.145, 0.15, 0.008, 96]} />
      <Mat m="aluCast" />
    </mesh>
    {[0.05, 0.025, 0.0].map((y) => (
      <mesh key={y} position={[0, y, 0]} rotation={[deg(90), 0, 0]}>
        <torusGeometry args={[0.151, 0.004, 8, 96]} />
        <Mat m="steelDark" />
      </mesh>
    ))}
    {/* biela */}
    <mesh position={[0, -0.24, 0]} castShadow>
      <boxGeometry args={[0.045, 0.34, 0.07]} />
      <Mat m="steel" />
    </mesh>
    <mesh position={[0, -0.42, 0]} rotation={[0, deg(90), 0]} castShadow>
      <torusGeometry args={[0.065, 0.025, 16, 64]} />
      <Mat m="steel" />
    </mesh>
    <mesh position={[0, -0.04, 0]} rotation={[0, 0, deg(90)]}>
      <cylinderGeometry args={[0.028, 0.028, 0.31, 32]} />
      <Mat m="chrome" />
    </mesh>
  </group>
);

const EngineModel: React.FC = () => {
  const block = useMemo(() => rbox(1.62, 0.72, 0.64, 0.05), []);
  const pan = useMemo(() => rbox(1.6, 0.18, 0.62, 0.05), []);
  const sump = useMemo(() => rbox(0.8, 0.2, 0.52, 0.06), []);
  const head = useMemo(() => rbox(1.62, 0.28, 0.62, 0.05), []);
  const cover = useMemo(() => rbox(1.6, 0.16, 0.58, 0.07), []);
  const coil = useMemo(() => rbox(0.12, 0.16, 0.2, 0.03), []);
  const lobe = useMemo(() => {
    const s = new THREE.Shape();
    s.absellipse(0, 0.012, 0.045, 0.06, 0, Math.PI * 2, false, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 32 });
    g.translate(0, 0, -0.0225);
    g.rotateY(Math.PI / 2);
    return g;
  }, []);
  const gear = useMemo(() => knurl(0.15, 0.04, 40), []);
  return (
    <group>
      {/* cárter */}
      <group position={[0, EY.pan, 0]}>
        <mesh geometry={pan} castShadow receiveShadow>
          <Mat m="aluCast" />
        </mesh>
        <mesh geometry={sump} position={[0.3, -0.16, 0]} castShadow receiveShadow>
          <Mat m="aluCast" />
        </mesh>
        <mesh position={[0.55, -0.26, 0.12]}>
          <cylinderGeometry args={[0.035, 0.035, 0.03, 6]} />
          <Mat m="steel" />
        </mesh>
      </group>
      {/* cigüeñal */}
      <group position={[0, EY.crank, 0]}>
        <Crankshaft />
      </group>
      {/* bloque con cilindros */}
      <group position={[0, EY.block, 0]}>
        <mesh geometry={block} castShadow receiveShadow>
          <Mat m="aluCast" />
        </mesh>
        {BORES.map((x) => (
          <group key={x} position={[x, 0.361, 0]}>
            <mesh>
              <cylinderGeometry args={[0.152, 0.152, 0.004, 96]} />
              <meshPhysicalMaterial color="#0e0f11" roughness={0.3} metalness={0.8} />
            </mesh>
            <mesh rotation={[deg(90), 0, 0]}>
              <torusGeometry args={[0.158, 0.008, 12, 96]} />
              <Mat m="chrome" />
            </mesh>
          </group>
        ))}
        {/* nervaduras laterales */}
        {[-0.7, -0.4, 0, 0.4, 0.7].map((x) => (
          <mesh key={x} position={[x, -0.05, 0.325]} castShadow>
            <boxGeometry args={[0.04, 0.56, 0.03]} />
            <Mat m="aluCast" />
          </mesh>
        ))}
        {[-0.55, 0.15].map((x) => (
          <mesh key={x} position={[x, 0.12, 0.33]} rotation={[deg(90), 0, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 0.02, 40]} />
            <Mat m="steel" />
          </mesh>
        ))}
      </group>
      {/* pistones y bielas (1 y 4 arriba, 2 y 3 abajo, como el cigüeñal) */}
      <group position={[0, EY.pistons, 0]}>
        {BORES.map((x, i) => (
          <group key={x} position={[x, 0, 0]}>
            <Piston up={i === 0 || i === 3 ? 0.06 : -0.06} />
          </group>
        ))}
      </group>
      {/* junta de culata */}
      <group position={[0, EY.gasket, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.6, 0.014, 0.62]} />
          <meshPhysicalMaterial color="#6a6f78" metalness={0.9} roughness={0.35} />
        </mesh>
        {BORES.map((x) => (
          <group key={x} position={[x, 0.008, 0]}>
            <mesh>
              <cylinderGeometry args={[0.15, 0.15, 0.003, 96]} />
              <meshPhysicalMaterial color="#0a0a0c" roughness={0.6} />
            </mesh>
            <mesh rotation={[deg(90), 0, 0]}>
              <torusGeometry args={[0.16, 0.006, 8, 96]} />
              <Mat m="steel" />
            </mesh>
          </group>
        ))}
      </group>
      {/* culata con muelles de válvula y pozos de bujía */}
      <group position={[0, EY.head, 0]}>
        <mesh geometry={head} castShadow receiveShadow>
          <Mat m="alu" />
        </mesh>
        {BORES.map((x) => (
          <group key={x} position={[x, 0.14, 0]}>
            <mesh position={[0, 0.03, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 0.06, 40]} />
              <meshPhysicalMaterial color="#0e0f11" roughness={0.4} />
            </mesh>
            {[-0.08, 0.08].map((dx) =>
              [-0.15, 0.15].map((z) => (
                <mesh key={`${dx}${z}`} position={[dx, 0.04, z]} castShadow>
                  <cylinderGeometry args={[0.035, 0.035, 0.08, 24]} />
                  <Mat m="copper" />
                </mesh>
              )),
            )}
          </group>
        ))}
      </group>
      {/* árboles de levas (admisión y escape) */}
      <group position={[0, EY.cams, 0]}>
        {[-0.15, 0.15].map((z, k) => (
          <group key={z} position={[0, 0, z]}>
            <mesh rotation={[0, 0, deg(90)]} castShadow>
              <cylinderGeometry args={[0.03, 0.03, 1.62, 40]} />
              <Mat m="chrome" />
            </mesh>
            {BORES.flatMap((x) => [-0.08, 0.08].map((dx) => x + dx)).map((x, i) => (
              <mesh key={x} geometry={lobe} position={[x, 0, 0]} rotation={[deg(i * 47 + k * 90), 0, 0]} castShadow>
                <Mat m="steel" />
              </mesh>
            ))}
            <mesh geometry={gear} position={[-0.86, 0, 0]} rotation={[0, deg(90), 0]} castShadow>
              <Mat m="steelDark" />
            </mesh>
          </group>
        ))}
      </group>
      {/* tapa de balancines con bobinas */}
      <group position={[0, EY.cover, 0]}>
        <mesh geometry={cover} castShadow receiveShadow>
          <Mat m="wrinkle" />
        </mesh>
        {BORES.map((x) => (
          <group key={x} position={[x, 0.14, 0]}>
            <mesh geometry={coil} castShadow>
              <Mat m="blackGloss" />
            </mesh>
            <mesh position={[0, 0.085, -0.04]}>
              <boxGeometry args={[0.06, 0.02, 0.06]} />
              <Mat m="red" />
            </mesh>
          </group>
        ))}
        <mesh position={[0.62, 0.11, 0.2]} castShadow>
          <cylinderGeometry args={[0.06, 0.06, 0.05, 48]} />
          <Mat m="gold" />
        </mesh>
      </group>
    </group>
  );
};

export const Motor: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const rot = new THREE.Euler(deg(20), deg(-30) + Math.sin(frame / 60) * deg(0.4), 0);
  const s = 0.72;
  const pos = toWorld(430, 990, width, height);
  const P = useGroupProjector(pos, rot, s);
  return (
    <>
      <Stage3D camZ={CAMZ} fov={FOV} floorY={-2.1}>
        <group position={pos} rotation={rot} scale={s}>
          <EngineModel />
        </group>
      </Stage3D>
      <Labels
        P={P}
        rightX={1030}
        items={[
          { text: "tapa de balancines", anchor: [0.8, EY.cover, 0.29], side: "right" },
          { text: "árboles de levas", sub: "DOHC", anchor: [0.8, EY.cams, 0.15], side: "right" },
          { text: "culata", sub: "16 válvulas", anchor: [0.81, EY.head, 0.31], side: "right" },
          { text: "pistones", anchor: [0.75, EY.pistons + 0.06, 0.0], side: "right" },
          { text: "bloque", sub: "4 en línea", anchor: [0.81, EY.block, 0.32], side: "right" },
          { text: "cigüeñal", anchor: [1.0, EY.crank + 0.36, 0], side: "right" },
          { text: "cárter", anchor: [0.8, EY.pan, 0.31], side: "right" },
        ]}
      />
    </>
  );
};
