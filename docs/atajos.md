# Atajos de teclado y menús por modo

- **Ver todos**: `⌘/` (Mac) o `Ctrl+/` (Windows), o el botón **Atajos** de la barra de menús, o Ayuda → Atajos de teclado. Se abre en el modo actual y se puede buscar.
- **Buscar una función**: `⌘K` o `⌘F` (`Ctrl+K` / `Ctrl+F`).
- **Cambiar de modo**: `⌘⌥1` … `⌘⌥8` (Foto, Vector, Revelado, Video, Motion, UI/Web, Contenido, Marca).
- **Menús**: cada modo muestra su barra de menús bajo la barra superior y los mismos menús aparecen en la barra de menús de macOS (o en la ventana, en Windows), cambiando al cambiar de modo.

## Órdenes universales (ADR 0069)

Valen en Foto, Vector y UI / Web; copiar, cortar, pegar, duplicar y deseleccionar también en Video (clips) y Motion (fotogramas clave o capas animadas). `⌘` es `Ctrl` en Windows y en teclados de tablet.

| Acción                             | Teclas                                                            |
| ---------------------------------- | ----------------------------------------------------------------- |
| Elegir varias en el lienzo         | `Mayús` + clic (o `⌘` + `Mayús` + clic); arrastrar desde un hueco |
| Seleccionar todo / todas las capas | `⌘A` / `⌘⌥A`                                                      |
| Deseleccionar                      | `⇧⌘A` (`⌘D` en Foto y Vector)                                     |
| Copiar, cortar, pegar              | `⌘C`, `⌘X`, `⌘V`                                                  |
| Duplicar                           | `⌘J` (también `⌘D` en UI)                                         |
| Borrar                             | `Supr` o `⌫`                                                      |
| Agrupar / desagrupar               | `⌘G` / `⇧⌘G`                                                      |
| Subir, bajar, al frente, al fondo  | `⌘]`, `⌘[`, `⇧⌘]`, `⇧⌘[`                                          |
| Mover 1 px / 10 px                 | flechas / `Mayús` + flechas                                       |
| Bloquear / ocultar                 | `⇧⌘L` / `⇧⌘H`                                                     |
| Opacidad                           | `1`…`9`, `0`                                                      |

## Añadidos con el texto en el lienzo (ADR 0038)

- **Texto**: `T`, clic = texto libre, arrastrar = cuadro; `Esc` o `⌘↵` terminan; doble clic sobre un texto (con Mover) lo edita y elige la herramienta Texto; al terminar vuelve Mover.
- **Opacidad de la capa** (Foto, con Mover): `1`…`9` = 10–90 %, `0` = 100 %.
- **Borradores**: `E` borrador, `Mayús+E` alterna borrador → borrador de fondo → borrador mágico.
- **Imán al borde del lienzo**: `⌘⇧;` (Foto y Vector).
- **Transformación libre**: `⌘Z` / `⇧⌘Z` deshacen y rehacen sus pasos mientras está abierta.

## Con el foco en un control

Solo los campos donde se escribe se quedan con todo el teclado. Con el foco en un deslizador, una casilla o una lista, los atajos siguen funcionando; y al tocar el lienzo se suelta el campo usado antes (`typing` y `releaseFieldFocus` en `shortcuts/keys.ts`). En Android no hay menú nativo, así que Ctrl+N, O y S los atiende la propia app.

## Cómo añadir un atajo

1. Añade una fila en `apps/desktop/src/shortcuts/defs.ts` (`ws`, `group`, `label`, `keys`). Con `run` la atiende el despachador central; sin `run` la atiende el propio espacio y solo se lista.
2. Si es una acción de menú, añádela en `apps/desktop/src/menus/` con `keys` (solo informativo).
3. `pnpm test` falla si una combinación se repite dentro de un modo o choca con una global.

## Valores numéricos

- Arrastra el nombre o icono de un valor hacia los lados para cambiarlo. Con Mayús va 10 veces más rápido y con Alt, 10 veces más fino.
- En la tablet se arrastra igual con el dedo o el S Pen. En las barras que se desplazan de lado, mantén un momento antes de arrastrar.
- Cada arrastre, y cada vez que escribes un valor, es un solo paso de deshacer. Esc devuelve el valor anterior.
