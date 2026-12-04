#!/usr/bin/env python3
"""Métricas reales después de publicar — para aprender qué funciona EN TU cuenta.

  python3 tools/metrics.py add <slug> --plataforma tiktok --vistas 120000 --likes 9000 \\
        --comentarios 210 --compartidos 1300 --guardados 800 --seguidores 450 \\
        --watch 21.5 --completado 38
  python3 tools/metrics.py report

Los números salen de las estadísticas de cada app (TikTok Studio, Insights de IG,
YouTube Studio). Mídelo a las 48-72 h para comparar reels en igualdad.

Por qué existe: las cifras de cualquier vendedor ("47M de vistas") dependen de
su cuenta. Lo único que te sirve son TUS números, comparados contra TU mediana,
y qué decisiones (tipo de gancho, duración, ritmo) se repiten en tus mejores reels.
"""
from __future__ import annotations

import argparse
import csv
import statistics as st
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MFILE = ROOT / "metrics.csv"
sys.path.insert(0, str(Path(__file__).parent))
from publish import FIELDS  # noqa: E402

NUM = ["duracion_s", "qa_score", "wpm", "eventos_10s", "loop_sim", "vistas", "likes", "comentarios", "compartidos", "guardados", "seguidores_ganados", "watch_promedio_s", "completado_pct"]


def load() -> list[dict]:
    if not MFILE.exists():
        return []
    with MFILE.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    for r in rows:
        for k in NUM:
            try:
                r[k] = float(r[k]) if r.get(k) not in (None, "") else None
            except ValueError:
                r[k] = None
    return rows


def save(rows: list[dict]):
    with MFILE.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        for r in rows:
            w.writerow({k: ("" if r.get(k) is None else (int(r[k]) if isinstance(r[k], float) and r[k].is_integer() else r[k])) for k in FIELDS})


def rank(xs: list[float]) -> list[float]:
    order = sorted(range(len(xs)), key=lambda i: xs[i])
    r = [0.0] * len(xs)
    for pos, i in enumerate(order):
        r[i] = pos
    return r


def spearman(a: list[float], b: list[float]) -> float:
    if len(a) < 3:
        return 0.0
    ra, rb = rank(a), rank(b)
    ma, mb = st.mean(ra), st.mean(rb)
    num = sum((x - ma) * (y - mb) for x, y in zip(ra, rb))
    den = (sum((x - ma) ** 2 for x in ra) * sum((y - mb) ** 2 for y in rb)) ** 0.5
    return num / den if den else 0.0


def cmd_add(a):
    rows = load()
    target = next((r for r in rows if r["slug"] == a.slug and r["plataforma"] == a.plataforma), None)
    if target is None:
        target = {k: None for k in FIELDS}
        target.update({"slug": a.slug, "plataforma": a.plataforma})
        rows.append(target)
    for field, val in [("vistas", a.vistas), ("likes", a.likes), ("comentarios", a.comentarios), ("compartidos", a.compartidos), ("guardados", a.guardados), ("seguidores_ganados", a.seguidores), ("watch_promedio_s", a.watch), ("completado_pct", a.completado), ("notas", a.notas)]:
        if val is not None:
            target[field] = val
    save(rows)
    print(f"✓ {a.slug} [{a.plataforma}] actualizado")


def cmd_report(_a):
    rows = [r for r in load() if r.get("vistas")]
    if not rows:
        print("Aún no hay métricas. Usa: python3 tools/metrics.py add <slug> --plataforma tiktok --vistas N ...")
        return
    for r in rows:
        v = r["vistas"] or 1
        inter = sum((r.get(k) or 0) for k in ["likes", "comentarios", "compartidos", "guardados"])
        r["eng"] = inter / v * 100
        r["share"] = (r.get("compartidos") or 0) / v * 100
        r["save"] = (r.get("guardados") or 0) / v * 100
        r["ret"] = (r["watch_promedio_s"] / r["duracion_s"] * 100) if r.get("watch_promedio_s") and r.get("duracion_s") else None
        r["fpv"] = (r.get("seguidores_ganados") or 0) / v * 1000

    med_views = st.median(r["vistas"] for r in rows)
    print(f"\n{'reel':<26}{'plat':<10}{'vistas':>10}{'x mediana':>10}{'eng%':>7}{'share%':>8}{'retención%':>11}{'segs/1k':>9}{'QA':>5}")
    for r in sorted(rows, key=lambda r: -r["vistas"]):
        ret = f"{r['ret']:.0f}" if r["ret"] is not None else "-"
        print(f"{r['slug'][:25]:<26}{r['plataforma'][:9]:<10}{int(r['vistas']):>10,}{r['vistas'] / med_views:>10.1f}{r['eng']:>7.1f}{r['share']:>8.2f}{ret:>11}{r['fpv']:>9.1f}{(r.get('qa_score') or 0):>5.0f}")

    print("\nQué se repite en tus mejores reels:")
    if len(rows) < 6:
        print(f"  (con {len(rows)} reels medidos todavía es ruido; a partir de 6-8 las tendencias empiezan a significar algo)")
    feats = {"duracion_s": "duración", "qa_score": "puntaje QA", "eventos_10s": "cambios visuales/10s", "wpm": "palabras/min", "loop_sim": "calidad del loop"}
    for target, tname in [("vistas", "vistas"), ("ret", "retención")]:
        sub = [r for r in rows if r.get(target) is not None]
        for f, fname in feats.items():
            pairs = [(r[f], r[target]) for r in sub if r.get(f) is not None]
            if len(pairs) < 4:
                continue
            rho = spearman([p[0] for p in pairs], [p[1] for p in pairs])
            if abs(rho) >= 0.4:
                print(f"  · más {fname} ↔ {'más' if rho > 0 else 'menos'} {tname} (ρ={rho:+.2f}, n={len(pairs)})")
    by_hook: dict[str, list[float]] = {}
    for r in rows:
        if r.get("hook_type"):
            by_hook.setdefault(r["hook_type"], []).append(r["vistas"] / med_views)
    if by_hook:
        print("  · tipo de gancho (vistas vs tu mediana): " + ", ".join(f"{h} {st.median(v):.1f}x (n={len(v)})" for h, v in sorted(by_hook.items(), key=lambda kv: -st.median(kv[1]))))
    print("\n  Anota las conclusiones que se sostengan en learnings.md: el skill reel-script las lee antes de cada guion.\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    a = sp.add_parser("add")
    a.add_argument("slug")
    a.add_argument("--plataforma", default="tiktok")
    for k in ["vistas", "likes", "comentarios", "compartidos", "guardados", "seguidores"]:
        a.add_argument(f"--{k}", type=float)
    a.add_argument("--watch", type=float, help="tiempo de visualización promedio (s)")
    a.add_argument("--completado", type=float, help="%% que vio el video completo")
    a.add_argument("--notas")
    a.set_defaults(fn=cmd_add)
    r = sp.add_parser("report")
    r.set_defaults(fn=cmd_report)
    args = ap.parse_args()
    args.fn(args)


if __name__ == "__main__":
    main()
