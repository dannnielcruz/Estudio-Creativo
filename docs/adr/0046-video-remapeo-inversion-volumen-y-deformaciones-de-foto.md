# ADR 0046 — Video: invertir, remapeo de tiempo y envolvente de volumen; Foto: deformaciones y selección de sujeto

**Estado:** aceptada (2026-12-19)

## Contexto

La lista de huecos diarios pedía invertir clips, remapeo de tiempo con curva y envolvente de volumen en Video, y en Foto selección de sujeto con refinar borde, licuar y sesgar/perspectiva. Según `docs/formato-estudio.md`, los cambios de modelo de un mismo bloque comparten una sola subida de versión.

## Decisión

- **Video, modelo (`.estudio` sube a v33):** `VClip.reverse` (booleano) y `VClip.curve` (puntos `[x, y]` entre los extremos fijos (0,0) y (1,1)). La curva se interpola con una cúbica monótona (`curveValue`), así que el tiempo del medio nunca retrocede. `clipSourceTime` unifica velocidad, curva e inversión y lo usan `frameAt` y `audibleAt`. `ClipProp` gana `volume`: la envolvente de volumen reutiliza los fotogramas clave del clip, sin campo nuevo.
- **Cortar y recortar** un clip remapeado re-normaliza la curva del tramo que queda (`remapPart`), de modo que cada cuadro sigue en su sitio. Un clip remapeado solo se puede acortar al recortar (no alargar), porque no hay material definido fuera de la curva.
- **Vista previa:** el elemento de video no se reproduce al revés ni con curva; para esos clips se busca el cuadro en cada paso y el sonido queda en silencio. **Exportación:** el audio se vuelve a muestrear según `clipSourceTime` y suena igual que el video.
- **Foto, sin cambio de formato:** `warp.ts` (sesgar/perspectiva por homografía y licuar con campo de desplazamiento) y `subject.ts` (selección de sujeto y refinar borde) son funciones puras. Los resultados se guardan como píxeles de la capa o como selección.
- **Selección de sujeto sin IA:** estima el fondo con los colores dominantes del borde, umbral de Otsu sobre la distancia de color, componentes grandes, relleno de huecos y suavizado. Es fiable con fondos lisos o suaves; con fondos complejos hay que afinar con la varita. No usa la clave de IA ni sale del equipo.

## Consecuencias

- Una rampa de velocidad no cambia la duración del clip; la curva solo reparte el tiempo.
- Sigue pendiente: sonido en vivo en la vista previa de clips remapeados, curva con más de dos manijas editables, selección de sujeto con modelo de IA, y licuar con máscara de congelado y malla.
