# ADR 0091: malla libre sobre texto

## Contexto

El texto se podía deformar con formas prediseñadas (ADR 0090), no punto por punto.

## Decisión

`TextLayer.warp.mesh` guarda una rejilla de puntos en 0..1 de la caja del texto y sustituye a la forma prediseñada. Se edita en el mismo diálogo de malla de Foto, sobre el texto recto, con puntos arrastrables (dedo, lápiz, ratón o flechas). .estudio sube a v56.

De paso se corrigió la prolongación de la rejilla fuera de la caja (las esquinas salían disparadas) y que, donde la malla se pliega, un trozo vacío borrara lo ya dibujado.

## Consecuencias

El texto sigue siendo editable y la malla sigue a la caja si cambia. Las exportaciones se comportan como con las formas prediseñadas.
