# Dibujo: análisis frente a apps profesionales y plan por bloques

Fecha: 2026-12-22. Lo que dice «tenemos» se comprobó en el código. Lo de otras apps sale de su documentación oficial
(enlaces al final); lo que no pude confirmar en ella está marcado como «sin verificar».

## Dibujo como modo de trabajo (v0.1.7)

Dibujo está en la barra de modos junto a Foto (⌘/Ctrl+Alt+0; desde Foto, «Dibujar» o Mayús+D). Trabaja sobre las mismas
capas que Foto. Tiene la cápsula de herramientas y un panel de capas fijo (mezcla, opacidad, miniaturas, renombrar,
bloqueo, alfa, recorte, referencia, máscaras, rellenar, limpiar, combinar, aplanar, transformar, ajustes, estilos e
historial). «Lienzo completo» esconde barras y panel. Ver ADR 0071.

Por comprobar en la tableta: la mano sobre el panel de capas mientras se dibuja, el panel en vertical (flota sobre el
lienzo), «Lienzo completo» con las barras de Android y cambiar de modo con el S Pen.

## Acuarela y óleo

En Pinceles → Pintura hay «Óleo» y «Acuarela» (también en el pincel de Foto, menú «Pintura»). Detalles y límites en el
ADR 0076. Por probar en equipos reales: que el trazo no se atrase con pinceles grandes, y la pausa al soltar una
acuarela larga. Sustituye lo que dice abajo sobre no hacer simulación.

## Transformar lo seleccionado

Con una selección sobre una capa de pintura, Ctrl/⌘ T (o «Transformar lo seleccionado» en la cápsula, o «Escalar y girar»
en el panel) actúa solo sobre lo elegido: se mueve, escala y gira con el cuadro o con las medidas, y «Aplicar» lo une a la
misma capa. Con Mover, arrastrar dentro de la selección hace lo mismo. Deshacer devuelve los píxeles y la selección.
Sin selección se transforma la capa entera, como antes. En Dibujo la mano sigue sin hacer nada; con el dedo solo en
«Dibujar con el dedo». Los objetos inteligentes piden rasterizar primero. Vale igual en Foto.

Por comprobar en la tableta: que los tiradores se agarren bien con el S Pen y que el cuadro se mueva con fluidez en un
lienzo grande.

## Pinceles de Photoshop (.abr)

En la biblioteca de pinceles (cápsula de Dibujo o barra de Foto), familia «Importados». Lee las versiones 1, 2, 6, 7 y 10:
forma de la punta, nombre, tamaño, espaciado, ángulo, redondez, volteos, dureza de los redondos y presión del lápiz. Al
importar se dice qué no queda igual: textura, pincel doble, variaciones de forma, color u opacidad, bordes húmedos,
ruido, aerógrafo y dispersión exacta. Las puntas se guardan en cada equipo (no viajan con el proyecto; el trazo sí,
porque queda pintado en la capa) con un máximo de 256 px de detalle.

Probado solo con archivos de prueba creados con la estructura del formato; falta probar con `.abr` reales de Photoshop.

## Qué hay hoy (modo de dibujo, v0.1.4)

Lienzo a pantalla completa con una cápsula: pincel (6 preajustes, tamaño, dureza, opacidad, espaciado, estabilizador,
presión sobre el tamaño y la opacidad con curva ajustable), medición del retraso del trazo, máscara de recorte, puntos agrupados del lápiz, borrador, difuminar, bote, degradado, líneas y formas, cuentagotas, lazo / rectángulo / varita /
mover, color, capas (mezcla, opacidad, orden, bloqueo), deshacer y rehacer. La mano no dibuja ni mueve el lienzo; dos
dedos mueven, acercan y giran solo con el lápiz lejos; opciones «Solo lápiz» y «Dibujar con el dedo».

## Comparación

