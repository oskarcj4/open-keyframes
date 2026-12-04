#!/usr/bin/env python3
"""Genera objetos realistas / 3D para un reel y les quita el fondo.

  python3 tools/image.py <slug> <nombre> "<descripción del objeto>" [--provider openai] [--no-cutout]
  python3 tools/image.py pantalla-tactil servidor "rack server 1U, brushed aluminum, front LEDs"

Salida: public/reels/<slug>/img/<nombre>.png  (fondo transparente) → úsalo con <Asset src="reels/<slug>/img/<nombre>.png" />

Por qué: el look "studio" mezcla diagramas limpios con OBJETOS con volumen (un servidor,
un microondas, un globo). Generarlos con un prompt de estilo fijo da consistencia entre
reels y evita usar fotos con derechos.

Proveedores (--provider o env OK_IMAGE_PROVIDER):
  openai     OPENAI_API_KEY      (gpt-image-1, soporta fondo transparente directo)
  replicate  REPLICATE_API_TOKEN (FLUX schnell, barato y rápido)
  fal        FAL_KEY             (FLUX schnell)
  comfyui    COMFYUI_URL=http://127.0.0.1:8188  (local, gratis; usa tu GPU)
  file       --file ruta.png     (usa una imagen tuya; solo recorta y guarda)
Recorte de fondo: pip install rembg  (corre local; si no está, se guarda sin recortar).
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

STYLE = (
    "{subject}. Single isolated object, centered, three-quarter view, studio product render, "
    "soft key light from top-left, subtle rim light, physically based materials, high detail, "
    "plain pure black background, no text, no logos, no brand names, no watermark"
)


def http_json(url: str, body: dict | None, headers: dict, method: str = "POST") -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json", **headers}, method=method)
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.loads(r.read())


def download(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=180) as r:
        return r.read()


def gen_openai(prompt: str) -> bytes:
    key = os.environ["OPENAI_API_KEY"]
    res = http_json(
        "https://api.openai.com/v1/images/generations",
        {"model": "gpt-image-1", "prompt": prompt.replace("plain pure black background", "transparent background"), "size": "1024x1024", "background": "transparent", "quality": "high"},
        {"Authorization": f"Bearer {key}"},
    )
    return base64.b64decode(res["data"][0]["b64_json"])


def gen_replicate(prompt: str) -> bytes:
    tok = os.environ["REPLICATE_API_TOKEN"]
    h = {"Authorization": f"Bearer {tok}", "Prefer": "wait"}
    res = http_json("https://api.replicate.com/v1/models/black-forest-labs/flux-schnell/predictions", {"input": {"prompt": prompt, "aspect_ratio": "1:1", "output_format": "png"}}, h)
    while res.get("status") not in ("succeeded", "failed", "canceled"):
        time.sleep(1.5)
        res = http_json(res["urls"]["get"], None, h, method="GET")
    if res["status"] != "succeeded":
        raise RuntimeError(res.get("error"))
    out = res["output"]
    return download(out[0] if isinstance(out, list) else out)


def gen_fal(prompt: str) -> bytes:
    key = os.environ["FAL_KEY"]
    res = http_json("https://fal.run/fal-ai/flux/schnell", {"prompt": prompt, "image_size": "square_hd"}, {"Authorization": f"Key {key}"})
    return download(res["images"][0]["url"])


def gen_comfyui(prompt: str) -> bytes:
    """Flujo mínimo txt2img con el checkpoint que tengas cargado (SDXL/FLUX). Ajusta OK_COMFY_CKPT."""
    base = os.environ.get("COMFYUI_URL", "http://127.0.0.1:8188").rstrip("/")
    ckpt = os.environ.get("OK_COMFY_CKPT", "sd_xl_base_1.0.safetensors")
    wf = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ckpt}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["1", 1]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"text": "text, logo, watermark, blurry, lowres", "clip": ["1", 1]}},
        "4": {"class_type": "EmptyLatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": 1}},
        "5": {"class_type": "KSampler", "inputs": {"model": ["1", 0], "positive": ["2", 0], "negative": ["3", 0], "latent_image": ["4", 0], "seed": 7, "steps": 24, "cfg": 6.5, "sampler_name": "dpmpp_2m", "scheduler": "karras", "denoise": 1}},
        "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
        "7": {"class_type": "SaveImage", "inputs": {"images": ["6", 0], "filename_prefix": "okf"}},
    }
    pid = http_json(f"{base}/prompt", {"prompt": wf}, {})["prompt_id"]
    for _ in range(600):
        time.sleep(1)
        hist = http_json(f"{base}/history/{pid}", None, {}, method="GET")
        if pid in hist:
            img = hist[pid]["outputs"]["7"]["images"][0]
            return download(f"{base}/view?filename={img['filename']}&subfolder={img['subfolder']}&type={img['type']}")
    raise TimeoutError("ComfyUI no respondió")


def cutout(png: bytes) -> bytes:
    try:
        from rembg import remove  # type: ignore
    except ImportError:
        print("  (rembg no instalado: se guarda sin recortar — pip install rembg)", file=sys.stderr)
        return png
    return remove(png)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("slug")
    ap.add_argument("name")
    ap.add_argument("subject", nargs="?", default="")
    ap.add_argument("--provider", default=os.environ.get("OK_IMAGE_PROVIDER", "openai"))
    ap.add_argument("--file", help="usar una imagen existente (provider=file)")
    ap.add_argument("--no-cutout", action="store_true")
    ap.add_argument("--raw-prompt", action="store_true", help="no agregar el estilo fijo")
    a = ap.parse_args()

    out = ROOT / "public" / "reels" / a.slug / "img" / f"{a.name}.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    prompt = a.subject if a.raw_prompt else STYLE.format(subject=a.subject)
    if a.file:
        a.provider = "file"
    print(f"▶ {a.name} via {a.provider}")
    gens = {"openai": gen_openai, "replicate": gen_replicate, "fal": gen_fal, "comfyui": gen_comfyui}
    if a.provider == "file":
        png = Path(a.file).read_bytes()
    elif a.provider in gens:
        try:
            png = gens[a.provider](prompt)
        except KeyError as e:
            sys.exit(f"Falta la variable de entorno {e} para {a.provider}")
    else:
        sys.exit(f"proveedor desconocido: {a.provider}")
    if not a.no_cutout and a.provider != "openai":
        png = cutout(png)
    out.write_bytes(png)
    meta = out.with_suffix(".json")
    meta.write_text(json.dumps({"prompt": prompt, "provider": a.provider}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"✓ public/reels/{a.slug}/img/{a.name}.png  →  <Asset src=\"reels/{a.slug}/img/{a.name}.png\" x={{540}} y={{900}} w={{700}} />")


if __name__ == "__main__":
    main()
