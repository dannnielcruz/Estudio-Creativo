# Rendimiento

Prueba de estrés reproducible: `pnpm perf` (`perf/stress.mjs`). Escenario: foto JPEG de 6000×4000 importada, 20 capas
(1 foto, 9 de pintura a tamaño completo, texto y formas), 100 trazos de pincel (60 px, ratón real vía Playwright, 15 puntos por trazo),
zoom/pan y cambio Foto↔Vector cada 25 trazos, autoguardado activo. Mide tiempo por trazo, memoria (RSS de todos los procesos del
navegador + bytes de bitmaps) y costos de autoguardado. Resultado en `perf/results/<etiqueta>.json`.

```bash
PW_CHROMIUM=/ruta/a/chrome pnpm perf --label mi-prueba   # sin PW_CHROMIUM usa el Chromium de Playwright
pnpm perf --check                                         # compara con perf/budget.json (si existe)
```

Los números dependen de la máquina (aquí: Linux, 4 vCPU, Chromium headless con render por software). Compara siempre antes/después en la misma máquina.

## Línea base (antes de optimizar) — `perf/reference/baseline.json`

| Métrica                                                     | Resultado                                          |
| ----------------------------------------------------------- | -------------------------------------------------- |
| Trazo completo (reloj, 15 movimientos)                      | media 4 905 ms, p95 5 223 ms                       |
| Suma de movimientos en la app                               | media 667 ms (≈ 44 ms por movimiento)              |
| Inicio de trazo                                             | 191 ms · cierre de trazo 105 ms                    |
| Zoom + pan (12 pasos)                                       | ≈ 745 ms                                           |
| Cambio de espacio                                           | media 481 ms, p95 949 ms                           |
| Autoguardado: escribir / miniatura                          | ≈ 319 ms / 229 ms **por guardado** (101 guardados) |
| Memoria (RSS) inicio → 20 capas → 25 → 50 → 75 → 100 trazos | 0.8 → 1.7 → 4.4 → 6.4 → 8.5 → **10.9 GB**          |
| Bitmaps vivos tras 100 trazos                               | 101 canvas, **9.2 GB** (nunca se liberan)          |

Causas identificadas (todas confirmadas en el código):

1. Cada trazo guarda un canvas completo nuevo como asset (≈ 92 MB a 6000×4000) y nada se libera, ni siquiera lo que ya salió del historial.
2. Cada movimiento limpia y redibuja la capa completa (base + trazo) y recompone todo el documento.
3. Cada trazo crea 3 canvases de capa completa al empezar y codifica un PNG completo al terminar (`toDataURL`).
4. El autoguardado serializa y escribe todo el documento tras cada cambio y la miniatura renderiza el documento a tamaño completo.

## Después de optimizar — `perf/reference/optimizado.json`

Misma máquina y mismo escenario (6000×4000, 20 capas, 100 trazos).

| Métrica                                           | Antes                                   | Después                                                       |
| ------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------- |
| Trazo completo (reloj, p95)                       | 5 223 ms                                | **771 ms** (el resto es ida y vuelta del ratón de Playwright) |
| Trabajo de la app por trazo (suma de movimientos) | 667 ms                                  | **3.9 ms**                                                    |
| Inicio / cierre de trazo                          | 191 / 105 ms                            | **58 / 2.7 ms**                                               |
| Memoria pico (RSS)                                | **10 863 MB** (crece ≈ 92 MB por trazo) | **3 182 MB** (plana desde el trazo 25)                        |
| Bitmaps completos en memoria                      | 101 (9.2 GB)                            | 12 (1.1 GB, tope de caché)                                    |
| Autoguardados durante la prueba                   | 101                                     | 7                                                             |
| Autoguardado: miniatura                           | 229 ms                                  | ≈ 260 ms (ahora sin lienzo de 24 MP; ver nota)                |
| Zoom + pan / cambio de espacio (media)            | 745 / 481 ms                            | 1 527 / 553 ms (ver nota)                                     |

Notas honestas:

- El primer autoguardado tras 25 trazos codifica de una vez las 9 capas de 6000×4000 a PNG; ese bloqueo puntual cae sobre el zoom/pan que se mide justo después. No empeora el uso normal (un trazo), pero sí es el siguiente cuello de botella: pendiente codificar en un Worker/por tramos.
- La miniatura sigue costando ~260 ms porque reducir 20 capas de 24 MP es trabajo real; ya no reserva un lienzo de 96 MB, y ahora ocurre 7 veces en vez de 101.
- Las 9 capas de pintura vacías siguen ocupando 92 MB cada una (lienzo completo). Almacenamiento por mosaicos para capas poco pintadas queda como siguiente paso.

## Qué cambió (resumen técnico)

- `raster.ts`: cada trazo es una versión inmutable = anterior + **parche** del rectángulo tocado. El canvas completo es una caché LRU con tope (1 GB) y las versiones expulsadas se reconstruyen aplicando parches. El PNG (`asset.src`) se genera solo al guardar (`materializeSources`), y solo para capas cambiadas.
- Pincel: sin copias de capa completa por trazo; redibuja únicamente la zona tocada (también en el lienzo principal, vía `renderDocument({ clip })`); el lienzo del trazo se reutiliza.
- Se liberan bitmaps y versiones que ningún estado del historial usa (`releaseUnused`).
- Miniatura renderizada directamente a escala de miniatura.
- Autoguardado: espera 3 s sin cambios (máximo 15 s), no guarda a mitad de un trazo, un guardado a la vez, y si falla se ve en la barra superior ("Reintentar") con reintentos de espera creciente.

## Presupuestos

`pnpm perf --check` falla si se rebasan los límites de `perf/budget.json`. No corre en CI por defecto (depende de la máquina); ejecútalo antes de tocar el pincel, el render o el guardado.

Ver [ADR 0004](adr/0004-versiones-de-pintura-con-parches.md) para la decisión de diseño detrás de las versiones con parches.
