# ADR 0007 — Contenido (redes e íconos) y kit de marca

- Estado: aceptada (2026-12-18)
- Contexto: Dani pidió herramientas para marketing y marca: publicaciones para redes (galería de plantillas por plataforma, un diseño en todos los tamaños, carruseles, zonas seguras, exportación por lotes), creación de íconos (cuadrículas, vista de píxeles de 16 a 1024, conjuntos para iOS, Android, macOS, Windows y web, hoja SVG) y un kit de marca (logotipos, colores, tipografías) reutilizable en todos los espacios. La [ADR 0001](0001-integracion-de-espacios.md) exige no fragmentar el modelo: un espacio nuevo no puede traer su propio formato de dibujo.

## Decisión

### 1. Dónde vive cada cosa

| Función                                            | Espacio                                                 | Por qué                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Kit de marca (logotipos, colores con rol, fuentes) | **Marca** (pestaña «Kit de marca»)                      | Marca ya es el espacio de colores e identidad. El kit es dato compartido, no una pantalla: lo leen Contenido, Foto y Vector.                                                                                                                                                                                             |
| Publicaciones para redes, carruseles, lotes        | **Contenido** (espacio nuevo, pestaña «Redes sociales») | No es edición de imagen (Foto) ni dibujo (Vector) ni diseño de interfaz (UI/Web): es **producir y distribuir** muchas piezas desde un mismo diseño. Su flujo (elegir plataforma, plantilla, tamaños, exportar un lote) no cabe en ninguna barra de herramientas existente sin ensuciarla.                                |
| Íconos de app y de interfaz                        | **Contenido** (pestaña «Íconos»)                        | El **dibujo** del ícono se hace en Vector, que ya tiene pluma, formas, alineado y mesas. Lo que falta no es dibujar sino la cuadrícula, la vista de píxeles y los conjuntos por plataforma; son el mismo tipo de trabajo que el lote de redes («preparar y entregar»). Por eso comparten espacio y no se creó un noveno. |

Alternativas descartadas: meter redes en UI/Web (confunde «diseñar una pantalla» con «publicar una pieza»), meter íconos como un modo de Vector (el panel de Vector ya está lleno y los conjuntos por plataforma no son dibujo) y crear dos espacios nuevos (Redes e Íconos), que habría subido el switcher a nueve pestañas para dos flujos pequeños.

### 2. Modelo: nada de formato de dibujo propio

- Una publicación, una diapositiva o un ícono son **una mesa (`artboards`) con sus capas (`layers`)** del documento común. Foto, Vector y Motion las ven y las editan igual que cualquier otra mesa. Contenido no guarda copias del dibujo.
- Dos _slices_ opcionales nuevos, registrados en `SPACE_SLICES` (ADR 0001 §4–5), con su `normalize*` estricto:
  - `doc.brand` (`BrandKit`: `name`, `colors[{id,name,value,role?}]`, `fonts{heading,body}`, `logos[{id,name,assetId,variant}]`). Los logotipos son **assets del documento**: viajan dentro del `.estudio` como cualquier imagen (`pruneAssets` los conserva aunque ninguna capa los use). Un rol (principal, secundario, acento, claro, oscuro) solo lo tiene un color.
  - `doc.content` (`ContentData`: `carousels[{id,name,formatId,slideIds}]`, `icons[{id,name,artboardId,template}]`). Solo **referencias** a mesas y a plantillas; al abrir, las que apuntan a una mesa que ya no existe se descartan.
- No se subió `FILE_VERSION`: ambos campos son opcionales y el paquete v4 ya serializa el documento completo. Riesgo asumido y dicho con claridad: una build **anterior** a esta abriría el proyecto (mesas y capas se ven igual) pero no conoce `brand` ni `content`, así que los descartaría si guardara encima. Hoy no hay compilaciones anteriores en uso con el formato v4; si eso cambia antes de publicar, el remedio es subir `FILE_VERSION` a 5 (la build vieja lo abriría en solo lectura, ADR 0001 §5.6–5.7).
- Lo efímero (plataforma elegida, mesa seleccionada, zonas seguras visibles, tamaños marcados, escala de exportación) vive en `contentStore.ts`, no en el documento (ADR 0001 §2).

### 3. Lógica pura en `packages/document/src/content/`

Formatos y zonas seguras (`formats.ts`), plantillas (`templates.ts`), redimensión, carruseles y lote (`social.ts`), cuadrículas y archivos por plataforma, `.ico`, `.icns`, hoja SVG (`icons.ts`), `.zip` (`zip.ts`) y kit (`brand.ts`). Son funciones `StudioDocument → StudioDocument` con pruebas; el navegador solo aporta el rasterizado (`apps/desktop/src/content/`).

- **Plantillas con el kit**: cada una es una función que dibuja capas normales (formas y texto) usando los roles de color y las tipografías del kit. Se evaluó guardar plantillas como datos JSON; se descartó porque las composiciones adaptan tamaños de letra y posiciones al formato y eso es código. Al cambiar el kit, las plantillas **nuevas** usan los valores nuevos; las ya creadas no se recolorean solas (decisión consciente: no sobrescribir trabajo a mano).
- **Un diseño en todos los tamaños** (`resizeToFormats`): las posiciones se reparten en proporción entre las zonas seguras de origen y destino y los tamaños escalan con el factor menor. Así nada se encima y lo que estaba dentro de la zona segura sigue dentro (hay una prueba sobre los 15 formatos). Los fondos que cubren la mesa la cubren también en el destino. Es un punto de partida: el reacomodo no sustituye el ojo humano.
- **Íconos**: cada plantilla declara tamaño, máscara y guías en fracciones del lado; las guías se dibujan como superposición y **no son capas**, así que nunca se exportan.

### 4. Límites asumidos (honestidad de alcance)

- Tipografías: pilas de fuentes que ya traen Mac y Windows; no se incrustan archivos de fuente.
- Las zonas seguras y los márgenes de plataforma son **orientativos**; las plataformas los cambian. Cada formato lleva su nota.
- La medida del texto en plantillas y en la redimensión es una estimación (el paquete es puro); el lienzo real mide con el navegador. Las pruebas dejan 2–3 % de tolerancia.
- Android adaptable: se exporta primer plano (sin la forma de fondo a pantalla completa) y el color de fondo; no hay capa monocromática (Android 13) todavía.
- Los carruseles son diapositivas independientes; no hay modo panorámico continuo.

## Consecuencias

- (+) Cualquier pieza de Contenido se puede afinar en Vector o Foto sin conversión; deshacer y guardar funcionan igual que en todo el proyecto.
- (+) El kit se define una vez y lo usan Contenido, los puntos de color de Foto y Vector y la tipografía del texto de Foto.
- (+) Agregar plataformas o plantillas es agregar una fila o una función con prueba.
- (−) El switcher llega a ocho espacios; la barra compacta (solo la pestaña activa con nombre) pasa a activarse por debajo de 1720 px.
- (−) UI/Web sigue con su propia paleta de Marca (`ui.styles.brand`); unificarla con `doc.brand` queda pendiente.
