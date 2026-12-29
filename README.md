# Estudio Creativo

Estudio todo en uno (foto, vector, revelado, video, motion, UI/Web y marca) para Mac y Windows.
Un solo proyecto compartido por todos los espacios (nueve); cambias de espacio con un clic y sin cerrar nada.

## Estado (2026-12-19)
- Inicio amigable: tipo de creación, tamaños predefinidos (redes, web, app, impresión, video), proyectos recientes (se guardan solos).
- Selector de espacios en la barra superior (color y distribución propios; el estado de cada espacio se conserva).
- **Foto** (funcional): **objetos inteligentes** (incrustados), **perfiles ICC CMYK** (cargas el de tu imprenta), **exportar TIFF y PDF CMYK / PDF/X-4** y **prueba de color CMYK** (vista aproximada) con lectura CMYK bajo el cursor, **giro no destructivo** de capas, **capas de ajuste** no destructivas (Capa → Nueva capa de ajuste; mismos controles que Revelado, con máscara), **reglas, guías y cuadrícula** con imán (menú Editar), **copiar, cortar y pegar** la selección como capa nueva (Ctrl+C/X/V, menú Editar), mover, **selecciones** (rectángulo, elipse, lazo y varita mágica; Mayús suma, Alt resta, Mayús+Alt interseca; menú Seleccionar: invertir, ampliar, contraer y suavizar bordes; las respetan pincel, borrador, bote, degradado y Supr), pincel, borrador, degradado, bote de pintura, **retoque** (sello de clonar, dedo, esquivar/quemar), cuentagotas, texto (interlineado, espaciado, subrayado y giro libre), formas, recorte, zoom y mano; menú **Capa** (**máscaras de capa**: mostrar/ocultar todo, desde la selección, pintar con pincel y degradado, activar, invertir, aplicar y eliminar; **recortar a la capa inferior**), **Filtro** (desenfoque gaussiano y de movimiento, enfocar, ruido, pixelar, invertir, blanco y negro, posterizar, umbral; con vista previa y dentro de la selección), **Vectorizar capa** (trazado local por colores a curvas Bézier, sin internet; deja las capas de color agrupadas para editarlas en Vector), **Estilos de capa** (sombra, brillo exterior y trazo interior o exterior, no destructivos, en el panel derecho), **Rasterizar capa** (texto, formas y trazados a píxeles), menú **Imagen** (voltear y girar capa, transformar con escala y ángulo, tamaño de imagen y de lienzo con anclaje, **escalar imagen ×2/×4** con remuestreo de alta calidad y un toque de enfoque); capas con opacidad, modos de mezcla, visibilidad, bloqueo, reordenar (arrastrar); propiedades; historial con deshacer/rehacer; importar imágenes (también arrastrando).
- **Foto**: **sesgar y perspectiva**, **licuar** (empujar, hinchar, pellizcar, remolino), **seleccionar sujeto** (local, sin IA, mejor con fondos lisos) y **refinar borde** (desplazar, suavizar, pluma, contraste).
- **Marca y paletas** (funcional): armonías de color a partir de un color base.
- **Vector** (funcional): **máscara de recorte y estilos de capa** (sombra, brillo, trazo) por objeto, pluma Bézier, selección directa de nodos (mover, manijas, agregar/quitar, suave/esquina), formas (rectángulo con esquinas, elipse, polígono, estrella, línea), relleno y borde con grosor, guiones, remates, uniones y degradados (lineal/radial), operaciones booleanas con curvas reales (unir, restar, intersecar, excluir; el resultado se reajusta a pocas cúbicas Bézier editables), agrupar, alinear/distribuir, **texto** (herramienta T, con la misma tipografía que Foto), **giro libre** con el asa sobre la selección (Mayús = saltos de 15°) o por ángulo, mesas de trabajo múltiples, importar y exportar SVG.
- **Revelado** (funcional, no destructivo con WebGL): exposición, contraste, luces altas, sombras, blancos, negros, temperatura, matiz, intensidad, saturación, claridad, nitidez, viñeta, curvas (RGB y por canal), mezclador de color por 8 tonos, histograma, antes/después (dividido o tecla `\`), preajustes (de fábrica y propios), copiar/pegar/sincronizar ajustes. El resultado se ve también en Foto y al exportar.
- **Motion** (funcional): composiciones (fps y duración), línea de tiempo con fotogramas clave (posición, escala, rotación, opacidad, ancla, color, escritura y recorrido), suavizados con editor Bézier y vista de curvas, papel cebolla, emparentado de capas, movimiento sobre trazados vectoriales, animaciones prediseñadas (aparecer, deslizar, pop, rebote, máquina de escribir…), reproducción y exportación a MP4, WebM, GIF, PNG animado y Lottie. Anima las mismas capas de Foto y Vector. Atajos: Espacio reproducir, ←/→ fotograma, Inicio/Fin, Supr borra fotogramas.
- **Contenido** (funcional): publicaciones para redes con galería de plantillas por plataforma (15 formatos), zonas seguras, un diseño en todos los tamaños, carruseles y exportación por lotes en `.zip`; íconos con cuadrículas, vista de píxeles y conjuntos para iOS, Android, macOS (`.icns`), Windows (`.ico`), web y hoja SVG. Ver [docs/contenido.md](docs/contenido.md).
- **Kit de marca** (en Marca): colores con rol, tipografías y logotipos, reutilizados por Contenido, Foto y Vector.
- Video y UI/Web: vistas previas que ya muestran el mismo documento.
- **Importar PSD** (Abrir o arrastrar): cada capa de píxeles de Photoshop queda como capa editable, con grupos, opacidad, modo de mezcla, visibilidad, recorte y texto básico (fuente, tamaño, color y alineación). Los ajustes y efectos de Photoshop no se importan y se avisa.
- **PDF vectorial** (Vector → Exportar PDF): trazados y formas como curvas reales con degradados, bordes y opacidad; texto y fotos van como imagen con transparencia ([ADR 0042](docs/adr/0042-interoperabilidad-psd-pdf-webp.md)).
- **Atajos de herramienta personalizables** (Ctrl/⌘ + / → «Personalizar teclas de herramientas» en Foto, Vector y UI).
- **Exportar para web** (Exportar → «Para web…»): WebP, JPG o PNG con calidad y escala; en UI/Web exporta la pantalla seleccionada. Donde el sistema no codifica WebP (WKWebView) usa un codificador WebAssembly.
- Guardar/abrir `.estudio` (paquete zip versionado: imágenes y medios como archivos, validado al abrir; ver [Formato `.estudio`](docs/formato-estudio.md)) y exportar PNG/JPG. Tema claro/oscuro.

## Video (funcional)
- **Medios**: importa video, audio e imágenes (botón o arrastrando); miniaturas, duración y ondas de audio. Al guardar, los medios viajan **dentro** del `.estudio` (hasta 1 GB en total; si no caben, se avisa). Dentro de la sesión viven en IndexedDB. Si un medio falta (paquete guardado sin él o archivo movido), aparece “Reconectar en lote”: eliges los archivos o su carpeta y se emparejan por nombre y tamaño.
- **Congelar fotograma** (F, crea una imagen fija en el cabezal), **insertar con ondulación** (Alt al soltar un medio en la línea de tiempo, o el botón del panel de medios) y exportar **solo audio** (WAV) o con **tasa de video** fija.
- **Video**: **invertir clip** (R), **remapeo de tiempo con curva** (rampas lento/rápido que no cambian la duración) y **envolvente de volumen** animada con fotogramas clave (ADR 0046).
- **Atajos propios para cualquier comando** (Ctrl/⌘ + / › «Atajos propios para cualquier comando»), **PDF vectorial con texto real** (tipografía TrueType incrustada, texto seleccionable) y **selección de sujeto con tu IA** (con respaldo local).
- **Línea de tiempo** multipista (V1, V2… y A1, A2…): arrastrar clips entre pistas, recortar bordes, cuchilla/cortar (S), borrar y borrar cerrando el hueco, duplicar, imán a bordes y cabezal, zoom (Ctrl/⌘+rueda), pistas ocultas/silenciadas/bloqueadas.
- **Reproductor**: Espacio, J K L (1×/2×/4×, también hacia atrás), flechas por fotograma, timecode.
- **Clip**: opacidad, escala, posición y rotación (con cronómetro y fotogramas clave, el mismo motor de Motion), fundidos de entrada/salida (video y audio), volumen hasta 200 %, **color** con los ajustes de Revelado, **títulos** (plantillas), **transiciones** (disolvencia cruzada con cruce de audio, barrido, deslizar).
- **Exportar** MP4 (H.264 + AAC/Opus) con WebCodecs; si el sistema no codifica H.264 cae a WebM. Sin dependencias nativas, igual en Mac y Windows.

## Imagen con IA
- Botón **IA** (o Ctrl/⌘+Shift+I) en cualquier espacio: **crear**, **rellenar** una selección, **expandir** el lienzo, **quitar fondo** y **variaciones**; el resultado entra como capa y se deshace. Usas tu propia llave (OpenAI recomendado, Stability AI alternativa) guardada en el llavero del sistema: [docs/ia-imagenes.md](docs/ia-imagenes.md).
- **Buscador inteligente** (Ctrl/⌘+K o el botón «Buscar»): encuentra herramientas, filtros, ajustes, tamaños y capas aunque lo escribas con otras palabras, errores o nombres de otras apps («quitar fondo», «liquify», «premiere»), sin internet: [docs/buscador.md](docs/buscador.md).

## Tablet Android con S Pen
- Mismo proyecto y espacios en la Galaxy Tab S9 Ultra: presión, inclinación y botón lateral del S Pen, rechazo de palma, gestos de dos dedos (mover, zoom, deshacer) y controles táctiles. Compilación y límites en [docs/android.md](docs/android.md) (ADR 0053).

## App de escritorio
- **Nube por carpeta**: abre y guarda `.estudio` en iCloud Drive, OneDrive, Dropbox y Google Drive (carpetas sincronizadas detectadas en Mac y Windows), con guardado atómico y aviso de conflicto si el archivo cambió en el disco ([docs/nube-por-carpeta.md](docs/nube-por-carpeta.md)).
- **Nube con cuentas (OAuth)**: conecta Google Drive, OneDrive y Dropbox desde el navegador del sistema (PKCE, tokens en el llavero, toda la red por Rust, CSP intacta) para abrir, guardar e importar; iCloud se queda con su carpeta. Cada servicio solo muestra su botón si su app está registrada; lista exacta de registros en [docs/nube-cuentas.md](docs/nube-cuentas.md).
- **Tipografías del sistema**: en la app de escritorio la lista de fuentes la lee Rust de las carpetas del sistema (Mac y Windows), porque WKWebView y WebView2 no tienen `queryLocalFonts`.
- **Seguro**: CSP estricta y archivos solo por selección del usuario ([docs/desktop/seguridad.md](docs/desktop/seguridad.md)).
- Doble clic en `.estudio` (Mac y Windows), **instancia única** y **menú nativo** (Archivo, Edición, Ventana, Ayuda).
- **Firma, notarización y actualizaciones**: pipeline listo en `release.yml`; qué cuentas y secretos crear: [docs/desktop/firma-y-actualizaciones.md](docs/desktop/firma-y-actualizaciones.md). Qué se ve sin firma: [docs/desktop/instalar-sin-firma.md](docs/desktop/instalar-sin-firma.md).
- CI: `CI` (web + Rust), `Instaladores de escritorio` (compila e **instala en limpio** en Mac/Windows y prueba arranque con archivo e instancia única), `Publicar versión` (etiqueta `vX.Y.Z`).

## Cómo ejecutar
Requisitos: Node 22+, pnpm 10+. Para la app de escritorio: Rust estable y los [requisitos de Tauri](https://tauri.app/start/prerequisites/).

```bash
pnpm install
pnpm dev            # versión web en http://127.0.0.1:1420
pnpm test           # pruebas del modelo de documento
pnpm e2e            # E2E con Playwright (levanta `pnpm dev` solo; primera vez: pnpm exec playwright install chromium)
pnpm lint           # ESLint · pnpm format:check / pnpm format → Prettier
pnpm build          # build web (apps/desktop/dist)
pnpm tauri:dev      # app de escritorio en desarrollo
pnpm tauri:build    # instalador del sistema actual (.dmg / .exe)
```
Instaladores para Mac y Windows: workflow **Instaladores de escritorio** (Actions → Run workflow, o al subir una etiqueta `v*`).

**Claude sin tu equipo:** `tools/mcp` es un servidor MCP local para que Claude cree y edite `.estudio`
(solo desarrollo, no va en la app). Ver [docs/mcp.md](docs/mcp.md).

## Atajos (Vector)
V selección · A selección directa · P pluma · U formas · T texto · O mesas · Ctrl/⌘+G agrupar (⇧ desagrupar) · Ctrl/⌘+J duplicar · flechas mover · Supr borrar.

## Atajos (Foto)
V mover · M selección · L lazo · W varita · B pincel · E borrador · G degradado · K bote · S sello de clonar (Alt+clic = origen) · R dedo · O esquivar/quemar · I cuentagotas (Alt+clic = color de fondo) · T texto · U formas · C recortar · Z zoom · H mano · [ ] tamaño de pincel · X intercambiar colores · Ctrl/⌘+Z/⇧Z deshacer/rehacer · Ctrl/⌘+S guardar · Ctrl/⌘+O abrir · Ctrl/⌘+J duplicar capa · Supr borrar · Espacio = mano temporal.

## Estructura
- `packages/document`: modelo de documento puro (capas, assets, mesas, línea de tiempo común `timeline` con reloj, medios, pistas y composiciones, slice de UI), historial único, paquete `.estudio` (versión actual en `FILE_VERSION`, hoy v35; ver [Formato `.estudio`](docs/formato-estudio.md)) en `project/` (escritura, lectura, validación estricta, migración desde JSON v1–v3, reconexión de medios), registro de espacios (`spaces.ts`). Probado con Vitest.
- `apps/desktop`: React + Vite (Canvas 2D) + Tauri 2. `src/workspaces` cada espacio; `src/store.ts` estado único compartido.

## Arquitectura y decisiones
- [ADR 0001 — Integración de espacios al documento compartido](docs/adr/0001-integracion-de-espacios.md): qué vive en el documento y qué en los stores, historial único, reglas para un espacio nuevo y flujo de ramas.
- [ADR 0002 — Exportación de video con mediabunny](docs/adr/0002-exportacion-de-video-con-mediabunny.md).
- [ADR 0004 — Capas de pintura como versiones con parches](docs/adr/0004-versiones-de-pintura-con-parches.md).
- [ADR 0006 — Imágenes con IA: proveedor intercambiable, llave propia en el llavero](docs/adr/0006-imagenes-con-ia-proveedor-propio.md).
- [ADR 0007 — Contenido (redes e íconos) y kit de marca](docs/adr/0007-contenido-y-kit-de-marca.md): dónde vive cada función y por qué no hay un formato de dibujo nuevo.
- [ADR 0051 — Documento multipágina, UI/Web responsivo, Smart Animate y bibliotecas compartidas](docs/adr/0051-documento-multipagina-ui-web-responsivo-smart-animate-bibliotecas.md).
- [ADR 0005 — Sistema de diseño «Tinta y luz»](docs/adr/0005-sistema-de-diseno-tinta-y-luz.md) y su guía en [docs/diseno/tinta-y-luz.md](docs/diseno/tinta-y-luz.md) (tokens, movimiento, atajos, contraste AA en [docs/diseno/contraste.md](docs/diseno/contraste.md)).
- Íconos: un solo sistema en `apps/desktop/src/components/Icon.tsx`; los espacios no definen los suyos.

## Pendiente / siguientes fases
La matriz de funciones frente al mercado, con lo hecho y lo que falta por prioridad, está en [docs/paridad.md](docs/paridad.md) (huecos anteriores en [docs/brechas.md](docs/brechas.md)).
Nota: la compilación de Tauri se valida en Linux (cargo test/clippy en CI) y en Mac/Windows con el workflow de instaladores.

## UI / Web (funcional)
Espacio tipo Figma sobre el mismo documento (`doc.ui`, modelo en `packages/document/src/ui`).
- **Frames y dispositivos** (iPhone, Android, iPad, escritorio…), páginas, capas en árbol, mover/redimensionar, texto, formas, imágenes.
- **Auto layout** (dirección, espacio, relleno, alineación, ajustar/llenar/fijo, ajuste de línea con espacio entre líneas), **restricciones** y **cuadrículas** de diseño.
- **Componentes, instancias con sobrescrituras y variantes**; desvincular.
- **Estilos** de color, texto y efecto; **paleta de Marca** vinculada (al cambiarla se actualiza todo el diseño).
- **Prototipo**: conexiones arrastrando, transiciones, reproductor con vista previa.
- **Inspección**: medidas, CSS por elemento y código HTML/CSS del frame. **Medidas con Alt**: al mantener Alt sobre otro objeto se muestran las distancias con el seleccionado. **Exportar** frames a PNG (1x–3x), JPG y SVG.
- Atajos: V/F/R/O/T/H herramientas · Ctrl/⌘+G agrupar · Mayús+A auto layout · Ctrl/⌘+Alt+K componente · Ctrl/⌘+D duplicar · Ctrl/⌘+0 ajustar.
Límites: sin rotación libre, sombras internas solo en CSS.

## Calidad y pruebas (Fase 3)
- **Regla de equipo:** ningún PR se fusiona sin CI verde (lint, formato, typecheck, pruebas, build y E2E) y sin una prueba E2E del flujo que toca.
- E2E (`e2e/*.spec.ts`, Playwright contra `pnpm dev`): crear proyecto, cambiar de espacio sin perder estado, deshacer/rehacer entre espacios, guardar y reabrir (autoguardado y archivo `.estudio`), nube por carpeta con conflictos (`e2e/nube.spec.ts`, simula el backend de Rust) y por cuentas (`e2e/nube-cuentas.spec.ts`), exportar PNG/JPG, abrir un archivo v1, Video+Motion y el formato de proyecto (`e2e/proyecto.spec.ts`: paquete zip, reabrir en equipo limpio, JSON heredado, versión más nueva en solo lectura, archivos dañados, reconexión de medios en lote). Para una prueba nueva usa `e2e/helpers.ts` y `window.__studio` (solo en DEV).
- En local sin descargar navegadores: `PW_CHROMIUM=/ruta/a/chrome pnpm e2e`.
- Lint con ESLint aislado en `tools/lint` (typescript-eslint aún no soporta TS 7). Prettier solo cubre carpetas ya formateadas (ver `.prettierignore`); el código de `apps/` y `packages/` se formatea por carpetas en PRs aparte para no chocar con ramas abiertas.
- **Rendimiento:** `pnpm perf` corre la prueba de estrés (foto 6000×4000, 20 capas, 100 trazos); números antes/después y presupuestos en [docs/rendimiento.md](docs/rendimiento.md). Ejecútala al tocar pincel, render o guardado.
- **Autoguardado:** espera 3 s sin cambios (máx. 15 s), no guarda a mitad de un trazo y, si falla, la barra superior lo muestra con un botón Reintentar.

## Diseño «Tinta y luz» (Fase 6)
- Identidad visual propia: chrome neutro cálido translúcido en islas flotantes (12px), obra saturada, degradado violeta→rosa solo en marca y acción primaria, acentos por espacio desaturados. Guía completa: [docs/diseno/tinta-y-luz.md](docs/diseno/tinta-y-luz.md).
- Atajos del chrome: **Ctrl/⌘+.** panel derecho, **Ctrl/⌘+\\** modo enfoque (Esc sale).
- Verificación: `node tools/design/contrast.mjs` (AA), `pnpm e2e` (incluye `e2e/estados.spec.ts`: `:active`, áreas ≥ 28px y texto ≥ 12px en todos los espacios), capturas y videos con `tools/design/capturas.mjs` y `tools/design/videos.mjs`.
