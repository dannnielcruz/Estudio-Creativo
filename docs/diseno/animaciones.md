# Animaciones: inventario y plan

Basado en el catálogo «Animaciones de Apple» que entregó Dani (22 dic 2026). Se replica **cómo se mueve** la interfaz, no íconos, sonidos ni gráficos de Apple. Alcance: escritorio, tablet (S9 Ultra) y DeX. Los números `§` son los del catálogo.

## Reglas que mandan sobre el catálogo

- Todo control es cápsula o círculo. La Aurora es constante al crear, la Escuela tiene su mesh y el cristal va solo en la capa funcional.
- El tinte de modo tarda entre 300 y 450 ms (hoy 360 a 380 ms). Sin agua ni humo.
- El lienzo nunca se vuelve más lento: nada de esto anima el dibujo, y el motor no pide fotogramas cuando no hay nada moviéndose.
- Si una animación no queda pulida en claro, oscuro, escritorio y tablet, no va.

## Lo que hay hoy

| Dónde                                     | Qué se mueve                       | Cómo                               |
| ----------------------------------------- | ---------------------------------- | ---------------------------------- |
| Todos los botones (`chrome.css`)          | Hover, press (escala) e ícono      | CSS, 90 a 200 ms                   |
| Rail de modos (`TopBar.tsx`)              | Píldora activa con FLIP            | WAAPI, 280 ms fijos                |
| Capas de Foto y Vector (`chrome/flip.ts`) | Reorden con FLIP, rebote al soltar | WAAPI y keyframes                  |
| Secciones de panel y `Collapse`           | Altura y opacidad                  | CSS `grid-template-rows`           |
| Menús, popovers, modales, buscador        | Entrada `menu-in` (escala .96)     | keyframes; **sin salida**          |
| Tooltips y burbuja de slider              | Fundido y escala                   | CSS                                |
| Cambio de modo                            | Fundido del chrome y tinte         | keyframes 280 ms, color 360 ms     |
| Modo enfoque                              | Barras entran y salen              | CSS 260 ms                         |
| Tablet: cajones, hoja ☰, menú contextual | Deslizan o aparecen                | CSS; los cajones no siguen el dedo |
| Toasts                                    | Entrada desde arriba               | keyframes; sin salida              |
| Tarjetas de Inicio                        | Relleno de color al pasar          | CSS 340 ms                         |
| Prototipos de UI/Web (`UiPlayer`)         | Transiciones que define el usuario | Son contenido: **no se tocan**     |

Faltan: interrupción con velocidad heredada, salidas simétricas, origen en el ancla, gestos con inercia y un ajuste propio de movimiento reducido (hoy solo se respeta el del sistema).

## Qué entra, qué no y en qué bloque

Bloques: **B2** motor · **B3** controles, menús, popovers y buscador · **B4** paneles, hojas, listas, capas y pantallas · **B5** gestos, lienzo y tablet.

### §1 Fundamentos

| Entrada                                                                                                                              | Decisión                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| 1.1 spring, 1.2 curvas, 1.4 interrumpir, 1.5 velocidad inicial, 1.6 proyección, 1.7 resistencia, 1.10 duraciones, 1.11 Reduce Motion | **B2**: motor y tokens                                                               |
| 1.3 respuesta al tocar                                                                                                               | Ya existe con `:active`; **B3** la pasa a `motion.press`                             |
| 1.8 desaceleración                                                                                                                   | **B5**, solo en lienzo y líneas de tiempo táctiles; las listas usan el scroll nativo |
| 1.9 camino simétrico                                                                                                                 | **B3** y **B4**: origen en el ancla y salida por donde entró                         |

### §2 Controles

| Entrada                                                                    | Decisión                                                                                                        |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 2.1 press, 2.2 highlight y loading                                         | **B3**                                                                                                          |
| 2.3 interruptor, 2.4 slider, 2.5 segmentado (rail de modos y conmutadores) | **B3**: indicador y perilla con spring                                                                          |
| 2.6 buscador que crece                                                     | **B3**: el botón de buscar se transforma en la paleta y regresa                                                 |
| 2.7 barra que se encoge al hacer scroll                                    | **No**: las barras de creación no deben cambiar de tamaño mientras se trabaja. El indicador deslizante sí (2.5) |
| 2.8 rueda selectora                                                        | **No**: la app no tiene ruedas; usa campos y sliders                                                            |
| 2.9 palomita que se dibuja                                                 | **B3**, en casillas                                                                                             |
| 2.10 menú desde su botón, 2.11 tooltip con espera compartida               | **B3**                                                                                                          |
| 2.12 hover, foco y cursores                                                | Ya está                                                                                                         |
| 2.13 progreso                                                              | **B3**: avance con `scaleX` y spring                                                                            |
| 2.14 jalar para actualizar                                                 | **No**: no hay listas que se recarguen a mano                                                                   |
| 2.15 botones de ventana                                                    | **No**: los pinta el sistema                                                                                    |
| 2.16 popovers de color y fuente, cambio en vivo                            | **B3** (la vista en vivo ya existe)                                                                             |

