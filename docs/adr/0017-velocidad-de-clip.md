# ADR 0017: Velocidad de clip en Video

- Estado: aceptada
- Fecha: 2026-12-18

## Contexto

Video no podía hacer cámara lenta ni rápida. El reproductor ya tenía una tasa de reproducción global, pero el
clip no guardaba la suya.

## Decisión

- `VClip.speed` opcional (0.25–4). Ausente = 1×. Solo aplica a clips de medio (los títulos la ignoran).
- La `duration` del clip en la línea de tiempo **ya incluye** la velocidad: un clip de 10 s a 2× dura 5 s. Así
  los vecinos, el ripple y la exportación siguen usando solo `start` y `duration`.
- El tiempo de origen es `in + (t - start) × speed`. Cortar y recortar por el inicio avanzan `in` con esa misma
  proporción; recortar por el final se limita al largo del medio dividido entre la velocidad.
- `setClipSpeed` conserva el tramo de medio usado: cambia la duración y la acota a vecinos y fin del medio.
- Reproducción: `playbackRate = tasa del reproductor × velocidad` (el navegador conserva el tono). Exportación:
  el `AudioBufferSourceNode` usa la misma velocidad; el video se re-muestrea por tiempo de origen.
- `.estudio` sube de 13 a 14; no hace falta migración porque el campo es opcional.

## Consecuencias

- Sin remapeo de tiempo con curva (rampas) ni inversión de clip: quedan para después.
- Los fotogramas clave del clip siguen en tiempo de línea de tiempo, no de origen.
