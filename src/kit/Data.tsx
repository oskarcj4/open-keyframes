import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { ease, pop } from "./anim";
import { Sfx } from "./Sfx";
import { fonts, useTheme } from "./theme";

const fmt = (n: number, decimals: number, locale: string) =>
  n.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

/** Número que cuenta hasta su valor. Los números grandes que suben retienen. */
export const Counter: React.FC<{
  x: number;
  y: number;
  to: number;
  from?: number;
  at: number;
  len?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  label?: string;
  size?: number;
  color?: string;
  locale?: string;
  sfx?: boolean;
}> = ({ x, y, to, from = 0, at, len = 24, decimals = 0, prefix = "", suffix = "", label, size = 180, color, locale = "es-MX", sfx = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const v = from + (to - from) * ease(frame, [at, at + len]);
  const p = pop(frame, fps, at);
  const done = pop(frame, fps, at + len, { damping: 8, stiffness: 300 });
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `translate(-50%,-50%) scale(${(0.6 + 0.4 * p) * (1 + 0.06 * Math.sin(done * Math.PI))})`,
        opacity: Math.min(1, p * 2),
        textAlign: "center",
      }}
    >
      <div
        style={{
          fontFamily: fonts.display,
          fontWeight: 700,
          fontSize: size,
          color: color ?? t.accent3,
          letterSpacing: -size * 0.04,
          lineHeight: 1,
          fontVariantNumeric: "tabular-nums",
          textShadow: `0 0 60px ${(color ?? t.accent3) + "55"}`,
          whiteSpace: "nowrap",
        }}
      >
        {prefix}
        {fmt(v, decimals, locale)}
        {suffix}
      </div>
      {label && (
        <div style={{ fontFamily: fonts.body, fontWeight: 800, fontSize: size * 0.24, color: t.muted, marginTop: 10, textTransform: "uppercase", letterSpacing: 2 }}>
          {label}
        </div>
      )}
      {sfx && <Sfx name="ding" at={at + len} volume={0.3} />}
    </div>
  );
};

export type CompareItem = { name: string; color?: string };
export type CompareStat = { label: string; values: number[]; unit?: string; higherIsBetter?: boolean; max?: number };

/**
 * Comparación A vs B (i5 vs i7, iPhone vs Android, SSD vs HDD...).
 * Las barras crecen una métrica a la vez; el ganador de cada métrica brilla.
 * `ats[i]` = frame en que aparece la métrica i (sincronízalo con la voz).
 */
export const Compare: React.FC<{
  items: CompareItem[];
  stats: CompareStat[];
  ats: number[];
  y?: number;
  rowH?: number;
}> = ({ items, stats, ats, y = 380, rowH = 150 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useTheme();
  const colors = items.map((it, i) => it.color ?? [t.accent, t.accent2, t.accent3][i % 3]);
  const head = pop(frame, fps, Math.max(0, (ats[0] ?? 0) - 10));
  const barW = 700;

  return (
    <div style={{ position: "absolute", left: 90, top: y, width: 900, fontFamily: fonts.body }}>
      <div style={{ display: "flex", gap: 24, marginBottom: 40, opacity: head, transform: `translateY(${(1 - head) * 20}px)` }}>
        {items.map((it, i) => (
          <div key={it.name} style={{ display: "flex", alignItems: "center", gap: 14, fontWeight: 900, fontSize: 52, color: colors[i] }}>
            <div style={{ width: 26, height: 26, borderRadius: 8, background: colors[i] }} />
            {it.name}
            {i < items.length - 1 && <span style={{ color: t.muted, fontWeight: 700, marginLeft: 12 }}>vs</span>}
          </div>
        ))}
      </div>
      {stats.map((s, si) => {
        const at = ats[si] ?? 0;
        const rp = pop(frame, fps, at);
        const max = s.max ?? Math.max(...s.values) * 1.08;
        const best = s.higherIsBetter === false ? Math.min(...s.values) : Math.max(...s.values);
        return (
          <div key={s.label} style={{ height: rowH, opacity: Math.min(1, rp * 2) }}>
            <div style={{ color: t.muted, fontWeight: 800, fontSize: 32, textTransform: "uppercase", letterSpacing: 2, marginBottom: 10 }}>
              {s.label}
            </div>
            {s.values.map((v, vi) => {
              const g = ease(frame, [at + vi * 4, at + vi * 4 + 20]);
              const win = v === best && frame > at + 26;
              return (
                <div key={vi} style={{ display: "flex", alignItems: "center", gap: 18, height: 44, marginBottom: 8 }}>
                  <div
                    style={{
                      width: barW * (v / max) * g,
                      height: 34,
                      borderRadius: 10,
                      background: colors[vi],
                      boxShadow: win ? `0 0 30px ${colors[vi]}` : "none",
                      opacity: win || frame <= at + 26 ? 1 : 0.55,
                    }}
                  />
                  <div style={{ color: t.fg, fontWeight: 900, fontSize: 34, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                    {(v * g).toFixed(Number.isInteger(v) ? 0 : 1)}
                    {s.unit ?? ""}
                  </div>
                </div>
              );
            })}
            <Sfx name="tick" at={at} volume={0.3} />
          </div>
        );
      })}
    </div>
  );
};
