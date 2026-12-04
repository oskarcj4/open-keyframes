import { Config } from "@remotion/cli/config";
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

// Perfil de potencia (tools/power.mjs → ok.config.json). render.mjs pasa los flags exactos;
// aquí solo respetamos gpu=off para el Studio y renders directos con npx remotion.
const okCfg = (() => {
  try {
    return existsSync("ok.config.json") ? JSON.parse(readFileSync("ok.config.json", "utf8")) : {};
  } catch {
    return {};
  }
})();
const gpuOff = (process.env.OK_GPU ?? okCfg.gpu) === "off";

// Calidad de salida pensada para Reels/TikTok/Shorts (H.264, 1080x1920).
Config.setVideoImageFormat("jpeg");
Config.setJpegQuality(92);
Config.setCodec("h264");
Config.setCrf(18);
Config.setPixelFormat("yuv420p");
Config.setOverwriteOutput(true);
Config.setConcurrency(null);

/**
 * GPU para las escenas 3D (three.js / WebGL). Se detecta sola:
 *  - Windows / macOS: "angle" (usa la GPU del escritorio).
 *  - Linux con NVIDIA (nvidia-smi responde): Chrome for Testing + "angle-egl"
 *    (Chrome Headless Shell no ve la GPU en Linux).
 *  - Linux sin GPU: "swangle" (por software; lento, evita renders 3D largos).
 * Forzar a mano:  OK_GL=angle|angle-egl|vulkan|egl|swangle   OK_CHROME_MODE=chrome-for-testing|headless-shell
 * Diagnóstico:    npx remotion gpu   (muestra si el 3D va acelerado)
 */
type GL = "angle" | "angle-egl" | "egl" | "swiftshader" | "swangle" | "vulkan";
const hasNvidia = (() => {
  if (process.platform !== "linux" || gpuOff) return false;
  try {
    execSync("nvidia-smi", { stdio: "ignore" }); // además inicializa EGL del driver
    return true;
  } catch {
    return false;
  }
})();
const gl = (process.env.OK_GL as GL | undefined) ?? (gpuOff ? "swangle" : process.platform !== "linux" ? "angle" : hasNvidia ? "angle-egl" : "swangle");
Config.setChromiumOpenGlRenderer(gl);
const mode = process.env.OK_CHROME_MODE ?? (hasNvidia || process.env.OK_BROWSER ? "chrome-for-testing" : undefined);
if (mode === "chrome-for-testing" || mode === "headless-shell") Config.setChromeMode(mode);
if (process.platform === "linux" && hasNvidia) Config.setChromiumMultiProcessOnLinux(true);

// Si Remotion no puede descargar su navegador (red bloqueada, proxy),
// apunta a un Chrome/Chromium ya instalado:  OK_BROWSER=/usr/bin/google-chrome
if (process.env.OK_BROWSER) Config.setBrowserExecutable(process.env.OK_BROWSER);
