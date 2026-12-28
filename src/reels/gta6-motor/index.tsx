import { defineReel } from "../../kit";
import { Animacion, Clima, Costo, Dano, GtaV, Hook, Horizonte, Lod, Loop, Origen, Pelo, Rdr2, Rt, Rtgi, Tenis } from "./scenes";

export default defineReel({
  slug: "gta6-motor",
  palette: "studio",
  background: "studio",
  music: "music/bed.wav",
  musicVolume: 0.08,
  captions: { style: "studio" },
  scenes: [
    { beats: "hook", Scene: Hook },
    { beats: "origen", Scene: Origen, transition: "whip" },
    { beats: "tenis", Scene: Tenis, transition: "zoom" },
    { beats: "gtav", Scene: GtaV, transition: "flash" },
    { beats: "lod", Scene: Lod, transition: "zoom" },
    { beats: "rdr2", Scene: Rdr2, transition: "blur" },
    { beats: "rt", Scene: Rt, transition: "whip" },
    { beats: "rtgi", Scene: Rtgi, transition: "zoom" },
    { beats: "clima", Scene: Clima, transition: "whip" },
    { beats: "pelo", Scene: Pelo, transition: "zoom" },
    { beats: "horizonte", Scene: Horizonte, transition: "slide" },
    { beats: "animacion", Scene: Animacion, transition: "whip" },
    { beats: "dano", Scene: Dano, transition: "flash" },
    { beats: "costo", Scene: Costo, transition: "zoom" },
    { beats: "loop", Scene: Loop, transition: "blur" },
  ],
});
