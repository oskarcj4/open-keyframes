import React from "react";
import { CalculateMetadataFunction, Composition, staticFile } from "remotion";
import { makeCoverComponent, makeReelComponent, ReelDef, ReelProps } from "./kit/Reel";
import { FPS, H, W } from "./kit/theme";
import type { Timeline } from "./kit/timeline";

// Registro automático: cada src/reels/<slug>/index.tsx con `export default defineReel(...)`
// aparece como composición. No hay que tocar este archivo para agregar reels.
declare const require: {
  context: (dir: string, deep: boolean, re: RegExp) => { keys: () => string[]; (k: string): { default: ReelDef } };
};
const sources: Record<string, string> = {};
const ctx = require.context("./reels", true, /^\.\/[a-z0-9-]+\/index\.tsx$/);
const reels = ctx.keys().map((k) => {
  const def: ReelDef = ctx(k).default;
  if (def.source) sources[def.slug] = def.source;
  return { def, Component: makeReelComponent(def), Cover: makeCoverComponent(def) };
});

const calc: CalculateMetadataFunction<ReelProps> = async ({ props }) => {
  const src = sources[props.slug] ?? props.slug;
  const res = await fetch(staticFile(`reels/${src}/timeline.json`));
  if (!res.ok) throw new Error(`No existe public/reels/${src}/timeline.json — corre tools/voice.py primero`);
  const timeline = (await res.json()) as Timeline;
  return {
    durationInFrames: Math.max(1, Math.ceil(timeline.duration * FPS)),
    props: { ...props, timeline },
  };
};

export const Root: React.FC = () => (
  <>
    {reels.map(({ def, Component, Cover }) => (
      <React.Fragment key={def.slug}>
      <Composition
        key={def.slug}
        id={def.slug}
        component={Component}
        width={W}
        height={H}
        fps={FPS}
        durationInFrames={300}
        defaultProps={{ slug: def.slug }}
        calculateMetadata={calc}
      />
      <Composition
        id={`${def.slug}-cover`}
        component={Cover}
        width={W}
        height={H}
        fps={FPS}
        durationInFrames={1}
        defaultProps={{ slug: def.slug }}
        calculateMetadata={calc /* misma duración que el reel: <Sequence> recorta a la duración de la composición */}
      />
      </React.Fragment>
    ))}
  </>
);
