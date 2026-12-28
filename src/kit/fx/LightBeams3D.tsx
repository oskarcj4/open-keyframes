import React, { useEffect, useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { getQuality, qn } from "../quality";

/**
 * Rayos de luz 3D que se doblan de verdad al cruzar vidrio.
 * - Trazado analitico en el plano meridional z=0: interseccion exacta con esferas/planos y ley de
 *   Snell vectorial (nada de lente delgada), dispersion de Cauchy por longitud de onda.
 * - Todo es funcion de las props (progress, photons.t...): el trazo es una formula cerrada, no hay
 *   estado ni hooks por frame, asi Remotion puede renderizar frames sueltos y en desorden.
 * - Render barato: cilindros instanciados (nucleo + halo aditivo suave = "luz volumetrica" de
 *   bajo costo), esferas en los quiebres, sprites de foco y puntos aditivos para los fotones.
 * Convenciones: eje optico = +X (la luz viaja de -x a +x), y arriba, plano de rayos z = 0.
 * Se usa DENTRO de un <Stage3D>; no crea canvas ni luces.
 */

// ───────────────────────── Optica pura (sin React, testeable) ─────────────────────────

export type OpticElement = { x: number; tc: number; R1: number; R2: number; aperture: number; glass?: "crown" | "flint" };

export const OPTIC_GLASS = {
  crown: { nd: 1.5168, Vd: 64.17 },
  flint: { nd: 1.62, Vd: 36.37 },
};

const L_F = 486.1;
const L_C = 656.3;
const L_D = 587.6;

/** Indice de refraccion (Cauchy n = A + B/l^2 ajustado a nd y Vd). boost exagera solo la dispersion. */
export const iorAt = (glass: "crown" | "flint" | "air", lambdaNm: number, boost = 1): number => {
  if (glass === "air") return 1;
  const { nd, Vd } = OPTIC_GLASS[glass];
  const dn = (nd - 1) / Vd; // nF - nC
  const B = dn / (1 / (L_F * L_F) - 1 / (L_C * L_C));
  const A = nd - B / (L_D * L_D);
  const n = A + B / (lambdaNm * lambdaNm);
  return nd + boost * (n - nd);
};

export type TracedRay = { points: [number, number][]; n: number[]; lambda: number; blocked: boolean };

type Surf = { xv: number; R: number; ap: number; from: "crown" | "flint" | "air"; to: "crown" | "flint" | "air" };

const buildSurfaces = (els: OpticElement[]): Surf[] => {
  const sorted = [...els].sort((a, b) => a.x - b.x);
  const out: Surf[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const e = sorted[i];
    const g = e.glass ?? "crown";
    const prev = sorted[i - 1];
    const next = sorted[i + 1];
    const cementedPrev = prev && Math.abs(prev.x + prev.tc - e.x) < 1e-6;
    const cementedNext = next && Math.abs(e.x + e.tc - next.x) < 1e-6;
    // si la 1a superficie coincide con la 2a del anterior, ya se emitio como vidrio -> vidrio
    if (!cementedPrev) out.push({ xv: e.x, R: e.R1, ap: e.aperture, from: "air", to: g });
    out.push({
      xv: e.x + e.tc,
      R: e.R2,
      ap: cementedNext ? Math.min(e.aperture, next.aperture) : e.aperture,
      from: g,
      to: cementedNext ? (next.glass ?? "crown") : "air",
    });
  }
  return out;
};

/** Interseccion rayo-superficie: raiz mas cercana (t>1e-6) sobre el casquete del vertice. */
const hitSurface = (px: number, py: number, dx: number, dy: number, s: Surf) => {
  if (!isFinite(s.R)) {
    if (Math.abs(dx) < 1e-12) return null;
    const t = (s.xv - px) / dx;
    if (t <= 1e-6) return null;
    return { t, nx: dx > 0 ? -1 : 1, ny: 0 };
  }
  const cx = s.xv + s.R;
  const ox = px - cx;
  const b = ox * dx + py * dy;
  const c = ox * ox + py * py - s.R * s.R;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const sg = Math.sign(s.R);
  for (const t of [-b - sq, -b + sq]) {
    if (t <= 1e-6) continue;
    const hx = px + t * dx;
    if ((hx - cx) * sg > 1e-9) continue; // la mitad de la esfera que no es la superficie
    const hy = py + t * dy;
    let nx = (hx - cx) / Math.abs(s.R);
    let ny = hy / Math.abs(s.R);
    if (nx * dx + ny * dy > 0) {
      nx = -nx;
      ny = -ny;
    }
    return { t, nx, ny };
  }
  return null;
};

/** Traza un rayo por una pila de elementos con Snell exacto. Vineta y TIR detienen el rayo (blocked). */
export const traceRay = (
  origin: [number, number],
  dir: [number, number],
  elements: OpticElement[],
  lambdaNm = 587.6,
  opts?: { boost?: number; xEnd?: number },
): TracedRay => {
  const boost = opts?.boost ?? 1;
  const xEnd = opts?.xEnd ?? 10;
  const len = Math.hypot(dir[0], dir[1]) || 1;
  let dx = dir[0] / len;
  let dy = dir[1] / len;
  let px = origin[0];
  let py = origin[1];
  const points: [number, number][] = [[px, py]];
  const n: number[] = [];
  let curN = 1;
  let curGlass: "crown" | "flint" | "air" = "air";
  const finish = (blocked: boolean): TracedRay => ({ points, n, lambda: lambdaNm, blocked });
  const extend = () => {
    if (dx > 1e-9 && px < xEnd) {
      const t = (xEnd - px) / dx;
      points.push([xEnd, py + t * dy]);
      n.push(curN);
    }
  };

  for (const s of buildSurfaces(elements)) {
    const h = hitSurface(px, py, dx, dy, s);
    if (!h) {
      extend();
      return finish(curGlass !== "air");
    }
    px += h.t * dx;
    py += h.t * dy;
    points.push([px, py]);
    n.push(curN);
    if (Math.abs(py) > s.ap) return finish(true); // vineta
    const n1 = iorAt(s.from, lambdaNm, boost);
    const n2 = iorAt(s.to, lambdaNm, boost);
    const eta = n1 / n2;
    const cosi = -(h.nx * dx + h.ny * dy);
    const k = 1 - eta * eta * (1 - cosi * cosi);
    if (k < 0) return finish(true); // reflexion total interna
    const f = eta * cosi - Math.sqrt(k);
    dx = eta * dx + f * h.nx;
    dy = eta * dy + f * h.ny;
    curN = n2;
    curGlass = s.to;
  }
  extend();
  return finish(false);
};

/** x donde un rayo paralelo cercano al eje (altura 0.05*apertura minima) cruza y=0 tras el ultimo elemento. */
export const paraxialFocus = (elements: OpticElement[], lambdaNm = 587.6, boost = 1): number => {
  if (!elements.length) return Infinity;
  const h = 0.05 * Math.min(...elements.map((e) => e.aperture));
  const x0 = Math.min(...elements.map((e) => e.x)) - 1;
  const r = traceRay([x0, h], [1, 0], elements, lambdaNm, { boost, xEnd: 60 });
  const a = r.points[r.points.length - 2];
  const b = r.points[r.points.length - 1];
  if (!a || !b) return Infinity;
  const dy = b[1] - a[1];
  if (Math.abs(dy) < 1e-12) return Infinity;
  return a[0] + (-a[1] / dy) * (b[0] - a[0]);
};

/** Color hex de una longitud de onda (380-750 nm, aproximacion de Bruton). */
export const wavelengthToRgb = (lambdaNm: number): string => {
  const w = lambdaNm;
  let r = 0;
  let g = 0;
  let b = 0;
  if (w >= 380 && w < 440) {
    r = -(w - 440) / 60;
    b = 1;
  } else if (w < 490) {
    g = (w - 440) / 50;
    b = 1;
  } else if (w < 510) {
    g = 1;
    b = -(w - 510) / 20;
  } else if (w < 580) {
    r = (w - 510) / 70;
    g = 1;
  } else if (w < 645) {
    r = 1;
    g = -(w - 645) / 65;
  } else if (w <= 750) {
    r = 1;
  }
  let f = 1;
  if (w >= 380 && w < 420) f = 0.3 + (0.7 * (w - 380)) / 40;
  else if (w > 700 && w <= 750) f = 0.3 + (0.7 * (750 - w)) / 50;
  else if (w < 380 || w > 750) f = 0;
  const to = (c: number) =>
    Math.round(255 * Math.pow(Math.max(0, c) * f, 0.8))
      .toString(16)
      .padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
};

/** Pixeles (lienzo width x height) de un punto 3D bajo la misma camara que Stage3D. */
export const worldToScreen = (
  p: [number, number, number],
  cam: { fov?: number; camZ: number; width?: number; height?: number },
  group?: { position?: [number, number, number]; rotation?: [number, number, number]; scale?: number },
) => {
  const width = cam.width ?? 1080;
  const height = cam.height ?? 1920;
  const v = new THREE.Vector3(p[0], p[1], p[2]).multiplyScalar(group?.scale ?? 1);
  const rot = group?.rotation ?? [0, 0, 0];
  v.applyEuler(new THREE.Euler(rot[0], rot[1], rot[2], "XYZ"));
  const pos = group?.position ?? [0, 0, 0];
  v.add(new THREE.Vector3(pos[0], pos[1], pos[2]));
  const camera = new THREE.PerspectiveCamera(cam.fov ?? 30, width / height, 0.1, 100);
  camera.position.set(0, 0, cam.camZ);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();
  v.project(camera);
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
};

// ───────────────────────── Presets ─────────────────────────

export const LENS_SINGLET: OpticElement[] = [{ x: -0.275, tc: 0.55, R1: 2, R2: -2, aperture: 1, glass: "crown" }];

/** Doblete acromatico cementado crown (biconvexo) + flint (menisco divergente). Numeros del script de diseno:
 *  Rc=0.747, R2 flint=2.2086 (bisection: foco 486/656 coincide a 1e-7; foco d = 2.1135 vs 2.1131 del singlete). */
export const LENS_ACHROMAT: OpticElement[] = [
  { x: -0.275, tc: 0.64, R1: 0.747, R2: -0.747, aperture: 0.58, glass: "crown" },
  { x: 0.365, tc: 0.12, R1: -0.747, R2: 2.2086, aperture: 0.58, glass: "flint" },
];

export const SLAB = (x: number, width: number, height: number): OpticElement[] => [
  { x, tc: width, R1: Infinity, R2: Infinity, aperture: height / 2, glass: "crown" },
];

// ───────────────────────── Generadores de rayos ─────────────────────────

export type BeamRay = { from: [number, number]; dir?: [number, number]; to?: [number, number]; color?: string; lambda?: number };

const linspace = (count: number, h: number) => Array.from({ length: count }, (_, i) => (count === 1 ? 0 : -h + (2 * h * i) / (count - 1)));

export const parallelRays = (count: number, height: number, x0: number, angleDeg = 0): BeamRay[] => {
  const a = (angleDeg * Math.PI) / 180;
  return linspace(count, height).map((y) => ({ from: [x0, y] as [number, number], dir: [Math.cos(a), Math.sin(a)] as [number, number] }));
};

export const fanRays = (from: [number, number], count: number, aimX: number, aimHalfHeight: number): BeamRay[] =>
  linspace(count, aimHalfHeight).map((y) => ({ from, to: [aimX, y] as [number, number] }));

// ───────────────────────── Componente ─────────────────────────

export type LightBeamsProps = {
  elements: OpticElement[];
  rays: BeamRay[];
  xEnd?: number;
  progress?: number;
  stagger?: number;
  spectrum?: number;
  boost?: number;
  color?: string;
  width?: number;
  glow?: number;
  opacity?: number;
  focusGlow?: number;
  focusSize?: number;
  photons?: { count: number; t: number; speed?: number; size?: number } | null;
  z?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
};

const SPECTRUM = [450, 490, 530, 570, 610, 650];
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

type Prepared = {
  rays: TracedRay[];
  base: number[]; // indice del rayo de entrada
  colored: boolean[];
  colors: string[];
  cum: number[][]; // longitud acumulada en cada punto
  ocum: number[][]; // longitud optica (n*L) acumulada
  total: number[];
  segCount: number;
  vertCount: number;
};

const prepare = (elements: OpticElement[], rays: BeamRay[], xEnd: number, boost: number, spectral: boolean, color: string): Prepared => {
  const out: Prepared = { rays: [], base: [], colored: [], colors: [], cum: [], ocum: [], total: [], segCount: 0, vertCount: 0 };
  const add = (i: number, tr: TracedRay, colored: boolean, col: string) => {
    const cum = [0];
    const ocum = [0];
    for (let k = 0; k < tr.points.length - 1; k++) {
      const L = Math.hypot(tr.points[k + 1][0] - tr.points[k][0], tr.points[k + 1][1] - tr.points[k][1]);
      cum.push(cum[k] + L);
      ocum.push(ocum[k] + L * tr.n[k]);
    }
    out.rays.push(tr);
    out.base.push(i);
    out.colored.push(colored);
    out.colors.push(col);
    out.cum.push(cum);
    out.ocum.push(ocum);
    out.total.push(cum[cum.length - 1]);
    out.segCount += Math.max(0, tr.points.length - 1);
    out.vertCount += Math.max(0, tr.points.length - 2);
  };
  rays.forEach((r, i) => {
    let d: [number, number] = r.dir ?? [1, 0];
    if (r.to) d = [r.to[0] - r.from[0], r.to[1] - r.from[1]];
    const lam = r.lambda ?? 587.6;
    add(i, traceRay(r.from, d, elements, lam, { boost, xEnd }), false, r.color ?? (r.lambda ? wavelengthToRgb(r.lambda) : color));
    if (spectral) SPECTRUM.forEach((l) => add(i, traceRay(r.from, d, elements, l, { boost, xEnd }), true, wavelengthToRgb(l)));
  });
  return out;
};

/** Punto a longitud de arco s de un rayo trazado (s se recorta a su largo). */
const pointAt = (prep: Prepared, r: number, s: number): [number, number] => {
  const pts = prep.rays[r].points;
  const cum = prep.cum[r];
  if (pts.length < 2) return pts[0];
  s = Math.min(Math.max(s, 0), prep.total[r]);
  let k = 0;
  while (k < pts.length - 2 && cum[k + 1] < s) k++;
  const L = cum[k + 1] - cum[k];
  const f = L > 0 ? (s - cum[k]) / L : 0;
  return [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f];
};

const HALO_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vC;
  void main() {
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    vC = instanceColor;
    gl_Position = projectionMatrix * mv;
  }
`;
const HALO_FRAG = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vN;
  varying vec3 vC;
  void main() {
    float f = abs(normalize(vN).z);
    float a = pow(f, 2.2) * uOpacity;
    gl_FragColor = vec4(vC, a);
    #include <colorspace_fragment>
  }
`;
const PHOTON_VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aScale;
  attribute vec3 aColor;
  uniform float uPx;
  uniform float uSize;
  varying vec3 vC;
  varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aAlpha > 0.0 ? max(uSize * aScale * uPx / -mv.z, 0.0) : 0.0;
    vC = aColor;
    vA = aAlpha;
  }
