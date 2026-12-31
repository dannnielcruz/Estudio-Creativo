# Paridad de funciones con el mercado (auditoría 2026-12-18)

Matriz función por función contra todo el software comparable, no solo Adobe:

- **Foto/pintura:** Photoshop, Affinity Photo, GIMP, Krita, Procreate, Pixelmator Pro, Paint.NET.
- **Revelado:** Lightroom, Capture One, Darktable, Camera Raw.
- **Vector:** Illustrator, Affinity Designer, Inkscape, CorelDRAW.
- **Maquetación y contenido:** InDesign, Affinity Publisher, Canva, Adobe Express.
- **UI/Web:** Figma, Sketch, Adobe XD, Penpot, Framer, Webflow.
- **Video:** Premiere, Final Cut, DaVinci Resolve, CapCut.
- **Motion:** After Effects, Apple Motion, Rive, Lottie/Jitter.
- **Color/paletas:** Coolors, Adobe Color.

Se parte de `docs/brechas.md` y `docs/brechas-2.md` (todo lo allí es ✅ salvo lo marcado). Código revisado en `main` (`.estudio` v30; sección de Foto revisada el 2026-12-29) con búsquedas en el código; lo que figura ❌ no aparece implementado.

**Leyenda:** ✅ hecho · 🟡 parcial · ❌ falta · ⛔ no se hará (motivo). **Apps** = cuántas de las comparables lo tienen (cuenta de unas 6 por espacio, más = más esperado). **P** = prioridad por uso real: A (lo esperan todos), B (frecuente), C (nicho). **Bloque** = en cuál se construye en esta tanda (ver al final).

## Foto (Photoshop, Affinity, GIMP, Krita, Procreate, Pixelmator)

| Función                                                                                                                | Apps | Estado                                                                                                                                              | P   | Bloque   |
| ---------------------------------------------------------------------------------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --- | -------- |
| Capas, mezcla (16 modos), opacidad, bloqueo, máscaras, recorte, estilos, capas de ajuste, objetos inteligentes         | 7    | ✅                                                                                                                                                  | A   |          |
| Selecciones (rect, elipse, lazo, varita, invertir, ampliar/contraer, suavizar)                                         | 7    | ✅ más lazo poligonal y selección rápida                                                                                                            | A   |          |
| Pincel/borrador/degradado/bote/cuentagotas/clonar/dedo/esquivar-quemar                                                 | 7    | ✅ más desenfocar, enfocar y esponja                                                                                                                | A   |          |
| Texto avanzado, formas, recortar, transformar, voltear, tamaño de imagen y lienzo                                      | 7    | ✅                                                                                                                                                  | A   |          |
| Copiar/pegar, reglas, guías, cuadrícula, CMYK/ICC/PDF-X                                                                | 5    | ✅                                                                                                                                                  | A   |          |
| Historial de deshacer con salto                                                                                        | 6    | ✅                                                                                                                                                  | A   |          |
| Importar PSD (capas, grupos, texto básico, opacidad, mezcla)                                                           | 6    | ✅ (no importa ajustes ni efectos de capa; no escribe PSD)                                                                                          | A   | F7       |
| Filtros: gaussiano, movimiento, enfocar, ruido, pixelar, invertir, B/N, posterizar, umbral                             | 7    | ✅                                                                                                                                                  | A   |          |
| Filtros nuevos: relieve, bordes, remolino, ondulación, viñeta, desenfoque radial, mediana, mín/máx (mosaico = Pixelar) | 7    | ✅ (mosaico = Pixelar)                                                                                                                              | A   | F1       |
| Pincel de curación puntual y de curación, parche, ojos rojos                                                           | 6    | ✅ puntual, pincel, parche (⇧J) y ojos rojos                                                                                                        | A   | F2       |
| Licuar (empujar, hinchar, contraer, remolino)                                                                          | 5    | ✅ pinceles empujar, hinchar, pellizcar, remolino y restaurar (ADR 0046)                                                                            | B   | F3       |
| Deformar/malla, perspectiva, marioneta                                                                                 | 5    | ✅ transformación libre (ADR 0036), sesgar/perspectiva (ADR 0046), malla y marioneta (ADR 0092)                                                     | B   | F3       |
| Relleno según contenido / quitar objeto                                                                                | 4    | 🟡 «Rellenar según el entorno» y «Mover según contenido» sin IA (buenos en fondos lisos o con textura); para escenas complejas, IA con llave propia | B   |          |
| Quitar fondo con un clic                                                                                               | 5    | ✅ local sin IA como máscara (ADR 0086), o con tu IA conectada                                                                                      | B   | F4       |
| Selección de sujeto automática                                                                                         | 5    | ✅ local sin IA o con tu IA conectada (respaldo local) + refinar borde (ADR 0046, 0047)                                                             | B   | F4       |
| Pinceles: presets, forma, dispersión, estabilizador, sensibilidad a presión                                            | 5    | ✅ preajustes, punta, dispersión, textura, espaciado, estabilizador, presión y pinceles .abr                                                        | A   | F5       |
| Simetría de pincel (espejo/radial)                                                                                     | 4    | ✅ vertical, horizontal, ambas y radial en el modo Dibujo                                                                                           | C   | F5       |
| Grupos de capas con colapsar y modo de mezcla                                                                          | 7    | ✅ (ADR 0039, .estudio v29)                                                                                                                         | A   | F6       |
| Canales (R/G/B/alfa) y selecciones guardadas                                                                           | 5    | ✅ (selecciones guardadas con sumar/restar/intersectar; selección por canal R, G, B y luz)                                                          | B   | ADR 0048 |
| Trazados/plumas en Foto y convertirlos a selección                                                                     | 5    | ✅ trazado, texto o forma a selección (ADR 0086); la pluma se dibuja en Vector                                                                      | B   | F6       |
| Animación por fotogramas (Krita/Photoshop/Procreate)                                                                   | 4    | ✅ cubierto por Motion con papel cebolla                                                                                                            | B   |          |
| Acciones/macros y procesamiento por lotes                                                                              | 4    | ✅ graba y repite comandos; por lotes aplica una acción, redimensiona y convierte (solo pasos sin ventana)                                          | C   | ADR 0048 |
| Lienzo infinito y rotación de vista                                                                                    | 3    | 🟡 la vista gira; lienzo infinito solo en la pizarra                                                                                                | C   |          |
| 3D, vídeo en Photoshop, plugins de terceros                                                                            | 2    | ⛔ fuera de alcance                                                                                                                                 | C   |          |

