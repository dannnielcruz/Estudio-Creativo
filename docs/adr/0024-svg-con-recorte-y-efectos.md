# ADR 0024: SVG con recorte, máscaras y estilos de capa

- Estado: aceptada
- Fecha: 2026-12-18

## Contexto

`exportSvg` ignoraba tres cosas que el lienzo sí dibuja: el recorte a la capa base (`clip`), las máscaras de capa y los estilos (sombra, brillo, trazo). El SVG exportado se veía distinto de la pantalla.

## Decisión

- Orden idéntico al lienzo: máscara → estilos → opacidad y mezcla. Una capa con máscara o estilos sale envuelta en `<g mask>` dentro de `<g filter>` dentro de un `<g opacity mix-blend-mode>`.
- Estilos: un `<filter>` en `<defs>` con `userSpaceOnUse` (la caja del documento) y `feGaussianBlur` (σ = desenfoque/2, como `shadowBlur`), `feOffset`, `feFlood`/`feComposite`; el trazo exterior con `feMorphology dilate`, el interior con `erode` y `out`; `feMerge` en el mismo orden (sombra, brillo, trazo exterior, contenido, trazo interior).
- Máscara de capa: `<mask style="mask-type:alpha">` con la imagen de la máscara en su caja; con `outside = 255` un anillo blanco (par-impar) rodea la caja.
- Recorte: las capas con `clip` se agrupan tras su capa base en `<g clip-path>`; la forma de recorte es la geometría de la base (`<clipPath>`: trazado, forma o texto) o, si la base es una imagen, `<mask>` alfa con la propia imagen.
- Sin cambios de formato `.estudio`.

## Consecuencias

- `mask-type:alpha` es SVG 2 (todos los navegadores actuales; Illustrator e Inkscape antiguos pueden ignorarlo y mostrar la capa sin máscara).
- El recorte de una base con máscara o estilos usa solo su forma, no su máscara.
- No se exportan los ajustes de Revelado de imágenes ni el giro no destructivo de capas de pintura.