| Área                             | Tenemos                                                                     | Referencia profesional                                                   | Falta                                                                          | Prioridad |
| -------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | --------- |
| Latencia y suavidad del trazo    | Canvas 2D en la WebView; puntos agrupados y retraso medido (sin predicción) | Android documenta predicción de movimiento y dibujo de baja latencia [9] | Usar los puntos agrupados (`getCoalescedEvents`), predicción y medir en la Tab | **1**     |
| Curvas de presión                | Presión en tamaño y opacidad, curva de suave a firme (bloque 1)             | Procreate: curva de presión editable y por parámetro [1]                 | Presión a opacidad y flujo, curva editable, calibrar el S Pen                  | **1**     |
| Alfa bloqueado                   | Sí, por capa de pintura (bloque 2)                                          | Procreate [2], Clip Studio [5]                                           | Bloquear píxeles transparentes por capa                                        | **1**     |
| Capa de referencia para rellenar | Capa de referencia y «Cerrar huecos» (bloque 2)                             | Procreate [2], Clip Studio [5]                                           | Rellenar usando la línea de otra capa, cerrar huecos                           | **1**     |

| Motor y biblioteca de pinceles | Sello redondo; en Vector hay pinceles de arte | Procreate: grano, mezcla húmeda, inclinación [1] | Forma de punta, textura, dispersión, biblioteca y favoritos, importar `.abr` (más adelante) | 2 |
| Inclinación | Ensancha el trazo (opcional) | Procreate: varios parámetros por inclinación [1] | Opacidad y gradación por inclinación | 2 |
| Estabilización | Un control de suavizado | Krita: cuatro modos, con retardo y «terminar línea» [7]; Sketchbook: trazo estable y predictivo [4] | «Terminar la línea» y modo de cuerda | 2 |
| Simetría | No | Sketchbook: horizontal, vertical, libre y radial de hasta 16 [3] | Espejo y radial | 2 |
| Corrección de formas | Formas como capa aparte | Procreate QuickShape: dibujar y mantener [6] | Mantener para enderezar línea, elipse y rectángulo en la misma capa | 2 |
| Guías de perspectiva | Guías rectas | Clip Studio: regla de perspectiva [5]; Krita: asistentes con imán [7] | Perspectiva de 1 a 3 puntos | 3 |
| Mezcla de pintura | Difuminar | Fresco: acuarela y óleo simulados [8] | Pincel que arrastra color; acuarela y óleo reales no convienen aún | 3 |
| Gestos | Dos dedos (deshacer, mover, zoom, giro) | Procreate: tres dedos para rehacer, pellizco rápido para ajustar [6] | Tres dedos y pellizco rápido sin perder el rechazo de la mano | 3 |
| Selección y transformación | Lazo, rectángulo, varita, mover | Transformar la selección desde el lienzo | Escalar y girar la selección dentro del modo | 3 |
| Color | Selector del sistema | Paletas y rueda | Lo hace el hilo del selector de color | (otro hilo) |
| Grabar el proceso | No | Krita guarda capturas por trazo [10]; Clip Studio tiene timelapse [5] | Video del proceso con lo que ya exporta Video | 3 |

## Lo que no conviene (por ahora)

- Simulación de acuarela u óleo como la de Fresco: mucho trabajo y muy sensible al rendimiento de la WebView.
- Copiar la biblioteca de cientos de pinceles: primero el motor; con 15–20 pinceles buenos alcanza.
- Capas vectoriales de línea dentro de Foto: Vector ya cubre ese caso.
- Un motor de dibujo nativo aparte: solo si las mediciones del bloque 1 muestran que la WebView no llega.

## Plan por bloques

1. **Trazo** (M–L): puntos agrupados y predicción, curva de presión, presión a opacidad y flujo, medición de latencia en la Tab.
2. **Capas para dibujar** (M): alfa bloqueado, máscara de recorte y capa de referencia en la cápsula, bote que cierra huecos. Hecho: en la cápsula (Capas), en el menú Capa y en el buscador.
3. **Ayudas** (M): simetría, mantener para corregir formas, «terminar la línea». Hecho.
4. **Pinceles** (L): punta, textura y dispersión; biblioteca con favoritos. Hecho.
5. **Extras** (M): perspectiva, transformar selección, gestos de tres dedos, grabación del proceso. Hecho (la transformación de lo seleccionado llegó después).

## Qué comprobar en la tableta

