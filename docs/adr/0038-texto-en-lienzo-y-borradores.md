# ADR 0038 — Texto escrito en el lienzo, cuadro de texto, fuentes del equipo y borradores

**Estado:** aceptada (2026-12-19) · `.estudio` v29

## Contexto

Dani probó la beta y pidió: escribir el texto directamente en el lienzo (hasta ahora solo en la caja del panel derecho), poder crear un cuadro de texto arrastrando y redimensionarlo después, cambiar la tipografía de un texto ya puesto, ver todas las fuentes del equipo (había 5), transformación libre también en texto, imán al borde del lienzo, opacidad de capa más a mano, borrador mágico (y de fondo), y que los menús laterales y la barra de Transformación libre se adapten a pantallas chicas. ⌘Z no actuaba dentro de la transformación libre.

## Decisión

- **Texto en el lienzo (Foto y Vector).** Con la herramienta Texto: clic en vacío = **texto libre** (sin cuadro); arrastrar = **texto en cuadro** (`TextLayer.boxWidth`, las líneas se ajustan al ancho). Clic sobre un texto existente, doble clic con Mover, o el botón del panel lo editan. La edición es un `<textarea>` transparente colocado sobre el lienzo (`TextEditor.tsx`) con la misma fuente, interlineado y giro; mientras se escribe la capa no se dibuja en el lienzo (`RenderOptions.hideLayerId`) para que no haya doble texto. Un solo paso de historial («Texto» / «Editar texto»); un texto que queda vacío se elimina. Esc o ⌘↵ terminan.
- **Cuadro redimensionable:** el marco del texto activo tiene tiradores izquierdo y derecho que cambian `boxWidth` manteniendo fijo el borde opuesto (también con la capa girada). El panel de texto tiene el botón Libre/Cuadro y el ancho numérico.
- **Formato:** `.estudio` v29 (campo opcional `boxWidth`; versiones anteriores lo ignorarían y mostrarían el texto sin ajuste de línea). SVG y render ajustan líneas con `wrapTextLines` / `wrapText`.
- **Tipografías:** `fonts.ts` detecta las instaladas probando ~150 familias comunes de macOS/Windows con medidas de lienzo (funciona igual en Tauri y navegador) y, donde existe `queryLocalFonts` (Chromium), el botón «Todas» lee la lista completa. `FontSelect` se usa en la barra de opciones y en el panel de texto, que ahora cambia la tipografía de un texto ya creado (la barra también actúa sobre el texto activo).
- **Transformación libre en texto (Foto):** escala el tamaño de letra (y `letterSpacing`, y `boxWidth` si hay cuadro) y gira; un solo paso de historial. El texto sobre trazado no se transforma aquí.
- **⌘Z / ⇧⌘Z dentro de la transformación libre** deshacen/rehacen sus pasos (cada arrastre o edición de campo), también desde la barra superior y el menú nativo; sin pasos vuelve a la caja de partida.
- **Imán al borde y centro del lienzo (Foto) / mesas (Vector):** 8 px de pantalla; se suelta tirando más. Se desactiva en Editar › «Desactivar imán al borde del lienzo» o `⌘⇧;` (`store.snapEdges`, sesión). El imán a reglas y cuadrícula sigue igual.
- **Opacidad:** deslizador «Opacidad de la capa» en la barra de Mover, cifras 1–9 y 0 (Foto), y en Vector aparece para cualquier objeto seleccionado (antes solo trazados).
- **Borrador mágico** (clic: borra el color parecido, contiguo o en toda la capa; respeta la selección) y **borrador de fondo** (trazo que quita el color bajo el centro del pincel; dureza y tolerancia). `Mayús+E` alterna los tres borradores. Funciones puras en `document/photo.ts` (`similarMask`, `eraseMask`, `eraseBackgroundDisc`).
- **Menús adaptables:** la barra de herramientas de cada espacio se desplaza y se compacta en alturas pequeñas; la barra de Transformación libre pasa a varias filas.

## Consecuencias

- No hay texto en cuadro en Motion/UI (UI ya tiene su propio texto con ancho).
- Sin Rust nuevo: no hace falta validar en CI de escritorio.
- Pendiente: viñetas, estilos de párrafo/carácter, deformar texto, kerning por pares.
