import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { getQuality, qn } from "../quality";

/**
 * Diafragma de iris 3D procedural (laminas metalicas que abren/cierran segun una prop).
 * Va DENTRO de un <Stage3D>; no crea canvas ni luces. Todo es funcion de las props:
 * la geometria de cada lamina es fija (useMemo por blades/radius) y solo cambian las
 * matrices. Cada lamina tiene su borde interior recto tangente al circulo de radio r,
 * asi el hueco es un poligono regular exacto; la placa es larga y un shader la recorta
 * a la carcasa (discard fuera de `radius`), por eso nunca quedan huecos al abrir/cerrar.
 * Solape ciclico: z = i*0.003 + inclinacion de 2.5 grados (el extremo +v sube sobre la vecina).
 */

export type ApertureIrisProps = {
  open?: number; // 0..1: radio del hueco = lerp(rMin, rMax, open) * radius (default 1)
  fNumber?: number; // alternativa a open: radio = rMax*radius*(fMin/fNumber), clamp [rMin,rMax]*radius
  fMin?: number; // f mas abierto (default 1.4)
  blades?: number; // 5..12 (default 7)
  radius?: number; // radio exterior de la carcasa (default 1)
  rMin?: number; // fraccion minima del hueco (default 0.06)
  rMax?: number; // fraccion maxima del hueco (default 0.82)
  twist?: number; // grados extra que giran las laminas al cerrar (default 40)
  bladeColor?: string;
  ringColor?: string;
  light?: number; // 0..1 disco emisivo calido detras (brillo ~ area del hueco)
  lightColor?: string;
  markings?: boolean; // escala f grabada en el anillo
  position?: [number, number, number];
  rotation?: [number, number, number];
};

type RadiusArgs = { open?: number; fNumber?: number; fMin?: number; radius?: number; rMin?: number; rMax?: number };

/** Radio (apotema) del hueco; mismo calculo que el componente. */
export const irisRadius = (p: RadiusArgs): number => {
  const radius = p.radius ?? 1;
  const rMin = p.rMin ?? 0.06;
  const rMax = p.rMax ?? 0.82;
  const lo = rMin * radius;
  const hi = rMax * radius;
  if (p.fNumber !== undefined) {
    const r = hi * ((p.fMin ?? 1.4) / Math.max(p.fNumber, 1e-6));
    return Math.min(hi, Math.max(lo, r));
  }
  const o = Math.min(1, Math.max(0, p.open ?? 1));
  return lo + (hi - lo) * o;
};

/**
 * Vertices del poligono del hueco (apotema r). `rotationRad` es el angulo de la normal del
 * primer lado (el de la lamina 0), igual que el angulo a_0 de las laminas.
 */
export const irisPolygon = (blades: number, r: number, rotationRad: number): [number, number][] => {
  const n = Math.max(3, Math.round(blades));
  const rv = r / Math.cos(Math.PI / n);
  const out: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const a = rotationRad + Math.PI / n + (2 * Math.PI * k) / n;
    out.push([rv * Math.cos(a), rv * Math.sin(a)]);
  }
  return out;
};

const F_STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 16];

const TILT = (2.5 * Math.PI) / 180;
const Z_STEP = 0.003;

