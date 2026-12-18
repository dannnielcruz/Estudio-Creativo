# ADR 0013 — Capas de ajuste

**Estado:** aceptada (2026-12-18)

## Contexto

Los ajustes de Revelado solo se aplicaban a una foto concreta. En Photoshop los ajustes viven en capas propias que afectan a todo lo de abajo, se enmascaran y se pueden apagar o bajar de opacidad.

## Decisión

- No se añade un tipo de capa nuevo: una capa de pintura sin imagen (`assetId: null`) con `adjustsBelow: true` y sus `adjustments` (los mismos de Revelado) es una capa de ajuste. Así máscaras, recorte, opacidad, visibilidad, orden y deshacer funcionan sin cambios.
- Render (`drawAdjustLayer` en `render.ts`): copia lo dibujado hasta ese punto, lo revela con WebGL, aplica la máscara de la capa y lo pega con su opacidad. Sin ajustes (neutros) no hace nada.
- Panel «Ajuste» en Foto con exposición, contraste, luces altas, sombras, temperatura, intensidad, saturación y curvas. Menú Capa → Nueva capa de ajuste. Una capa de ajuste solo se pinta en su máscara.
- `.estudio` sube a **v11**; v4–v10 se abren sin migración (campo opcional).

## Consecuencias

- Solo hay un tipo de ajuste (el conjunto completo de Revelado); niveles, tono/saturación o mapas de degradado como capas separadas quedan fuera.
- Contenido y la exportación de imagen usan el mismo render que Foto, así que las aplican. Motion dibuja cada capa con su transformación animada: la capa de ajuste actúa sobre lo ya dibujado debajo (sin animar sus valores).
