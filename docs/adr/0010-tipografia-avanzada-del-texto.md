# ADR 0010 — Tipografía avanzada del texto

**Estado:** aceptada (2026-12-18)

## Contexto

El texto de Foto solo tenía fuente, tamaño, negrita, cursiva, color y alineación. Un profesional necesita interlineado, espaciado entre letras, subrayado y giro libre.

## Decisión

- `TextLayer` gana `lineHeight?`, `letterSpacing?`, `underline?` y `rotation?` (opcionales; ausentes = comportamiento anterior: 1.2, 0, falso, 0).
- El espaciado se dibuja letra a letra en vez de usar `ctx.letterSpacing`, que no existe en todos los motores de la web view (Mac y Windows usan motores distintos).
- El giro es alrededor del centro del texto, aplicado al dibujar; la selección por clic lleva el punto al marco sin girar, y el recuadro de selección se gira igual.
- El SVG exportado incluye `letter-spacing`, `text-decoration`, el interlineado y `transform="rotate"`.
- `.estudio` sube a **v8**; v4–v7 se abren y migran sin cambios de estructura.

## Consecuencias

- Fuera de alcance (ver `docs/brechas.md`): texto en cajas con ajuste de línea, kerning por pares, estilos mixtos dentro de un texto, texto sobre trazado.
- Lottie y la animación «máquina de escribir» de Motion ignoran espaciado, giro y subrayado.
- El giro libre de las demás capas (formas, trazados) se resuelve en el bloque de Vector.
