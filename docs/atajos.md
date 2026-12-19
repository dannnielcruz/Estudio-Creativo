# Atajos de teclado y menús por modo

- **Ver todos**: `⌘/` (Mac) o `Ctrl+/` (Windows), o el botón **Atajos** de la barra de menús, o Ayuda → Atajos de teclado. Se abre en el modo actual y se puede buscar.
- **Buscar una función**: `⌘K` o `⌘F` (`Ctrl+K` / `Ctrl+F`).
- **Cambiar de modo**: `⌘⌥1` … `⌘⌥8` (Foto, Vector, Revelado, Video, Motion, UI/Web, Contenido, Marca).
- **Menús**: cada modo muestra su barra de menús bajo la barra superior y los mismos menús aparecen en la barra de menús de macOS (o en la ventana, en Windows), cambiando al cambiar de modo.

## Añadidos con el texto en el lienzo (ADR 0038)

- **Texto**: `T`, clic = texto libre, arrastrar = cuadro; `Esc` o `⌘↵` terminan; doble clic con Mover edita.
- **Opacidad de la capa** (Foto, con Mover): `1`…`9` = 10–90 %, `0` = 100 %.
- **Borradores**: `E` borrador, `Mayús+E` alterna borrador → borrador de fondo → borrador mágico.
- **Imán al borde del lienzo**: `⌘⇧;` (Foto y Vector).
- **Transformación libre**: `⌘Z` / `⇧⌘Z` deshacen y rehacen sus pasos mientras está abierta.

## Cómo añadir un atajo

1. Añade una fila en `apps/desktop/src/shortcuts/defs.ts` (`ws`, `group`, `label`, `keys`). Con `run` la atiende el despachador central; sin `run` la atiende el propio espacio y solo se lista.
2. Si es una acción de menú, añádela en `apps/desktop/src/menus/` con `keys` (solo informativo).
3. `pnpm test` falla si una combinación se repite dentro de un modo o choca con una global.
