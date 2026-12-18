# ADR 0012 — Reglas y guías en Foto

**Estado:** aceptada (2026-12-18)

## Contexto

Foto no tenía forma de alinear con precisión: sin reglas, guías ni imán.

## Decisión

- `StudioDocument.guides?: DocGuide[]` (`{id, axis: "x" | "y", pos}`; máximo 200, `pos` entero acotado al lienzo). Las guías son parte del proyecto (se guardan y se deshacen) pero no se exportan.
- Reglas superior e izquierda (`Rulers.tsx`): arrastrar desde una regla crea una guía; arrastrar una guía la mueve; soltarla fuera del lienzo la quita. Menú Editar: mostrar/ocultar y borrar todas.
- Imán (`snapRect` en `guides.ts`): con las reglas visibles, al mover una capa sus bordes y su centro se pegan a las guías, a los bordes del lienzo y a su centro (6 px de pantalla); las líneas activas se dibujan en rosa.
- Mostrar reglas es estado de sesión, no del documento.
- `.estudio` sube a **v10**; v4–v9 se abren sin migración (campo opcional). Al abrir se descartan las guías inválidas.

## Consecuencias

- Fuera de alcance: cuadrícula, guías por mesa, imán al dibujar selecciones o formas.