## Foto: lo que aún falta frente a Photoshop (revisado en el código, 2026-12-30)

De más a menos importante:

1. Notas y segmentos, marco de una fila o columna — C.
2. **Texto**: deformar con formas y con malla libre ya está, y sigue editable (ADR 0090, 0091).
3. Lienzo infinito fuera de la pizarra — C. Lotes: acción, tamaño y formato ya están.
4. 3D, plugins y vídeo dentro de Foto: ⛔ fuera de alcance.

## Revelado (Lightroom, Capture One, Darktable)

| Función                                                                                                                      | Apps | Estado                                                                                                                                                 | P   | Bloque |
| ---------------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --- | ------ |
| Exposición, contraste, luces, sombras, blancos, negros, temperatura, matiz, vibración, saturación, claridad, enfoque, viñeta | 4    | ✅                                                                                                                                                     | A   |        |
| Curvas RGB y por canal, HSL por banda, antes/después, preajustes, histograma                                                 | 4    | ✅                                                                                                                                                     | A   |        |
| Neblina (dehaze), textura, grano                                                                                             | 4    | ✅ (R1)                                                                                                                                                | A   | R1     |
| Reducción de ruido de luminancia/color                                                                                       | 4    | ✅ (R1)                                                                                                                                                | A   | R1     |
| Graduación de color (sombras/medios/luces)                                                                                   | 4    | ✅ (R1)                                                                                                                                                | A   | R1     |
| Ajustes locales: pincel, degradado lineal y radial con máscara                                                               | 4    | ✅ degradado, radial y pincel (ADR 0032)                                                                                                               | A   | R2     |
| Recorte con enderezado y relación de aspecto                                                                                 | 4    | ✅ enderezar (ADR 0040) y proporciones; desde Revelado se abre el recorte de Foto                                                                      | A   | R2     |
| Corrección de lente y perspectiva                                                                                            | 4    | 🟡 distorsión, aberración cromática y viñeteo manuales + sugerencia por focal (ADR 0052); sin perfiles de fabricante                                   | B   |        |
| Curación puntual en Revelado                                                                                                 | 3    | ✅ «Curar manchas» abre la curación puntual de Foto                                                                                                    | B   |        |
| Biblioteca: calificaciones, etiquetas, filtros, lote                                                                         | 3    | 🟡 estrellas, marcas, etiquetas, palabras clave, filtros y sincronización por grupos dentro del proyecto (ADR 0052); no hay biblioteca entre proyectos | B   | R3     |
| Sincronizar ajustes entre capas/imágenes                                                                                     | 3    | ✅ (Sincronizar todas)                                                                                                                                 | B   | R3     |
| Calibración de cámara/perfiles de cámara/RAW                                                                                 | 4    | 🟡 abre RAW (LibRaw en WebAssembly) a sRGB de 8 bits; sin perfiles de cámara ni edición sobre el sensor (ADR 0052)                                     | B   |        |
| HDR/panorama, tethering                                                                                                      | 3    | ⛔ fuera de alcance                                                                                                                                    | C   |        |