### §3 Navegación

| Entrada                       | Decisión                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
| 3.1 avanzar y regresar        | **B4**: Escuela (catálogo, curso, lección)                                                                     |
| 3.2 hojas                     | **B4**: hoja ☰ y cajones; el arrastre con el dedo en **B5**. Sin detents intermedios: no hay hojas inferiores |
| 3.3 diálogos, 3.4 popovers    | **B4** y **B3**                                                                                                |
| 3.5 miniatura que crece       | **B4**: abrir un proyecto reciente y volver al Inicio                                                          |
| 3.6 zoom desde el ícono       | **No aparte**: lo cubre 3.5                                                                                    |
| 3.7 fundido                   | **B2**: es el sustituto con movimiento reducido                                                                |
| 3.8 cambio de contenido       | **B3**: solo reproducir/pausa. Sin odómetro: el zoom cambia demasiado seguido                                  |
| 3.9 panel lateral             | **B4**, sin animar el ancho del lienzo cuadro por cuadro                                                       |
| 3.10 cambio de modo           | Ya está como lo describe; **B3** pasa la píldora al motor                                                      |
| 3.11 controles que se ocultan | Ya existe el modo enfoque; no se agrega ocultar por inactividad                                                |
| 3.12 pasar página             | **No**: costo alto, sin pedido                                                                                 |

### §4 Gestos

| Entrada                                    | Decisión                                                                                                 |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| 4.1 arrastre 1:1, 4.2 levantar y soltar    | **B5** en lienzo; **B4** en capas y páginas                                                              |
| 4.3 deslizar filas                         | **No por ahora**: chocaría con el gesto que cierra el cajón; las acciones ya están en la pulsación larga |
| 4.4 pellizco con resistencia y doble toque | **B5**                                                                                                   |
| 4.5 giro con imán                          | Ya está (`viewRotate`); **B5** suaviza la entrada al ángulo                                              |
| 4.6 inercia                                | **B5**: desplazar la vista y líneas de tiempo                                                            |
| 4.7 pulsación larga                        | **B5**: el elemento se levanta y el menú crece desde el dedo                                             |
| 4.8 gestos de borde                        | Ya existen; **B5** hace que el cajón siga el dedo                                                        |
| 4.9 borde con fundido al hacer scroll      | **B4**                                                                                                   |
| 4.10 cabecera elástica, 4.11 agitar        | **No**                                                                                                   |

### §5 Listas

| Entrada                                                        | Decisión                                                        |
| -------------------------------------------------------------- | --------------------------------------------------------------- |
| 5.1 insertar y borrar, 5.2 reordenar, 5.5 cambios sin parpadeo | **B4**: capas, historial, páginas, recientes (amplía `useFlip`) |
| 5.3 selección múltiple con círculos                            | **No**: la selección usa Ctrl/Mayús o los botones de tablet     |
| 5.4 densidad de rejilla                                        | **No**: las rejillas no cambian de columnas por gesto           |
| 5.6 siluetas de carga                                          | **No**: casi todo es local; basta el progreso                   |

### §6 Avisos

| Entrada                                       | Decisión                                                                          |
| --------------------------------------------- | --------------------------------------------------------------------------------- |
| 6.1 vibración                                 | **No**: la de la web en Android es pobre; se reconsidera con la tablet en la mano |
| 6.2 palomita de éxito, 6.3 sacudida de error  | **B3**: guardar, exportar y campos inválidos                                      |
| 6.4 carga, 6.5 contador, 6.6 efectos de ícono | **B3**, un efecto por evento, nunca en bucle                                      |
| 6.7 sonidos                                   | Ya existen, apagados por defecto                                                  |

### §7 macOS y §8 iPad

