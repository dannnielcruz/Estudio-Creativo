# ADR 0054 — Interfaz de tablet: cajones, barra compacta y objetivos táctiles

**Estado:** aceptada (2026-12-19). Complementa el ADR 0053.

## Contexto

La primera versión de Android era la interfaz de escritorio con gestos. Dani pidió una interfaz pensada para tocar (plan por bloques en `docs/tablet.md`).

## Decisión

- **Un solo conmutador.** `data-input="touch"` en `.app` (valor efectivo de `useTouch.isTouch`): automático en Android o con `pointer: coarse` + `hover: none`; se fuerza o apaga en Apariencia → «Interfaz de tablet» (se recuerda) y `?tablet=1` lo fuerza en pruebas. Toda la adaptación es CSS bajo ese atributo más `PanelHandles`; los espacios no se reescriben.
- **Cajones.** Cualquier `.sidepanel` dentro de `.ws-body` sale del flujo: derecha por defecto, izquierda para `.narrow`, `.vid-left` y `.motion-left`. Se abren con la pestaña del borde o deslizando desde el borde; se cierran tocando fuera, deslizando el cajón o cambiando de espacio. Las pestañas solo aparecen si el espacio tiene panel de ese lado (`:has`). El estado vive en `useTouch.drawer`.
- **Barra de herramientas** de 64 px con botones de 52 px y scroll; topbar con iconos de 48 px (sin rótulos, sin nombre de proyecto), y los modos de dedo/inclinación pasaron al topbar (el dock flotante tapaba las líneas de tiempo).
- El panel derecho colapsado del escritorio no se aplica en tablet.

- **DeX / ratón.** `layoutFor(modo, táctil, ratón)`: en Automático, un dispositivo táctil usa tablet salvo que se haya movido un ratón (`pointermove` con `pointerType: "mouse"`) y vuelve a tablet con un toque o el lápiz tras 90 s sin ratón. El S Pen nunca cuenta como ratón. Apariencia → Interfaz permite fijar Automática, Tablet o Escritorio. Los gestos de dedos y los controles de dedo/inclinación siguen activos en la interfaz de escritorio si hay pantalla táctil. La selección de texto solo se desactiva con la interfaz de tablet.

## Consecuencias

- Un panel nuevo funciona sin cambios si es `.sidepanel` dentro de `.ws-body`.
- Quedan fuera (bloques 2–4): menú contextual al tocar, asas grandes, líneas de tiempo táctiles, menús en un botón e Inicio de galería.
