# ADR 0124: Plantillas de presentación y de video

## Decisión

- Seis presentaciones (6–7 láminas) y ocho plantillas de video, todas de diseño propio dibujadas por código
  (`content/deckTemplates.ts`, `videoTemplates.ts`): no añaden imágenes ni tipografías al instalador ni requieren
  créditos de terceros.
- Toman colores, tipografías y logotipo del kit activo. El resultado son láminas y clips normales, editables.
- Para el video, `TitleStyle` gana `plate {width, height, radius?}` (`.estudio` v60): un rectángulo de color detrás del
  texto, con sus controles en el inspector.
- Agentes: `deck.create` acepta `template`; comando nuevo `video.addTemplate`.

## Límites

- Sin transiciones entre láminas ni notas del presentador.
- Las fotos de las plantillas son huecos de color para reemplazar.
- El video se coloca en el cabezal, en pistas libres, con las transiciones ya existentes.
