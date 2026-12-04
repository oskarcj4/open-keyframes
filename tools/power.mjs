#!/usr/bin/env node
// Perfil de potencia: cuánto de tu PC usa open-keyframes al renderizar.
//
//   node tools/power.mjs                 → muestra tu hardware, el perfil actual y qué haría cada nivel
//   node tools/power.mjs --set power=max gpu=auto concurrency=auto
//   node tools/power.mjs --json          → perfil resuelto (lo usan render.mjs y voice.py)
//
// Se guarda en ok.config.json (raíz del repo, no se sube a git). Variables que mandan sobre el archivo:
//   OK_POWER=eco|balanced|max   OK_GPU=auto|on|off   OK_CONCURRENCY=auto|<n>|<n>%
//
// Por qué existe: un render de 3D a 1080x1920 puede comerse la PC entera. Cada quien decide
// si quiere seguir usando la compu mientras renderiza (eco) o exprimirla al máximo (max).
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CONFIG_PATH = path.join(ROOT, "ok.config.json");

/**
 * Qué cambia cada nivel. `share` = fracción de núcleos lógicos para pestañas de render en paralelo.
 * quality = lo que ve el kit dentro del video (supersampling 3D, sombras, partículas, motion blur).
 */
export const LEVELS = {
  eco: {
    label: "eco — la PC sigue usable mientras renderiza",
    share: 0.25,
    x264: "veryfast",
    crf: 20,
    jpeg: 85,
    whisper: { model: "base", gpu: false },
    quality: { dpr: 1, shadowMap: 1024, envMap: false, particles: 0.6, motionBlur: 0 },
  },
  balanced: {
    label: "equilibrado — rápido sin congelar la PC (por defecto)",
    share: 0.5,
    x264: "medium",
    crf: 18,
    jpeg: 92,
    whisper: { model: "small", gpu: true },
    quality: { dpr: 1.5, shadowMap: 2048, envMap: true, particles: 1, motionBlur: 0 },
  },
  max: {
    label: "máximo — exprime CPU y GPU (la PC se pone lenta mientras tanto)",
    share: 0.75,
    x264: "slow",
    crf: 16,
    jpeg: 95,
    whisper: { model: "medium", gpu: true },
    quality: { dpr: 2, shadowMap: 4096, envMap: true, particles: 1.6, motionBlur: 3 },
  },
};

const DEFAULTS = { power: "balanced", gpu: "auto", concurrency: "auto" };

