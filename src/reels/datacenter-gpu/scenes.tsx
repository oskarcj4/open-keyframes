import React, { useMemo } from "react";
import { useVideoConfig } from "remotion";
import {
  alpha,
  Battery,
  camAt,
  Cable3D,
  Condenser3D,
  Containment3D,
  Counter,
  Crac3D,
  Desk3D,
  DieselGenerator3D,
  Duct3D,
  ease,
  FlowParticles3D,
  fonts,
  GpuModule3D,
  HairDryer3D,
  hash,
  HouseCutaway3D,
  HW,
  LinkTube3D,
  MIG_COLORS,
  MigSplit3D,
  migSliceAnchors,
  MonoLabel,
  NvLinkMesh3D,
  nvlinkCurves,
  PcTower3D,
  PostFX,
  ProgressRing,
  projectToScreen,
  PulseRings3D,
  Rack42U3D,
  RackHall3D,
  rackUnitY,
  Server8U3D,
  serverSlotLocal,
  Sfx,
  SmokePuffs3D,
  SparkBurst3D,
  Stage3D,
  Tag,
  ThermalScale,
  TransferSwitch3D,
  UpsCabinet3D,
  useScene,
  useThermalMaterial,
  useTimeline,
  useTheme,
  UTILITY,
  Verdict,
  Wave,
} from "../../kit";
import type { Cam3D, CamKey3D, FlowPath3D, HazeSource, ThermalSource } from "../../kit";

/*
 * Reel: cómo montar un datacenter de GPUs. Plan de técnicas: reels/datacenter-gpu/fx-plan.json (fx-director).
 * UN solo mundo 3D (metros, y arriba) que es función pura del tiempo global g (segundos):
 * escritorio → cuarto → casa en corte → sótano → dentro del servidor (MIG, NVLink) → 1 000 racks → vuelta al escritorio.
 * Todas las escenas dibujan el mismo <World g/>; solo cambian sus rótulos 2D y sonidos, así los cortes no se ven.
 */

type V3 = [number, number, number];
const FPS = 30;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mix = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
const E = (g: number, a: number, b: number) => ease(g, [a, b]);
const L = (g: number, a: number, b: number, x = 0, y = 1) => (b <= a ? (g >= a ? y : x) : x + (y - x) * Math.min(1, Math.max(0, (g - a) / (b - a))));

// ─── Colores y constantes del mundo (fx-plan.json → world)
const C = { COLD: "#3ad1ff", HOT: "#ff5a2a", POWER: "#ffd23f", BATTERY: "#38e38d", NVLINK: "#7cf3ff", NOISE: "#a98bff", INTERNET: "#8a90ab", BG: "#07080c" };
const DESK_POS: V3 = [-1.6, 0, -2.15];
const PC_POS: V3 = [-0.92, 0.75, -2.2];
const dropPos = (i: number): V3 => [-2.37 + 0.16 * (i % 4), 0.75, i < 4 ? -2.37 : -2.06];
const RACK_POS: V3 = [0.35, 0, -0.965];
const SERVER_STAGE: V3 = [0.35, 0, 0.45];
const SERVER_IN_RACK: V3 = add(RACK_POS, [0, rackUnitY(17), HW.RACK.serverFrontZ - HW.SERVER.size[2] / 2]);
const CONTAIN_POS: V3 = [0.35, 0, -2.05];
const CRAC_POS: V3 = [1.8, 0, -2.05];
const DUCT_ROOM: V3[] = [[0.35, 2.25, -2.05], [0.35, 2.4, -2.05], [1.8, 2.4, -2.05], [1.8, 1.95, -2.05]];
const RACK_B: V3 = [0.35, -3.0, -0.965];
const UPS_POS: V3[] = [[-2.0, -3.0, -2.05], [-1.35, -3.0, -2.05]];
const ATS_POS: V3 = [-2.5, -1.6, 0.3];
const CONDENSER_POS: V3 = [-4.2, 0, 1.5];
const GENERATOR_POS: V3 = [-6.6, 0, 1.2];
const ROOM_CABLE: V3[] = [[3.5, 1.2, -2.5], [3.5, 0.3, -2.5], [0.0, 0.3, -2.5], [0.1, 0.3, -1.6]];
const STREET_LINE: V3[] = [[-9.2, 0.3, 1.6], [-9.2, -0.2, 2.5], [-9.2, -1.0, 2.5], [-2.7, -1.0, 2.5], [-2.4, -1.0, 2.0], [-2.45, -1.6, 0.3]];
const GEN_LINE: V3[] = [[-6.6, 0.15, 1.8], [-6.6, -0.2, 2.5], [-6.6, -1.25, 2.5], [-2.7, -1.25, 2.5], [-2.4, -1.25, 2.0], [-2.45, -1.7, 0.3]];
const ATS_TO_UPS: V3[] = [[-2.45, -1.6, 0.3], [-2.45, -2.9, 0.3], [-1.7, -2.9, -1.55]];
const UPS_TO_RACK: V3[] = [[-1.35, -2.9, -1.55], [0.1, -2.9, -1.55], [0.1, -2.7, -1.5]];
const EXHAUST_DUCT: V3[] = [[2.25, -1.6, -2.05], [2.4, -0.55, -2.05], [2.4, -0.55, 2.0], [-2.4, -0.55, 2.0], [-3.6, -0.55, 2.5], [-3.6, 0.35, 2.5], [-3.75, 0.45, 1.9]];
const AIR_HEIGHTS = [0.45, 0.8, 1.15, 1.5, 1.85];
const INJECT: V3 = [1.8, 0.25, -1.55];
const dryerPos = (i: number, g: number): V3 => [-1.5 + 0.26 * i, 1.3 + 0.03 * Math.sin(g * 2 + i), 0.5];
const DRYER_NOZZLE: V3 = [0, 0.17, -0.135]; // boquilla local [0,0.135,0.17] girada -90° en x (apunta arriba)

// Servidor sacado del rack en el sótano (MIG / NVLink)
const SERVER_B_IN: V3 = add(SERVER_IN_RACK, [0, -3, 0]);
const SERVER_B_OUT: V3 = add(SERVER_B_IN, [0, 0, 0.55]);
const TRAY_B: V3 = add(SERVER_B_OUT, HW.SERVER.trayLocal);
const moduleB = (i: number): V3 => add(SERVER_B_OUT, serverSlotLocal(i));
const dieTopB = (i: number): V3 => add(moduleB(i), HW.MODULE.dieTop);
const NV_NODES: V3[] = Array.from({ length: 8 }, (_, i) => dieTopB(i));
const NV_HUBS: V3[] = HW.TRAY.switches.map((s) => add(add(TRAY_B, s as V3), [0, HW.TRAY.switchTop, 0]));
// "tu internet": sale del borde frontal de la bandeja hacia la cámara (en vertical el cuadro tiene más espacio)
const NET_FROM: V3 = add(TRAY_B, [-0.1, 0.03, 0.31]);
const NET_TO: V3 = add(TRAY_B, [-0.1, 0.06, 0.72]);

// Caminos de aire (para cada altura h): frío desde la inyección del CRAC hasta el frente del rack, a través, y caliente al techo
const coldPath = (h: number): V3[] => [INJECT, [1.2, 0.18, -0.2], [0.35, 0.2, 0.25], [0.35, h, 0.05], [0.35, h, -0.43], [0.35, h, -1.5]];
const hotPath = (h: number): V3[] => [[0.35, h, -1.5], [0.35, h + 0.15, -1.9], [0.35, 2.15, -2.05]];
const RETURN_PATH: V3[] = [[0.35, 2.15, -2.05], ...DUCT_ROOM, [1.8, 1.55, -2.05], [1.8, 0.6, -2.05], INJECT];
const COLD_PATHS: FlowPath3D[] = AIR_HEIGHTS.map((h) => ({ points: coldPath(h), colors: [C.COLD, C.COLD, C.COLD, C.COLD, "#b38cff", C.HOT] }));
const HOT_PATHS: FlowPath3D[] = AIR_HEIGHTS.map((h) => ({ points: hotPath(h), colors: [C.HOT, C.HOT] }));
const RETURN_PATHS: FlowPath3D[] = [{ points: RETURN_PATH, colors: [C.HOT, C.HOT, C.HOT, "#ff9a5a", C.COLD, C.COLD] }];
const HEAT_COLUMN: FlowPath3D[] = [0.2, 0.35, 0.5].map((x) => ({ points: [[x, 0.6, -1.5], [x, 1.6, -1.6], [x, 2.4, -1.7]] as V3[], colors: [C.HOT, "#ffb36b"] }));

