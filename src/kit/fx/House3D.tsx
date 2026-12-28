import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash } from "../anim";
import { getQuality, qn } from "../quality";

/**
 * Casa de muñecas en corte sobre una losa de terreno flotante (diorama nocturno).
 * - Todo es procedural y función de las props (nada acumula entre frames): la geometría estática se
 *   fusiona por material (con color por vértice) y solo lo animado (paredes cortadas, techo,
 *   plataforma, palanca, luces) cambia por transform / opacity / emissiveIntensity en el render.
 * - Las paredes con huecos de ventana son cajas (sin CSG); el "corte" de una pared es un grupo con
 *   scale.y = fracción sobre un muñón fijo de 0.35 m, con una tapa oscura que muestra el espesor.
 * - Las capas del suelo (tierra / arcilla / grava) son una DataTexture generada una vez con hash.
 * - Se usa DENTRO de un <Stage3D>; no crea canvas. Las 3+2 pointLights están siempre montadas.
 */

type V3 = [number, number, number];

export const HOUSE = {
  slab: { x: [-11, 10], z: [-6, 3.2], y: [-4.2, 0] },
  cutZ: 2.45,
  shell: { x: [-2.8, 8.8], z: [-2.8, 2.4], wallH: 2.8, wallT: 0.2, ridgeY: 4.6, eave: 0.35 },
  room: { x: [-2.6, 2.6], z: [-2.6, 2.2] },
  roomWallX: [2.6, 2.8],
  living: { x: [2.8, 8.6], z: [-2.6, 2.2] },
  basement: { x: [-2.6, 2.6], z: [-2.6, 2.2], floorY: -3.0, ceilY: -0.25 },
  pod: { x: [-0.2, 2.5], z: [-2.6, 0.8], drop: 3.0 },
  panel: { center: [3.5, 1.45, -2.56], breaker: [3.42, 1.55, -2.5] },
  outlet: [-0.15, 0.35, -2.58],
  pole: [-9.2, 0, 1.6], poleTop: [-9.2, 7.0, 1.6], serviceDrop: [-2.8, 2.6, 1.6],
  lamps: { room: [-2.3, 1.6, 1.8], living: [5.7, 2.4, 0], basement: [0, -0.5, 0] },
  streetLamps: [[-9.9, 0, -3.0], [-9.9, 0, 2.0]],
  street: { x: [-11, -10.0] },
  pads: { generator: { center: [-6.6, 0, 1.2], size: [3.0, 1.5] }, condenser: { center: [-4.2, 0, 1.5], size: [1.2, 1.2] } },
  serviceEntry: [-2.6, -1.0, 1.6],
};

export type HouseCutaway3DProps = {
  position?: V3;
  cutFront?: number;
  cutRoomWall?: number;
  cutSide?: number;
  roof?: number;
  shell?: number;
  ground?: number;
  basement?: number;
  lift?: number;
  lights?: number;
  lampLevels?: { room?: number; living?: number; basement?: number };
  streetLights?: number;
  panelGlow?: number;
  trip?: number;
  t?: number;
};

// ───────────────────────── Utilidades de geometría ─────────────────────────

type Face = "px" | "nx" | "py" | "ny" | "pz" | "nz";
const ALL: Face[] = ["px", "nx", "py", "ny", "pz", "nz"];
const STOP = 0.35; // altura del muñón de pared cortada

/** Acumula cajas/polígonos con color por vértice y UV en metros (para texturas que se repiten). */
class Mesher {
  p: number[] = [];
  n: number[] = [];
  uv: number[] = [];
  c: number[] = [];
  ix: number[] = [];
  k = 0;
  private rgb(hex: string, jit: number): V3 {
    const col = new THREE.Color(hex);
    const f = 1 + jit * (hash(this.k++ * 7.31 + 1.7) * 2 - 1);
    return [col.r * f, col.g * f, col.b * f];
  }
  private quad(pts: V3[], uvs: [number, number][], nrm: V3, rgb: V3) {
    const b = this.p.length / 3;
    for (let i = 0; i < 4; i++) {
      this.p.push(...pts[i]);
      this.n.push(...nrm);
      this.uv.push(...uvs[i]);
      this.c.push(...rgb);
    }
    this.ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hex: string, faces: Face[] = ALL, jit = 0.05) {
    const rgb = this.rgb(hex, jit);
    for (const f of faces) {
      if (f === "px") this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [[-z1, y0], [-z0, y0], [-z0, y1], [-z1, y1]], [1, 0, 0], rgb);
      else if (f === "nx") this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], [-1, 0, 0], rgb);
      else if (f === "pz") this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], [0, 0, 1], rgb);
      else if (f === "nz") this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [[-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]], [0, 0, -1], rgb);
      else if (f === "py") this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], [0, 1, 0], rgb);
      else this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], [0, -1, 0], rgb);
    }
  }
  /** Polígono convexo; se orienta solo para que la normal mire hacia `outward`. */
  poly(pts: V3[], hex: string, outward: V3) {
    const [a, b, c] = pts;
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    let list = pts;
    if (nx * outward[0] + ny * outward[1] + nz * outward[2] < 0) {
      list = [...pts].reverse();
      nx = -nx; ny = -ny; nz = -nz;
    }
    const rgb = this.rgb(hex, 0.03);
    const base = this.p.length / 3;
    for (const q of list) {
      this.p.push(...q);
      this.n.push(nx, ny, nz);
      this.uv.push(q[0], q[2]);
      this.c.push(...rgb);
    }
    for (let i = 1; i < list.length - 1; i++) this.ix.push(base, base + i, base + i + 1);
  }
  geo(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.ix);
    g.computeBoundingSphere();
    return g;
  }
}

const paint = (g: THREE.BufferGeometry, hex: string) => {
  const col = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
};
const cyl = (rt: number, rb: number, h: number, hex: string, x: number, y: number, z: number, seg = 10) => {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1);
  g.translate(x, y, z);
  return paint(g, hex);
};

