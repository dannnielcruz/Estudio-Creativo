# ADR 0003 — Capas de pintura como versiones con parches

**Contexto.** Cada trazo creaba un canvas completo y un PNG completo (≈92 MB a 6000×4000) que nunca se liberaban: 10.9 GB tras 100 trazos.

**Decisión.** Un trazo crea una versión inmutable de la capa (`raster.ts`): referencia a la versión anterior + parche del rectángulo tocado. El canvas completo es una caché LRU con tope de memoria; lo expulsado se reconstruye con parches. `Asset.src` se llena de forma perezosa con `materializeSources(doc)` antes de serializar. El modelo de documento no cambia: un asset de pintura puede tener `src` vacío en memoria.

**Reglas para quien toque esto.**

1. Todo escritor de `.estudio`/autoguardado debe llamar `await materializeSources(doc)` antes de serializar.
2. Las versiones son inmutables: nunca modifiques un canvas ya registrado; crea otra con `commitVersion`.
3. Una edición nueva de píxeles usa `commitVersion(parentAssetId, canvas, rect)`; no uses `toDataURL` de capa completa.
4. Los assets ya no usados por ningún estado del historial se liberan solos (`releaseUnused`).

**Consecuencias.** Memoria acotada por el tope de caché y no por el número de trazos; deshacer a una versión expulsada cuesta una reconstrucción (un clon + parches). Pendiente: mosaicos para capas dispersas y codificación PNG fuera del hilo principal.
