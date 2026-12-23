# Brechas frente a la visión (auditoría 2026-12-18)

Auditoría del código en `main` contra la visión: un estudio completo con la estructura de Photoshop/Illustrator/Lightroom/Premiere/After Effects/Figma, un proyecto compartido entre espacios, y todo lo necesario para contenido de marca.

**Lo que ya está bien:** switch de espacios en un clic con el mismo documento, Revelado no destructivo (curvas, HSL), Vector (plumas, nodos, degradados, alinear), Video y Motion con exportación real, UI/Web, kit de marca, Contenido (redes e íconos), IA de imágenes, nube por carpeta y por cuenta, formato `.estudio` v5, sistema visual propio.

**Dónde está el hueco más grande: el espacio Foto.** Hoy tiene capas (mezcla, opacidad, bloqueo, reordenar), pincel y borrador con dureza y opacidad, texto básico, formas, recortar y selección **solo rectangular**. Para quien viene de Photoshop eso se queda corto.

Impacto = qué tanto frena a un profesional. Esfuerzo: S ≈ medio día, M ≈ 1–2 días, L ≈ varios días.

| #   | Hueco                                                                                                                      | Impacto    | Esfuerzo | Bloque           |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ---------- | -------- | ---------------- |
| 1   | Foto: cuentagotas, bote de pintura y degradado, voltear/rotar, transformar (escala + ángulo), tamaño de imagen y de lienzo | Alto       | M        | **1**            |
| 2   | Foto: selecciones reales (elipse, lazo, varita mágica, pluma, invertir, ampliar/contraer) como máscara por píxel           | Muy alto   | M–L      | 2                |
| 3   | Foto: máscaras de capa y recorte de capa (clipping); requiere `.estudio` v6                                                | Muy alto   | M        | 3                |
| 4   | Foto: filtros (desenfoque gaussiano/movimiento, nitidez, ruido, pixelar, relieve) y capas de ajuste                        | Alto       | M–L      | 4                |
| 5   | Foto: clonar, difuminar, esquivar/quemar, pincel de curación; estilos de capa (sombra, trazo, brillo)                      | Alto       | L        | 5                |
| 6   | Texto: interlineado, espaciado, texto en trazado, rotación libre; Vector: texto y rotación libre                           | Medio–alto | M        | 6                |
| 7   | Vector: booleanos con curvas reales (hoy dan polilíneas)                                                                   | Medio      | L        | 7                |
| 8   | UI/Web: auto-layout con envoltura (wrap)                                                                                   | Medio      | M        | 7                |
| 9   | IA: escalar y vectorizar imágenes                                                                                          | Medio      | M        | 8                |
| 10  | Reglas, guías y cuadrícula en Foto; objetos inteligentes; modo CMYK/perfiles de color                                      | Medio–bajo | L        | después          |
| 11  | Lienzo de Foto: copiar/pegar entre capas y desde el portapapeles                                                           | Medio      | S        | bloque 1 si cabe |

## Orden de trabajo

Un PR pequeño por bloque, con E2E del flujo, docs al día y fusión con CI y E2E en verde. Los bloques 1 y 2 no tocan el formato de archivo; el 3 sube `.estudio` a v6 con migración.

## Estado

