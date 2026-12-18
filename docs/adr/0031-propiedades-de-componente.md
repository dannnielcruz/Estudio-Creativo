# ADR 0031 — UI: propiedades de componente

**Estado:** aceptada (2026-12-18)

## Contexto

Figma, Sketch, Penpot y Framer permiten exponer de un componente tres controles por instancia: mostrar/ocultar un elemento, cambiar un texto y intercambiar una instancia interna por otro componente. Hasta ahora solo había variantes y sobrescrituras manuales de hijos (matriz `docs/paridad.md`, bloque U2).

## Decisión

- `UiComponent.props?: { id, name, kind: "bool" | "text" | "swap", target, def }[]`: cada propiedad apunta a un nodo interno del componente; `def` se toma del nodo al exponerla.
- `UiNode.propValues?` en instancias: valores fijados por propiedad (si falta, rige el componente).
- Al resolver una instancia, los valores se traducen a sobrescrituras (`visible`, `text`, `instanceOf`) y **ganan** sobre sobrescrituras manuales del mismo nodo. Así no hay un segundo camino de render.
- Quitar una propiedad limpia sus valores en todas las instancias. `normalizeUi` descarta propiedades cuyo nodo ya no existe.
- Sube el `.estudio` a **v26**; archivos anteriores abren sin cambios.

## Consecuencias

- Una propiedad `swap` solo ofrece cambiar a otro componente; no hay aún «preferidos» ni bibliotecas compartidas entre proyectos (queda en U2 pendiente, junto con Smart Animate).
- Las propiedades se exponen desde el inspector del nodo interno del componente principal y se editan al seleccionar la instancia.
