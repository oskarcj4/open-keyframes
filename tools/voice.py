#!/usr/bin/env python3
"""Voz + tiempos por palabra para un reel.

  python3 tools/voice.py reels/<slug>/reel.json [--engine kokoro] [--voice em_alex] [--speed 1.12]

Qué hace:
  1. Sintetiza cada beat por separado (caché: solo re-sintetiza beats que cambiaron).
  2. Recorta silencios al inicio/fin de cada beat (ritmo apretado = más retención).
  3. Une los beats con la pausa indicada y normaliza volumen a -14 LUFS (estándar social).
  4. Obtiene el tiempo de cada palabra con faster-whisper (o estimación si no está).
  5. Escribe public/reels/<slug>/voice.wav y timeline.json, que usa Remotion.

Motores (--engine):
  kokoro-onnx local, gratis, liviano (sin PyTorch). pip install kokoro-onnx soundfile
              Descarga el modelo (~120 MB) de GitHub la primera vez. RECOMENDADO.
  kokoro      local, gratis, versión PyTorch. pip install kokoro soundfile (+ espeak-ng para español)
  piper       local, gratis. Necesita PIPER_MODEL=/ruta/es_MX-claude-high.onnx
  edge        gratis pero en la nube de Microsoft. pip install edge-tts. Muy buena voz en español.
  elevenlabs  de pago, la mejor calidad. ELEVENLABS_API_KEY y --voice <voice_id>
  say         macOS integrado (voz Paulina / Jorge...)
  espeak      espeak-ng (robótico; solo para pruebas)
  none        sin voz: silencio con tiempos estimados (para maquetar visuales antes)
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SR = 48000
FPS = 30


# ---------------------------------------------------------------- utilidades
def sh(cmd: list[str], **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        raise RuntimeError(f"Falló: {' '.join(cmd[:3])}...\n{r.stderr[-1500:]}")
    return r


def to_wav48(src: Path, dst: Path, trim=True):
    """Convierte cualquier audio a WAV 48k mono y recorta silencios de los extremos."""
    af = []
    if trim:
        af.append("silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02")
        af.append("areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-ac", "1", "-ar", str(SR)]
    if af:
        cmd += ["-af", ",".join(af)]
    sh(cmd + [str(dst)])


def read_wav(p: Path) -> np.ndarray:
    with wave.open(str(p)) as w:
        assert w.getframerate() == SR and w.getnchannels() == 1, "se esperaba 48k mono"
        return np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768


def write_wav(p: Path, x: np.ndarray):
    p.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(p), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


def norm_token(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9%]+", "", s)


def tts_clean(text: str) -> str:
    return re.sub(r"\s+", " ", text.replace("*", "")).strip()


def tokens_with_emph(text: str) -> list[dict]:
    """'Tu pantalla *no siente* tu dedo.' -> [{w:'Tu'},{w:'pantalla'},{w:'no',emph},{w:'siente',emph}...]"""
    out, emph = [], False
    for raw in text.split():
        starts, ends = raw.startswith("*"), raw.rstrip(".,!?;:…)\"'").endswith("*")
        if starts:
            emph = True
        out.append({"w": raw.replace("*", ""), "emph": emph})
        if ends:
            emph = False
    return [t for t in out if t["w"]]


# ---------------------------------------------------------------- motores TTS
LANG_KOKORO = {"es": "e", "en": "a", "en-gb": "b", "pt": "p", "fr": "f", "it": "i", "hi": "h", "ja": "j", "zh": "z"}
_kokoro = {}


KOKORO_ONNX_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
KOKORO_ONNX_FILES = ["kokoro-v1.0.int8.onnx", "voices-v1.0.bin"]


def kokoro_onnx_model():
    if "onnx" in _kokoro:
        return _kokoro["onnx"]
    from kokoro_onnx import Kokoro  # type: ignore
    import urllib.request

    d = Path(os.environ.get("OK_KOKORO_DIR", Path.home() / ".cache" / "open-keyframes" / "kokoro"))
    d.mkdir(parents=True, exist_ok=True)
    for f in KOKORO_ONNX_FILES:
        if not (d / f).exists():
            print(f"  · descargando {f} (una sola vez)…")
            urllib.request.urlretrieve(KOKORO_ONNX_URL + f, d / f)
    _kokoro["onnx"] = Kokoro(str(d / KOKORO_ONNX_FILES[0]), str(d / KOKORO_ONNX_FILES[1]))
    return _kokoro["onnx"]


def synth(engine: str, text: str, out: Path, lang: str, voice: str | None, speed: float):
    tmp = Path(tempfile.mkdtemp())
    try:
        if engine == "kokoro-onnx":
            import soundfile as sf  # type: ignore

            k = kokoro_onnx_model()
            v = voice or ("em_alex" if lang.startswith("es") else "am_michael")
            klang = {"es": "es", "en": "en-us", "pt": "pt-br", "fr": "fr-fr", "it": "it"}.get(lang.split("-")[0], lang)
            audio, sr = k.create(text, voice=v, speed=speed, lang=klang)
            sf.write(tmp / "a.wav", audio, sr)
            to_wav48(tmp / "a.wav", out)
        elif engine == "kokoro":
            from kokoro import KPipeline  # type: ignore
            import soundfile as sf  # type: ignore

            code = LANG_KOKORO.get(lang, "e")
            if code not in _kokoro:
                _kokoro[code] = KPipeline(lang_code=code)
            v = voice or ("em_alex" if code == "e" else "am_michael")
            chunks = [a for _, _, a in _kokoro[code](text, voice=v, speed=speed)]
            audio = np.concatenate([np.asarray(c) for c in chunks])
            sf.write(tmp / "a.wav", audio, 24000)
            to_wav48(tmp / "a.wav", out)
        elif engine == "piper":
            model = voice or os.environ.get("PIPER_MODEL")
            if not model:
                raise SystemExit("piper: define PIPER_MODEL=/ruta/modelo.onnx o --voice /ruta/modelo.onnx")
            exe = shutil.which("piper") or "piper"
            sh([exe, "--model", model, "--length_scale", f"{1 / speed:.3f}", "--output_file", str(tmp / "a.wav")], input=text)
            to_wav48(tmp / "a.wav", out)
        elif engine == "edge":
            import asyncio
            import edge_tts  # type: ignore

            v = voice or ("es-MX-JorgeNeural" if lang.startswith("es") else "en-US-AndrewNeural")
            rate = f"{round((speed - 1) * 100):+d}%"
            asyncio.run(edge_tts.Communicate(text, v, rate=rate).save(str(tmp / "a.mp3")))
            to_wav48(tmp / "a.mp3", out)
        elif engine == "elevenlabs":
            import urllib.request

            key = os.environ.get("ELEVENLABS_API_KEY")
            if not key or not voice:
                raise SystemExit("elevenlabs: necesita ELEVENLABS_API_KEY y --voice <voice_id>")
            body = json.dumps({"text": text, "model_id": "eleven_multilingual_v2", "voice_settings": {"stability": 0.4, "similarity_boost": 0.8, "speed": min(1.2, speed)}}).encode()
            req = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{voice}", data=body, headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"})
            (tmp / "a.mp3").write_bytes(urllib.request.urlopen(req).read())
            to_wav48(tmp / "a.mp3", out)
        elif engine == "say":
            v = voice or ("Paulina" if lang.startswith("es") else "Samantha")
            sh(["say", "-v", v, "-r", str(int(175 * speed)), "-o", str(tmp / "a.aiff"), text])
            to_wav48(tmp / "a.aiff", out)
        elif engine == "espeak":
            exe = shutil.which("espeak-ng") or shutil.which("espeak")
            if not exe:
                raise SystemExit("espeak-ng no está instalado")
            sh([exe, "-v", voice or lang, "-s", str(int(165 * speed)), "-w", str(tmp / "a.wav"), text])
            to_wav48(tmp / "a.wav", out)
        elif engine == "none":
            write_wav(out, np.zeros(int(SR * estimate_seconds(text, speed))))
        else:
            raise SystemExit(f"motor desconocido: {engine}")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def estimate_seconds(text: str, speed: float) -> float:
    words = len(text.split())
    pauses = len(re.findall(r"[.!?]", text)) * 0.25 + len(re.findall(r"[,;:]", text)) * 0.12
    return (words / (170 / 60) + pauses) / speed + 0.1


# ---------------------------------------------------------------- perfil de potencia
def power_profile() -> dict:
    """Perfil de tools/power.mjs (ok.config.json). Si no hay node, valores por defecto."""
    try:
        r = subprocess.run(["node", str(ROOT / "tools" / "power.mjs"), "--json"], capture_output=True, text=True, timeout=20)
        return json.loads(r.stdout)
    except Exception:
        return {"level": "balanced", "whisper": {"model": "small", "device": "auto"}}


# ---------------------------------------------------------------- tiempos por palabra
_whisper = None


def whisper_words(wav: Path, lang: str) -> list[tuple[str, float, float]] | None:
    global _whisper
    try:
        from faster_whisper import WhisperModel  # type: ignore
    except ImportError:
        return None
    if _whisper is None:
        # Linux + pip nvidia-cublas-cu12/cudnn: precargar las libs CUDA para ctranslate2.
        # (LD_LIBRARY_PATH no sirve dentro de un proceso ya iniciado; ctypes con RTLD_GLOBAL sí.)
        try:
            import ctypes
            import glob
            import site

            roots = site.getsitepackages() + [site.getusersitepackages()]
            for pat in ["nvidia/cublas/lib/libcublasLt.so.*", "nvidia/cublas/lib/libcublas.so.*", "nvidia/cudnn/lib/libcudnn*.so.*"]:
                for r in roots:
                    for lib in sorted(glob.glob(os.path.join(r, pat))):
                        try:
                            ctypes.CDLL(lib, mode=ctypes.RTLD_GLOBAL)
                        except OSError:
                            pass
        except Exception:
            pass
        prof = power_profile().get("whisper", {})
        size = os.environ.get("OK_WHISPER", prof.get("model", "small"))
        device = prof.get("device", "auto")
        compute = "float16" if device == "cuda" else "int8" if device == "cpu" else "auto"
        print(f"  · whisper {size} en {device} (perfil de potencia; cambia con tools/power.mjs u OK_WHISPER)")
        try:
            _whisper = WhisperModel(size, device=device, compute_type=compute)
        except Exception as e:  # sin GPU / sin modelo descargable
            print(f"  (whisper no disponible: {e}); uso estimación", file=sys.stderr)
            _whisper = False
    if _whisper is False:
        return None
    # Decodificamos con ffmpeg (16 kHz mono float) en vez de dejar que whisper use PyAV:
    # algunas versiones de PyAV rompen decode_audio de faster-whisper.
    pcm = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True, check=True).stdout
    audio = np.frombuffer(pcm, dtype=np.float32)
    try:
        segs, _ = _whisper.transcribe(audio, language=lang.split("-")[0], word_timestamps=True, vad_filter=False)
        return [(w.word.strip(), float(w.start), float(w.end)) for s in segs for w in (s.words or [])]
    except RuntimeError as e:
        if "cuda" not in str(e).lower() and "cublas" not in str(e).lower() and "cudnn" not in str(e).lower():
            raise
        print(f"  (whisper en GPU falló: {e}); sigo en CPU. Para GPU: pip install nvidia-cublas-cu12 nvidia-cudnn-cu12", file=sys.stderr)
        from faster_whisper import WhisperModel  # type: ignore

        _whisper = WhisperModel(os.environ.get("OK_WHISPER", "small"), device="cpu", compute_type="int8")
        segs, _ = _whisper.transcribe(audio, language=lang.split("-")[0], word_timestamps=True, vad_filter=False)
        return [(w.word.strip(), float(w.start), float(w.end)) for s in segs for w in (s.words or [])]


def speech_bounds(x: np.ndarray) -> tuple[float, float]:
    win = int(0.02 * SR)
    if len(x) < win * 2:
        return 0.0, len(x) / SR
    e = np.sqrt(np.convolve(x**2, np.ones(win) / win, mode="same"))
    on = np.where(e > max(0.01, e.max() * 0.08))[0]
    if len(on) == 0:
        return 0.0, len(x) / SR
    return on[0] / SR, on[-1] / SR


def estimate_words(tokens: list[dict], x: np.ndarray) -> list[tuple[float, float]]:
    """Reparte el tiempo hablado proporcional a la longitud de cada palabra (+ pausas por puntuación)."""
    a, b = speech_bounds(x)
    weights = []
    for t in tokens:
        w = 1.2 + len(norm_token(t["w"])) * 0.9
        weights.append(w)
    pause_after = [0.9 if re.search(r"[.!?…]$", t["w"]) else 0.45 if re.search(r"[,;:]$", t["w"]) else 0 for t in tokens]
    total = sum(weights) + sum(pause_after)
    scale = (b - a) / total if total else 0
    out, cur = [], a
    for w, p in zip(weights, pause_after):
        out.append((cur, cur + w * scale))
        cur += (w + p) * scale
    return out


SPOKEN_SYMBOLS = {"%": ["percent", "por", "ciento", "porciento"], "$": ["dollars", "dolares"], "&": ["and", "y"]}


def merge_heard(heard: list[tuple[str, float, float]], script: set[str]) -> list[tuple[str, float, float]]:
    """Une lo que whisper partió o abrevió para que empareje con el guion.

    - Compuestos: "deep" + "fakes" → "deepfakes", "fake" + "catcher" → "fakecatcher" (hasta 3 piezas).
    - Símbolos: whisper escribe "%" donde el guion dice "percent" / "por ciento".
    Sin esto esas palabras quedan sin tiempo real (se interpolan), y suelen ser justo las palabras ancla.
    """
    out: list[tuple[str, float, float]] = []
    i = 0
    while i < len(heard):
        w, s0, e0 = heard[i]
        merged = False
        for n in (3, 2):
            if i + n <= len(heard):
                cat = "".join(norm_token(h[0]) for h in heard[i : i + n])
                if cat in script and norm_token(w) not in script:
                    out.append((cat, s0, heard[i + n - 1][2]))
                    i += n
                    merged = True
                    break
        if merged:
            continue
        nw = norm_token(w)
        if nw.endswith("%") and nw != "%":  # "96%" → "96", "%"
            out.append((nw[:-1], s0, s0 + (e0 - s0) * 0.5))
            w, s0 = "%", s0 + (e0 - s0) * 0.5
            nw = "%"
        if nw == "%":
            words = [x for x in SPOKEN_SYMBOLS["%"] if x in script] or ["percent"]
            out.append((words[0], s0, e0))
        else:
            out.append((w, s0, e0))
        i += 1
    return out


def align(tokens: list[dict], heard: list[tuple[str, float, float]], dur: float) -> list[tuple[float, float]]:
    """Empareja el texto del guion con lo que whisper escuchó; interpola lo que no empareja."""
    A = [norm_token(t["w"]) for t in tokens]
    heard = merge_heard(heard, set(A))
    B = [norm_token(h[0]) for h in heard]
    times: list[tuple[float, float] | None] = [None] * len(A)
    for blk in difflib.SequenceMatcher(a=A, b=B, autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            _, s, e = heard[blk.b + k]
            times[blk.a + k] = (s, e)
    # interpolar huecos
    i = 0
    while i < len(times):
        if times[i] is not None:
            i += 1
            continue
        j = i
        while j < len(times) and times[j] is None:
            j += 1
        left = times[i - 1][1] if i > 0 else 0.0  # type: ignore[index]
        right = times[j][0] if j < len(times) else dur  # type: ignore[index]
        n = j - i
        for k in range(n):
            s = left + (right - left) * k / n
            times[i + k] = (s, left + (right - left) * (k + 1) / n)
        i = j
    return [t for t in times]  # type: ignore[misc]


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("reel", help="reels/<slug>/reel.json")
    ap.add_argument("--engine")
    ap.add_argument("--voice")
    ap.add_argument("--speed", type=float)
    ap.add_argument("--no-align", action="store_true", help="no usar whisper (estimación)")
    ap.add_argument("--tail", type=float, default=0.35, help="segundos extra al final")
    args = ap.parse_args()

    spec_path = Path(args.reel).resolve()
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    slug = spec["slug"]
    lang = spec.get("lang", "es")
    vcfg = spec.get("voice", {})
    engine = args.engine or vcfg.get("engine", "kokoro-onnx")
    voice = args.voice or vcfg.get("voice")
    speed = args.speed or float(vcfg.get("speed", 1.1))
    gap_default = float(vcfg.get("pause", 0.12))

    cache = spec_path.parent / ".cache"
    cache.mkdir(exist_ok=True)
    out_dir = ROOT / "public" / "reels" / slug
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"▶ {slug}: motor={engine} voz={voice or 'default'} velocidad={speed}")
    pieces, beats_out, cursor = [], [], 0.0
    for beat in spec["beats"]:
        text = beat["text"]
        spoken = tts_clean(beat.get("tts", text))  # "tts" permite pronunciación distinta del subtítulo
        key = hashlib.sha1(f"{engine}|{voice}|{speed}|{lang}|{spoken}".encode()).hexdigest()[:12]
        wav = cache / f"{beat['id']}-{key}.wav"
        if not wav.exists():
            print(f"  · sintetizando [{beat['id']}] {spoken[:60]}")
            synth(engine, spoken, wav, lang, voice, speed)
        x = read_wav(wav)
        dur = len(x) / SR
        toks = tokens_with_emph(text)
        heard = None if (args.no_align or engine == "none") else whisper_words(wav, lang)
        spans = align(toks, heard, dur) if heard else estimate_words(toks, x)
        words = [{"w": t["w"], "s": round(cursor + s, 3), "e": round(cursor + e, 3), **({"emph": True} if t["emph"] else {})} for t, (s, e) in zip(toks, spans)]
        beats_out.append({"id": beat["id"], "text": text, "start": round(cursor, 3), "end": round(cursor + dur, 3), "words": words})
        pause = float(beat.get("pause", gap_default))
        pieces += [x, np.zeros(int(SR * pause))]
        cursor += dur + pause

    audio = np.concatenate(pieces + [np.zeros(int(SR * args.tail))])
    raw = cache / "_voice_raw.wav"
    write_wav(raw, audio)
    final = out_dir / "voice.wav"
    if engine == "none":
        shutil.copy(raw, final)
    else:
        sh(["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw), "-af", "highpass=f=70,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,loudnorm=I=-14:TP=-1.5:LRA=7", "-ar", str(SR), "-ac", "1", str(final)])

    duration = round(len(audio) / SR, 3)
    cover = spec.get("cover", {})
    timeline = {"slug": slug, "title": spec.get("title"), "cover": {"text": cover.get("text", spec.get("title", "")), "at": cover.get("at")}, "fps": FPS, "duration": duration, "audio": None if engine == "none" else f"reels/{slug}/voice.wav", "engine": engine, "beats": beats_out}
    (out_dir / "timeline.json").write_text(json.dumps(timeline, ensure_ascii=False, indent=1), encoding="utf-8")
    nwords = sum(len(b["words"]) for b in beats_out)
    print(f"✓ {duration:.1f}s · {nwords} palabras · {nwords / max(duration, 1) * 60:.0f} ppm · {'whisper' if heard else 'estimado'}")
    print(f"  → public/reels/{slug}/timeline.json")


if __name__ == "__main__":
    main()
