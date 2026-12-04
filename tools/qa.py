#!/usr/bin/env python3
"""Control de calidad de retención — puntúa un reel ANTES de publicarlo.

  python3 tools/qa.py <slug>                 # usa out/<slug>/video.mp4
  python3 tools/qa.py <slug> --video otro.mp4

Mide sobre el video real (no sobre el guion):
  · gancho: ¿hay movimiento y voz desde el frame 0? ¿el primer beat dura < 3.5 s?
  · ritmo visual: ¿algún tramo > 3 s sin un cambio visual fuerte? (corte, zoom, pop)
  · ritmo de voz: palabras por minuto y silencios largos
  · duración total, beats demasiado largos
  · loop: ¿el último frame se parece al primero?
  · audio: loudness integrada (objetivo −14 LUFS)
  · guion: CTA dentro del video (rompe el loop), gancho largo

Escribe out/<slug>/qa.json y out/<slug>/frames.png (hoja de contacto para revisar a ojo).
Por qué: las plataformas reparten por retención (cuánto del video se ve y si se repite).
Estas reglas son las causas medibles de esa retención; el algoritmo no se puede medir
antes de publicar, el video sí.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
QW, QH, QFPS = 90, 160, 15  # resolución de análisis (rápida)


def resolve_source(slug: str) -> str:
    """Si src/reels/<slug>/index.tsx declara source: "otro", el guion y la voz son de "otro"."""
    idx = ROOT / "src" / "reels" / slug / "index.tsx"
    if idx.exists():
        m = re.search(r'source:\s*"([a-z0-9-]+)"', idx.read_text(encoding="utf-8"))
        if m:
            return m.group(1)
    return slug


def frames_gray(video: Path) -> np.ndarray:
    cmd = ["ffmpeg", "-loglevel", "error", "-i", str(video), "-vf", f"fps={QFPS},scale={QW}:{QH},format=gray", "-f", "rawvideo", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.uint8).reshape(-1, QH, QW).astype(np.float32)


def loudness(video: Path) -> float | None:
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(video), "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True)
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    return float(m[-1]) if m else None


def similarity(a: np.ndarray, b: np.ndarray) -> float:
    a = a - a.mean()
    b = b - b.mean()
    d = np.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / d) if d else 1.0


def contact_sheet(video: Path, times: list[float], labels: list[str], out: Path):
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        return
    tiles = []
    for t in times:
        r = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", f"{max(0, t):.2f}", "-i", str(video), "-frames:v", "1", "-vf", "scale=270:480", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True)
        if r.stdout:
            from io import BytesIO

            tiles.append(Image.open(BytesIO(r.stdout)).convert("RGB"))
    if not tiles:
        return
    cols = min(6, len(tiles))
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * 270, rows * 510), (20, 20, 20))
    dr = ImageDraw.Draw(sheet)
    for k, (im, lab) in enumerate(zip(tiles, labels)):
        x, y = (k % cols) * 270, (k // cols) * 510
        sheet.paste(im, (x, y))
        dr.text((x + 6, y + 486), lab[:40], fill=(240, 240, 240))
    sheet.save(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("slug")
    ap.add_argument("--video")
    args = ap.parse_args()
    slug = args.slug
    video = Path(args.video) if args.video else ROOT / "out" / slug / "video.mp4"
    src = resolve_source(slug)
    tl_path = ROOT / "public" / "reels" / src / "timeline.json"
    spec_path = ROOT / "reels" / src / "reel.json"
    if not video.exists():
        sys.exit(f"No existe {video}. Renderiza primero: npm run render {slug}")
    tl = json.loads(tl_path.read_text(encoding="utf-8"))
    spec = json.loads(spec_path.read_text(encoding="utf-8")) if spec_path.exists() else {}

    checks: list[dict] = []

    def check(name: str, ok: bool, weight: int, detail: str, fix: str = "", partial: float | None = None):
        score = weight * (partial if partial is not None else (1.0 if ok else 0.0))
        checks.append({"check": name, "ok": ok, "score": round(score, 1), "max": weight, "detail": detail, "fix": "" if ok else fix})

    # ---------------- análisis del video
    fr = frames_gray(video)
    n = len(fr)
    dur = n / QFPS
    diff = np.abs(np.diff(fr, axis=0)).mean(axis=(1, 2))  # movimiento entre frames (0..255)
    motion = np.concatenate([[diff[0] if len(diff) else 0], diff])

    # eventos visuales "fuertes": picos de cambio (cortes, zooms, pops grandes)
    thr = max(2.0, float(np.percentile(diff, 80))) if len(diff) else 2.0
    events = [i / QFPS for i in range(1, len(diff)) if diff[i] > thr and diff[i] >= diff[i - 1] and (i + 1 >= len(diff) or diff[i] >= diff[i + 1])]
    pts = [0.0] + events + [dur]
    gaps = [(pts[i], pts[i + 1] - pts[i]) for i in range(len(pts) - 1)]
    worst = max(gaps, key=lambda g: g[1]) if gaps else (0, 0)
    long_gaps = [g for g in gaps if g[1] > 3.0]
    check(
        "ritmo visual (cambio fuerte cada ≤3 s)",
        not long_gaps,
        20,
        f"{len(events)} cambios fuertes, {len(events) / max(dur, 1) * 10:.1f} por cada 10 s; tramo más largo sin cambio: {worst[1]:.1f}s desde {worst[0]:.1f}s",
        "Agrega un evento en esos tramos: zoom de cámara a la siguiente palabra clave, Callout, Counter o cambio de escena: " + ", ".join(f"{a:.1f}s (+{d:.1f}s)" for a, d in long_gaps[:5]),
        partial=max(0.0, 1 - 0.25 * len(long_gaps)),
    )

    # tramos casi congelados (nada se mueve)
    still = motion < 0.15
    run, longest, at = 0, 0, 0
    for i, s in enumerate(still):
        run = run + 1 if s else 0
        if run > longest:
            longest, at = run, i - run + 1
    check(
        "nunca congelado",
        longest / QFPS < 1.0,
        10,
        f"tramo más largo sin movimiento: {longest / QFPS:.1f}s desde {at / QFPS:.1f}s",
        "Nada debe estar quieto >1 s: deja drift de cámara, pulsos, partículas o el fondo animado.",
    )

    first_motion = float(motion[1 : int(QFPS * 0.5)].mean()) if n > 8 else 0
    beats = tl["beats"]
    first_word = beats[0]["words"][0]["s"] if beats and beats[0]["words"] else 9
    hook_len = beats[0]["end"] - beats[0]["start"] if beats else 9
    check("gancho: movimiento desde el frame 0", first_motion > 0.4, 10, f"movimiento medio en 0-0.5 s: {first_motion:.2f}", "El primer frame ya debe moverse (algo entrando a cuadro, zoom, texto saliendo). Nada de fade-in desde negro.")
    check("gancho: voz inmediata", first_word <= 0.3, 5, f"primera palabra en {first_word:.2f}s", "Recorta el silencio inicial: la voz debe arrancar antes de 0.3 s.")
    hook_words = len(beats[0]["words"]) if beats else 0
    check(
        "gancho corto (≤3.5 s, ≤12 palabras)",
        hook_len <= 3.5 and hook_words <= 12,
        10,
        f"{hook_len:.1f}s, {hook_words} palabras",
        "El gancho es UNA frase que abre una pregunta. Muévelo todo lo demás al beat 2.",
        partial=1.0 if hook_len <= 3.5 and hook_words <= 12 else 0.5 if hook_len <= 5 else 0.0,
    )

    total_words = sum(len(b["words"]) for b in beats)
    voice_dur = (beats[-1]["end"] - beats[0]["start"]) if beats else dur
    wpm = total_words / max(voice_dur, 1) * 60
    check("ritmo de voz 150-195 ppm", 150 <= wpm <= 195, 10, f"{wpm:.0f} palabras/min", "Sube/baja 'speed' en voice de reel.json (1.05-1.2) o recorta texto.", partial=1.0 if 150 <= wpm <= 195 else 0.5 if 135 <= wpm <= 210 else 0.0)

    gaps_voice = []
    for a, b in zip(beats, beats[1:]):
        g = b["start"] - a["end"]
        if g > 0.6:
            gaps_voice.append((a["id"], g))
    check("sin silencios largos", not gaps_voice, 5, "pausas >0.6 s: " + (", ".join(f"{i} {g:.1f}s" for i, g in gaps_voice) or "ninguna"), "Baja 'pause' de esos beats; las pausas largas solo después del remate final.")

    long_beats = [(b["id"], b["end"] - b["start"]) for b in beats if b["end"] - b["start"] > 7.5]
    check("una idea por beat (≤7.5 s)", not long_beats, 5, ", ".join(f"{i} {d:.1f}s" for i, d in long_beats) or "todos ok", "Parte esos beats en dos; cada beat = una imagen nueva.")

    check("duración 20-75 s", 20 <= dur <= 75, 10, f"{dur:.1f}s", "Explicadores: 30-60 s es el punto dulce. Recorta el beat menos importante.", partial=1.0 if 20 <= dur <= 75 else 0.5 if dur <= 90 else 0.0)

    sim = similarity(fr[0], fr[-1]) if n > 2 else 0
    check("loop: último frame ≈ primero", sim > 0.85, 10, f"similitud {sim:.2f}", "Haz que la última escena termine con el mismo encuadre del gancho y que la última frase enlace con la primera.", partial=min(1.0, max(0.0, (sim - 0.5) / 0.35)))

    lufs = loudness(video)
    check("volumen −16 a −12 LUFS", lufs is not None and -16.5 <= lufs <= -11.5, 5, f"{lufs if lufs is not None else 'sin audio'} LUFS", "Revisa que voice.py haya normalizado (no uses --engine none para publicar) o baja la música.")

    texts = " ".join(b["text"] for b in beats).lower()
    cta = re.findall(r"s[ií]gueme|suscr[ií]bete|dale like|link en (la )?bio|comenta", texts)
    check("sin CTA dentro del video", not cta, 5, "ok" if not cta else f"encontrado: {cta}", "Mueve el CTA al caption: decirlo en el video corta el loop y baja la retención final.")

    score = round(sum(c["score"] for c in checks) / sum(c["max"] for c in checks) * 100) if checks else 0
    verdict = "LISTO PARA PUBLICAR" if score >= 85 else "CASI: corrige lo marcado" if score >= 70 else "NO PUBLICAR TODAVÍA"

    out_dir = ROOT / "out" / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    times = [0.05] + [(b["start"] + b["end"]) / 2 for b in beats] + [max(0, dur - 0.1)]
    labels = ["inicio"] + [b["id"] for b in beats] + ["final"]
    contact_sheet(video, times, labels, out_dir / "frames.png")
    report = {
        "slug": slug,
        "score": score,
        "verdict": verdict,
        "duration": round(dur, 2),
        "wpm": round(wpm),
        "visual_events_per_10s": round(len(events) / max(dur, 1) * 10, 2),
        "loop_similarity": round(sim, 3),
        "lufs": lufs,
        "hook_type": spec.get("hook_type"),
        "checks": checks,
    }
    (out_dir / "qa.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")

    print(f"\n  {slug}: {score}/100 — {verdict}\n")
    for c in checks:
        mark = "✓" if c["ok"] else "✗"
        print(f"  {mark} {c['check']:<42} {c['score']:>4}/{c['max']:<3} {c['detail']}")
        if c["fix"]:
            print(f"      → {c['fix']}")
    print(f"\n  hoja de contacto: out/{slug}/frames.png   ·   reporte: out/{slug}/qa.json\n")


if __name__ == "__main__":
    main()