// ───────────────────────── Texturas procedurales (DataTexture) ─────────────────────────

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Ruido de valor con lattice periódico (tilea sin costura). */
const vn = (x: number, y: number, px: number, py: number, seed: number) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const h = (a: number, b: number) => hash((((a % px) + px) % px) * 31.7 + (((b % py) + py) % py) * 57.3 + seed * 101.3);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return mix(mix(h(xi, yi), h(xi + 1, yi), sx), mix(h(xi, yi + 1), h(xi + 1, yi + 1), sx), sy);
};
const hx = (h: string): V3 => {
  const c = parseInt(h.slice(1), 16);
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
};
const mkTex = (S: number, fn: (px: number, py: number, u: number, v: number) => V3) => {
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const [r, g, b] = fn(x, y, (x + 0.5) / S, (y + 0.5) / S);
      const i = (y * S + x) * 4;
      d[i] = Math.max(0, Math.min(255, r));
      d[i + 1] = Math.max(0, Math.min(255, g));
      d[i + 2] = Math.max(0, Math.min(255, b));
      d[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
};
const shade = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];

/** Corte del terreno: v = (y+4.2)/4.2; tierra negra, arcilla y grava con piedras. */
const layerTex = (S: number) => {
  const soil = hx("#3b2a1e"), clay = hx("#6b4a2f"), grav = hx("#4a4743"), stone = hx("#7a756c");
  const cell = Math.max(8, S / 16);
  return mkTex(S, (px, py, u, v) => {
    const y = -4.2 + v * 4.2;
    const b1 = -0.4 + 0.12 * (vn(u * 6, 0.5, 6, 6, 1) - 0.5) * 2;
    const b2 = -2.2 + 0.22 * (vn(u * 5, 3.1, 5, 5, 2) - 0.5) * 2;
    const f = Math.round(S / 8);
    const n = 0.75 + 0.5 * vn(u * f, v * f, f, f, 3) + 0.25 * (hash(px * 0.37 + py * 91.3) - 0.5);
    if (y > b1) return shade(soil, n);
    if (y > b2) {
      const band = 0.9 + 0.2 * vn(u * 4, v * 40, 4, 40, 4);
      return shade(clay, n * band * (y - b1 > -0.04 ? 0.8 : 1));
    }
    let c = shade(grav, n);
    if (y - b2 > -0.04) c = shade(c, 0.8);
    const cx = Math.floor(px / cell), cy = Math.floor(py / cell);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const gx = cx + dx, gy = cy + dy;
        const sd = (((gx % 16) + 16) % 16) * 13 + gy * 7.7;
        if (hash(sd) < 0.55) continue;
        const scx = (gx + 0.2 + 0.6 * hash(sd + 1.1)) * cell, scy = (gy + 0.2 + 0.6 * hash(sd + 2.2)) * cell;
        const r = cell * (0.18 + 0.22 * hash(sd + 3.3));
        if (Math.hypot(px - scx, py - scy) < r) c = shade(stone, 0.7 + 0.5 * hash(sd + 4.4));
      }
    }
    return c;
  });
};
const grassTex = (S: number) => {
  const base = hx("#1d3320"), blade = hx("#2d4d2a");
  const f = Math.round(S / 8);
  return mkTex(S, (px, py, u, v) => {
    const n = 0.75 + 0.55 * vn(u * f, v * f, f, f, 7);
    const sp = hash(px * 1.7 + py * 53.1);
    return sp > 0.86 ? shade(blade, n) : shade(base, n * (0.9 + 0.2 * sp));
  });
};
const woodTex = (S: number) => {
  const pal = ["#6b4a2e", "#7a5535", "#5e4029", "#835c3a"].map(hx);
  return mkTex(S, (px, py, u, v) => {
    const idx = Math.floor(v * 5);
    const fv = v * 5 - idx;
    const c = pal[Math.floor(hash(idx * 3.1) * 4)];
    const uu = (u + hash(idx * 1.7)) % 1;
    const g = 0.85 + 0.3 * vn(uu * 2, v * 36, 2, 36, idx + 11) + 0.12 * Math.sin((uu * 7 + vn(uu * 2, v * 36, 2, 36, 5) * 3) * 6.28);
    let k = g;
    if (fv < 0.05 || fv > 0.985) k *= 0.5;
    if (Math.abs(uu - 0.5) < 0.006) k *= 0.5;
    return shade(c, k);
  });
};
const concreteTex = (S: number) => {
  const base = hx("#8a8c90");
  const f = Math.round(S / 8);
  return mkTex(S, (px, py, u, v) => {
    let k = 0.85 + 0.3 * vn(u * f, v * f, f, f, 21) + 0.1 * (hash(px * 0.91 + py * 37.7) - 0.5);
    if (hash(px * 3.3 + py * 7.1) > 0.995) k *= 0.6;
    if (Math.abs(((u * 2) % 1) - 0.0) < 0.012 || Math.abs(((v * 2) % 1) - 0.0) < 0.012) k *= 0.78;
    return shade(base, k);
  });
};
const stripeTex = () =>
  mkTex(64, (px, py) => (((px + py) / 64) * 2) % 1 < 0.5 ? hx("#f2c200") : hx("#1c1c1c"));

// ───────────────────────── Materiales ─────────────────────────

type MatSet = { mat: THREE.MeshStandardMaterial; kind: "shell" | "ground" | "roof" | "block" };

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o });

/** transparent solo si opacity < 1 (recompila el material una vez al cruzar el umbral). */
const setOp = (m: THREE.Material, o: number) => {
  const tr = o < 0.999;
  if (m.transparent !== tr) {
    m.transparent = tr;
    m.needsUpdate = true;
  }
  m.opacity = o;
};
const c01 = (x: number) => Math.max(0, Math.min(1, x));

// ───────────────────────── Ensamblado de activos ─────────────────────────

type Win = { a: number; b: number; y0: number; y1: number; room: "room" | "liv" | "sky" | "door" };

