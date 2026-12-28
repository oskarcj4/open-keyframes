import React, { useLayoutEffect, useMemo } from "react";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { Easing, useCurrentFrame, useVideoConfig } from "remotion";
import { noise2D } from "@remotion/noise";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { ease } from "./anim";
import { getQuality } from "./quality";
import { MonoLabel } from "./Studio";
import { alpha } from "./theme";
import { useTheme } from "./theme";

/**
 * Cámara orbital por frame (Cam3D / camAt / projectToScreen / pxPerMeter): todo es función pura
 * de (keys, t), así que el rig 3D de Stage3D y los overlays 2D calculan exactamente la misma
 * cámara sin estado entre frames (Remotion renderiza frames sueltos y en desorden).
 */
export type Vec3 = [number, number, number];
export type Cam3D = { target: Vec3; dist: number; yaw: number; pitch: number; fov?: number; roll?: number; screenY?: number; shake?: number; time?: number };
export type CamKey3D = Cam3D & { t: number; dur?: number; ease?: "inOut" | "out" | "linear" };

const RAD = Math.PI / 180;
const CANVAS_H = 1920;

/** Posición de la cámara (sin temblor): target + dist*(cos(p)sin(y), sin(p), cos(p)cos(y)). */
export const camPosition = (c: Cam3D): Vec3 => {
  const y = c.yaw * RAD;
  const p = c.pitch * RAD;
  return [c.target[0] + c.dist * Math.cos(p) * Math.sin(y), c.target[1] + c.dist * Math.sin(p), c.target[2] + c.dist * Math.cos(p) * Math.cos(y)];
};

/** Temblor determinista: offset de posición (m) y roll extra (grados), función de cam.time. */
const shakeOf = (c: Cam3D): { dx: number; dy: number; dz: number; roll: number } => {
  const s = c.shake ?? 0;
  if (s <= 0) return { dx: 0, dy: 0, dz: 0, roll: 0 };
  const tm = c.time ?? 0;
  const k = s * 0.006 * c.dist;
  return {
    dx: k * noise2D("cs-x", tm * 9, 0),
    dy: k * noise2D("cs-y", 0, tm * 9),
    dz: k * noise2D("cs-z", tm * 9, tm * 9),
    roll: s * 0.5 * noise2D("cs-r", tm * 7, 3),
  };
};

const EASES = {
  inOut: Easing.bezier(0.65, 0, 0.2, 1),
  out: Easing.bezier(0.2, 0.7, 0.2, 1),
  linear: (x: number) => x,
};
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** Cámara en el instante t a partir de keys (cada key es la cámara que LLEGA en su t). Pura, sin React. */
export const camAt = (keys: CamKey3D[], t: number, orbit?: { yawPerSec: number; t0?: number }): Cam3D => {
  const ks = [...keys].sort((a, b) => a.t - b.t);
  let out: Cam3D;
  const first = ks[0];
  const last = ks[ks.length - 1];
  const pick = (k: Cam3D): Cam3D => ({ target: [k.target[0], k.target[1], k.target[2]], dist: k.dist, yaw: k.yaw, pitch: k.pitch, fov: k.fov ?? 24, roll: k.roll ?? 0, screenY: k.screenY ?? 1000, shake: k.shake ?? 0 });
  if (t <= first.t) out = pick(first);
  else if (t >= last.t) out = pick(last);
  else {
    let bi = 1;
    while (bi < ks.length - 1 && ks[bi].t <= t) bi++;
    const a = ks[bi - 1];
    const b = ks[bi];
    const start = Math.max(a.t, b.t - (b.dur ?? 0.8));
    if (t < start) out = pick(a);
    else {
      const p = b.t > start ? Math.min(1, Math.max(0, (t - start) / (b.t - start))) : 1;
      const u = EASES[b.ease ?? "inOut"](p);
      const A = pick(a);
      const B = pick(b);
      const dist = Math.exp(lerp(Math.log(A.dist), Math.log(B.dist), u));
      const w = A.dist !== B.dist ? (dist - A.dist) / (B.dist - A.dist) : u;
      out = {
        target: [lerp(A.target[0], B.target[0], w), lerp(A.target[1], B.target[1], w), lerp(A.target[2], B.target[2], w)],
        dist,
        yaw: lerp(A.yaw, B.yaw, u),
        pitch: lerp(A.pitch, B.pitch, u),
        fov: lerp(A.fov!, B.fov!, u),
        roll: lerp(A.roll!, B.roll!, u),
        screenY: lerp(A.screenY!, B.screenY!, u),
        shake: lerp(A.shake!, B.shake!, u),
      };
    }
  }
  if (orbit) out.yaw += orbit.yawPerSec * (t - (orbit.t0 ?? 0));
  out.time = t;
  return out;
};

