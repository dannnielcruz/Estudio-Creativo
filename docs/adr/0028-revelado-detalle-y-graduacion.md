# ADR 0028 — Revelado: neblina, textura, grano, reducción de ruido y graduación de color

**Estado:** aceptada (2026-12-18)

## Contexto

Lightroom, Capture One y Darktable comparten estos ajustes (matriz `docs/paridad.md`, bloque R1) y Revelado no los tenía.

## Decisión

- `Adjustments` gana ocho números opcionales (0 = sin efecto): `dehaze` (−100..100), `texture` (−100..100), `grain` (0..100), `denoise` (0..100) y la graduación de color en dos zonas, `toneShadowHue/Sat` y `toneHighHue/Sat` (tono 0..360, intensidad 0..100). Sube el `.estudio` a **v23**; los archivos anteriores abren con todos en 0 y los nuevos en la app vieja solo pierden estos ajustes.
- Se calculan en el sombreador WebGL de `develop.ts`. La neblina, la graduación y el grano son por píxel y tienen paridad en CPU (`developPixel`). Textura y reducción de ruido usan vecinos y, como claridad y nitidez, no están en el respaldo CPU.
- La reducción de ruido es un filtro bilateral 3×3 (conserva bordes). La neblina aproxima el canal oscuro por píxel, sin estimar la luz atmosférica global.
- Revelado y las capas de ajuste usan el mismo motor, así que los efectos valen en ambos sitios.

## Consecuencias

- El grano depende de la posición normalizada, no de los píxeles de origen: al cambiar el tamaño de la imagen el patrón se reescala.
- No hay reducción de ruido por canal (luminancia vs. color) ni textura multi-escala; pueden añadirse sin cambiar el formato.
