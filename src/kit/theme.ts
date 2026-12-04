import React, { createContext, useContext } from "react";

/** Lienzo vertical estándar para Reels / TikTok / Shorts. */
export const W = 1080;
export const H = 1920;
export const FPS = 30;

/**
 * Zonas seguras. TikTok/Reels tapan ~380px abajo (descripción, música),
 * ~150px a la derecha (likes, comentarios) y ~200px arriba (pestañas).
 * Lo importante del visual vive entre FOCUS.top y FOCUS.bottom.
 */
export const SAFE = { top: 220, bottom: 1540, left: 70, right: 930 };
export const FOCUS = { top: 260, bottom: 1120, cx: 540, cy: 690 };
export const CAPTION_Y = 1250;

export type Palette = {
  bg: string;
  bg2: string;
  fg: string;
  muted: string;
  line: string;
  accent: string; // color principal (lo que se explica)
  accent2: string; // contraste / énfasis
  accent3: string; // números, datos
  good: string;
  bad: string;
};

export const palettes: Record<string, Palette> = {
  midnight: {
    bg: "#05060b",
    bg2: "#0e1222",
    fg: "#f4f6ff",
    muted: "#8a90ab",
    line: "rgba(160,180,255,0.14)",
    accent: "#3ad1ff",
    accent2: "#ff4f8b",
    accent3: "#ffd23f",
    good: "#38e38d",
    bad: "#ff5a5a",
  },
  ember: {
    bg: "#0b0604",
    bg2: "#1c0f08",
    fg: "#fff6ef",
    muted: "#b09482",
    line: "rgba(255,190,150,0.14)",
    accent: "#ff8a3d",
    accent2: "#ffd23f",
    accent3: "#7ce7ff",
    good: "#5ef0a0",
    bad: "#ff4d4d",
  },
  lab: {
    bg: "#030a08",
    bg2: "#0a1a15",
    fg: "#effff9",
    muted: "#86a89c",
    line: "rgba(140,255,210,0.13)",
    accent: "#34f5b0",
    accent2: "#a98bff",
    accent3: "#ffe066",
    good: "#34f5b0",
    bad: "#ff6b6b",
  },
  studio: {
    bg: "#070708",
    bg2: "#151517",
    fg: "#f5f5f7",
    muted: "#8e8e93",
    line: "rgba(255,255,255,0.06)",
    accent: "#0a84ff",
    accent2: "#ff453a",
    accent3: "#ffd60a",
    good: "#30d158",
    bad: "#ff453a",
  },
  paper: {
    bg: "#f3efe6",
    bg2: "#e6dfd0",
    fg: "#14120f",
    muted: "#6f685c",
    line: "rgba(20,18,15,0.10)",
    accent: "#1f6bff",
    accent2: "#ff3d5a",
    accent3: "#e09b00",
    good: "#0f9d58",
    bad: "#d93025",
  },
};

export const fonts = {
  display: "Space Grotesk",
  body: "Inter",
  mono: "JetBrains Mono",
};

const ThemeCtx = createContext<Palette>(palettes.midnight);
export const ThemeProvider = ThemeCtx.Provider;
export const useTheme = () => useContext(ThemeCtx);

/** Mezcla un color hex con blanco (amt>0) o negro (amt<0). */
export const shade = (hex: string, amt: number): string => {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  const t = amt < 0 ? 0 : 255;
  const p = Math.abs(amt);
  r = Math.round((t - r) * p + r);
  g = Math.round((t - g) * p + g);
  b = Math.round((t - b) * p + b);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
};

export const alpha = (hex: string, a: number): string => {
  const h = hex.replace("#", "");
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export const useThemeValue = (key: keyof Palette | string): string => {
  const t = useTheme();
  return (t as Record<string, string>)[key] ?? key;
};

export { React };
