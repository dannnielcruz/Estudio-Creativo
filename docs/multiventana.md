# Varias ventanas y varios proyectos

Estudio Creativo puede abrir **el mismo proyecto en dos ventanas** (cada una en su propio modo) y **copiar capas entre proyectos abiertos** en ventanas distintas. Decisiones de fondo: [ADR 0056](adr/0056-multiventana-y-multipantalla.md).

## Cómo se usa

- **Ventana → Abrir otra ventana en …** (barra superior): abre una ventana nueva con el proyecto actual en el modo que elijas. Arrástrala a otro monitor como cualquier ventana.
- Las dos ventanas editan **el mismo documento**: lo que cambias en una aparece en la otra (los arrastres, a ~8 veces por segundo; los trazos de pintura, al soltar). Deshacer y rehacer valen para el proyecto entero, no para una ventana.
- Cada ventana conserva lo suyo: modo, herramienta, zoom, selección y paneles.
- El número junto a «Ventana» indica cuántas ventanas tiene el proyecto.
- **Dos proyectos**: abre cada uno en su ventana. En la que tiene las capas, **Ventana → Enviar capas a «Proyecto»** copia las capas elegidas, o **arrastra la capa del panel hasta soltarla sobre la otra ventana**. Llegan con sus medios, su grupo y sus símbolos, con ids nuevos; el origen no cambia. Es copiar elementos, no unir proyectos.

## Cómo está hecho

| Pieza                                                       | Archivo                                 |
| ----------------------------------------------------------- | --------------------------------------- |
| Diferencia y aplicación de parches por capa (puro, probado) | `packages/document/src/sync.ts`         |
| Copiar capas entre documentos (puro, probado)               | `packages/document/src/transfer.ts`     |
| Canal: eventos de Tauri o `BroadcastChannel`                | `apps/desktop/src/multiwin/channel.ts`  |
| Sesión: anfitrión/espejo, latido, relevo                    | `apps/desktop/src/multiwin/session.ts`  |
| Envío y arrastre entre proyectos                            | `apps/desktop/src/multiwin/xfer.ts`     |
| Comando que abre la ventana (Rust)                          | `apps/desktop/src-tauri/src/windows.rs` |
| Ganchos en el store (`syncHooks`, `remote`)                 | `apps/desktop/src/store.ts`             |

- **Anfitrión**: la ventana donde empezó la sesión. Tiene el historial, el autoguardado y la lista de recientes. Las demás son **espejos**: aplican su edición al instante, la proponen como parche y reciben el flujo ordenado.
- **Si el anfitrión se cierra** (o deja de dar señales 6,5 s), la ventana viva con el id menor toma el relevo: pasa a guardar y empieza un historial nuevo desde el estado actual (se pierde la pila de deshacer anterior, no el trabajo).
- **Conflictos**: dos ventanas que tocan capas o secciones distintas se fusionan. Si tocan la misma capa a la vez, gana el último cambio.
- `.estudio` no cambia (sin subir versión).

## Pruebas

- `packages/document/src/sync.test.ts`, `transfer.test.ts`; Rust: `windows::tests`.
- `e2e/multiventana.spec.ts` (dos páginas del mismo contexto de Playwright con `BroadcastChannel`): edición cruzada, deshacer global, fusión por capa, trazo de pintura, relevo del anfitrión, proyecto inexistente, copia entre proyectos (menú y arrastre).
- **No cubierto por CI**: el transporte real de Tauri (eventos entre webviews) y mover la ventana entre monitores. Prueba de humo manual en Mac y Windows.

## Límites

- Lienzos muy grandes (> ~40 MP): el trazo tarda en verse en la otra ventana (se envía el PNG de la capa). Mejora prevista: enviar el parche rectangular.
- Copiar entre proyectos: capas de Foto/Vector/Revelado. Mesas de UI, clips de Video y símbolos como objeto propio van en un bloque siguiente.
- El arrastre entre ventanas compara posiciones de pantalla; con monitores de densidades distintas puede fallar el punto exacto: el menú «Enviar capas a…» siempre funciona.
- Android: Tauri móvil tiene una sola ventana; ahí aplica el bloque C (segunda pantalla).
