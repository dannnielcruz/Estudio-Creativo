# Interfaz de tablet (Android, S Pen) — auditoría y plan

Objetivo de Dani: no una app de escritorio instalada en una tablet, sino una interfaz **pensada para tocar**: todo responde a dedo y lápiz, sin depender de teclado ni de ratón. Referencias: Affinity (iPad), Procreate, Final Cut Pro para iPad, Pixelmator Photo, Keynote/Freeform y Logic Pro para iPad.

## Qué hacen las referencias (y qué copiamos)

| Patrón                                                                                                                                 | Dónde se ve                    | En Estudio                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------- |
| Barra de herramientas lateral compacta, scroll, objetivos ≥ 48 px                                                                      | Affinity, Procreate            | Bloque 1 ✅                                                                  |
| Paneles como cajones que se deslizan sobre el lienzo; el lienzo ocupa toda la pantalla                                                 | Affinity (estudios), Procreate | Bloque 1 ✅                                                                  |
| Gestos de lienzo: pellizco, dos dedos, toque de 2/3 dedos = deshacer/rehacer                                                           | Procreate, Affinity            | ADR 0053 ✅ (Foto, Vector, UI/Web); falta Motion, Revelado, Video (Bloque 3) |
| Menú contextual flotante al tocar una selección (copiar, duplicar, borrar, orden…)                                                     | Procreate, Keynote, Freeform   | Bloque 2                                                                     |
| Asas de transformación grandes con área de toque de 44 px; esquinas proporcionales por defecto                                         | Affinity, Keynote              | Bloque 2                                                                     |
| Línea de tiempo táctil: arrastrar clips, recortar con asas grandes, pellizco horizontal = zoom, cabezal grande, pulsación larga = menú | Final Cut iPad, LumaFusion     | Bloque 3                                                                     |
| Barra de menús sustituida por un botón de menú / paleta de comandos                                                                    | Todas                          | Bloque 4                                                                     |
| Inicio táctil con tarjetas grandes y proyectos recientes                                                                               | Procreate (galería), Pages     | Bloque 1 (CSS) + Bloque 4                                                    |

## Estado de la auditoría (qué no sirve tal cual para tocar)

- Paneles fijos a derecha e izquierda que roban ancho (resuelto en Bloque 1).
- Barra superior con 12+ controles y rótulos (resuelto en parte en Bloque 1; Bloque 4 los reduce a un menú).
- Tres barras apiladas (pestañas de documento, menús, opciones) que roban alto.
- Asas de transformación, nodos de Vector, manijas Bézier y bordes de clips de 6–10 px: difíciles con dedo (Bloque 2 y 3).
- Líneas de tiempo de Video y Motion sin gestos propios, y menús contextuales solo con botón derecho.
- Hover como única pista en varios controles (tooltips); en tablet no existe.

## Bloques

1. **Estructura** (hecho): cajones laterales con pestañas y deslizamiento desde el borde, barra de herramientas compacta, topbar sin rótulos, interruptor «Interfaz de tablet» en Apariencia (`?tablet=1` para pruebas), objetivos táctiles. ADR 0054.
2. **Selección y transformación** (hecho, ADR 0055): barra flotante de acciones de la selección (duplicar, agrupar, borrar) en Foto, Vector y UI; asas, nodos y manijas escalados 2,4×. Pendiente: doble toque = editar y pulsación larga = menú.
3. **Líneas de tiempo** (hecho, ADR 0055): en Video y Motion un dedo desplaza la zona vacía, dos dedos hacen zoom horizontal, y clips, asas, fotogramas y regla son más grandes; Revelado usa los gestos de lienzo. Pendiente: gestos en el lienzo de Motion y la vista previa de Video.
4. **Samsung DeX**: modo adaptable (hecho con el Bloque 1, ADR 0054). Automático: tablet con la pantalla; en cuanto llega un movimiento de ratón (DeX o ratón Bluetooth) pasa a la interfaz de escritorio, con menús, atajos y paneles fijos, **sin perder** S Pen, gestos de dedos ni controles de dedo/inclinación. Tras 90 s sin ratón, un toque o el lápiz devuelve la interfaz de tablet. Selector manual en Apariencia: Automática, Tablet, Escritorio.
5. **Menús y Inicio** (hecho, ADR 0057): botón ☰ con hoja de menús, doble toque = editar, pulsación larga = menú contextual, gestos en Motion y en la vista previa de Video, pestañas compactas e Inicio táctil.

Cada bloque lleva su E2E y su captura a 1480×924 (Galaxy Tab S9 Ultra).

## Sistema nuevo en tablet y DeX

- **Barra superior:** cuando no caben, los nueve modos van en su propia fila; en vertical, en dos filas (cinco y cuatro). Ninguno queda oculto ni se desplaza.
- **Cajones:** islas opacas con cada sección en su ventana. En Contenido, los paneles de la izquierda tienen su propio cajón.
- **Menú ☰:** isla redondeada, sin líneas divisorias.
- **Zonas táctiles:** 48 px en tablet. La pestaña del borde se ve angosta pero responde en 48 px.
- **Sin hover:** mantener presionado un botón muestra su nombre y al soltar no lo ejecuta.
- **DeX (Android con la interfaz de escritorio, `data-dex`):** objetivos de 44 px aunque el puntero se reporte fino; Mac y Windows no cambian.

Comprobado solo en emulación (E2E `e2e/tablet-diseno.spec.ts`). Falta probar en la tablet: presión e inclinación reales del S Pen, rechazo de la palma, pulsación larga del sistema y el paso a DeX.

Tras la revisión: «⋯» queda fijo al final del riel, intercambiar colores tiene su propia zona, el riel de UI/Web se aparta del tirador, el cronómetro de Motion tiene aire y ☰ ofrece las mismas exportaciones que el escritorio. Inventario y contraste: [diseno/inventario-tablet.md](diseno/inventario-tablet.md).

## Girar la vista con dos dedos (Foto y Vector)

- Dos dedos sobre el lienzo acercan, desplazan y giran. El giro empieza a partir de 10° (un pellizco normal no tuerce la vista) y se pega a 0° a menos de 5°.
- Con la vista girada aparece un botón con el ángulo que la devuelve a 0°; «Ajustar» también endereza.
- Es solo de pantalla: no cambia el documento ni la exportación. Las reglas se ocultan mientras está girada; las guías giran con el contenido.
- No aplica en Revelado (ya tiene enderezar), Video y Motion (el encuadre es el de salida), UI/Web, Contenido ni Marca.
- Sin probar en la tablet real.

## Paneles siempre a la vista (sustituye a los cajones, ADR 0068)

- En todos los modos los paneles van fijos: a los lados en horizontal y abajo en vertical. Cada lado se puede desanclar desde la cabecera de su panel y entonces vuelve a ser un cajón que se desliza desde el borde (ADR 0073).
- Los menús del modo y los botones Guardar, Nube y Exportar también se ven; ☰ los sigue reuniendo.
- Solo se ocultan a petición (botón de panel, ☰, buscador o Ctrl/⌘ .); queda una pestaña con nombre en cada borde para recuperarlos.
- En Foto y Vector el Historial va justo después de Capas. El modo de dibujo sigue limpio.
