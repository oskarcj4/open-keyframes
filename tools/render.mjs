#!/usr/bin/env node
// Render de un reel:  npm run render <slug>            →  out/<slug>/video.mp4
//                    npm run render <slug> -- --cover →  out/<slug>/cover.png
//
// Por qué un wrapper: el 3D (WebGL) necesita un backend de GPU distinto según el sistema
// y el driver. En vez de pedirte que lo adivines, prueba en orden y se queda con el
// primero que funciona:
//   Linux + NVIDIA : angle-egl → vulkan → angle   (todos con Chrome for Testing)
//   Windows/macOS  : angle
//   último recurso : swangle (por software, lento, pero siempre funciona)
// Forzar uno:  OK_GL=vulkan npm run render <slug>
// Potencia (núcleos, GPU, calidad 3D): ok.config.json → node tools/power.mjs
import { execSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { resolvePower } from "./power.mjs";

const slug = process.argv[2];
if (!slug) {
  console.error("Uso: npm run render <slug> [-- --cover] [-- --scale=0.5]");
  process.exit(1);
}
const coverMode = process.argv.includes("--cover");
const extra = process.argv.slice(3).filter((a) => a !== "--cover");
const win = process.platform === "win32";
const env = { ...process.env };

if (!env.OK_BROWSER) {
  const probe = spawnSync("npx", ["remotion", "browser", "ensure"], { stdio: "ignore", shell: win });
  if (probe.status !== 0) {
    const found = [
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    ].find((c) => existsSync(c));
    if (found) {
      env.OK_BROWSER = found;
      console.log(`(usando navegador local: ${found})`);
    }
  }
}

// Perfil de potencia (ok.config.json / OK_POWER / OK_GPU / OK_CONCURRENCY): ver tools/power.mjs
const power = resolvePower();
const hasNvidia = (() => {
  if (process.platform !== "linux" || !power.gpu) return false;
  try {
    execSync("nvidia-smi", { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const userSet = (flag) => extra.some((a) => a.startsWith(`--${flag}`));
const powerArgs = [
  ...(userSet("concurrency") ? [] : [`--concurrency=${power.concurrency}`]),
  ...(coverMode || userSet("x264-preset") ? [] : [`--x264-preset=${power.x264}`]),
  ...(coverMode || userSet("crf") ? [] : [`--crf=${power.crf}`]),
  ...(userSet("jpeg-quality") ? [] : [`--jpeg-quality=${power.jpeg}`]),
  ...(userSet("props") ? [] : [`--props=${JSON.stringify({ okQuality: power.quality })}`]),
];
console.log(
  `⚙ potencia: ${power.level} · ${power.concurrency} pestañas en paralelo · GPU ${power.gpu ? `sí (${power.gpuName})` : "no"} · 3D x${power.quality.dpr}${power.quality.motionBlur ? ` + motion blur ${power.quality.motionBlur}` : ""}`,
);
for (const n of power.notes) console.log(`  ⚠ ${n}`);
if (!power.configured) console.log("  (perfil por defecto; elige el tuyo con: node tools/power.mjs --set power=eco|balanced|max)");

const CFT = "chrome-for-testing";
const plan = env.OK_GL
  ? [{ gl: env.OK_GL, mode: env.OK_CHROME_MODE }]
  : process.platform === "linux"
    ? hasNvidia
      ? [{ gl: "angle-egl", mode: CFT }, { gl: "vulkan", mode: CFT }, { gl: "angle", mode: CFT }, { gl: "swangle" }]
      : [{ gl: "swangle" }]
    : power.gpu
      ? [{ gl: "angle" }, { gl: "swangle" }]
      : [{ gl: "swangle" }];

if (process.platform === "linux" && power.gpu && !hasNvidia && !env.OK_GL) {
  console.log("⚠ No veo una GPU NVIDIA (nvidia-smi no responde): el 3D va por software y será lento.");
}

mkdirSync(`out/${slug}`, { recursive: true });
const target = coverMode ? `out/${slug}/cover.png` : `out/${slug}/video.mp4`;

const run = (gl, mode) =>
  new Promise((resolve) => {
    const args = [
      "remotion",
      coverMode ? "still" : "render",
      "src/index.ts",
      coverMode ? `${slug}-cover` : slug,
      target,
      `--gl=${gl}`,
      ...(mode ? [`--chrome-mode=${mode}`] : []),
      ...powerArgs,
      ...extra,
    ];
    const child = spawn("npx", args, { env: { ...env, OK_GL: gl, ...(mode ? { OK_CHROME_MODE: mode } : {}) }, shell: win, stdio: ["inherit", "inherit", "pipe"] });
    let err = "";
    child.stderr.on("data", (d) => {
      err += d.toString();
      process.stderr.write(d);
    });
    child.on("close", (code) => resolve({ code, err }));
  });

for (let i = 0; i < plan.length; i++) {
  const { gl, mode } = plan[i];
  console.log(`\n▶ render con --gl=${gl}${mode ? ` (${mode})` : ""}`);
  const { code, err } = await run(gl, mode);
  if (code === 0) {
    console.log(`\n✓ ${target}   (backend 3D: ${gl}${mode ? `, ${mode}` : ""})`);
    if (gl !== plan[0].gl) console.log(`  Para ir directo la próxima vez:  OK_GL=${gl} npm run render ${slug}`);
    process.exit(0);
  }
  const glProblem = /WebGL|GL_VENDOR|EGL|vulkan|GPU process|context could not be created/i.test(err);
  if (!glProblem || i === plan.length - 1) {
    console.error(`\n✗ El render falló${glProblem ? " con todos los backends de GPU" : ""}.`);
    process.exit(code ?? 1);
  }
  console.log(`\n↻ --gl=${gl} no pudo crear el contexto WebGL; pruebo el siguiente backend…`);
}
