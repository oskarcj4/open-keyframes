import { defineReel } from "../../kit";
import { Hook, Interno, Loop, Osciloscopio, Pasivo, Velocidad } from "./scenes";

export default defineReel({
  slug: "airpods-ruido",
  palette: "studio",
  background: "studio",
  music: "music/bed.wav",
  musicVolume: 0.08,
  captions: { style: "studio" },
  scenes: [
    { beats: "hook", Scene: Hook, motionBlur: true },
    { beats: ["sello", "graves"], Scene: Pasivo, transition: "zoom" },
    { beats: ["opuesta", "anulan"], Scene: Osciloscopio, transition: "whip", motionBlur: true },
    { beats: "interno", Scene: Interno, transition: "zoom" },
    { beats: "velocidad", Scene: Velocidad, transition: "flash", motionBlur: true },
    { beats: "loop", Scene: Loop, transition: "blur" },
  ],
});
