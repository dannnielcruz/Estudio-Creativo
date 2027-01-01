# ADR 0100: quitar silencios en Video

Fecha: 2026-12-31. Estado: aceptada. Sin cambio de `.estudio`.

## Decisión

Se decodifica el audio del clip, se mide el nivel en ventanas de 20 ms y se proponen los tramos por debajo de un umbral (sugerido a partir de la propia grabación). Los cortes se ven antes de aplicarlos, con ajustes de umbral, duración mínima y aire, y casilla por corte. Al aceptar se usa el corte normal de clips (`splitClip`), se quitan los tramos y se cierran los huecos en un solo paso que se deshace. Títulos, subtítulos, imágenes de otras pistas de video y marcadores se corren igual (se puede desactivar); las pistas de audio no se tocan.

## Límites

Mide volumen, no habla: con música o ruido fuerte no distingue pausas. No sirve con el clip invertido o con curva de velocidad. Archivos de más de 400 MB no se decodifican.