const detectGpu = () => {
  if (process.platform === "darwin") return { kind: "apple", name: "GPU integrada (Metal)" };
  try {
    const out = execSync("nvidia-smi --query-gpu=name,memory.total --format=csv,noheader", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim()
      .split("\n")[0];
    if (out) {
      const [name, mem] = out.split(",").map((s) => s.trim());
      return { kind: "nvidia", name, vram: mem };
    }
  } catch {}
  if (process.platform === "win32") return { kind: "windows", name: "GPU del escritorio (ANGLE/D3D)" };
  return { kind: "none", name: "no detectada" };
};

export const hardware = () => {
  const cores = os.availableParallelism?.() ?? os.cpus().length;
  return {
    platform: process.platform,
    cpu: os.cpus()[0]?.model?.trim() ?? "?",
    cores,
    ramGB: +(os.totalmem() / 2 ** 30).toFixed(1),
    freeGB: +(os.freemem() / 2 ** 30).toFixed(1),
    gpu: detectGpu(),
  };
};

export const readConfig = () => {
  let file = {};
  if (existsSync(CONFIG_PATH)) {
    try {
      file = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
    } catch (e) {
      console.error(`⚠ ok.config.json no es JSON válido (${e.message}); uso valores por defecto`);
    }
  }
  const env = process.env;
  return {
    power: env.OK_POWER ?? file.power ?? DEFAULTS.power,
    gpu: env.OK_GPU ?? file.gpu ?? DEFAULTS.gpu,
    concurrency: env.OK_CONCURRENCY ?? file.concurrency ?? DEFAULTS.concurrency,
    configured: existsSync(CONFIG_PATH),
  };
};

/** Junta config + hardware y decide números concretos. */
export const resolvePower = (cfg = readConfig(), hw = hardware()) => {
  const level = LEVELS[cfg.power] ? cfg.power : "balanced";
  const L = LEVELS[level];
  const gpuDetected = hw.gpu.kind !== "none";
  const useGpu = cfg.gpu === "on" ? true : cfg.gpu === "off" ? false : gpuDetected;
  const notes = [];

  let conc;
  const c = String(cfg.concurrency);
  if (c === "auto") conc = Math.round(hw.cores * L.share);
  else if (c.endsWith("%")) conc = Math.round((hw.cores * parseFloat(c)) / 100);
  else conc = parseInt(c, 10);
  if (!Number.isFinite(conc) || conc < 1) conc = 1;
  if (conc > hw.cores) {
    notes.push(`concurrencia ${conc} > ${hw.cores} núcleos: la bajo a ${hw.cores}`);
    conc = hw.cores;
  }
  // Memoria por pestaña de render: ~0.5 GB base + el lienzo 3D, que crece con dpr² (x2 = 4 veces los
  // píxeles) y se multiplica con motion blur (cada muestra es otra copia de la escena con su WebGL).
  // Medido: con dpr 2 + motion blur 5 y 7 pestañas, una PC de 16 GB (6 GB libres) se quedó sin RAM y Linux
  // empieza a matar procesos. Este límite se aplica SIEMPRE (también con concurrency fija):
  // pasarse no acelera nada, solo cambia "lento" por "el sistema mata procesos". OK_FORCE=1 lo salta.
  {
    const q = L.quality;
    const dpr = useGpu ? q.dpr : 1;
    const mb = useGpu ? q.motionBlur : 0;
    const perTab = 0.5 + 0.1 * dpr * dpr * (1 + 0.3 * mb); // medido: 1 pestaña max (x2, blur 3) ≈ +0.5 GB; margen x2
    // RAM disponible ahora (en Linux, MemAvailable), dejando 1.5 GB para el sistema y el agente.
    const budget = Math.min(hw.ramGB * 0.6, hw.freeGB - 1.5);
    const byRam = Math.max(1, Math.floor(budget / perTab));
    if (conc > byRam && !process.env.OK_FORCE) {
      notes.push(`RAM: ${hw.freeGB} GB libres, ~${perTab.toFixed(1)} GB por pestaña → limito a ${byRam} pestaña(s) para no quedarte sin memoria (OK_FORCE=1 para saltarlo)`);
      conc = byRam;
    }
  }

  // Sin GPU, el 3D por software es caro: bajamos la calidad 3D aunque pidan "max".
  const quality = { ...L.quality };
  if (!useGpu) {
    quality.dpr = 1;
    quality.shadowMap = Math.min(quality.shadowMap, 1024);
    quality.motionBlur = 0;
    if (level !== "eco") notes.push("sin GPU: 3D a dpr 1 y sin motion blur (por software sería 5-10x más lento)");
  }

  return {
    level,
    label: L.label,
    gpu: useGpu,
    gpuDetected,
    gpuName: hw.gpu.name,
    concurrency: conc,
    x264: L.x264,
    crf: L.crf,
    jpeg: L.jpeg,
    whisper: { model: L.whisper.model, device: useGpu && L.whisper.gpu && hw.gpu.kind === "nvidia" ? "cuda" : "cpu" },
    quality: { level, ...quality },
    configured: cfg.configured,
    notes,
  };
};

const main = () => {
  const args = process.argv.slice(2);
  if (args.includes("--json")) {
    process.stdout.write(JSON.stringify(resolvePower()));
    return;
  }
  const i = args.indexOf("--set");
  if (i !== -1) {
    const cur = existsSync(CONFIG_PATH) ? JSON.parse(readFileSync(CONFIG_PATH, "utf8")) : { ...DEFAULTS };
    for (const kv of args.slice(i + 1)) {
      const [k, v] = kv.split("=");
      if (!["power", "gpu", "concurrency"].includes(k)) {
        console.error(`clave desconocida: ${k} (usa power, gpu, concurrency)`);
        process.exit(1);
      }
      if (k === "power" && !LEVELS[v]) {
        console.error(`power debe ser: ${Object.keys(LEVELS).join(" | ")}`);
        process.exit(1);
      }
      if (k === "gpu" && !["auto", "on", "off"].includes(v)) {
        console.error("gpu debe ser: auto | on | off");
        process.exit(1);
      }
      cur[k] = v;
    }
    writeFileSync(CONFIG_PATH, JSON.stringify(cur, null, 2) + "\n");
    console.log(`✓ guardado en ok.config.json: ${JSON.stringify(cur)}`);
  }

  const hw = hardware();
  const r = resolvePower(readConfig(), hw);
  console.log(`\nHardware`);
  console.log(`  CPU   ${hw.cpu}  (${hw.cores} hilos)`);
  console.log(`  RAM   ${hw.ramGB} GB  (${hw.freeGB} GB libres ahora)`);
  console.log(`  GPU   ${hw.gpu.name}${hw.gpu.vram ? `  ${hw.gpu.vram}` : ""}`);
  console.log(`\nPerfil ${r.configured ? "(ok.config.json)" : "(sin configurar: valores por defecto)"}`);
  console.log(`  nivel          ${r.label}`);
  console.log(`  GPU            ${r.gpu ? "sí" : "no"}${r.gpuDetected ? "" : " (no detectada)"}`);
  console.log(`  paralelismo    ${r.concurrency} pestañas de render a la vez`);
  console.log(`  3D             supersampling x${r.quality.dpr}, sombras ${r.quality.shadowMap}px, reflejos ${r.quality.envMap ? "sí" : "no"}, motion blur ${r.quality.motionBlur || "no"}`);
  console.log(`  codificación   x264 ${r.x264}, CRF ${r.crf}`);
  console.log(`  whisper        ${r.whisper.model} en ${r.whisper.device}`);
  for (const n of r.notes) console.log(`  ⚠ ${n}`);
  console.log(`\nCambiar:  node tools/power.mjs --set power=eco|balanced|max gpu=auto|on|off concurrency=auto|<n>|<n>%`);
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
