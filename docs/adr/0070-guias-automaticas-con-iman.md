# 0070. Guías automáticas con imán

Fecha: 2026-12-28

## Contexto

Cada modo tenía su propio imán: Foto y Vector solo al borde y centro del lienzo, UI/Web contra otros objetos, y
Motion ninguno al mover capas (la condición que lo activaba nunca se cumplía). En la tablet el imán costaba de usar:
alcance fijo de 8 px pensado para ratón, sin histéresis (un par de píxeles de temblor al soltar lo deshacían), medido
sobre la caja completa de una imagen (incluido su margen transparente) y sin contar el giro.

## Decisión

- Una sola lógica pura en `packages/document/src/snap.ts`: bordes y centros contra objetos, lienzo, mesas, guías y
  cuadrícula, y separaciones iguales. Los lienzos la usan a través de `apps/desktop/src/snapping.ts` y dibujan con
  `SnapOverlay`.
- Alcance en px de pantalla según la entrada: ratón 8, lápiz 12, dedo 16. Lo atrapado aguanta hasta 1,6 veces eso.
- Las imágenes y trazos se alinean por sus píxeles visibles; los objetos girados, por la caja que se ve.
- El interruptor existente (⌘⇧; y menú Vista) apaga las guías automáticas en todos los modos y se recuerda en el
  equipo. Las guías propias y la cuadrícula siguen atrayendo. Mantener Ctrl/⌘ al arrastrar lo suspende.

## Límites

Al cambiar de tamaño solo UI/Web tiene imán. Video no mueve objetos sobre la vista previa.
