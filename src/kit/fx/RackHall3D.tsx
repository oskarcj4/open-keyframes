import React, { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { hash } from "../anim";
import { getQuality } from "../quality";

/**
 * Datacenter de 1 000 racks con GPU instancing (11 draw calls): racks, paneles de LEDs, contencion,
 * bandejas, luces de techo, enfriadores, piso, muros, cerchas y campus, cada uno UNA InstancedMesh.
 * Todo es funcion cerrada de las props (reveal, lights, t...): las matrices y los colores por
 * instancia se reescriben en useLayoutEffect en cada render (nada de estado entre frames), asi
 * Remotion puede dibujar frames sueltos y en desorden. El rack semilla (hall.seed) NO se dibuja
 * aqui: lo pone la escena en `origin`. Los LEDs usan MeshBasicMaterial + instanceColor
 * (toneMapped false, valores > 1) para que el bloom los haga brillar desde lejos.
 */

type V3 = [number, number, number];

export const HALL = {
  rows: 20,
  perRow: 50,
  rack: [0.6, 2.0, 1.07],
  pitchX: 0.6,
  hotAisle: 1.0,
  coldAisle: 1.2,
  crossAisleAfter: 25,
  crossAisle: 2.0,
  seed: { row: 10, col: 24 },
};

const PAIR_PITCH = 2 * HALL.rack[2] + HALL.hotAisle + HALL.coldAisle; // 4.34
const A_OFFSET = HALL.rack[2] + HALL.hotAisle; // 2.07 (fila A detras de la B)
const colX = (c: number) => c * HALL.pitchX + (c >= HALL.crossAisleAfter ? HALL.crossAisle : 0);

/** Centro de la base del rack en mundo, relativo a `origin` y al rack semilla. */
export const hallRackPosition = (row: number, col: number, origin: V3): { pos: V3; facing: 1 | -1 } => {
  const p = Math.floor(row / 2);
  const pSeed = Math.floor(HALL.seed.row / 2);
  const zB = -(p - pSeed) * PAIR_PITCH;
  const isB = row % 2 === 0;
  const z = isB ? zB : zB - A_OFFSET;
  const x = colX(col) - colX(HALL.seed.col);
  return { pos: [x + origin[0] + 0, origin[1] + 0, z + origin[2] + 0], facing: isB ? 1 : -1 };
};

export type RackHall3DProps = {
  origin: V3;
  reveal: number; // m: radio de la onda de aparicion desde origin
  revealWidth?: number;
  lights?: number; // 0..1 luces de techo y LEDs (barrido por filas)
  t: number; // segundos
  aisles?: number; // 0..1 techos y puertas de contencion
  building?: number; // 0..1 muros y cerchas
  campus?: number; // 0..1 exterior
  ledPalette?: string[];
};

// ───────────────────────── Geometria de la sala (coordenadas locales: semilla = 0,0,0) ─────────────────────────

const RW = HALL.rack[0];
const RH = HALL.rack[1];
const RD = HALL.rack[2];
const pSeed = Math.floor(HALL.seed.row / 2);
const zBof = (p: number) => -(p - pSeed) * PAIR_PITCH;
const xOf = (c: number) => colX(c) - colX(HALL.seed.col);
const GX0 = xOf(0) - RW / 2;
const GX1 = xOf(HALL.perRow - 1) + RW / 2;
const GZ1 = zBof(0) + RD / 2;
const GZ0 = zBof(HALL.rows / 2 - 1) - A_OFFSET - RD / 2;
const PAIRS = HALL.rows / 2;
const WALL_M = 4;
const WALL_T = 0.4;
const WALL_H = 6;
// mitades de fila (antes y despues del pasillo cruzado): [x0, x1]
const HALVES: Array<[number, number]> = [
  [GX0, xOf(HALL.crossAisleAfter - 1) + RW / 2],
  [xOf(HALL.crossAisleAfter) - RW / 2, GX1],
];

const easeS = (s: number) => (s <= 0 ? 0 : 1 - Math.pow(1 - s, 3) + 0.18 * Math.sin(Math.PI * s) * (1 - s));
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const wave = (d: number, reveal: number, w: number) => easeS(clamp01((reveal - d) / w));

// ───────────────────────── Reutilizables de modulo ─────────────────────────

const M4 = new THREE.Matrix4();
const P3 = new THREE.Vector3();
const S3 = new THREE.Vector3();
const Q = new THREE.Quaternion();
const QY = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const Q0 = new THREE.Quaternion();
const COL = new THREE.Color();

/** Caja unitaria con la base en y=0 y centrada en xz. */
const unitBox = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

const setM = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, flip = false) => {
  P3.set(x, y, z);
  S3.set(sx, sy, sz);
  M4.compose(P3, flip ? QY : Q0, S3);
  m.setMatrixAt(i, M4);
};