// ─── Tiempos de palabras (segundos globales), sacados del timeline para sobrevivir a regenerar la voz
const nrm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
type Beats = { id: string; start: number; end: number; words: { w: string; s: number }[] }[];
const mkTimes = (beats: Beats) => {
  const B = (id: string) => beats.find((b) => b.id === id)!;
  const w = (id: string, q: string, n = 0, exact = false) => {
    const qq = nrm(q);
    let k = 0;
    for (const x of B(id).words) {
      const ww = nrm(x.w);
      if (exact ? ww === qq : ww.startsWith(qq)) {
        if (k === n) return x.s;
        k++;
      }
    }
    console.warn(`[datacenter-gpu] palabra no encontrada: ${id}/${q}`);
    return B(id).start;
  };
  const next = (id: string, q: string) => {
    const ws = B(id).words;
    const i = ws.findIndex((x) => nrm(x.w).startsWith(nrm(q)));
    return i >= 0 && i + 1 < ws.length ? ws[i + 1].s : B(id).start;
  };
  const s = (id: string) => B(id).start;
  return {
    hook: { gpu: w("hook", "gpu"), perfecto: w("hook", "perfecto"), gamer: w("hook", "gamer") },
    rentar: { s: s("rentar"), rentarla: w("rentar", "rentarla"), horas: w("rentar", "horas"), ocho: w("rentar", "ocho"), h100: w("rentar", "h100"), n30: w("rentar", "30"), cada: w("rentar", "cada") },
    rack: { s: s("rack"), caben: w("rack", "caben"), torre: w("rack", "torre"), van: w("rack", "van"), servidor: w("rack", "servidor"), u8: w("rack", "8u"), atornillado: w("rack", "atornillado"), rack: w("rack", "rack") },
    calor: { s: s("calor"), consume: w("calor", "consume"), n10: w("calor", "10"), y: w("calor", "y", 0, true), vatio: w("calor", "vatio"), calor: w("calor", "calor"), siete: w("calor", "siete"), secadoras: w("calor", "secadoras") },
    pasillos: { s: s("pasillos"), ordenas: w("pasillos", "ordenas"), aire: w("pasillos", "aire"), frio: w("pasillos", "frio"), caliente: w("pasillos", "caliente"), encerrado: w("pasillos", "encerrado"), pasillo: w("pasillos", "pasillo") },
    crac: { s: s("crac"), aire: w("crac", "aire"), precision: w("crac", "precision"), saca: w("crac", "saca"), casi: w("crac", "casi"), tres: w("crac", "tres"), n35: w("crac", "35"), btu: w("crac", "btu") },
    luz: { s: s("luz"), circuito: w("luz", "circuito"), dos: w("luz", "dos"), kilovatios: w("luz", "kilovatios"), luz: w("luz", "luz"), ruido: w("luz", "ruido") },
    sotano: { s: s("sotano"), bajas: w("sotano", "bajas"), sotano: w("sotano", "sotano"), linea: w("sotano", "linea"), electrica: w("sotano", "electrica"), el: w("sotano", "el", 0, true), calor: w("sotano", "calor"), por: w("sotano", "por"), ducto: w("sotano", "ducto") },
    ups: { s: s("ups"), apagon: w("ups", "apagon"), segundo: w("ups", "segundo"), tumba: w("ups", "tumba"), clientes: w("ups", "clientes"), pones: w("ups", "pones"), ups: w("ups", "ups"), planta: w("ups", "planta"), diesel: w("ups", "diesel"), arranca: w("ups", "arranca"), sola: w("ups", "sola") },
    slo: { s: s("slo"), n999: w("slo", "999"), pct: next("slo", "999"), menos: w("slo", "menos"), nueve: w("slo", "nueve") },
    mig: { s: s("mig"), clientes: w("mig", "clientes"), vez: w("mig", "vez"), mig: w("mig", "mig"), parte: w("mig", "parte"), cada: w("mig", "cada"), h100: w("mig", "h100"), siete: w("mig", "siete"), gpus: w("mig", "gpus"), aisladas: w("mig", "aisladas"), kubernetes: w("mig", "kubernetes"), cobra: w("mig", "cobra") },
    nv: { s: s("nvlink"), uno: w("nvlink", "uno"), ocho: w("nvlink", "ocho"), juntas: w("nvlink", "juntas"), n900: w("nvlink", "900"), siete: w("nvlink", "siete"), internet: w("nvlink", "internet") },
    esc: { s: s("escala"), todo: w("escala", "todo"), mil: w("escala", "mil"), felicidades: w("escala", "felicidades"), tienes: w("escala", "tienes"), datacenter: w("escala", "datacenter") },
    loop: { s: s("loop"), todo: w("loop", "todo"), empezo: w("loop", "empezo"), asi: w("loop", "asi") },
  };
};
type Times = ReturnType<typeof mkTimes>;
const useTimes = (): Times => {
  const tl = useTimeline();
  return useMemo(() => mkTimes(tl.beats as unknown as Beats), [tl]);
};

// ─── Cámara 3D (fov 24): keys globales que LLEGAN en su palabra ancla
const V = (target: V3, dist: number, yaw: number, pitch: number): Cam3D => ({ target, dist, yaw, pitch, fov: 24, screenY: 1000 });
const hookCam = (k: number) => V([-0.95, 0.98, -2.2], 2.9 - 0.3 * ease(k, [0, 100]), 38 + (1.5 * k) / 30, 20);
/** Cámara del gancho con dos golpes de zoom (GPU, Perfecto). En g=0 vale exactamente hookCam(0). */
const hookCamAt = (g: number, T: { hook: { gpu: number; perfecto: number } }) => {
  const c = hookCam(g * FPS);
  c.dist *= 1 - 0.14 * E(g, T.hook.gpu, T.hook.gpu + 0.22) - 0.12 * E(g, T.hook.perfecto, T.hook.perfecto + 0.22);
  return c;
};
const DESK = V([-1.95, 0.82, -2.2], 3.2, 30, 30); // centrado en la zona donde caen las 8 GPUs
const ROOM = V([-0.4, 0.9, -1.4], 6.4, 34, 22);
const RACKV = V([0.35, 1.1, -1.1], 6.6, 36, 18);
const SIDE = V([0.35, 1.0, -1.0], 8.0, 25, 40); // 3/4 alta: el frío entra abajo (frente) y el calor sale arriba (espalda)
const CRACV = V([1.8, 1.0, -2.05], 3.8, 66, 12);
const LOOPV = V([0.9, 0.7, -1.4], 9, 48, 22);
const HOUSEV = V([2.2, 1.4, 0.0], 50, 20, 18);
const PANELV = V([3.5, 1.45, -2.56], 3.0, 12, 6);
const SECTION = V([-3.3, -0.6, 0.6], 62, 12, 9);
const BASE = V([-0.8, -2.0, -1.0], 18, 16, 8);
const GEN = V([-6.6, 0.9, 1.2], 12, 18, 12);
const SERVER_OUT = V(TRAY_B, 1.5, 28, 50);
const DIE = V(dieTopB(1), 0.27, 18, 60);
// la cámara debe quedar bajo el techo del sótano (y < -0.35): dist·sen(pitch) < 1.65
const TRAYV = V(TRAY_B, 1.9, 10, 45);
const HALLV = V(add(RACK_B, [1.3, 0, -10.6]), 185, 34, 40);
const LED = V([0.35, -2.0, -0.43], 0.9, 30, 15);

const buildKeys = (T: Times): CamKey3D[] => {
  const k = (c: Cam3D, t: number, dur = 0.8): CamKey3D => ({ ...c, t, dur });
  return [
    k(hookCamAt(T.rentar.s, T), T.rentar.s, 0),
    k(DESK, T.rentar.horas, 0.5),
    k({ ...DESK, dist: 3.1 }, T.rentar.h100, 0.35),
    k({ ...DESK, dist: 2.7, yaw: 18 }, T.rentar.n30, 0.35),
    k({ ...DESK, dist: 3.3, yaw: 34 }, T.rentar.cada, 0.35),
    k(V(add(PC_POS, [0, 0.2, 0]), 2.2, 40, 20), T.rack.torre, 0.5),
    k(V([-0.2, 0.55, -1.0], 6.4, 34, 22), T.rack.servidor, 0.8),
    k(V([0.35, 0.18, 0.45], 4.4, 34, 24), T.rack.u8, 0.5),
    k(V([0.35, 1.0, -0.9], 5.2, 34, 18), T.rack.rack, 0.9),
    k(RACKV, T.calor.consume, 0.4),
    k({ ...RACKV, dist: 5.6, pitch: 14, yaw: 30 }, T.calor.n10, 0.35),
    k({ ...RACKV, dist: 7.5, pitch: 22 }, T.calor.calor, 1.2),
    k(V([-0.9, 1.0, -0.4], 11, 15, 20), T.calor.siete, 0.45), // las 7 secadoras en fila, el rack al rojo en el borde derecho
    k(SIDE, T.pasillos.frio, 0.45),
    k({ ...SIDE, dist: 7.2 }, T.pasillos.encerrado, 0.5),
    k({ ...SIDE, yaw: 32, dist: 7.6 }, T.pasillos.pasillo, 0.45),
    k(CRACV, T.crac.precision, 0.7),
    k(LOOPV, T.crac.casi, 0.6),
    k({ ...LOOPV, dist: 7.2, pitch: 26 }, T.crac.tres, 0.35),
    k(V([1.8, 1.5, -2.05], 4.2, 70, 14), T.crac.n35, 0.45),
    k({ ...LOOPV, yaw: 40 }, T.crac.btu, 0.45),
    k(HOUSEV, T.luz.circuito, 0.9),
    k(PANELV, T.luz.kilovatios, 0.7),
    k(PANELV, T.luz.luz + 0.15, 0),
    k(HOUSEV, T.luz.luz + 0.7, 0.55),
    k(SECTION, T.sotano.sotano, 0.8),
    k(V([-4.5, -0.8, 1.8], 30, 12, 8), T.sotano.linea, 0.8),
    k(V([-2.0, -0.6, 1.0], 34, 14, 10), T.sotano.por, 0.6),
    k(SECTION, T.ups.apagon, 0.5),
    k(BASE, T.ups.pones, 0.6),
    k(GEN, T.ups.diesel, 0.6),
    k({ ...GEN, dist: 10 }, T.ups.arranca, 0.3),
    k(SECTION, T.ups.arranca + 1.0, 0.5),
    k({ ...SECTION, dist: 34 }, T.slo.n999, 0.3),
    k({ ...SECTION, dist: 42, yaw: 30 }, T.slo.pct, 0.3),
    k({ ...SECTION, dist: 66, yaw: 16 }, T.slo.menos, 0.4),
    k({ ...SECTION, dist: 52, yaw: 24, pitch: 14 }, T.slo.nueve, 0.35),
    k(V(add(RACK_B, [0, 1.0, 0]), 5, 28, 18), T.mig.clientes, 1.0),
    k(SERVER_OUT, T.mig.vez, 0.6),
    k(DIE, T.mig.parte, 0.6),
    k({ ...DIE, dist: 0.42 }, T.mig.siete, 0.5),
    k(TRAYV, T.nv.ocho, 0.7),
    k({ ...TRAYV, dist: 1.7 }, T.nv.n900, 0.5),
    k({ ...TRAYV, dist: 2.2, pitch: 38, target: add(TRAY_B, [-0.05, 0, 0.2]) }, T.nv.siete, 0.6), // lejos del ducto de escape (z≈2)
    k(V(add(RACK_B, [0, 1, 0]), 4.5, 30, 20), T.esc.todo, 0.45),
    k({ ...HALLV, dist: 40, yaw: 32, pitch: 30 }, T.esc.felicidades - 0.2, 0.8),
    k(HALLV, T.esc.tienes, 1.2),
    k(LED, T.loop.s + 0.49, 0.49),
  ];
};

