import { defineReel } from "../../kit";
import { Auriculares, Camara, Motor } from "./scenes";

// Demo de fotogramas fijos (sin voz): un still por escena. Render:
//   npx remotion still src/index.ts demo-frames out/demo-frames/<nombre>.png --frame=<N>
export default defineReel({
  slug: "demo-frames",
  palette: "studio",
  background: "studio",
  music: null,
  captions: false,
  progressBar: false,
  scenes: [
    { beats: "auriculares", Scene: Auriculares, transition: "cut" },
    { beats: "camara", Scene: Camara, transition: "cut" },
    { beats: "motor", Scene: Motor, transition: "cut" },
  ],
});
