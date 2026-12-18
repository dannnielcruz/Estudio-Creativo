# Brechas, segunda pasada (Vector, Motion, Video, UI)

Auditoría rápida (2026-12-18) de los demás espacios contra la visión (Illustrator, After Effects, Premiere, Figma), hecha con búsquedas en el código; lo que figura como hueco no aparece implementado. Esfuerzo: S ≈ medio día, M ≈ 1–2 días, L ≈ varios días.

| #   | Espacio | Hueco                                                                                       | Impacto    | Esfuerzo | Estado                                                   |
| --- | ------- | ------------------------------------------------------------------------------------------- | ---------- | -------- | -------------------------------------------------------- |
| 1   | Vector  | Máscara de recorte y estilos de capa (sombra, brillo, trazo) en objetos vectoriales         | Alto       | S        | **Hecho** (bloque 19; el SVG exportado no los incluye)   |
| 2   | Vector  | Texto sobre trazado                                                                         | Medio–alto | M        | hecho (ADR 0019)                                         |
| 3   | Vector  | Patrones de relleno y pinceles de arte                                                      | Medio      | M–L      | pendiente                                                |
| 4   | Motion  | Máscaras y mates de pista (track matte) por capa; la máscara de capa ya existe en el modelo | Alto       | M        | hecho (ADR 0018)                                         |
| 5   | Motion  | Efectos animables (desenfoque, sombra) como propiedades con fotogramas clave                | Alto       | M–L      | hecho (ADR 0020)                                         |
| 6   | Video   | Velocidad del clip (cámara lenta/rápida) y remapeo de tiempo                                | Alto       | M        | hecho (#54; remapeo de tiempo con curva sigue pendiente) |
| 7   | Video   | Subtítulos y rótulos de texto sincronizados (importar/exportar SRT)                         | Medio–alto | M        | hecho (ADR 0021)                                         |
| 8   | Video   | LUT de color (.cube) en el clip                                                             | Medio      | M        | hecho (ADR 0022)                                         |
| 9   | UI      | Variables y modos (temas claro/oscuro) además de estilos                                    | Medio–alto | M–L      | pendiente                                                |
| 10  | Todos   | SVG exportado con máscaras de recorte y efectos                                             | Medio      | M        | pendiente                                                |

Un PR pequeño por bloque, con E2E del flujo y docs al día, como en `docs/brechas.md`.

## Siguiente bloque: mates de pista en Motion (diseño, sin empezar)

- Modelo: `LayerAnim.matte?: { layerId: string; mode: "alpha" | "alphaInv" | "luma" | "lumaInv" }` en `packages/document/src/motion.ts` (normalizador cerca de la línea 615). Sube `.estudio` a v15 con ADR 0018.
- Render: `renderMotionFrame` (`apps/desktop/src/motion/motionRender.ts`) dibuja la capa y su fuente en lienzos temporales con la misma transformación, combina con `destination-in`/`destination-out` (o luminancia) y oculta la capa fuente.
- UI: selector de mate y modo en `LayerSection` (`MotionPanels.tsx`). Lottie: aviso de que los mates no se exportan (`motion-export.ts`).
- E2E: dibujar con `renderMotionFrame` en un lienzo desde `page.evaluate` y contar píxeles.
- Estado de la sesión de trabajo: velocidad de clip hecha (#54); orden de lo pendiente: mates de Motion, texto sobre trazado (Vector), efectos animables (Motion), subtítulos SRT y LUT `.cube` (Video), variables y modos (UI), SVG con clip y efectos (Vector).
