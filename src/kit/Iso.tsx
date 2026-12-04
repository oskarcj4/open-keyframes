import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { ease, pop } from "./anim";
import { fonts, shade, useTheme } from "./theme";

/**
 * Proyección isométrica 2.5D. Coordenadas de mundo: x (derecha-abajo),
 * y (izquierda-abajo), z (arriba). Unidades = px aprox.
 * Por qué isométrico: es el look de "explicador técnico" (piezas despiezadas)
 * y se dibuja con SVG puro, sin 3D pesado ni GPU.
 */
const C = Math.cos(Math.PI / 6);
const S = Math.sin(Math.PI / 6);
export const iso = (x: number, y: number, z = 0): [number, number] => [(x - y) * C, (x + y) * S - z];

const pts = (arr: Array<[number, number]>) => arr.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");

/** Lienzo SVG para escenas isométricas. (ox,oy) = dónde cae el origen del mundo en pantalla. */
export const IsoScene: React.FC<{ ox?: number; oy?: number; scale?: number; children: React.ReactNode }> = ({
  ox = 540,
  oy = 700,
  scale = 1,
  children,
}) => (
  <svg width={1080} height={1920} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
    <g transform={`translate(${ox} ${oy}) scale(${scale})`}>{children}</g>
  </svg>
);

/** Caja isométrica (capas, chips, servidores, teclas...). (x,y,z) = esquina trasera-inferior. */
export const IsoBox: React.FC<{
  x?: number;
  y?: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  color: string;
  opacity?: number;
  glow?: number; // 0..1
  stroke?: string;
  topFill?: string; // p.ej. url(#patron) para dibujar algo encima
  children?: React.ReactNode; // se dibuja sobre la cara superior (coordenadas de pantalla)
}> = ({ x = 0, y = 0, z = 0, w, d, h, color, opacity = 1, glow = 0, stroke, topFill, children }) => {
  const top = [iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)];
  const left = [iso(x, y + d, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x, y + d, z)];
  const right = [iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x + w, y, z)];
  const st = stroke ?? shade(color, 0.35);
  return (
    <g opacity={opacity} style={glow > 0 ? { filter: `drop-shadow(0 0 ${30 * glow}px ${color})` } : undefined}>
      <polygon points={pts(left)} fill={shade(color, -0.35)} stroke={st} strokeWidth={1.5} strokeLinejoin="round" />
      <polygon points={pts(right)} fill={shade(color, -0.55)} stroke={st} strokeWidth={1.5} strokeLinejoin="round" />
      <polygon points={pts(top)} fill={topFill ?? shade(color, 0.08)} stroke={st} strokeWidth={2} strokeLinejoin="round" />
      {children}
    </g>
  );
};

export type Layer = {
  name: string;
  color: string;
  h?: number;
  sub?: string;
  opacity?: number;
  /** dibujo sobre la cara superior: rejilla (sensores), píxeles RGB (pantallas), pistas (PCB) */
  pattern?: "grid" | "pixels" | "traces";
  patternColor?: string;
};

/** Líneas dibujadas en el plano superior de una caja (siguen la perspectiva isométrica). */
export const IsoPattern: React.FC<{ w: number; d: number; z: number; kind: "grid" | "pixels" | "traces"; color: string; opacity?: number }> = ({
  w,
  d,
  z,
  kind,
  color,
  opacity = 1,
}) => {
  const lines: Array<[[number, number], [number, number], string]> = [];
  if (kind === "grid") {
    const n = 9;
    for (let i = 1; i < n; i++) {
      lines.push([iso((w * i) / n, 0, z), iso((w * i) / n, d, z), color]);
      lines.push([iso(0, (d * i) / n, z), iso(w, (d * i) / n, z), color]);
    }
  } else if (kind === "pixels") {
    const n = 30;
    const cols = ["#ff4d4d", "#3ee08f", "#4c8dff"];
    for (let i = 1; i < n; i++) lines.push([iso((w * i) / n, 0, z), iso((w * i) / n, d, z), cols[i % 3]]);
  } else {
    for (let i = 1; i < 7; i++) {
      const y = (d * i) / 7;
      lines.push([iso(0, y, z), iso(w * 0.55, y, z), color]);
      lines.push([iso(w * 0.55, y, z), iso(w * 0.7, y + d / 14, z), color]);
    }
  }
  return (
    <g opacity={opacity}>
      {lines.map(([a, b, c], i) => (
        <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c} strokeWidth={kind === "pixels" ? 3 : 2.5} strokeOpacity={0.85} />
      ))}
    </g>
  );
};

/**
 * Pila de capas despiezada (pantallas, baterías, chips, PCB...).
 * explode: 0 = pegadas, 1 = separadas. Las etiquetas aparecen al separarse.
 * focus: índice de capa a resaltar (las demás se atenúan).
 */
export const LayerStack: React.FC<{
  layers: Layer[]; // de ABAJO hacia ARRIBA
  w?: number;
  d?: number;
  gap?: number;
  explodeAt: number;
  explodeLen?: number;
  focus?: number | null;
  focusAt?: number;
  labels?: boolean;
  labelX?: number; // x en pantalla de las etiquetas (relativo a IsoScene)
}> = ({ layers, w = 420, d = 300, gap = 110, explodeAt, explodeLen = 24, focus = null, focusAt = 0, labels = true, labelX = 330 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const p = ease(frame, [explodeAt, explodeAt + explodeLen]);
  const f = focus === null ? 0 : ease(frame, [focusAt, focusAt + 12]);
  let z = 0;
  const totalH = layers.reduce((a, l) => a + (l.h ?? 16), 0) + gap * (layers.length - 1);

  return (
    <g transform={`translate(0 ${totalH * 0.35 * p})`}>
      {layers.map((l, i) => {
        const h = l.h ?? 16;
        const zz = z + i * gap * p;
        z += h;
        const dim = focus !== null && i !== focus ? 1 - 0.7 * f : 1;
        const lp = pop(frame, fps, explodeAt + 6 + i * 4);
        const [rx, ry] = iso(w, 0, zz + h / 2);
        return (
          <g key={l.name}>
            <IsoBox w={w} d={d} h={h} z={zz} color={l.color} opacity={(l.opacity ?? 1) * dim} glow={focus === i ? f : 0} />
            {l.pattern && <IsoPattern w={w} d={d} z={zz + h} kind={l.pattern} color={l.patternColor ?? t.fg} opacity={dim} />}
            {labels && (
              <g opacity={Math.min(1, lp * 2) * (focus !== null && i !== focus ? 1 - 0.6 * f : 1)}>
                <line x1={rx + 6} y1={ry} x2={labelX - 10} y2={ry} stroke={l.color} strokeWidth={3} strokeDasharray="2 8" strokeLinecap="round" />
                <text x={labelX} y={ry + 14} fill={t.fg} fontFamily={fonts.body} fontWeight={800} fontSize={40}>
                  {l.name}
                </text>
                {l.sub && (
                  <text x={labelX} y={ry + 54} fill={t.muted} fontFamily={fonts.body} fontWeight={600} fontSize={28}>
                    {l.sub}
                  </text>
                )}
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
};
