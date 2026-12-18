# ADR 0011 — Auto layout con ajuste de línea (wrap)

**Estado:** aceptada (2026-12-18)

## Contexto

El auto layout de UI/Web solo colocaba los hijos en una fila o columna; una fila de tarjetas o etiquetas que no cabe se salía del frame. El CSS que se exporta ya era flexbox, que sí tiene `flex-wrap`.

## Decisión

- `AutoLayout.wrap?: boolean` y `AutoLayout.counterGap?: number` (opcionales; ausentes = comportamiento anterior).
- El motor de layout (`ui/layout.ts`) reparte los hijos en líneas con `arrangeWrap`: empaqueta mientras caben en el eje principal (nunca más ancho que la línea), cada línea mide lo que su hijo más grande, `primary` actúa por línea y `counter` dentro de cada línea (un hijo con tamaño «fill» en el eje transversal se estira a la línea).
- Solo hay ajuste si el eje principal tiene tamaño fijo o fill; con «hug» no hay límite al que ajustar y se comporta como antes.
- CSS exportado: `flex-wrap: wrap`, `align-content: flex-start` y `row-gap`/`column-gap` cuando el espacio entre líneas difiere.
- Inspector: casilla «Ajustar a otra línea» y «Espacio entre líneas».
- `.estudio` sube a **v9**; v4–v8 se abren y migran sin cambios de estructura.

## Consecuencias

- Fuera de alcance (ver `docs/brechas.md`): alineación transversal entre líneas distinta de «inicio» (`align-content`), hijos con posición absoluta dentro de un frame con wrap, y «fill» en el eje principal repartido por línea.
