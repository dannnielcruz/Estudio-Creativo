# ADR 0136: huesos para animar personajes en Motion

## Contexto

Para animar un personaje hace falta un esqueleto: huesos encadenados, cinemática directa e inversa, y que el dibujo
los siga. Ya existían la marioneta y sus mallas (Foto).

## Decisión

- El esqueleto vive en la composición (`rig`: huesos, objetivos y uniones). `.estudio` v68. La animación de cada
  hueso y objetivo usa las pistas de siempre (`anims[id]`: `rotation`, `x`, `y`), así que curvas, suavizados, bucles
  y línea de tiempo funcionan igual que en las capas.
- Cinemática inversa: solución exacta para dos huesos (con el codo del lado de la postura de reposo, invertible) y
  descenso cíclico (CCD) para cadenas de hasta 8.
- Dos formas de unir una capa: **pegada** a un hueso (gira y se traslada con él; las capas hijas la siguen) o
  **en malla** (se dibuja sola y se deforma con las chinchetas de marioneta que salen de los huesos).
- Todo es función pura de la composición y del instante, dentro de `resolveFrame` y `renderMotionFrame`: la vista
  previa, MP4/WebM, GIF, APNG y PNG salen iguales.

## Qué sale en Lottie y Rive

| Unión                              | Lottie / Rive                                             |
| ---------------------------------- | --------------------------------------------------------- |
| Pegada a un hueso                  | Se anima: posición y giro escritos fotograma a fotograma  |
| Hija de una capa pegada            | La sigue, por ser su hija                                 |
| Pegada y además con capa principal | No sigue al hueso, con aviso                              |
| En malla                           | Sale quieta en reposo, con aviso (usar video, GIF o APNG) |

El esqueleto en sí no se exporta (no se crean huesos nativos de Rive).

## Límites

- Los huesos se dibujan en el plano sin cámara 2.5D: con la cámara movida, el esqueleto superpuesto no coincide con
  las capas, aunque el resultado sí es correcto.
- La malla se calcula por capa; no hay pintado de pesos.
- Hasta 64 huesos por composición.
