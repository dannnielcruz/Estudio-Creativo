# ADR 0081: cámara 2.5D y partículas en Motion (.estudio v46)

## Contexto

Faltaban la cámara 2.5D y las partículas de After Effects y Motion.

## Decisión

- La cámara es una entrada más de las animaciones de la composición, con el id `@camera`. Así los fotogramas clave, las curvas, el portapapeles y deshacer funcionan sin código aparte.
- Cada capa gana la propiedad `z` (profundidad). La perspectiva usa una distancia focal de 1,2 veces el lado mayor. Los principales se componen antes de proyectar. Lo lejano se dibuja primero.
- Las partículas son un campo `particles` de la animación de la capa: la capa es el molde. Se calculan de forma determinista a partir del tiempo, así la vista previa y la exportación coinciden. Tope de 800 vivas.

## Consecuencias

- No hay capas 3D con rotación en X o Y, ni profundidad de campo.
- Lottie no exporta la cámara, la profundidad ni las partículas, y lo avisa.
