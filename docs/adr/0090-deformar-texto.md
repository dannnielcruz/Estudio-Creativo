# ADR 0090: deformar texto sin convertirlo a trazados

## Contexto

Para curvar un texto había que convertirlo a trazados y perder la edición.

## Decisión

`TextLayer.warp` guarda una de las formas de la envolvente de Vector (`preset`, `bend`, `vertical`). El lienzo dibuja el texto recto aparte y lo deforma píxel a píxel a la resolución de salida, con caché. Mientras se escribe, se ve recto. .estudio sube a v55.

## Consecuencias

Funciona con cualquier tipografía, estilos y efectos. En SVG, PDF y Lottie sale como imagen; en EPS sale recto, con aviso. «Convertir a trazados» conserva la forma como vectores.