## Vector (Illustrator, Affinity Designer, Inkscape, CorelDRAW)

| Función                                                                                                                               | Apps | Estado                                                                                                                        | P   | Bloque |
| ------------------------------------------------------------------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------- | --- | ------ |
| Pluma, nodos, formas, booleanos con Bézier, degradados lineal/radial, alinear, grupos, mesas, texto, texto en trazado, trazo punteado | 6    | ✅                                                                                                                            | A   |        |
| Estilos de capa, máscara de recorte, SVG exportado con recorte/efectos, vectorizar imagen                                             | 5    | ✅                                                                                                                            | A   |        |
| Constructor de formas (Shape Builder): unir o borrar regiones de formas superpuestas                                                  | 4    | ✅ (ADR 0037)                                                                                                                 | A   | V2     |
| Reglas y guías con imán en Vector, UI y Motion; herramienta Regla (medir)                                                             | 8    | ✅ (ADR 0041)                                                                                                                 | A   | T2     |
| Desplazar trazado (offset)                                                                                                            | 5    | ✅ (V1)                                                                                                                       | A   | V1     |
| Contorno de trazo (outline stroke)                                                                                                    | 5    | ✅ (V1)                                                                                                                       | A   | V1     |
| Simplificar trazado, suavizar, unir/cortar nodos                                                                                      | 5    | ✅ (V1)                                                                                                                       | A   | V1     |
| Tijeras y cuchillo                                                                                                                    | 4    | ✅ (V1)                                                                                                                       | B   | V1     |
| Lápiz/dibujo libre con suavizado                                                                                                      | 5    | ✅ herramienta Lápiz (N)                                                                                                      | A   | V2     |
| Degradado cónico/angular y de forma libre                                                                                             | 4    | ✅ lineal, radial y cónico (ADR 0043)                                                                                         | B   | V2     |
| Patrones de relleno y pinceles de arte/de dispersión                                                                                  | 5    | ✅ patrones (ADR 0043) y pinceles de arte/dispersión (ADR 0045)                                                               | B   | V2     |
| Mezcla de objetos (blend)                                                                                                             | 3    | ✅ pasos intermedios de forma, color y posición (no queda «viva»)                                                             | C   | V2     |
| Deformaciones de envoltura y sobres                                                                                                   | 3    | ✅ envolturas de arco, bandera, onda y más, y malla libre, sin perder el original (ADR 0083)                                  | C   |        |
| Símbolos/instancias en Vector (editar uno cambia todos)                                                                               | 4    | ✅ símbolos con instancias que se actualizan juntas (ADR 0052)                                                                | B   | V3     |
| Alinear a objeto clave, distribuir espaciado, guías inteligentes                                                                      | 5    | ✅ objeto clave, espacio exacto y guías inteligentes con distancias iguales                                                   | A   | V3     |
| Mallas de degradado                                                                                                                   | 2    | ✅ malla de hasta 8×8 con un color por punto (ADR 0083); PDF aproxima con celdas                                              | C   |        |
| Importar PDF/AI/EPS, exportar PDF vectorial                                                                                           | 5    | ✅ SVG, PDF vectorial y EPS de salida; PDF y AI como imagen o editables (sin recortes ni degradados); EPS editable (ADR 0083) | B   | V3     |
| Pintura interactiva (Live Paint)                                                                                                      | 2    | ✅ rellenar recintos entre trazos, se actualiza al editar (ADR 0083)                                                          | C   |        |

