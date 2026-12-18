# Color para impresión (CMYK)

Foto trabaja en sRGB. Para imprimir hay tres ayudas, todas en el menú **Editar**:

- **Prueba de color CMYK**: muestra en pantalla cómo se apagarían los colores al imprimir. Es solo una vista; el documento, el cuentagotas y la exportación no cambian.
- **Lectura CMYK** en la barra de estado, bajo el cursor.
- **Exportar → TIFF CMYK**: archivo de cuatro canales a 300 ppp para la imprenta.

## Con y sin perfil ICC

- **Sin perfil**: aproximación propia (sustitución de gris, límite de tinta del 300 % y tintas algo más apagadas que la pantalla). Sirve para anticipar, no para entregar a imprenta.
- **Con perfil**: **Editar → Cargar perfil CMYK (.icc)…** y se usa para todo con conversión real (LittleCMS: sRGB → perfil, intención relativa con compensación de punto negro). El TIFF lleva el perfil incrustado. El perfil se recuerda en este equipo; **Quitar perfil CMYK** vuelve a la aproximación.

## Qué perfil usar

Pregunta a tu imprenta. Si no hay indicación:

- **FOGRA39 (ISO Coated v2 300 %)**: papel estucado en Europa y buena parte de Latinoamérica. Gratis en eci.org (`ISOcoated_v2_300_eci.icc`).
- **US Web Coated SWOP v2**: Estados Unidos. Viene con los programas de Adobe (`C:\Windows\System32\spool\drivers\color` en Windows, `/Library/ColorSync/Profiles` en Mac).
- Papel sin estucar o periódico: «PSO Uncoated» o «SNAP» (también en eci.org).

La app no incluye perfiles propios por licencia: cada perfil tiene sus condiciones y las fija quien lo publica.

## Límites

Sin PDF/X todavía, sin modo de documento CMYK (se trabaja en sRGB y se convierte al exportar) y sin otras intenciones de conversión; ver `docs/brechas.md`.
