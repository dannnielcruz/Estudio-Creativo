# ADR 0041 — Reglas y guías en todos los espacios y herramienta Regla

**Estado:** aceptada (2026-12-18)

## Contexto

Las reglas con guías arrastrables e imán existían solo en Foto. Photoshop, Illustrator, Figma, After Effects y Affinity las tienen en todos sus lienzos, además de una herramienta para medir distancia y ángulo (Regla de Photoshop, Medir de Illustrator). Dani preguntó si existía la regla.

## Decisión

- **Ctrl/⌘ R** muestra u oculta reglas y guías en Foto, Vector, UI y Motion (misma preferencia `showRulers`). Las guías viven en `doc.guides` (ya existía en `.estudio`, sin cambio de versión).
- Arrastrar desde una regla crea una guía; arrastrar una guía la mueve; llevarla de vuelta a la regla la quita (en Foto y Motion, sacarla del lienzo). Todo en un paso de historial.
- En Vector y UI las guías son libres (lienzo infinito, `addGuide(..., free)`); en Foto y Motion siguen limitadas al tamaño del documento.
- **Imán:** al mover formas en Vector, la caja de la selección se pega a las guías y a los bordes y centro de la mesa (`snapRect`); en UI las guías se suman a los blancos del imán de nodos; en Motion la posición de la capa se pega a las guías (solo sin padre rotado).
- Reglas compartidas (`components/Rulers.tsx`, `guideDrag.ts`): en Motion van alrededor del fotograma; en UI y Vector siguen la vista.
- **Herramienta Regla** (Mayús+I, Foto y Vector): arrastrar mide distancia, ángulo (0° a la derecha, positivo hacia arriba), ΔX y ΔY; Mayús ajusta a 45°. La medida (`measureStore.ts`) se queda en pantalla mientras la herramienta está activa.
- **Ocultar guías** (Ctrl/⌘ ;) y **bloquear guías** (Ctrl/⌘ Alt ;), en Foto, Vector, UI y Motion y en el menú Vista de cada modo. Son preferencias de la sesión (`guideStore.ts`), no se guardan en el documento; las guías ocultas no atraen y crear una guía nueva las vuelve a mostrar.
- Registrado en el buscador y en la lista de atajos.

## Consecuencias

- No hay unidades distintas del píxel, ni origen de regla movible, ni guías por mesa de trabajo, ni guías de columnas/márgenes.
- La medida no se guarda en el documento ni se muestra en el panel Información (pendiente).
