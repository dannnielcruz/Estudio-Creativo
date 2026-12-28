# Abrir archivos con la app desde el sistema

La app se ofrece para todo lo que sabe leer: `.estudio`, PSD, PNG, JPG, WebP, GIF, BMP, AVIF, SVG, RAW de cámara, video (MP4, M4V, MOV, WebM, MKV) y audio (MP3, WAV, M4A, AAC, FLAC, AIFF, OGG, Opus).

La app solo se **ofrece**: no cambia el programa predeterminado de nadie, salvo para `.estudio`, que es suyo. Para hacerla predeterminada: en Mac, «Obtener información» del archivo → «Abrir con» → «Cambiar todo»; en Windows, «Abrir con» → «Elegir otra aplicación» → «Siempre».

Cada archivo abierto así es un proyecto nuevo (no se mezcla con el que está abierto) en su modo: Foto, Vector (SVG), Revelado (RAW) o Video.

## Dónde se declara

La fuente es `apps/desktop/file-types.json`. Después de cambiarla: `node scripts/file-types.mjs` (una prueba falla si se olvida).

| Sistema | Archivo generado                                                     |
| ------- | -------------------------------------------------------------------- |
| macOS   | `src-tauri/tauri.macos.conf.json` e `Info.plist`                     |
| Windows | `src-tauri/windows/file-associations.nsh` (lo incluye el instalador) |
| Android | `scripts/android/intent-filters.xml` (lo inserta `setup.sh`)         |

El registro se hace al instalar: hace falta instalar una versión nueva para que aparezca.

## Límites

- iPadOS: todavía no hay app. La lista compartida servirá cuando exista.
- Que el sistema ofrezca un formato no garantiza que el equipo tenga con qué decodificarlo (por ejemplo MKV en Mac); en ese caso la app avisa.
- Android: el archivo llega como copia; «Guardar» no escribe sobre el original.
