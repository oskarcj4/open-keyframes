#!/usr/bin/env python3
"""Arma la carpeta de publicación de un reel.

  python3 tools/publish.py <slug> [--force]

Deja en out/<slug>/:
  video.mp4    el reel (ya renderizado)
  cover.png    portada (frame congelado + título), generada con Remotion
  caption.txt  texto listo para pegar: caption + hashtags
  sources.txt  fuentes de los datos (para un comentario fijado si alguien pregunta)
  post.json    resumen para metrics.py

No publica nada: tú subes desde el teléfono (igual que Keyframes). Por qué:
subir desde la app oficial evita penalizaciones por herramientas de terceros
y te deja elegir el sonido/portada nativos.
También registra el reel en metrics.csv para que después anotes sus resultados.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
def resolve_source(slug: str) -> str:
    """Si src/reels/<slug>/index.tsx declara source: "otro", el guion y la voz son de "otro"."""
    idx = ROOT / "src" / "reels" / slug / "index.tsx"
    if idx.exists():
        m = re.search(r'source:\s*"([a-z0-9-]+)"', idx.read_text(encoding="utf-8"))
        if m:
            return m.group(1)
    return slug


FIELDS = [
    "slug", "fecha", "plataforma", "duracion_s", "qa_score", "hook_type", "wpm", "eventos_10s", "loop_sim",
    "vistas", "likes", "comentarios", "compartidos", "guardados", "seguidores_ganados", "watch_promedio_s", "completado_pct", "notas",
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slug")
    ap.add_argument("--force", action="store_true", help="publicar aunque el QA dé < 70")
    ap.add_argument("--platforms", default="tiktok,instagram,youtube")
    args = ap.parse_args()
    slug = args.slug
    out = ROOT / "out" / slug
    spec = json.loads((ROOT / "reels" / resolve_source(slug) / "reel.json").read_text(encoding="utf-8"))

    if not (out / "video.mp4").exists():
        sys.exit(f"Falta out/{slug}/video.mp4 → npm run render {slug}")
    qa_path = out / "qa.json"
    if not qa_path.exists():
        sys.exit(f"Falta el QA → python3 tools/qa.py {slug}")
    qa = json.loads(qa_path.read_text(encoding="utf-8"))
    if qa["score"] < 70 and not args.force:
        sys.exit(f"QA = {qa['score']}/100. Corrige lo marcado en out/{slug}/qa.json o usa --force.")

    print("· portada…")
    subprocess.run(["node", "tools/render.mjs", slug, "--cover", "--log=error"], cwd=ROOT, check=True)

    tags = " ".join(spec.get("hashtags", []))
    caption = spec.get("caption", spec.get("title", "")).strip()
    (out / "caption.txt").write_text(f"{caption}\n\n{tags}\n", encoding="utf-8")
    srcs = spec.get("sources", [])
    (out / "sources.txt").write_text("Fuentes:\n" + "\n".join(f"- {s}" for s in srcs) + "\n", encoding="utf-8")
    post = {"slug": slug, "title": spec.get("title"), "created": dt.date.today().isoformat(), "qa": qa["score"], "duration": qa["duration"]}
    (out / "post.json").write_text(json.dumps(post, ensure_ascii=False, indent=1), encoding="utf-8")

    mfile = ROOT / "metrics.csv"
    new = not mfile.exists()
    existing = set()
    if not new:
        with mfile.open(encoding="utf-8") as f:
            existing = {(r["slug"], r["plataforma"]) for r in csv.DictReader(f)}
    with mfile.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        if new:
            w.writeheader()
        for p in args.platforms.split(","):
            if (slug, p) in existing:
                continue
            w.writerow({"slug": slug, "fecha": dt.date.today().isoformat(), "plataforma": p, "duracion_s": qa["duration"], "qa_score": qa["score"], "hook_type": spec.get("hook_type", ""), "wpm": qa["wpm"], "eventos_10s": qa["visual_events_per_10s"], "loop_sim": qa["loop_similarity"]})

    print(f"\n✓ Listo para subir desde el teléfono: out/{slug}/")
    for name in ["video.mp4", "cover.png", "caption.txt", "sources.txt"]:
        print(f"   {name}")
    print(f"\n  Caption:\n  {caption}\n  {tags}\n")
    print(f"  Después de 48-72 h: python3 tools/metrics.py add {slug} --plataforma tiktok --vistas N ...")


if __name__ == "__main__":
    main()
