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

## Alcance de este prototipo

Solo contrato y validación. No hay puente, permisos ni ejecución de comandos, y la app no lo usa todavía.
La dependencia `jsonschema` de Rust es solo de pruebas y no entra en los instaladores.

Comandos incluidos: renombrar, mostrar u ocultar, opacidad, modo de mezcla, posición, orden y alta de texto.
Todo lo demás sigue siendo **solo de la interfaz**.

## Pendiente

- Ejecutar los comandos sobre `StudioDocument`, con revisión, autor en el historial e idempotencia.
- La versión v0.1.6 se probó en una Mac real. En Windows no se ha probado en un equipo real (Dani decidió
  avanzar el 28 de diciembre de 2026 y corregir lo que aparezca).
