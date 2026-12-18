# Buscador inteligente (Ctrl/⌘ K)

Un buscador global, instantáneo y sin internet. Encuentra herramientas, filtros, menús, ajustes, tamaños de proyecto, proyectos recientes y capas del proyecto abierto, desde cualquier espacio. Enter ejecuta la acción (y cambia de espacio si hace falta).

## Cómo «entiende» lo que escribes

Sin modelos ni servidores, en este orden:

1. **Normalización**: sin mayúsculas ni acentos, sin palabras vacías («hacer más grande la foto» → «grande foto»).
2. **Coincidencia exacta, por raíz y por prefijo** («filtros» ≈ «filtro», «desenfo» → desenfoque).
3. **Tolerancia a errores de escritura** (distancia de edición: «pinzel» → Pincel).
4. **Red de conceptos** (`search/concepts.ts`): grupos de palabras equivalentes en español e inglés y jerga de otras apps («quitar fondo» ≈ «remove background» ≈ «hacer transparente»).
5. **Palabras clave por comando**: cada comando trae sus sinónimos y nombres de Photoshop, Illustrator, Lightroom, Premiere, After Effects o Figma («content aware», «liquify», «pathfinder»…).
6. Un empuje pequeño por **uso reciente** y por pertenecer al espacio activo (se guarda en localStorage, nunca sube de nivel a una coincidencia mejor).

Esto es una capa léxica/semántica ligera (≈ 0 KB de modelo). No se incluyen embeddings precalculados: el índice actual es pequeño y la red de conceptos cubre las paráfrasis habituales; si el catálogo crece mucho, se puede añadir como un paso 7 sin cambiar la API.

## Añadir comandos (para quien amplíe la app)

```ts
// apps/desktop/src/search/commands/mi-tema.ts  (e importarlo en commands/index.ts)
import { defineCommands } from "../registry";
defineCommands([
  {
    id: "foto.mi-funcion",
    title: "Mi función…",
    hint: "Qué hace",
    group: "Imagen",
    space: "foto",
    needsDoc: true,
    keywords: "sinónimos, paráfrasis y nombres en otras apps",
    run: () => miAccion(),
  },
]);
```

- `id` único (el registro lanza error si se repite); `space` + `needsDoc` hacen que el comando cambie al espacio correcto antes de ejecutarse.
- Comandos dinámicos (capas, recientes): `defineProvider(() => Command[])`.
- Si una palabra nueva debe equivaler a otras, añade una línea en `concepts.ts`.
- Los grupos de `commands/spaces.ts` son atajos temporales a funciones sin comando propio: cuando una gane el suyo, muévela.
- Las pruebas de `search.test.ts` fijan consultas reales → comando esperado; añade una por cada función nueva.

## Pruebas

`pnpm -F @estudio/desktop test` (motor y registro) y `e2e/buscador.spec.ts` (atajo, paráfrasis, ejecución, cambio de espacio, sin proyecto).
