import React, { useEffect, useLayoutEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { hash } from "../anim";
import { getQuality, qn } from "../quality";

/**
 * Familia de partículas del kit: flujo por caminos (caos -> orden), chispas balísticas, humo en
 * puffs y ondas de sonido. Todas tienen POSICIÓN CERRADA f(semilla, t): la CPU la calcula en cada
 * render (sin estado entre frames, así un frame suelto o fuera de orden sale idéntico) y la escribe
 * en atributos preasignados; la GPU solo dibuja. Los valores por partícula van por atributos, no
 * por uniforms. Todo se escribe en useLayoutEffect para llegar a la GPU en el mismo frame.
 */

type V3 = [number, number, number];

/* ------------------------------------------------------------------ caminos */

type Lut = { n: number; len: number; closed: boolean; p: Float32Array; a: Float32Array; b: Float32Array };
const curveCache = new Map<string, { curve: THREE.CatmullRomCurve3; len: number }>();
const lutCache = new Map<string, Lut>();
const LUT_N = 512;

const getCurve = (points: V3[], closed: boolean) => {
  const key = JSON.stringify([points, closed]);
  let c = curveCache.get(key);
  if (!c) {
    const curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
      closed,
      "centripetal",
    );
    c = { curve, len: curve.getLength() };
    curveCache.set(key, c);
  }
  return c;
};

/** Punto del camino (Catmull-Rom centrípeto) parametrizado por longitud de arco; s en 0..1 (fract si closed). */
export const pathPoint = (points: V3[], s: number, closed = false): V3 => {
  const { curve } = getCurve(points, closed);
  const u = closed ? s - Math.floor(s) : Math.min(1, Math.max(0, s));
  const v = curve.getPointAt(u);
  return [v.x, v.y, v.z];
};

/** Longitud del camino en metros. */
export const pathLength = (points: V3[], closed = false): number => getCurve(points, closed).len;

/** Tabla por longitud de arco (posición + marco perpendicular) para evaluar 100k sprites por frame sin getPointAt. */
const getLut = (points: V3[], closed: boolean): Lut => {
  const key = JSON.stringify([points, closed]);
  let l = lutCache.get(key);
  if (l) return l;
  const { curve, len } = getCurve(points, closed);
  const pts = curve.getSpacedPoints(LUT_N);
  const n = LUT_N;
  const p = new Float32Array((n + 1) * 3);
  const a = new Float32Array((n + 1) * 3);
  const b = new Float32Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) {
    p[i * 3] = pts[i].x;
    p[i * 3 + 1] = pts[i].y;
    p[i * 3 + 2] = pts[i].z;
  }
  for (let i = 0; i <= n; i++) {
    const i0 = closed ? (i === 0 || i === n ? n - 1 : i - 1) : Math.max(0, i - 1);
    const i1 = closed ? (i === n ? 1 : (i + 1) % n) : Math.min(n, i + 1);
    let tx = p[i1 * 3] - p[i0 * 3];
    let ty = p[i1 * 3 + 1] - p[i0 * 3 + 1];
    let tz = p[i1 * 3 + 2] - p[i0 * 3 + 2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    // marco = tangente x up (up alternativo si la tangente es casi vertical)
    const ux = Math.abs(ty) > 0.95 ? 1 : 0;
    const uy = ux ? 0 : 1;
    let ax = ty * 0 - tz * uy;
    let ay = tz * ux - tx * 0;
    let az = tx * uy - ty * ux;
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al;
    ay /= al;
    az /= al;
    a[i * 3] = ax;
    a[i * 3 + 1] = ay;
    a[i * 3 + 2] = az;
    b[i * 3] = ty * az - tz * ay;
    b[i * 3 + 1] = tz * ax - tx * az;
    b[i * 3 + 2] = tx * ay - ty * ax;
  }
  l = { n, len, closed, p, a, b };
  lutCache.set(key, l);
  return l;
};

