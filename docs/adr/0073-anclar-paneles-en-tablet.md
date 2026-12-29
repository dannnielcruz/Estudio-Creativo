# ADR 0073: anclar cada panel por separado en la tablet

Fecha: 2026-12-29. Amplía el ADR 0068.

## Contexto

Con los paneles fijos (ADR 0068) el lienzo quedó más chico. Jesús pidió anclar el panel izquierdo y el derecho, cada uno por separado.

## Decisión

Cada panel lleva en su cabecera un botón. **Anclado** (por defecto) queda fijo como hasta ahora. **Desanclado** sale de la
disposición y pasa a ser un cajón sobre el lienzo: se abre desde la pestaña del borde o deslizando desde él, y se cierra al
tocar fuera, al deslizarlo hacia su borde o al cambiar de modo. La elección se guarda por lado en `estudio.chrome.v1`; qué
cajón está abierto no se guarda. El control existe en la tablet con su interfaz táctil y en DeX; en Mac y Windows no.

## Consecuencias

Quien no toque nada ve lo mismo que antes. El botón de ocultar paneles sigue funcionando y manda sobre el anclaje.
