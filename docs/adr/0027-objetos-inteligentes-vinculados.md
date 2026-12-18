# ADR 0027 — Objetos inteligentes vinculados a un archivo

**Estado:** aceptada (2026-12-18)

## Contexto

Los objetos inteligentes incrustados (ADR 0015) protegen el original, pero quien trabaja con logos o fotos que otra app sigue editando quiere que el proyecto se actualice solo, como los «vinculados» de Photoshop.

## Decisión

- `RasterLayer.link?: { path, mtime, size }` (solo con `smart`). `.estudio` sube a **v22**; versiones anteriores abren sin vínculo.
- La imagen **sigue incrustada** en el proyecto: si el archivo falta o el proyecto se abre en otro equipo, se conserva la última copia y se avisa. El vínculo solo añade «recargar cuando cambie».
- Solo escritorio. Rust (`links.rs`) guarda en la carpeta de datos de la app (`linked-files.json`) las rutas de imagen que la persona eligió en el selector nativo, para que el permiso **persista entre sesiones**. Los comandos `link_stat` y `link_read` solo actúan sobre rutas de esa lista; no hay escritura. El permiso de `fs` y la CSP no cambian.
- Se detectan cambios por firma (fecha y tamaño) al **enfocar la ventana**, al volver a hacerla visible, al abrir un proyecto y con **Capa → Actualizar vínculos**. Al actualizar se conserva posición, giro, ajustes, estilos y máscara (la imagen nueva se ajusta a la caja actual, como «Reemplazar contenido»). Cada actualización es un paso del historial.
- Menú Capa: **Vincular a archivo…** (convierte en inteligente si hace falta), **Actualizar vínculos**, **Desvincular**. «Reemplazar contenido» y «Rasterizar» quitan el vínculo.

## Consecuencias

- Un proyecto abierto en otro equipo no tiene permiso para esas rutas: se queda con la copia incrustada hasta que se vuelva a vincular.
- Sin vigilancia continua del disco (no hay watcher): la comprobación ocurre al volver a la ventana, que es cuando se cambia de app.
- La lista permitida guarda hasta 500 rutas (las más antiguas se descartan).
- La parte de Rust (lista persistente, filtro de imágenes) se prueba con `cargo test`; el flujo de interfaz se prueba en E2E con Tauri simulado. El selector nativo y el foco real de la ventana no se pueden comprobar en Linux sin pantalla.
