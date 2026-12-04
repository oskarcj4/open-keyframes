import { defineReel } from "../../kit";
import { Capas, Escaneo, Guantes, Hook, Loop, Rejilla, Toque } from "./scenes";

/**
 * Variante NEÓN del reel de ejemplo: mismo guion y misma voz que "pantalla-tactil"
 * (source), otro lenguaje visual. Útil para hacer A/B de estilo con el mismo contenido.
 */
export default defineReel({
  slug: "pantalla-tactil-neon",
  source: "pantalla-tactil",
  palette: "midnight",
  background: "grid",
  music: "music/bed.wav",
  musicVolume: 0.1,
  scenes: [
    { beats: "hook", Scene: Hook, captions: false },
    { beats: "capas", Scene: Capas, transition: "zoom" },
    { beats: "rejilla", Scene: Rejilla, transition: "blur" },
    { beats: "toque", Scene: Toque, transition: "cut" },
    { beats: "escaneo", Scene: Escaneo, transition: "cut" },
    { beats: "guantes", Scene: Guantes, transition: "whip" },
    { beats: "loop", Scene: Loop, transition: "zoom" },
  ],
});
