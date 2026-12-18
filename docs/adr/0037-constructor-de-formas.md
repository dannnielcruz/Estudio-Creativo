# ADR 0037 — Vector: constructor de formas

**Estado:** aceptada (2026-12-18)

## Contexto

Illustrator (Shape Builder, Mayús+M), Affinity Designer e Inkscape permiten, con varias formas superpuestas, elegir qué regiones unir o borrar arrastrando sobre ellas. Estudio solo tenía los booleanos globales (unión, resta, intersección, exclusión): no se podía quedarse con una intersección concreta de varias figuras.

## Decisión

- Herramienta **Constructor de formas** (Mayús+M, en la barra de Vector). Con 2 o más formas seleccionadas, `builderRegions` (`packages/document/src/shapebuilder.ts`) parte el plano en regiones atómicas con `polygon-clipping`: cada recinto conexo y la lista de formas que lo cubren.
- Al pasar el cursor se resalta la región. **Arrastrar** sobre regiones las marca (estela punteada) y al soltar se **unen en una sola forma**; con **Alt** (al empezar) las regiones marcadas, o la del clic, se **borran**.
- El resultado (`applyShapeBuilder`) reemplaza las formas originales por piezas: las regiones unidas forman una pieza y el resto queda como piezas sueltas, cada una con el estilo (relleno, trazo) de la forma más alta que la cubre. Un solo paso de historial; Esc o cambiar de herramienta sale.
- Los rectángulos y elipses se convierten a trazado antes (igual que los booleanos). Las curvas se ajustan con Bézier (`regionToSubpaths`).
- No cambia el formato `.estudio`.

## Consecuencias

- Las piezas no unidas también se separan (como en Illustrator). Sin Mayús para «restar en lugar de unir» ni modo de solo trazos; los trazos abiertos no forman regiones.
- Rendimiento: recorte iterativo O(n²) en formas; adecuado para decenas de formas.
