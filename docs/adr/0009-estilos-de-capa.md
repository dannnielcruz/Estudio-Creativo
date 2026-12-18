# ADR 0009 — Estilos de capa

**Estado:** aceptada (2026-12-18)

## Contexto

Foto necesitaba sombra, brillo y trazo editables al estilo Photoshop, sin tocar los píxeles de la capa y válidos para cualquier tipo de capa.

## Decisión

- `LayerBase.fx?: LayerFx` con `shadow`, `glow` y `stroke` opcionales; cada uno conserva sus valores aunque se apague (`enabled`).
- Se calculan al renderizar, no se guardan como imagen: la capa dibuja su contenido en un lienzo temporal, se le aplica la máscara y de esa forma salen los efectos (sombra y brillo con `shadowBlur`, trazo por dilatación de la silueta, trazo interior por dilatación del exterior recortado a la forma). Las capas recortadas a una base con estilos se recortan a la forma sin efectos.
- Los efectos se aplican debajo del contenido (trazo interior, encima). La opacidad y el modo de mezcla de la capa se aplican al conjunto.
- `.estudio` sube a **v7**; v4–v6 se abren y migran sin cambios de estructura. Un color o rango inválido es archivo dañado.
- Corrección asociada: los lienzos temporales reutilizados reinician su estado (mezcla, sombra, alfa) al reutilizarse.

## Consecuencias

- Fuera de alcance (ver `docs/brechas.md`): superposición de color/degradado, bisel, estilos que se copian entre capas, tamaño de efecto relativo a la resolución al escalar la imagen.
- Sombras y brillos que salen del documento se recortan en el borde del lienzo.