`;
const PHOTON_FRAG = /* glsl */ `
  varying vec3 vC;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float a = (exp(-d * d * 4.0) * 0.9 + 0.1 * (1.0 - d)) * vA;
    gl_FragColor = vec4(vC, a);
    #include <colorspace_fragment>
  }
`;

/** Textura radial de foco generada con una formula (sin canvas, determinista). */
const makeGlowTexture = () => {
  const S = 64;
  const data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const x = ((i + 0.5) / S) * 2 - 1;
      const y = ((j + 0.5) / S) * 2 - 1;
      const r = Math.hypot(x, y);
      const edge = r >= 1 ? 0 : r < 0.6 ? 1 : 1 - (r - 0.6) / 0.4;
      const v = Math.min(1, Math.exp(-r * r * 22) + 0.4 * Math.exp(-r * r * 4)) * edge * edge;
      const o = (j * S + i) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(v * 255);
    }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.needsUpdate = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  return tex;
};

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
const _c = new THREE.Color();
const _hide = new THREE.Matrix4().makeScale(0, 0, 0);

const makeInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, cap: number) => {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, cap));
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap) * 3), 3);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
};

export const LightBeams3D: React.FC<LightBeamsProps> = ({
  elements,
  rays,
  xEnd = 4,
  progress = 1,
  stagger = 0,
  spectrum = 0,
  boost = 1,
  color = "#fff6e0",
  width = 0.012,
  glow = 1,
  opacity = 1,
  focusGlow = 0,
  focusSize = 0.18,
  photons = null,
  z = 0.01,
  position,
  rotation,
  scale = 1,
}) => {
  const { gl, camera, size } = useThree();
  const q = getQuality();
  const eco = q.level === "eco";
  const radial = Math.min(16, Math.max(6, qn(10)));
  const spectral = spectrum > 0;

  // El trazo solo depende de la geometria: clave estable aunque la escena cree arrays nuevos cada frame.
  const key = JSON.stringify([elements, rays, xEnd, boost, spectral, color]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const prep = useMemo(() => prepare(elements, rays, xEnd, boost, spectral, color), [key]);

  const foci = useMemo(() => {
    if (!elements.length) return [];
    const list: { x: number; color: string; colored: boolean }[] = [{ x: paraxialFocus(elements, 587.6, boost), color, colored: false }];
    if (spectral) SPECTRUM.forEach((l) => list.push({ x: paraxialFocus(elements, l, boost), color: wavelengthToRgb(l), colored: true }));
    return list.filter((f) => isFinite(f.x) && Math.abs(f.x) < 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Geometrias/materiales/mallas: dependen solo de capacidades y calidad.
  const gfx = useMemo(() => {
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, radial, 1, false);
    const sphGeo = new THREE.SphereGeometry(1, radial, Math.max(4, Math.round(radial / 2)));
    const coreMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    const core = makeInstanced(cylGeo, coreMat, prep.segCount);
    const corners = makeInstanced(sphGeo, coreMat, prep.vertCount);
    let haloMat: THREE.ShaderMaterial | null = null;
    let halo: THREE.InstancedMesh | null = null;
    if (!eco) {
      haloMat = new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0.3 } },
        vertexShader: HALO_VERT,
        fragmentShader: HALO_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      halo = makeInstanced(cylGeo, haloMat, prep.segCount);
      halo.renderOrder = 2;
    }
    return { cylGeo, sphGeo, coreMat, core, corners, haloMat, halo };
  }, [prep.segCount, prep.vertCount, radial, eco]);

  useEffect(
    () => () => {
      gfx.cylGeo.dispose();
      gfx.sphGeo.dispose();
      gfx.coreMat.dispose();
      gfx.haloMat?.dispose();
      gfx.core.dispose();
      gfx.corners.dispose();
      gfx.halo?.dispose();
    },
    [gfx],
  );

  const glowTex = useMemo(() => makeGlowTexture(), []);
  useEffect(() => () => glowTex.dispose(), [glowTex]);

  // Fotones: tres sprites (cabeza + 2 de rastro) por foton.
  const nWhite = useMemo(() => prep.colored.filter((c) => !c).length, [prep]);
  const perRay = photons ? Math.min(60, qn(photons.count)) : 0;
  const nPh = nWhite * perRay * 3;
  const phGfx = useMemo(() => {
    if (nPh <= 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(nPh * 3), 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(nPh * 3), 3));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(nPh), 1));
    geo.setAttribute("aScale", new THREE.BufferAttribute(new Float32Array(nPh), 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: 1 }, uSize: { value: 0.05 } },
      vertexShader: PHOTON_VERT,
      fragmentShader: PHOTON_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 10;
    return { geo, mat, pts };
  }, [nPh]);
  useEffect(
    () => () => {
      phGfx?.geo.dispose();
      phGfx?.mat.dispose();
    },
    [phGfx],
  );

  // Progreso por rayo de entrada (frente de luz con retraso escalonado).
  const nIn = rays.length;
  const st = Math.min(0.95, Math.max(0, stagger));
  const pIn = (i: number) => clamp01((progress - (nIn > 1 ? i / (nIn - 1) : 0) * st) / (1 - st));

  useLayoutEffect(() => {
    const { core, corners, halo, coreMat, haloMat } = gfx;
    coreMat.opacity = opacity;
    const wantT = opacity < 1;
    if (coreMat.transparent !== wantT) {
      coreMat.transparent = wantT;
      coreMat.needsUpdate = true;
    }
    if (haloMat) haloMat.uniforms.uOpacity.value = 0.3 * glow * opacity;
    const haloR = width * 4 * glow;
    let si = 0;
    let vi = 0;
    prep.rays.forEach((tr, r) => {
      const reveal = pIn(prep.base[r]) * prep.total[r];
      const cum = prep.cum[r];
      const colored = prep.colored[r];
      _c.set(prep.colors[r]);
      const pts = tr.points;
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        const L = cum[k + 1] - cum[k];
        let sc = colored ? spectrum : k === 0 ? 1 : 1 - spectrum;
        if (colored && k === 0) sc = 0; // tramo comun antes del primer quiebre: lo dibuja el rayo blanco
        const f = L > 0 ? clamp01((reveal - cum[k]) / L) : 0;
        if (f <= 0 || sc <= 0) {
          core.setMatrixAt(si, _hide);
          halo?.setMatrixAt(si, _hide);
        } else {
          const ex = a[0] + (b[0] - a[0]) * f;
          const ey = a[1] + (b[1] - a[1]) * f;
          _d.set(ex - a[0], ey - a[1], 0);
          const len = _d.length();
          _d.normalize();
          _q.setFromUnitVectors(_up, _d);
          _p.set((a[0] + ex) / 2, (a[1] + ey) / 2, z);
          _s.set(width * sc, len, width * sc);
          core.setMatrixAt(si, _m.compose(_p, _q, _s));
          if (halo) {
            _s.set(haloR * sc, len, haloR * sc);
            halo.setMatrixAt(si, _m.compose(_p, _q, _s));
          }
        }
        core.setColorAt(si, _c);
        halo?.setColorAt(si, _c);
        si++;
      }
      for (let v = 1; v < pts.length - 1; v++) {
        const sc = colored ? spectrum : 1 - spectrum;
        if (reveal < cum[v] || sc <= 0) corners.setMatrixAt(vi, _hide);
        else {
          _p.set(pts[v][0], pts[v][1], z);
          _s.set(width * sc, width * sc, width * sc);
          corners.setMatrixAt(vi, _m.compose(_p, _q.identity(), _s));
        }
        corners.setColorAt(vi, _c);
        vi++;
      }
    });
    core.count = si;
    if (halo) halo.count = si;
    corners.count = vi;
    for (const m of [core, halo, corners]) {
      if (!m) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  });

  // Fotones: posicion en forma cerrada s = T^-1(tau), velocidad speed/n por tramo.
  useLayoutEffect(() => {
    if (!photons || !phGfx) return;
    const speed = photons.speed ?? 2.2;
    const pos = phGfx.geo.getAttribute("position") as THREE.BufferAttribute;
    const col = phGfx.geo.getAttribute("aColor") as THREE.BufferAttribute;
    const alp = phGfx.geo.getAttribute("aAlpha") as THREE.BufferAttribute;
    const scl = phGfx.geo.getAttribute("aScale") as THREE.BufferAttribute;
    const TRAIL_DT = 0.035;
    const TA = [1, 0.5, 0.2];
    const TS = [1, 0.8, 0.6];
    const rGl = (gl as THREE.WebGLRenderer).getPixelRatio();
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 30;
    phGfx.mat.uniforms.uPx.value = (size.height * rGl) / (2 * Math.tan((fov * Math.PI) / 360));
    phGfx.mat.uniforms.uSize.value = (photons.size ?? 0.05) * scale;
    let idx = 0;
    prep.rays.forEach((tr, r) => {
      if (prep.colored[r]) return;
      const oc = prep.ocum[r];
      const cum = prep.cum[r];
      const Ttot = oc[oc.length - 1] / speed;
      const reveal = pIn(prep.base[r]) * prep.total[r];
      _c.set(prep.colors[r]);
      for (let kk = 0; kk < perRay; kk++) {
        const period = Ttot / perRay;
        const tau0 = Ttot > 0 ? (((photons.t - kk * period) % Ttot) + Ttot) % Ttot : 0;
        for (let j = 0; j < 3; j++) {
          const tau = tau0 - j * TRAIL_DT;
          let a = 0;
          let x = 0;
          let y = 0;
          if (tau >= 0 && tr.points.length > 1) {
            const u = tau * speed;
            let k = 0;
            while (k < tr.points.length - 2 && oc[k + 1] < u) k++;
            const Lo = oc[k + 1] - oc[k];
            const f = Lo > 0 ? Math.min(1, (u - oc[k]) / Lo) : 0;
            const s = cum[k] + f * (cum[k + 1] - cum[k]);
            if (s <= reveal) {
              a = TA[j];
              x = tr.points[k][0] + (tr.points[k + 1][0] - tr.points[k][0]) * f;
              y = tr.points[k][1] + (tr.points[k + 1][1] - tr.points[k][1]) * f;
            }
          }
          pos.setXYZ(idx, x, y, z);
          col.setXYZ(idx, _c.r, _c.g, _c.b);
          alp.setX(idx, a * opacity);
          scl.setX(idx, TS[j]);
          idx++;
        }
      }
    });
    pos.needsUpdate = col.needsUpdate = alp.needsUpdate = scl.needsUpdate = true;
  });

  // Focos: sprite aditivo en el cruce de los rayos, aparece cuando el frente de luz lo alcanza.
  const sprites = focusGlow > 0 && nIn > 0 ? foci : [];
  const whiteIdx = prep.colored.map((c, i) => (c ? -1 : i)).filter((i) => i >= 0);
  const focusReveal = (fx: number) => {
    if (!whiteIdx.length) return 0;
    let acc = 0;
    for (const r of whiteIdx) {
      const tip = pointAt(prep, r, pIn(prep.base[r]) * prep.total[r]);
      acc += clamp01((tip[0] - fx) / 0.25 + 0.0);
    }
    return acc / whiteIdx.length;
  };

  return (
    <group position={position} rotation={rotation} scale={scale}>
      <primitive object={gfx.core} />
      <primitive object={gfx.corners} />
      {gfx.halo && <primitive object={gfx.halo} />}
      {phGfx && <primitive object={phGfx.pts} />}
      {sprites.map((f, i) => {
        const o = focusGlow * focusReveal(f.x) * (f.colored ? 0.55 * spectrum : 1 - spectrum) * opacity;
        if (o <= 0.001) return null;
        return (
          <sprite key={i} position={[f.x, 0, z]} scale={[focusSize * 3, focusSize * 3, 1]} renderOrder={5}>
            <spriteMaterial map={glowTex} color={f.color} opacity={Math.min(1, o)} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
          </sprite>
        );
      })}
    </group>
  );
};
