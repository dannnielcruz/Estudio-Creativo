# Inventario en tablet: dónde queda cada función

Complementa [inventario.md](inventario.md), que lista las funciones de escritorio por espacio. La tabla dice a dónde va cada una de esas ubicaciones en la tablet. DeX usa la interfaz de escritorio, así que le aplica `inventario.md` tal cual.

| En escritorio                                                                   | En tablet                                                     |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Inicio y cambio de modo                                                         | Igual, en la barra superior (dos filas por debajo de 1700 px) |
| Menús del modo (Capa, Filtro, Vista, etc.)                                      | Botón ☰, una sección por menú (misma lista que escritorio)   |
| Guardar, Guardar como, Abrir, Nube, Importar                                    | ☰ → Archivo (nube solo si la app la ofrece)                  |
| Exportar (PNG, JPG, WebP, TIFF, PDF, video)                                     | ☰ → Archivo → «Exportar · …»                                 |
| IA, Escuela, Atajos                                                             | ☰ → Archivo                                                  |
| Buscador, deshacer, rehacer, ventanas, apariencia, tema, panel derecho, enfoque | Barra superior                                                |
| Riel de herramientas y «Más herramientas»                                       | Riel izquierdo; «⋯» queda fijo al final                       |
| Colores e intercambiar                                                          | Al pie del riel                                               |
| Paneles derechos (Capas, Propiedades, etc.)                                     | Cajón derecho (tirador o deslizar desde el borde)             |
| Paneles izquierdos (UI/Web, Video, Motion, Contenido)                           | Cajón izquierdo                                               |
| Barra de opciones y barra de estado                                             | Igual, con salto de línea si no cabe                          |
| Clic secundario                                                                 | Presión larga sobre el lienzo                                 |
| Nombre al pasar el cursor                                                       | Presión larga sobre el botón (no ejecuta la acción)           |
| Controles de dedo e inclinación (solo tablet)                                   | Barra superior                                                |

## Cómo se comprobó

Se compararon, en los ocho espacios a 1600 × 1000, los controles visibles de escritorio con los de tablet más ☰. Las únicas diferencias eran Escuela, IA, Guardar, Exportar y Atajos, que están en ☰. La revisión encontró que ☰ no ofrecía TIFF, PDF, video ni animación ni «Importar desde la nube», y ya los incluye. No se comprobó función por función dentro de cada cajón ni en la tablet real.

## Contraste en los cajones

Los tokens no cambian, así que rige [contraste.md](contraste.md). El cajón opaco mezcla el acento del modo sobre el fondo; el peor caso entre los ocho espacios:

| Texto      | Claro   | Oscuro  | Mínimo AA |
| ---------- | ------- | ------- | --------- |
| `--text`   | 14.25:1 | 14.50:1 | 4.5:1     |
| `--text-2` | 8.02:1  | 9.85:1  | 4.5:1     |
| `--muted`  | 6.82:1  | 7.34:1  | 4.5:1     |
