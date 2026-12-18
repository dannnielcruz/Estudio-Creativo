# ADR 0023: Variables de color con modos en UI/Web

- Estado: aceptada
- Fecha: 2026-12-18

## Contexto

Los estilos de color de UI/Web valían lo mismo en todo el diseño. Para diseñar un tema claro y uno oscuro había que duplicar las pantallas.

## Decisión

- Los estilos de color pasan a ser las **variables de color** del diseño: `UiStyles.modes` (lista de modos; el primero es el predeterminado, «Claro») y `UiStyles.activeMode`. `ColorStyle.value` es el valor del primer modo y `ColorStyle.modes[modeId]` los de los demás; si un modo no redefine un estilo, hereda el valor base.
- `UiNode.mode` fija el modo de un nodo y de todo lo que contiene (un frame puede verse oscuro con el diseño en claro); se resuelve en `resolveNode` (`effectiveMode`), así que la vista, el reproductor del prototipo, la inspección CSS y la exportación PNG/SVG lo respetan sin cambios.
- Operaciones puras en `packages/document/src/ui/modes.ts`: `addMode`, `renameMode`, `removeMode` (nunca el primero; limpia valores y nodos), `setActiveMode`, `setColorInMode`, `setNodeMode` y `tokensCss` (variables CSS: `:root` + `[data-modo="…"]` por modo).
- UI: sección «Modos de color» en Recursos (fichas, renombrar, quitar, copiar variables CSS), el selector de color de un estilo edita el valor del modo activo, y los frames tienen «Modo de este frame».
- `.estudio` sube de 19 a 20; todo opcional (archivos viejos se normalizan con un solo modo).

## Consecuencias

- Solo variables de color por ahora: sin variables numéricas (espaciado, radio) ni de texto/booleanas.
- Los estilos de la paleta de Marca (`source`) solo se editan a mano en los modos distintos del primero; el primero sigue sincronizado con Marca.
- Sin conexión con el modo claro/oscuro del sistema en el prototipo.