/** Vaivén suave de la cámara para que nada quede quieto (0 en el gancho y en el loop). */
const sway = (g: number, T: Times) => 4 * Math.sin((2 * Math.PI * (g - T.rentar.s)) / 14) * E(g, T.rentar.s, T.rentar.s + 1.5) * (1 - E(g, T.nv.internet, T.esc.todo));
const shakeAt = (g: number, T: Times) => {
  let s = 0;
  for (let i = 0; i < 8; i++) {
    const land = T.rentar.ocho + 0.1 * i + 0.32;
    if (g >= land && g < land + 0.1) s += 0.15;
  }
  if (g >= T.luz.ruido) s += 0.7 * (1 - E(g, T.luz.ruido, T.luz.ruido + 0.8));
  if (g >= T.ups.arranca) s += 0.6 * (1 - E(g, T.ups.arranca, T.ups.arranca + 0.5));
  return s;
};

const hookFrom = (T: Times) => T.loop.s + 0.61;

export const useWorldCam = (g: number): Cam3D => {
  const T = useTimes();
  const { durationInFrames } = useVideoConfig();
  const keys = useMemo(() => buildKeys(T), [T]);
  const gEnd = (durationInFrames - 1) / FPS;
  let c: Cam3D;
  if (g < T.rentar.s) c = hookCamAt(g, T);
  else if (g >= hookFrom(T)) {
    const k = (g - gEnd) * FPS;
    c = camAt([{ ...V(add(PC_POS, HW.PC.gpuBar as V3), 0.5, 40, 18), t: hookFrom(T) }, { ...hookCam(k), t: hookFrom(T) + 0.63, dur: 0.63 }], g);
  } else {
    c = camAt(keys, g);
    c.yaw += sway(g, T);
  }
  c.shake = shakeAt(g, T);
  c.time = g;
  return c;
};

// ─── Estado eléctrico (funciones puras del tiempo)
const flicker = (g: number, t0: number) => (g < t0 ? 0 : g < t0 + 0.15 ? Math.floor((g - t0) * 40) % 2 : 1);
/** Red de la casa (luces, PC, monitor). */
const houseGrid = (g: number, T: Times) => {
  const r1 = T.luz.ruido - 0.11;
  const r2 = T.ups.clientes + 0.38;
  if (g >= T.luz.luz && g < r1) return 0;
  if (g >= r1 && g < r1 + 0.15) return flicker(g, r1);
  if (g >= T.ups.apagon && g < T.ups.apagon + 0.4) return Math.floor(g * 12) % 2;
  if (g >= T.ups.apagon + 0.4 && g < r2) return 0;
  if (g >= T.ups.ups && g < T.slo.s + 0.3) return 0;
  return 1;
};
/** El rack tiene corriente (después del UPS, siempre). */
const rackPower = (g: number, T: Times) => {
  const r1 = T.luz.ruido - 0.11;
  if (g >= T.luz.luz && g < r1) return 0;
  if (g >= r1 && g < r1 + 0.15) return flicker(g, r1);
  if (g >= T.ups.tumba && g < T.ups.clientes + 0.38) return 0;
  return 1;
};

