import React, { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useCurrentFrame } from "remotion";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { ease } from "../anim";
import { getQuality } from "../quality";
import { fonts, useTheme } from "../theme";

/**
 * Post-procesado del kit 3D: bloom HDR, tilt-shift, heat haze anclado al mundo, vista térmica
 * en color falso con barrido, viñeta, aberración cromática, exposición, whiteout y grano.
 * Va como hijo de <Stage3D> y TOMA EL RENDER con un EffectComposer (HalfFloat, HDR lineal; el
 * tone mapping ACES lo aplica al final OutputPass). Todo es función de las props (t, amount...):
 * los uniforms se escriben dentro de useFrame (prioridad 1, corre en advance() tras los efectos)
 * a partir de un ref que el cuerpo del render actualiza, y se dibuja con composer.render(0) para
 * que ningún pass use el reloj interno. Los passes se activan/desactivan, el composer no se recrea.
 * El canvas es transparente: bloom/viñeta/exposición reconstruyen el alfa en FinalPass para que
 * el halo y el oscurecimiento también afecten al fondo CSS.
 */

type V3 = [number, number, number];

export type HazeSource = { at: V3; radius: number; height: number; strength?: number };
export type ThermalSource = { at: V3; radius: number; power: number; plume?: number };
export type ThermalMaterialParams = { sources: ThermalSource[]; ambient: number; t: number; contrast?: number; ceilingY?: number };

export type PostFXProps = {
  t: number;
  bloom?: { strength?: number; radius?: number; threshold?: number } | false;
  tiltShift?: { focusY?: number; band?: number; blur?: number } | false;
  haze?: HazeSource[];
  thermal?: { material: THREE.Material; amount: number; direction?: "down" | "up"; resolution?: number } | null;
  vignette?: number;
  exposure?: number;
  whiteout?: number;
  chroma?: number;
  grain?: number;
};

/* ---------------------------------------------------------------- ironbow */

export const IRONBOW_STOPS: Array<[number, string]> = [
  [0, "#05001a"],
  [0.16, "#22077a"],
  [0.33, "#7a12a6"],
  [0.5, "#d0255a"],
  [0.67, "#f4682a"],
  [0.84, "#ffc53d"],
  [1, "#fffbe8"],
];

const hexRgb = (h: string): V3 => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Color falso ironbow (interpolado en sRGB, igual que el shader) como "#rrggbb". */
export const ironbow = (x: number): string => {
  const v = Math.min(1, Math.max(0, x));
  let i = 1;
  while (i < IRONBOW_STOPS.length - 1 && v > IRONBOW_STOPS[i][0]) i++;
  const [p0, c0] = IRONBOW_STOPS[i - 1];
  const [p1, c1] = IRONBOW_STOPS[i];
  const k = Math.min(1, Math.max(0, (v - p0) / (p1 - p0)));
  const a = hexRgb(c0);
  const b = hexRgb(c1);
  const h = (n: number) => Math.round(n).toString(16).padStart(2, "0");
  return "#" + [0, 1, 2].map((j) => h(a[j] + (b[j] - a[j]) * k)).join("");
};

/** GLSL de ironbow() generado desde IRONBOW_STOPS: devuelve sRGB. */
const IRONBOW_GLSL = (() => {
  const f = (n: number) => n.toFixed(5);
  const col = (h: string) => {
    const c = hexRgb(h);
    return `vec3(${f(c[0] / 255)},${f(c[1] / 255)},${f(c[2] / 255)})`;
  };
  let s = `vec3 ironbowS(float x){ x = clamp(x, 0.0, 1.0); vec3 c = ${col(IRONBOW_STOPS[0][1])};\n`;
  for (let i = 1; i < IRONBOW_STOPS.length; i++) {
    const [p0] = IRONBOW_STOPS[i - 1];
    const [p1, c1] = IRONBOW_STOPS[i];
    s += `  c = mix(c, ${col(c1)}, clamp((x - ${f(p0)}) / ${f(p1 - p0)}, 0.0, 1.0));\n`;
  }
  s += "  return c; }\n";
  return s;
})();