const mkInst = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, colored: boolean) => {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
  m.count = n;
  m.frustumCulled = false;
  if (colored) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3);
  return m;
};

const setC = (m: THREE.InstancedMesh, i: number, r: number, g: number, b: number) => {
  const a = m.instanceColor!.array as Float32Array;
  a[i * 3] = r;
  a[i * 3 + 1] = g;
  a[i * 3 + 2] = b;
};

// ───────────────────────── Texturas procedurales (una vez) ─────────────────────────

const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Atlas de LEDs: 8 servidores apilados, cada uno con una ranura de luz y 2x3 puntos. */
const makeLedAtlas = (W: number, H: number) => {
  const data = new Uint8Array(W * H * 4);
  const cellW = RW * 0.9;
  const cellH = (RH * 0.9) / 8;
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    const k = Math.min(7, Math.floor(v * 8));
    const lv = v * 8 - k;
    for (let x = 0; x < W; x++) {
      const lu = (x + 0.5) / W;
      let val = 0.05 + 0.02 * (k % 2);
      if (lv < 0.05 || lv > 0.95) val = 0.0;
      // ranura de luz
      const slitEnd = 0.4 + 0.15 * hash(k * 3.1);
      const inSlit = smooth(0.06, 0.08, lu) * (1 - smooth(slitEnd, slitEnd + 0.03, lu)) * smooth(0.38, 0.42, lv) * (1 - smooth(0.58, 0.62, lv));
      val = Math.max(val, 0.5 * inSlit);
      // puntos 2 x 3
      for (let a = 0; a < 2; a++) {
        for (let b = 0; b < 3; b++) {
          const du = ((lu - (0.68 + 0.2 * a)) * cellW) / 0.024;
          const dv = ((lv - (0.25 + 0.25 * b)) * cellH) / 0.024;
          const d = Math.sqrt(du * du + dv * dv);
          const on = hash(k * 11 + a * 3 + b + 0.5) > 0.25 ? 1 : 0.12;
          val = Math.max(val, on * clamp01((1 - d) * 2.5));
        }
      }
      const o = (y * W + x) * 4;
      const g = Math.round(clamp01(val) * 255);
      data[o] = data[o + 1] = data[o + 2] = g;
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
};

// Extension del piso: grilla + margen
const FL_M = 5;
const TILE = 0.6;
const FX0 = GX0 - FL_M;
const FZ1 = GZ1 + FL_M;
const FNX = Math.ceil((GX1 + FL_M - FX0) / TILE);
const FNZ = Math.ceil((FZ1 - (GZ0 - FL_M)) / TILE);
const FW = FNX * TILE;
const FD = FNZ * TILE;
const FX1 = FX0 + FW;
const FZ0 = FZ1 - FD;

/** Baldosas de 0.6 m: juntas finas; perforadas, mas claras y azuladas, en los pasillos frios. */
const makeFloorTexture = (px: number) => {
  const W = FNX * px;
  const H = FNZ * px;
  const data = new Uint8Array(W * H * 4);
  const coldZ: number[] = [];
  for (let p = 0; p <= PAIRS; p++) coldZ.push(zBof(p) + RD / 2 + HALL.coldAisle / 2);
  for (let ty = 0; ty < FNZ; ty++) {
    const zc = FZ1 - (ty + 0.5) * TILE;
    for (let tx = 0; tx < FNX; tx++) {
      const xc = FX0 + (tx + 0.5) * TILE;
      const inX = xc > GX0 && xc < GX1;
      const cold = inX && coldZ.some((z) => Math.abs(zc - z) < HALL.coldAisle / 2 + 0.01);
      const hot = inX && !cold && zc < GZ1 && zc > GZ0;
      const jit = 1 + 0.04 * (hash(tx * 131 + ty * 17) - 0.5);
      let r = 0.94;
      let g = 0.95;
      let b = 0.97;
      if (cold) [r, g, b] = [0.84, 0.92, 1.0];
      else if (hot) [r, g, b] = [0.88, 0.89, 0.91];
      for (let j = 0; j < px; j++) {
        for (let i = 0; i < px; i++) {
          let m = jit;
          if (i === 0 || j === 0) m *= 0.55; // junta
          else if (cold) {
            // perforacion 3x3
            const fi = ((i + 0.5) / px) * 3 - Math.floor(((i + 0.5) / px) * 3);
            const fj = ((j + 0.5) / px) * 3 - Math.floor(((j + 0.5) / px) * 3);
            if (Math.hypot(fi - 0.5, fj - 0.5) < 0.2 && px >= 8) m *= 0.62;
          }
          const o = ((ty * px + j) * W + tx * px + i) * 4;
          data[o] = Math.round(clamp01(r * m) * 255);
          data[o + 1] = Math.round(clamp01(g * m) * 255);
          data[o + 2] = Math.round(clamp01(b * m) * 255);
          data[o + 3] = 255;
        }
      }
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
};

// ───────────────────────── Campus (layout estatico) ─────────────────────────

const WX0 = GX0 - WALL_M - WALL_T;
const WX1 = GX1 + WALL_M + WALL_T;
const WZ0 = GZ0 - WALL_M - WALL_T;
const WZ1 = GZ1 + WALL_M + WALL_T;

type Box = { x: number; z: number; y: number; sx: number; sy: number; sz: number; c: string };
const campusBoxes = (): Box[] => {
  const out: Box[] = [];
  // generadores detras (-z)
  const gz = WZ0 - 9;
  for (let i = 0; i < 16; i++) out.push({ x: WX0 + ((i + 0.5) * (WX1 - WX0)) / 16, z: gz, y: 0, sx: 2.6, sy: 2.6, sz: 2.2, c: "#7d858f" });
  // losa + 12 enfriadores a la derecha (+x)
  const sx0 = WX1 + 12;
  const sz0 = (WZ0 + WZ1) / 2;
  out.push({ x: sx0, z: sz0, y: 0, sx: 16, sy: 0.2, sz: 28, c: "#8a9099" });
  for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) out.push({ x: sx0 + (a - 1) * 5, z: sz0 + (b - 1.5) * 6.5, y: 0.2, sx: 3.6, sy: 2, sz: 4, c: "#e3e6ea" });
  // cerco: 4 lados, 2 rieles y postes cada ~3 m
  const fx0 = WX0 - 6;
  const fx1 = WX1 + 26;
  const fz0 = gz - 7;
  const fz1 = WZ1 + 6;
  const side = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 3));
    for (let i = 0; i <= n; i++) out.push({ x: ax + ((bx - ax) * i) / n, z: az + ((bz - az) * i) / n, y: 0, sx: 0.12, sy: 1.9, sz: 0.12, c: "#4b5058" });
    const horiz = Math.abs(bz - az) < 1e-6;
    for (const h of [0.9, 1.7]) out.push({ x: (ax + bx) / 2, z: (az + bz) / 2, y: h, sx: horiz ? len : 0.06, sy: 0.06, sz: horiz ? 0.06 : len, c: "#4b5058" });
  };
  side(fx0, fz0, fx1, fz0);
  side(fx1, fz0, fx1, fz1);
  side(fx1, fz1, fx0, fz1);
  side(fx0, fz1, fx0, fz0);
  return out;
};

