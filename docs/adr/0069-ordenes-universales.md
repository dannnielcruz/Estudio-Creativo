# 0069. Órdenes universales: las mismas teclas en todos los modos

Fecha: 2026-12-28. Estado: aceptada.

## Contexto

Cada modo atendía el teclado por su cuenta, así que lo que funcionaba en Vector (elegir varios objetos con Mayús, por ejemplo) no existía en Foto, y en UI ni siquiera había «seleccionar todo» ni copiar y pegar.

## Decisión

- Una sola tabla (`shortcuts/universalDefs.ts`) declara las teclas y en qué modos valen; `commands/universal.ts` dice cómo se hace en cada modo. Los lienzos ya no escuchan esas teclas.
- Foto y Vector comparten capas, así que comparten órdenes (`commands/layerCommands.ts`) y portapapeles de capas. UI / Web trabaja sobre nodos (`commands/uiCommands.ts`).
- Donde dos convenciones chocan se sigue a Adobe y se conserva el alias del modo:
  - `⌘A` en Foto selecciona el lienzo (píxeles); `⌘⌥A` selecciona todas las capas en cualquier modo.
  - `⌘J` duplica en todos; en UI `⌘D` sigue duplicando (Figma) y por eso allí se deselecciona con `⇧⌘A` o `Esc`.
  - Bloquear y ocultar usan `⇧⌘L` y `⇧⌘H` (Figma), porque `⌘/` ya abre la lista de atajos.
- En el lienzo de Foto: Mayús o `⌘`+Mayús + clic suma o quita capas, `⌘` + clic elige la de debajo, y arrastrar desde un hueco dibuja un recuadro. Mover, alinear con flechas, opacidad, duplicar, borrar y la transformación libre actúan sobre todo lo elegido.
- Sin teclado: botón «Varias capas» y barra de la selección (duplicar, copiar, pegar, agrupar, borrar).

## Límites

Video copia, corta, pega (en el cabezal) y duplica clips. Motion copia los fotogramas clave elegidos o, sin ellos, la capa con su animación; duplicar también la conserva. Agrupar, ordenar, bloquear y flechas no aplican a clips ni a capas animadas.
