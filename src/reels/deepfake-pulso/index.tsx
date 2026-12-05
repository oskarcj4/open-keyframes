import { defineReel } from "../../kit";
import { Camara, Falso, Hook, Loop, Mapas, Pulso, Real, Resultado } from "./scenes";

export default defineReel({
  slug: "deepfake-pulso",
  palette: "studio",
  background: "studio",
  music: "music/bed.wav",
  musicVolume: 0.08,
  captions: { style: "studio" },
  scenes: [
    { beats: "hook", Scene: Hook, motionBlur: true },
    { beats: "pulse", Scene: Pulso, transition: "zoom" },
    { beats: "camera", Scene: Camara, transition: "blur" },
    { beats: "real", Scene: Real, transition: "zoom" },
    { beats: "fake", Scene: Falso, transition: "cut" },
    { beats: "maps", Scene: Mapas, transition: "whip" },
    { beats: "result", Scene: Resultado, transition: "flash", motionBlur: true },
    { beats: "loop", Scene: Loop, transition: "blur" },
  ],
});
