# ADR 0050 — Repetidor de capas (Vector y Motion)

**Estado:** aceptada (2026-12-19)

## Contexto

After Effects, Motion, Illustrator y Figma (con duplicados) permiten repetir un objeto con una transformación acumulada. Estudio solo permitía duplicar a mano (matriz `docs/paridad.md`, bloque A2).

## Decisión

- `LayerBase.repeater?: Repeater` (opcional, vale para cualquier capa): `copies` (2–100), `dx`, `dy`, `rotate` (° por copia), `scale` y `opacity` (factores acumulados por copia). Giro y escala se hacen sobre el centro de la capa (`repeatCopy` en `packages/document/src/repeater.ts`).
- Lienzo: `drawLayerContent` dibuja las copias de la última a la original (la original queda encima), cada una con su matriz y su opacidad. Máscara, estilos, opacidad y mezcla de la capa se aplican al conjunto.
- SVG: un `<g transform opacity>` por copia. PDF vectorial: la capa se rasteriza. Lottie: sale una sola copia, con aviso.
- Interfaz: sección **Repetidor** en los paneles de Vector y de Motion (misma `RepeaterSection`). Como es propiedad de la capa, se anima junto con ella en Motion (la capa entera se mueve con todas sus copias).
- Formato `.estudio`: campo opcional y aditivo, sin subir versión (sigue en v32).

## Consecuencias

- La selección, el hit-test y los tiradores siguen mostrando solo la capa original, no las copias.
- Los parámetros del repetidor (copias, desplazamiento…) no tienen fotogramas clave propios todavía; las formas generativas (estrellas, espirales, ondas) siguen pendientes.
