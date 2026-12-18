# ADR 0036 — Foto: transformación libre (⌘T)

**Estado:** aceptada (2026-12-18)

## Contexto

Photoshop, Affinity, GIMP, Krita y Procreate permiten escalar, estirar y girar una capa con tiradores en el lienzo. Estudio solo tenía un diálogo con escala uniforme y ángulo, así que no se podía estirar una imagen (petición de Dani usando la beta).

## Decisión

- **Imagen › Transformación libre** (Ctrl/⌘ T). Se dibujan 8 tiradores, el cuerpo (mover) y cuatro zonas de giro fuera de las esquinas.
- **Mayús mantiene la proporción** (por defecto se estira libremente); la casilla «Proporción» de la barra fija ese comportamiento y Mayús lo invierte. **Alt** transforma desde el centro. Mayús al girar ajusta a pasos de 15°. Al cruzar el ancla con un tirador la caja se invierte, con un tamaño mínimo de 1 px.
- Enter o «Aplicar» remuestrea los píxeles al nuevo tamaño (un solo paso de historial, «Transformación libre»); Esc o «Cancelar» restaura. Cambiar de capa, espacio o documento cancela.
- Durante el arrastre solo se cambian caja y giro (vista previa sin historial, reutiliza `rotation` de ADR 0014); los objetos inteligentes solo cambian la caja.
- **Imagen › Transformar capa (números)…** ahora tiene Ancho % y Alto % por separado y «Mantener proporción».
- ⌘T pasa de «Transformar capa» (diálogo) a la transformación libre; el diálogo queda en el menú Imagen sin atajo.

## Consecuencias

- No cambia el formato `.estudio` (usa `width`, `height`, `rotation` ya existentes).
- Pendientes: sesgar, distorsionar y perspectiva con tiradores (matriz F3), y transformar varias capas a la vez (F6).
