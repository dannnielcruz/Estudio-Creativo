# ADR 0127 — Capas de ajuste en Video

## Decisión

Un clip nuevo de tipo `adjust`, sin medio. Aplica su color (el mismo de los clips) a todo lo que queda debajo mientras
dura, con intensidad (opacidad) y fundidos. Se añade en el cabezal o sobre los clips elegidos, en la primera pista de
video libre por encima de ellos; si no la hay, crea una. Entra en `.estudio` v65.

## Límites

Solo color: no lleva máscara, transformación ni efectos de clip.