- [x] Bloque 1 — Foto: cuentagotas, bote, degradado, voltear/girar, transformar, tamaño de imagen y lienzo
- [x] Bloque 2 — selecciones (elipse, lazo, varita, invertir, ampliar/contraer, pluma)
- [x] Bloque 3 — máscaras de capa y recorte (`.estudio` v6)
- [x] Bloque 4 — filtros (9) con vista previa, rasterizar capa
- [ ] Bloque 4b — capas de ajuste (nuevo tipo de capa; hoy Revelado cubre los ajustes no destructivos por capa de pintura)
- [x] Bloque 5a — retoque: sello de clonar (S), dedo (R), esquivar/quemar (O); respetan la selección
- [x] Bloque 5b — estilos de capa (sombra, brillo, trazo; `.estudio` v7, ADR 0009)
- [x] Bloque 6a — texto: interlineado, espaciado, subrayado y giro (`.estudio` v8, ADR 0010)
- [x] Bloque 6b — Vector: herramienta de texto y giro libre con asa (sin cambios de formato)
- [x] Bloque 7a — Vector: booleanos con curvas reales (ajuste de Bézier por Schneider, `curvefit.ts`)
- [x] Bloque 7b — UI: auto-layout con ajuste de línea (`wrap`, `.estudio` v9, ADR 0011)
- [x] Bloque 8a — vectorizar capa (trazado local: paleta, contornos, ajuste de Bézier; `trace.ts`)
- [x] Bloque 8b — escalar imagen ×2/×4 con remuestreo de calidad y enfoque (local). Pendiente futuro: escalador con IA que invente detalle (requiere proveedor y llave)
- [x] Bloque 9 — Foto: copiar, cortar y pegar la selección (Ctrl+C/X/V y menú Editar); pega como capa nueva en su sitio o importa la imagen del sistema
- [x] Bloque 10 — Foto: reglas, guías arrastrables (se guardan, `.estudio` v10, ADR 0012) e imán al mover. Pendiente: cuadrícula, objetos inteligentes, CMYK
- [x] Bloque 11 — Foto: capas de ajuste no destructivas (Revelado sobre todo lo de abajo, con máscara y opacidad; `.estudio` v11, ADR 0013). Pendiente: capas de ajuste de color por tipo (niveles, tono/saturación como capas separadas), cuadrícula, objetos inteligentes, CMYK
- [x] Bloque 12 — Foto: cuadrícula (10/50/100 px) con imán; confirmado que Contenido y Motion respetan las capas de ajuste (ADR 0013 al día). Sin cambios de formato
- [x] Bloque 13 — Foto: giro no destructivo de capas de pintura (campo Giro en el panel; Capa → Rasterizar aplica el giro; `.estudio` v12, ADR 0014). Pendiente: objetos inteligentes completos (incrustar/vincular archivos y editar su contenido), CMYK y perfiles de color
- [x] Bloque 14 — Foto: prueba de color CMYK (vista aproximada con GCR, límite de tinta 300 % y tintas apagadas) y lectura CMYK bajo el cursor; solo pantalla, sin cambios de formato. Pendiente: perfiles ICC reales, modo de documento CMYK y exportación CMYK (TIFF/PDF)
- [x] Bloque 15 — exportar TIFF CMYK (Exportar → «TIFF CMYK (imprenta, aproximado)»; baseline sin compresión, `InkSet` CMYK, 300 ppp, aplana transparencia sobre blanco). Pendiente: perfiles ICC reales, PDF/X, modo de documento CMYK
- [x] Bloque 16 — objetos inteligentes incrustados: convertir, reemplazar contenido (conserva giro, estilos, ajustes y máscara) y rasterizar; protegen los píxeles originales (`.estudio` v13, ADR 0015). Pendiente: vincular a un archivo externo con recarga al cambiar (solo escritorio), contenido editable como documento anidado
- [x] Bloque 17 — perfiles ICC reales: Editar → Cargar perfil CMYK (.icc) con LittleCMS (`lcms-wasm`); prueba, lectura y TIFF CMYK con conversión real y perfil incrustado (ADR 0016, `docs/color-cmyk.md`). Pendiente: PDF/X, modo de documento CMYK
- [x] Bloque 18 — exportar PDF CMYK: con perfil ICC cargado sale como PDF/X-4 (perfil como intención de salida, XMP, TrimBox, ID); sin perfil, PDF CMYK normal que no declara PDF/X. Hecho a mano, **no validado con un preflight oficial**. Pendiente: modo de documento CMYK, sangrado y marcas de corte, vincular objetos inteligentes
- [x] Bloque 19 — PDF de imprenta con sangrado (mm) y marcas de corte (Exportar → «PDF con sangrado y marcas de corte…»; ADR 0025). Pendiente: modo de documento CMYK, vincular objetos inteligentes
- [x] Bloque 20 — modo de documento CMYK (Editar → Documento en modo CMYK: vista de prueba permanente, colores imprimibles, PNG/JPG como se imprimen; píxeles siguen en RGB, ADR 0026, `.estudio` v21)
- [x] Bloque 21 — objetos inteligentes vinculados a un archivo externo (escritorio; recarga al enfocar la ventana, lista de rutas permitidas persistente en Rust; ADR 0027, `.estudio` v22). Pendiente: contenido editable como documento anidado, canales CMYK editables
- [x] Bloque 22 — Foto: curación puntual (J), pincel corrector (Q, Alt+clic origen) y ojos rojos (Y); ver `docs/paridad.md` (F2). Sin cambios de formato
- [x] Bloque 23 — Revelado: neblina, textura, grano, reducción de ruido y graduación de color (`.estudio` v23, ADR 0028; `docs/paridad.md` R1)
- [x] Bloque 24 — Vector: contorno de trazo, desplazar trazado, simplificar y tijeras en nodos (`pathops.ts`; `docs/paridad.md` V1). Sin cambios de formato
- [x] Bloque 25 — Video: modo de mezcla, recorte, croma y marcadores de clip (`.estudio` v24, ADR 0029; `docs/paridad.md` W1). Pendiente W1: congelar fotograma e invertir clip
- [x] Bloque 26 — Motion: recortar trazo y oscilación (`.estudio` v25, ADR 0030; `docs/paridad.md` A1). Lottie avisa de que no los exporta
- [x] Bloque 27 — UI: guías inteligentes (imán a bordes y centros de otros objetos al mover y redimensionar, `ui/snap.ts`; `docs/paridad.md` U1). Sin cambios de formato

## Ajustes de proyecto que quedaron fuera (2026-12-23)

No se ofrecen en «Crear proyecto» porque hoy no tendrían efecto. Los costos son estimaciones de tamaño, sin medir.

| Hueco                                                  | Qué falta                                                                                                                                                                    | Costo estimado                                      |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Color de 16 bits por canal                             | Todo el dibujo pasa por `canvas` 2D de 8 bits. Haría falta un motor propio de píxeles (WebGL2 o `float16`) para pintura, filtros, máscaras, ajustes, guardado y exportación. | Muy grande (XL): varias semanas y cambia el formato |
| Perfil de color por documento (Display P3, Adobe RGB…) | Lienzos en `display-p3`, conversión al importar, perfil incrustado al exportar y guardado por proyecto. Hoy solo se usa un `.icc` de CMYK para toda la app.                  | Grande (L); Display P3 solo, mediano (M)            |
| Proporción de píxel no cuadrada (anamórfico)           | Escalar vista, máscaras de video, exportación y medidas de clips con la proporción. Solo afecta a Video y Motion.                                                            | Mediano (M)                                         |
