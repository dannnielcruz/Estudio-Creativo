# ADR 0057: Tablet, menús en un botón, doble toque, pulsación larga y gestos en Motion y Video

## Contexto

Los bloques 1 a 3 (ADR 0054 y 0055) dejaron paneles como cajones y líneas de tiempo táctiles. Faltaba que los menús no ocuparan una barra entera, que un dedo pudiera seleccionar, editar y abrir menús, y que Motion y la vista previa de Video tuvieran gestos.

## Decisión

- **Hoja de menú** (`touch/MenuSheet.tsx`): con interfaz de tablet, un botón ☰ abre una hoja lateral con Archivo (guardar, abrir, exportar, IA, Escuela, atajos) y los menús del modo (los mismos de `menus/modes.ts`). Se ocultan la barra de menús y los botones de archivo de la barra superior.
- **Gestos de un dedo** (`touch/gestures.ts`): con «un dedo mueve la vista», un toque breve se entrega a la herramienta como un clic solo si es de selección (Mover); doble toque envía `dblclick` (editar texto, ajustar la vista); pulsación larga (500 ms) abre el menú contextual (`touch/ctxMenu.tsx`) de la selección. Los eventos sintéticos se marcan para que la navegación táctil no los procese.
- **Motion**: pellizco y dos dedos hacen zoom y desplazan el lienzo; doble toque ajusta; pulsación larga sobre una capa abre su menú.
- **Video**: la vista previa admite pellizco (zoom hasta 8×), desplazamiento y doble toque para ajustar; pulsación larga sobre un clip abre cortar, duplicar, congelar, marcador y borrar.
- **Inicio táctil**: tarjetas y miniaturas más grandes y texto «un toque».

## Consecuencias

Solo interfaz: el documento y .estudio no cambian. Probado con eventos sintéticos (`e2e/tablet-menus-gestos.spec.ts`); falta probar en un dispositivo real.
