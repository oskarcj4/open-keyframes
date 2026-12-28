import { defineReel } from "../../kit";
import { Calor, Crac, Escala, Hook, Loop, Luz, Mig, Nvlink, Pasillos, Rack, Rentar, Slo, Sotano, Ups } from "./scenes";

// Un solo mundo continuo: todos los cortes son "cut" (el default "zoom" rompería la continuidad del plano).
// Sin motion blur: con 3 pestañas, dpr 2 y 1 000 racks, las 3 muestras por cuadro agotan los 8 GB de la GPU (contexto WebGL perdido).
export default defineReel({
  slug: "datacenter-gpu",
  palette: "studio",
  background: "studio",
  music: "music/bed.wav",
  musicVolume: 0.08,
  captions: { style: "studio" },
  scenes: [
    { beats: "hook", Scene: Hook, transition: "cut" },
    { beats: "rentar", Scene: Rentar, transition: "cut" },
    { beats: "rack", Scene: Rack, transition: "cut" },
    { beats: "calor", Scene: Calor, transition: "cut" },
    { beats: "pasillos", Scene: Pasillos, transition: "cut" },
    { beats: "crac", Scene: Crac, transition: "cut" },
    { beats: "luz", Scene: Luz, transition: "cut" },
    { beats: "sotano", Scene: Sotano, transition: "cut" },
    { beats: "ups", Scene: Ups, transition: "cut" },
    { beats: "slo", Scene: Slo, transition: "cut" },
    { beats: "mig", Scene: Mig, transition: "cut" },
    { beats: "nvlink", Scene: Nvlink, transition: "cut" },
    { beats: "escala", Scene: Escala, transition: "cut" },
    { beats: "loop", Scene: Loop, transition: "cut" },
  ],
});
