# ADR 0014 — Giro no destructivo de capas de pintura

**Estado:** aceptada (2026-12-18)

## Contexto

Transformar una capa de pintura en Foto horneaba el resultado en píxeles, así que girar y volver a girar degradaba la imagen. Un objeto inteligente completo (incrustar o vincular un archivo y editarlo aparte) es un trabajo mucho mayor.

## Decisión

- `RasterLayer.rotation?: number` (grados, alrededor del centro de la capa). El bitmap original no se toca: el render y el pick de capa giran el rectángulo al dibujar.
- Campo «Giro (°)» en el panel de la capa. Un giro múltiplo de 360 no se guarda.
- Una capa girada no se puede pintar, rellenar ni retocar (la app lo avisa); **Capa → Rasterizar capa** aplica el giro a los píxeles (y deshacer lo devuelve). Los filtros trabajan sobre el bitmap original, así que se pueden aplicar antes o después de girar.
- `.estudio` sube a **v12**; v4–v11 se abren sin migración (campo opcional).

## Consecuencias

- Es la parte de «objeto inteligente» que más se usa (transformar sin perder calidad); incrustar y vincular archivos, y editar su contenido, siguen pendientes.
- La caja de la capa mostrada al seleccionar se gira con ella; las guías, el imán y las máscaras siguen midiendo el rectángulo sin girar.
