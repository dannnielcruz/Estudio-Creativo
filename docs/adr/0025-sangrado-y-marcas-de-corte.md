# ADR 0025: Sangrado y marcas de corte en el PDF de imprenta

- Estado: aceptada
- Fecha: 2026-12-18

## Contexto

El PDF CMYK / PDF/X-4 salía con la página igual al tamaño del lienzo: sin sangrado ni marcas de corte, que las imprentas piden para cortar el papel.

## Decisión

- `encodePdfCmyk` recibe `bleedPx` y `marks`. `width`/`height` incluyen el sangrado; el tamaño final es la imagen menos `bleedPx` por lado.
- Geometría: `TrimBox` = tamaño final; `BleedBox` = tamaño final + sangrado; `MediaBox` = `BleedBox` (o, con marcas, ampliada por separación 3 pt + largo 14 pt + margen 2 pt). Sin sangrado ni marcas el PDF es idéntico al anterior.
- Marcas: ocho trazos de 0,25 pt en negro de registro (`1 1 1 1 K`, DeviceCMYK) en las cuatro esquinas, fuera del sangrado.
- El sangrado se genera con `extendBleed`: repite los píxeles de la orilla (lo único posible sin contenido fuera del lienzo). Se hace en RGBA antes de pasar a CMYK, así el perfil ICC convierte también el sangrado.
- UI: Exportar → «PDF con sangrado y marcas de corte…» (diálogo con milímetros, 3 por defecto, máx. 10, y casilla de marcas). La lógica de exportación sale de `App.tsx` a `printOps.ts`.
- Sin cambios de formato `.estudio`.

## Consecuencias

- Sin sangrado «real» a partir de contenido fuera del lienzo ni opción de reflejar el borde.
- Sin barras de color ni marcas de registro; el PDF/X-4 sigue sin validarse con un preflight oficial.
- TIFF no admite sangrado ni marcas.
