# ADR 0096: rotoscopía en Video

## Contexto

Había croma y seguimiento de puntos, pero no forma de recortar a mano una figura sin fondo de color.

## Decisión

Cada clip de imagen o video puede tener una máscara poligonal (`roto`): formas en fotogramas clave, interpoladas linealmente, con el mismo número de vértices en todas. Vértices en fracciones del fotograma fuente y tiempos en segundos del medio. Borde suave, invertir y, si el clip tiene un punto seguido, acompañarlo. Se dibuja sobre la vista previa con ratón, lápiz o dedo. .estudio v56.

## Consecuencias

La vista previa y la exportación comparten el dibujo, así que la máscara sale igual. Un lector anterior la descarta. No hay detección automática de la figura, curvas Bézier ni varias máscaras por clip. Las animaciones de entrada del clip no mueven los tiradores.