// ───────────────────────── Componente ─────────────────────────

const DEFAULT_PALETTE = ["#3ad1ff", "#38e38d", "#ffb02e"];
const LED_GAIN = 2.6;

export const RackHall3D: React.FC<RackHall3DProps> = ({
  origin,
  reveal,
  revealWidth = 6,
  lights = 0,
  t,
  aisles = 0,
  building = 0,
  campus = 0,
  ledPalette = DEFAULT_PALETTE,
}) => {
  const q = getQuality();
  const eco = q.level === "eco";
  const palKey = ledPalette.join("|");

  const R = useMemo(() => {
    // layout de racks (sin la semilla)
    const rackRow: number[] = [];
    const rackX: number[] = [];
    const rackZ: number[] = [];
    const rackFlip: boolean[] = [];
    const rackD: number[] = [];
    const rackCol: number[] = [];
    const pal = ledPalette.map((c) => new THREE.Color(c));
    for (let r = 0; r < HALL.rows; r++) {
      for (let c = 0; c < HALL.perRow; c++) {
        if (r === HALL.seed.row && c === HALL.seed.col) continue;
        const { pos, facing } = hallRackPosition(r, c, [0, 0, 0]);
        const i = rackRow.length;
        rackRow.push(r);
        rackX.push(pos[0]);
        rackZ.push(pos[2]);
        rackFlip.push(facing === -1);
        rackD.push(Math.hypot(pos[0], pos[2]));
        const h = hash(i * 13 + 5);
        rackCol.push(h < 0.7 ? 0 : h < 0.95 ? 1 : 2);
      }
    }
    const n = rackRow.length;
    const baseCol = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const c = pal[rackCol[i] % pal.length];
      baseCol.set([c.r, c.g, c.b], i * 3);
    }

    const cb = campusBoxes();
    const cbN = eco ? 0 : cb.length;
    const nCampusGen = 16;

    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const texs: THREE.Texture[] = [];
    const g = <T extends THREE.BufferGeometry>(x: T) => (geos.push(x), x);
    const m = <T extends THREE.Material>(x: T) => (mats.push(x), x);

    const box = g(unitBox());
    const rackGeo = g(new THREE.BoxGeometry(RW, RH, RD).translate(0, RH / 2, 0));
    const panelGeo = g(new THREE.PlaneGeometry(RW * 0.9, RH * 0.9).translate(0, RH / 2, RD / 2 + 0.002));

    const atlas = makeLedAtlas(eco ? 64 : 128, eco ? 128 : 256);
    texs.push(atlas);
    const floorTex = makeFloorTexture(eco ? 6 : 12);
    texs.push(floorTex);

    const rackMat = m(new THREE.MeshStandardMaterial({ color: "#1a1d23", roughness: 0.55, metalness: 0.5 }));
    const ledMat = m(new THREE.MeshBasicMaterial({ map: atlas, toneMapped: false }));
    const containMat = m(
      eco
        ? new THREE.MeshStandardMaterial({ color: "#7f8a96", roughness: 0.6, metalness: 0.2 })
        : new THREE.MeshStandardMaterial({ color: "#9fd4ff", roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    const trayMat = m(new THREE.MeshStandardMaterial({ color: "#59606b", roughness: 0.5, metalness: 0.7 }));
    const barMat = m(new THREE.MeshBasicMaterial({ toneMapped: false }));
    const coolMat = m(new THREE.MeshStandardMaterial({ color: "#d5d9df", roughness: 0.5, metalness: 0.2 }));
    const wallMat = m(new THREE.MeshStandardMaterial({ color: "#aeb4bd", roughness: 0.8, metalness: 0.05 }));
    const trussMat = m(new THREE.MeshStandardMaterial({ color: "#6f7782", roughness: 0.5, metalness: 0.6 }));
    const campMat = m(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.6, metalness: 0.2 }));
    const floorMat = m(new THREE.MeshStandardMaterial({ color: "#c8ccd2", roughness: 0.35, metalness: 0.0, map: floorTex }));

    const nBars = (PAIRS + 1) * 2;
    const nTrunk = Math.ceil((WX1 - WX0) / 3) + 1;
    const meshes = {
      racks: mkInst(rackGeo, rackMat, n, false),
      leds: mkInst(panelGeo, ledMat, n, true),
      contain: mkInst(box, containMat, PAIRS * 2 + PAIRS * 4, false),
      trays: mkInst(box, trayMat, HALL.rows * 2, false),
      bars: mkInst(box, barMat, nBars, true),
      cool: mkInst(box, coolMat, eco ? 0 : 24, false),
      walls: mkInst(box, wallMat, 4, false),
      trusses: mkInst(box, trussMat, nTrunk + 3, false),
      camp: mkInst(box, campMat, cbN, true),
      chim: mkInst(g(new THREE.CylinderGeometry(0.2, 0.25, 1, 10).translate(0, 0.5, 0)), campMat, eco ? 0 : nCampusGen, true),
    };
    const floor = new THREE.Mesh(g(new THREE.PlaneGeometry(1, 1)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.frustumCulled = false;
    const chimCol = new THREE.Color("#4a4f57");
    for (let i = 0; i < meshes.chim.count; i++) setC(meshes.chim, i, chimCol.r, chimCol.g, chimCol.b);
    for (let i = 0; i < cbN; i++) {
      COL.set(cb[i].c);
      setC(meshes.camp, i, COL.r, COL.g, COL.b);
    }
    return { n, rackRow, rackX, rackZ, rackFlip, rackD, baseCol, cb, cbN, meshes, floor, floorTex, geos, mats, texs };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eco, palKey]);

  useLayoutEffect(
    () => () => {
      for (const m of Object.values(R.meshes)) m.dispose();
      R.geos.forEach((x) => x.dispose());
      R.mats.forEach((x) => x.dispose());
      R.texs.forEach((x) => x.dispose());
    },
    [R],
  );

  // Todo lo que cambia por frame se escribe aqui (layout effect, antes de que Remotion capture).
  useLayoutEffect(() => {
    const M = R.meshes;
    const W = revealWidth;
    const rowLight = (row: number) => clamp01(lights * (HALL.rows + 4) - row);

    // racks + LEDs
    for (let i = 0; i < R.n; i++) {
      const sy = wave(R.rackD[i], reveal, W);
      const s = sy > 0 ? 1 : 0;
      setM(M.racks, i, R.rackX[i], 0, R.rackZ[i], s, sy, s, R.rackFlip[i]);
      setM(M.leds, i, R.rackX[i], 0, R.rackZ[i], s, sy, s, R.rackFlip[i]);
      const blink = hash(i * 7 + Math.floor(t * 3 + hash(i) * 3)) >= 0.5 ? 1 : 0;
      const b = rowLight(R.rackRow[i]) * (0.55 + 0.45 * blink) * LED_GAIN;
      setC(M.leds, i, R.baseCol[i * 3] * b, R.baseCol[i * 3 + 1] * b, R.baseCol[i * 3 + 2] * b);
    }

    // contencion: techos (p, mitad) y puertas en los extremos
    let k = 0;
    for (let p = 0; p < PAIRS; p++) {
      const zc = zBof(p) - RD / 2 - HALL.hotAisle / 2;
      for (const [x0, x1] of HALVES) {
        const xc = (x0 + x1) / 2;
        const a = aisles * wave(Math.hypot(xc, zc), reveal, W);
        const on = a > 0 ? 1 : 0;
        setM(M.contain, k++, xc, RH, zc, (x1 - x0) * a, 0.05 * on, HALL.hotAisle, false);
        for (const xe of [x0, x1]) {
          const dx = xe === x0 ? 0.025 : -0.025;
          const ae = aisles * wave(Math.hypot(xe, zc), reveal, W);
          setM(M.contain, k++, xe + dx, 0, zc, 0.05 * (ae > 0 ? 1 : 0), RH * ae, HALL.hotAisle, false);
        }
      }
    }

    // bandejas de cable (y = 2.6) sobre cada fila
    k = 0;
    for (let r = 0; r < HALL.rows; r++) {
      const z = hallRackPosition(r, 0, [0, 0, 0]).pos[2];
      for (const [x0, x1] of HALVES) {
        const xc = (x0 + x1) / 2;
        const e = wave(Math.hypot(xc, z), reveal, W);
        setM(M.trays, k++, xc, 2.6, z, (x1 - x0) * (e > 0 ? 1 : 0), 0.08 * e, 0.4, false);
      }
    }

    // luces de techo (y = 4.5) sobre cada pasillo frio, encendidas por barrido
    k = 0;
    for (let p = 0; p <= PAIRS; p++) {
      const z = zBof(p) + RD / 2 + HALL.coldAisle / 2;
      const lr = rowLight(Math.min(2 * p, HALL.rows));
      for (const [x0, x1] of HALVES) {
        const xc = (x0 + x1) / 2;
        const e = wave(Math.hypot(xc, z), reveal, W);
        setM(M.bars, k, xc, 4.5, z, (x1 - x0 - 1) * (e > 0 ? 1 : 0), 0.08 * e, 0.3, false);
        const v = lr * 3.2;
        setC(M.bars, k, 0.05 + 0.87 * v, 0.05 + 0.92 * v, 0.05 + v);
        k++;
      }
    }

    // muros (suben desde el piso), unidades de enfriamiento y cerchas
    const b = building;
    // b = 0 escala un solo eje a 0: el shader de instancing divide la normal por 0 (NaN) y el bloom lo
    // esparce en bloques negros. Con hb también se colapsan x/z, así la instancia no tiene área.
    const hb = b > 0 ? 1 : 0;
    const sx = WX1 - WX0;
    const sz = WZ1 - WZ0;
    const cx = (WX0 + WX1) / 2;
    const cz = (WZ0 + WZ1) / 2;
    setM(M.walls, 0, cx, 0, WZ1 - WALL_T / 2, sx * hb, WALL_H * b, WALL_T * hb);
    setM(M.walls, 1, cx, 0, WZ0 + WALL_T / 2, sx * hb, WALL_H * b, WALL_T * hb);
    setM(M.walls, 2, WX0 + WALL_T / 2, 0, cz, WALL_T * hb, WALL_H * b, sz * hb);
    setM(M.walls, 3, WX1 - WALL_T / 2, 0, cz, WALL_T * hb, WALL_H * b, sz * hb);
    for (let i = 0; i < M.cool.count; i++) {
      const side = i < 12 ? 0 : 1;
      const x = WX0 + 3 + ((i % 12) * (sx - 6)) / 11;
      setM(M.cool, i, x, 0, side ? WZ0 + WALL_T + 0.8 : WZ1 - WALL_T - 0.8, 2.4 * hb, 2.4 * b, 1.2 * hb);
    }
    const nT = M.trusses.count - 3;
    for (let i = 0; i < nT; i++) setM(M.trusses, i, WX0 + (i * sx) / (nT - 1), 5.7, cz, 0.2 * b, 0.4 * b, sz);
    for (let i = 0; i < 3; i++) setM(M.trusses, nT + i, cx, 5.45, WZ0 + ((i + 0.5) * sz) / 3, sx, 0.25 * b, 0.2 * b);

    // campus
    for (let i = 0; i < R.cbN; i++) {
      const c = R.cb[i];
      setM(M.camp, i, c.x, c.y, c.z, c.sx * (campus > 0 ? 1 : 0), c.sy * campus, c.sz * (campus > 0 ? 1 : 0));
    }
    for (let i = 0; i < M.chim.count; i++) {
      const c = R.cb[i];
      setM(M.chim, i, c.x + 0.8, c.sy, c.z, campus > 0 ? 1 : 0, 3.5 * campus, campus > 0 ? 1 : 0);
    }

    for (const m of Object.values(M)) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    // piso: ventana cuadrada alrededor de origin que crece con la onda, alineada con la textura
    const h = reveal + 3;
    const wx0 = Math.max(FX0, -h);
    const wx1 = Math.min(FX1, h);
    const wz0 = Math.max(FZ0, -h);
    const wz1 = Math.min(FZ1, h);
    const f = R.floor;
    f.visible = reveal > 0 && wx1 > wx0 && wz1 > wz0;
    if (f.visible) {
      f.position.set((wx0 + wx1) / 2, 0, (wz0 + wz1) / 2);
      f.scale.set(wx1 - wx0, wz1 - wz0, 1);
      R.floorTex.repeat.set((wx1 - wx0) / FW, (wz1 - wz0) / FD);
      R.floorTex.offset.set((wx0 - FX0) / FW, (FZ1 - wz1) / FD);
    }
  });

  return (
    <group position={origin}>
      <primitive object={R.floor} />
      {Object.entries(R.meshes).map(([k, m]) => (
        <primitive key={k} object={m} />
      ))}
    </group>
  );
};
