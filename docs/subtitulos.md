# Subtítulos en Video

Pestaña **Subtítulos** del panel izquierdo (o busca «subtítulos» con Ctrl/⌘K). Decisiones técnicas:
[ADR 0061](adr/0061-subtitulos-automaticos-en-el-equipo.md).

## Automáticos (app instalada)

1. Elige idioma y precisión. La primera vez, descarga el modelo (60, 190 o 574 MB).
2. Si hay música en otra pista, en **Escuchar** elige solo la pista de la voz.
3. **Subtitular automáticamente**. Se puede cancelar; el resultado se deshace de un paso.

Repetirlo sustituye las líneas de la pista de subtítulos activa (deshacer las recupera).

## A mano y correcciones

«Línea en el cabezal» crea una línea; en la lista se corrige el texto y los tiempos (`1:02.50`), se divide, une o borra.
El estilo (tamaño, color, fondo, posición) se aplica a toda la pista. «Importar .srt» y «Exportar .srt» funcionan igual
que antes. Al exportar el video, la casilla **Subtítulos** los escribe o no sobre la imagen.

## Medido (voz sintética en español, procesador Xeon de 4 núcleos virtuales, sin GPU)

| Modelo      | 16 s de audio | Errores    |
| ----------- | ------------- | ---------- |
| Rápido      | 5 s           | 6 palabras |
| Equilibrado | 17 s          | ninguno    |
| Preciso     | 95 s          | ninguno    |

Whisper trabaja en ventanas de 30 s, así que un audio de 30 s tarda casi lo mismo que uno de 16 s.

## Sin comprobar en equipos reales

Velocidad y memoria en la Mac, Windows y la tablet; compilación en Mac y Windows; descarga del modelo desde la app.
