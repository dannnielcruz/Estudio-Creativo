# ADR 0103 — Presentaciones y manual de marca

## Decisión

- Una presentación es una lista ordenada de mesas de 1920×1080 (`content.decks`, .estudio v59). Las láminas son capas
  comunes: se editan con Vector o Foto y salen en PDF con el mismo codificador que los documentos.
- El manual de marca es una presentación más, maquetada desde el kit (logotipos, área y tamaño mínimo, fondos, usos
  incorrectos, colores con HEX/RGB/CMYK aproximado, contraste, tipografías y aplicaciones). Volver a generarlo es un
  botón aparte para no pisar retoques.
- Las láminas no cuentan como páginas del documento multipágina.
- Presentar usa pantalla completa de la ventana en Mac y Windows y oculta las barras en la tablet.
- Para agentes: `deck.manual`, `deck.create` y `deck.addSlide`. Un agente no regenera un manual que ya existe.

## Límites

- Sin transiciones, notas del orador ni pantalla del presentador; la segunda pantalla muestra lo que duplique el sistema.
- Las reglas del manual (margen de media altura, 24 px / 10 mm mínimos) son un punto de partida editable.
- Los valores CMYK son una conversión sin perfil de imprenta.
