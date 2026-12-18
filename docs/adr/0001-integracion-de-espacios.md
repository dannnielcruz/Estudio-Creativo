# ADR 0001 — Cómo se integra cada espacio al documento compartido

- Estado: aceptada (2026-12-17)
- Contexto: Foto, Vector, Revelado, Video, Motion, UI/Web y Marca trabajan sobre **un solo proyecto**. Hasta ahora cada espacio agregó su propio campo opcional y su propia convención; el riesgo es terminar con mini-apps que comparten archivo pero no modelo.

## Decisión

### 1. Qué vive en el documento (`StudioDocument`, paquete `@estudio/document`)

Todo lo que el usuario puede perder si no se guarda, y todo lo que otro espacio podría necesitar leer:

| Capa del modelo                       | Campo                                                      | Dueño                                                                                                                                                                                                                                                                                               |
| ------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lienzo y contenido común              | `width/height/background`, `layers`, `artboards`, `assets` | todos (Foto, Vector, Revelado los editan; Motion/Video/UI los consumen)                                                                                                                                                                                                                             |
| **Línea de tiempo común**             | `timeline: { fps, media, tracks, comps, activeComp }`      | Video y Motion. Un solo reloj, un solo catálogo de medios (metadatos; los bytes viajan aparte), las pistas de clips (`tracks`) y las composiciones con animación por capa (`comps`). `getVideo(doc)` y `getMotion(doc)` son vistas sobre este mismo objeto; no existen `doc.video` ni `doc.motion`. |
| Datos propios de un espacio (_slice_) | `ui` (nodos, páginas, componentes, prototipo)              | UI/Web (ver 1c)                                                                                                                                                                                                                                                                                     |

Reglas:

- Un slice **referencia** entidades comunes por id (capas, assets, medios, paletas de Marca); nunca las copia. Motion anima capas de `layers`; UI vincula estilos a las paletas de Marca; Video lee `timeline.media`.
- Un slice contiene solo datos serializables y funciones puras sobre `StudioDocument -> StudioDocument` (en `packages/document`, con pruebas). Sin referencias a DOM, Canvas ni stores.
- `timeline` sustituyó al placeholder `{fps,duration,tracks}` y a los campos `doc.video`/`doc.motion`. Formato `.estudio`: v1–v3 eran un JSON; desde v4 es un paquete zip (ver [ADR 0003](0003-formato-de-proyecto-paquete.md)). v1–v3 se migran automáticamente al abrir (`readTimeline` en `project/check.ts`, con pruebas).
- Honestidad de alcance: clips (Video) y animación por capa (Motion) comparten contenedor, reloj, medios y motor de fotogramas clave, pero siguen siendo dos formas de dato distintas (un clip ocupa un tramo de pista; una capa se anima dentro de una composición). Unificar eso en un solo tipo no aporta hoy; se reevaluará cuando un espacio necesite mezclar ambos.

### 1b. Motor de fotogramas clave único

`packages/document/src/keyframes.ts` es el único motor de animación (Keyframe, suavizados Bézier, interpolación de números y colores, alta/baja de fotogramas). Motion lo usa para capas y Video para propiedades de clips (opacidad, escala, posición, rotación; `VClip.keys`). Un espacio nuevo que necesite animar valores usa este motor; no escribe otro.

### 1c. Por qué `doc.ui` queda como estructura propia

UI/Web describe un grafo **espacial** (frames, páginas, componentes, prototipo), no uno temporal. Forzarlo dentro de pistas/clips no aportaría un modelo común, solo indirección. Comparte con el resto lo que sí es común: `assets`, paletas de Marca y (si se anima un prototipo) el motor de fotogramas clave.

### 2. Qué vive en stores de interfaz (`apps/desktop`, zustand)

Todo lo efímero o específico de este equipo: herramienta activa, selección, zoom/pan, cabezal y reproducción, paneles abiertos, caches de bitmaps/miniaturas, `blob:` URLs de medios (IndexedDB), progreso de exportación. Si al reabrir el proyecto no debería restaurarse tal cual, no va en el documento.

Un store de espacio **nunca** guarda una copia del documento ni de partes de él; lee `useApp.getState().doc` y escribe con `commit`/`preview`.

### 3. Historial único

Hay **un** `History<StudioDocument>` (en `store.ts`) para todo el proyecto. Cada edición de cualquier espacio pasa por `commit(label, fn)` (o `preview` + `commit` para arrastres) y produce un snapshot inmutable. Consecuencias: deshacer/rehacer funciona entre espacios, y cambiar de espacio no cierra ni recarga nada. Los espacios no mantienen pilas de deshacer propias.

### 4. Registro de espacios

`packages/document/src/spaces.ts` (`SPACE_SLICES`) lista cada slice propio (`ui`, y desde la [ADR 0006](0006-contenido-y-kit-de-marca.md) `brand` y `content`) con su validador; lo temporal se valida en `migrateTimeline`. `parseDocument` recorre ese registro, así que agregar un espacio no exige tocar el lector de archivos.

### 5. Qué debe cumplir un espacio nuevo

1. Si guarda datos: un slice opcional en `StudioDocument`, un `normalize*` estricto (nunca confiar en el archivo) y su entrada en `SPACE_SLICES`.
2. Todo cambio por `commit`/`preview`; prohibido `setState` directo sobre el documento.
3. Estado efímero en su store; nada de copias de capas/medios en el documento del slice.
4. Reusar lo común: `layers`, `assets`, `timeline.media`, paletas de Marca, el `Icon` único (`components/Icon.tsx`) y los tokens de `tokens.css`.
5. Pruebas unitarias del modelo (ida y vuelta de guardado incluida) y E2E del flujo que toca. Sin E2E no se fusiona.
6. Cambiar el formato de archivo implica subir `FILE_VERSION` y escribir la migración con su prueba.
7. Una versión vieja de la app nunca debe descartar lo que no entiende (ver ADR de formato de proyecto, fase 2).

## Flujo de ramas

- `main` siempre verde (typecheck, pruebas, build) y siempre liberable.
- Una rama por cambio: `claude/<tema>`; se abre PR contra `main`.
- Los PR que tocan archivos compartidos (`types.ts`, `serialize.ts`, `store.ts`, `Icon.tsx`, `App.tsx`) se fusionan **de uno en uno**; el siguiente se rebasa sobre `main` antes de fusionar y se vuelve a correr CI.
- Fusión por _squash_; el mensaje cuenta el qué y el porqué.
- Ningún PR se fusiona sin pruebas del flujo que toca, CI en verde y la documentación (README / ADR) al día.
- Cambios en `src-tauri` (seguridad, firma) van en PR aparte de los de interfaz.

## Consecuencias

- (+) Un solo reloj, un solo catálogo de medios y un solo contenedor temporal; Motion y Video no pueden divergir en fps ni duplicar medios.
- (+) Sumar espacios es mecánico y revisable con la lista del punto 5.
- (−) Cambiar `timeline` toca a todos los espacios; por eso es el único contrato común y se mantiene mínimo.
- Pendiente (otras fases): medios dentro del paquete `.estudio`, formato zip versionado.
