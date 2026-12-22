# ADR 0039 — Foto: grupos de capas con opacidad, mezcla y plegado

**Estado:** aceptada (2026-12-19)

## Contexto

Photoshop, Affinity, GIMP y Krita organizan las capas en grupos que se pliegan y tienen visibilidad, opacidad y modo de mezcla propios. En Estudio solo existía `groupId` (Vector), sin datos de grupo y sin selección múltiple en el panel de capas de Foto.

## Decisión

- El modelo sigue siendo plano: los miembros de un grupo son las capas con el mismo `groupId`, **contiguas** en la pila. Los datos del grupo viven en `doc.groups?: LayerGroup[]` (`id`, `name`, `collapsed`, `visible`, `opacity`, `blendMode`). Un grupo sin entrada usa los valores por defecto, así que los grupos de Vector siguen funcionando. Sube el `.estudio` a **v30**; al cargar se descartan grupos sin miembros y se sanean los valores.
- Render: un grupo con opacidad o mezcla propias, u oculto, se compone aparte (lienzo temporal) y se dibuja como una sola capa; si es «normal», 100 % y visible, sus capas se dibujan sueltas como antes. Las capas de un grupo oculto no se eligen al hacer clic en el lienzo.
- Panel de capas: elegir varias con **Ctrl/⌘ + clic** o **Mayús + clic**; botones y **Ctrl/⌘ G** agrupan, **Ctrl/⌘ ⇧ G** desagrupan (también en el menú Capa y el buscador). La cabecera del grupo tiene flecha de plegar, ojo, nombre (doble clic renombra) y, al elegirla, controles de opacidad y mezcla del grupo. Arrastrar una capa junto a un miembro la mete en el grupo; junto a una suelta, la saca.
- La herramienta Mover desplaza juntas las capas elegidas y las de su grupo.
- Plegar y la opacidad en vivo no crean pasos de historial; el resto sí.
- Las guías dejan de recortarse al tamaño del documento al cargar (ahora pueden ser libres en Vector y UI).

## Consecuencias

- Sin grupos anidados, sin grupos con máscara ni efectos de capa propios, sin «pasar a través» (modo de mezcla de grupo de Photoshop). La exportación SVG de Vector ignora opacidad y mezcla del grupo.