const buildAssets = () => {
  const q = getQuality();
  const eco = q.level === "eco";
  const S = eco ? 128 : 256;
  const SL = eco ? 128 : q.level === "max" ? 512 : 256;
  const H = HOUSE;
  const [px0, px1] = H.pod.x, [pz0, pz1] = H.pod.z;
  const dispose: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(o: T) => { dispose.push(o); return o; };

  // texturas
  const tLayer = keep(layerTex(SL));
  tLayer.repeat.set(0.25, 1 / 4.2);
  tLayer.offset.set(0, 1);
  const tGrass = keep(grassTex(S)); tGrass.repeat.set(0.5, 0.5);
  const tWood = keep(woodTex(S));
  const tConc = keep(concreteTex(S)); tConc.repeat.set(0.5, 0.5);
  const tStripe = keep(stripeTex());

  // ── materiales
  const mk = (kind: MatSet["kind"], o: THREE.MeshStandardMaterialParameters) => keep(std(o)) as THREE.MeshStandardMaterial;
  const m = {
    layer: mk("ground", { map: tLayer }),
    grass: mk("ground", { map: tGrass }),
    props: mk("ground", { vertexColors: true }),
    layerB: mk("block", { map: tLayer }),
    grassB: mk("block", { map: tGrass }),
    propsB: mk("block", { vertexColors: true }),
    conc: mk("ground", { map: tConc, vertexColors: true, roughness: 0.7 }),
    stripeG: mk("ground", { map: tStripe, roughness: 0.6 }),
    steel: mk("ground", { color: "#4b5058", metalness: 0.6, roughness: 0.45 }),
    tube: mk("ground", { color: "#222222", emissive: new THREE.Color("#fff1d0"), emissiveIntensity: 0 }),
    trees: keep(std({ vertexColors: true, flatShading: true, roughness: 0.95 })) as THREE.MeshStandardMaterial,
    cable: mk("ground", { color: "#15161a", roughness: 0.6 }),
    head: mk("ground", { color: "#2a2a2a", emissive: new THREE.Color("#ffe2a8"), emissiveIntensity: 0 }),
    wall: mk("shell", { vertexColors: true }),
    wood: mk("shell", { map: tWood, vertexColors: true, roughness: 0.55 }),
    furn: mk("shell", { vertexColors: true }),
    roof: mk("roof", { vertexColors: true, roughness: 0.8 }),
    stripeS: mk("shell", { map: tStripe, roughness: 0.6 }),
    cap: mk("shell", { color: "#241d18", roughness: 0.9 }),
    glassRoom: mk("shell", { color: "#101827", emissive: new THREE.Color("#ffcf8a"), emissiveIntensity: 0, roughness: 0.2 }),
    glassLiv: mk("shell", { color: "#101827", emissive: new THREE.Color("#ffcf8a"), emissiveIntensity: 0, roughness: 0.2 }),
    sky: mk("shell", { color: "#0d1430", emissive: new THREE.Color("#2a3a7a"), emissiveIntensity: 0.7, roughness: 0.2 }),
    lampRoom: mk("shell", { color: "#7a6a50", emissive: new THREE.Color("#ffd9a0"), emissiveIntensity: 0 }),
    lampLiv: mk("shell", { color: "#7a6a50", emissive: new THREE.Color("#ffd9a0"), emissiveIntensity: 0 }),
    tv: mk("shell", { color: "#0a0f1a", emissive: new THREE.Color("#9ec0ff"), emissiveIntensity: 0, roughness: 0.3 }),
    panel: mk("shell", { vertexColors: true, roughness: 0.55, metalness: 0.2 }),
    door: mk("shell", { color: "#9aa0a6", roughness: 0.5, metalness: 0.3 }),
    lever: mk("shell", { color: "#f0f0f2", roughness: 0.4 }),
    glow: mk("shell", { color: "#4a3a30", emissive: new THREE.Color("#ff7a1a"), emissiveIntensity: 0 }),
    red: mk("shell", { color: "#3a0c0c", emissive: new THREE.Color("#ff2a1a"), emissiveIntensity: 0 }),
  };
  const kinds: Record<string, "shell" | "ground" | "roof" | "block"> = {
    layer: "ground", grass: "ground", props: "ground", layerB: "block", grassB: "block", propsB: "block", conc: "ground",
    stripeG: "ground", steel: "ground", tube: "ground", trees: "ground", cable: "ground", head: "ground", roof: "roof",
  };
  const matList = Object.entries(m).map(([k, mat]) => ({ k, mat, kind: kinds[k] ?? "shell" }));

  // ── geometrías
  const g: Record<string, THREE.BufferGeometry> = {};
  const add = <T extends THREE.BufferGeometry>(k: string, geo: T) => { g[k] = keep(geo); return geo; };

  // terreno (caras de corte con capas + pasto arriba)
  const [sx0, sx1] = H.slab.x, [sz0] = H.slab.z, [sy0] = H.slab.y;
  const cz = H.cutZ;
  const bx0 = -2.8, bx1 = 2.8;
  {
    const side = new Mesher(), top = new Mesher();
    const W: V3 = [1, 1, 1];
    void W;
    const sideBox = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, f: Face[]) => side.box(x0, x1, y0, y1, z0, z1, "#ffffff", f, 0);
    const topBox = (x0: number, x1: number, y1: number, z0: number, z1: number) => top.box(x0, x1, y1 - 0.01, y1, z0, z1, "#ffffff", ["py"], 0);
    sideBox(sx0, bx0, sy0, 0, sz0, cz, ["pz", "nx"]);
    sideBox(bx1, sx1, sy0, 0, sz0, cz, ["pz", "px"]);
    sideBox(bx0, bx1, sy0, -3.2, sz0, cz, ["pz"]);
    sideBox(bx0, bx1, sy0, 0, sz0, -2.8, ["nz"]);
    topBox(sx0, bx0, 0, sz0, cz);
    topBox(bx1, sx1, 0, sz0, cz);
    topBox(bx0, bx1, 0, sz0, -2.8);
    topBox(bx0, bx1, 0, 2.4, cz);
    add("terrSide", side.geo());
    add("terrTop", top.geo());
    const bs = new Mesher(), bt = new Mesher();
    bs.box(sx0, sx1, sy0, 0, cz, H.slab.z[1], "#ffffff", ["pz", "px", "nx"], 0);
    bt.box(sx0, sx1, -0.01, 0, cz, H.slab.z[1], "#ffffff", ["py"], 0);
    add("blkSide", bs.geo());
    add("blkTop", bt.geo());
  }

  // props de suelo (calle, vereda, losas, poste, farolas) — principal y bloque frontal
  {
    const pr = new Mesher(), pb = new Mesher();
    const [ax0, ax1] = H.street.x;
    const asph = "#2b2d31", walk = "#8e8e8a";
    pr.box(ax0, ax1, -0.02, 0.03, sz0, cz, asph, ALL, 0.03);
    pb.box(ax0, ax1, -0.02, 0.03, cz, H.slab.z[1], asph, ALL, 0.03);
    pr.box(ax1, ax1 + 0.4, -0.02, 0.06, sz0, cz, walk, ALL, 0.04);
    pb.box(ax1, ax1 + 0.4, -0.02, 0.06, cz, H.slab.z[1], walk, ALL, 0.04);
    for (let z = -5.8; z < 3.1; z += 1.6) {
      const tgt = z + 0.4 < cz ? pr : pb;
      tgt.box(-10.54, -10.46, 0.03, 0.036, z, z + 0.8, "#e8d27a", ALL, 0);
    }
    const pg = H.pads.generator, pc = H.pads.condenser;
    pr.box(pg.center[0] - pg.size[0] / 2, pg.center[0] + pg.size[0] / 2, 0, 0.1, pg.center[2] - pg.size[1] / 2, pg.center[2] + pg.size[1] / 2, "#8b8b88");
    pr.box(pc.center[0] - pc.size[0] / 2, pc.center[0] + pc.size[0] / 2, 0, 0.1, pc.center[2] - pc.size[1] / 2, pc.center[2] + pc.size[1] / 2, "#8b8b88");
    // brazo y soporte del poste de acometida + caja de medidor en el sótano
    pr.box(-2.92, -2.8, 2.5, 2.7, 1.5, 1.7, "#3a3a3d");
    pr.box(-2.9, -2.8, 0, 2.6, 1.55, 1.65, "#5a5d62");
    const se = H.serviceEntry;
    pr.box(se[0], se[0] + 0.1, se[1] - 0.16, se[1] + 0.16, se[2] - 0.11, se[2] + 0.11, "#6b7078");
    // farolas: poste + brazo
    const lamps = H.streetLamps as number[][];
    const heads = new Mesher();
    const parts: THREE.BufferGeometry[] = [];
    for (const l of lamps) {
      pr.box(l[0] + 0.03, l[0] + 0.06, 4.15, 4.2, l[2] - 0.03, l[2] + 0.03, "#2c2f33");
      pr.box(l[0] - 0.65, l[0] + 0.06, 4.15, 4.21, l[2] - 0.03, l[2] + 0.03, "#2c2f33");
      parts.push(cyl(0.05, 0.07, 4.2, "#2c2f33", l[0], 2.1, l[2]));
      heads.box(l[0] - 0.9, l[0] - 0.4, 4.08, 4.16, l[2] - 0.12, l[2] + 0.12, "#ffffff", ALL, 0);
      pr.box(l[0] - 0.92, l[0] - 0.38, 4.16, 4.2, l[2] - 0.14, l[2] + 0.14, "#2c2f33");
    }
    // poste de madera
    const pole = H.pole as number[];
    parts.push(cyl(0.11, 0.14, 7, "#5a3d26", pole[0], 3.5, pole[2], 10));
    pr.box(pole[0] - 0.06, pole[0] + 0.06, 6.55, 6.67, pole[2] - 0.8, pole[2] + 0.8, "#4b321f");
    for (const dz of [-0.5, 0, 0.5]) parts.push(cyl(0.035, 0.045, 0.16, "#9fb7b9", pole[0], 6.75, pole[2] + dz, 8));
    parts.push(cyl(0.26, 0.26, 0.7, "#6b7078", pole[0] + 0.42, 5.4, pole[2], 12));
    pr.box(pole[0] + 0.1, pole[0] + 0.2, 5.3, 5.5, pole[2] - 0.05, pole[2] + 0.05, "#3a3a3d");
    const props = mergeGeometries([pr.geo(), ...parts])!;
    parts.forEach((p) => p.dispose());
    add("props", props);
    add("propsB", pb.geo());
    add("heads", heads.geo());
  }

  // cables de acometida: catenaria cerrada y = a*cosh((x-x0)/a)+c entre aislador y muro
  {
    const pole = H.pole as number[], sd = H.serviceDrop as number[];
    const tubes: THREE.BufferGeometry[] = [];
    const a = 6;
    const seg = qn(28);
    for (const dz of [-0.5, 0, 0.5]) {
      const xa = pole[0], ya = 6.85, xb = sd[0] - 0.06, yb = sd[1];
      const L = xb - xa, dy = yb - ya;
      const x0 = (xa + xb) / 2 - a * Math.asinh(dy / (2 * a * Math.sinh(L / (2 * a))));
      const c = ya - a * Math.cosh((xa - x0) / a);
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= seg; i++) {
        const x = xa + (L * i) / seg;
        const k = i / seg;
        pts.push(new THREE.Vector3(x, a * Math.cosh((x - x0) / a) + c, pole[2] + dz * (1 - k) * 0.9 + (sd[2] - pole[2]) * k + dz * 0.12 * k));
      }
      tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg * 2, 0.035, 5, false));
    }
    const merged = mergeGeometries(tubes)!;
    tubes.forEach((t) => t.dispose());
    add("cables", merged);
  }

  // árboles low-poly: troncos y copas de icosaedros con jitter por hash
  {
    const parts: THREE.BufferGeometry[] = [];
    const greens = ["#1f4a2a", "#2a5a30", "#18391f", "#2f5f2c"];
    const trees: [number, number, number][] = [[7.5, -4.6, 1], [-10.2, -4.8, 2], [9.2, 1.8, 3]];
    const blobs = qn(3);
    for (const [tx, tz, seed] of trees) {
      parts.push(paint(new THREE.CylinderGeometry(0.1, 0.16, 1.5, 6).translate(tx, 0.75, tz), "#4a3322").toNonIndexed());
      for (let b = 0; b < blobs; b++) {
        const r = [1.0, 0.7, 0.7, 0.55, 0.5][b % 5];
        const off: V3 = [[0, 1.9, 0], [0.55, 1.5, 0.3], [-0.45, 2.5, -0.25], [0.2, 2.9, 0.4], [-0.6, 1.4, 0.5]][b % 5] as V3;
        const ico = new THREE.IcosahedronGeometry(r, eco ? 0 : 1);
        const pos = ico.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          const j = 1 + 0.28 * (hash(Math.round(x * 20) * 1.3 + Math.round(y * 20) * 2.7 + Math.round(z * 20) * 3.9 + seed * 9 + b * 5) - 0.5);
          pos.setXYZ(i, x * j + tx + off[0], y * j + off[1], z * j + tz + off[2]);
        }
        const col = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i += 3) {
          const cc = new THREE.Color(greens[Math.floor(hash(seed * 7 + b * 3 + i * 0.37) * greens.length)]);
          for (let k = 0; k < 3; k++) { col[(i + k) * 3] = cc.r; col[(i + k) * 3 + 1] = cc.g; col[(i + k) * 3 + 2] = cc.b; }
        }
        ico.setAttribute("color", new THREE.BufferAttribute(col, 3));
        parts.push(ico);
      }
    }
    const merged = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    add("trees", merged);
  }

  // sótano: muros, piso pulido, losa de techo con hueco, rieles, plataforma, tubos
  {
    const cm = new Mesher();
    const wallC = "#75777b", floorC = "#8a8c90", slabC = "#808286";
    const y0 = H.basement.floorY, y1 = H.basement.ceilY;
    cm.box(bx0, bx1, y0 - 0.2, y0, -2.8, cz, floorC, ["px", "nx", "py", "pz", "nz"], 0.03);
    cm.box(bx0, -2.6, y0, y1, -2.8, cz, wallC, ALL, 0.03);
    cm.box(2.6, bx1, y0, y1, -2.8, cz, wallC, ALL, 0.03);
    cm.box(-2.6, 2.6, y0, y1, -2.8, -2.6, wallC, ALL, 0.03);
    const sl = (xa: number, xb: number, za: number, zb: number) => cm.box(xa, xb, y1, -0.06, za, zb, slabC, ALL, 0.03);
    sl(bx0, px0, -2.8, cz);
    sl(px0, bx1, pz1, cz);
    sl(px1, bx1, -2.8, pz1);
    sl(px0, px1, -2.8, pz0);
    add("conc", cm.geo());
    const rails = new Mesher();
    for (const rx of [px0, px1 - 0.08]) for (const rz of [pz0, pz1 - 0.08]) rails.box(rx, rx + 0.08, y0, 0, rz, rz + 0.08, "#ffffff", ALL, 0);
    add("rails", rails.geo());
    // plataforma: losa 0.25 con borde de franjas, local a su cara superior (y=0 arriba)
    const pl = new Mesher(), ps = new Mesher();
    const ax0 = px0 + 0.1, ax1 = px1 - 0.1, az0 = pz0 + 0.1, az1 = pz1 - 0.1;
    pl.box(ax0, ax1, -0.25, 0, az0, az1, "#ffffff", ALL, 0);
    const bw = 0.12;
    ps.box(ax0, ax1, 0, 0.004, az0, az0 + bw, "#fff", ["py"], 0);
    ps.box(ax0, ax1, 0, 0.004, az1 - bw, az1, "#fff", ["py"], 0);
    ps.box(ax0, ax0 + bw, 0, 0.004, az0 + bw, az1 - bw, "#fff", ["py"], 0);
    ps.box(ax1 - bw, ax1, 0, 0.004, az0 + bw, az1 - bw, "#fff", ["py"], 0);
    add("podBody", pl.geo());
    add("podStripe", ps.geo());
    const tb = new Mesher();
    for (const zz of [-1.6, 0.5]) tb.box(-0.6, 0.6, -0.33, -0.25, zz - 0.04, zz + 0.04, "#ffffff", ALL, 0);
    for (const zz of [-1.6, 0.5]) tb.box(1.3, 2.3, -0.33, -0.25, zz - 0.04, zz + 0.04, "#ffffff", ALL, 0);
    add("tubes", tb.geo());
  }

  // casa: paredes con huecos de ventana
  const paneS: Record<string, Mesher> = { room: new Mesher(), liv: new Mesher(), sky: new Mesher() };
  const paneZ: Record<string, Mesher> = { room: new Mesher(), liv: new Mesher() };
  const paneX: Record<string, Mesher> = { liv: new Mesher() };
  const paneR: Record<string, Mesher> = {};
  const wallBox = (mm: Mesher, panes: Record<string, Mesher>, axis: "x" | "z", u0: number, u1: number, c0: number, c1: number, ya: number, yb: number, wins: Win[], hex: string) => {
    const bx = (a: number, b: number, y0: number, y1: number) => (axis === "x" ? mm.box(a, b, y0, y1, c0, c1, hex) : mm.box(c0, c1, y0, y1, a, b, hex));
    let cur = u0;
    const frame = "#46372a";
    for (const w of [...wins].sort((p, r) => p.a - r.a)) {
      if (w.a > cur) bx(cur, w.a, ya, yb);
      if (w.y0 > ya) bx(w.a, w.b, ya, w.y0);
      if (w.y1 < yb) bx(w.a, w.b, w.y1, yb);
      cur = w.b;
      if (w.room === "door") continue;
      const cm = (c0 + c1) / 2;
      const pm = panes[w.room];
      if (axis === "x") pm.box(w.a, w.b, w.y0, w.y1, cm - 0.015, cm + 0.015, "#ffffff", ALL, 0);
      else pm.box(cm - 0.015, cm + 0.015, w.y0, w.y1, w.a, w.b, "#ffffff", ALL, 0);
      const fb = (a: number, b: number, y0: number, y1: number) => (axis === "x" ? mm.box(a, b, y0, y1, c0 - 0.012, c1 + 0.012, frame, ALL, 0) : mm.box(c0 - 0.012, c1 + 0.012, y0, y1, a, b, frame, ALL, 0));
      const t = 0.05, mu = (w.a + w.b) / 2, mv = (w.y0 + w.y1) / 2;
      fb(w.a, w.a + t, w.y0, w.y1); fb(w.b - t, w.b, w.y0, w.y1);
      fb(w.a, w.b, w.y0, w.y0 + t); fb(w.a, w.b, w.y1 - t, w.y1);
      fb(mu - t / 2, mu + t / 2, w.y0, w.y1); fb(w.a, w.b, mv - t / 2, mv + t / 2);
    }
    if (cur < u1) bx(cur, u1, ya, yb);
  };
  const cream = "#d6cab4";
  {
    const ws = new Mesher();
    wallBox(ws, paneS, "x", -2.8, 8.8, -2.8, -2.6, 0, 2.8, [
      { a: 0.3, b: 2.0, y0: 1.2, y1: 2.3, room: "sky" },
      { a: 7.2, b: 8.4, y0: 1.15, y1: 2.2, room: "liv" },
    ], cream);
    wallBox(ws, paneS, "z", -2.6, 2.4, -2.8, -2.6, 0, 2.8, [{ a: 0.4, b: 1.7, y0: 1.0, y1: 2.2, room: "room" }], cream);
    wallBox(ws, paneS, "x", -2.6, 8.6, 2.2, 2.4, 0, STOP, [], cream);
    wallBox(ws, paneS, "z", -2.6, 2.4, 8.6, 8.8, 0, STOP, [], cream);
    wallBox(ws, paneS, "z", -2.6, 2.2, 2.6, 2.8, 0, STOP, [], cream);
    // zócalos del cuarto
    ws.box(-2.6, px0, 0.01, 0.12, -2.6, -2.57, "#2d2118");
    ws.box(px1, 2.6, 0.01, 0.12, -2.6, -2.57, "#2d2118");
    ws.box(-2.6, -2.57, 0.01, 0.12, -2.6, 2.2, "#2d2118");
    add("wallS", ws.geo());
    const wz = new Mesher(), wx = new Mesher(), wr = new Mesher();
    const hgt = H.shell.wallH - STOP;
    wallBox(wz, paneZ, "x", -2.6, 8.6, 2.2, 2.4, 0, hgt, [
      { a: -1.6, b: 0.2, y0: 0.65, y1: 1.85, room: "room" },
      { a: 4.4, b: 6.4, y0: 0.65, y1: 1.85, room: "liv" },
    ], cream);
    wallBox(wx, paneX, "z", -2.6, 2.4, 8.6, 8.8, 0, hgt, [{ a: -1.0, b: 0.8, y0: 0.65, y1: 1.85, room: "liv" }], cream);
    wallBox(wr, paneR, "z", -2.6, 2.2, 2.6, 2.8, 0, hgt, [{ a: 0.9, b: 1.9, y0: 0, y1: 1.75, room: "door" }], cream);
    add("wallZ", wz.geo()); add("wallX", wx.geo()); add("wallR", wr.geo());
    add("paneRoomS", paneS.room.geo()); add("paneLivS", paneS.liv.geo()); add("paneSky", paneS.sky.geo());
    add("paneRoomZ", paneZ.room.geo()); add("paneLivZ", paneZ.liv.geo()); add("paneLivX", paneX.liv.geo());
    add("cap", keep(new THREE.BoxGeometry(1, 1, 1)));
  }

  // pisos de madera (4 cajas alrededor del hueco del pod)
  {
    const fl = new Mesher();
    const wc = "#ffffff", t0 = -0.06, t1 = 0.01;
    fl.box(-2.6, px0, t0, t1, -2.6, 2.4, wc, ALL, 0.04);
    fl.box(px0, px1, t0, t1, pz1, 2.4, wc, ALL, 0.04);
    fl.box(px1, 8.6, t0, t1, -2.6, 2.4, "#e8d6c0", ALL, 0.04);
    fl.box(px0, px1, t0, t1, -2.6, -2.6 + 0.0001, wc, ["pz"], 0);
    add("floor", fl.geo());
    const fs = new Mesher();
    fs.box(px0 - 0.1, px0, t1, t1 + 0.004, pz0, pz1 + 0.1, "#fff", ["py"], 0);
    fs.box(px1, px1 + 0.1, t1, t1 + 0.004, pz0, pz1 + 0.1, "#fff", ["py"], 0);
    fs.box(px0, px1, t1, t1 + 0.004, pz1, pz1 + 0.1, "#fff", ["py"], 0);
    add("holeStripe", fs.geo());
  }

  // techo a dos aguas + gables
  {
    const rf = new Mesher();
    const zc = (H.shell.z[0] + H.shell.z[1]) / 2, half = (H.shell.z[1] - H.shell.z[0]) / 2 + H.shell.eave;
    const wy = H.shell.wallH, ry = H.shell.ridgeY;
    const ye = wy - (H.shell.eave * (ry - wy)) / (half - H.shell.eave);
    const xa = H.shell.x[0] - H.shell.eave, xb = H.shell.x[1] + H.shell.eave, th = 0.14;
    for (const sgn of [1, -1]) {
      const a = [zc + sgn * half, ye], b = [zc, ry];
      const dz = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dz, dy);
      const nz = (sgn * dy) / L, ny = Math.abs(dz) / L;
      const A: [number, number] = [a[0], a[1]], B: [number, number] = [b[0], b[1]];
      const C: [number, number] = [B[0] - nz * th, B[1] - ny * th], D: [number, number] = [A[0] - nz * th, A[1] - ny * th];
      const P = (x: number, p: [number, number]): V3 => [x, p[1], p[0]];
      const cen: V3 = [(xa + xb) / 2, (A[1] + C[1]) / 2, (A[0] + C[0]) / 2];
      const faces: V3[][] = [
        [P(xa, A), P(xa, B), P(xb, B), P(xb, A)],
        [P(xa, D), P(xb, D), P(xb, C), P(xa, C)],
        [P(xa, A), P(xb, A), P(xb, D), P(xa, D)],
        [P(xa, B), P(xa, C), P(xb, C), P(xb, B)],
        [P(xa, A), P(xa, D), P(xa, C), P(xa, B)],
        [P(xb, A), P(xb, B), P(xb, C), P(xb, D)],
      ];
      for (const f of faces) {
        const fc: V3 = [(f[0][0] + f[2][0]) / 2, (f[0][1] + f[2][1]) / 2, (f[0][2] + f[2][2]) / 2];
        rf.poly(f, "#3b3f4a", [fc[0] - cen[0], fc[1] - cen[1], fc[2] - cen[2]]);
      }
    }
    for (const [x, dir] of [[H.shell.x[0], -1], [H.shell.x[1], 1]] as [number, number][]) {
      rf.poly([[x, wy - 0.02, H.shell.z[0]], [x, wy - 0.02, H.shell.z[1]], [x, ry - 0.1, zc]], cream, [dir, 0, 0]);
    }
    add("roof", rf.geo());
  }

  // muebles y detalles interiores
  {
    const f = new Mesher();
    // cuarto gamer: alfombra, estantería, lámpara de pie
    f.box(-2.4, -0.5, 0.01, 0.03, -0.3, 1.8, "#7a2f3a", ALL, 0.04);
    f.box(-2.58, -2.3, 0.01, 2.0, -2.2, -2.17, "#5a4030");
    f.box(-2.58, -2.3, 0.01, 2.0, -0.73, -0.7, "#5a4030");
    f.box(-2.6, -2.58, 0.01, 2.0, -2.2, -0.7, "#3b2a1e");
    const books = ["#a33a3a", "#3a5fa3", "#c9a23a", "#3f8a5a", "#7a3f8a", "#d8d2c0"];
    const nb = qn(9);
    for (let lv = 0; lv < 5; lv++) {
      const sy = 0.01 + lv * 0.47;
      f.box(-2.58, -2.3, sy, sy + 0.03, -2.2, -0.7, "#5a4030");
      let z = -2.16;
      for (let i = 0; i < nb && z < -0.78; i++) {
        const w = 0.04 + 0.04 * hash(lv * 31 + i * 1.7), h = 0.2 + 0.16 * hash(lv * 17 + i * 3.1 + 2);
        f.box(-2.55, -2.35, sy + 0.03, sy + 0.03 + h, z, z + w, books[Math.floor(hash(lv * 5 + i * 2.3 + 9) * 6)], ALL, 0.1);
        z += w + 0.008;
      }
    }
    f.box(-2.45, -2.15, 0.01, 0.05, 1.65, 1.95, "#2a2a2e");
    f.box(-2.32, -2.28, 0.05, 1.42, 1.78, 1.82, "#2a2a2e");
    // sala: alfombra, sofá, mueble de TV, mesada de cocina
    f.box(4.4, 7.2, 0.01, 0.03, -1.0, 1.9, "#3d5a52", ALL, 0.04);
    f.box(5.0, 6.6, 0.01, 0.4, 0.45, 1.3, "#5b4a6e");
    f.box(5.0, 6.6, 0.01, 0.85, 1.3, 1.5, "#5b4a6e");
    f.box(4.8, 5.0, 0.01, 0.6, 0.45, 1.5, "#4a3b5c");
    f.box(6.6, 6.8, 0.01, 0.6, 0.45, 1.5, "#4a3b5c");
    f.box(5.05, 6.55, 0.4, 0.5, 0.5, 1.3, "#6a5880");
    f.box(5.0, 6.6, 0.01, 0.5, -2.55, -2.05, "#6b4a2e");
    f.box(5.2, 6.4, 0.5, 0.55, -2.48, -2.3, "#222428");
    f.box(5.15, 6.45, 0.55, 1.4, -2.42, -2.36, "#16181c");
    f.box(7.0, 8.5, 0.01, 0.88, -2.6, -1.95, "#8a8c93");
    f.box(6.98, 8.52, 0.88, 0.92, -2.62, -1.93, "#d9d9d9");
    f.box(7.0, 8.5, 0.92, 0.94, -2.6, -2.5, "#d9d9d9");
    f.box(5.7 - 0.005, 5.7 + 0.005, 2.55, 2.8, -0.005, 0.005, "#111111");
    // enchufe en la pared del fondo del cuarto
    f.box(H.outlet[0] - 0.04, H.outlet[0] + 0.04, H.outlet[1] - 0.06, H.outlet[1] + 0.06, -2.6, -2.575, "#e8e4da", ALL, 0);
    add("furn", f.geo());
    const lr = new Mesher();
    lr.box(-2.3 - 0.16, -2.3 + 0.16, 1.46, 1.74, 1.8 - 0.16, 1.8 + 0.16, "#ffffff", ALL, 0);
    add("lampRoom", lr.geo());
    const ll = new Mesher();
    ll.box(5.7 - 0.22, 5.7 + 0.22, 2.3, 2.5, -0.22, 0.22, "#ffffff", ALL, 0);
    add("lampLiv", ll.geo());
    const tv = new Mesher();
    tv.box(5.2, 6.4, 0.6, 1.35, -2.358, -2.352, "#ffffff", ["pz"], 0);
    add("tv", tv.geo());
  }

  // tablero eléctrico (coordenadas locales al centro del panel); una columna x fila es el interruptor del cuarto
  {
    const pm = new Mesher(), gl = new Mesher(), lv = new Mesher();
    pm.box(-0.18, 0.18, -0.26, 0.26, -0.04, -0.025, "#2b2d31", ALL, 0);
    pm.box(-0.18, -0.16, -0.26, 0.26, -0.04, 0.05, "#8a8e94", ALL, 0);
    pm.box(0.16, 0.18, -0.26, 0.26, -0.04, 0.05, "#8a8e94", ALL, 0);
    pm.box(-0.16, 0.16, 0.24, 0.26, -0.04, 0.05, "#8a8e94", ALL, 0);
    pm.box(-0.16, 0.16, -0.26, -0.24, -0.04, 0.05, "#8a8e94", ALL, 0);
    for (const cx of [-0.08, 0.08]) {
      for (let i = 0; i < 6; i++) {
        const by = 0.18 - 0.08 * i;
        if (cx < 0 && i === 1) {
          gl.box(cx - 0.025, cx + 0.025, by - 0.03, by + 0.03, -0.025, 0.02, "#ffffff", ALL, 0);
          gl.box(cx - 0.036, cx - 0.028, by, 0.245, 0.0, 0.012, "#ffffff", ALL, 0);
          continue;
        }
        pm.box(cx - 0.025, cx + 0.025, by - 0.03, by + 0.03, -0.025, 0.02, "#3a3d44", ALL, 0);
        pm.box(cx - 0.008, cx + 0.008, by - 0.004, by + 0.04, 0.02, 0.04, "#e6e8ea", ALL, 0);
      }
    }
    add("panel", pm.geo());
    add("panelGlow", gl.geo());
    add("lever", keep(new THREE.BoxGeometry(0.016, 0.044, 0.02).translate(0, 0.018, 0)));
    add("indicator", keep(new THREE.BoxGeometry(0.024, 0.024, 0.008)));
    add("door", keep(new THREE.BoxGeometry(0.36, 0.52, 0.015).translate(0.18, 0, 0)));
    void lv;
  }

  return { m, matList, g, dispose, eco };
};

