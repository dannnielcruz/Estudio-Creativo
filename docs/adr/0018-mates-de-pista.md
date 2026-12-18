# ADR 0018: Mates de pista en Motion

- Estado: aceptada
- Fecha: 2026-12-18

## Contexto

Motion tenía máscaras de capa en el modelo pero no podía recortar una capa con otra animada (mate de pista).

## Decisión

- `LayerAnim.matte?: { layerId, mode }` con modos `alpha`, `alphaInv`, `luma`, `lumaInv`. Ausente = sin mate.
- La capa fuente deja de dibujarse (como en After Effects, al usarla de mate se oculta) y se anima con su propia transformación.
- `setMatte` rechaza autorreferencia, capas inexistentes y ciclos.
- Render: `renderMotionFrame` dibuja capa y fuente en lienzos temporales con la misma transformación, convierte la fuente a alfa (luminosidad ponderada por alfa, opcionalmente invertida) y combina con `destination-in`.
- Lottie no exporta mates: avisa y la capa se ve sin recorte. GIF/APNG/MP4/WebM sí los respetan (usan el mismo render).
- `.estudio` sube de 14 a 15; campo opcional, sin migración.

## Consecuencias

- El mate usa el fotograma resuelto de la fuente, incluida su opacidad.
- Cada capa con mate asigna dos lienzos del tamaño del lienzo principal por fotograma.
