# ADR 0022: LUT de color (.cube) en Video

- Estado: aceptada
- Fecha: 2026-12-18

## Contexto

El color de un clip solo se corregía con deslizadores. Los editores de video trabajan con LUT (`.cube`) de la cámara o del colorista.

## Decisión

- Se admiten LUT 3D en formato `.cube` (`LUT_3D_SIZE`, `DOMAIN_MIN/MAX`, `TITLE`). Las 1D se rechazan con un mensaje claro.
- Las LUT viven en el proyecto (`timeline.luts`, por id), no en IndexedDB: así viajan en el `.estudio` y el color se ve igual en otro equipo. Se guardan como cuadrícula de 8 bits en base64; una LUT mayor de 33 se remuestrea a 33 (~105 KB como máximo, hasta 64 LUT).
- Cada clip referencia una con `VClip.lut = { id, amount }` (`amount` 0–1 mezcla con el original). Varios clips pueden compartir la misma LUT.
- Se aplica en el motor de dibujo (vista previa y exportación) con interpolación trilineal en CPU sobre el fotograma reducido (≤ 1,25 × el lado mayor de la salida), después del revelado de color del clip.
- Código en `packages/document/src/lut.ts` (`parseCube`, `applyLut`, `sanitizeLut`); la validación al abrir descarta LUT con tamaño incoherente.
- `.estudio` sube de 18 a 19; campos opcionales.

## Consecuencias

- Coste de ~20 ms por fotograma en vista previa; ~80 ms a 1080p al exportar. Si hiciera falta, un sombreador WebGL lo bajaría a casi cero.
- Las LUT no usadas no se podan automáticamente; no hay botón para borrarlas del proyecto todavía.
- Sin LUT 1D ni cadenas de varias LUT por clip.