// ───────────────────────── Componente ─────────────────────────

export const HouseCutaway3D: React.FC<HouseCutaway3DProps> = ({
  position = [0, 0, 0],
  cutFront = 0,
  cutRoomWall = 0,
  cutSide = 1,
  roof = 1,
  shell = 1,
  ground = 1,
  basement = 0,
  lift = 0,
  lights = 1,
  lampLevels,
  streetLights = 1,
  panelGlow = 0,
  trip = 0,
  t = 0,
}) => {
  const A = useMemo(() => buildAssets(), []);
  useEffect(() => () => A.dispose.forEach((d) => d.dispose()), [A]);
  const { m, g } = A;
  const H = HOUSE;

  const lr = lights * (lampLevels?.room ?? 1);
  const ll = lights * (lampLevels?.living ?? 1);
  const lb = lights * (lampLevels?.basement ?? 1);
  const fs = c01(shell), fg = c01(ground), fb = 1 - c01(basement);
  const cF = c01(cutFront), cR = c01(cutRoomWall), cS = c01(cutSide);
  const rf = c01(roof);
  const tr = c01(trip);

  // opacidades (en el cuerpo del render: salen en el mismo frame)
  for (const e of A.matList) {
    const o = e.kind === "shell" ? fs : e.kind === "roof" ? fs * rf : e.kind === "block" ? fg * fb : fg;
    setOp(e.mat, o);
  }
  m.glassRoom.emissiveIntensity = 2.4 * lr;
  m.glassLiv.emissiveIntensity = 2.4 * ll;
  m.lampRoom.emissiveIntensity = 2.6 * lr;
  m.lampLiv.emissiveIntensity = 2.6 * ll;
  m.tube.emissiveIntensity = 2.6 * lb;
  m.head.emissiveIntensity = 3 * streetLights;
  const flick = A.eco ? 1 : 0.75 + 0.25 * hash(Math.floor(t * 14) * 1.37) + 0.1 * Math.sin(t * 5.3);
  m.tv.emissiveIntensity = 2.2 * flick * ll;
  m.glow.emissiveIntensity = 3 * c01(panelGlow);
  m.red.emissiveIntensity = 4 * tr;

  const gy = -6 * (1 - fg);
  const capY = (c: number) => STOP + (H.shell.wallH - STOP) * c + 0.015;
  const pc = H.panel.center as number[];
  const podY = -H.pod.drop * c01(lift);
  const sl = H.streetLamps as number[][];
  const lampPos = (p: number[]): V3 => [p[0], p[1], p[2]];

  return (
    <group position={position}>
      {/* luces siempre montadas: solo cambia la intensidad */}
      <pointLight position={lampPos(H.lamps.room)} color="#ffb46b" intensity={1.6 * lr * fs} distance={7} decay={2} />
      <pointLight position={lampPos(H.lamps.living)} color="#ffb46b" intensity={1.6 * ll * fs} distance={7} decay={2} />
      <pointLight position={[H.lamps.basement[0], H.lamps.basement[1] + gy, H.lamps.basement[2]]} color="#ffb46b" intensity={1.6 * lb * fg} distance={7} decay={2} />
      <pointLight position={[sl[0][0] - 0.65, 4.0 + gy, sl[0][2]]} color="#ffcf8a" intensity={4 * streetLights * fg} distance={12} decay={2} />
      <pointLight position={[sl[1][0] - 0.65, 4.0 + gy, sl[1][2]]} color="#ffcf8a" intensity={4 * streetLights * fg} distance={12} decay={2} />

      {/* casa sobre el suelo */}
      <group scale={[1, Math.max(fs, 1e-4), 1]} visible={fs > 0.002}>
        <mesh geometry={g.wallS} material={m.wall} />
        <mesh geometry={g.paneRoomS} material={m.glassRoom} />
        <mesh geometry={g.paneLivS} material={m.glassLiv} />
        <mesh geometry={g.paneSky} material={m.sky} />
        <mesh geometry={g.floor} material={m.wood} />
        <mesh geometry={g.holeStripe} material={m.stripeS} />
        <mesh geometry={g.furn} material={m.furn} />
        <mesh geometry={g.lampRoom} material={m.lampRoom} />
        <mesh geometry={g.lampLiv} material={m.lampLiv} />
        <mesh geometry={g.tv} material={m.tv} />

        <group position={[0, STOP, 0]} scale={[1, Math.max(cF, 1e-4), 1]} visible={cF > 0.002}>
          <mesh geometry={g.wallZ} material={m.wall} />
          <mesh geometry={g.paneRoomZ} material={m.glassRoom} />
          <mesh geometry={g.paneLivZ} material={m.glassLiv} />
        </group>
        <group position={[0, STOP, 0]} scale={[1, Math.max(cS, 1e-4), 1]} visible={cS > 0.002}>
          <mesh geometry={g.wallX} material={m.wall} />
          <mesh geometry={g.paneLivX} material={m.glassLiv} />
        </group>
        <group position={[0, STOP, 0]} scale={[1, Math.max(cR, 1e-4), 1]} visible={cR > 0.002}>
          <mesh geometry={g.wallR} material={m.wall} />
        </group>
        <mesh geometry={g.cap} material={m.cap} position={[3, capY(cF) - 0.015, 2.3]} scale={[11.2, 0.03, 0.2]} />
        <mesh geometry={g.cap} material={m.cap} position={[8.7, capY(cS) - 0.015, -0.1]} scale={[0.2, 0.03, 5.0]} />
        <mesh geometry={g.cap} material={m.cap} position={[2.7, capY(cR) - 0.015, -0.2]} scale={[0.2, 0.03, 4.8]} />

        {/* tablero eléctrico */}
        <group position={[pc[0], pc[1], pc[2]]}>
          <mesh geometry={g.panel} material={m.panel} />
          <mesh geometry={g.panelGlow} material={m.glow} />
          <group position={[-0.08, 0.1, 0.03]} rotation={[0, 0, Math.PI * tr]}>
            <mesh geometry={g.lever} material={m.lever} />
          </group>
          <mesh geometry={g.indicator} material={m.red} position={[-0.08 + 0.0135, 0.1 - 0.018, 0.024]} />
          <group position={[-0.18, 0, 0.05]} rotation={[0, -2.0, 0]}>
            <mesh geometry={g.door} material={m.door} />
          </group>
        </group>

        {/* techo */}
        <group position={[0, (1 - rf) * 3, 0]} visible={rf > 0.002}>
          <mesh geometry={g.roof} material={m.roof} />
        </group>
      </group>

      {/* mundo: terreno, sótano, calle, poste */}
      <group position={[0, gy, 0]} visible={fg > 0.002}>
        <mesh geometry={g.terrSide} material={m.layer} />
        <mesh geometry={g.terrTop} material={m.grass} />
        <group position={[0, 0, 2 * c01(basement)]} visible={fg * fb > 0.002}>
          <mesh geometry={g.blkSide} material={m.layerB} />
          <mesh geometry={g.blkTop} material={m.grassB} />
          <mesh geometry={g.propsB} material={m.propsB} />
        </group>
        <mesh geometry={g.props} material={m.props} />
        <mesh geometry={g.heads} material={m.head} />
        <mesh geometry={g.trees} material={m.trees} />
        <mesh geometry={g.cables} material={m.cable} />
        <mesh geometry={g.conc} material={m.conc} />
        <mesh geometry={g.rails} material={m.stripeG} />
        <mesh geometry={g.tubes} material={m.tube} />
        <group position={[0, podY, 0]}>
          <mesh geometry={g.podBody} material={m.steel} />
          <mesh geometry={g.podStripe} material={m.stripeG} />
        </group>
      </group>
    </group>
  );
};
