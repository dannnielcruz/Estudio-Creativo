# Formato `.estudio` (versión actual: ver `FILE_VERSION`, hoy v39)

Un `.estudio` es un **zip** (cualquier descompresor lo abre; renómbralo a `.zip` para inspeccionarlo).

## Política de versiones

Cada subida de versión obliga a migrar archivos viejos y a tocar pruebas, así que se hace con disciplina:

- **Solo se sube la versión cuando cambia el modelo guardado** (un campo nuevo que debe persistir o cambia de forma). Una función que no guarda datos nuevos, o que reutiliza campos opcionales ya existentes, **no** sube la versión.
- **Un bloque de trabajo = como mucho una subida.** Si varias funciones del mismo bloque necesitan campos nuevos, se agrupan en una sola versión.
- Los campos opcionales ausentes significan «valor por defecto»: un archivo viejo abre sin migración especial.
- Cada subida lleva su ADR, su fila en esta guía y la actualización de las pruebas que fijan la versión (`mask.test`, `guides.test`, `e2e/proyecto.spec`, `e2e/foto-mascaras.spec`).

```
proyecto.estudio
├── manifest.json     índice versionado
├── document.json     el documento, sin imágenes ni medios dentro
├── assets/<id>.png   imágenes de las capas (png, jpg, webp…)
├── thumbs/<id>.jpg   miniaturas de los medios de video/audio
├── media/<id>.mp4    medios del espacio de Video (opcional)
└── fonts/…           tipografías que usa el proyecto, una cara por archivo (desde v41)
```

## manifest.json

```json
{
  "format": "estudio",
  "version": 6,
  "savedAt": 1797553859508,
  "app": { "name": "estudio-creativo" },
  "document": "document.json",
  "files": [{ "path": "assets/asset_x.png", "kind": "asset", "id": "asset_x", "mime": "image/png", "size": 1234, "sha256": "…64 hex…" }]
}
```

`kind` es `asset` (imagen de capa o de máscara, id = `doc.assets[id]`), `thumb` (miniatura, id = id del medio) o `media` (archivo, id = `timeline.media[id]`).

## Reglas de lectura

- **Versión**: `version` entero ≥ 4 (la app abre de v4 a v14). Mayor que la de la app → solo lectura (nunca se guarda encima). Los JSON v1–v3 (`{format, version, document}`) se abren y migran.
- **Seguridad**: rutas solo `assets|thumbs|media|fonts/` + nombre simple; sin duplicados; tamaños declarados y totales con tope; huella SHA-256 y tamaño por archivo; firma de imagen verificada.
- **Completitud**: cada `doc.assets[id]` necesita su archivo; cada capa raster con `assetId` necesita su asset. Los medios pueden faltar (se reconectan en lote).
- **Errores**: siempre `InvalidFileError` con mensaje para la persona usuaria; ninguna excepción cruda llega a la interfaz.

## Migración

