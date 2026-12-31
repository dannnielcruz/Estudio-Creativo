# ADR 0123: Varias marcas guardadas y reutilizables

## Decisión

- El kit de marca sigue viviendo dentro de cada proyecto. Además se pueden guardar copias («Marcas guardadas») en el
  equipo, en IndexedDB `estudio-marcas`, fuera de los proyectos.
- Al usar una marca en un proyecto se copian colores, tipografías y logotipos. El proyecto recuerda su origen
  (`brand.source {id, hash, ignored?}`, `.estudio` v64).
- Si la marca guardada cambia, el proyecto **no cambia solo**: avisa y ofrece «Actualizar este proyecto» o «Dejar como
  está». Si cambia el proyecto, ofrece guardar en la marca o volver a ella.
- Para pasar a otro equipo, archivo `.estudio-marca` (JSON con los logotipos dentro, hasta 60 MB). Importar el mismo
  identificador actualiza la marca.

## Límites

- Las marcas guardadas son de cada equipo: no viajan solas ni con la nube.
- Usar una marca no repinta las capas que ya existen; la usan las plantillas, elementos y selectores desde entonces.
