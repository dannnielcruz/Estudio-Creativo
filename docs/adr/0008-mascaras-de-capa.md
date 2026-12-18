# ADR 0008 — Máscaras de capa y recorte

**Estado:** aceptada (2026-12-18)

## Contexto

Foto necesitaba edición no destructiva al estilo Photoshop: ocultar partes de una capa sin borrar píxeles y recortar una capa a la forma de otra. Las capas de pintura, texto, formas y trazados comparten `LayerBase`.

## Decisión

- `LayerBase.mask?: LayerMask` y `LayerBase.clip?: boolean` (opcionales). La máscara es un asset PNG cuyo **alfa** es la visibilidad; así reutiliza el almacén de versiones por parches de la pintura (ADR 0004), el guardado en `assets/` y el límite de tamaño de imagen.
- La caja de la máscara es **relativa al origen de la capa** (siempre enlazada): mover, recortar el lienzo o cambiar el tamaño de imagen la arrastran sin código extra (`scaleLayerGeometry` la escala).
- `outside: 0 | 255` define qué pasa fuera de la caja (máscaras «mostrar todo» o «ocultar todo» siguen siendo válidas si la capa crece).
- `clip` recorta la capa a la forma (con su máscara) de la capa base de debajo: la primera sin `clip` hacia abajo.
- El render compone por capa en un lienzo temporal del tamaño del documento solo cuando hay máscara o recorte; las demás capas siguen el camino rápido.
- `.estudio` sube a **v6**; v4 y v5 se abren y migran (sin cambios de estructura). Una `mask` sin su imagen es archivo dañado.

## Consecuencias

- Pintar en la máscara usa el mismo pincel/degradado: claro muestra, oscuro oculta.
- Fuera de alcance (ver `docs/brechas.md`): máscaras desenlazadas, máscaras de vector con trazado, refinar bordes.
- Los efectos de Motion que transforman la capa entera la recortan al tamaño del documento si lleva máscara.
