import { defineReel } from "../../kit";
import { Capas, Escaneo, Guantes, Hook, Loop, Rejilla, Toque } from "./scenes";

/**
 * Reel de ejemplo, estilo STUDIO (minimalista, 3D real, etiquetas mono, subtítulos arriba).
 * Guion: reels/pantalla-tactil/reel.json · Render: npm run render pantalla-tactil
 * Variante neón con el mismo guion y voz: src/reels/pantalla-tactil-neon/
 */
export default defineReel({
  slug: "pantalla-tactil",
  palette: "studio",
  background: "studio",
  music: "music/bed.wav",
  musicVolume: 0.08,
  captions: { style: "studio" },
  scenes: [
    { beats: "hook", Scene: Hook },
    { beats: "capas", Scene: Capas, transition: "blur" },
    { beats: "rejilla", Scene: Rejilla, transition: "zoom" },
    { beats: "toque", Scene: Toque, transition: "cut" },
    { beats: "escaneo", Scene: Escaneo, transition: "cut" },
    { beats: "guantes", Scene: Guantes, transition: "cut" },
    { beats: "loop", Scene: Loop, transition: "blur" },
  ],
});
