# 0069. Dibujo es un modo de trabajo

Fecha: 2026-12-28. Estado: aceptado.

## Contexto

El modo de dibujo era un estado de pantalla completa dentro de Foto: no estaba en la barra de modos y sus capas se
veían en un panel emergente.

## Decisión

- `dibujo` es un `WorkspaceId` más. Usa el mismo lienzo (`CanvasView`), las mismas capas y las mismas operaciones que
  Foto (`isRaster`, `inSpace` en `workspaces.ts`). No cambia el formato `.estudio`.
- Cada modo guarda su herramienta y su vista, así que Dibujo abre con el pincel sin cambiar la herramienta de Foto.
- El panel de capas es fijo también en la tableta y recuerda por separado si está abierto.
- «Lienzo completo» reemplaza a la pantalla completa obligatoria; en Android oculta las barras solo ahí.
- Los modos anteriores conservan su atajo ⌘⌥1…8; Dibujo usa ⌘⌥0.

## Consecuencias

- Una función de capas que se añada a Foto debe revisarse en el panel de Dibujo (`draw/DrawSide.tsx`).
- «Combinar» y «Aplanar» convierten texto y formas en píxeles y recortan lo que quede fuera del lienzo.
