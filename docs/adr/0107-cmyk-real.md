# ADR 0107: CMYK real para imprenta (.estudio v60)

## Contexto

El modo CMYK (ADR 0026) era una simulación sobre RGB: la imprenta recibía una conversión del color de pantalla, así
que un negro de texto podía salir en las cuatro tintas y no había tintas planas.

## Decisión

- **Tabla de tintas exactas** en el documento (`print.inks`): cada color de pantalla `#rrggbb` elegido por el usuario
  apunta a sus valores C, M, Y, K y, si es tinta plana, a su nombre. Capas y estilos siguen guardando colores, así que
  las herramientas, el render y los proyectos RGB no cambian. Si dos tintas se ven igual en pantalla, la segunda recibe
  un color de vista apenas distinto.
- **Negro puro**: en documentos CMYK, el negro y los grises casi negros salen solo en K (desactivable con
  `print.pureBlack: false`). El negro enriquecido (60/40/40/100) se elige a propósito.
- **PDF vectorial en DeviceCMYK** con las tintas planas como espacios `Separation`, imágenes y degradados en CMYK,
  sangrado, marcas de corte y PDF/X-4 cuando hay perfil ICC.
- Los proyectos RGB exportan igual que antes.

## Consecuencias

- No hay canales C/M/Y/K editables por píxel: fotos e imágenes se convierten al exportar.
- Las tintas planas pasan a cuatricromía dentro de imágenes y degradados. No hay sobreimpresión.
- Una capa de ajuste, un recorte o un grupo con mezcla obliga a convertir en imagen todo lo que queda debajo.
- Si la app no puede leer el archivo de la tipografía (versión web), el texto sale como imagen solo en K.
- El PDF del libro (varias páginas) convierte a CMYK sin sangrado ni perfil. Las tintas no viajan al copiar capas a
  otro documento.
- Comprobado con Ghostscript (separaciones) y pypdf. Eso **no sustituye la validación de una imprenta**.