// ─── El mundo
export const World: React.FC<{ g: number }> = ({ g }) => {
  const T = useTimes();
  const { durationInFrames } = useVideoConfig();
  const gEnd = (durationInFrames - 1) / FPS;
  const cam = useWorldCam(g);
  const H = g >= hookFrom(T); // tramo final del loop: el mundo vuelve a ser el del gancho
  const hs = H ? g - gEnd : g; // segundos "del gancho" (<= 0 en el loop; el último frame vale 0)
  const hk = hs * FPS;
  const grid = H ? 1 : houseGrid(g, T);
  const rp = rackPower(g, T);

  // Casa
  const lift = H ? 0 : E(g, T.sotano.bajas + 0.16, T.sotano.sotano + 0.35);
  const pod: V3 = [0, -3 * lift, 0];
  const outro = H ? 0 : E(g, T.esc.s + 0.57, T.esc.s + 0.92); // 63.05-63.4: la casa se va
  const shell = 1 - outro;
  const exitHouse = H ? 0 : E(g, T.luz.circuito, T.luz.circuito + 0.9);
  // al saltar el breaker las lámparas se apagan escalonadas (living primero, cuarto después)
  const lampGrid = (delay: number) => (g >= T.luz.luz && g < T.luz.luz + delay ? 1 : grid);
  const lampRoom = H ? 0.5 : 0.5 * lampGrid(0.13);
  const lampLiving = H ? 0.25 : 0.25 * lampGrid(0.06);
  const lampBase = H ? 0 : E(g, T.sotano.bajas, T.sotano.bajas + 0.4) * Math.max(rp, 0.15);
  const streetOn = H ? 1 : g >= T.ups.apagon && g < T.slo.s + 0.3 ? (g < T.ups.apagon + 0.4 ? Math.floor(g * 12) % 2 : g >= T.ups.clientes + 0.38 && g < T.ups.ups ? 1 : 0) : 1;

  // PC y escritorio
  const pcPower = H ? 1 : ease(grid, [0, 1]);
  const rgb = 0.12 * hs + 0.25 * ease(hk, [T.hook.gamer * FPS, T.hook.gamer * FPS + 12]);
  const pcGlow = 0.7 + 0.8 * ease(hk, [T.hook.gpu * FPS - 4, T.hook.gpu * FPS + 8]);

  // Módulos GPU (caen al escritorio y vuelan al servidor)
  const inServer = (i: number) => g >= T.rack.van + 0.14 + 0.06 * i + 0.35;
  const arrived = H ? 0 : Array.from({ length: 8 }, (_, i) => (inServer(i) ? 1 : 0) as number).reduce((a, b) => a + b, 0);
  const macroDim = 1 - 0.8 * E(g, T.mig.vez - 0.2, T.mig.vez + 0.4) * (1 - E(g, T.esc.todo, T.esc.todo + 0.6));
  const stripGlow = 1.5 * E(g, T.rentar.cada, T.rentar.cada + 0.3) * macroDim;
  const freeModules: { pos: V3; tumble: V3 }[] = [];
  if (!H && g >= T.rentar.ocho) {
    for (let i = 0; i < 8; i++) {
      const st = T.rentar.ocho + 0.1 * i;
      if (g < st || inServer(i)) continue;
      const d = dropPos(i);
      const tau = g - st;
      const u = Math.min(1, tau / 0.32);
      let pos: V3 = [d[0], 2.2 + (d[1] - 2.2) * u * u, d[2]];
      if (tau > 0.32) {
        const t2 = tau - 0.32;
        pos[1] += 0.04 * Math.exp(-8 * t2) * Math.abs(Math.sin(14 * t2));
      }
      const tumble: V3 = [(1 - u) * (1.4 + hash(i)), (1 - u) * 2 * hash(i + 5), (1 - u) * 0.8];
      // módulo 0: intenta entrar en la torre y rebota
      if (i === 0) {
        const go = E(g, T.rack.caben, T.rack.torre - 0.05) * (1 - E(g, T.rack.torre, T.rack.torre + 0.35));
        pos = mix(pos, add(PC_POS, [0.18, 0.25, 0.05]), go);
      }
      const fs = T.rack.van + 0.14 + 0.06 * i;
      if (g >= fs) {
        const f = E(g, fs, fs + 0.35);
        const dest = add(SERVER_STAGE, serverSlotLocal(i));
        pos = mix(pos, dest, f);
        pos[1] += 0.5 * 4 * f * (1 - f);
      }
      freeModules.push({ pos, tumble });
    }
  }

  // Servidor y rack
  const showRack = !H && g >= T.rack.servidor;
  const showServer = !H && g >= T.rack.van;
  const rise = E(g, T.rack.atornillado, T.rack.atornillado + 0.3);
  const slide = E(g, T.rack.atornillado + 0.3, T.rack.atornillado + 0.7);
  const pull = E(g, T.mig.clientes + 0.22, T.mig.clientes + 0.67) * (1 - E(g, T.esc.s + 0.05, T.esc.s + 0.35));
  let serverPos: V3 = [SERVER_STAGE[0], SERVER_IN_RACK[1] * rise, SERVER_STAGE[2] + (SERVER_IN_RACK[2] - SERVER_STAGE[2]) * slide];
  serverPos = add(add(serverPos, pod), [0, 0, 0.55 * pull]);
  const serverPop = E(g, T.rack.van, T.rack.van + 0.3);
  const lid = g < T.mig.s ? E(g, T.rack.u8, T.rack.u8 + 0.25) : 1 - E(g, T.mig.clientes + 0.52, T.mig.clientes + 0.82) + E(g, T.esc.s + 0.2, T.esc.s + 0.4);
  const rackScale = E(g, T.rack.servidor, T.rack.servidor + 0.35);
  const door = g < T.mig.s ? 1 - E(g, T.rack.atornillado + 0.7, T.rack.atornillado + 1.0) : E(g, T.mig.clientes + 0.02, T.mig.clientes + 0.27) * (1 - E(g, T.esc.s + 0.25, T.esc.s + 0.42));
  const leds = E(g, T.rack.rack, T.rack.rack + 0.2) * rp;
  const fanAngle = 2 * Math.PI * 3 * g;
  const heatsink = (i: number) => {
    const d = i === 1 ? 0 : 0.03 * (i + 1);
    return E(g, T.mig.mig + d, T.mig.mig + d + 0.35) * (1 - E(g, T.esc.s, T.esc.s + 0.3));
  };
  const migStart = (i: number) => (i === 1 ? T.mig.parte : T.mig.cada + 0.04 * i);
  const migOn = (i: number) => !H && g >= migStart(i) && g < T.esc.s;

  // Calor, térmica y secadoras
  const ambient = g < T.calor.calor ? 0.12 : L(g, T.calor.calor, 18.4, 0.12, 0.5);
  const thermalAmt = H ? 0 : g < T.pasillos.s ? E(g, T.calor.vatio, T.calor.calor) : 1 - E(g, T.pasillos.ordenas, T.pasillos.ordenas + 0.45);
  const dryerScale = (i: number) => (H ? 0 : E(g, T.calor.siete + 0.05 * i, T.calor.siete + 0.05 * i + 0.25) * (1 - E(g, T.pasillos.ordenas, T.pasillos.ordenas + 0.3)));
  const dryersOn = !H && g >= T.calor.siete && g < T.pasillos.ordenas + 0.35;
  const thermalSources: ThermalSource[] = [
    { at: add([0.35, 1.0, -0.97], pod), radius: 0.7, power: 0.72, plume: 0.8 },
    { at: add(PC_POS, [0, 0.25, 0]), radius: 0.25, power: 0.35, plume: 0.6 },
    { at: [-1.45, 1.0, -2.4], radius: 0.3, power: 0.2, plume: 0.3 },
    ...Array.from({ length: 7 }, (_, i) => ({ at: add(add(dryerPos(i, g), DRYER_NOZZLE), [0, 0.15, 0]) as V3, radius: 0.25 * Math.max(0.01, dryerScale(i)), power: 0.75 * dryerScale(i), plume: 1 })),
  ];
  const thermalMat = useThermalMaterial({ sources: thermalSources, ambient, t: g });

  // Aire
  const airOn = !H && g >= T.pasillos.aire && g < T.mig.s;
  const airDensity = E(g, T.pasillos.aire, T.pasillos.aire + 0.5) * rp * (1 - E(g, T.mig.s - 0.4, T.mig.s));
  const chaosBox = { center: add([0.35, 1.2, -1.0], pod), size: [3.0, 2.2, 3.4] as V3 };
  const coldChaos = 1 - E(g, T.pasillos.frio, T.pasillos.frio + 0.7);
  const hotChaos = 1 - E(g, T.pasillos.caliente, T.pasillos.caliente + 0.7);
  const returnProg = E(g, T.crac.saca, T.crac.saca + 0.8);

  // Contención, CRAC, ductos (viajan con el pod; se van en la escala)
  const gone = H ? 1 : E(g, T.esc.s + 0.52, T.esc.s + 0.82);
  const keep = 1 - gone;
  const containBuild = E(g, T.pasillos.encerrado, T.pasillos.encerrado + 0.7);
  const cracRise = E(g, T.crac.aire, T.crac.aire + 0.4);

  // Electricidad del cuarto y la luz
  const roomCable = H ? 0 : E(g, T.calor.consume, T.calor.consume + 0.5) * (1 - E(g, T.sotano.bajas, T.sotano.bajas + 0.4));
  const cableHeat = g < T.luz.circuito ? 0 : Math.max(0, (g < T.luz.kilovatios ? 0.6 * E(g, T.luz.circuito, T.luz.circuito + 0.4) : 0.6 + 0.4 * E(g, T.luz.kilovatios, T.luz.kilovatios + 0.3)) * (1 - E(g, T.luz.luz + 0.3, T.luz.luz + 1.5)));
  const powerSpeed = g >= T.luz.circuito && g < T.luz.luz ? 3.2 : 1.6;
  const trip = H ? 0 : g >= T.luz.luz && g < T.luz.ruido - 0.11 ? 1 : 0;
  const panelGlow = H ? 0 : E(g, T.luz.kilovatios, T.luz.kilovatios + 0.3) * (1 - E(g, T.luz.ruido - 0.11, T.luz.ruido + 0.2));
  const noiseStart = T.luz.s + 0.77;
  const loud = g >= T.luz.ruido && g < T.sotano.bajas;
  const noiseActive = H ? 0 : g < noiseStart || g >= T.mig.s ? 0 : rp * (loud ? 1 : lift > 0.5 ? 0.25 : 0.35);

  // Sótano, calle, UPS y generador
  const basement = H ? 0 : E(g, T.sotano.bajas, T.sotano.bajas + 0.4);
  const streetLine = H ? 0 : E(g, T.sotano.linea, T.sotano.linea + 0.6) * keep;
  const condenser = H ? 0 : E(g, T.sotano.calor - 0.1, T.sotano.calor + 0.2) * keep;
  const ductsOut = 1 - E(g, T.mig.s - 0.7, T.mig.s - 0.3); // ningún papel en mig/nvlink/escala y la cámara los atravesaba
  const exhaust = H ? 0 : E(g, T.sotano.el, T.sotano.el + 0.6) * keep * ductsOut;
  const upsIn = H ? 0 : E(g, T.ups.pones, T.ups.pones + 0.4) * keep;
  const battery = g >= T.ups.ups && g < T.ups.arranca + 0.5;
  const upsCharge = g < T.ups.ups ? 1 : g < T.ups.arranca ? L(g, T.ups.ups, T.ups.arranca, 1, 0.6) : L(g, T.ups.arranca, T.slo.s + 2, 0.6, 1);
  const genDrop = H ? 0 : E(g, T.ups.planta, T.ups.planta + 0.3);
  const genBounce = g >= T.ups.planta + 0.3 ? 0.12 * Math.exp(-10 * (g - T.ups.planta - 0.3)) * Math.abs(Math.sin(18 * (g - T.ups.planta - 0.3))) : 0;
  const genRun = g < T.ups.arranca ? 0 : E(g, T.ups.arranca, T.ups.arranca + 0.3) * (1 - E(g, T.slo.s + 1.0, T.slo.s + 1.6));
  const atsSource: "grid" | "generator" | "none" = g >= T.ups.arranca && g < T.slo.s + 0.3 ? "generator" : battery || (g >= T.ups.apagon && g < T.ups.clientes + 0.38) ? "none" : "grid";

  // MIG / NVLink
  const nvReunite = E(g, T.nv.s, T.nv.s + 0.5);
  const migSplit = (i: number) => E(g, migStart(i), migStart(i) + 0.45) * (1 - nvReunite);
  const migLit = Math.max(E(g, T.mig.siete, T.mig.siete + 0.3), E(g, T.nv.ocho, T.nv.ocho + 0.3));
  const migWalls = E(g, T.mig.aisladas, T.mig.aisladas + 0.3) * (1 - nvReunite);
  const migColors = g >= T.nv.ocho ? MIG_COLORS.map(() => C.COLD) : MIG_COLORS;
  const busy = MIG_COLORS.map((_, i) => (g >= T.mig.aisladas ? 0.5 + 0.5 * Math.sin(g * (2.2 + 0.4 * i) + i * 1.3) : 0));
  const nvProg = E(g, T.nv.juntas, T.nv.juntas + 0.6) * (1 - E(g, T.esc.s, T.esc.s + 0.3));
  const nvFlow = g >= T.nv.n900 ? 3.5 : 0.5;
  const curves = useMemo(() => nvlinkCurves(NV_NODES, NV_HUBS, 0.06), []);
  const nvPaths: FlowPath3D[] = useMemo(() => curves.map((pts) => ({ points: pts as V3[] })), [curves]);
  const netProg = E(g, T.nv.siete, T.nv.siete + 0.4) * (1 - E(g, T.esc.s, T.esc.s + 0.3));
  const netFlash = 1 + 2 * (E(g, T.nv.internet, T.nv.internet + 0.1) - E(g, T.nv.internet + 0.15, T.nv.internet + 0.4));

  // Datacenter
  const hallOn = !H && g >= T.esc.mil - 0.05;
  const reveal = 75 * Math.pow(E(g, T.esc.mil, T.esc.s + 2.0), 1.6);
  const hallLights = 0.3 + 0.45 * E(g, T.esc.felicidades, T.esc.felicidades + 0.6);
  const building = E(g, T.esc.tienes, T.esc.tienes + 0.6);

  // Luces del escenario y post-proceso
  const blackout = !H && g >= T.luz.luz && g < T.luz.ruido - 0.11 ? 1 : 0;
  const isHall = !H && g >= T.esc.s + 0.5;
  let light = 0.55 - 0.3 * ease(blackout, [0, 1]);
  light += -0.2 * (E(g, T.slo.s, T.slo.s + 0.4) - E(g, T.mig.s, T.mig.s + 0.4));
  light += 0.05 * (E(g, T.mig.s, T.mig.s + 0.4) - E(g, T.esc.s, T.esc.s + 0.3));
  if (isHall) light = 0.6 + 0.15 * E(g, T.esc.s + 0.5, T.esc.s + 1.0);
  if (H) light = 0.55;
  const keyColor = isHall ? "#ffffff" : "#b8c6ff";
  const fog = isHall && g >= T.esc.s + 1.0 ? { color: "#0b0e14", density: 0.0025 } : null;

  // tilt-shift por tramo: interior → maqueta (casa/corte/datacenter) → macro (dentro del servidor)
  const toModel = H ? 0 : E(g, T.luz.circuito, T.luz.circuito + 0.9);
  const toMacro = H ? 0 : E(g, T.mig.vez - 0.2, T.mig.vez + 0.4) * (1 - E(g, T.esc.todo, T.esc.todo + 0.6));
  const sloBlur = H ? 0 : E(g, T.slo.s, T.slo.s + 0.5) * (1 - E(g, T.mig.s, T.mig.s + 0.5));
  const band = 300 - 80 * toModel - 60 * toMacro;
  const blur = 5 + 3 * toModel + 2 * toMacro + sloBlur;
  const vignette = 0.35 + 0.2 * sloBlur;
  let exposure = 1;
  if (!H && g >= T.luz.luz) exposure += 1.2 * (1 - E(g, T.luz.luz, T.luz.luz + 0.2));
  if (!H && g >= T.slo.pct) exposure += 0.1 * (1 - E(g, T.slo.pct, T.slo.pct + 0.3));
  if (!H && g >= T.esc.datacenter) exposure += 0.1 * (1 - E(g, T.esc.datacenter, T.esc.datacenter + 0.4));
  const whiteout = H ? 1 - E(g, hookFrom(T) + 0.01, hookFrom(T) + 0.29) : E(g, T.loop.s + 0.37, T.loop.s + 0.54);
  const bloomStrength = 0.85 + (!H && g >= T.esc.datacenter ? 0.45 * (1 - E(g, T.esc.datacenter + 0.2, T.esc.datacenter + 0.8)) : 0);

  const haze: HazeSource[] = [];
  if (!H && g >= T.calor.y && g < T.pasillos.encerrado + 0.3) haze.push({ at: [0.35, 2.05, -1.2], radius: 0.45, height: 1.4, strength: E(g, T.calor.y, T.calor.y + 0.8) * (1 - E(g, T.pasillos.encerrado, T.pasillos.encerrado + 0.3)) });
  if (!H && g >= T.pasillos.pasillo && g < T.sotano.bajas + 0.5) haze.push({ at: add([0.35, 2.3, -2.05], pod), radius: 0.4, height: 0.8, strength: 0.6 * E(g, T.pasillos.pasillo, T.pasillos.pasillo + 0.4) * rp });
  if (!H && g >= T.sotano.ducto && g < T.esc.s + 0.8) haze.push({ at: [-4.2, 0.85, 1.5], radius: 0.5, height: 1.6, strength: 1.2 * E(g, T.sotano.ducto, T.sotano.ducto + 0.4) * keep });

  const thermalPass = thermalAmt > 0.001 ? { material: thermalMat, amount: thermalAmt, direction: (g < T.pasillos.s ? "down" : "up") as "down" | "up" } : null;

  return (
    <Stage3D view={cam} lighting="world" light={light} keyColor={keyColor} keyDir={[-0.45, 1, 0.55]} envIntensity={0.45} fog={fog} background={C.BG}>
      {/* casa, escritorio, PC */}
      {shell > 0.01 && (
        <HouseCutaway3D
          cutFront={0}
          cutRoomWall={exitHouse}
          cutSide={1}
          roof={exitHouse}
          shell={shell}
          ground={shell}
          basement={basement}
          lift={lift}
          lights={1}
          lampLevels={{ room: lampRoom, living: lampLiving, basement: lampBase }}
          streetLights={streetOn}
          panelGlow={panelGlow}
          trip={trip}
          t={g}
        />
      )}
      {shell > 0.01 && (
        <group scale={[1, shell, 1]}>
          <Desk3D position={DESK_POS} monitorOn={pcPower} rgb={rgb} power={pcPower} t={g} />
          <PcTower3D position={PC_POS} fanAngle={2 * Math.PI * 1.2 * hs} rgb={rgb} glow={pcGlow * (H ? 1 : pcPower)} power={pcPower} />
        </group>
      )}

      {/* módulos sueltos */}
      {freeModules.map((m, i) => (
        <GpuModule3D key={`m${i}`} position={m.pos} tumble={m.tumble} glow={stripGlow} />
      ))}

      {/* rack + servidor (el rack de la casa es la semilla del datacenter) */}
      {showRack && (
        <group position={add(RACK_POS, pod)} scale={[1, Math.max(0.001, rackScale), 1]}>
          <Rack42U3D door={door} leds={leds} t={g} />
        </group>
      )}
      {showServer && (
        <group position={serverPos} scale={Math.max(0.001, serverPop)}>
          <Server8U3D
            lid={lid}
            modules={arrived}
            leds={leds}
            fanAngle={fanAngle * rp}
            t={g}
            moduleProps={(i) => ({ glow: stripGlow, heatsinkLift: heatsink(i), showDie: !migOn(i), heat: 0.3 * E(g, T.calor.consume, T.calor.calor) })}
          />
        </group>
      )}
      {Array.from({ length: 8 }, (_, i) =>
        migOn(i) ? (
          <MigSplit3D key={`mig${i}`} position={moduleB(i)} split={migSplit(i)} lit={migLit} walls={migWalls} colors={migColors} busy={busy} t={g} />
        ) : null,
      )}
      {!H && g >= T.nv.juntas && g < T.esc.s + 0.35 && <NvLinkMesh3D nodes={NV_NODES} hubs={NV_HUBS} progress={nvProg} stagger={0.4} flow={nvFlow} t={g} color={C.NVLINK} radius={0.0025} arc={0.06} glow={1.2} />}
      {!H && g >= T.nv.n900 && g < T.esc.s + 0.3 && (
        <FlowParticles3D paths={nvPaths} count={900} t={g} speed={3.5} trail={1} size={0.004} minPx={3} colors={["#ffffff", C.NVLINK]} density={1 - E(g, T.esc.s, T.esc.s + 0.3)} />
      )}
      {!H && g >= T.nv.siete && g < T.esc.s + 0.3 && (
        <>
          <LinkTube3D from={NET_FROM} to={NET_TO} arc={0.01} radius={0.0012} color={C.INTERNET} progress={netProg} glow={0.6 * netFlash} t={g} flow={3.5 / 7200} />
          <FlowParticles3D paths={[{ points: [NET_FROM, NET_TO] }]} count={1} t={g} speed={3.5 / 7200} size={0.006} minPx={4} colors={["#ffffff"]} />
          <group position={NET_TO}>
            <mesh>
              <boxGeometry args={[0.12, 0.03, 0.08]} />
              <meshStandardMaterial color="#2a2d34" metalness={0.3} roughness={0.5} />
            </mesh>
            {[-0.04, 0.04].map((x) => (
              <mesh key={x} position={[x, 0.045, -0.03]}>
                <cylinderGeometry args={[0.003, 0.003, 0.06, 8]} />
                <meshStandardMaterial color="#1b1d22" />
              </mesh>
            ))}
          </group>
        </>
      )}

      {/* calor: cable del cuarto, columna de calor, secadoras */}
      {roomCable > 0.001 && (
        <>
          <Cable3D points={ROOM_CABLE} grow={roomCable} heat={cableHeat} radius={0.03} />
          <FlowParticles3D paths={[{ points: ROOM_CABLE }]} count={120} t={g} speed={powerSpeed} size={0.03} colors={[C.POWER]} density={roomCable > 0.99 ? grid : 0} progress={roomCable} />
        </>
      )}
      {!H && g >= T.calor.y && g < T.pasillos.aire + 0.6 && (
        <FlowParticles3D paths={HEAT_COLUMN} count={300} t={g} speed={0.9} size={0.035} trail={0.5} density={E(g, T.calor.y, T.calor.y + 0.6) * (1 - E(g, T.pasillos.aire, T.pasillos.aire + 0.6))} />
      )}
      {dryersOn &&
        Array.from({ length: 7 }, (_, i) => (
          <group key={`d${i}`} position={dryerPos(i, g)} scale={Math.max(0.001, dryerScale(i))}>
            <HairDryer3D rotation={[-Math.PI / 2, 0, 0]} on={1} t={g} />
          </group>
        ))}
      {dryersOn && (
        <FlowParticles3D
          paths={Array.from({ length: 7 }, (_, i) => {
            const n = add(dryerPos(i, 0), DRYER_NOZZLE);
            return { points: [n, add(n, [0, 0.4, 0]), add(n, [0, 0.8, 0])] as V3[], colors: [C.HOT, "#ffb36b"] };
          })}
          count={280}
          t={g}
          speed={2.5}
          size={0.025}
          density={Math.min(...Array.from({ length: 7 }, (_, i) => dryerScale(i))) > 0.5 ? 1 : 0}
        />
      )}

      {/* aire: caos → orden, y lazo por el CRAC */}
      {airOn && (
        <group position={pod}>
          <FlowParticles3D paths={COLD_PATHS} count={1200} t={g} speed={0.9} size={0.035} trail={0.5} chaos={{ ...chaosBox, center: [0.35, 1.2, -1.0], amount: coldChaos }} density={airDensity} />
          <FlowParticles3D paths={HOT_PATHS} count={700} t={g} speed={0.9} size={0.035} trail={0.5} chaos={{ ...chaosBox, center: [0.35, 1.2, -1.0], amount: hotChaos }} density={airDensity} seed={7} />
          {g >= T.crac.saca && <FlowParticles3D paths={RETURN_PATHS} count={500} t={g} speed={0.9} size={0.035} trail={0.5} progress={returnProg} density={airDensity} seed={13} />}
        </group>
      )}
      {!H && g >= T.pasillos.encerrado && keep > 0.001 && (
        <group position={add(CONTAIN_POS, pod)} scale={[keep, keep, keep]}>
          <Containment3D build={containBuild} glow={E(g, T.pasillos.pasillo, T.pasillos.pasillo + 0.4)} />
        </group>
      )}
      {!H && g >= T.crac.aire && keep > 0.001 && (
        <group position={add(add(CRAC_POS, pod), [0, -2.2 * (1 - cracRise), 0])} scale={[keep, keep, keep]}>
          <Crac3D cutaway={E(g, T.crac.precision, T.crac.precision + 0.4)} fan={fanAngle * rp} coil={E(g, T.crac.saca, T.crac.saca + 0.8)} display={1} power={rp} />
        </group>
      )}
      {!H && g >= T.crac.saca && keep * ductsOut > 0.001 && (
        <group position={pod}>
          <Duct3D points={DUCT_ROOM} grow={E(g, T.crac.saca, T.crac.saca + 0.4) * keep * ductsOut} radius={0.12} />
        </group>
      )}

      {/* ruido y luz */}
      {noiseActive > 0 && <PulseRings3D at={add([0.35, 1.0, -0.97], pod)} t={g} start={noiseStart} shape="shell" color={loud ? "#ff4f8b" : C.NOISE} period={loud ? 0.25 : 0.45} maxRadius={loud ? 6 : lift > 0.5 ? 2 : 3.5} active={noiseActive} />}
      {!H && g >= T.luz.kilovatios && g < T.luz.kilovatios + 2 && <SparkBurst3D at={HOUSE_BREAKER} t={g} start={T.luz.kilovatios} count={25} repeat={{ every: 0.18, times: 5 }} />}
      {!H && g >= T.luz.luz && g < T.luz.luz + 2.5 && <SparkBurst3D at={HOUSE_BREAKER} t={g} start={T.luz.luz} count={160} speed={3.5} floorY={0} />}

      {/* calle, condensadora, ducto de escape */}
      {streetLine > 0.001 && (
        <>
          <Cable3D points={STREET_LINE} grow={streetLine} radius={0.07} />
          {g >= T.sotano.electrica && <FlowParticles3D paths={[{ points: STREET_LINE }]} count={160} t={g} speed={2.5} size={0.1} minPx={5} colors={[C.POWER]} density={streetOn * keep} />}
        </>
      )}
      {condenser > 0.001 && (
        <group position={CONDENSER_POS} scale={condenser}>
          <Condenser3D fan={2 * Math.PI * 4 * g} heat={1} />
        </group>
      )}
      {exhaust > 0.001 && (
        <>
          <Duct3D points={EXHAUST_DUCT} grow={exhaust} radius={0.2} square heat={0.4} />
          {g >= T.sotano.calor && <FlowParticles3D paths={[{ points: EXHAUST_DUCT }]} count={220} t={g} speed={2} size={0.1} minPx={4} colors={[C.HOT, "#ffb36b"]} density={keep * rp} />}
        </>
      )}

      {/* UPS, transferencia, generador */}
      {upsIn > 0.001 &&
        UPS_POS.map((p, i) => (
          <group key={`ups${i}`} position={add(p, [-1.5 * (1 - E(g, T.ups.pones + 0.08 * i, T.ups.pones + 0.08 * i + 0.4)), 0, 0])} scale={keep}>
            <UpsCabinet3D charge={upsCharge} active={1} mode={battery ? "battery" : "online"} t={g} />
          </group>
        ))}
      {upsIn > 0.001 && (
        <group position={ATS_POS} scale={upsIn}>
          <TransferSwitch3D source={atsSource} t={g} />
        </group>
      )}
      {upsIn > 0.99 && keep > 0.01 && (
        <>
          <FlowParticles3D paths={[{ points: ATS_TO_UPS }]} count={60} t={g} speed={1.6} size={0.08} minPx={4} colors={[battery ? C.BATTERY : C.POWER]} density={battery ? 0 : rp} />
          <FlowParticles3D paths={[{ points: UPS_TO_RACK }]} count={60} t={g} speed={1.6} size={0.08} minPx={4} colors={[battery ? C.BATTERY : C.POWER]} density={rp} seed={3} />
        </>
      )}
      {genDrop > 0.001 && keep > 0.001 && (
        <group position={add(GENERATOR_POS, [0, 3 * (1 - genDrop) + genBounce, 0])} scale={keep}>
          <DieselGenerator3D run={genRun} start={T.ups.arranca} t={g} />
        </group>
      )}
      {!H && g >= T.ups.planta && keep > 0.001 && <Cable3D points={GEN_LINE} grow={E(g, T.ups.planta, T.ups.planta + 0.6) * keep} radius={0.06} />}
      {!H && g >= T.ups.arranca && g < T.slo.s + 0.6 && <FlowParticles3D paths={[{ points: GEN_LINE }]} count={140} t={g} speed={2.5} size={0.1} minPx={5} colors={[C.POWER]} density={genRun} />}
      {!H && g >= T.ups.arranca && g < T.slo.s + 4 && (
        <SmokePuffs3D at={add(GENERATOR_POS, UTILITY.GENERATOR.exhaust as V3)} t={g} start={T.ups.arranca} end={T.slo.s + 1.6} burst={{ at: T.ups.arranca, count: 10, darkness: 1 }} color="#6b6f78" />
      )}

      {/* datacenter */}
      {hallOn && <RackHall3D origin={RACK_B} reveal={reveal} lights={hallLights} t={g} aisles={1} building={building} campus={building} />}

      <PostFX
        t={g}
        bloom={isHall ? { strength: 0.45 + (bloomStrength - 0.85), threshold: 1.0 } : { strength: bloomStrength }}
        tiltShift={{ focusY: 1000, band, blur }}
        haze={haze}
        thermal={thermalPass}
        vignette={vignette}
        exposure={exposure}
        whiteout={whiteout}
      />
    </Stage3D>
  );
};