1. Apoyar la palma **antes** de acercar el S Pen y dibujar: no debe pintar ni moverse nada.
2. Dibujar varios trazos seguidos con la mano quieta, y con la mano arrastrándose.
3. Con el lápiz lejos, pellizcar y girar con dos dedos; con el lápiz cerca, no debe pasar nada.
4. Con el lápiz lejos, un toque con dos dedos deshace; comprobar que no se dispara solo mientras dibujas.
5. Al entrar, ¿se ocultan las barras de Android? Al salir, ¿vuelven?
6. «Solo lápiz» y «Dibujar con el dedo».
7. ¿Se nota retraso entre la punta y la línea? Después de unos trazos, abrir «Mano y lápiz» y anotar el retraso medido.
8. Con «Presión en la opacidad», apretar poco y mucho; mover «Curva de presión» hasta que se sienta natural.

La predicción del trazo queda pendiente de esa medida: si el retraso es bajo, no compensa el riesgo de pintar puntas falsas.

Además, con lo nuevo:

9. Probar cada pincel de la biblioteca: ¿alguno se siente lento?
10. Simetría, perspectiva y mantener quieto para corregir una forma.
11. Toque de tres dedos (rehacer) y de cuatro (esconder la cápsula).
12. Grabar el proceso y guardar el video.
13. Con el monitor conectado: encender la opción, dibujar y anotar el retraso; apagarla y desconectar el cable.

## Fuentes

1. Procreate, ajustes de pincel: https://help.procreate.com/procreate/handbook/brushes/brush-studio-settings
2. Procreate, opciones de capa: https://help.procreate.com/procreate/handbook/layers/layers-options
3. Sketchbook, simetría: https://help.sketchbook.com/docs/symmetry
4. Sketchbook, trazo estable y predictivo: https://help.sketchbook.com/steady-and-predictive-stroke
5. Clip Studio Paint, lista de funciones: https://www.clipstudio.net/en/functional_list/
6. Procreate, gestos: https://help.procreate.com/procreate/handbook/interface-gestures/gestures
7. Krita, herramienta de pincel: https://docs.krita.org/en/reference_manual/tools/freehand_brush.html
8. Fresco, pinceles vivos: https://helpx.adobe.com/fresco/desktop/draw-paint-animate-and-share/live-brushes.html
9. Android, lápiz: https://developer.android.com/develop/ui/views/touch-and-input/stylus-input/advanced-stylus-features
10. Krita, grabador: https://docs.krita.org/en/reference_manual/dockers/recorder_docker.html

Photoshop: tiene pintura con simetría [11], pero no pude leer en su página la lista de modos.

11. https://helpx.adobe.com/photoshop/using/paint-symmetry.html

## Aparte: dibujar en la tableta viendo el lienzo en un monitor externo

- **Sin código:** probar DeX o duplicar pantalla con el modo de dibujo puesto. Sirve para ver en grande; no separa lienzo y controles.
- **Hecho (sin probar con hardware):** en «Mano y lápiz», «Ver el lienzo en el monitor externo» abre una pantalla nativa
  (`ExternalMonitor.kt`) que muestra el lienzo por fotogramas. Apagada de inicio.
- **Alternativa descartada por ahora:** una segunda ventana nativa en el monitor (`Presentation` de Android con su WebView) que muestre solo el lienzo,
  sincronizada como las ventanas de escritorio, y la tableta en modo de dibujo.
- **Probar antes en la Tab de Dani:** qué monitor y cable se usan, si DeX puede apagarse o convivir, si el S Pen sigue
  respondiendo igual con la pantalla externa conectada, y el retraso entre lápiz y monitor.

## En Mac y Windows

- «Dibujar» está en la barra superior de Foto en cualquier equipo (también Mayús+D; Esc sale). Con ratón o trackpad la cápsula es más compacta
  y no hay reglas de la mano; «Vista y video» reúne ajustar, grabar y el retraso del trazo.
- Con el pincel normal de Foto hay «Pinceles» y «Simetría y guías» en la barra de opciones. Corregir formas al mantener quieto viene apagado ahí.
- **Tableta gráfica en Mac:** la vista web siempre la presenta como ratón (en WebKit para Mac, `pointerType` es fijo a `mouse` en
  `Source/WebKit/Shared/WebMouseEvent.h` y `WebEventFactory.mm` no lee los datos de tableta). La presión, la inclinación y la goma se leen
  desde la parte nativa (`src-tauri/src/tablet_mac.rs`). **Sin probar en una Mac.** En Windows (Windows Ink) y con el lápiz de la tablet
  por red llega como lápiz, también sin probar en equipos.
