# ADR 0026 — Modo de documento CMYK

**Estado:** aceptada (2026-12-18)

## Contexto

Foto trabaja en sRGB y convierte a CMYK solo al exportar TIFF/PDF. Quien diseña para imprenta quiere ver y elegir colores que realmente se puedan imprimir desde el principio, como el modo CMYK de Photoshop.

## Decisión

- `StudioDocument.colorMode?: "cmyk"` (ausente = RGB). Sube el `.estudio` a **v21**; versiones anteriores abren como RGB.
- **No se cambia el almacenamiento de píxeles**: las capas siguen en RGB de 8 bits (el motor de pintura, filtros, máscaras y WebGL no se reescriben). El modo CMYK es una _disciplina de color_ sobre RGB:
  - la **vista** siempre pasa por la prueba de color (perfil ICC cargado, o la aproximación propia si no hay);
  - los **colores nuevos** (primer plano y fondo, que usan pincel, bote, degradado y texto) se ajustan a lo imprimible (`gamutHex`);
  - **PNG/JPG** salen como se ven impresos; **TIFF y PDF** convierten a CMYK desde el RGB original (sin pasar dos veces por el perfil).
- Se cambia en Editar → «Documento en modo CMYK/RGB» y se puede deshacer. La barra de estado muestra la insignia CMYK.

## Consecuencias

- Es una simulación fiel, no edición en canales C/M/Y/K: no hay canales CMYK por capa, ni negro puro 100 % K garantizado en texto negro, ni modos de fusión calculados en CMYK.
- Colores definidos fuera del primer plano (relleno de formas, estilos, importaciones) no se ajustan al crearlos; la vista y la exportación sí los reflejan, así que no hay sorpresas al imprimir.
- Editar canales CMYK reales exigiría un modelo de píxeles de 4 canales: queda fuera de alcance por ahora.