/** Escribe en una PerspectiveCamera la cámara del rig (compartido por el render y por projectToScreen). */
const applyCam = (camera: THREE.PerspectiveCamera, c: Cam3D, W: number, H: number) => {
  const p = camPosition(c);
  const sk = shakeOf(c);
  camera.position.set(p[0] + sk.dx, p[1] + sk.dy, p[2] + sk.dz);
  camera.up.set(0, 1, 0);
  camera.lookAt(c.target[0], c.target[1], c.target[2]);
  const roll = (c.roll ?? 0) + sk.roll;
  if (roll !== 0) camera.rotateZ(roll * RAD);
  camera.fov = c.fov ?? 24;
  camera.aspect = W / H;
  camera.near = Math.max(0.002, c.dist / 150);
  camera.far = c.dist * 60 + 150;
  camera.setViewOffset(W, H, 0, H / 2 - (c.screenY ?? 1000) * (H / CANVAS_H), W, H);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
};

const _pc = new THREE.PerspectiveCamera();
const _pv = new THREE.Vector3();
const _pq = new THREE.Vector3();

/** Proyecta un punto del mundo a px del lienzo con la misma cámara del rig (coincide al píxel). */
export const projectToScreen = (p: Vec3, cam: Cam3D, size: { width: number; height: number } = { width: 1080, height: 1920 }) => {
  applyCam(_pc, cam, size.width, size.height);
  _pv.set(p[0], p[1], p[2]);
  _pq.copy(_pv).applyMatrix4(_pc.matrixWorldInverse);
  const depth = -_pq.z;
  _pv.project(_pc);
  const visible = depth > 0 && Math.abs(_pv.x) <= 1 && Math.abs(_pv.y) <= 1;
  return { x: ((_pv.x + 1) / 2) * size.width, y: ((1 - _pv.y) / 2) * size.height, depth, visible };
};

/** Píxeles por metro en el plano del target. */
export const pxPerMeter = (cam: Cam3D, height = 1920) => height / (2 * cam.dist * Math.tan(((cam.fov ?? 24) * RAD) / 2));

/** Reflejos de estudio reales: un cuarto con softboxes convertido en mapa de entorno (PMREM). */
const StudioEnv: React.FC<{ intensity?: number }> = ({ intensity = 0.9 }) => {
  const { gl, scene, invalidate } = useThree();
  // PMREM dibuja con el mismo renderer: hacerlo en pleno render de React deja el estado de WebGL
  // a medias y los primeros objetos del frame salen invisibles. Por eso va en un layout effect
  // (antes de que Remotion capture el frame) y al final se restaura el estado del renderer.
  // La generación depende solo de [gl, scene]: la intensidad (animable) se escribe en el render.
  useLayoutEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const tex = pm.fromScene(room, 0.04).texture;
    pm.dispose();
    gl.setRenderTarget(null);
    gl.resetState();
    scene.environment = tex;
    invalidate();
    return () => {
      scene.environment = null;
      tex.dispose();
    };
  }, [gl, scene, invalidate]);
  (scene as unknown as { environmentIntensity: number }).environmentIntensity = intensity;
  return null;
};

/** Cámara orbital: se escribe en el CUERPO del render (primer hijo del canvas) para que el frame ya la vea. */
const CameraRig: React.FC<{ view: Cam3D }> = ({ view }) => {
  const { camera, size } = useThree();
  applyCam(camera as THREE.PerspectiveCamera, view, size.width, size.height);
  return null;
};

/** Niebla exponencial y color de fondo, escritos en el render (animables por frame). */
const SceneAtmos: React.FC<{ fog?: { color: string; density: number } | null; background?: string | null }> = ({ fog, background }) => {
  const { scene } = useThree();
  const fogObj = useMemo(() => new THREE.FogExp2("#000000", 0), []);
  const bgObj = useMemo(() => new THREE.Color(), []);
  if (fog) {
    fogObj.color.set(fog.color);
    fogObj.density = fog.density;
    scene.fog = fogObj;
  } else scene.fog = null;
  if (background) {
    bgObj.set(background);
    scene.background = bgObj;
  } else scene.background = null;
  useLayoutEffect(
    () => () => {
      scene.fog = null;
      scene.background = null;
    },
    [scene],
  );
  return null;
};

