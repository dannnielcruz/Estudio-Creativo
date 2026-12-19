# ADR 0056 — Multiventana y multipantalla

**Estado:** aceptada (2026-12-19). Bloques A y B implementados (`docs/multiventana.md`); C y D en curso.

## Contexto

Dani propone trabajar con varias pantallas: (1) el mismo proyecto en dos ventanas con modos distintos a la vez, (2) dos proyectos en ventanas distintas y poder pasar elementos de uno a otro, (3) la tablet con monitor externo como lienzo y tableta gráfica. Hoy hay **un** store de Zustand y **un** `History<StudioDocument>` por webview (`store.ts`), el autoguardado escribe en IndexedDB, y las capas de pintura viven en versiones con parches en memoria (`raster.ts`), fuera del documento.

## Decisión

### Principio: una fuente de verdad, ventanas que la reflejan

El documento es **inmutable** (cada edición crea un objeto nuevo y reutiliza por referencia lo que no cambió). Eso hace barata la diferencia entre dos estados y permite replicar por **parches**, no por copias enteras.

- **Anfitrión por proyecto.** La primera ventana que abre un proyecto es su _anfitrión_: conserva el `History` canónico, el autoguardado y la sesión de medios. Las demás ventanas del mismo proyecto son _espejos_: tienen su propio store de interfaz (modo, herramienta, vista, selección, paneles) pero el documento y el historial se sincronizan.
- **Parche = diferencia por referencia.** Tras cada `commit`/`endPreview`, la ventana que editó calcula `diff(anterior, nuevo)` a nivel de capas por id y de rebanadas de primer nivel (`ui`, `timeline`, `groups`, `assets`…), y envía solo eso con la revisión base. El anfitrión lo aplica sobre su documento actual (fusión por capa: dos ventanas editando capas distintas no se pisan; la misma capa = gana la última), lo agrega a su historial con la etiqueta original y difunde el parche canónico con número de secuencia. Los espejos aplican el flujo ordenado del anfitrión.
- **Deshacer/rehacer son globales.** Ctrl+Z en cualquier ventana pide al anfitrión mover el historial y todos reciben el estado resultante. Así el historial es uno solo y coherente.
- **Vista previa en vivo (arrastres) no se replica** hasta soltar, salvo que se pida: se envía a ~15 Hz solo la capa activa si la otra ventana la muestra. En la v1, al soltar.
- **Medios y píxeles.** Los `Asset` se envían una vez por id (direccionable por contenido). Las capas de pintura se materializan (`materializeSources`) solo para el asset tocado y al terminar el trazo. Límite conocido: lienzos enormes (> ~40 MP) tardan en el espejo; evolución futura: enviar el parche rectangular de `raster.ts` en vez del PNG completo.
- **Si cierra el anfitrión**, la ventana restante con menor ordinal se promueve: ya tiene el historial (los espejos guardan el mismo flujo ordenado) y toma el autoguardado.
- **Transporte** tras una interfaz `Channel` con dos implementaciones: eventos de Tauri entre webviews (producción) y `BroadcastChannel` (navegador y pruebas E2E con dos páginas). Mensajes: `hello`/`snapshot` (ventana nueva pide el estado), `patch`, `undo/redo/jump`, `host-gone`, y para B el arrastre entre ventanas.
- **Autoguardado y Recientes**: solo el anfitrión (evita dos escrituras a IndexedDB sobre el mismo proyecto).
- **Ventanas en Tauri 2**: comando Rust `open_window(project, workspace)` con `WebviewWindowBuilder`, etiqueta `win-N`, URL con `?win=N&ws=…`; la capability pasa a `["main", "win-*"]`. Mover la ventana a otro monitor es de la ventana nativa, no hay código propio.

### B — Dos proyectos y arrastre entre ventanas

