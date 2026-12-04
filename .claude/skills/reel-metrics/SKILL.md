---
name: reel-metrics
description: Registra las métricas reales de reels publicados (vistas, retención, compartidos, seguidores) y encuentra qué decisiones de guion y edición se repiten en los mejores, actualizando learnings.md. Úsalo cuando el usuario traiga números de TikTok/Instagram/YouTube o pregunte qué está funcionando.
---

# Aprender de los resultados reales

```bash
python3 tools/metrics.py add <slug> --plataforma tiktok --vistas 120000 --likes 9000 \
   --comentarios 210 --compartidos 1300 --guardados 800 --seguidores 450 --watch 21.5 --completado 38
python3 tools/metrics.py report
```

Los números salen de TikTok Studio / Insights de Instagram / YouTube Studio. Pídeselos
al usuario (o que pegue una captura y tú los lees). Mide siempre a las 48-72 h para
comparar reels en igualdad de condiciones.

## Cómo leer el reporte

- **x mediana**: vistas contra la mediana de la cuenta. Por qué no vistas absolutas:
  dependen del tamaño de la cuenta y del día; la comparación contra ti mismo es lo único estable.
- **retención %** = watch promedio / duración. Es la señal que más pesa en la distribución.
  Si es baja con buen gancho, el problema está a mitad de video (mira qa.json de ese reel).
- **share%** y **segs/1k** (seguidores por cada mil vistas): calidad de la audiencia.
- Correlaciones (ρ) entre decisiones (duración, eventos/10 s, palabras/min, loop, tipo de gancho)
  y resultados. Con menos de 6-8 reels son ruido: no saques conclusiones todavía.

## Cerrar el ciclo

Cuando una conclusión se sostenga en 6+ reels, escríbela en `learnings.md` con la
evidencia ("ganchos `numero`: 2.1x la mediana, n=7"). `reel-script` lee ese archivo
antes de cada guion, así el sistema mejora con TUS datos y no con números de terceros.
No borres aprendizajes viejos: márcalos como superados si los datos nuevos los contradicen.
