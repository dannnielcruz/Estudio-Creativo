# ADR 0129: Exportar fotos por lotes con marca de agua y datos de cámara

- Estado: aceptada
- Contexto: «Convertir fotos por lotes» (ADR 0090) solo cambiaba tamaño y formato. Para entregar trabajo faltaban la
  marca de agua, el nombre de salida y conservar los datos de la toma sin publicar dónde se hizo.

## Decisión

- Se amplía el mismo diálogo: marca de texto o imagen (posición, tamaño, opacidad, margen o repetida), plantilla de
  nombre (`{nombre}`, `{n}`, `{fecha}`) y entrada de RAW.
- **Nunca se sobrescribe.** En escritorio se puede escribir en una carpeta con `createNew` y, si el nombre existe,
  se añade `-2`, `-3`… En tablet y navegador sale un `.zip` (varios si pasa de 250 MB en tablet o 600 MB).
- **Datos de cámara** con un lector y escritor EXIF propio (`imaging/exif.ts`), para JPEG, PNG y WebP. No se copian
  la orientación (la imagen ya sale girada), las miniaturas (mostrarían la foto sin marca), las notas del fabricante
  ni el XMP (pueden repetir la ubicación). «Quitar la ubicación» vuelve a estar activada en cada lote.

## Límites

- En CR3 y otros RAW sin EXIF legible solo se escribe lo que informa LibRaw (cámara, lente y exposición).
