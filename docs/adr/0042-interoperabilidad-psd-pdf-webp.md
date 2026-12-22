# ADR 0042 — Interoperabilidad: importar PSD, PDF vectorial y exportar WebP

**Estado:** aceptada (2026-12-19)

## Contexto

Lo que más frena a quien llega de otras apps es traer su trabajo y sacarlo: abrir un PSD, entregar un PDF que siga siendo vectorial y exportar para web con calidad y escala. La app solo abría `.estudio`, PNG/JPG/SVG y sacaba PNG/JPG/PDF de imprenta.

## Decisión

- **Importar PSD** con `ag-psd` (JavaScript, sin código nativo; en el navegador usa Canvas). Se abre como proyecto nuevo en Foto: cada capa de píxeles pasa a ser una capa raster en su posición, con opacidad, modo de mezcla (los 16 que existen), visibilidad y recorte a la capa inferior. Los grupos pasan a `doc.groups` (un nivel: un grupo anidado pone sus capas en el grupo más interno). El texto básico pasa a capa de texto (fuente, tamaño, color y alineación). No se importan ajustes, efectos de capa, máscaras vectoriales ni objetos inteligentes; la app avisa de cuántas capas se omitieron. No se escribe PSD. Sin cambio del formato `.estudio`.
- **PDF vectorial** (`packages/document/src/pdfvector.ts`, hecho a mano como el PDF de imprenta, compresión inyectada): trazados y formas salen como curvas, con relleno sólido o degradado (sombreado axial/radial recortado al trazado), borde con guiones/remates/uniones, opacidad y modos de mezcla. Texto, imágenes y capas con máscara, recorte o estilos se rasterizan por capa y se incrustan como imagen con transparencia. Es RGB, una mesa por página, 0,75 pt por píxel. No es PDF/X.
- **Exportar para web**: WebP, JPG o PNG con calidad y escala. WKWebView (macOS) no codifica WebP con `toBlob` y devuelve PNG; si el tipo no coincide se usa `@jsquash/webp` (WebAssembly; la CSP ya permite `wasm-unsafe-eval`).
- **Video**: se puede exportar solo el audio (WAV de 16 bits) y fijar la tasa de video en Mbps. Congelar fotograma crea una imagen fija a partir del clip (sin campo nuevo en el modelo) e _insertar con ondulación_ abre hueco en todas las pistas desbloqueadas.
- **Atajos de herramienta personalizables** (Foto, Vector y UI): una letra por herramienta, guardada en el equipo (`estudio.toolkeys.v1`), con intercambio si hay choque. Los valores por omisión ya son los de Photoshop/Illustrator y Figma, así que no hay preajustes aparte.

## Consecuencias

- Ninguna de estas funciones sube `FILE_VERSION` (sigue en 30).
- El PSD no conserva ajustes ni efectos; un PSD con muchas capas de ajuste se verá distinto.
- El PDF con texto lo lleva como imagen (no seleccionable). Subir texto a vector real exige incrustar tipografías: pendiente.
- Dos librerías nuevas (`ag-psd`, `@jsquash/webp`), ambas cargadas solo al usarlas.
