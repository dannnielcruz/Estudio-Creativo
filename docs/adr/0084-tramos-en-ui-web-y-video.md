# ADR 0084: estilos por tramo en UI/Web, Video y paneles (.estudio v49)

Fecha: 2026-12-29. Amplía la ADR 0078.

## Contexto

Dani pidió cambiar el color, tamaño o estilo solo de la parte seleccionada de un texto en todos los modos.

## Decisión

- `UiNode.runs` y `TitleStyle.runs`, con la misma forma que `TextLayer.runs`. Campos opcionales; la v48 la usa otra
  mejora en paralelo.
- Toda la lógica de tramos trabaja sobre `StyledText`; UI/Web la usa con un adaptador (relleno → color,
  grosor → negrita).
- En los paneles, `StyledTextarea` añade la barra de estilo a un cuadro de texto normal (propiedades, texto sobre
  trazado, Contenido, UI/Web y títulos de Video).
- Exportación: SVG, HTML y CSS llevan un `<span>`/`<tspan>` por tramo, el video dibuja los tramos, el SRT usa las
  etiquetas `<b>`, `<i>`, `<u>` y `<font color>`, y Lottie saca como imagen el texto con tramos.

## Consecuencias

Lottie pierde el texto editable en las capas con tramos (se avisa). Importar un SRT sigue ignorando las etiquetas.