const HOUSE_BREAKER: V3 = [3.42, 1.55, -2.5];

// ═══════════════ Rótulos 2D (fuera de cualquier transform; anclados con projectToScreen) ═══════════════
const clampPt = (p: { x: number; y: number }, dx = 0, dy = 0) => ({ x: Math.min(910, Math.max(90, p.x + dx)), y: Math.min(1480, Math.max(560, p.y + dy)) });
const svgFull: React.CSSProperties = { position: "absolute", inset: 0, overflow: "visible" };

const Formula: React.FC<{ y: number; at: number; children: React.ReactNode; size?: number; color?: string }> = ({ y, at, children, size = 50, color }) => {
  const { frame } = useScene();
  const t = useTheme();
  const o = ease(frame, [at, at + 8]);
  if (frame < at) return null;
  return (
    <div style={{ position: "absolute", left: 60, right: 150, top: y, textAlign: "center", fontFamily: fonts.mono, fontSize: size, fontWeight: 600, color: color ?? t.fg, opacity: o, transform: `translateY(${(1 - o) * 16}px)`, textShadow: "0 4px 18px rgba(0,0,0,.95)" }}>
      {children}
    </div>
  );
};

/** Etiqueta con línea guía hasta un punto 3D proyectado. */
const Pin: React.FC<{ p: V3; cam: Cam3D; text: string; at: number; dx?: number; dy?: number; color?: string; size?: number }> = ({ p, cam, text, at, dx = 160, dy = -90, color, size = 28 }) => {
  const { frame } = useScene();
  const t = useTheme();
  if (frame < at) return null;
  const s = projectToScreen(p, cam);
  const a = clampPt(s);
  const b = clampPt(s, dx, dy);
  const o = ease(frame, [at, at + 8]);
  return (
    <>
      <svg width={1080} height={1920} style={{ ...svgFull, opacity: o }}>
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={alpha(color ?? t.fg, 0.75)} strokeWidth={2} strokeDasharray="5 6" />
        <circle cx={a.x} cy={a.y} r={6} fill={color ?? t.fg} />
      </svg>
      <MonoLabel x={b.x} y={b.y - 22} text={text} at={at} align="center" size={size} dot={color ?? t.accent} />
    </>
  );
};

