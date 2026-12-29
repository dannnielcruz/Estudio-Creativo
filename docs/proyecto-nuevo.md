# Crear proyecto: qué se define en cada modo

Referencia consultada el 2026-12-23 en la documentación de cada app; donde dice «conocimiento general» la página no se pudo leer.

| App de referencia      | Qué pide al crear                                                                           | Fuente                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Photoshop              | nombre, medidas y unidad, orientación, mesas, resolución, modo y bits, fondo, perfil, píxel | capturas de Dani                                                                                                                                                        |
| Illustrator / Affinity | unidades, orientación, mesas, sangrado, modo de color, resolución de rasterizado, márgenes  | conocimiento general ([diálogo de Illustrator](https://helpx.adobe.com/bg/illustrator/desktop/add-and-import-files/start-a-new-file/new-document-dialog-overview.html)) |
| Premiere / DaVinci     | tamaño, fotogramas, píxel, campos, audio                                                    | conocimiento general ([ajustes de secuencia](https://helpx.adobe.com/premiere/desktop/edit-projects/change-clip-sequence/sequence-settings-reference.html))             |
| Final Cut Pro          | formato, resolución, fotogramas, códec, espacio de color, canales y frecuencia de audio     | [Apple](https://support.apple.com/guide/final-cut-pro/ver1b946a4ff/mac)                                                                                                 |
| After Effects          | preajuste, tamaño, píxel, fotogramas, duración, fondo, desenfoque de movimiento             | [Adobe](https://helpx.adobe.com/fi/after-effects/desktop/work-with-compositions/composition-settings/composition-basics.html)                                           |
| Lightroom Classic      | nombre y ubicación del catálogo; las fotos se importan después                              | [Adobe](https://helpx.adobe.com/lightroom-classic/desktop/manage-catalogs-and-files/create-catalogs.html)                                                               |
| Figma / Canva          | dispositivo o formato, medidas propias, retículas                                           | conocimiento general                                                                                                                                                    |

## Qué ofrece Estudio Creativo

| Modo      | A la vista                                                                                                                         | En «Avanzado»                              |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Foto      | preajustes, medidas y unidad, orientación, ppp, fondo, RGB/CMYK                                                                    | sangrado, márgenes, calidad                |
| Vector    | lo de Foto y mesas de trabajo                                                                                                      | sangrado, márgenes, calidad                |
| Revelado  | elegir fotos ahora (el lienzo toma el tamaño de la primera) o un tamaño                                                            | calidad                                    |
| Video     | resolución, orientación, fotogramas                                                                                                | audio (48/44,1 kHz, estéreo/mono), calidad |
| Motion    | resolución, orientación, fondo, fotogramas, duración                                                                               | calidad                                    |
| UI / Web  | dispositivo, medidas, número de pantallas, fondo, retícula                                                                         | no tiene                                   |
| Contenido | publicación, carrusel, ícono o documento; formato; ancho, alto, orientación y fondo (el ícono es cuadrado); diapositivas o páginas | sangrado y márgenes (documento)            |
| Marca     | color principal, armonía, tipografías                                                                                              | no tiene                                   |

Además: nombre, recientes y preajustes propios (se guardan en este equipo).

**Del proyecto** (valen en todos los modos): nombre, lienzo, unidad, ppp, fondo, color, sangrado. **De Video y Motion** (comparten línea de tiempo): fotogramas; la duración es de la animación y el audio del video exportado. **De su modo**: mesas, pantallas, retícula, diapositivas, páginas.

Todo lo del proyecto se cambia después en **Ajustes del proyecto** (botón junto al nombre, ☰ en tablet, o el buscador).

Fuera a propósito: ver [brechas](brechas.md). La duración en Video sale de los clips.

Las medidas de redes salen de `content/formats.ts` y las de dispositivos de `ui/devices.ts`. La portada de Facebook es 1702 × 630, el doble de los [851 × 315 que pide Facebook](https://www.facebook.com/help/125379114252045).

## Cuándo aparece

Sin proyecto abierto, elegir un modo (tarjeta del inicio, barra superior o «Ir a…» del buscador) abre esta pantalla con el modo ya elegido. Cancelar no crea nada. Las tarjetas del inicio la abren siempre, porque crean un proyecto nuevo. Con un proyecto abierto, la barra cambia de modo al instante y sin preguntar.
