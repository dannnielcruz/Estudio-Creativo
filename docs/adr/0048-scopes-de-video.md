# ADR 0048 — Video: scopes (forma de onda, histograma, vectorscopio)

**Estado:** aceptada (2026-12-19)

## Contexto

Premiere, DaVinci Resolve y Final Cut incluyen instrumentos para juzgar exposición y color sin fiarse del monitor. Estudio no tenía ninguno (matriz `docs/paridad.md`, bloque W2).

## Decisión

- `packages/document/src/scopes.ts` calcula, sobre píxeles RGBA, forma de onda de luma (160 columnas × 256 niveles), histograma R/G/B/luma, vectorscopio Cb×Cr (BT.709, 128×128) y estadísticas (luma mínimo, máximo y medio, % fuera de rango 16–235). Es código puro y probado con vitest.
- Botón **Scopes** sobre el visor de Video: lee el cuadro ya dibujado en el visor (reducido a 192 px de ancho), así incluye cortes, ajustes, croma y LUT tal como se verán. Se recalcula al mover el cabezal o al editar la línea de tiempo.
- Comando del buscador «Scopes».
- Formato `.estudio`: sin cambios (v32).

## Consecuencias

- Las medidas son aproximadas por el reducido; sirven para juzgar, no para calibrar.
- No hay aún parada RGB ni escalas IRE/graduación sobre los instrumentos.