| Entrada                                                      | Decisión                                                                                        |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| 7.1 ventanas internas, 7.6 menús, 7.11 diálogo de documento  | **B3** y **B4**                                                                                 |
| 7.2 genio, 7.4 Mission Control, 7.5 Dock, 7.8 Stage Manager  | **No**: es trabajo del sistema operativo                                                        |
| 7.3 zoom y pantalla completa, 7.10 cursor, 7.12 vista rápida | **No**: ya lo da el sistema o el modo enfoque                                                   |
| 7.7 divisores arrastrables                                   | **No**: los paneles tienen ancho fijo                                                           |
| 7.9 Spotlight                                                | **B3** (con 2.6); la altura de la lista crece con spring                                        |
| 8.1 multitarea, 8.4 gestos del sistema, 8.6 puntero          | **No**: se respetan los de Android                                                              |
| 8.2 arrastrar entre ventanas, 8.3 S Pen                      | **B5**: solo el cambio de herramienta. Predicción de trazo es rendimiento del pincel, va aparte |
| 8.5 teclado en pantalla                                      | **B5**: el campo activo no queda tapado                                                         |

### §9 Cristal, §10 Texto, §11 Cápsula, §12 Accesibilidad

| Entrada                                                             | Decisión                                                                           |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 9.1 formas que se transforman, 11.2 cápsula que cambia de estado    | **B4**: los avisos (guardado, exportación) en una sola cápsula que cambia de forma |
| 9.2 brillo bajo el dedo                                             | **B3**, solo en controles de la capa funcional                                     |
| 9.3 refracción, 9.4 material según el fondo                         | **No**: caro en WebView y compite con dibujar                                      |
| 9.5, 9.6                                                            | Cubiertos por 4.9 y 2.3/2.4                                                        |
| 10.1 teclado                                                        | Igual que 8.5                                                                      |
| 10.2 cursor de texto, 10.3 autocorrección, 10.5 buscar en documento | **No**: no se anima lo que se está escribiendo                                     |
| 10.4 texto que se expande                                           | Ya lo hace `Collapse`                                                              |
| 11.1 avisos que se descartan arrastrando                            | **B4** el aviso, **B5** el arrastre                                                |
| 11.3 progreso dentro de la cápsula                                  | **B4**                                                                             |
| 11.4 pantalla bloqueada, 11.5 asistente                             | **No aplica**                                                                      |
| 12.1 a 12.5                                                         | **B2** (ajuste y tokens reducidos) y se prueba en cada bloque                      |

## Cómo se construye

- **Motor propio** en `apps/desktop/src/anim/`, sin dependencias: resorte resuelto de forma exacta (no depende de los fps), interrumpible y con velocidad heredada, un solo `requestAnimationFrame` compartido que se detiene al asentarse.
- **Dos caminos, los mismos tokens.** Lo que se puede agarrar usa el motor. Lo que solo aparece o desaparece usa CSS con la curva `linear()` que se genera del mismo resorte (`motion-tokens.css`), así corre fuera del hilo principal. En WebViews sin `linear()` queda una curva Bézier parecida.
- **Movimiento reducido:** activo si lo pide el sistema **o** el interruptor «Reducir movimiento» de Apariencia. Se marca en `<html data-motion="reduced">`: sin desplazamientos ni rebotes, fundidos de 150 ms. El arrastre directo sigue igual.
- **Se reutiliza** `useFlip`, `Collapse`, `Menu` y la píldora del rail: se les cambia el motor, no se duplican.

## Cómo se verifica

- Pruebas unitarias del motor y e2e del ajuste.
- Por cada bloque visual: capturas y videos cortos en claro, oscuro, escritorio y tablet (`tools/design/videos.mjs`).
- Bloques 4 y 5: `pnpm perf` antes y después; el trazo y el desplazamiento del lienzo no pueden empeorar.
- En equipo real (pendiente de Dani): la fluidez en la tablet solo se puede juzgar ahí.

## Cierre del bloque 5 (v0.1.4)

Quedaron hechos también: resistencia al pellizcar (Foto, Vector y UI / Web), imán del giro con resorte, avance dentro de la cápsula (exportar animación y exportar de Contenido), degradado de borde en los paneles de escritorio, FLIP en las páginas de UI / Web y una flecha en la barra de opciones de la tablet cuando sigue hacia un lado.

Con matices:

- 4.1–4.2: se levanta el marco de selección, no los píxeles: escalar la capa al arrastrarla la desalinea de las guías.
- 4.9 en tablet: los cajones no llevan degradado porque la máscara les quita el desenfoque sobre el lienzo.
- 4.4: no hay doble toque nuevo.
- 11.3: el análisis de estabilización y la descarga de actualizaciones siguen mostrando su avance donde estaban.
- Nada se probó en una tablet real.
