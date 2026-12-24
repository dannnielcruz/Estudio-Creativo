# ADR 0066 — Guardar de verdad antes de instalar una actualización

## Contexto

En Mac y Windows el diálogo prometía guardar antes de reiniciar, pero el actualizador instalaba y reiniciaba
sin esperar al autoguardado; en Windows el instalador puede cerrar la app dentro de la propia instalación.
En Android se llamaba a `flush()`, que vuelve sin guardar si hay un trazo o un guardado en curso. Al volver,
el proyecto no se reabría.

## Decisión

1. Primero se descarga y después se guarda, justo antes de instalar.
2. Rust (`update_prep.rs`) pregunta a **todas las ventanas**, dos veces. Cada una guarda el proyecto actual y
   los de sus pestañas (`saveAll`, que espera trazo y guardado en curso) y contesta `ok`, `busy` o `error`.
3. Solo se instala si todas contestan `ok`. Con un trabajo en curso se ofrece esperar y se vuelve a preguntar
   al terminar. Con un error o sin respuesta no se instala y se explica.
4. Mientras se instala, una pantalla de espera impide cambios que ya no entrarían en el guardado.
5. Al arrancar se reabren las pestañas, la activa en su modo. El archivo `.estudio` en disco conserva su
   permiso una sola vez, para que «Guardar» siga escribiendo en él.

En Android el mismo `saveAll` y la misma lista de trabajos en curso; la tarjeta espera a que terminen.

## Consecuencias

- Todo trabajo largo nuevo debe marcarse con `beginTask`/`withTask` (`src/busy.ts`) o sumarse a `runningTasks`.
- El salto **desde** la 0.1.4 usa todavía el código anterior: hay que guardar y cerrar los proyectos antes.
- No se restauran las ventanas secundarias ni el historial de deshacer.