export const ApertureIris: React.FC<ApertureIrisProps> = ({
  open = 1,
  fNumber,
  fMin = 1.4,
  blades = 7,
  radius = 1,
  rMin = 0.06,
  rMax = 0.82,
  twist = 40,
  bladeColor = "#17181c",
  ringColor = "#3a3d44",
  light = 0,
  lightColor = "#fff2d6",
  markings = false,
  position,
  rotation,
}) => {
  const q = getQuality();
  const eco = q.level === "eco";
  const n = Math.max(5, Math.min(12, Math.round(blades)));
  const r = irisRadius({ open, fNumber, fMin, radius, rMin, rMax });
  const rMaxR = rMax * radius;
  const twistRad = (twist * Math.PI) / 180;
  const twistNow = twistRad * (1 - r / rMaxR);

  const curveSeg = Math.min(48, Math.max(12, qn(24)));

  // Geometria de lamina: borde interior recto en u=0, placa hacia +u (afuera) y hacia ambos lados en v.
  const bladeGeo = useMemo(() => {
    const t = Math.tan(Math.PI / n);
    const wl = 1.05 * radius * t;
    const wr = 1.7 * radius * t;
    const H = radius * 1.0;
    const c = Math.min(wl, H) * 0.35;
    const s = new THREE.Shape();
    s.moveTo(0, -wl);
    s.lineTo(0, wr);
    s.lineTo(H - c, wr);
    s.quadraticCurveTo(H, wr, H, wr - c);
    s.lineTo(H, -wl + c);
    s.quadraticCurveTo(H, -wl, H - c, -wl);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.012 * radius,
      bevelEnabled: true,
      bevelThickness: 0.0015 * radius,
      bevelSize: 0.0015 * radius,
      bevelSegments: 1,
      curveSegments: curveSeg,
    });
    return g;
  }, [n, radius, curveSeg]);

  // Un material por lamina (uniform con la matriz local para recortar a la carcasa).
  const bladeMats = useMemo(() => {
    return Array.from({ length: n }, (_, i) => {
      const uniforms = { uM: { value: new THREE.Matrix4() }, uClip: { value: radius * 1.0 } };
      const col = new THREE.Color(bladeColor);
      col.offsetHSL(0, 0, ((i % 3) - 1) * 0.008);
      const m = new THREE.MeshPhysicalMaterial({
        color: col,
        metalness: 0.6,
        roughness: 0.42,
        clearcoat: eco ? 0 : 0.3,
        clearcoatRoughness: 0.35,
        side: THREE.DoubleSide,
      });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uM = uniforms.uM;
        sh.uniforms.uClip = uniforms.uClip;
        sh.vertexShader = sh.vertexShader
          .replace("#include <common>", "#include <common>\nuniform mat4 uM;\nvarying vec3 vIris;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvIris = (uM * vec4(transformed, 1.0)).xyz;");
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform float uClip;\nvarying vec3 vIris;")
          .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (length(vIris.xy) > uClip) discard;");
      };
      m.customProgramCacheKey = () => "apertureIrisBlade";
      return { m, uniforms };
    });
  }, [n, radius, bladeColor, eco]);

  const ringGeo = useMemo(() => {
    const seg = Math.min(128, Math.max(32, qn(64)));
    const s = new THREE.Shape();
    s.absarc(0, 0, 1.08 * radius, 0, Math.PI * 2, false);
    const h = new THREE.Path();
    h.absarc(0, 0, 0.9 * radius, 0, Math.PI * 2, true);
    s.holes.push(h);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.12 * radius,
      bevelEnabled: true,
      bevelThickness: 0.008 * radius,
      bevelSize: 0.008 * radius,
      bevelSegments: 2,
      curveSegments: seg,
    });
    g.translate(0, 0, -0.045 * radius);
    return g;
  }, [radius]);

  const lightGeo = useMemo(() => new THREE.CircleGeometry(rMaxR, Math.min(96, Math.max(32, qn(64)))), [rMaxR]);

  const haloMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        uniforms: { uColor: { value: new THREE.Color(lightColor) }, uAmt: { value: 0 } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader:
          "uniform vec3 uColor; uniform float uAmt; varying vec2 vUv; void main(){ float d = length(vUv - 0.5) * 2.0; float f = pow(max(0.0, 1.0 - d), 1.6); gl_FragColor = vec4(uColor * f * uAmt, 1.0); }",
      }),
    [lightColor],
  );

  const ringMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: ringColor,
        metalness: 0.8,
        roughness: 0.35,
        clearcoat: eco ? 0 : 0.2,
      }),
    [ringColor, eco],
  );

  const markTex = useMemo(() => {
    if (!markings || typeof document === "undefined") return null;
    const S = 1024;
    const cv = document.createElement("canvas");
    cv.width = cv.height = S;
    const ctx = cv.getContext("2d");
    if (!ctx) return null;
    const k = S / (2.2 * radius); // px por unidad de mundo
    ctx.translate(S / 2, S / 2);
    ctx.fillStyle = "#e9ecf2";
    ctx.strokeStyle = "#e9ecf2";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(0.07 * radius * k)}px sans-serif`;
    F_STOPS.forEach((f, i) => {
      const a = ((150 - i * 20) * Math.PI) / 180;
      const ca = Math.cos(a);
      const sa = -Math.sin(a); // canvas: y hacia abajo
      ctx.lineWidth = Math.max(2, 0.006 * radius * k);
      ctx.beginPath();
      ctx.moveTo(ca * 0.915 * radius * k, sa * 0.915 * radius * k);
      ctx.lineTo(ca * 0.945 * radius * k, sa * 0.945 * radius * k);
      ctx.stroke();
      ctx.save();
      ctx.translate(ca * 1.0 * radius * k, sa * 1.0 * radius * k);
      ctx.rotate(-a + Math.PI / 2);
      ctx.fillText(String(f), 0, 0);
      ctx.restore();
    });
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [markings, radius]);

  const markGeo = useMemo(() => new THREE.PlaneGeometry(2.2 * radius, 2.2 * radius), [radius]);

  useEffect(() => () => bladeGeo.dispose(), [bladeGeo]);
  useEffect(() => () => bladeMats.forEach((b) => b.m.dispose()), [bladeMats]);
  useEffect(() => () => ringGeo.dispose(), [ringGeo]);
  useEffect(() => () => lightGeo.dispose(), [lightGeo]);
  useEffect(() => () => haloMat.dispose(), [haloMat]);
  useEffect(() => () => ringMat.dispose(), [ringMat]);
  useEffect(() => () => markGeo.dispose(), [markGeo]);
  useEffect(() => () => markTex?.dispose(), [markTex]);

  // Transformaciones por lamina (solo dependen de las props).
  const area = Math.min(1, (r / rMaxR) * (r / rMaxR));
  const lightAmt = Math.min(1, Math.max(0, light)) * area;
  haloMat.uniforms.uAmt.value = lightAmt * 0.6;

  const transforms = bladeMats.map((b, i) => {
    const a = (2 * Math.PI * i) / n + twistNow;
    const pos: [number, number, number] = [r * Math.cos(a), r * Math.sin(a), i * Z_STEP * radius];
    const rot: [number, number, number, "ZXY"] = [TILT, 0, a, "ZXY"];
    b.uniforms.uM.value.compose(
      new THREE.Vector3(pos[0], pos[1], pos[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], "ZXY")),
      new THREE.Vector3(1, 1, 1),
    );
    return { pos, rot };
  });

  return (
    <group position={position} rotation={rotation}>
      {/* luz detras: solo se ve por el hueco */}
      {light > 0 && (
        <>
          <mesh geometry={lightGeo} position={[0, 0, -0.05 * radius]}>
            <meshBasicMaterial color={lightColor} toneMapped={false} transparent opacity={lightAmt} depthWrite={false} />
          </mesh>
          <mesh geometry={lightGeo} position={[0, 0, -0.04 * radius]} material={haloMat} />
        </>
      )}
      {bladeMats.map((b, i) => (
        <mesh key={i} geometry={bladeGeo} material={b.m} position={transforms[i].pos} rotation={transforms[i].rot} />
      ))}
      <mesh geometry={ringGeo} material={ringMat} />
      {markTex && (
        <mesh geometry={markGeo} position={[0, 0, (0.075 + 0.0085) * radius + 0.0005]}>
          <meshBasicMaterial map={markTex} transparent toneMapped={false} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
};
