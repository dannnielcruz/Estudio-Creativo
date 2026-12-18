# ADR 0003 — El proyecto `.estudio` es un paquete zip versionado

- Estado: aceptada (2026-12-18)
- Contexto: hasta v3 el `.estudio` era un JSON con las imágenes en base64 y sin los medios de video (solo en IndexedDB de cada equipo). Eso infla el archivo ~33 %, obliga a cargar todo en una cadena, no viaja entre equipos y, al abrir, confiaba en el contenido (`any`).

## Decisión

1. **Contenedor**: zip (`fflate`, sin dependencias nativas, igual en Mac, Windows y navegador) con `manifest.json`, `document.json`, `assets/`, `thumbs/` y `media/`. Detalle y esquema en [docs/formato-estudio.md](../formato-estudio.md). Imágenes y medios se guardan sin recomprimir; nunca en base64 dentro del paquete.
2. **Modelo en memoria sin cambios**: `Asset.src` sigue siendo un data URL en memoria (renderer y espacios no se tocan). El paquete lo extrae al guardar y lo restituye al abrir. Cuando el modelo deje de cargar el PNG en memoria (fase de rendimiento) solo cambia la frontera `project/package.ts`.
3. **Versionado**: `manifest.version` es la versión del formato (hoy 5; ver ADR 0007). Los JSON v1–v3 y el paquete v4 se leen y migran siempre; el escritor solo produce v5.
4. **Validación estricta al abrir** (`project/check.ts`): todo llega como `unknown`; cada campo se comprueba (tipo, rango, longitud) y se rechaza con un mensaje claro en español que nombra el campo (`layers[2].opacity no es un número`). Límites en `project/limits.ts` (lienzo ≤ 16384 px por lado, 5000 capas, tamaño por archivo, entradas del zip, etc.) y guardas contra zip bombs mirando los tamaños declarados antes de descomprimir. Rutas del manifiesto solo `assets|thumbs|media/<nombre simple>`; huella SHA-256 y tamaño de cada archivo; tipo de imagen comprobado por firma; id de capas únicos; capas que referencian imágenes inexistentes → error. Los espacios con datos propios (`SPACE_SLICES`) pasan por su `normalize` tras una comprobación estructural.
5. **Una versión vieja nunca borra lo que no entiende**: si el archivo es de una versión posterior, `openProject` devuelve `readOnly`; la app muestra el aviso, bloquea `commit/preview/undo/redo`, **no autoguarda ni lo mete en Recientes**, y solo ofrece “Guardar copia” con otro id. Si ni siquiera se puede mostrar, falla sin tocar el archivo.
6. **Medios con el proyecto**: al guardar entran en `media/` (tope de 1 GB porque se empaqueta en memoria). Los que no caben o no están disponibles se omiten con aviso y quedan como “faltantes”; la reconexión es en lote (`matchMediaFiles`: nombre y tamaño, luego solo nombre; varios archivos o carpeta).
7. **Punto de apertura agnóstico**: `openProject(bytes)` y `useApp.openProjectBytes(bytes)` no saben de dónde vienen los bytes (selector, arrastre, Tauri, doble clic). La capa de escritorio solo entrega bytes.
8. **Autoguardado local**: la copia de IndexedDB es el mismo paquete sin medios (que tienen su propia base `estudio-media`); las entradas antiguas en texto se siguen leyendo.

## Consecuencias

- Rompe compatibilidad hacia atrás de los archivos nuevos con apps v≤3 (esas apps los rechazan con “no es un proyecto”, sin tocarlos). Compatible hacia adelante: v4 lee todo lo anterior.
- Reglas para un espacio nuevo: sus datos van en `document.json` vía un slice con `normalize` estricto; si necesita archivos binarios, un `FileKind` nuevo en el manifiesto (no base64); y una prueba de ida y vuelta en `project.test.ts`.
- Pendiente (otras fases): guardado incremental/por parches de capas, guardado atómico en carpetas de nube y detección de conflicto.