## Maquetación y contenido (InDesign, Publisher, Canva, Express)

| Función                                                                                | Apps | Estado                                                                                   | P   | Bloque |
| -------------------------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------- | --- | ------ |
| Plantillas de redes por plataforma, íconos, kit de marca (colores, tipografías, logos) | 4    | ✅                                                                                       | A   |        |
| Generador de paletas (armonías)                                                        | 3    | ✅                                                                                       | A   |        |
| Documentos de varias páginas con páginas maestras                                      | 3    | ✅ pestaña Documento de Contenido (ADR 0051)                                             | B   | M1     |
| Estilos de párrafo y de carácter                                                       | 3    | ✅ párrafo vinculados al texto; carácter como estilos guardados que se copian (ADR 0086) | B   | M1     |
| Texto enlazado entre marcos y flujo de texto                                           | 2    | ✅ marcos enlazados, también entre páginas (ADR 0093)                                    | C   |        |
| Tablas                                                                                 | 3    | ✅ editor de celdas, encabezado, filas alternas y celdas combinadas                      | B   | M1     |
| Exportar PDF multipágina, presentaciones                                               | 4    | ✅ PDF multipágina con maestras (presentaciones, no)                                     | B   | M1     |
| Biblioteca de fotos/ilustraciones/elementos de stock                                   | 3    | ⛔ requiere licencias y servicios de pago; se ofrece IA e importar                       | B   |        |
| Cambio de tamaño mágico entre formatos                                                 | 3    | ✅ crea los formatos elegidos recolocando y escalando las capas                          | B   | M2     |
| Calendario/programación de publicaciones                                               | 2    | ⛔ requiere APIs de redes                                                                | C   |        |

## UI/Web (Figma, Sketch, XD, Penpot, Framer, Webflow)

