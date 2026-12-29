# ADR 0076: estilos por tramo, superposiciones y tamaño del degradado (.estudio v42)

Fecha: 2026-12-29.

## Contexto

Jesús pidió estirar o encoger un degradado, apilar colores y degradados sobre una capa y dar estilo a solo algunas letras.

## Decisión

Tres campos opcionales en una sola subida de versión:

- `Gradient.scale`: tamaño respecto a la caja de la forma. Ausente = 1.
- `LayerFx.overlays`: lista de abajo arriba que pinta sobre el contenido sin cambiar su silueta.
- `TextLayer.runs`: tramos `{start, end, …}` sobre el texto plano que cambian solo algunas propiedades. El texto sigue
  siendo una cadena, así que lo que no sabe de tramos (buscar, contar, traducir) sigue funcionando.

## Consecuencias

Los proyectos anteriores se ven igual. El PDF rasteriza las capas con superposiciones o tramos y Lottie avisa de que no
los admite. El texto sobre trazado, UI/Web y los títulos de Video no tienen edición por tramos.
