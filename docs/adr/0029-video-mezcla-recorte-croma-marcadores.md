# ADR 0029 — Video: mezcla, recorte, croma y marcadores

**Estado:** aceptada (2026-12-18)

## Contexto

Premiere, Final Cut, DaVinci Resolve y CapCut comparten modos de mezcla de clip, recorte, croma (pantalla verde) y marcadores (matriz `docs/paridad.md`, bloque W1).

## Decisión

- `VClip` gana `blend` (los mismos 15 modos que Foto; ausente = normal), `crop {l,t,r,b}` (fracciones 0–0.9, lados opuestos ≤ 0.95) y `chroma {color, tolerance, softness}`. `Timeline.markers` (`{id, t, name, color}`) es opcional. Sube el `.estudio` a **v24**; los archivos anteriores abren sin cambios.
- Todo se dibuja en `drawFrame` (vista previa y exportación comparten el mismo camino): recorte como rectángulo de origen de `drawImage`, croma como paso por píxel en un lienzo reducido, mezcla con `globalCompositeOperation`.
- El croma mide la distancia en el plano de crominancia Cb/Cr (insensible a la luz), con transición suave y atenuación del derrame del color clave.
- Los marcadores se ponen y quitan con M o el botón de la línea de tiempo; un clic en el triángulo de la regla lleva el cabezal allí.

## Consecuencias

- El croma de un clip de video es por CPU: a 4K puede ir justo en vista previa; el lienzo de trabajo se reduce a 1.25× el cuadro de salida.
- El modo de mezcla opera sobre las pistas de abajo ya compuestas, no sobre una capa de ajuste; no hay mezcla en Motion para clips.
- Ripple delete («Borrar y unir») ya existía y no se toca.
