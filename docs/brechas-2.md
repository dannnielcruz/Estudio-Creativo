# Brechas, segunda pasada (Vector, Motion, Video, UI)

Auditoría rápida (2026-12-18) de los demás espacios contra la visión (Illustrator, After Effects, Premiere, Figma), hecha con búsquedas en el código; lo que figura como hueco no aparece implementado. Esfuerzo: S ≈ medio día, M ≈ 1–2 días, L ≈ varios días.

| #   | Espacio | Hueco                                                                                       | Impacto    | Esfuerzo | Estado                                                   |
| --- | ------- | ------------------------------------------------------------------------------------------- | ---------- | -------- | -------------------------------------------------------- |
| 1   | Vector  | Máscara de recorte y estilos de capa (sombra, brillo, trazo) en objetos vectoriales         | Alto       | S        | **Hecho** (bloque 19; el SVG exportado no los incluye)   |
| 2   | Vector  | Texto sobre trazado                                                                         | Medio–alto | M        | pendiente                                                |
| 3   | Vector  | Patrones de relleno y pinceles de arte                                                      | Medio      | M–L      | pendiente                                                |
| 4   | Motion  | Máscaras y mates de pista (track matte) por capa; la máscara de capa ya existe en el modelo | Alto       | M        | pendiente                                                |
| 5   | Motion  | Efectos animables (desenfoque, sombra) como propiedades con fotogramas clave                | Alto       | M–L      | pendiente                                                |
| 6   | Video   | Velocidad del clip (cámara lenta/rápida) y remapeo de tiempo                                | Alto       | M        | hecho (#54; remapeo de tiempo con curva sigue pendiente) |
| 7   | Video   | Subtítulos y rótulos de texto sincronizados (importar/exportar SRT)                         | Medio–alto | M        | pendiente                                                |
| 8   | Video   | LUT de color (.cube) en el clip                                                             | Medio      | M        | pendiente                                                |
| 9   | UI      | Variables y modos (temas claro/oscuro) además de estilos                                    | Medio–alto | M–L      | pendiente                                                |
| 10  | Todos   | SVG exportado con máscaras de recorte y efectos                                             | Medio      | M        | pendiente                                                |

Un PR pequeño por bloque, con E2E del flujo y docs al día, como en `docs/brechas.md`.
