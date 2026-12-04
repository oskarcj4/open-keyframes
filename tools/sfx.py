#!/usr/bin/env python3
"""Genera la librería de efectos de sonido y una cama musical, 100 % sintetizados.

Por qué sintetizados: cero problemas de copyright (TikTok/IG silencian audio con
derechos) y el repo puede ser MIT de punta a punta.

Uso:  python3 tools/sfx.py            # escribe public/sfx/*.wav y public/music/bed.wav
Requiere: numpy
"""
from __future__ import annotations

import wave
from pathlib import Path

import numpy as np

SR = 48000
ROOT = Path(__file__).resolve().parent.parent
rng = np.random.default_rng(7)


def t(sec: float) -> np.ndarray:
    return np.linspace(0, sec, int(SR * sec), endpoint=False)


def env(n: int, attack=0.005, decay=0.2, curve=4.0) -> np.ndarray:
    x = np.arange(n) / SR
    a = np.clip(x / max(attack, 1e-4), 0, 1)
    d = np.exp(-curve * np.clip(x - attack, 0, None) / max(decay, 1e-4))
    return a * d


def lowpass(x: np.ndarray, cutoff: np.ndarray | float) -> np.ndarray:
    """Filtro de un polo con cutoff variable (Hz)."""
    c = np.broadcast_to(np.asarray(cutoff, dtype=float), x.shape)
    alpha = 1 - np.exp(-2 * np.pi * c / SR)
    y = np.zeros_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += alpha[i] * (x[i] - acc)
        y[i] = acc
    return y


def norm(x: np.ndarray, peak=0.9) -> np.ndarray:
    m = np.max(np.abs(x)) or 1
    return x / m * peak


def write(name: str, x: np.ndarray, folder="sfx"):
    x = np.asarray(x, dtype=float)
    if x.ndim == 1:
        x = np.stack([x, x], axis=1)
    fade = min(len(x), int(0.004 * SR))
    x[-fade:] *= np.linspace(1, 0, fade)[:, None]
    out = ROOT / "public" / folder / f"{name}.wav"
    out.parent.mkdir(parents=True, exist_ok=True)
    data = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(str(out), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    print("✓", out.relative_to(ROOT))


def whoosh(sec=0.45, lo=300, hi=5000):
    n = int(SR * sec)
    noise = rng.standard_normal(n)
    shape = np.sin(np.linspace(0, np.pi, n)) ** 1.6
    cut = lo + (hi - lo) * np.sin(np.linspace(0, np.pi, n)) ** 2
    y = lowpass(noise, cut) * shape
    pan = np.linspace(-0.7, 0.7, n)
    return norm(np.stack([y * (1 - pan) / 2, y * (1 + pan) / 2], axis=1), 0.8)


def pop():
    x = t(0.12)
    f = 900 * np.exp(-x * 30) + 260
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(x), 0.001, 0.05)
    return norm(y, 0.8)


def click():
    n = int(SR * 0.03)
    y = rng.standard_normal(n) * env(n, 0.0005, 0.006, 6)
    return norm(lowpass(y, 6000) + 0.5 * np.sin(2 * np.pi * 2400 * t(0.03)) * env(n, 0.0005, 0.01), 0.7)


def tick():
    x = t(0.06)
    return norm(np.sin(2 * np.pi * 3200 * x) * env(len(x), 0.0005, 0.012, 5), 0.5)


def ding():
    x = t(1.2)
    partials = [(1, 1), (2.76, 0.5), (5.4, 0.25), (8.9, 0.12)]
    y = sum(a * np.sin(2 * np.pi * 1318 * r * x) * np.exp(-x * (2.5 + r)) for r, a in partials)
    return norm(y * env(len(x), 0.002, 1.0, 1), 0.6)


def riser(sec=1.4):
    x = t(sec)
    f = 200 * (2 ** (x / sec * 3))
    tone = np.sin(2 * np.pi * np.cumsum(f) / SR)
    noise = lowpass(rng.standard_normal(len(x)), 500 + 6000 * (x / sec) ** 2)
    y = (0.5 * tone + noise) * (x / sec) ** 2
    return norm(y, 0.7)


def boom():
    x = t(1.0)
    f = 120 * np.exp(-x * 6) + 38
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(x), 0.002, 0.6, 2.5)
    hit = lowpass(rng.standard_normal(len(x)), 900) * env(len(x), 0.001, 0.08, 6)
    return norm(sub + 0.5 * hit, 0.9)


