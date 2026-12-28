// Banco óptico: sensor de cámara (imagen proyectada con desenfoque/inversión/aberración), riel de
// enfoque y fondo con retícula. Todo vive dentro de un <Stage3D> y es función de las props (la
// escena calcula con el frame): los uniforms se reescriben en cada render, sin recrear materiales.
// La imagen del sensor es un SDF en un ShaderMaterial: el desenfoque es el ancho del borde, así
// blur 0->1 y flip 0->1 son continuos sin geometría nueva.
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { getQuality, qn } from "../quality";
import { useTheme } from "../theme";


// ---------------------------------------------------------------- SensorPlane
export type SensorPlaneProps = {
  x: number;
  height?: number;
  width?: number;
  turn?: number;
  image?: "arrow" | "none";
  imageOpacity?: number;
  imageColor?: string;
  imageScale?: number;
  flip?: number;
  blur?: number;
  exposure?: number;
  fringe?: number;
  pixelGrid?: number;
  glow?: number;
  position?: [number, number, number];
};

const sensorVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const sensorFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uFlip, uBlur, uOpacity, uExposure, uFringe, uGrid, uN, uHeight, uWidth, uImageH;
uniform vec3 uColor;
uniform float uHasImage;

// SDF de flecha apuntando a +y, centrada en el origen, de altura H
float arrowSdf(vec2 p, float H) {
  float top = 0.5 * H;
  float b = 0.12 * H;        // base de la punta
  float hw = 0.2 * H;        // semiancho de la punta
  float sw = 0.045 * H;      // semiancho del eje
  float shaft = max(abs(p.x) - sw, max(-top - p.y, p.y - b));
  vec2 n = normalize(vec2(top - b, hw));
  float head = max(b - p.y, dot(vec2(abs(p.x), p.y - top), n));
  return min(shaft, head);
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uWidth, uHeight);
  // fondo verde-gris muy oscuro + matriz de píxeles RGB (franjas de subpíxel tipo Bayer sutil)
  vec3 base = vec3(0.018, 0.028, 0.024);
  vec2 g = vUv * vec2(uN, uN * uHeight / uWidth);
  vec2 f = fract(g);
  float sub = floor(f.x * 3.0);
  vec3 mask = vec3(sub < 0.5 ? 1.0 : 0.25, sub > 0.5 && sub < 1.5 ? 1.0 : 0.25, sub > 1.5 ? 1.0 : 0.25);
  float cell = smoothstep(0.0, 0.14, f.y) * smoothstep(1.0, 0.86, f.y);
  float bayer = mod(floor(g.x) + floor(g.y), 2.0) * 0.5 + 0.5;
  vec3 pix = base * (1.0 + uGrid * 2.2 * mask * cell * bayer) + uGrid * 0.012 * mask * cell;
  vec3 col = pix;

  if (uHasImage > 0.5) {
    float a = uFlip * 3.14159265;
    float c = cos(a), s = sin(a);
    vec2 q = mat2(c, -s, s, c) * p;
    float w = 0.004 + uBlur * 0.09;
    float sd = arrowSdf(q, uImageH);
    float alpha = smoothstep(w, -w, sd);
    float bright = uExposure * uOpacity / (1.0 + 6.0 * uBlur);
    // aberración cromática: borde rojo hacia afuera, azul hacia adentro
    float off = uFringe * 0.02;
    float aR = smoothstep(w, -w, sd - off);
    float aB = smoothstep(w, -w, sd + off);
    vec3 img = uColor * alpha;
    img += vec3(1.0, 0.1, 0.05) * max(aR - alpha, 0.0) * uFringe * 1.2;
    img += vec3(0.1, 0.35, 1.0) * max(alpha - aB, 0.0) * uFringe * 1.2;
    col = pix * (1.0 - alpha * 0.8 * uOpacity) + img * bright;
  }
  // viñeta suave del chip
  float vig = 1.0 - 0.25 * dot(vUv - 0.5, vUv - 0.5) * 4.0;
  gl_FragColor = vec4(col * vig, 1.0);
  #include <colorspace_fragment>
}`;

export const SensorPlane: React.FC<SensorPlaneProps> = ({
  x,
  height = 1.6,
  width = 1.2,
  turn = 0.35,
  image = "arrow",
  imageOpacity = 1,
  imageColor = "#ffe9b0",
  imageScale = 0.55,
  flip = 0,
  blur = 0,
  exposure = 1,
  fringe = 0,
  pixelGrid = 0.5,
  glow = 0,
  position = [0, 0, 0],
}) => {
  const t = useTheme();
  const eco = !getQuality().envMap;
  const N = Math.max(60, Math.min(200, qn(120)));

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: sensorVert,
        fragmentShader: sensorFrag,
        toneMapped: false,
        uniforms: {
          uFlip: { value: 0 },
          uBlur: { value: 0 },
          uOpacity: { value: 1 },
          uColor: { value: new THREE.Color() },
          uExposure: { value: 1 },
          uFringe: { value: 0 },
          uGrid: { value: 0.5 },
          uN: { value: 120 },
          uHeight: { value: 1.6 },
          uWidth: { value: 1.2 },
          uImageH: { value: 0.9 },
          uHasImage: { value: 1 },
        },
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);

  const u = mat.uniforms;
  u.uFlip.value = flip;
  u.uBlur.value = Math.max(0, Math.min(1, blur));
  u.uOpacity.value = imageOpacity;
  (u.uColor.value as THREE.Color).set(imageColor);
  u.uExposure.value = exposure;
  u.uFringe.value = fringe;
  u.uGrid.value = pixelGrid;
  u.uN.value = N;
  u.uHeight.value = height * 0.82;
  u.uWidth.value = width * 0.82;
  u.uImageH.value = imageScale * height;
  u.uHasImage.value = image === "arrow" ? 1 : 0;

  const depth = 0.05;
  const pinT = 0.045;
  const bw = width, bh = height; // placa
  const aw = width * 0.82, ah = height * 0.82; // área activa
  const geos = useMemo(
    () => ({
      board: new THREE.BoxGeometry(bw, bh, depth),
      pinH: new THREE.BoxGeometry(aw + pinT * 2, pinT, 0.012),
      pinV: new THREE.BoxGeometry(pinT, ah, 0.012),
      active: new THREE.PlaneGeometry(aw, ah),
      glass: new THREE.PlaneGeometry(aw + pinT, ah + pinT),
      pad: new THREE.BoxGeometry(0.03, 0.012, 0.01),
    }),
    [bw, bh, aw, ah],
  );
  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
    },
    [geos],
  );

  const pcbMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#0e1a14", roughness: 0.7, metalness: 0.1 }), []);
  const goldMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#c9a24a", metalness: 1, roughness: 0.3 }), []);
  const glassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#ffffff",
        transmission: 0,
        transparent: true,
        opacity: 0.12,
        clearcoat: 1,
        roughness: 0.05,
        depthWrite: false,
      }),
    [],
  );
  useEffect(
    () => () => {
      pcbMat.dispose();
      goldMat.dispose();
      glassMat.dispose();
    },
    [pcbMat, goldMat, glassMat],
  );
  goldMat.emissive.set(t.accent);
  goldMat.emissiveIntensity = glow * 0.9;

  // turn=0: cara (+z local) mira a -x; turn=1: mira a +z
  const rotY = -(1 - Math.max(0, Math.min(1, turn))) * (Math.PI / 2);
  const zf = depth / 2;
  const pads = useMemo(() => {
    const arr: number[] = [];
    const n = qn(10);
    for (let i = 0; i < n; i++) arr.push(((i + 0.5) / n - 0.5) * bw * 0.9);
    return arr;
  }, [bw]);

  return (
    <group position={[x + position[0], position[1], position[2]]} rotation={[0, rotY, 0]}>
      <mesh geometry={geos.board} material={pcbMat} castShadow receiveShadow />
      {/* marco dorado de pines */}
      <mesh geometry={geos.pinH} material={goldMat} position={[0, ah / 2 + pinT / 2, zf + 0.006]} />
      <mesh geometry={geos.pinH} material={goldMat} position={[0, -ah / 2 - pinT / 2, zf + 0.006]} />
      <mesh geometry={geos.pinV} material={goldMat} position={[-aw / 2 - pinT / 2, 0, zf + 0.006]} />
      <mesh geometry={geos.pinV} material={goldMat} position={[aw / 2 + pinT / 2, 0, zf + 0.006]} />
      {/* contactos en los bordes de la placa */}
      {pads.map((px, i) => (
        <React.Fragment key={i}>
          <mesh geometry={geos.pad} material={goldMat} position={[px, bh / 2 - 0.03, zf + 0.002]} />
          <mesh geometry={geos.pad} material={goldMat} position={[px, -bh / 2 + 0.03, zf + 0.002]} />
        </React.Fragment>
      ))}
      {/* área activa */}
      <mesh geometry={geos.active} material={mat} position={[0, 0, zf + 0.002]} />
      {/* cristal protector (sin él en eco) */}
      {!eco && <mesh geometry={geos.glass} material={glassMat} position={[0, 0, zf + 0.016]} />}
    </group>
  );
};

// ------------------------------------------------------------------ OpticRail
export type OpticRailProps = {
  from: number;
  to: number;
  y?: number;
  z?: number;
  ticks?: number;
  carriageX?: number | null;
  carriageColor?: string;
  glow?: number;
};

export const OpticRail: React.FC<OpticRailProps> = ({
  from,
  to,
  y = -1.25,
  z = -0.3,
  ticks = 20,
  carriageX = null,
  carriageColor = "#2b303a",
  glow = 0,
}) => {
  const t = useTheme();
  const len = Math.abs(to - from);
  const x0 = Math.min(from, to);
  const railH = 0.08, railW = 0.2;
  const nTicks = Math.max(2, Math.min(qn(ticks), 120));

  const geos = useMemo(() => {
    // perfil con chaflán en el borde superior
    const s = new THREE.Shape();
    const c = 0.018, hw = railW / 2, hh = railH / 2;
    s.moveTo(-hw, -hh);
    s.lineTo(hw, -hh);
    s.lineTo(hw, hh - c);
    s.lineTo(hw - c, hh);
    s.lineTo(-hw + c, hh);
    s.lineTo(-hw, hh - c);
    s.closePath();
    const rail = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
    // extrusión va en +z local: la giramos para que corra a lo largo de x
    rail.rotateY(Math.PI / 2);
    return {
      rail,
      tickS: new THREE.BoxGeometry(0.006, 0.002, 0.07),
      tickL: new THREE.BoxGeometry(0.008, 0.002, 0.13),
      foot: new THREE.BoxGeometry(0.14, 0.07, 0.34),
      post: new THREE.BoxGeometry(0.06, 0.3, 0.06),
      base: new THREE.BoxGeometry(0.2, 0.05, 0.26),
      clamp: new THREE.TorusGeometry(0.16, 0.014, 12, qn(40), Math.PI * 1.6),
    };
  }, [len]);
  const mats = useMemo(
    () => ({
      alu: new THREE.MeshStandardMaterial({ color: "#8d9198", metalness: 0.9, roughness: 0.3 }),
      tick: new THREE.MeshStandardMaterial({ color: "#14161a", roughness: 0.8 }),
      carriage: new THREE.MeshStandardMaterial({ color: "#2b303a", metalness: 0.6, roughness: 0.4 }),
      foot: new THREE.MeshStandardMaterial({ color: "#1a1d23", roughness: 0.6, metalness: 0.3 }),
    }),
    [],
  );
  useEffect(() => () => Object.values(geos).forEach((g) => g.dispose()), [geos]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  mats.carriage.color.set(carriageColor);
  mats.carriage.emissive.set(t.accent);
  mats.carriage.emissiveIntensity = glow * 0.8;

  const top = y + railH / 2;
  const marks = [];
  for (let i = 0; i < nTicks; i++) {
    const long = i % 5 === 0;
    marks.push(
      <mesh
        key={i}
        geometry={long ? geos.tickL : geos.tickS}
        material={mats.tick}
        position={[x0 + (i / (nTicks - 1)) * len, top + 0.001, z]}
        receiveShadow
      />,
    );
  }
  const postTop = -0.95;
  const postH = Math.max(0.05, postTop - top);

  return (
    <group>
      <mesh geometry={geos.rail} material={mats.alu} position={[x0, y, z]} castShadow receiveShadow />
      {marks}
      {[x0 + 0.1, x0 + len - 0.1].map((fx, i) => (
        <mesh key={i} geometry={geos.foot} material={mats.foot} position={[fx, y - railH / 2 - 0.035, z]} castShadow receiveShadow />
      ))}
      {carriageX !== null && (
        <group position={[carriageX, 0, z]}>
          <mesh geometry={geos.base} material={mats.carriage} position={[0, top + 0.025, 0]} castShadow receiveShadow />
          <mesh material={mats.carriage} position={[0, top + 0.05 + postH / 2, 0]} scale={[1, postH / 0.3, 1]} castShadow>
            <primitive object={geos.post} attach="geometry" />
          </mesh>
          {/* pinza que sostiene el lente */}
          <mesh geometry={geos.clamp} material={mats.carriage} position={[0, postTop + 0.0, 0]} rotation={[0, Math.PI / 2, -Math.PI * 0.3]} castShadow />
        </group>
      )}
    </group>
  );
};

// -------------------------------------------------------------- BenchBackdrop
export type BenchBackdropProps = {
  z?: number;
  size?: number;
  color?: string;
  lineColor?: string;
  spacing?: number;
  vignette?: number;
};

const backFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec3 uColor, uLine;
uniform float uSize, uSpacing, uVig;
float gridLine(vec2 c, float scale) {
  vec2 q = c / scale;
  vec2 d = abs(fract(q - 0.5) - 0.5) / fwidth(q);
  return 1.0 - clamp(min(d.x, d.y) - 0.5, 0.0, 1.0);
}
void main() {
  vec2 c = (vUv - 0.5) * uSize;
  float thin = gridLine(c, uSpacing);
  float bold = gridLine(c, uSpacing * 5.0);
  vec3 col = mix(uColor, uLine, thin * 0.55);
  col = mix(col, uLine * 1.6, bold * 0.9);
  float r = length(vUv - 0.5) * 2.0;
  float v = 1.0 - uVig * smoothstep(0.05, 0.6, r);
  col = mix(uColor, col, v);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export const BenchBackdrop: React.FC<BenchBackdropProps> = ({
  z = -4,
  size = 40,
  color = "#07080b",
  lineColor = "#1d2430",
  spacing = 0.5,
  vignette = 0.7,
}) => {
  const seg = Math.max(1, Math.min(qn(2), 8));
  const geo = useMemo(() => new THREE.PlaneGeometry(size, size, seg, seg), [size, seg]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: sensorVert,
        fragmentShader: backFrag,
        toneMapped: false,
        extensions: { derivatives: true } as never,
        uniforms: {
          uColor: { value: new THREE.Color() },
          uLine: { value: new THREE.Color() },
          uSize: { value: 40 },
          uSpacing: { value: 0.5 },
          uVig: { value: 0.7 },
        },
      }),
    [],
  );
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  (mat.uniforms.uColor.value as THREE.Color).set(color);
  (mat.uniforms.uLine.value as THREE.Color).set(lineColor);
  mat.uniforms.uSize.value = size;
  mat.uniforms.uSpacing.value = spacing;
  mat.uniforms.uVig.value = vignette;
  return <mesh geometry={geo} material={mat} position={[0, 0, z]} receiveShadow={false} />;
};
