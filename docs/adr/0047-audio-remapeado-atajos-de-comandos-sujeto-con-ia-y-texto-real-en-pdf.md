# ADR 0047 — Audio de clips remapeados, atajos de comandos, sujeto con IA y texto real en PDF

**Estado:** aceptada (2026-12-19). No cambia el formato `.estudio`.

## Contexto

Después de la tanda de Foto y Video (ADR 0046) quedaban cuatro huecos de la lista de huecos diarios: sonido en la vista previa de clips invertidos o con curva, atajos que no son de herramienta, selección de sujeto con IA y texto real en el PDF vectorial.

## Decisión

- **Sonido en la vista previa de clips remapeados** (`video/remapAudio.ts`): el audio del medio se decodifica una vez, se vuelve a muestrear con `clipSourceTime` (la misma función que usa el video) y se reproduce con un nodo de WebAudio sincronizado con el cabezal. La exportación usa el mismo remuestreo (`resampleClipAudio`). El ecualizador y el compresor del clip no se aplican a estos clips en la vista previa; sí en la exportación.
- **Atajos de comandos** (`shortcuts/commandKeys.ts`): cualquier comando del buscador puede tener una combinación propia (Ctrl/⌘, Alt o una tecla F), guardada en este equipo (`estudio.cmdkeys.v1`). No se aceptan combinaciones ya usadas por un atajo integrado ni letras sueltas (chocarían con las herramientas y con los campos de texto). Se atienden antes que los atajos integrados y no se activan escribiendo ni con un diálogo abierto.
- **Sujeto con IA** (`ai/subjectAi.ts`): comando aparte del local. Envía la imagen visible al proveedor conectado (operación «quitar fondo») y usa el canal alfa del resultado como selección (`maskFromAlpha`). La imagen solo sale cuando la persona lo pide con este comando. Sin IA conectada, o si el proveedor falla, se usa la selección local y se avisa.
- **Texto real en el PDF vectorial** (`truetype.ts`, `pdfvector.ts`, `pdfFonts.ts`, `fonts.rs`): se incrusta la tipografía TrueType como fuente CID (Identity-H) con tabla `ToUnicode`, así el texto se puede seleccionar, buscar y copiar. La app calcula las líneas y la línea base como las dibuja (los ajustes de línea no cambian). Escritorio: Rust busca el archivo de la familia con negrita y cursiva exactas en las carpetas de fuentes del sistema (`font_file`). Navegador: `queryLocalFonts`. Se rasteriza como antes si la familia solo es genérica, si no hay archivo con ese estilo, si es CFF/OpenType PostScript, si la licencia (OS/2 `fsType`) prohíbe incrustarla, si pesa más de 24 MB o si algún carácter no tiene glifo. El texto sobre trazado, con efectos, máscara o recorte también se rasteriza.

## Consecuencias

- La tipografía se incrusta completa (no se recorta a los glifos usados), así que el PDF puede pesar bastante con fuentes grandes.
- No se aplican a texto real: texto sobre trazado, sombras y contornos de texto.
- Sigue pendiente: tipografías CFF (.otf), recorte de la fuente a los glifos usados y ecualizador en vivo para clips remapeados.
