# ADR 0089: celdas combinadas en las tablas

## Contexto

Las tablas de Contenido no permitían combinar celdas.

## Decisión

`TableSpec.merges` guarda rectángulos `{r, c, rs, cs}` sin solaparse. `cells` conserva su tamaño: al combinar, el texto pasa a la celda de arriba a la izquierda y las demás quedan vacías. Las capas de la tabla se generan con un solo rectángulo por combinación. .estudio sube a v54.

## Consecuencias

Un archivo anterior se abre igual. Una versión anterior de la app muestra la tabla sin combinar.
