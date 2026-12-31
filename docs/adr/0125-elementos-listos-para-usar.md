# ADR 0125: Elementos listos para usar

## Decisión

- 36 elementos de diseño propio en 7 categorías (`packages/document/src/elements.ts`), construidos como capas de forma
  y texto agrupadas: se pueden editar, recolorear y escalar sin perder calidad.
- Viven en la Biblioteca, pestaña «Listos para usar», junto a «Guardados por mí». Toman los colores y tipografías del
  kit activo al insertarse.
- No se incluyen recursos de terceros, así que no hay créditos ni licencias que registrar.
- Agentes: comando `element.insert`.
