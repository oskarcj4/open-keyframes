#!/usr/bin/env python3
"""Genera FOTOS y CLIPS realistas con IA para un reel (tomas "hero"), con cualquier proveedor.

  python3 tools/media.py models                                   # catálogo y precios
  python3 tools/media.py image <slug> <nombre> "<prompt>" [--aspect 9:16] [--res 2K] [--ref img.png ...]
  python3 tools/media.py video <slug> <nombre> "<prompt>" --start public/reels/<slug>/media/x.png
                               [--end y.png] [--seconds 5] [--vres 480p|1080p]
  python3 tools/media.py import <slug> <nombre> <archivo> [--source "app de Gemini"] [--used-prompt "..."]
                               # trae una foto/clip hecho a mano en una app (p. ej. tu suscripción): 0 $ de API
  Comunes: --provider fal|replicate|wavespeed|gemini  --model nano-banana-3|kling-4.5|...
           --estimate (solo calcula el coste, no gasta)  --dry-run (muestra la petición)

Salida: public/reels/<slug>/media/<nombre>.png|.mp4 y una línea en media/media.json
(prompt, proveedor, modelo, coste). En Remotion: <Photo src="reels/<slug>/media/x.png" />
o <Footage src="reels/<slug>/media/x.mp4" /> del kit.

Por qué existe: el 3D en tiempo real del kit es perfecto para diagramas y etiquetas, pero no
llega a "foto de producto". Los modelos de imagen y vídeo sí. Este script solo produce los
assets; el reel sigue siendo Remotion (texto, subtítulos, ritmo), que la IA no hace bien.

Por qué un catálogo (tools/media-models.json) y no código por proveedor: los modelos cambian
cada mes. Cambiar de proveedor o de modelo tiene que ser editar una línea de JSON.

Proveedor por defecto: --provider, si no OK_MEDIA_PROVIDER, si no ok.config.json → media.provider,
si no "fal". Claves por variable de entorno (FAL_KEY, REPLICATE_API_TOKEN, WAVESPEED_API_KEY,
GEMINI_API_KEY). En entornos con proxy que inyecta la clave, pon cualquier valor
(p. ej. FAL_KEY=proxy-injected): el proxy la sustituye.
Dare (trydare.com) no tiene API HTTP pública: si su conector MCP está activo, el agente usa
sus herramientas directamente (ver .claude/skills/reel-media/SKILL.md).
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = json.loads((Path(__file__).with_name("media-models.json")).read_text(encoding="utf-8"))

DEFAULTS = {"image": "nano-banana-3", "video": "kling-4.5"}
# Calidad fija que se añade a todo prompt de imagen: misma estética entre reels y sin marcas
# (regla 8 de reel-visuals: nada de logos ni productos reconocibles de terceros).
STYLE_SUFFIX = " No logos, no brand names, no text, no watermark."


# ---------- utilidades ----------

def config_provider() -> str:
    if os.environ.get("OK_MEDIA_PROVIDER"):
        return os.environ["OK_MEDIA_PROVIDER"]
    cfg = ROOT / "ok.config.json"
    if cfg.exists():
        try:
            return json.loads(cfg.read_text(encoding="utf-8")).get("media", {}).get("provider", "fal")
        except json.JSONDecodeError:
            pass
    return "fal"


def http(url: str, body: dict | None, headers: dict, method: str = "POST", timeout: int = 900) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json", **headers}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:1500]
        sys.exit(f"✗ HTTP {e.code} de {url.split('?')[0]}\n{detail}")


def download(url: str) -> bytes:
    if url.startswith("data:"):
        return base64.b64decode(url.split(",", 1)[1])
    with urllib.request.urlopen(url, timeout=600) as r:
        return r.read()


def data_uri(path: str, max_bytes: int = 8_000_000) -> str:
    """Archivo local → data URI. Si pesa mucho, se re-comprime a JPEG (los proveedores limitan tamaño)."""
    p = Path(path)
    raw = p.read_bytes()
    mime = "image/png" if p.suffix.lower() == ".png" else "image/jpeg"
    if len(raw) > max_bytes:
        from PIL import Image  # pillow ya está en requirements

        im = Image.open(io.BytesIO(raw)).convert("RGB")
        im.thumbnail((2160, 3840))
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=92)
        raw, mime = buf.getvalue(), "image/jpeg"
    return f"data:{mime};base64,{base64.b64encode(raw).decode()}"


def dig(obj, path: str):
    for k in path.split("."):
        obj = obj[int(k)] if isinstance(obj, list) else obj[k]
    return obj


FAL_SIZES = {"9:16": "portrait_16_9", "16:9": "landscape_16_9", "1:1": "square_hd", "3:4": "portrait_4_3", "4:3": "landscape_4_3"}


def fmt(value, how: str | None):
    if how == "int":
        return int(value)
    if how == "str":
        return str(value)
    if how == "lower":
        return str(value).lower()
    if how == "veo_s":  # Veo solo acepta 4s/6s/8s: redondea hacia arriba
        s = int(value)
        return f"{min([4, 6, 8], key=lambda x: (x < s, abs(x - s)))}s"
    if how == "fal_size":
        return FAL_SIZES.get(value, "portrait_16_9")
    return value


def build_input(model: dict, args: dict) -> dict:
    out = dict(model.get("fixed", {}))
    for key, target in model.get("map", {}).items():
        if args.get(key) in (None, [], ""):
            continue
        name, how = (target, None) if isinstance(target, str) else (target["to"], target.get("fmt"))
        out[name] = fmt(args[key], how)
    return out


def estimate(model: dict, kind: str, seconds: int, vres: str) -> str:
    pps = model.get("price_per_s", {})
    if kind == "video" and vres in pps:
        return f"≈ {pps[vres] * seconds:.2f} $ ({seconds} s a {vres}, {pps[vres]} $/s)"
    return model.get("price", "sin precio en el catálogo")


# ---------- proveedores ----------

def run_fal(prov, model, payload, refs):
    endpoint = model.get("ref_endpoint") if refs and model.get("ref_endpoint") else model["endpoint"]
    return http(prov["base"] + endpoint, payload, auth_header(prov))


def run_replicate(prov, model, payload, refs):
    h = {**auth_header(prov), "Prefer": "wait=60"}
    res = http(prov["base"] + model["endpoint"] + "/predictions", {"input": payload}, h)
    while res.get("status") not in ("succeeded", "failed", "canceled"):
        time.sleep(3)
        res = http(res["urls"]["get"], None, h, method="GET")
    if res["status"] != "succeeded":
        sys.exit(f"✗ Replicate: {res.get('error')}")
    out = res["output"]
    return {"output": out if isinstance(out, list) else [out]}


def run_wavespeed(prov, model, payload, refs):
    endpoint = model.get("ref_endpoint") if refs and model.get("ref_endpoint") else model["endpoint"]
    h = auth_header(prov)
    res = http(prov["base"] + endpoint, payload, h)
    pid = res["data"]["id"]
    while True:
        time.sleep(3)
        r = http(f"{prov['base']}predictions/{pid}/result", None, h, method="GET")
        st = r["data"]["status"]
        if st == "completed":
            return r
        if st == "failed":
            sys.exit(f"✗ WaveSpeed: {r['data'].get('error')}")


def run_gemini(prov, model, args, refs):
    parts = [{"text": args["prompt"]}]
    for uri in refs:
        mime, b64 = uri[5:].split(";base64,")
        parts.append({"inlineData": {"mimeType": mime, "data": b64}})
    body = {
        "contents": [{"parts": parts}],
        "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": args["aspect"], "imageSize": args["res"]}},
    }
    res = http(f"{prov['base']}{model['endpoint']}:generateContent", body, auth_header(prov))
    for part in res["candidates"][0]["content"]["parts"]:
        if "inlineData" in part:
            return {"_bytes": base64.b64decode(part["inlineData"]["data"])}
    sys.exit("✗ Gemini no devolvió imagen: " + json.dumps(res)[:800])


RUNNERS = {"fal": run_fal, "replicate": run_replicate, "wavespeed": run_wavespeed, "gemini": run_gemini}


def auth_header(prov) -> dict:
    a = prov["auth"]
    key = os.environ.get(a["env"])
    if not key:
        sys.exit(f"✗ Falta la variable {a['env']}. Crea la clave en el proveedor y expórtala "
                 f"(en un entorno con proxy que inyecta claves basta {a['env']}=proxy-injected).")
    return {a["header"]: a["prefix"] + key}


# ---------- importar lo generado a mano ----------

def cmd_import(a):
    """Trae al reel una foto o un clip hecho a mano (app de Gemini, Flow, Midjourney…): 0 $ de API.

    Recorta al centro a 9:16 si hace falta (las apps suelen devolver 1:1 o 3:4) y lo registra
    en media.json con el prompt usado, igual que una generación por API.
    """
    if not (a.slug and a.name and a.prompt):
        sys.exit('uso: media.py import <slug> <nombre> <archivo> [--source "app de Gemini"] [--used-prompt "..."]')
    src = Path(a.prompt)
    if not src.exists():
        sys.exit(f"no existe {src}")
    out_dir = ROOT / "public" / "reels" / a.slug / "media"
    out_dir.mkdir(parents=True, exist_ok=True)
    is_video = src.suffix.lower() in (".mp4", ".mov", ".webm")
    if is_video:
        out = out_dir / f"{a.name}.mp4"
        out.write_bytes(src.read_bytes())  # si no es 9:16, <Footage> lo recorta con object-fit: cover
    else:
        from PIL import Image

        im = Image.open(src).convert("RGB")
        w, h = im.size
        if abs(w / h - 9 / 16) > 0.01:  # recorte central a 9:16
            if w / h > 9 / 16:
                nw = round(h * 9 / 16)
                im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
            else:
                nh = round(w * 16 / 9)
                im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
            print(f"  recortado de {w}x{h} a {im.size[0]}x{im.size[1]} (9:16, centro)")
        out = out_dir / f"{a.name}.png"
        im.save(out)
    log = out_dir / "media.json"
    entries = json.loads(log.read_text(encoding="utf-8")) if log.exists() else []
    entries.append({"name": a.name, "kind": "video" if is_video else "image", "provider": "manual",
                    "source": a.source, "prompt": a.used_prompt, "cost_usd": 0})
    log.write_text(json.dumps(entries, ensure_ascii=False, indent=1), encoding="utf-8")
    rel = out.relative_to(ROOT / "public").as_posix()
    print(f"✓ public/{rel}  →  {'<Footage' if is_video else '<Photo'} src=\"{rel}\" />")


# ---------- CLI ----------

def cmd_models():
    for pname, prov in CATALOG["providers"].items():
        print(f"\n{pname}  (clave: {prov['auth']['env']})")
        for mname, m in prov["models"].items():
            ok = "✓" if m.get("verified") else "· sin verificar"
            print(f"  {m['kind']:5} {mname:15} {ok:16} {m.get('price', '')}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("kind", choices=["image", "video", "models", "import"])
    ap.add_argument("slug", nargs="?")
    ap.add_argument("name", nargs="?")
    ap.add_argument("prompt", nargs="?", default="")
    ap.add_argument("--provider")
    ap.add_argument("--model")
    ap.add_argument("--aspect", default="9:16")
    ap.add_argument("--res", default="1K", help="imagen: 1K/2K/4K (1K por defecto: lo barato para experimentar; sube solo la toma final)")
    ap.add_argument("--ref", action="append", default=[], help="imagen de referencia (repetible)")
    ap.add_argument("--start", help="video: primer fotograma")
    ap.add_argument("--end", help="video: último fotograma")
    ap.add_argument("--seconds", type=int, default=5)
    ap.add_argument("--vres", help="video: por defecto la resolución más barata del modelo (borrador); 1080p solo para la toma aprobada")
    ap.add_argument("--source", default="app de Gemini", help="import: de dónde sale el archivo")
    ap.add_argument("--used-prompt", default="", help="import: el prompt que se usó")
    ap.add_argument("--raw-prompt", action="store_true", help="no añadir el sufijo sin-marcas")
    ap.add_argument("--estimate", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    if a.kind == "models":
        return cmd_models()
    if a.kind == "import":
        return cmd_import(a)
    if not (a.slug and a.name and a.prompt):
        sys.exit("uso: media.py image|video <slug> <nombre> \"<prompt>\" [opciones]  (ver --help)")

    pname = a.provider or config_provider()
    prov = CATALOG["providers"].get(pname) or sys.exit(f"proveedor desconocido: {pname}")
    mname = a.model or DEFAULTS[a.kind]
    model = prov["models"].get(mname) or sys.exit(f"{pname} no tiene '{mname}' en tools/media-models.json (mira `media.py models`)")
    if model["kind"] != a.kind:
        sys.exit(f"'{mname}' es un modelo de {model['kind']}, no de {a.kind}")
    if a.kind == "video" and not a.start:
        sys.exit("video necesita --start (la foto que se anima)")
    if a.kind == "video" and not a.vres:
        a.vres = (model.get("vres") or ["480p"])[0]  # la más barata: se experimenta en borrador
    if a.kind == "video" and model.get("vres") and a.vres not in model["vres"]:
        sys.exit(f"{mname} acepta --vres {model['vres']}")

    cost = estimate(model, a.kind, a.seconds, a.vres)
    flag = "" if model.get("verified") else "  (⚠ modelo sin verificar en el catálogo)"
    print(f"▶ {a.kind} {a.name} · {pname}/{mname} · {cost}{flag}")
    if a.estimate:
        return

    prompt = a.prompt if a.raw_prompt or a.kind == "video" else a.prompt + STYLE_SUFFIX
    refs = [data_uri(r) for r in a.ref]
    args = {"prompt": prompt, "aspect": a.aspect, "res": a.res, "refs": refs,
            "start": data_uri(a.start) if a.start else None, "end": data_uri(a.end) if a.end else None,
            "seconds": a.seconds, "vres": a.vres}
    payload = args if prov["style"] == "gemini" else build_input(model, args)
    if a.dry_run:
        short = {k: (v[:60] + "…" if isinstance(v, str) and v.startswith("data:") else v) for k, v in payload.items() if k != "refs"}
        print(json.dumps(short, ensure_ascii=False, indent=1))
        return

    t0 = time.time()
    res = RUNNERS[prov["style"]](prov, model, payload, refs)
    blob = res["_bytes"] if "_bytes" in res else download(dig(res, model["out"]))
    ext = ".mp4" if a.kind == "video" else ".png"
    out = ROOT / "public" / "reels" / a.slug / "media" / f"{a.name}{ext}"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(blob)

    real_cost = (res.get("usage") or {}).get("cost") if isinstance(res, dict) else None
    log = out.parent / "media.json"
    entries = json.loads(log.read_text(encoding="utf-8")) if log.exists() else []
    entries.append({"name": a.name, "kind": a.kind, "provider": pname, "model": mname, "prompt": prompt,
                    "seconds": a.seconds if a.kind == "video" else None, "estimate": cost,
                    "cost_usd": real_cost, "took_s": round(time.time() - t0, 1)})
    log.write_text(json.dumps(entries, ensure_ascii=False, indent=1), encoding="utf-8")
    rel = out.relative_to(ROOT / "public").as_posix()
    tag = f'<Footage src="{rel}" />' if a.kind == "video" else f'<Photo src="{rel}" />'
    print(f"✓ public/{rel}  ({len(blob) // 1024} KB, {time.time() - t0:.0f} s){f', coste {real_cost} $' if real_cost else ''}  →  {tag}")


if __name__ == "__main__":
    main()
