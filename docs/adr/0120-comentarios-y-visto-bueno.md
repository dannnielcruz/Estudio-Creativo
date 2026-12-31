# ADR 0120 — Comentarios y visto bueno dentro del proyecto

## Decisión

Los comentarios viajan dentro del `.estudio` (`document.review`, v63). No hay servidor: el equipo se pasa el archivo
o lo comparte por una carpeta en la nube.

- Cada comentario guarda autor, fecha, espacio, capa o punto señalado, respuestas y resuelto. El visto bueno guarda una
  huella del diseño: si el diseño cambia, se avisa que se dio sobre una versión anterior.
- **Juntar copias:** se unen por id. Borrar deja una marca (no reaparece al juntar), el «resuelto» más reciente gana y
  el orden en que se juntan no cambia el resultado. «Juntar de otra copia…» solo trae comentarios, nunca diseño.
- Al abrir un archivo, lo comentado en este equipo que el archivo no traía se conserva y se avisa. Si la carpeta en la
  nube tiene una copia distinta, sus comentarios se juntan antes de sobrescribirla.
- Comentar no entra en deshacer, y deshacer o restaurar una versión no quitan comentarios.
- No salen en ninguna exportación.
- Los agentes leen los comentarios y usan `comment.add` y `comment.reply` en su copia, firmados como agente. No pueden
  resolver, borrar ni dar el visto bueno.

## Límites

El nombre con el que se firma es el que cada quien escribe; no hay cuentas. En Revelado se comenta sobre el proyecto o
una capa, sin marcar un punto en la foto. Contenido y Marca, sin puntos.
