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