| Origen | Cambio                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1     | `video` (fps, medios, pistas) y `motion` se pasan a `timeline`; campos de capa ausentes se rellenan                                                                                                                                                                                                                                                                                                                                                                                 |
| v2     | `timeline {fps, media}` + `video.tracks` + `motion` se unifican en `timeline {fps, media, tracks, comps, activeComp}`                                                                                                                                                                                                                                                                                                                                                               |
| v4     | sin cambios de estructura; v5 añade los slices opcionales `brand` y `content` (Contenido y kit de marca). Se abre y, al guardar, queda en v5                                                                                                                                                                                                                                                                                                                                        |
| v5     | sin cambios de estructura; v6 añade, por capa, `mask` (máscara de capa, su imagen vive en `assets/`) y `clip` (recortar a la capa inferior), ambos opcionales. Se abre y, al guardar, queda en v8                                                                                                                                                                                                                                                                                   |
| v7     | sin cambios de estructura; v8 añade, en las capas de texto, `lineHeight` (0.5–10, 1.2 por defecto), `letterSpacing` (px), `underline` y `rotation` (grados), todos opcionales. Se abre y, al guardar, queda en v9                                                                                                                                                                                                                                                                   |
| v8     | sin cambios de estructura; v9 añade, en el auto layout de UI (`doc.ui`, `layout`), `wrap` (ajuste de línea) y `counterGap` (espacio entre líneas), opcionales. Se abre y, al guardar, queda en v10                                                                                                                                                                                                                                                                                  |
| v9     | sin cambios de estructura; v10 añade `guides` (guías de alineación: `{id, axis: "x"\|"y", pos}`), opcional y de hasta 200. Se abre y, al guardar, queda en v10                                                                                                                                                                                                                                                                                                                      |
| v10    | sin cambios de estructura; v11 añade `adjustsBelow` en capas de pintura sin imagen (`assetId: null`): capa de ajuste que aplica sus `adjustments` a todo lo de abajo. Opcional. Se abre y, al guardar, queda en v13                                                                                                                                                                                                                                                                 |
| v11    | sin cambios de estructura; v12 añade `rotation` (grados) en capas de pintura con imagen: giro no destructivo alrededor del centro. Opcional. Se abre y, al guardar, queda en v12                                                                                                                                                                                                                                                                                                    |
| v12    | sin cambios de estructura; v13 añade `smart` en capas de pintura con imagen: objeto inteligente (original incrustado, sin edición de píxeles). Opcional. Se abre y, al guardar, queda en v13                                                                                                                                                                                                                                                                                        |
| v13    | sin cambios de estructura; v14 añade `speed` (0.25–4, opcional) en clips de video: velocidad de reproducción. Ausente = 1×; la `duration` del clip ya la incluye. No requiere migración.                                                                                                                                                                                                                                                                                            |
| v6     | sin cambios de estructura; v7 añade, por capa, `fx` (estilos de capa: `shadow`, `glow`, `stroke`, cada uno con `enabled`), opcional. Se abre y, al guardar, queda en v7                                                                                                                                                                                                                                                                                                             |
| v22    | sin cambios de estructura; v23 añade a los ajustes de Revelado `dehaze`, `texture`, `grain`, `denoise` y graduación de color (`toneShadowHue/Sat`, `toneHighHue/Sat`), todos opcionales con 0 por defecto (ADR 0028).                                                                                                                                                                                                                                                               |
| v23    | sin cambios de estructura; v24 añade `blend`, `crop` y `chroma` (opcionales) en clips de video y `markers` (opcional) en `timeline`: mezcla, recorte, croma y marcadores (ADR 0029).                                                                                                                                                                                                                                                                                                |
| v24    | sin cambios de estructura; v25 añade las propiedades animables de Motion `wiggleX/Y/Rot/Speed` y `trimStart/End` (ADR 0030).                                                                                                                                                                                                                                                                                                                                                        |
| v25    | sin cambios de estructura; v26 añade `props` (opcional) en componentes de UI y `propValues` (opcional) en instancias: propiedades de componente booleanas, de texto y de intercambio (ADR 0031).                                                                                                                                                                                                                                                                                    |
| v26    | sin cambios de estructura; v27 añade `local` (opcional) en capas de pintura: ajustes locales de Revelado (degradado, radial y pincel; ADR 0032).                                                                                                                                                                                                                                                                                                                                    |
| v27    | sin cambios de estructura; v28 añade `audioFx {low, mid, high, pan}` (opcional) en clips de video: ecualizador de tres bandas y balance (ADR 0033).                                                                                                                                                                                                                                                                                                                                 |
| v28    | sin cambios de estructura; v29 añade `boxWidth` (opcional) en capas de texto (ADR 0038).                                                                                                                                                                                                                                                                                                                                                                                            |
| v29    | sin cambios de estructura; v30 añade `groups` (opcional) en el documento: nombre, plegado, visibilidad, opacidad y mezcla de los grupos de capas de Foto; los miembros siguen siendo las capas con el mismo `groupId` (ADR 0039). Las guías ya no se recortan al tamaño del lienzo.                                                                                                                                                                                                 |
| v30    | sin cambios de estructura; v31 añade el relleno de **motivo** (`{type:"pattern", kind, fg, bg, size, angle}`) y el degradado `conic` en los rellenos y bordes de trazados y de la interfaz (ADR 0043). Un lector anterior los ignora (cae al color sólido).                                                                                                                                                                                                                         |
| v31    | sin cambios de estructura; v32 añade `comp` (compresor, 0..1) en `audioFx` de los clips de Video (ADR 0044). Un lector anterior lo ignora.                                                                                                                                                                                                                                                                                                                                          |
| v32    | sin cambios de estructura; v33 añade en clips de Video `reverse` (invertido), `curve` (remapeo de tiempo: puntos `[x, y]` 0..1) y la propiedad animable `volume` dentro de `keys` (envolvente de volumen). Un lector anterior los ignora (ADR 0045).                                                                                                                                                                                                                                |
| v34    | `channels` (opcional, en el documento): selecciones guardadas de Foto, `{ id, name, assetId, x, y, width, height, docWidth, docHeight }` con una máscara en escala de grises como asset (máx. 100). Un lector anterior las ignora (ADR 0048).                                                                                                                                                                                                                                       |
| v35    | una sola subida para cuatro funciones (ADR 0052), todas opcionales: `symbols` en el documento (símbolos de Vector) y `symbol {id, w, h}` en los trazados que son instancia; `meta {rating, flag, label, tags}` en fotos (catálogo de Revelado); `stabilize {track, smooth, crop}` en clips de video; y los ajustes de Revelado `lensDistortion`, `lensVignette`, `lensCa`. Un lector anterior los ignora. Además, `brush` (pincel de arte) ahora sí se conserva al guardar y abrir. |
| v36    | ajustes del proyecto (ADR 0059): `setup {unit, dpi, bleedMm, audio {sampleRate, channels}}`, opcional; además `timeline.fps` y el de las composiciones admiten las fracciones de televisión (24000/1001, 30000/1001, 60000/1001). Un proyecto anterior se abre igual y no gana ningún ajuste.                                                                                                                                                                                       |
| v3     | mismo modelo, pero con las imágenes en base64 dentro del JSON → se extraen a `assets/`                                                                                                                                                                                                                                                                                                                                                                                              |
| v20    | sin cambios de estructura; v21 añade `colorMode: "cmyk"` (opcional, ausente = RGB) en el documento: modo de color de Foto (ADR 0026).                                                                                                                                                                                                                                                                                                                                               |
| v21    | sin cambios de estructura; v22 añade `link {path, mtime, size}` (opcional) en objetos inteligentes: vínculo a un archivo externo, solo escritorio (ADR 0027).                                                                                                                                                                                                                                                                                                                       |
| v37    | carrusel de Contenido (ADR 0060): `caption`, `hashtags`, `alt`, `span`, `masterId` y `noMaster` en `content.carousels`, y `content.profile` (maqueta de perfil, ADR 0062; en cada publicación `network`, `at`, `status`, `remind`, `caption` y `hashtags` del calendario, ADR 0063), todos opcionales. El 36 lo usan los ajustes de proyecto.                                                                                                                                       |
| v38    | `words` (opcional) en clips de título de Video: tiempos por palabra de los subtítulos transcritos, `{ start, end, text }` en segundos desde el inicio del clip (ADR 0061). Un lector anterior los ignora.                                                                                                                                                                                                                                                                           |
| v39    | efectos de reel (ADR 0065): `caption` (animación por palabra), `enter`, `loop` y `beats` en clips de video, y transiciones `zoom`, `flash`, `giro`, `cortina` e `iris`, todo opcional.                                                                                                                                                                                                                                                                                              |