/** Placa oscura detrás de números/fórmulas cuando el fondo es claro o colorido. */
const Plate: React.FC<{ x0: number; y0: number; x1: number; y1: number; o?: number }> = ({ x0, y0, x1, y1, o = 1 }) => (
  <div style={{ position: "absolute", left: x0, top: y0, width: x1 - x0, height: y1 - y0, borderRadius: 24, background: "rgba(7,8,12,.6)", opacity: o }} />
);

const Avatar: React.FC<{ x: number; y: number; color: string; s?: number; o?: number }> = ({ x, y, color, s = 1, o = 1 }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`} opacity={o}>
    <circle cx={0} cy={-18} r={14} fill={color} />
    <path d="M-24,22 C-22,0 22,0 24,22 Z" fill={color} />
  </g>
);

const useSceneCam = () => {
  const sc = useScene();
  const g = sc.globalFrame / FPS;
  const cam = useWorldCam(g);
  return { ...sc, g, cam };
};

// ═══════════════ Escenas ═══════════════
export const Hook: React.FC = () => {
  const { g, w, cam } = useSceneCam();
  return (
    <>
      <World g={g} />
      <Pin p={add(PC_POS, HW.PC.gpuBar as V3)} cam={cam} text="GPU" at={w("gpu")} dx={170} dy={-120} size={40} />
      <Verdict x={clampPt(projectToScreen(add(PC_POS, [0, 0.6, 0]), cam)).x} y={clampPt(projectToScreen(add(PC_POS, [0, 0.6, 0]), cam)).y - 60} at={w("perfecto")} kind="yes" size={120} />
      <Sfx name="pop" at={w("gamer")} volume={0.3} />
    </>
  );
};

export const Rentar: React.FC = () => {
  const { g, w, cam, frame } = useSceneCam();
  const t = useTheme();
  const tc = w("cada");
  const pc0 = clampPt(projectToScreen(add(PC_POS, [0, 0.5, 0]), cam), -190, -60);
  const pc = { x: Math.min(820, pc0.x), y: pc0.y };
  const T = useTimes();
  return (
    <>
      <World g={g} />
      <Tag x={pc.x} y={pc.y} text="$ / hora" at={w("rentarla")} color={t.accent3} size={34} />
      {Array.from({ length: 8 }, (_, i) => (
        <Sfx key={i} name="tap" at={Math.round((T.rentar.ocho + 0.1 * i + 0.32 - T.rentar.s) * FPS)} volume={0.22} />
      ))}
      <MonoLabel x={540} y={1240} text="H100 × 8" at={w("h100")} align="center" size={34} dot={t.accent} />
      {frame < tc && <Counter x={540} y={1360} from={0} to={30000} at={w("30")} len={16} prefix="$" size={110} label="cada una" locale="fr-FR" />}
      {frame >= tc && <Counter x={540} y={1360} from={30000} to={240000} at={tc} len={10} prefix="$" suffix="+" size={110} label="total" locale="fr-FR" />}
    </>
  );
};

export const Rack: React.FC = () => {
  const { g, w, cam, frame } = useSceneCam();
  const t = useTheme();
  const pc = clampPt(projectToScreen(add(PC_POS, [0, 0.55, 0]), cam));
  const tu = w("8u");
  const base = projectToScreen(add(SERVER_STAGE, [0.22, 0, 0.4]), cam);
  const top = projectToScreen(add(SERVER_STAGE, [0.22, HW.SERVER.size[1], 0.4]), cam);
  const o = ease(frame, [tu, tu + 8]) * (1 - ease(frame, [w("atornillado"), w("atornillado") + 6]));
  return (
    <>
      <World g={g} />
      {frame < w("van") && <Verdict x={pc.x} y={pc.y - 40} at={w("torre")} kind="no" size={110} />}
      <svg width={1080} height={1920} style={{ ...svgFull, opacity: o }}>
        <line x1={base.x + 30} y1={base.y} x2={top.x + 30} y2={top.y} stroke={t.accent3} strokeWidth={4} />
        <line x1={base.x + 18} y1={base.y} x2={base.x + 42} y2={base.y} stroke={t.accent3} strokeWidth={4} />
        <line x1={top.x + 18} y1={top.y} x2={top.x + 42} y2={top.y} stroke={t.accent3} strokeWidth={4} />
      </svg>
      {o > 0 && <MonoLabel x={Math.min(880, top.x + 60)} y={(base.y + top.y) / 2} text="8U · 35,6 cm" at={tu} size={28} color={t.accent3} />}
      <MonoLabel x={540} y={1330} text="rack · 42U" at={w("rack")} align="center" size={34} dot={t.accent} />
      <Sfx name="pop" at={w("van")} volume={0.25} />
      <Sfx name="click" at={tu} volume={0.3} />
      <Sfx name="click" at={w("atornillado") + 9} volume={0.3} />
      <Sfx name="click" at={w("atornillado") + 21} volume={0.3} />
      <Sfx name="ding" at={w("rack")} volume={0.3} />
    </>
  );
};

export const Calor: React.FC = () => {
  const { g, w, frame } = useSceneCam();
  const t = useTheme();
  const tv = w("vatio");
  const T = useTimes();
  const amb = g < T.calor.calor ? 0.12 : L(g, T.calor.calor, 18.4, 0.12, 0.5);
  const hud = ease(frame, [tv, tv + 10]);
  return (
    <>
      <World g={g} />
      {frame >= tv - 6 && <Plate x0={150} y0={1230} x1={930} y1={1490} o={ease(frame, [tv - 6, tv + 4])} />}
      <Counter x={540} y={1330} from={0} to={10} at={w("10") - 4} len={14} suffix=" kW" size={120} label="de consumo" locale="fr-FR" />
      {frame >= tv && (
        <>
          <svg width={1080} height={1920} style={{ ...svgFull, opacity: hud }}>
            {[
              [80, 560, 1, 1],
              [1000, 560, -1, 1],
              [80, 1480, 1, -1],
              [1000, 1480, -1, -1],
            ].map(([x, y, sx, sy], i) => (
              <path key={i} d={`M${x},${y + 60 * sy} L${x},${y} L${x + 60 * sx},${y}`} fill="none" stroke="#ffffff" strokeOpacity={0.7} strokeWidth={4} />
            ))}
          </svg>
          <MonoLabel x={120} y={600} text="● TÉRMICA" at={tv} size={26} color="#ffffff" />
          <ThermalScale x={110} y={760} height={520} value={amb} at={tv} />
        </>
      )}
      <Formula y={1420} at={w("secadoras")} size={46}>
        7 × 1,5 kW ≈ 10 kW
      </Formula>
      <Sfx name="glitch" at={tv} volume={0.3} />
      <Sfx name="pop" at={w("siete")} volume={0.2} />
    </>
  );
};

export const Pasillos: React.FC = () => {
  const { g, w, cam } = useSceneCam();
  const t = useTheme();
  const T = useTimes();
  const lift = E(g, T.sotano.bajas + 0.16, T.sotano.sotano + 0.35);
  return (
    <>
      <World g={g} />
      <Pin p={[0.35, 1.2, -0.43 - 3 * lift * 0]} cam={cam} text="FRÍO" at={w("frio")} dx={-180} dy={-60} color={C.COLD} size={32} />
      <Pin p={[0.35, 1.2, -1.5]} cam={cam} text="CALIENTE" at={w("caliente")} dx={170} dy={-80} color={C.HOT} size={32} />
      <MonoLabel x={540} y={1360} text="pasillo caliente" at={w("pasillo")} align="center" size={34} dot={C.HOT} />
      <Sfx name="glitch" at={w("ordenas")} volume={0.25} />
      <Sfx name="click" at={w("encerrado")} volume={0.3} />
      <Sfx name="click" at={w("encerrado") + 7} volume={0.3} />
      <Sfx name="click" at={w("encerrado") + 14} volume={0.3} />
    </>
  );
};

export const Crac: React.FC = () => {
  const { g, w, cam, frame } = useSceneCam();
  return (
    <>
      <World g={g} />
      <Pin p={[1.8, 1.9, -2.05]} cam={cam} text="aire de precisión" at={w("precision")} dx={-200} dy={-110} color={C.COLD} />
      {frame >= w("tres") - 6 && <Plate x0={130} y0={1210} x1={950} y1={1490} />}
      <Counter x={540} y={1300} from={2} to={2.9} decimals={1} at={w("tres") - 4} len={10} prefix="≈ " suffix=" toneladas" size={92} label="de refrigeración" locale="fr-FR" />
      <Formula y={1395} at={w("35")} size={42}>
        10,2 kW × 3 412
      </Formula>
      <Formula y={1450} at={w("btu")} size={42} color={C.COLD}>
        = 34 800 BTU/h
      </Formula>
      <Sfx name="whoosh" at={w("aire")} volume={0.3} />
    </>
  );
};

export const Luz: React.FC = () => {
  const { g, w, frame } = useSceneCam();
  const t = useTheme();
  const td = w("dos");
  const grow = ease(frame, [td + 6, td + 30]);
  const over = grow > 0.25;
  const tr = w("ruido");
  return (
    <>
      <World g={g} />
      {frame >= td && <Plate x0={90} y0={1255} x1={950} y1={1465} o={1 - ease(frame, [tr - 4, tr + 4])} />}
      {frame >= td && (
        <svg width={1080} height={1920} style={{ ...svgFull, opacity: 1 - ease(frame, [tr - 4, tr + 4]) }}>
          <text x={120} y={1300} fill={t.fg} fontFamily={fonts.mono} fontSize={28}>circuito de casa ≈ 2 kW</text>
          <rect x={120} y={1315} width={160} height={30} rx={6} fill={t.accent} />
          <line x1={280} x2={280} y1={1300} y2={1440} stroke={t.fg} strokeOpacity={0.6} strokeDasharray="6 6" strokeWidth={3} />
          <text x={120} y={1395} fill={t.fg} fontFamily={fonts.mono} fontSize={28}>servidor 10 kW</text>
          <rect x={120} y={1410} width={30 + 770 * grow} height={30} rx={6} fill={over ? t.bad : t.accent3} />
          {grow > 0.95 && (
            <text x={905} y={1436} fill="#ffffff" fontFamily={fonts.mono} fontSize={30} fontWeight={700} textAnchor="end">
              ×5
            </text>
          )}
        </svg>
      )}
      {frame >= tr && (
        <>
          <Wave x={540} y={1360} w={700} amp={70} color="#ff4f8b" draw={ease(frame, [tr, tr + 8])} gain={1} />
          <MonoLabel x={540} y={1460} text="ruido" at={tr} align="center" size={30} color="#ff4f8b" />
        </>
      )}
      <Sfx name="zap" at={w("luz")} volume={0.35} />
      <Sfx name="boom" at={w("luz") + 1} volume={0.4} />
      <Sfx name="glitch" at={tr} volume={0.3} />
    </>
  );
};

export const Sotano: React.FC = () => {
  const { g, w, cam } = useSceneCam();
  return (
    <>
      <World g={g} />
      <Pin p={[-5.8, -1.0, 2.5]} cam={cam} text="línea propia" at={w("linea")} dx={60} dy={-140} color={C.POWER} />
      <Pin p={[-3.75, 0.6, 1.9]} cam={cam} text="ducto de calor" at={w("ducto")} dx={120} dy={-140} color={C.HOT} />
      <Sfx name="whoosh" at={w("bajas")} volume={0.3} />
    </>
  );
};

export const Ups: React.FC = () => {
  const { g, w, cam, frame } = useSceneCam();
  const t = useTheme();
  const T = useTimes();
  const tc = w("clientes");
  const back = Math.round((T.ups.clientes + 0.38 - T.ups.s) * FPS);
  const tu = w("ups");
  const red = frame >= tc && frame < back;
  const rackTop = clampPt(projectToScreen(add(RACK_B, [0, 2.0, 0]), cam));
  const av = [
    { x: 300, y: 640 },
    { x: 540, y: 610 },
    { x: 780, y: 640 },
  ];
  const level = g < T.ups.ups ? 1 : g < T.ups.arranca ? L(g, T.ups.ups, T.ups.arranca, 1, 0.6) : L(g, T.ups.arranca, T.ups.arranca + 1.5, 0.6, 0.75);
  return (
    <>
      <World g={g} />
      {frame < w("clientes") + 12 && <MonoLabel x={540} y={1300} text="1 s" at={w("segundo")} align="center" size={60} color={t.bad} />}
      {frame >= w("tumba") - 6 && (
        <svg width={1080} height={1920} style={svgFull}>
          {av.map((a, i) => (
            <g key={i}>
              <line x1={a.x} y1={a.y + 30} x2={rackTop.x} y2={rackTop.y} stroke={red ? t.bad : t.good} strokeOpacity={0.5} strokeWidth={2} strokeDasharray="6 8" />
              <Avatar x={a.x} y={a.y} color={red ? t.bad : t.good} o={ease(frame, [w("tumba") - 6 + i * 3, w("tumba") + i * 3])} />
            </g>
          ))}
        </svg>
      )}
      {frame < back &&
        av.map((a, i) => <Verdict key={i} x={a.x} y={a.y - 70} at={tc + i * 3} kind="no" size={70} sfx={i === 0} />)}
      {frame >= tu && <Battery x={200} y={1350} scale={0.55} level={level} charging={g >= T.ups.arranca ? "in" : "out"} />}
      {frame >= w("sola") && <ProgressRing x={760} y={1330} r={90} at={w("sola")} len={20} color={t.accent3} label="arranque ≈ 10 s" />}
      <Sfx name="glitch" at={w("apagon")} volume={0.3} />
      <Sfx name="whoosh" at={w("pones")} volume={0.25} />
      <Sfx name="boom" at={w("arranca")} volume={0.35} />
    </>
  );
};

export const Slo: React.FC = () => {
  const { g, w, frame } = useSceneCam();
  const t = useTheme();
  const tn = w("nueve");
  const strip = ease(frame, [tn, tn + 12]);
  const zoom = ease(frame, [tn + 10, tn + 22]);
  const cols = 52;
  const cell = 13;
  const x0 = 540 - (cols * cell) / 2;
  return (
    <>
      <World g={g} />
      {frame >= w("99") - 6 && <Plate x0={110} y0={620} x1={970} y1={900} o={ease(frame, [w("99") - 6, w("99") + 2])} />}
      <Counter x={540} y={760} from={90} to={99.9} decimals={1} at={w("99") - 4} len={20} suffix=" %" size={190} label="disponibilidad" locale="fr-FR" />
      <Formula y={1190} at={w("menos")} size={44}>
        8 760 h × 0,1 % = 8,76 h
      </Formula>
      {frame >= tn && (
        <svg width={1080} height={1920} style={{ ...svgFull, opacity: strip }}>
          {Array.from({ length: cols * 7 }, (_, k) => {
            const c = Math.floor(k / 7);
            const r = k % 7;
            const bad = c === 33 && r === 3;
            return <rect key={k} x={x0 + c * cell} y={1345 + r * cell} width={cell - 3} height={cell - 3} rx={2} fill={bad ? t.bad : alpha(t.good, 0.35)} />;
          })}
          <g opacity={zoom}>
            <line x1={x0 + 33 * cell + 5} y1={1345 + 3 * cell + 5} x2={850} y2={1290} stroke={t.bad} strokeWidth={2} />
            <rect x={790} y={1230} width={120} height={60} rx={8} fill="none" stroke={t.bad} strokeWidth={3} />
            <rect x={795} y={1235} width={110 * 0.365} height={50} rx={5} fill={t.bad} />
          </g>
          <text x={540} y={1460} fill={t.muted} fontFamily={fonts.mono} fontSize={24} textAnchor="middle" opacity={zoom}>
            8,76 h ≈ 0,4 días al año
          </text>
        </svg>
      )}
      <Sfx name="ding" at={w("99") + 20} volume={0.25} />
    </>
  );
};

export const Mig: React.FC = () => {
  const { g, w, cam, frame } = useSceneCam();
  const t = useTheme();
  const tc = w("clientes");
  const tg = w("gpus");
  const tk = w("kubernetes");
  const T = useTimes();
  const xs = MIG_COLORS.map((_, i) => 140 + (720 * i) / 6);
  const split = E(g, T.mig.parte, T.mig.parte + 0.45);
  const walls = E(g, T.mig.aisladas, T.mig.aisladas + 0.3);
  const anchors = migSliceAnchors(split, walls).map((a) => projectToScreen(add(moduleB(1), a as V3), cam));
  const draw = ease(frame, [tg, tg + 10]);
  return (
    <>
      <World g={g} />
      <svg width={1080} height={1920} style={svgFull}>
        {frame >= tg &&
          xs.map((x, i) => {
            const a = clampPt(anchors[i]);
            return <line key={`l${i}`} x1={x} y1={690} x2={x + (a.x - x) * draw} y2={690 + (a.y - 690) * draw} stroke={MIG_COLORS[i]} strokeWidth={3} strokeOpacity={0.85} />;
          })}
        {frame >= tc && xs.map((x, i) => <Avatar key={i} x={x} y={640} color={MIG_COLORS[i]} s={0.9} o={ease(frame, [tc + i * 2, tc + i * 2 + 6])} />)}
      </svg>
      {frame >= tk &&
        xs.map((x, i) => (
          <div key={`p${i}`} style={{ position: "absolute", left: x - 46, top: 700, width: 92, textAlign: "center", fontFamily: fonts.mono, fontSize: 20, color: MIG_COLORS[i], opacity: ease(frame, [tk + i, tk + i + 6]), textShadow: "0 2px 8px #000" }}>
            ${((1.2 + 0.37 * i) * (g - T.mig.kubernetes) * 1.9 + 0.4 * i).toFixed(2).replace(".", ",")}
          </div>
        ))}
      <MonoLabel x={540} y={1400} text="8 × 7 = 56 GPUs" at={w("h100")} align="center" size={34} dot={t.accent} />
      <MonoLabel x={540} y={1460} text="Kubernetes · cobra por hora" at={tk} align="center" size={26} color={t.accent3} />
      <Sfx name="pop" at={w("parte")} volume={0.3} />
      <Sfx name="zap" at={w("aisladas")} volume={0.2} />
      <Sfx name="success" at={w("cobra")} volume={0.3} />
    </>
  );
};

export const Nvlink: React.FC = () => {
  const { g, w, cam, frame } = useSceneCam();
  const t = useTheme();
  const tu = w("uno");
  const net = clampPt(projectToScreen(mix(NET_FROM, NET_TO, 0.5), cam));
  return (
    <>
      <World g={g} />
      {frame >= tu && (
        <svg width={1080} height={1920} style={svgFull}>
          <Avatar x={540} y={640} color={C.COLD} s={1.4} o={ease(frame, [tu, tu + 8])} />
        </svg>
      )}
      {frame >= w("900") - 6 && <Plate x0={130} y0={1230} x1={950} y1={1490} />}
      <Counter x={540} y={1320} from={0} to={900} at={w("900") - 4} len={16} suffix=" GB/s" size={110} label="entre las 8 GPUs" locale="fr-FR" />
      <Counter x={540} y={1440} from={1} to={7200} at={w("siete") - 2} len={18} prefix="× " size={80} locale="fr-FR" />
      <MonoLabel x={Math.min(700, net.x + 30)} y={Math.min(1180, net.y - 150)} text="tu internet · 1 Gb/s" at={w("siete") + 6} align="center" size={24} color={C.INTERNET} dot={C.INTERNET} />
      <Sfx name="riser" at={w("900") - 10} volume={0.25} />
    </>
  );
};

export const Escala: React.FC = () => {
  const { g, w } = useSceneCam();
  const t = useTheme();
  return (
    <>
      <World g={g} />
      <Counter x={540} y={1320} from={1} to={1000} at={w("mil")} len={30} size={120} label="racks" locale="fr-FR" />
      <MonoLabel x={540} y={1440} text="8 000 GPUs" at={w("felicidades")} align="center" size={36} dot={t.accent} />
      <Sfx name="riser" at={w("mil")} volume={0.25} />
      <Sfx name="boom" at={w("datacenter")} volume={0.3} />
    </>
  );
};

export const Loop: React.FC = () => {
  const { g } = useSceneCam();
  const T = useTimes();
  const t = useTheme();
  const tl = useTimeline();
  const lastEnd = tl.beats[tl.beats.length - 1].end;
  return (
    <>
      <World g={g} />
      {/* los subtítulos studio ponen este degradado arriba mientras hay texto; al acabar la frase lo mantenemos
          para que el último frame sea igual al frame 0 del gancho (que sí tiene subtítulo) */}
      {g >= lastEnd && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 330 + 200, background: `linear-gradient(180deg, ${alpha(t.bg, 0.92)} 0%, ${alpha(t.bg, 0.75)} 55%, transparent 100%)` }} />
      )}
      <Sfx name="whoosh" at={0} volume={0.3} />
      <Sfx name="swoosh" at={Math.round((hookFrom(T) - T.loop.s) * FPS)} volume={0.25} />
    </>
  );
};
