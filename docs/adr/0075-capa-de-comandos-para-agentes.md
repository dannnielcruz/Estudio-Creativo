# 0075. Capa de comandos para agentes: una sola definición en TypeScript

Estado: aceptada (prototipo de esquemas, fase 1 del MCP).

## Contexto

Los agentes (empezando por Sky) no pueden tocar el estado de la app directamente. Piden comandos que la app valida
y aplica. El diseño aprobado pone los comandos en TypeScript, junto al modelo del documento, y un puente delgado en
Rust que solo transporta. Los dos lados tienen que entender el mismo contrato.

## Decisión

- `packages/commands/src/schema.ts` es la única definición (zod, objetos estrictos).
- De ella se genera `packages/commands/schema/*.schema.json` (JSON Schema 2020-12), que se guarda en el repositorio.
  Una prueba falla si queda desactualizado. Se regenera con `pnpm --filter @estudio/commands schema`.
- Rust lee ese archivo; no define tipos propios de los comandos. `packages/commands/fixtures/requests.json` son
  casos que TypeScript (`schema.test.ts`) y Rust (`command_schema.rs`) deben aceptar y rechazar igual.
- Una petición es una transacción con revisión esperada, clave de idempotencia y modo de prueba (`dryRun`).
- Los largos de texto se cuentan en caracteres Unicode en ambos lados.

## Reglas de ejecución

- Todo o nada: si un comando falla, no se aplica ninguno.
- La clave de idempotencia se mira antes que la revisión; `dryRun` no la gasta. Se recuerdan las últimas 200.
- Una capa bloqueada solo admite mostrar u ocultar. Un reorden que separe un grupo se rechaza.
- La revisión sube sola cuando el documento ya no es el que se vio; la app la empieza en la hora de arranque.
- Con un gesto a medias, en solo lectura o en una ventana espejo se responde `not_available`.
- Cada petición aplicada es una entrada de historial con su autor.

## Archivo de propuesta

`.estudio-propuesta` (`proposal.ts`) es un zip con `manifest.json`, `commands.json` y `signature.ed25519`, y nada más.
Es entrada no confiable: límites contados sobre los bytes reales, lista cerrada de entradas, firma Ed25519 contra la
clave guardada al emparejar (el nombre del autor sale de ahí), caducidad de 7 días y misma versión de `.estudio`.
Se aplica solo si las capas que toca siguen con la misma huella.

El diseño preveía imágenes dentro de la propuesta. Ningún comando las usa todavía, así que no se admiten: cuando
exista uno, se añaden con sus límites (200 recursos de 100 MB, 512 MB en total). `@noble/ed25519` firma igual en
cualquier sistema, sin depender de lo que traiga cada vista web.

`capabilities.ts` es el inventario de lo que un agente puede pedir y lo que sigue siendo solo de la interfaz.

## Alcance de este prototipo

Contrato, validación y ejecución sobre el documento (`execute.ts`). No hay puente ni permisos, La app ya puede aplicarlos (`runAgent` en `store.ts`), pero nada externo lo llama todavía.
La dependencia `jsonschema` de Rust es solo de pruebas y no entra en los instaladores.

Comandos incluidos: renombrar, mostrar u ocultar, opacidad, modo de mezcla, posición, orden y alta de texto.
Todo lo demás sigue siendo **solo de la interfaz**.

## Pendiente

- Puente local y permisos, que son quienes llamarán a `runAgent`.
- Pantalla de propuestas (ver antes y después, aplicar, descartar) y emparejamiento.
- La versión v0.1.6 se probó en una Mac real. En Windows no se ha probado en un equipo real (Dani decidió
  avanzar el 28 de diciembre de 2026 y corregir lo que aparezca).
