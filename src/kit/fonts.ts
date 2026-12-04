import { loadFont } from "@remotion/fonts";
import { staticFile } from "remotion";

// Fuentes locales (public/fonts): el render no depende de internet.
const faces: Array<[string, string, string]> = [
  ["Inter", "inter-latin-500-normal.woff2", "500"],
  ["Inter", "inter-latin-700-normal.woff2", "700"],
  ["Inter", "inter-latin-800-normal.woff2", "800"],
  ["Inter", "inter-latin-900-normal.woff2", "900"],
  ["Space Grotesk", "space-grotesk-latin-500-normal.woff2", "500"],
  ["Space Grotesk", "space-grotesk-latin-700-normal.woff2", "700"],
  ["JetBrains Mono", "jetbrains-mono-latin-500-normal.woff2", "500"],
  ["JetBrains Mono", "jetbrains-mono-latin-700-normal.woff2", "700"],
];

let loaded = false;
export const ensureFonts = () => {
  if (loaded) return;
  loaded = true;
  for (const [family, file, weight] of faces) {
    loadFont({ family, url: staticFile(`fonts/${file}`), weight, format: "woff2" });
  }
};
