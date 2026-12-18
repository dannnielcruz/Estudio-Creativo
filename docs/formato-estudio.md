# Formato `.estudio` v5

Un `.estudio` es un **zip** (cualquier descompresor lo abre; renómbralo a `.zip` para inspeccionarlo).

```
proyecto.estudio
├── manifest.json     índice versionado
├── document.json     el documento, sin imágenes ni medios dentro
├── assets/<id>.png   imágenes de las capas (png, jpg, webp…)
├── thumbs/<id>.jpg   miniaturas de los medios de video/audio
└── media/<id>.mp4    medios del espacio de Video (opcional)
```

## manifest.json

```json
{
  "format": "estudio",
  "version": 5,
  "savedAt": 1797553859508,
  "app": { "name": "estudio-creativo" },
  "document": "document.json",
  "files": [{ "path": "assets/asset_x.png", "kind": "asset", "id": "asset_x", "mime": "image/png", "size": 1234, "sha256": "…64 hex…" }]
}
```

`kind` es `asset` (imagen de capa, id = `doc.assets[id]`), `thumb` (miniatura, id = id del medio) o `media` (archivo, id = `timeline.media[id]`).

## Reglas de lectura

- **Versión**: `version` entero ≥ 4 (la app abre v4 y v5). Mayor que la de la app → solo lectura (nunca se guarda encima). Los JSON v1–v3 (`{format, version, document}`) se abren y migran.
- **Seguridad**: rutas solo `assets|thumbs|media/` + nombre simple; sin duplicados; tamaños declarados y totales con tope; huella SHA-256 y tamaño por archivo; firma de imagen verificada.
- **Completitud**: cada `doc.assets[id]` necesita su archivo; cada capa raster con `assetId` necesita su asset. Los medios pueden faltar (se reconectan en lote).
- **Errores**: siempre `InvalidFileError` con mensaje para la persona usuaria; ninguna excepción cruda llega a la interfaz.

## Migración

| Origen | Cambio                                                                                                                                       |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| v1     | `video` (fps, medios, pistas) y `motion` se pasan a `timeline`; campos de capa ausentes se rellenan                                          |
| v2     | `timeline {fps, media}` + `video.tracks` + `motion` se unifican en `timeline {fps, media, tracks, comps, activeComp}`                        |
| v4     | sin cambios de estructura; v5 añade los slices opcionales `brand` y `content` (Contenido y kit de marca). Se abre y, al guardar, queda en v5 |
| v3     | mismo modelo, pero con las imágenes en base64 dentro del JSON → se extraen a `assets/`                                                       |

Código: `packages/document/src/project/` (`check.ts` validación, `package.ts` escritura/lectura del zip, `open.ts` detección de formato, `relink.ts`). Pruebas: `packages/document/src/project.test.ts` (unitarias) y `e2e/proyecto.spec.ts` (flujo completo en el navegador).