Cada proyecto tiene su anfitrión y su canal propio (`session` = id de proyecto). Arrastrar entre ventanas **copia elementos** (capas, mesas de trabajo, clips, símbolos/componentes), no fusiona proyectos. El HTML5 drag entre webviews no es fiable, así que el arrastre es propio: la ventana origen publica `drag-start` con el paquete serializado (capas con sus assets, ids regenerados al pegar, reutilizando el mismo camino que el portapapeles de Foto) y la ventana destino, al ver el puntero (comando Rust `cursor_position` + posición de ventanas), muestra el contorno de soltar y aplica el pegado en un único `commit`. Pegado entre proyectos ya existe como copiar/pegar; el arrastre es la misma operación con otro gesto.

### C — Tablet con monitor externo (investigar antes de construir)

En Android, Tauri 2 sí admite varias ventanas en tablets grandes (Android 12L / API 32+, [guía de Tauri](https://v2.tauri.app/learn/mobile-multiwindow/)) mediante _Activity Embedding_: cada tipo de ventana extra es una `Activity` que extiende `TauriActivity`, declarada en el manifiesto con reglas de división (activas desde 840 dp, como la Tab S9 Ultra). El protocolo de este ADR sirve tal cual entre esas ventanas (mismo proceso y mismo origen), pero hace falta el trabajo nativo y probarlo en el dispositivo: queda como bloque C1. Una segunda _pantalla_ (monitor externo) no está cubierta por esa guía y exige un plugin nativo (Kotlin) que cree una `Presentation` sobre el `Display` externo con su propio WebView que carga la misma interfaz en modo _visor_. Reutiliza el protocolo de este ADR: la tablet es anfitriona y la Presentation es un espejo que recibe parches; para el modo tableta gráfica la tablet muestra una superficie de entrada (con presión, inclinación y botón del S Pen) y envía los eventos de puntero por el canal al lienzo del monitor. Latencia esperada: del orden de un par de fotogramas (unos 20–40 ms) porque el pase WebView→plugin→WebView es local al dispositivo. Lo que no se sabe sin dispositivo: si el WebView de la Presentation comparte el esquema de recursos de Tauri, y el comportamiento exacto en DeX (que trata el monitor como escritorio, no como `Display` de Presentation). Se hace primero un prototipo mínimo (monitor espejo) y se mide en la Tab S9 Ultra antes de seguir. Hasta entonces: no construir.

### D — Tablet como tableta gráfica de la Mac/PC por red local o USB

Es viable _dentro de nuestra app_ (no como controlador del sistema): la tablet envía por WebSocket sobre Wi‑Fi local los eventos del S Pen (posición, presión, inclinación) y la app de la Mac los inyecta como punteros en el lienzo. Costes y límites: latencia de Wi‑Fi de ~5–20 ms con picos impredecibles (USB-tethering baja y estabiliza), hay que emparejar dispositivos (código de un uso y cifrado, para no aceptar entrada de cualquiera en la red), y no sirve fuera de Estudio Creativo (no hay controlador de sistema como el de Wacom). Se construye después de A–C reutilizando el `Channel` con un transporte WebSocket y el mismo modo "superficie de entrada" de C. Dani respondió (2026-12-19) que quiere **todos los modos posibles y que el usuario elija**: por eso D sí entra en el plan, después de A–C, con una prueba de latencia previa y un selector de modo («monitor externo», «tableta gráfica del equipo», «espejo»).

## Consecuencias

- Una sola fuente de verdad por proyecto; la edición simultánea es en realidad _alterna_ (una persona, dos pantallas), así que la fusión por capa basta; no se implementa CRDT.
- El E2E de multiventana corre con dos páginas en un contexto de Playwright (BroadcastChannel); el transporte de Tauri se valida con prueba de humo manual en Mac/Windows (no hay GTK/ventanas reales en CI de Linux).
- `.estudio` no cambia (no se sube versión).
- Android multiventana (C1) y segunda pantalla (C2) no se pueden validar sin la tablet: se dejan preparados por el protocolo y se prueban en el dispositivo.
