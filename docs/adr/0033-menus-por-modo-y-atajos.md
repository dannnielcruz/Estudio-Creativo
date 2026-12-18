# ADR 0033 — Menús por modo y atajos de teclado por modo

## Contexto

Cada modo (Foto, Vector, Video…) tenía sus funciones repartidas entre botones, paneles y atajos sueltos. Solo Foto tenía menús, escondidos junto a las opciones de la herramienta, y los atajos estaban dispersos en cada espacio sin una lista consultable.

## Decisión

- **Un modelo de menús** (`apps/desktop/src/menus/`): `modeMenus(espacio)` devuelve los menús del modo activo (acciones, atajo mostrado, deshabilitado). Lo consumen la barra visible dentro de la app (`ModeMenus`) y el menú nativo.
- **Menú nativo dinámico**: `menus/native.ts` envía el modelo a Rust (`set_mode_menus`), que reconstruye la barra entre Edición y Ventana. Al elegir un elemento, Rust emite el evento `menu` con su id y la interfaz ejecuta la acción. Los atajos se escriben en la etiqueta, **no** como aceleradores nativos, para que la tecla no se dispare dos veces (nativo + teclado de la web).
- **Una lista de atajos** (`shortcuts/defs.ts`) con modo, grupo, etiqueta y combinación (`mod` = ⌘ en Mac, Ctrl en Windows). Las entradas con `run` las atiende el despachador central según el modo activo; las demás las siguen atendiendo sus espacios y solo se listan. La pantalla `⌘/` y el test de conflictos leen la misma lista.
- **⌘F / Ctrl+F** abren el buscador igual que ⌘K (en el escritorio el navegador no usa ⌘F).
- Ctrl/⌘+K dejó de cortar clips en Video (chocaba con el buscador); cortar sigue en `S`.

## Consecuencias

- Una función nueva con atajo se añade en `defs.ts` (y, si tiene menú, en `menus/`); el test impide repetir una combinación dentro de un modo.
- Los atajos de las apps de referencia solo se listan si la función existe en la app. Los que faltan dependen de funciones aún no construidas.
