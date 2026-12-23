# ADR 0059: ajustes de proyecto y fotogramas por segundo de televisión

## Contexto

«Crear proyecto» ofrecía las mismas cinco opciones en los ocho modos y el documento no guardaba resolución, unidades, sangrado ni audio.

## Decisión

- `doc.setup` (opcional): unidad de medida, ppp, sangrado y audio de exportación. Ausente = comportamiento anterior (PDF de imprenta y TIFF a 300 ppp, sin densidad en PNG/JPG, audio 48 kHz estéreo). `.estudio` v36.
- La resolución solo se guarda cuando importa (preajuste físico, unidad física o el usuario la escribe), para no cambiar el tamaño de salida de un proyecto de pantalla.
- Márgenes = guías normales. Mesas, pantallas, retícula, carrusel, ícono, páginas y kit de marca se crean con las mismas funciones que usa cada modo; el diálogo no guarda un modelo paralelo (`buildProject`).
- Regla: no se muestra una opción sin efecto en el proyecto o en la exportación.
- Fotogramas por segundo: se guarda el cociente; `fpsRational` recupera la fracción n×1000/1001. Los instantes se calculan como `i·den/num` (nunca sumando duraciones), el MP4 usa la base de tiempo 30000 (o 24000/60000) y el código de tiempo de 29,97 y 59,94 es «drop frame».

## Consecuencias

- Un lector anterior abre un v36 en solo lectura.
- Con un equipo sin codificador AAC, el MP4 sale con Opus, que siempre trabaja a 48 kHz aunque el proyecto pida 44,1 kHz.