| Función                                                                                                                                               | Apps | Estado                                                                                                                 | P   | Bloque |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------- | --- | ------ |
| Marcos, auto-layout con wrap, restricciones, cuadrículas, componentes con variantes, estilos, variables y modos, prototipos, inspección CSS, exportar | 6    | ✅                                                                                                                     | A   |        |
| Línea, flecha, polígono, estrella y radio por esquina                                                                                                 | 5    | ✅ (en CSS las formas se recortan y el borde no sigue el contorno; la línea y la flecha son horizontales o verticales) | A   |        |
| Guías inteligentes y medidas al mantener Alt                                                                                                          | 5    | ✅ imán (#74) y medidas con Alt                                                                                        | A   | U1     |
| Propiedades de componente (booleanas, texto, intercambio de instancia)                                                                                | 4    | ✅ bool/texto/intercambio (ADR 0031)                                                                                   | A   | U2     |
| Animación inteligente entre marcos (Smart Animate)                                                                                                    | 4    | ✅ Smart Animate por nombre de capa (ADR 0051)                                                                         | B   | U2     |
| Cuadrícula CSS (Grid) además de flex                                                                                                                  | 3    | ✅ columnas iguales con colSpan (ADR 0051)                                                                             | B   | U3     |
| Puntos de interrupción responsivos y vista por breakpoint                                                                                             | 3    | ✅ pantallas variantes por ancho (@media al exportar)                                                                  | B   | U3     |
| Exportar a HTML/CSS (sitio estático)                                                                                                                  | 3    | ✅ página HTML y sitio estático .zip con enlaces del prototipo                                                         | B   | U3     |
| Comentarios y revisión                                                                                                                                | 4    | ❌ (proyecto de una sola persona; se difiere a cuando haya colaboración)                                               | C   |        |
| Pizarra tipo FigJam                                                                                                                                   | 2    | ✅ en UI / Web: notas, formas, conectores, trazos, zoom sin límite de página y PNG; sin colaboración                   | C   |        |
| Bibliotecas compartidas entre proyectos                                                                                                               | 4    | ✅ componentes de UI con .estudio-lib y biblioteca de elementos (capas) en el equipo                                   | B   | U2     |
| Plugins/API de extensiones                                                                                                                            | 4    | ⛔ requiere plataforma pública                                                                                         | C   |        |
| Colaboración en tiempo real                                                                                                                           | 5    | ⛔ requiere servidor; app local por diseño                                                                             | B   |        |
| CMS y hosting de sitios (Webflow/Framer)                                                                                                              | 2    | ⛔ requiere servicios de pago                                                                                          | C   |        |

## Video (Premiere, Final Cut, Resolve, CapCut)

| Función                                                                                                                                                                        | Apps | Estado                                                                                                            | P   | Bloque |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- | ----------------------------------------------------------------------------------------------------------------- | --- | ------ |
| Línea de tiempo multipista, cortar, mover, recortar, imán, transiciones, títulos, subtítulos SRT, LUT, velocidad, color, volumen/fundidos, fotogramas clave, exportar MP4/WebM | 4    | ✅                                                                                                                | A   |        |
| Eliminar con ondulación (ripple delete) y arrastrar con inserción (falta insertar al arrastrar)                                                                                | 4    | ✅ ondulación e insertar con ondulación (Alt al soltar)                                                           | A   |        |
| Mezcla de clip (modos) y recorte (crop) de clip                                                                                                                                | 4    | ✅ (W1)                                                                                                           | A   | W1     |
| Croma (pantalla verde)                                                                                                                                                         | 4    | ✅ (W1)                                                                                                           | A   | W1     |
| Congelar fotograma, invertir clip                                                                                                                                              | 4    | ✅ congelar (F) e invertir (R) (ADR 0046)                                                                         | A   | W1     |
| Marcadores y rangos                                                                                                                                                            | 4    | ✅ marcadores (W1) y rango de entrada/salida para exportar (I, O)                                                 | B   | W1     |
| Remapeo de tiempo con curva (rampas de velocidad)                                                                                                                              | 4    | 🟡 curva con dos manijas y presets, con sonido en vivo y al exportar (ADR 0046, 0047)                             | B   | W2     |
| Audio: ganancia por clip con envolvente, balance, medidor, ecualizador, compresor, reducción de ruido                                                                          | 4    | ✅ envolvente, balance, medidor, ecualizador, compresor y reducción de ruido (ADR 0086)                           | A   | W2     |
| Scopes (forma de onda, vectorscopio, parada RGB)                                                                                                                               | 3    | ✅ onda, parada RGB, histograma y vectorscopio                                                                    | B   | W2     |
| Rueda de color primaria/secundaria y curvas en clip                                                                                                                            | 3    | ✅ ruedas de sombras, medios, luces y global (ADR 0087), curvas, mezclador, niveles y color selectivo por clip    | B   | W2     |
| Subtítulos automáticos (transcripción)                                                                                                                                         | 3    | ✅ en el equipo con Whisper (ADR 0061); en web, a mano o .srt                                                     | B   |        |
| Estabilización, seguimiento de movimiento, reducción de ruido de video                                                                                                         | 3    | ✅ estabilización por traslación, reducción de ruido espacial y seguimiento de un punto (solo posición, ADR 0083) | B   |        |
| Proxies, multicámara, edición anidada                                                                                                                                          | 3    | ✅ proxies, multicámara por sonido (ADR 0082) y secuencias anidadas (ADR 0083)                                    | C   |        |
| Plantillas y efectos prediseñados (CapCut)                                                                                                                                     | 2    | ✅ presets de Motion; no de Video                                                                                 | B   | W3     |
| Exportar con ajustes (resolución, bitrate, solo audio, GIF)                                                                                                                    | 4    | ✅ tamaño, calidad, tasa, solo audio (WAV) y GIF animado                                                          | B   | W3     |
| Cortes automáticos: quitar silencios y reencuadre vertical siguiendo al sujeto                                                                                                 | 2    | ✅ con vista previa de cortes (ADR 0100) y vertical por persona (ADR 0101)                                        | B   |        |

## Motion (After Effects, Apple Motion, Rive, Jitter)

| Función                                                                                                                                                     | Apps | Estado                                                                                                   | P   | Bloque |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------- | --- | ------ |
| Composiciones, capas, fotogramas clave, curvas, padres, trayecto, mates, efectos animables (desenfoque, sombra), presets, exportar Lottie/GIF/APNG/MP4/WebM | 4    | ✅                                                                                                       | A   |        |
| Recortar trazos (Trim Paths) en trazados                                                                                                                    | 4    | ✅                                                                                                       | A   | A1     |
| Expresión tipo oscilación (wiggle) y bucle                                                                                                                  | 4    | ✅ oscilación (A1) y bucle o ida y vuelta por capa (ADR 0088)                                            | A   | A1     |
| Repetidor y formas generativas                                                                                                                              | 3    | ✅ repetidor (ADR 0050) y formas generativas animables (ADR 0083)                                        | B   | A2     |
| Más efectos: brillo, tinte, ondas, ruido, degradado                                                                                                         | 4    | ✅ desenfoque, sombra, brillo, tinte, ruido, ondas y degradado                                           | B   | A2     |
| Cámara 2.5D y capas 3D                                                                                                                                      | 3    | ✅ cámara 2.5D (paneo, avance, giro) y profundidad por capa (ADR 0081); sin capas 3D con rotación en X/Y | B   | A3     |
| Máquinas de estados interactivas (Rive)                                                                                                                     | 1    | ✅ estados en UI / Web (variantes) y en Motion (tramos), probables en la app; sin exportar como Rive     | C   |        |
| Seguimiento de movimiento, estabilizar, rotoscopía                                                                                                          | 3    | ✅ seguimiento, estabilización y rotoscopía manual con fotogramas clave; sin detección automática        | C   |        |
| Partículas                                                                                                                                                  | 3    | ✅ emisor por capa con chispas, confeti, nieve y burbujas (ADR 0081)                                     | C   | A3     |

## Transversal

| Función                                                              | Apps | Estado                                                           | P   | Bloque   |
| -------------------------------------------------------------------- | ---- | ---------------------------------------------------------------- | --- | -------- |
| Buscador inteligente de funciones (Cmd+K)                            | 5    | ✅ (Ctrl/⌘+K)                                                    | A   |          |
| Atajos personalizables                                               | 5    | ✅ teclas de herramienta y atajos propios para cualquier comando | B   | T1       |
| Espacios de trabajo, un proyecto en todos, iconos, tema claro/oscuro | 5    | ✅                                                               | A   |          |
| Nube por carpeta y por cuenta, IA de imágenes, formato `.estudio`    | 5    | ✅                                                               | A   |          |
| Pestañas de varios documentos abiertos                               | 5    | ✅ (cada proyecto con su historial)                              | B   | ADR 0048 |
| Preferencias, ayuda y tutoriales dentro de la app                    | 5    | ✅ preferencias (Ctrl/⌘ ,), buscador y Escuela                   | B   | T1       |
| Exportar para web con ajustes (WebP/AVIF, calidad, escala)           | 5    | ✅ AVIF/WebP/JPG/PNG con calidad y escala                        | A   | F7       |
| Complementos/plugins                                                 | 5    | ⛔ requiere plataforma pública                                   | C   |          |
| Colaboración y comentarios                                           | 5    | ⛔ requiere servidor                                             | B   |          |

## Plan de bloques

Orden por prioridad A y por cuántas apps lo comparten. Cada bloque = un PR pequeño con E2E y docs.

1. ✅ **F1** filtros adicionales (mosaico = Pixelar).
2. ✅ **F2** curación (puntual, pincel y ojos rojos).
3. ✅ **R1** Revelado: neblina, textura, grano, reducción de ruido, graduación de color.
4. ✅ **V1** Vector: desplazar trazado, contorno de trazo, simplificar, tijeras.
5. ✅ **W1** Video (queda congelar fotograma e invertir clip).
6. ✅ **A1** Motion: recortar trazos y oscilación.
7. ✅ **U1** UI: guías inteligentes y medidas.
8. ✅ **U2** UI: propiedades de componente.
9. Luego: R2 ajustes locales y enderezado, F5 pinceles, F6 grupos, V2, W2, U3, A2, M1, T1.

Lo que depende de servicios de pago, servidores o plataformas públicas queda ⛔ y no bloquea el resto.
