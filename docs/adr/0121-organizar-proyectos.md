# ADR 0121 — Carpetas, etiquetas y búsqueda de proyectos por cliente

## Decisión

Organizar es un dato, no un movimiento de archivos: la app no mueve ni renombra nada en el disco de la persona.

- `document.info` (cliente, carpeta, etiquetas y fecha del cambio) viaja en el `.estudio`. Gana el cambio más reciente.
- Cada equipo lleva un índice de sus proyectos (IndexedDB `estudio-catalogo`). De ahí salen la pantalla «Proyectos y
  clientes», los filtros, la búsqueda sin acentos y los resultados de Ctrl/⌘ K.
- Quitar de Recientes un proyecto organizado o comentado lo deja en Proyectos; uno sin nada de eso se borra como antes.

## Límites

La lista solo incluye proyectos abiertos o creados en ese equipo. No recorre carpetas del disco ni de la nube. Las
carpetas son de un solo nivel.
