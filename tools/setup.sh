#!/usr/bin/env bash
# Instalación de open-keyframes. Idempotente: puedes correrlo varias veces.
set -e
cd "$(dirname "$0")/.."

ok()   { printf "  \033[32m✓\033[0m %s\n" "$1"; }
warn() { printf "  \033[33m!\033[0m %s\n" "$1"; }

if [ "$(uname)" = "Linux" ]; then
  echo "▶ Linux"
  if command -v apt-get >/dev/null; then
    MISSING=""
    for pkg in ffmpeg libnss3 libatk-bridge2.0-0 libgbm1 libxkbcommon0 libasound2t64 libgtk-3-0; do
      dpkg -s "$pkg" >/dev/null 2>&1 || MISSING="$MISSING $pkg"
    done
    if [ -n "$MISSING" ]; then warn "faltan paquetes para Chrome/ffmpeg:$MISSING  →  sudo apt install$MISSING"; else ok "dependencias del sistema (Chrome, ffmpeg)"; fi
  elif command -v dnf >/dev/null; then
    warn "Fedora: si Chrome no abre →  sudo dnf install nss atk at-spi2-atk libdrm libxkbcommon mesa-libgbm alsa-lib gtk3 ffmpeg"
  elif command -v pacman >/dev/null; then
    warn "Arch: si Chrome no abre →  sudo pacman -S --needed nss atk at-spi2-atk libdrm libxkbcommon mesa alsa-lib gtk3 ffmpeg"
  fi
  if command -v nvidia-smi >/dev/null && nvidia-smi >/dev/null 2>&1; then
    ok "GPU NVIDIA detectada: el render probará angle-egl → vulkan → angle (Chrome for Testing)"
    npx remotion browser ensure --chrome-mode=chrome-for-testing >/dev/null 2>&1 && ok "Chrome for Testing (para usar la GPU)"
  elif command -v lspci >/dev/null && lspci | grep -qi nvidia; then
    warn "hay una NVIDIA pero nvidia-smi no responde: instala el driver propietario (no nouveau) para acelerar el 3D"
  else
    warn "sin GPU NVIDIA visible: el 3D se renderiza por software (lento)"
  fi
fi

echo "▶ Node / Remotion"
command -v node >/dev/null || { echo "Necesitas Node 18+ (https://nodejs.org)"; exit 1; }
npm install --no-fund --no-audit >/dev/null && ok "dependencias npm"
if npx remotion browser ensure >/dev/null 2>&1; then ok "navegador de render de Remotion"; else warn "Remotion no pudo bajar su navegador: tools/render.mjs usará el Chrome instalado (o define OK_BROWSER)"; fi

echo "▶ ffmpeg"
command -v ffmpeg >/dev/null && ok "ffmpeg" || warn "instala ffmpeg (brew install ffmpeg / apt install ffmpeg / winget install ffmpeg)"

echo "▶ Python"
PY=${PYTHON:-python3}
PIP="$PY -m pip install -q"
$PY -m pip --version >/dev/null 2>&1 || { warn "pip no disponible"; }
$PIP numpy pillow 2>/dev/null || $PIP --break-system-packages numpy pillow
ok "numpy, pillow"

echo "▶ Voz (opcional pero recomendado)"
if $PIP kokoro-onnx soundfile 2>/dev/null || $PIP --break-system-packages kokoro-onnx soundfile 2>/dev/null; then ok "kokoro-onnx (TTS local; el modelo se baja de GitHub la primera vez)"; else warn "no se pudo instalar kokoro-onnx; usa --engine edge o piper"; fi
if $PIP faster-whisper 2>/dev/null || $PIP --break-system-packages faster-whisper 2>/dev/null; then ok "faster-whisper (tiempos exactos por palabra)"; else warn "sin faster-whisper: los tiempos se estimarán"; fi
if [ "$(uname)" = "Linux" ] && command -v nvidia-smi >/dev/null; then
  # whisper en GPU (Linux) necesita cuBLAS + cuDNN; si faltan, whisper usa CPU solo (también sirve)
  ($PIP nvidia-cublas-cu12 "nvidia-cudnn-cu12==9.*" 2>/dev/null || $PIP --break-system-packages nvidia-cublas-cu12 "nvidia-cudnn-cu12==9.*" 2>/dev/null) && ok "librerías CUDA para whisper en GPU"
fi

echo "▶ Imágenes (opcional)"
if $PIP rembg 2>/dev/null || $PIP --break-system-packages rembg 2>/dev/null; then ok "rembg (recorte de fondo para tools/image.py)"; else warn "sin rembg: las imágenes generadas no se recortan"; fi

echo "▶ Sonidos"
$PY tools/sfx.py >/dev/null && ok "efectos y música generados en public/"

echo "▶ Skills oficiales de Remotion (buenas prácticas para el agente)"
npx -y skills add remotion-dev/skills -y >/dev/null 2>&1 && ok "remotion-dev/skills" || warn "no se pudieron agregar (opcional)"

echo "▶ Verificación"
npx tsc --noEmit && ok "TypeScript"
if [ "$(uname)" = "Linux" ] && command -v nvidia-smi >/dev/null; then
  echo "  aceleración 3D (busca 'WebGL: Hardware accelerated'):"
  npm run -s gpu 2>/dev/null | grep -i -E "webgl|opengl|vulkan" | head -4 | sed 's/^/    /'
fi
echo
echo "> Potencia (cuánto de tu PC usar al renderizar)"
node tools/power.mjs | sed 's/^/  /'
[ -f ok.config.json ] || echo "  Elige tu nivel:  node tools/power.mjs --set power=eco|balanced|max gpu=auto|on|off concurrency=auto"
echo
echo "Listo. Prueba:  npm run studio      (abre el editor con el reel de ejemplo)"
echo "         o pide a tu agente:  /reel cómo funciona un disco SSD"
