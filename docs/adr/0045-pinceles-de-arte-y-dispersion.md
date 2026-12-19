# ADR 0045 — Vector: pincel de arte y de dispersión

**Estado:** aceptada (2026-12-19)

## Contexto

Illustrator, Affinity e Inkscape permiten que un trazo se convierta en copias de una forma a lo largo del trazado (pincel de arte, de dispersión, de patrón). Estudio solo tenía trazo continuo con guiones (matriz `docs/paridad.md`, bloque V2).

## Decisión

- `PathLayer.brush?: PathBrush` (opcional): forma (círculo, cuadrado, rombo, estrella, hoja, flecha), tamaño, separación (% del tamaño), dispersión perpendicular (px), variación de tamaño y de giro, giro según el trazo, afinado (ninguno, al final, ambos) y semilla.
- Si hay pincel y borde, el borde no se traza: se rellena con el color del borde un conjunto de subtrazados generado por `brushSubpaths` (`packages/document/src/brush.ts`). Es determinista por la semilla, así el lienzo, el SVG y los guardados coinciden. Máximo 4000 copias por capa.
- Lienzo: un `Path2D` en caché por (subpaths, pincel). SVG: las copias salen como un `<path>` relleno junto al trazado original. PDF vectorial: la capa se rasteriza (no es vector puro). Lottie: sale el trazo normal y se avisa.
- Panel Apariencia de Vector: «Pincel de arte…» bajo el borde, con forma, tamaño, separación, dispersión, variaciones, giro y afinado; «Otra tirada» cambia la semilla y «Quitar» vuelve al trazo normal. Comando del buscador «Pincel de arte y de dispersión».
- Formato: campo opcional y aditivo, **sin subir** `FILE_VERSION` (sigue en 32). Un lector antiguo ignora `brush` y dibuja el trazo normal.

## Consecuencias

- El pincel usa formas predefinidas; no hay aún formas propias (usar un trazado del documento como pincel) ni deformación del dibujo a lo largo de la curva (pincel de arte de estiramiento).
- La zona de selección sigue siendo el trazado base, no las copias.
