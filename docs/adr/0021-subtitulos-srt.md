# ADR 0021: Subtítulos SRT en Video

- Estado: aceptada
- Fecha: 2026-12-18

## Contexto

Video solo tenía títulos sueltos; no se podía traer un guion temporizado ni sacar los subtítulos para publicarlos.

## Decisión

- Un subtítulo es un clip de título normal (se ve, se edita y se exporta a MP4/WebM como cualquier título). Lo que los distingue es que viven en una pista con `VTrack.subtitles = true`.
- Importar un `.srt` (o `.vtt` sencillo) crea una pista «Subtítulos» nueva encima de las de video, con un título por línea: tamaño 5 % del alto, fondo oscuro, cerca del borde inferior, sin fundidos. Se quitan etiquetas `<i>`/`<b>` y los solapes se recortan al inicio de la línea siguiente.
- Exportar `.srt` recoge los títulos de todas las pistas marcadas, ordenados por tiempo.
- Código puro en `packages/document/src/srt.ts` (`parseSrt`, `formatSrt`, `importSubtitles`, `subtitleCues`).
- `.estudio` sube de 17 a 18; el campo es opcional.

## Consecuencias

- Sin estilos por línea (cursiva/negrita se pierden al importar), sin posiciones `{\an8}` ni idiomas múltiples en un archivo.
- Si el usuario borra la marca de la pista no hay botón: se borra la pista.