def glitch():
    n = int(SR * 0.3)
    y = np.zeros(n)
    pos = 0
    while pos < n:
        ln = int(SR * rng.uniform(0.01, 0.04))
        seg = np.sign(np.sin(2 * np.pi * rng.uniform(200, 2000) * np.arange(ln) / SR)) * rng.uniform(0.3, 1)
        y[pos : pos + ln] = seg[: max(0, min(ln, n - pos))]
        pos += ln + int(SR * rng.uniform(0, 0.02))
    return norm(lowpass(y, 5000) * env(n, 0.001, 0.25, 2), 0.55)


def tap():
    x = t(0.15)
    body = np.sin(2 * np.pi * 520 * x) * env(len(x), 0.001, 0.04, 5)
    tr = lowpass(rng.standard_normal(len(x)), 3000) * env(len(x), 0.0005, 0.01, 6)
    return norm(body + 0.6 * tr, 0.7)


def zap():
    x = t(0.35)
    f = 2400 * np.exp(-x * 9) + 120
    carrier = np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR))
    noise = rng.standard_normal(len(x)) * 0.4
    return norm(lowpass(carrier + noise, 4500) * env(len(x), 0.001, 0.15, 3), 0.55)


def chord(freqs, sec, decay=0.5):
    x = t(sec)
    y = sum(np.sin(2 * np.pi * f * x) + 0.3 * np.sin(4 * np.pi * f * x) for f in freqs)
    return y * env(len(x), 0.003, decay, 3)


def success():
    a = chord([659.3, 830.6], 0.16, 0.12)
    b = chord([987.8, 1318.5], 0.5, 0.35)
    return norm(np.concatenate([a, b]), 0.55)


def error():
    a = chord([311.1, 329.6], 0.14, 0.12)
    b = chord([233.1, 246.9], 0.4, 0.3)
    return norm(np.concatenate([a, b]), 0.55)


def music_bed(bars=16, bpm=100):
    """Cama musical neutra: pad + bajo + hi-hat suave. Pensada para ir MUY baja bajo la voz."""
    beat = 60 / bpm
    total = bars * 4 * beat
    x = t(total)
    y = np.zeros((len(x), 2))
    prog = [[220.0, 261.6, 329.6], [174.6, 220.0, 261.6], [196.0, 246.9, 293.7], [164.8, 207.7, 246.9]]
    bar_n = int(4 * beat * SR)
    for b in range(bars):
        notes = prog[b % 4]
        s = b * bar_n
        seg = t(4 * beat)
        pad = sum(np.sin(2 * np.pi * f * seg + np.sin(2 * np.pi * 0.3 * seg)) for f in notes) / 3
        pad *= np.minimum(1, seg / 0.4) * np.minimum(1, (4 * beat - seg) / 0.4)
        bass = np.sin(2 * np.pi * notes[0] / 2 * seg) * (0.6 + 0.4 * np.cos(2 * np.pi * seg / beat))
        part = 0.35 * pad + 0.3 * bass
        e = min(len(part), len(x) - s)
        y[s : s + e, 0] += part[:e] * 0.95
        y[s : s + e, 1] += part[:e]
    # hi-hat en corcheas
    hh_n = int(0.05 * SR)
    hat = lowpass(rng.standard_normal(hh_n), 9000) - lowpass(rng.standard_normal(hh_n), 3000)
    hat *= env(hh_n, 0.0005, 0.02, 5)
    step = int(beat / 2 * SR)
    for k, s in enumerate(range(0, len(x) - hh_n, step)):
        g = 0.12 if k % 2 else 0.07
        y[s : s + hh_n] += (hat * g)[:, None]
    # kick suave en negras
    kick = boom()[: int(0.25 * SR)] * 0.5
    for s in range(0, len(x) - len(kick), int(beat * SR)):
        y[s : s + len(kick)] += kick[:, None]
    return norm(y, 0.6)


if __name__ == "__main__":
    write("whoosh", whoosh())
    write("swoosh", whoosh(0.3, 800, 9000))
    write("pop", pop())
    write("click", click())
    write("tick", tick())
    write("ding", ding())
    write("riser", riser())
    write("boom", boom())
    write("glitch", glitch())
    write("tap", tap())
    write("zap", zap())
    write("success", success())
    write("error", error())
    write("bed", music_bed(), folder="music")
