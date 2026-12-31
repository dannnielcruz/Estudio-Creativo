# Color para impresión (CMYK)

Foto trabaja en sRGB. Para imprimir hay tres ayudas, todas en el menú **Editar**:

- **Prueba de color CMYK**: muestra en pantalla cómo se apagarían los colores al imprimir. Es solo una vista; el documento, el cuentagotas y la exportación no cambian.
- **Lectura CMYK** en la barra de estado, bajo el cursor.
- **Exportar → TIFF CMYK** y **PDF CMYK / PDF/X-4**: archivos de cuatro canales a 300 ppp para la imprenta.
- **Exportar → PDF con sangrado y marcas de corte…**: el mismo PDF con sangrado (3 mm por defecto, hasta 10) y marcas de corte en las esquinas.

## Sangrado y marcas de corte

El sangrado es el margen que se imprime más allá del tamaño final para que, al cortar, no queden filos blancos; las marcas de corte indican por dónde cortar. En el PDF, el tamaño final queda en `TrimBox`, el sangrado en `BleedBox` y las marcas (negro de registro, fuera del sangrado) hacen la página más grande. Como el lienzo no tiene contenido más allá de sus bordes, el sangrado se genera **prolongando los píxeles del borde**: va bien con fondos lisos o degradados; si el borde tiene detalles importantes, amplía el lienzo y completa el fondo antes de exportar. TIFF no lleva sangrado ni marcas.

## Modo de documento CMYK

**Editar → Documento en modo CMYK** pone el proyecto a trabajar «como saldrá impreso»: la vista muestra siempre la prueba de color (con tu perfil si lo cargaste), el primer plano y el fondo se ajustan a colores imprimibles al elegirlos, y PNG/JPG salen tal como se ven. Se puede deshacer y vuelve a RGB desde el mismo menú. Los píxeles siguen guardándose en RGB (ver ADR 0026): no hay canales C/M/Y/K editables por separado.

## Colores exactos, negro y tintas planas

En un documento CMYK, el selector de color (formato CMYK) guarda los valores que escribes y son los que llegan al PDF (ADR 0107):

- **C, M, Y, K**: se aplican al salir de los campos o con Intro.
- **Negro puro** (solo K) y **Negro enriquecido** (60/40/40/100). El negro y los casi negros salen solo en K.
- **Tinta plana**: pon el nombre que use tu imprenta y pulsa **Usar como tinta plana**. Sale como separación propia en el PDF.

El PDF de un documento CMYK es vectorial: formas y texto se mantienen como vectores (con las excepciones de «Límites»).

## Con y sin perfil ICC

- **Sin perfil**: aproximación propia (sustitución de gris, límite de tinta del 300 % y tintas algo más apagadas que la pantalla). Sirve para anticipar, no para entregar a imprenta.
- **Con perfil**: **Editar → Cargar perfil CMYK (.icc)…** y se usa para todo con conversión real (LittleCMS: sRGB → perfil, intención relativa con compensación de punto negro). El TIFF lleva el perfil incrustado y el PDF sale como PDF/X-4 con ese perfil como intención de salida; sin perfil el PDF es CMYK normal y no declara PDF/X. El perfil se recuerda en este equipo; **Quitar perfil CMYK** vuelve a la aproximación.

## Qué perfil usar

Pregunta a tu imprenta. Si no hay indicación:

- **FOGRA39 (ISO Coated v2 300 %)**: papel estucado en Europa y buena parte de Latinoamérica. Gratis en eci.org (`ISOcoated_v2_300_eci.icc`).
- **US Web Coated SWOP v2**: Estados Unidos. Viene con los programas de Adobe (`C:\Windows\System32\spool\drivers\color` en Windows, `/Library/ColorSync/Profiles` en Mac).
- Papel sin estucar o periódico: «PSO Uncoated» o «SNAP» (también en eci.org).

La app no incluye perfiles propios por licencia: cada perfil tiene sus condiciones y las fija quien lo publica.

## Límites

El PDF se comprobó con herramientas libres (Ghostscript y pypdf), lo que **no sustituye la validación de una imprenta**: no se ha pasado un preflight oficial (Acrobat, callas, veraPDF). Pide a tu imprenta una prueba antes de producir.

- Las fotos e imágenes se convierten a CMYK al exportar; no hay canales editables por píxel ni sobreimpresión.
- Las tintas planas pasan a cuatricromía dentro de imágenes y degradados.
- Las capas de ajuste, los recortes y los grupos con mezcla convierten en imagen lo que queda debajo.
- En la versión web el texto sale como imagen solo en negro (K).
- El PDF del libro de varias páginas va sin sangrado ni perfil.