const SRGB_GLSL = `vec3 srgbToLinear(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }\n`;

/* ----------------------------------------------------------- material térmico */

const MAX_SRC = 12;

const THERMAL_VERT = /* glsl */ `
varying vec3 vWorld;
varying vec3 vN;
void main() {
  vec4 wp = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
    n = mat3(instanceMatrix) * n;
  #endif
  wp = modelMatrix * wp;
  vWorld = wp.xyz;
  vN = normalize(mat3(modelMatrix) * n);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const THERMAL_FRAG = /* glsl */ `
uniform vec4 uSrc[${MAX_SRC}];
uniform vec2 uSrcP[${MAX_SRC}];
uniform float uCount;
uniform float uAmbient;
uniform float uTime;
uniform float uContrast;
uniform float uCeil;
varying vec3 vWorld;
varying vec3 vN;
${IRONBOW_GLSL}
${SRGB_GLSL}
float h31(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn3(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
void main() {
  float T = uAmbient + 0.12 * smoothstep(0.0, uCeil, vWorld.y);
  for (int i = 0; i < ${MAX_SRC}; i++) {
    if (float(i) >= uCount) break;
    vec4 s = uSrc[i];
    float r2 = s.w * s.w;
    vec3 d = vWorld - s.xyz;
    float plume = uSrcP[i].y;
    float dyE = d.y > 0.0 ? d.y - plume * s.w * 0.8 : d.y;
    T += uSrcP[i].x * exp(-(d.x * d.x + d.z * d.z) / r2 - dyE * dyE / (r2 * (1.0 + 3.0 * plume)));
  }
  T *= 1.0 + 0.12 * (vn3(vWorld * 2.0 + vec3(uTime * 0.7, uTime * 0.4, -uTime * 0.5)) - 0.5);
  vec3 col = srgbToLinear(ironbowS(clamp(T * uContrast, 0.0, 1.0)));
  vec3 V = normalize(cameraPosition - vWorld);
  col *= 0.72 + 0.28 * abs(dot(normalize(vN), V));
  gl_FragColor = vec4(col, 1.0);
}`;

/**
 * Material de temperatura en color falso para ThermalPass (thermal.material). Un solo
 * ShaderMaterial; los uniforms se reescriben en el cuerpo del render en cada llamada.
 */
export const useThermalMaterial = (p: ThermalMaterialParams): THREE.ShaderMaterial => {
  const mat = useMemo(() => {
    const m = new THREE.ShaderMaterial({
      vertexShader: THERMAL_VERT,
      fragmentShader: THERMAL_FRAG,
      side: THREE.DoubleSide,
      uniforms: {
        uSrc: { value: Array.from({ length: MAX_SRC }, () => new THREE.Vector4()) },
        uSrcP: { value: Array.from({ length: MAX_SRC }, () => new THREE.Vector2()) },
        uCount: { value: 0 },
        uAmbient: { value: 0 },
        uTime: { value: 0 },
        uContrast: { value: 1 },
        uCeil: { value: 2.6 },
      },
    });
    m.fog = false;
    return m;
  }, []);
  useLayoutEffect(() => () => mat.dispose(), [mat]);
  const u = mat.uniforms;
  const n = Math.min(MAX_SRC, p.sources.length);
  for (let i = 0; i < MAX_SRC; i++) {
    const s = p.sources[i];
    if (i < n) {
      u.uSrc.value[i].set(s.at[0], s.at[1], s.at[2], Math.max(1e-3, s.radius));
      u.uSrcP.value[i].set(s.power, s.plume ?? 0);
    } else {
      u.uSrc.value[i].set(0, 0, 0, 1);
      u.uSrcP.value[i].set(0, 0);
    }
  }
  u.uCount.value = n;
  u.uAmbient.value = p.ambient;
  u.uTime.value = p.t;
  u.uContrast.value = p.contrast ?? 1;
  u.uCeil.value = p.ceilingY ?? 2.6;
  return mat;
};

/* --------------------------------------------------------------------- shaders */

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const HAZE_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec4 uHaze[4];
uniform float uHazeS[4];
uniform float uTime;
uniform float uCount;
uniform vec2 uPx;
varying vec2 vUv;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){
  float v = vn(p);
  #if HAZE_OCTAVES > 1
    v = (v + 0.5 * vn(p * 2.03 + 7.1)) / 1.5;
  #endif
  return v;
}
void main() {
  vec2 disp = vec2(0.0);
  vec2 p = vUv * vec2(38.0, 16.0) + vec2(0.0, -uTime * 1.8);
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uCount) break;
    vec4 hz = uHaze[i];
    float dx = abs(vUv.x - hz.x) / max(hz.z, 1e-4);
    float hh = (vUv.y - hz.y) / max(hz.w, 1e-4);
    float side = 1.0 - smoothstep(0.45, 1.0, dx);
    float vert = smoothstep(-0.12, 0.0, hh) * (1.0 - smoothstep(0.08, 1.0, hh));
    float m = side * vert * uHazeS[i];
    if (m > 0.0) {
      vec2 n = vec2(fbm(p), fbm(p + vec2(17.3, 9.1))) * 2.0 - 1.0;
      disp += m * n * uPx;
    }
  }
  gl_FragColor = texture2D(tDiffuse, vUv + disp);
}`;

const TILT_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uStep;
uniform float uFocus;
uniform float uBand;
uniform float uBlurPx;
varying vec2 vUv;
void main() {
  float yPx = (1.0 - vUv.y) * 1920.0;
  float r = uBlurPx * smoothstep(uBand, uBand + 380.0, abs(yPx - uFocus));
  if (r < 0.05) { gl_FragColor = texture2D(tDiffuse, vUv); return; }
  vec4 sum = vec4(0.0); float ws = 0.0;
  for (int i = -TILT_HALF; i <= TILT_HALF; i++) {
    float k = float(i) / float(TILT_HALF);
    float w = exp(-2.0 * k * k);
    sum += texture2D(tDiffuse, vUv + uStep * (r * k)) * w;
    ws += w;
  }
  gl_FragColor = sum / ws;
}`;

const FINAL_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tAlpha;
uniform float uUseSaved;
uniform float uVig;
uniform vec2 uChroma;
uniform float uExposure;
uniform float uWhite;
uniform float uGrain;
uniform float uSeed;
varying vec2 vUv;
float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 c = vUv - 0.5;
  float edge = clamp(length(c) / 0.7071, 0.0, 1.0);
  edge *= edge;
  vec2 dir = normalize(c + 1e-6);
  vec2 off = dir * uChroma * edge;
  vec4 base = texture2D(tDiffuse, vUv);
  vec3 rgb = base.rgb;
  if (uChroma.x > 0.0) {
    rgb.r = texture2D(tDiffuse, vUv + off).r;
    rgb.b = texture2D(tDiffuse, vUv - off).b;
  }
  float a = base.a;
  if (uUseSaved > 0.5) a = max(texture2D(tAlpha, vUv).a, clamp(max(rgb.r, max(rgb.g, rgb.b)), 0.0, 1.0));
  rgb *= uExposure;
  // viñeta y apagón como velo negro (afectan también al fondo transparente)
  float veil = 1.0 - (1.0 - uVig * smoothstep(0.35, 1.0, length(c) / 0.7071)) * (1.0 - clamp(1.0 - uExposure, 0.0, 1.0));
  rgb *= 1.0 - veil;
  a = a + (1.0 - a) * veil;
  rgb += (h21(gl_FragCoord.xy + uSeed * 17.0) - 0.5) * 2.0 * 0.06 * uGrain * a;
  // blanco HDR (>1) para que tras ACES salga blanco puro
  rgb = mix(rgb, vec3(12.0), uWhite);
  a = mix(a, 1.0, uWhite);
  gl_FragColor = vec4(rgb, a);
}`;

const THERMAL_COMP_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tThermal;
uniform float uAmount;
uniform float uDown;
uniform float uTime;
uniform float uGain;
uniform vec2 uTexel;
uniform float uPxScale;
varying vec2 vUv;
float h11(float n){ return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
void main() {
  vec4 beauty = texture2D(tDiffuse, vUv);
  float yT = uDown > 0.5 ? 1.0 - vUv.y : vUv.y;
  float front = uAmount * 1.03;
  float lineW = 5.0 / 1920.0;
  float strip = 24.0 / 1920.0;
  float edge = front - lineW * 0.5;
  float m = 1.0 - step(edge, yT);
  float inStrip = m * (1.0 - step(strip, edge - yT));
  float glt = (h11(floor(yT * 640.0) + floor(uTime * 20.0)) - 0.5) * 0.04 * inStrip;
  vec2 uv = vec2(vUv.x + glt, vUv.y);
  vec3 th = vec3(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) th += texture2D(tThermal, uv + vec2(float(i), float(j)) * uTexel).rgb;
  th /= 9.0;
  th *= 1.0 + 0.04 * sin(gl_FragCoord.y * 6.2831853 / (3.0 * uPxScale));
  th *= uGain;
  float line = 1.0 - smoothstep(0.0, lineW * 0.5, abs(yT - front));
  vec3 outc = mix(beauty.rgb, th, m);
  float outa = mix(beauty.a, 1.0, m);
  outc += vec3(0.5, 1.0, 1.0) * 2.2 * line;
  outa = max(outa, line);
  gl_FragColor = vec4(outc, outa);
}`;

/* ------------------------------------------------------------------- passes */

/** Copia el buffer actual a un RT propio (para recuperar el alfa tras el bloom, que lo satura). */
class CopyPass extends Pass {
  rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private mat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
    vertexShader: VERT,
    fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv); }",
    depthTest: false,
    depthWrite: false,
  });
  private quad = new FullScreenQuad(this.mat);
  constructor() {
    super();
    this.needsSwap = false;
  }
  setSize(w: number, h: number) {
    this.rt.setSize(Math.max(1, w), Math.max(1, h));
  }
  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    this.mat.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.rt);
    this.quad.render(renderer);
  }
  dispose() {
    this.rt.dispose();
    this.mat.dispose();
    this.quad.dispose();
  }
}

/** Renderiza la escena con el material térmico a un RT propio y la compone con el barrido. */
class ThermalPass extends Pass {
  scene: THREE.Scene | null = null;
  camera: THREE.Camera | null = null;
  material: THREE.Material | null = null;
  amount = 0;
  down = true;
  time = 0;
  pxScale = 1;
  private res = 0.5;
  private w = 1;
  private h = 1;
  private rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
  private mat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      tThermal: { value: null as THREE.Texture | null },
      uAmount: { value: 0 },
      uDown: { value: 1 },
      uTime: { value: 0 },
      uGain: { value: 1.35 },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uPxScale: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: THERMAL_COMP_FRAG,
    depthTest: false,
    depthWrite: false,
  });
  private quad = new FullScreenQuad(this.mat);
  private bg = new THREE.Color(ironbow(0));
  constructor() {
    super();
    this.needsSwap = true;
  }
  setResolution(r: number) {
    if (r === this.res) return;
    this.res = r;
    this.setSize(this.w, this.h);
  }
  setSize(w: number, h: number) {
    this.w = w;
    this.h = h;
    const rw = Math.max(1, Math.round(w * this.res));
    const rh = Math.max(1, Math.round(h * this.res));
    this.rt.setSize(rw, rh);
    this.mat.uniforms.uTexel.value.set(1 / rw, 1 / rh);
  }
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const { scene, camera, material } = this;
    if (!scene || !camera || !material) return;
    // guardar TODO lo que tocamos y restaurarlo igual
    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    const prevFog = scene.fog;
    const prevAuto = renderer.shadowMap.autoUpdate;
    const prevAutoClear = renderer.autoClear;
    const prevTarget = renderer.getRenderTarget();
    // con overrideMaterial todo se vuelve opaco y escribe profundidad: lo que en la imagen normal es
    // invisible por material (opacity ~0, vidrio, aditivo, colorWrite off) taparía el rack con
    // rectángulos negros. Se oculta durante este render y se restaura al final.
    const hidden: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.visible) return;
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      let hide: boolean = (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite;
      if (m && !hide) {
        const ms = Array.isArray(m) ? m : [m];
        hide = ms.length > 0 && ms.every((x) => (x.transparent && x.opacity < 0.5) || x.colorWrite === false || x.blending === THREE.AdditiveBlending || ((x as THREE.MeshPhysicalMaterial).transmission ?? 0) > 0.01);
      }
      if (hide) {
        o.visible = false;
        hidden.push(o);
      }
    });
    scene.overrideMaterial = material;
    scene.background = this.bg;
    scene.fog = null;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, camera);
    hidden.forEach((o) => (o.visible = true));
    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    scene.fog = prevFog;
    renderer.shadowMap.autoUpdate = prevAuto;
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);
    const u = this.mat.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tThermal.value = this.rt.texture;
    u.uAmount.value = this.amount;
    u.uDown.value = this.down ? 1 : 0;
    u.uTime.value = this.time;
    u.uPxScale.value = this.pxScale;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() {
    this.rt.dispose();
    this.mat.dispose();
    this.quad.dispose();
  }
}

/* ----------------------------------------------------------------- componente */

type Rig = {
  composer: EffectComposer;
  render: RenderPass;
  thermal: ThermalPass;
  haze: ShaderPass;
  tiltH: ShaderPass;
  tiltV: ShaderPass;
  copy: CopyPass;
  bloom: UnrealBloomPass;
  final: ShaderPass;
  output: OutputPass;
};

const buildRig = (gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Rig => {
  const q = getQuality();
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.level === "max" ? 0 : 4 });
  const composer = new EffectComposer(gl, rt);
  const render = new RenderPass(scene, camera);
  render.clearColor = new THREE.Color(0, 0, 0);
  render.clearAlpha = 0;
  const thermal = new ThermalPass();
  const haze = new ShaderPass({
    defines: { HAZE_OCTAVES: q.level === "eco" ? 1 : 2 },
    uniforms: {
      tDiffuse: { value: null },
      uHaze: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
      uHazeS: { value: [0, 0, 0, 0] },
      uTime: { value: 0 },
      uCount: { value: 0 },
      uPx: { value: new THREE.Vector2() },
    },
    vertexShader: VERT,
    fragmentShader: HAZE_FRAG,
  });
  const tiltDefs = { TILT_HALF: q.level === "max" ? 6 : 4 };
  const tiltShader = () => ({
    defines: { ...tiltDefs },
    uniforms: {
      tDiffuse: { value: null },
      uStep: { value: new THREE.Vector2() },
      uFocus: { value: 1000 },
      uBand: { value: 280 },
      uBlurPx: { value: 6 },
    },
    vertexShader: VERT,
    fragmentShader: TILT_FRAG,
  });
  const tiltH = new ShaderPass(tiltShader());
  const tiltV = new ShaderPass(tiltShader());
  const copy = new CopyPass();
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.85, 0.55, 0.85);
  const final = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      tAlpha: { value: copy.rt.texture },
      uUseSaved: { value: 0 },
      uVig: { value: 0.35 },
      uChroma: { value: new THREE.Vector2() },
      uExposure: { value: 1 },
      uWhite: { value: 0 },
      uGrain: { value: 0 },
      uSeed: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: FINAL_FRAG,
  });
  // ShaderPass clona los uniforms y las texturas de render target no se clonan (quedan en null): reasignar
  final.uniforms.tAlpha.value = copy.rt.texture;
  const output = new OutputPass();
  [render, thermal, haze, tiltH, tiltV, copy, bloom, final, output].forEach((p) => composer.addPass(p));
  thermal.enabled = haze.enabled = tiltH.enabled = tiltV.enabled = copy.enabled = bloom.enabled = false;
  return { composer, render, thermal, haze, tiltH, tiltV, copy, bloom, final, output };
};

const disposeRig = (r: Rig) => {
  [r.thermal, r.haze, r.tiltH, r.tiltV, r.copy, r.bloom, r.final, r.output, r.render].forEach((p) => p.dispose());
  r.composer.renderTarget1.dispose();
  r.composer.renderTarget2.dispose();
  r.composer.dispose();
};

export const PostFX: React.FC<PostFXProps> = (props) => {
  const { gl, scene, camera, size } = useThree();
  const dpr = gl.getPixelRatio();
  const rigRef = useRef<Rig | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props; // el cuerpo del render lo actualiza; useFrame lo lee justo antes de dibujar

  const resize = (r: Rig) => {
    r.composer.setPixelRatio(gl.getPixelRatio());
    r.composer.setSize(size.width, size.height);
  };

  useLayoutEffect(() => {
    const rig = buildRig(gl, scene, camera);
    rigRef.current = rig;
    resize(rig);
    return () => {
      rigRef.current = null;
      disposeRig(rig);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene]);

  useLayoutEffect(() => {
    if (rigRef.current) resize(rigRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height, dpr]);

  useFrame((state) => {
    const rig = rigRef.current;
    if (!rig) return;
    const p = propsRef.current;
    const q = getQuality();
    const eco = q.level === "eco";
    const cam = state.camera;
    cam.updateMatrixWorld();
    rig.render.camera = cam;
    const bw = state.gl.domElement.width || size.width * dpr;
    const bh = state.gl.domElement.height || size.height * dpr;
    const sx = bw / 1080; // px a 1080 de ancho -> px de buffer
    const sy = bh / 1920; // px de 1920 -> px de buffer

    // térmico
    const th = p.thermal;
    const thOn = !!th && th.amount > 0;
    rig.thermal.enabled = thOn;
    if (th && thOn) {
      rig.thermal.scene = state.scene;
      rig.thermal.camera = cam;
      rig.thermal.material = th.material;
      rig.thermal.amount = Math.min(1, th.amount);
      rig.thermal.down = (th.direction ?? "down") === "down";
      rig.thermal.time = p.t;
      rig.thermal.pxScale = sx;
      rig.thermal.setResolution(th.resolution ?? (eco ? 0.35 : 0.5));
    }

    // haze
    const hz = (p.haze ?? []).slice(0, 4);
    const hu = rig.haze.uniforms;
    let n = 0;
    const base = new THREE.Vector3();
    const top = new THREE.Vector3();
    const side = new THREE.Vector3();
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
    for (const h of hz) {
      base.set(h.at[0], h.at[1], h.at[2]).applyMatrix4(cam.matrixWorldInverse);
      if (base.z >= -0.05) continue; // base detrás de la cámara
      base.set(h.at[0], h.at[1], h.at[2]).project(cam);
      top.set(h.at[0], h.at[1] + h.height, h.at[2]).project(cam);
      side.set(h.at[0], h.at[1], h.at[2]).addScaledVector(right, h.radius).project(cam);
      hu.uHaze.value[n].set(base.x * 0.5 + 0.5, base.y * 0.5 + 0.5, Math.abs(side.x - base.x) * 0.5, (top.y - base.y) * 0.5);
      hu.uHazeS.value[n] = h.strength ?? 1;
      n++;
    }
    hu.uCount.value = n;
    hu.uTime.value = p.t;
    hu.uPx.value.set(7 / 1080, (7 / 1080) * (bw / bh));
    rig.haze.enabled = n > 0;

    // tilt-shift (apagado en eco)
    const ts = p.tiltShift === false || eco ? null : p.tiltShift ?? {};
    rig.tiltH.enabled = rig.tiltV.enabled = !!ts;
    if (ts) {
      const focus = ts.focusY ?? 1000;
      const band = ts.band ?? 280;
      const blur = (ts.blur ?? 6) * sx;
      for (const [ps, dx, dy] of [[rig.tiltH, 1 / bw, 0], [rig.tiltV, 0, 1 / bh]] as Array<[ShaderPass, number, number]>) {
        ps.uniforms.uStep.value.set(dx, dy);
        ps.uniforms.uFocus.value = focus;
        ps.uniforms.uBand.value = band;
        ps.uniforms.uBlurPx.value = blur;
      }
    }

    // bloom (apagado en eco)
    const bl = p.bloom === false || eco ? null : p.bloom ?? {};
    rig.bloom.enabled = rig.copy.enabled = !!bl;
    if (bl) {
      // en vista térmica el bloom se atenúa: el color falso ya es muy luminoso y borraría las formas
      rig.bloom.strength = (bl.strength ?? 0.85) * (1 - 0.9 * (thOn ? Math.min(1, th!.amount) : 0));
      rig.bloom.radius = bl.radius ?? 0.55;
      rig.bloom.threshold = bl.threshold ?? 0.85;
    }

    // final
    const fu = rig.final.uniforms;
    fu.uUseSaved.value = bl ? 1 : 0;
    fu.uVig.value = p.vignette ?? 0.35;
    const ch = eco ? 0 : p.chroma ?? 0.12;
    fu.uChroma.value.set((2 * ch) / 1080, (2 * ch) / 1080 * (bw / bh));
    fu.uExposure.value = p.exposure ?? 1;
    fu.uWhite.value = Math.min(1, Math.max(0, p.whiteout ?? 0));
    fu.uGrain.value = p.grain ?? 0;
    fu.uSeed.value = Math.floor(p.t * 30) % 997;
    void sy;

    rig.composer.render(0);
  }, 1);

  return null;
};

/* -------------------------------------------------------------- escala térmica 2D */

export type ThermalScaleProps = {
  x: number;
  y: number;
  height?: number;
  width?: number;
  value?: number;
  labels?: [string, string];
  title?: string;
  at?: number;
};

/** Escala de color de la vista térmica (overlay 2D, fuera del canvas). (x, y) = esquina superior izquierda de la barra. */
export const ThermalScale: React.FC<ThermalScaleProps> = ({ x, y, height = 520, width = 26, value = 0.5, labels = ["frío", "caliente"], title, at = 0 }) => {
  const frame = useCurrentFrame();
  const t = useTheme();
  const o = ease(frame, [at, at + 14]);
  const v = Math.min(1, Math.max(0, value));
  const gradient = `linear-gradient(to top, ${IRONBOW_STOPS.map(([p, c]) => `${c} ${p * 100}%`).join(", ")})`;
  const mono: React.CSSProperties = { fontFamily: fonts.mono, fontSize: 22, color: t.fg, letterSpacing: 1, whiteSpace: "nowrap", position: "absolute", left: width + 18 };
  const my = (1 - v) * height;
  return (
    <div style={{ position: "absolute", left: x, top: y, width, height, opacity: o, transform: `translateX(${(1 - o) * -16}px)` }}>
      {title && <div style={{ ...mono, left: 0, top: -40 }}>{title}</div>}
      <div style={{ position: "absolute", inset: 0, background: gradient, border: `2px solid ${t.fg}`, borderRadius: 4, boxSizing: "border-box" }} />
      <div style={{ ...mono, top: -2 }}>{labels[1]}</div>
      <div style={{ ...mono, top: height - 26 }}>{labels[0]}</div>
      <svg width={22} height={24} style={{ position: "absolute", left: -26, top: my - 12 }}>
        <polygon points="0,0 22,12 0,24" fill={t.fg} />
      </svg>
    </div>
  );
};