/* ------------------------------------------------------------------ utilidades */

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number) => {
  const u = clamp01((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};
const flatColors = (cols: string[]) => {
  const out = new Float32Array(cols.length * 3);
  const c = new THREE.Color();
  cols.forEach((s, i) => {
    c.set(s);
    out[i * 3] = c.r;
    out[i * 3 + 1] = c.g;
    out[i * 3 + 2] = c.b;
  });
  return out;
};
const rampAt = (flat: Float32Array, u: number, out: Float32Array, o: number) => {
  const n = flat.length / 3;
  const f = clamp01(u) * (n - 1);
  const i0 = Math.min(n - 1, Math.floor(f));
  const i1 = Math.min(n - 1, i0 + 1);
  const k = f - i0;
  out[o] = flat[i0 * 3] + (flat[i1 * 3] - flat[i0 * 3]) * k;
  out[o + 1] = flat[i0 * 3 + 1] + (flat[i1 * 3 + 1] - flat[i0 * 3 + 1]) * k;
  out[o + 2] = flat[i0 * 3 + 2] + (flat[i1 * 3 + 2] - flat[i0 * 3 + 2]) * k;
};
const norm3 = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
/** Dos ejes perpendiculares a w. */
const basis = (w: V3): [V3, V3] => {
  const ref: V3 = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm3([w[1] * ref[2] - w[2] * ref[1], w[2] * ref[0] - w[0] * ref[2], w[0] * ref[1] - w[1] * ref[0]]);
  const v: V3 = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  return [u, v];
};

/** Escala px por metro y diámetro mínimo en px del drawing buffer, desde la cámara actual. */
const usePx = () => {
  const { gl, camera, size } = useThree();
  return () => {
    const pr = (gl as THREE.WebGLRenderer).getPixelRatio();
    const fov = (camera as THREE.PerspectiveCamera).fov ?? 30;
    return { px: (size.height * pr) / (2 * Math.tan((fov * Math.PI) / 360)), wPx: (size.width * pr) / 1080 };
  };
};

/* ------------------------------------------------------------------ puntos (flujo y chispas) */

const PT_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  attribute float aSize;
  uniform float uPx;
  uniform float uMinPx;
  varying vec3 vC;
  varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float ps = max(uMinPx, aSize * uPx / -mv.z);
    gl_PointSize = aAlpha > 0.0 ? clamp(ps, 0.0, 120.0) : 0.0;
    vC = aColor;
    vA = aAlpha;
  }
`;
const PT_FRAG = /* glsl */ `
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

type PointsGfx = {
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  pts: THREE.Points;
  pos: Float32Array;
  col: Float32Array;
  alp: Float32Array;
  siz: Float32Array;
};
const makePoints = (n: number, additive: boolean): PointsGfx => {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const alp = new Float32Array(n);
  const siz = new Float32Array(n);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aAlpha", new THREE.BufferAttribute(alp, 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(siz, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPx: { value: 1 }, uMinPx: { value: 3 } },
    vertexShader: PT_VERT,
    fragmentShader: PT_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    toneMapped: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 10;
  return { geo, mat, pts, pos, col, alp, siz };
};
const flushPoints = (g: PointsGfx) => {
  for (const k of ["position", "aColor", "aAlpha", "aSize"]) (g.geo.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
};
const useDispose = (g: { geo: THREE.BufferGeometry; mat: THREE.Material } | null) =>
  useEffect(
    () => () => {
      g?.geo.dispose();
      g?.mat.dispose();
    },
    [g],
  );

/* ------------------------------------------------------------------ 1) FlowParticles3D */

export type FlowPath3D = { points: V3[]; closed?: boolean; weight?: number; colors?: string[]; speed?: number };
export type FlowParticlesProps = {
  paths: FlowPath3D[];
  count: number; // base; reales = min(20000, qn(count))
  t: number; // segundos
  speed?: number; // m/s a lo largo del camino (default 0.8)
  colors?: string[]; // rampa a lo largo de s (default azul -> naranja)
  size?: number; // diámetro en mundo, m (default 0.03)
  minPx?: number; // diámetro mínimo en pantalla, px a 1080 de ancho (default 3)
  spread?: number; // radio del tubo alrededor del camino, m (default 0.06)
  jitter?: number; // bamboleo, m (default spread*0.3)
  trail?: number; // 0..1 estela (eco 1, balanced 3, max 4 sprites extra)
  progress?: number; // 0..1 frente de avance (default 1)
  density?: number; // 0..1 fracción visible (default 1)
  chaos?: { center: V3; size: V3; amount: number }; // 1 = deambulan en la caja; 0 = sobre los caminos
  opacity?: number;
  blending?: "additive" | "normal";
  seed?: number;
};

const FS = 16; // floats estáticos por partícula
export const FlowParticles3D: React.FC<FlowParticlesProps> = ({
  paths,
  count,
  t,
  speed = 0.8,
  colors = ["#3ad1ff", "#ff5a2a"],
  size = 0.03,
  minPx = 3,
  spread = 0.06,
  jitter,
  trail = 0,
  progress = 1,
  density = 1,
  chaos,
  opacity = 1,
  blending = "additive",
  seed = 1,
}) => {
  const getPx = usePx();
  const eco = getQuality().level === "eco";
  const K = trail > 0 ? (eco ? 1 : getQuality().level === "max" ? 4 : 3) : 0;
  const S = K + 1;
  const n = Math.min(20000, qn(count));
  const pathsKey = JSON.stringify(paths);
  const colorsKey = colors.join(",");

  // Datos por camino y por partícula: fijos por semilla, solo dependen de la geometría.
  const stat = useMemo(() => {
    const ps = paths.map((p) => {
      const closed = !!p.closed;
      const lut = getLut(p.points, closed);
      const cols = flatColors(p.colors ?? colors);
      const nc = cols.length / 3;
      const hot = Math.min(nc - 1, Math.ceil((nc - 1) / 2));
      return { lut, len: Math.max(1e-6, lut.len), closed, w: p.weight ?? 1, speed: p.speed ?? speed, cols, hot };
    });
    const cum: number[] = [];
    let tot = 0;
    ps.forEach((p) => cum.push((tot += p.len * p.w)));
    const pid = new Uint16Array(n);
    const d = new Float32Array(n * FS);
    for (let i = 0; i < n; i++) {
      const h = (k: number) => hash(i * 0.731 + k * 17.173 + seed * 1.371);
      const target = h(0) * tot;
      let pi = 0;
      while (pi < cum.length - 1 && cum[pi] < target) pi++;
      pid[i] = pi;
      const o = i * FS;
      d[o] = h(1); // s0
      d[o + 1] = h(2); // velocidad
      d[o + 2] = h(3) * Math.PI * 2; // ángulo del offset
      d[o + 3] = Math.sqrt(h(4)); // radio del offset (disco uniforme)
      d[o + 4] = 0.8 + h(5) * 2.2; // jw
      d[o + 5] = h(6) * Math.PI * 2;
      d[o + 6] = 0.3 + h(7) * 0.8;
      d[o + 7] = 0.3 + h(8) * 0.8;
      d[o + 8] = 0.3 + h(9) * 0.8;
      d[o + 9] = h(10) * Math.PI * 2;
      d[o + 10] = h(11) * Math.PI * 2;
      d[o + 11] = h(12) * Math.PI * 2;
      d[o + 12] = h(13); // umbral de migración
      d[o + 13] = h(14) < 0.5 ? 0 : 1; // frío / caliente
      d[o + 14] = h(15); // ocultar por densidad
      d[o + 15] = h(16) * Math.PI * 2;
    }
    return { ps, pid, d };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathsKey, colorsKey, speed, n, seed]);

  const gfx = useMemo(() => makePoints(n * S, blending === "additive"), [n, S, blending]);
  useDispose(gfx);

  useLayoutEffect(() => {
    const { px, wPx } = getPx();
    gfx.mat.uniforms.uPx.value = px;
    gfx.mat.uniforms.uMinPx.value = minPx * wPx;
    const { ps, pid, d } = stat;
    const jit = jitter ?? spread * 0.3;
    const lag = trail * 0.1;
    const amt = chaos?.amount ?? 0;
    const c = chaos?.center ?? [0, 0, 0];
    const sz = chaos?.size ?? [1, 1, 1];
    const { pos, col, alp, siz } = gfx;
    for (let i = 0; i < n; i++) {
      const P = ps[pid[i]];
      const o = i * FS;
      const v = P.speed * (0.8 + 0.4 * d[o + 1]);
      const lut = P.lut;
      const am = amt > 0 ? clamp01((amt - 0.3 * d[o + 12]) / 0.7) : 0;
      const hidden = d[o + 14] > density;
      const cc = d[o + 13] ? P.hot : 0;
      for (let k = 0; k < S; k++) {
        const idx = i * S + k;
        const tk = t - k * lag;
        let s = d[o] + (tk * v) / P.len;
        s -= Math.floor(s);
        let a = opacity * (1 - k / (K + 1));
        if (!P.closed) a *= smooth(0, 0.04, s) * smooth(1, 0.96, s);
        if (hidden || s > progress) a = 0;
        siz[idx] = size * (1 - 0.15 * k);
        alp[idx] = a;
        if (a <= 0) {
          pos[idx * 3] = pos[idx * 3 + 1] = pos[idx * 3 + 2] = 0;
          continue;
        }
        const u = s * lut.n;
        const i0 = Math.min(lut.n - 1, Math.floor(u));
        const f = u - i0;
        const j0 = i0 * 3;
        const j1 = j0 + 3;
        const ca = Math.cos(d[o + 2]) * d[o + 3] * spread;
        const sa = Math.sin(d[o + 2]) * d[o + 3] * spread;
        const jb = jit * Math.sin(tk * d[o + 4] + d[o + 5]);
        const jc = jit * Math.cos(tk * d[o + 4] * 0.8 + d[o + 15]);
        const ka = ca + jb;
        const kb = sa + jc;
        let x = 0;
        let y = 0;
        let z = 0;
        for (let m = 0; m < 3; m++) {
          const base = lut.p[j0 + m] + (lut.p[j1 + m] - lut.p[j0 + m]) * f;
          const na = lut.a[j0 + m] + (lut.a[j1 + m] - lut.a[j0 + m]) * f;
          const nb = lut.b[j0 + m] + (lut.b[j1 + m] - lut.b[j0 + m]) * f;
          const val = base + na * ka + nb * kb;
          if (m === 0) x = val;
          else if (m === 1) y = val;
          else z = val;
        }
        if (am > 0) {
          const cx = c[0] + sz[0] * 0.5 * Math.sin(tk * d[o + 6] + d[o + 9]);
          const cy = c[1] + sz[1] * 0.5 * Math.sin(tk * d[o + 7] + d[o + 10]);
          const cz = c[2] + sz[2] * 0.5 * Math.sin(tk * d[o + 8] + d[o + 11]);
          x += (cx - x) * am;
          y += (cy - y) * am;
          z += (cz - z) * am;
        }
        pos[idx * 3] = x;
        pos[idx * 3 + 1] = y;
        pos[idx * 3 + 2] = z;
        rampAt(P.cols, s, col, idx * 3);
        if (am > 0) {
          const q = cc * 3;
          for (let m = 0; m < 3; m++) col[idx * 3 + m] += (P.cols[Math.min(P.cols.length - 3, q) + m] - col[idx * 3 + m]) * am;
        }
      }
    }
    flushPoints(gfx);
  });

  return <primitive object={gfx.pts} />;
};

/* ------------------------------------------------------------------ 2) SparkBurst3D */

export type SparkBurstProps = {
  at: V3;
  t: number;
  start: number;
  count?: number; // default 120 (qn, máx 400 por ráfaga)
  speed?: number; // m/s (3.5)
  spread?: number; // semiángulo del cono, grados (70)
  dir?: V3; // [0, 1, 0.3]
  gravity?: number; // 9.8
  floorY?: number; // ausente = sin rebote
  restitution?: number; // 0.35
  life?: number; // s (0.9)
  size?: number; // 0.012
  minPx?: number; // 2
  colors?: string[]; // a lo largo de la vida
  trail?: number; // 0.8 (0 = sin estela)
  repeat?: { every: number; times: number }; // ráfagas en start + j*every, j < times (j = 0 es la principal)
  seed?: number;
};

const SPARK_COLORS = ["#ffffff", "#ffe27a", "#ff8a2a", "#ff3a1a"];
export const SparkBurst3D: React.FC<SparkBurstProps> = ({
  at,
  t,
  start,
  count = 120,
  speed = 3.5,
  spread = 70,
  dir = [0, 1, 0.3],
  gravity = 9.8,
  floorY,
  restitution = 0.35,
  life = 0.9,
  size = 0.012,
  minPx = 2,
  colors = SPARK_COLORS,
  trail = 0.8,
  repeat,
  seed = 1,
}) => {
  const getPx = usePx();
  const eco = getQuality().level === "eco";
  const K = trail > 0 ? (eco ? 1 : 4) : 0;
  const S = K + 1;
  const n = Math.min(400, qn(count));
  const bursts = repeat ? Math.max(1, Math.min(12, Math.floor(repeat.times))) : 1;
  const total = n * bursts;
  const dirKey = dir.join(",");
  const colorsKey = colors.join(",");
  const cols = useMemo(() => flatColors(colors), [colorsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // vx, vy, vz, retardo, vida (por chispa y ráfaga)
  const stat = useMemo(() => {
    const w = norm3(dir);
    const [u, v] = basis(w);
    const cosS = Math.cos((spread * Math.PI) / 180);
    const d = new Float32Array(total * 5);
    for (let j = 0; j < bursts; j++)
      for (let i = 0; i < n; i++) {
        const h = (k: number) => hash(i * 0.613 + k * 13.37 + j * 71.93 + seed * 2.719);
        const cosT = 1 - h(0) * (1 - cosS);
        const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
        const phi = h(1) * Math.PI * 2;
        const sp = speed * (0.5 + 0.75 * h(2));
        const o = (j * n + i) * 5;
        for (let m = 0; m < 3; m++) d[o + m] = sp * (cosT * w[m] + sinT * (Math.cos(phi) * u[m] + Math.sin(phi) * v[m]));
        d[o + 3] = h(3) * 0.08;
        d[o + 4] = life * (0.5 + 0.5 * h(4));
      }
    return d;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, bursts, dirKey, spread, speed, life, seed]);

  const gfx = useMemo(() => makePoints(total * S, true), [total, S]);
  useDispose(gfx);

  useLayoutEffect(() => {
    const { px, wPx } = getPx();
    gfx.mat.uniforms.uPx.value = px;
    gfx.mat.uniforms.uMinPx.value = minPx * wPx;
    const { pos, col, alp, siz } = gfx;
    const dt = 0.009 * trail;
    const g = gravity;
    const hasFloor = floorY !== undefined && at[1] >= floorY;
    for (let j = 0; j < bursts; j++) {
      const t0 = start + (repeat ? j * repeat.every : 0);
      for (let i = 0; i < n; i++) {
        const o = (j * n + i) * 5;
        const vx = stat[o];
        const vy = stat[o + 1];
        const vz = stat[o + 2];
        const lf = stat[o + 4];
        // instante de impacto (raíz de la cuadrática); un solo rebote
        const th = hasFloor ? (vy + Math.sqrt(vy * vy + 2 * g * (at[1] - (floorY as number)))) / g : Infinity;
        const vy2 = (g * th - vy) * restitution;
        for (let k = 0; k < S; k++) {
          const idx = (j * n + i) * S + k;
          const tau = t - t0 - stat[o + 3] - k * dt;
          const tl = tau / lf;
          if (tau < 0 || tau > lf) {
            alp[idx] = 0;
            siz[idx] = 0;
            continue;
          }
          let x: number;
          let y: number;
          let z: number;
          if (tau <= th) {
            x = at[0] + vx * tau;
            y = at[1] + vy * tau - 0.5 * g * tau * tau;
            z = at[2] + vz * tau;
          } else {
            const t2 = tau - th;
            const fr = 0.7; // el rebote pierde algo de velocidad horizontal
            x = at[0] + vx * th + vx * fr * t2;
            z = at[2] + vz * th + vz * fr * t2;
            y = Math.max(floorY as number, (floorY as number) + vy2 * t2 - 0.5 * g * t2 * t2);
          }
          pos[idx * 3] = x;
          pos[idx * 3 + 1] = y;
          pos[idx * 3 + 2] = z;
          rampAt(cols, tl, col, idx * 3);
          alp[idx] = (1 - tl * tl) * (1 - k / (K + 1));
          siz[idx] = size * (1 - 0.12 * k);
        }
      }
    }
    flushPoints(gfx);
  });

  return <primitive object={gfx.pts} />;
};

/* ------------------------------------------------------------------ 3) SmokePuffs3D */

export type SmokePuffsProps = {
  at: V3;
  t: number;
  start: number;
  end: number;
  rate?: number; // puffs/s (10, qn)
  burst?: { at: number; count: number; darkness?: number };
  dir?: V3;
  speed?: number; // 1.2
  wind?: V3; // aceleración de deriva, m/s² ([0.35, 0, 0])
  size0?: number; // 0.15
  growth?: number; // 0.6 m/s
  life?: number; // 2.5 s
  color?: string;
  opacity?: number; // 0.55
  seed?: number;
};

const SMOKE_VERT = /* glsl */ `
  attribute vec3 aCenter;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aRot;
  attribute float aDark;
  varying vec2 vUv;
  varying float vA;
  varying float vD;
  void main() {
    vec4 mv = modelViewMatrix * vec4(aCenter, 1.0);
    float c = cos(aRot);
    float s = sin(aRot);
    vec2 q = position.xy;
    mv.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y) * aSize;
    gl_Position = projectionMatrix * mv;
    vUv = uv;
    vA = aAlpha;
    vD = aDark;
  }
`;
const SMOKE_FRAG = /* glsl */ `
  uniform sampler2D uTex;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vA;
  varying float vD;
  void main() {
    float a = texture2D(uTex, vUv).a * vA;
    gl_FragColor = vec4(uColor * (1.0 - 0.7 * vD), a);
    #include <colorspace_fragment>
  }
`;

let smokeTexCache: Record<number, THREE.DataTexture> = {};
/** Humo procedural: fbm de ruido de valor con caída radial; se genera una vez por resolución. */
const getSmokeTex = (S: number) => {
  if (smokeTexCache[S]) return smokeTexCache[S];
  const lat = (x: number, y: number, o: number) => hash(x * 1.31 + y * 57.7 + o * 9.1);
  const vnoise = (x: number, y: number, o: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = lat(xi, yi, o);
    const b = lat(xi + 1, yi, o);
    const c = lat(xi, yi + 1, o);
    const d = lat(xi + 1, yi + 1, o);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const x = ((i + 0.5) / S) * 2 - 1;
      const y = ((j + 0.5) / S) * 2 - 1;
      const r = Math.hypot(x, y);
      let f = 0;
      let amp = 0.5;
      let fr = 3;
      for (let o = 0; o < 4; o++) {
        f += amp * vnoise((x + 1) * fr, (y + 1) * fr, o);
        amp *= 0.5;
        fr *= 2;
      }
      const fall = smooth(1, 0.15, r);
      const v = clamp01((0.35 + f * 1.1) * fall * fall);
      const p = (j * S + i) * 4;
      data[p] = data[p + 1] = data[p + 2] = 255;
      data[p + 3] = Math.round(v * 255);
    }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  smokeTexCache[S] = tex; // caché de módulo: no se libera (es compartida)
  return tex;
};

export const SmokePuffs3D: React.FC<SmokePuffsProps> = ({
  at,
  t,
  start,
  end,
  rate: rate0 = 10,
  burst,
  dir = [0, 1, 0],
  speed = 1.2,
  wind = [0.35, 0, 0],
  size0 = 0.15,
  growth = 0.6,
  life = 2.5,
  color = "#3a3a3e",
  opacity = 0.55,
  seed = 1,
}) => {
  const eco = getQuality().level === "eco";
  const rate = qn(rate0);
  const nb = burst ? Math.min(100, burst.count) : 0;
  const cap = Math.min(200, Math.ceil(rate * life) + 2 + nb);

  const gfx = useMemo(() => {
    const plane = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plane.index;
    geo.setAttribute("position", plane.getAttribute("position"));
    geo.setAttribute("uv", plane.getAttribute("uv"));
    const center = new Float32Array(cap * 3);
    const siz = new Float32Array(cap);
    const alp = new Float32Array(cap);
    const rot = new Float32Array(cap);
    const dark = new Float32Array(cap);
    geo.setAttribute("aCenter", new THREE.InstancedBufferAttribute(center, 3));
    geo.setAttribute("aSize", new THREE.InstancedBufferAttribute(siz, 1));
    geo.setAttribute("aAlpha", new THREE.InstancedBufferAttribute(alp, 1));
    geo.setAttribute("aRot", new THREE.InstancedBufferAttribute(rot, 1));
    geo.setAttribute("aDark", new THREE.InstancedBufferAttribute(dark, 1));
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: getSmokeTex(eco ? 32 : 64) }, uColor: { value: new THREE.Color(color) } },
      vertexShader: SMOKE_VERT,
      fragmentShader: SMOKE_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 9;
    plane.dispose();
    return { geo, mat, mesh, center, siz, alp, rot, dark };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cap, eco]);
  useDispose(gfx);

  useLayoutEffect(() => {
    gfx.mat.uniforms.uColor.value.set(color);
    const { geo, center, siz, alp, rot, dark } = gfx;
    const w = norm3(dir);
    const [u, v] = basis(w);
    let m = 0;
    const put = (a: number, born: number, i: number, kind: number, dk: number, sp: number, s0: number) => {
      if (m >= cap || a < 0 || a > life) return;
      const h = (k: number) => hash(i * 0.917 + k * 11.31 + kind * 101.7 + seed * 3.13);
      const lat = (kind ? 0.45 : 0.15) * h(0);
      const ang = h(1) * Math.PI * 2;
      const lx = Math.cos(ang) * lat;
      const ly = Math.sin(ang) * lat;
      const w1 = 0.07 * Math.sin(a * 2.1 + h(2) * 6.283);
      const w2 = 0.07 * Math.sin(a * 1.7 + h(3) * 6.283);
      const adv = sp * (kind ? 0.8 + 0.4 * h(4) : 1) * a * (1 - (0.25 * a) / life);
      const aa = 0.5 * a * a;
      for (let q = 0; q < 3; q++)
        center[m * 3 + q] = at[q] + w[q] * adv + wind[q] * aa + u[q] * (lx * a + w1) + v[q] * (ly * a + w2);
      siz[m] = s0 + growth * a;
      alp[m] = opacity * smooth(0, 0.15, a) * (1 - a / life) * (1 - a / life);
      rot[m] = h(5) * Math.PI * 2 + a * (h(6) - 0.5) * 0.8;
      dark[m] = dk;
      m++;
      void born;
    };
    if (t >= start && end >= start) {
      const iMin = Math.max(0, Math.ceil((t - start - life) * rate - 1e-9));
      const iMax = Math.min(Math.floor((t - start) * rate + 1e-9), Math.floor((end - start) * rate + 1e-9));
      for (let i = iMin; i <= iMax; i++) {
        const born = start + i / rate;
        put(t - born, born, i, 0, 0, speed, size0);
      }
    }
    if (burst) {
      const dk = burst.darkness ?? 0.7;
      for (let b = 0; b < nb; b++) {
        const born = burst.at + hash(b * 2.71 + seed * 5.5 + 500) * 0.12;
        put(t - born, born, b, 1, dk, speed * 1.7, size0 * 1.3);
      }
    }
    geo.instanceCount = m;
    for (const k of ["aCenter", "aSize", "aAlpha", "aRot", "aDark"]) (geo.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
  });

  return <primitive object={gfx.mesh} />;
};

/* ------------------------------------------------------------------ 4) PulseRings3D */

export type PulseRingsProps = {
  at: V3;
  t: number;
  start: number;
  period?: number; // 0.35 s
  speed?: number; // 2.5 m/s
  maxRadius?: number; // 2.5 m
  color?: string;
  opacity?: number; // 0.6
  active?: number; // 1: multiplica la opacidad
  shape?: "shell" | "ring"; // esfera con borde fresnel o toro plano en XZ
  count?: number; // ondas simultáneas (6, máx 12)
  thickness?: number; // 0.04 (ring: radio del tubo a r = 1 m; crece con el radio)
};

const RING_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  varying vec3 vN;
  varying vec3 vC;
  varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    vC = aColor;
    vA = aAlpha;
    gl_Position = projectionMatrix * mv;
  }
`;
const RING_FRAG = /* glsl */ `
  uniform float uBody;
  varying vec3 vN;
  varying vec3 vC;
  varying float vA;
  void main() {
    float rim = pow(1.0 - abs(dot(normalize(vN), vec3(0.0, 0.0, 1.0))), 2.5);
    gl_FragColor = vec4(vC, (rim + uBody) * vA);
    #include <colorspace_fragment>
  }
`;

export const PulseRings3D: React.FC<PulseRingsProps> = ({
  at,
  t,
  start,
  period = 0.35,
  speed = 2.5,
  maxRadius = 2.5,
  color = "#a98bff",
  opacity = 0.6,
  active = 1,
  shape = "shell",
  count = 6,
  thickness = 0.04,
}) => {
  const eco = getQuality().level === "eco";
  const n = Math.min(12, Math.max(1, qn(count)));
  const gfx = useMemo(() => {
    let geo: THREE.BufferGeometry;
    if (shape === "shell") geo = new THREE.SphereGeometry(1, eco ? 20 : 32, eco ? 10 : 16);
    else {
      geo = new THREE.TorusGeometry(1, thickness, 8, eco ? 48 : 96);
      geo.rotateX(Math.PI / 2);
    }
    const colA = new Float32Array(n * 3);
    const alpA = new Float32Array(n);
    geo.setAttribute("aColor", new THREE.InstancedBufferAttribute(colA, 3));
    geo.setAttribute("aAlpha", new THREE.InstancedBufferAttribute(alpA, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uBody: { value: shape === "shell" ? 0.03 : 0.6 } },
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;
    return { geo, mat, mesh, colA, alpA };
  }, [n, shape, thickness, eco]);
  useDispose(gfx);

  useLayoutEffect(() => {
    const { mesh, colA, alpA, geo } = gfx;
    const c = new THREE.Color(color);
    const m = new THREE.Matrix4();
    const rel = t - start;
    const nn = Math.floor(rel / period);
    let vis = 0;
    for (let j = 0; j < n; j++) {
      const wave = nn - j;
      const age = rel - wave * period;
      const r = age * speed;
      if (wave < 0 || age < 0 || r > maxRadius || r <= 1e-4) continue;
      const k = 1 - r / maxRadius;
      m.makeScale(r, r, r);
      m.setPosition(at[0], at[1], at[2]);
      mesh.setMatrixAt(vis, m);
      colA[vis * 3] = c.r;
      colA[vis * 3 + 1] = c.g;
      colA[vis * 3 + 2] = c.b;
      alpA[vis] = opacity * active * k * k;
      vis++;
    }
    mesh.count = vis;
    mesh.instanceMatrix.needsUpdate = true;
    (geo.getAttribute("aColor") as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute("aAlpha") as THREE.BufferAttribute).needsUpdate = true;
  });

  return <primitive object={gfx.mesh} />;
};
