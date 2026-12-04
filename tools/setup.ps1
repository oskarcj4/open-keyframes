# Instalación de open-keyframes en Windows (PowerShell).
#   powershell -ExecutionPolicy Bypass -File tools\setup.ps1
# Idempotente: puedes correrlo varias veces.
$ErrorActionPreference = "Continue"
Set-Location (Join-Path $PSScriptRoot "..")

function Ok($m)   { Write-Host "  [ok] $m" -ForegroundColor Green }
function Warn($m) { Write-Host "  [!]  $m" -ForegroundColor Yellow }

Write-Host "> Node / Remotion"
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host "Instala Node 18+:  winget install OpenJS.NodeJS.LTS"; exit 1 }
npm install --no-fund --no-audit | Out-Null; Ok "dependencias npm"
npx remotion browser ensure | Out-Null
if ($LASTEXITCODE -eq 0) { Ok "navegador de render de Remotion" } else { Warn "Remotion no pudo bajar su navegador: tools/render.mjs usara tu Chrome" }

Write-Host "> ffmpeg"
if (Get-Command ffmpeg -ErrorAction SilentlyContinue) { Ok "ffmpeg" } else { Warn "instala ffmpeg:  winget install Gyan.FFmpeg   (y reabre la terminal)" }

Write-Host "> Python"
$py = if (Get-Command python -ErrorAction SilentlyContinue) { "python" } elseif (Get-Command py -ErrorAction SilentlyContinue) { "py" } else { $null }
if (-not $py) { Write-Host "Instala Python 3.10+:  winget install Python.Python.3.12"; exit 1 }
& $py -m pip install -q numpy pillow; Ok "numpy, pillow"
& $py -m pip install -q kokoro-onnx soundfile
if ($LASTEXITCODE -eq 0) { Ok "kokoro-onnx (voz local; el modelo se baja de GitHub la primera vez)" } else { Warn "no se pudo instalar kokoro-onnx; usa --engine edge" }
& $py -m pip install -q faster-whisper
if ($LASTEXITCODE -eq 0) { Ok "faster-whisper (tiempos exactos por palabra; usa tu GPU NVIDIA si tienes CUDA)" } else { Warn "sin faster-whisper: los tiempos se estimaran" }
& $py -m pip install -q rembg
if ($LASTEXITCODE -eq 0) { Ok "rembg (recorte de fondo para tools/image.py)" } else { Warn "sin rembg" }

Write-Host "> Sonidos"
& $py tools/sfx.py | Out-Null; Ok "efectos y musica generados"

Write-Host "> Skills oficiales de Remotion"
npx -y skills add remotion-dev/skills -y | Out-Null

Write-Host "> Verificacion"
npx tsc --noEmit; if ($LASTEXITCODE -eq 0) { Ok "TypeScript" }

Write-Host ""
Write-Host "> Potencia (cuanto de tu PC usar al renderizar)"
node tools/power.mjs
if (-not (Test-Path ok.config.json)) { Write-Host "  Elige tu nivel:  node tools/power.mjs --set power=eco|balanced|max gpu=auto|on|off concurrency=auto" }

Write-Host ""
Write-Host "Listo. En Windows usa 'python' en lugar de 'python3' en los comandos de las skills."
Write-Host "Prueba:  npm run studio      o      npm run render airpods-ruido"