/** Rig 'world': hemisferio + ambiente + sol con sombra ortográfica que sigue al encuadre. */
const WorldLights: React.FC<{ target: Vec3; dist: number; fov: number; light: number; keyColor: string; keyDir: Vec3 }> = ({ target, dist, fov, light, keyColor, keyDir }) => {
  const sm = getQuality().shadowMap;
  const key = useMemo(() => {
    const l = new THREE.DirectionalLight("#ffffff", 1);
    l.castShadow = true;
    l.shadow.mapSize.set(sm, sm);
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.02;
    l.shadow.radius = 4;
    return l;
  }, [sm]);
  useLayoutEffect(() => () => key.dispose(), [key]);
  const S = 0.75 * 2 * dist * Math.tan((fov * RAD) / 2);
  const d = new THREE.Vector3(keyDir[0], keyDir[1], keyDir[2]).normalize();
  key.color.set(keyColor);
  key.intensity = 2.2 * light;
  key.position.set(target[0] + d.x * (3 * S + 5), target[1] + d.y * (3 * S + 5), target[2] + d.z * (3 * S + 5));
  key.target.position.set(target[0], target[1], target[2]);
  key.target.updateMatrixWorld();
  const sc = key.shadow.camera;
  sc.left = -S;
  sc.right = S;
  sc.top = S;
  sc.bottom = -S;
  sc.near = 0.1;
  sc.far = 6 * S + 10;
  sc.updateProjectionMatrix();
  return (
    <>
      <hemisphereLight args={["#9fb3d9", "#1a1410", 0.55 * light]} />
      <ambientLight intensity={0.12 * light} />
      <primitive object={key} />
      <primitive object={key.target} />
    </>
  );
};

/**
 * Escenario 3D compartido por todo el kit: luces de estudio de 3 puntos, sombras suaves sobre
 * un piso invisible, reflejos (envMap) y supersampling según el perfil de potencia.
 * Úsalo para tus propios objetos 3D:  <Stage3D camZ={7}> <mesh .../> </Stage3D>
 *
 * Opcionales para mundos en metros: view (cámara orbital por frame, ver camAt), lighting='world'
 * (sol con sombra que sigue al encuadre), light (multiplicador de luces y entorno), keyColor/keyDir,
 * envIntensity, fog y background. Sin ellas se comporta como siempre.
 */
export const Stage3D: React.FC<{
  camZ?: number;
  fov?: number;
  floorY?: number | null; // y del piso que recibe la sombra (null = sin piso)
  view?: Cam3D;
  lighting?: "studio" | "world";
  light?: number;
  keyColor?: string;
  keyDir?: Vec3;
  envIntensity?: number;
  fog?: { color: string; density: number } | null;
  background?: string | null;
  children: React.ReactNode;
}> = ({ camZ = 7, fov = 30, floorY = null, view, lighting = "studio", light = 1, keyColor = "#fff1dc", keyDir = [-0.45, 1, 0.55], envIntensity, fog = null, background = null, children }) => {
  const { width, height } = useVideoConfig();
  const t = useTheme();
  const q = getQuality();
  const sm = q.shadowMap;
  const world = lighting === "world";
  const env = (envIntensity ?? (world ? 0.45 : 0.9)) * light;
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <ThreeCanvas
        width={width}
        height={height}
        dpr={q.dpr}
        camera={{ fov: view?.fov ?? fov, position: [0, 0, camZ] }}
        gl={{ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true }}
        shadows="soft"
      >
        {view && <CameraRig view={view} />}
        {(fog || background) && <SceneAtmos fog={fog} background={background} />}
        {q.envMap && <StudioEnv intensity={env} />}
        {world ? (
          <WorldLights target={view?.target ?? [0, 0, 0]} dist={view?.dist ?? camZ} fov={view?.fov ?? fov} light={light} keyColor={keyColor} keyDir={keyDir} />
        ) : (
          <>
            <ambientLight intensity={(q.envMap ? 0.25 : 0.55) * light} />
            <hemisphereLight args={["#ffffff", "#202030", (q.envMap ? 0.35 : 0.6) * light]} />
            <directionalLight position={[3, 6, 4]} intensity={2.4 * light} castShadow shadow-mapSize-width={sm} shadow-mapSize-height={sm} shadow-bias={-0.0004} shadow-radius={6}>
              <orthographicCamera attach="shadow-camera" args={[-4, 4, 4, -4, 0.5, 20]} />
            </directionalLight>
            <directionalLight position={[-4, 2, -3]} intensity={1.1 * light} color={t.accent} />
            <pointLight position={[0, -2, 3]} intensity={0.6 * light} color={t.accent2} />
          </>
        )}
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
const projector = (fov: number, camZ: number, width: number, height: number) => {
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
