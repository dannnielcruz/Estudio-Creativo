# ADR 0098 — Historial de versiones

## Decisión

Las versiones viven en el equipo (IndexedDB `estudio-versiones`), no dentro del `.estudio`: el formato no cambia.

- Cada versión guarda el documento comprimido; las imágenes se guardan una vez por huella SHA-256 y se comparten.
  Los videos y audios no se copian (siguen en `estudio-media`).
- Se crean al abrir, al pulsar Guardar, cada 10 minutos de trabajo, a mano (con nombre) y antes de restaurar.
- Restaurar guarda primero la versión actual; si no cabe, no restaura. El cambio entra en deshacer. También se puede
  abrir como copia.
- Retención: 40 automáticas del último día, una por día durante 30 días; las nombradas no caducan. Tope de disco
  elegible (1 GB en computadora, 512 MB en tablet, nunca más de la cuarta parte de la cuota). La última de cada
  proyecto no se borra por espacio.
- Quitar un proyecto de Recientes borra su historial.

## Límites

El historial no pasa a otro equipo. Si se quita un medio del equipo, una versión antigua pide reconectarlo.
