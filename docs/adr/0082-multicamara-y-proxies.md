# ADR 0082: multicámara y proxies en Video (.estudio v47)

## Decisión

- La multicámara es **un solo clip** en la pista, con `multicam` (cámaras y desfases). Cambiar de cámara corta en el cabezal y cambia el medio desde el mismo instante. El motor de dibujo y la exportación no cambian. El sonido va en un clip aparte, de la primera cámara, para que no salte.
- La sincronización compara las envolventes de volumen (50 muestras por segundo) con correlación.
- Los proxies son **caché de este equipo** (IndexedDB), no van en el `.estudio`. Solo los usa la vista previa; exportar, congelar fotograma y estabilizar leen el original.

## Consecuencias

- Precisión de sincronía de 20 ms. Sin sonido en común, las cámaras se alinean por el inicio.
- Si un video no se puede convertir con todas sus pistas, no se le hace proxy.
