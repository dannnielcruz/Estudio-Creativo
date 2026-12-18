# ADR 0032 — Revelado: ajustes locales

**Estado:** aceptada (2026-12-18)

## Contexto

Lightroom, Capture One, Luminar y Photoshop (capas de ajuste con máscara) permiten corregir solo una zona con degradado lineal, radial o pincel. Revelado solo ajustaba la imagen entera (matriz `docs/paridad.md`, bloque R2).

## Decisión

- `RasterLayer.local?: LocalAdjust[]` (máx. 12): `kind` (`linear`, `radial`, `brush`), `adj` (los mismos `Adjustments` de Revelado), geometría normalizada 0..1 sobre la imagen, `feather`, `invert`, `enabled` y, en pincel, `strokes` (máx. 200 trazos de 4000 puntos). Sube el `.estudio` a **v27**.
- La máscara se calcula por CPU (`localMask`, en `packages/document`), así que es la misma en vista previa, lienzo y exportación; el desarrollo del color usa el mismo camino WebGL de siempre.
- Orden de render: se revela con los ajustes globales y luego, uno tras otro, cada ajuste local se revela sobre ese resultado y se mezcla con su máscara (`destination-in`).
- En pantalla se dibujan arrastrando sobre la foto en Revelado; la geometría se guarda al soltar.

## Consecuencias

- Las máscaras se recalculan al cambiar los ajustes (con caché de resultado por imagen+ajustes+locales); con muchas capas locales a resolución completa puede notarse. Pendiente: mover la máscara a un shader.
- No hay aún asas para editar la geometría tras crearla ni máscaras por rango de color/luminosidad.
- Las capas de ajuste (`adjustsBelow`) y el video no usan ajustes locales.
- Enderezado con ángulo en el recorte queda pendiente (R2).
