# Estudio Creativo

Estudio todo en uno (foto, vector, revelado, video, motion, UI/Web y marca) para Mac y Windows.
Un solo proyecto compartido por todos los espacios; cambias de espacio con un clic y sin cerrar nada.

## Estado: Fase 1
- Inicio amigable: tipo de creación, tamaños predefinidos (redes, web, app, impresión, video), proyectos recientes (se guardan solos).
- Selector de espacios en la barra superior (color y distribución propios; el estado de cada espacio se conserva).
- **Foto** (funcional): mover, selección rectangular, pincel, borrador, texto, formas, recorte, zoom y mano; capas con opacidad, modos de mezcla, visibilidad, bloqueo, reordenar (arrastrar); propiedades; historial con deshacer/rehacer; importar imágenes (también arrastrando).
- **Marca y paletas** (funcional): armonías de color a partir de un color base.
- Vector, Revelado, Video, Motion y UI/Web: vistas previas que ya muestran el mismo documento.
- Guardar/abrir `.estudio` (JSON con imágenes embebidas) y exportar PNG/JPG. Tema claro/oscuro.

## Cómo ejecutar
Requisitos: Node 22+, pnpm 10+. Para la app de escritorio: Rust estable y los [requisitos de Tauri](https://tauri.app/start/prerequisites/).

```bash
pnpm install
pnpm dev            # versión web en http://127.0.0.1:1420
pnpm test           # pruebas del modelo de documento
pnpm build          # build web (apps/desktop/dist)
pnpm tauri:dev      # app de escritorio en desarrollo
pnpm tauri:build    # instalador del sistema actual (.dmg / .msi / .exe)
```
Instaladores para Mac y Windows: workflow **Instaladores de escritorio** (Actions → Run workflow, o al subir una etiqueta `v*`).

## Atajos (Foto)
V mover · M selección · B pincel · E borrador · T texto · U formas · C recortar · Z zoom · H mano · [ ] tamaño de pincel · X intercambiar colores · Ctrl/⌘+Z/⇧Z deshacer/rehacer · Ctrl/⌘+S guardar · Ctrl/⌘+O abrir · Ctrl/⌘+J duplicar capa · Supr borrar · Espacio = mano temporal.

## Estructura
- `packages/document`: modelo de documento puro (capas, assets, mesas, línea de tiempo), historial, serialización `.estudio`, presets. Probado con Vitest.
- `apps/desktop`: React + Vite (Canvas 2D) + Tauri 2. `src/workspaces` cada espacio; `src/store.ts` estado único compartido.

## Pendiente / siguientes fases
Vector real (pluma, SVG), revelado no destructivo, video y motion con línea de tiempo, UI/Web con auto-layout, conexiones a Drive/iCloud/OneDrive/Dropbox, máscaras y ajustes en Foto, selecciones libres.
Nota: la compilación de Tauri (Rust) no se pudo verificar en el entorno de desarrollo Linux por falta de librerías GTK; debe validarse con el workflow en Mac/Windows.
