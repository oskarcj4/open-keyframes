import { defineReel } from "../../kit";
import { Apertura, Bokeh, Colores, Convexa, Elementos, Enfoque, Hook, Invertida, Lenta, Loop, Snell } from "./scenes";

export default defineReel({
  slug: "lente-camara",
  palette: "studio",
  background: "studio",
  music: "music/bed.wav",
  musicVolume: 0.08,
  captions: { style: "studio" },
  scenes: [
    { beats: "hook", Scene: Hook },
    { beats: "lenta", Scene: Lenta, transition: "zoom" },
    { beats: "snell", Scene: Snell, transition: "cut" },
    { beats: "convexa", Scene: Convexa, transition: "blur" },
    { beats: "invertida", Scene: Invertida, transition: "zoom" },
    { beats: "enfoque", Scene: Enfoque, transition: "slide" },
    { beats: "apertura", Scene: Apertura, transition: "whip" },
    { beats: "bokeh", Scene: Bokeh, transition: "blur" },
    { beats: "colores", Scene: Colores, transition: "flash" },
    { beats: "elementos", Scene: Elementos, transition: "zoom" },
    { beats: "loop", Scene: Loop, transition: "blur" },
  ],
});
