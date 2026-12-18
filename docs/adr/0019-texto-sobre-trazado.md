# ADR 0019: Texto sobre trazado

- Estado: aceptada
- Fecha: 2026-12-18

## Contexto

Vector no podía hacer que un texto siguiera una curva (logotipos circulares, rótulos en arco).

## Decisión

- `TextLayer.pathId` (capa de trazado de la misma composición) y `pathOffset` (0–100 % de su longitud) opcionales. La alineación (izq./centro/der.) decide qué punto del texto se ancla en `pathOffset`.
- `textOnPathGlyphs` (`packages/document/src/textpath.ts`) coloca cada letra por longitud de arco con `pathSampler` (primer subtrazado); las letras que no caben se omiten. El texto de varias líneas se aplana en una.
- El render dibuja letra a letra con la línea base sobre el trazado. Los límites de la capa (selección) salen de las letras colocadas.
- SVG exporta `<text><textPath href="#tp-…" startOffset="n%">` con el trazado en `<defs>`.
- Si el trazado se borra, el texto vuelve a dibujarse normal con su `x`,`y`.
- `.estudio` sube de 15 a 16 (campos opcionales, sin migración).

## Consecuencias

- Sin kerning entre pares ni giro/escala del texto sobre trazado aparte de los del propio trazado.
- El motor de render busca el trazado en las capas del documento que se dibuja (`RenderOptions.allLayers` en Motion).
