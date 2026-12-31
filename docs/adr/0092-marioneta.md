# ADR 0092: deformación de marioneta

## Contexto

Faltaba mover una parte de una foto (un brazo, una cola) sin mover lo demás.

## Decisión

Chinchetas sobre la capa de pintura activa. La deformación es la de mínimos cuadrados móviles rígidos (Schaefer y otros, 2006), en `packages/document/src/puppet.ts`, pintada con la misma rutina que la malla. Se aplica a los píxeles y a la máscara, como un paso del historial.

## Consecuencias

No cambia el formato .estudio. Como la malla y licuar, al aplicar se modifican los píxeles; las chinchetas no se conservan para retocarlas después.
