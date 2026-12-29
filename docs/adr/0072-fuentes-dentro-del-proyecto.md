# ADR 0072: las fuentes viajan dentro del proyecto

Fecha: 2026-12-29. `.estudio` v41.

## Contexto

Un proyecto hecho en Windows y abierto en la tablet o en Mac se veía con otra letra si el equipo no tenía la tipografía.

## Decisión

- Al guardar, el paquete incluye en `fonts/` cada cara (familia, negrita, cursiva) que el documento usa y que la app puede leer: la instalada en el equipo o la que llegó con un proyecto.
- Se respeta la licencia de la tipografía (`fsType`): solo «instalable» o «editable». Las demás no se incluyen y la app lo avisa.
- Al abrir, las que el equipo no tiene se cargan y se guardan en una base local, para reabrir desde Recientes y para no perderlas al volver a guardar.
- «Importar fuente…» (selector de tipografía y buscador) añade archivos .ttf, .otf o .ttc a este equipo, en Mac, Windows y tablet; se pueden quitar. Las importadas viajan con la misma regla de licencia. No admite WOFF.
- Sube el formato a v41, como todo dato nuevo del paquete. El documento no cambia.

## Consecuencias

Los archivos pesan más (normalmente entre 100 KB y unos MB por cara). Las versiones hasta la 0.1.6 abren un v41 solo para ver. En el navegador no se pueden leer las fuentes instaladas, así que solo viajan las importadas y las que ya venían. Los selectores de texto de UI / Web y de títulos de Video siguen con su lista corta.
