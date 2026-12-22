# ADR 0055 — Tablet: acciones de selección y líneas de tiempo táctiles

**Estado:** aceptada (2026-12-19). Bloques 2 y 3 del plan de `docs/tablet.md`; sigue al ADR 0054.

## Decisión

- **Barra de acciones** (`touch/ContextBar.tsx`): con interfaz de tablet y algo seleccionado en Foto (capa activa), Vector o UI/Web, aparece una barra flotante con Duplicar, Agrupar y Borrar (las mismas acciones que los atajos). Sin selección no se muestra.
- **Asas grandes**: `.hnd`, `.hdot`, `.ft-handle`, `.mo-handle` y los `rect/circle[data-handle]` se escalan 2,4× desde su centro con CSS; el área de toque crece con ellos. No cambia la geometría de la edición.
- **Líneas de tiempo** (`touch/timelineTouch.ts`): `useTimelineTouch` sobre `.tl-scroll` (Video) y `.mt-scroll` (Motion), con `touch-action: none`: un dedo sobre zona vacía desplaza en ambos ejes; dos dedos hacen zoom horizontal anclado al punto medio (`pinchStep`, puro). Clips, asas, fotogramas, regla y botones siguen recibiendo el puntero. Las asas de clips pasan a 26 px, los fotogramas se escalan 1,9× y la regla mide 36 px.
- Revelado usa `useTouchNav` (pellizco y desplazamiento del lienzo) como Foto, Vector y UI.

## Consecuencias

- Sin doble toque ni pulsación larga todavía (Chrome no siempre emite `dblclick` en táctil con `touch-action: none`).
- Motion y Video no tienen gestos en el lienzo/vista previa.
