# ADR 0097 — Exportar a PSD

## Decisión

Se escribe con `ag-psd` (ya se usaba para importar), en `apps/desktop/src/psdExport.ts`.

- Se conserva: capas, nombres, posición, opacidad, modos de fusión, visibilidad, recorte, bloqueo de transparencia,
  máscaras, grupos, fondo, resolución y texto sencillo (editable, con su vista previa en píxeles).
- Pasa a imagen, y el diálogo lo lista antes de exportar: formas y trazados, texto con ajustes avanzados, estilos y
  superposiciones de capa, ajustes de revelado y repetidor.
- Las capas de ajuste no tienen equivalente fiel: se añade encima una imagen con lo que se ve hasta ellas ya ajustado;
  las capas originales quedan debajo.
- Tope de 360 millones de píxeles de capas a la vez, pensado para equipos de 8 GB y la tablet.

## Límites

No se ha abierto en Photoshop real. El nombre PostScript de la tipografía es aproximado: Photoshop puede pedir
sustituirla al editar el texto.
