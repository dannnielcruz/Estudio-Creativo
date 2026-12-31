# ADR 0093: texto enlazado entre marcos

## Contexto

Para maquetar artículos hacía falta que lo que no cabe en un cuadro siguiera en otro, también en otra página.

## Decisión

Cada marco sigue siendo una capa de texto, con `boxHeight` (alto fijo) y `nextFrame` (siguiente marco). La historia es la suma de los textos de la cadena y se reparte de nuevo al terminar cada cambio (no mientras se escribe), cortando entre palabras. El estilo del marco que se edita pasa a toda la historia. Borrar un marco devuelve su texto a los demás. El último marco se queda con lo que sobre y se avisa. .estudio v56.

## Consecuencias

Lienzo, PDF, SVG, EPS y Motion no cambian: ven capas de texto normales. Copiar o duplicar una página copia la cadena; duplicar una capa suelta corta su enlace. No hay columnas automáticas ni separación silábica propia del flujo (la del párrafo sigue valiendo).