Código: `packages/document/src/project/` (`check.ts` validación, `package.ts` escritura/lectura del zip, `open.ts` detección de formato, `relink.ts`). Pruebas: `packages/document/src/project.test.ts` (unitarias) y `e2e/proyecto.spec.ts` (flujo completo en el navegador).

## Máscaras de capa (v6)

```json
"mask": { "assetId": "asset_x", "x": -10, "y": 0, "width": 1080, "height": 1080, "outside": 0, "enabled": true }
```

El **alfa** del PNG es la visibilidad (255 = visible). La caja `x, y, width, height` se mide desde el origen de la capa, así que la máscara se mueve y escala con ella; fuera de la caja la visibilidad es `outside` (0 oculta, 255 muestra). Una `mask` cuyo `assetId` no está en `assets` se rechaza como archivo dañado. `clip: true` recorta la capa a la forma de la capa base de debajo (la primera sin `clip`).

## Estilos de capa (v7)

`layer.fx` (opcional) guarda efectos no destructivos que se calculan al renderizar y exportar, sobre la forma ya enmascarada de la capa:

| Efecto   | Campos                                                                    |
| -------- | ------------------------------------------------------------------------- |
| `shadow` | `enabled`, `color` (`#rrggbb`), `opacity` 0..1, `dx`, `dy`, `blur`        |
| `glow`   | `enabled`, `color`, `opacity`, `size`                                     |
| `stroke` | `enabled`, `color`, `opacity`, `width`, `position` (`outside` o `inside`) |

Un color que no sea `#rrggbb` o un valor fuera de rango es archivo dañado.
