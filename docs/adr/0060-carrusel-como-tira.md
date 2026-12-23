# ADR 0060: el carrusel es una tira continua de mesas

## Contexto

El carrusel (ADR 0007) era una lista de mesas sueltas. Faltaban elementos que continúen de una lámina a otra, algo compartido entre ellas y el texto de la publicación.

## Decisión

- Las láminas siguen siendo mesas y capas comunes, pero pegadas una a otra en el orden del carrusel (`layoutStrip`). Así Vector y Foto muestran el panorama tal como se publicará.
- Un elemento que cruza es una capa anotada en `carousel.span`: no pertenece a ninguna lámina y se dibuja en todas las que toca. Marcarlo es explícito: un adorno que se sale de su mesa no aparece por accidente en la vecina.
- La maestra es otra mesa (`carousel.masterId`), dibujada sobre el fondo de cada lámina y bajo su contenido.
- `caption`, `hashtags` y `alt` viven en el carrusel.
- `.estudio` pasa a v37 (v36 son los ajustes de proyecto): una versión anterior descartaría estos campos, así que abre el archivo en solo lectura.

## Consecuencias

- Los carruseles antiguos (láminas separadas) se pegan la primera vez que se reordenan, duplican o quitan láminas.
- Calendario y perfil podrán referirse a un carrusel por su id.
