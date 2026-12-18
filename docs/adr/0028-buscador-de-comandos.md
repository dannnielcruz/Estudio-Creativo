# ADR 0028 · Buscador global de comandos

**Estado:** aceptado

## Contexto

La app crece en funciones y espacios; la gente no siempre sabe cómo se llama lo que busca (usa paráfrasis o nombres de otras apps).

## Decisión

- Registro central (`search/registry.ts`) de comandos con título, descripción, palabras clave es/en y acción; módulos por tema que llaman `defineCommands`.
- Motor propio, puro y offline (`search/engine.ts`): normalización, raíces, tolerancia a erratas y red de conceptos (`concepts.ts`). Sin dependencias nuevas.
- UI como diálogo (`Palette.tsx`) con tokens de «Tinta y luz»; atajo Ctrl/⌘ K también con foco en un campo; botón «Buscar» en la barra superior.
- Los menús existentes de Foto se reflejan en comandos propios (hay duplicación deliberada: la etiqueta del menú y las palabras clave tienen necesidades distintas).

## Consecuencias

- No cambia el formato `.estudio`.
- Sin embeddings: más simple y sin peso; las paráfrasis fuera de la red de conceptos y de las palabras clave no se encuentran. Se amplía editando datos, no código.
