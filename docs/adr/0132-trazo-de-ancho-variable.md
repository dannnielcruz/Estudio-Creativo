# ADR 0132 — Trazo de ancho variable en Vector

## Contexto

Faltaba la herramienta de anchura (como la de Illustrator): engrosar y afinar un trazo a lo largo del trazado, y que
la presión del S Pen se note al dibujar.

## Decisión

- El dato es `PathLayer.widths`: puntos `{ t, l, r }`. `t` es la fracción de la longitud (0 a 1); `l` y `r` son
  múltiplos de medio grosor a cada lado. Así cambiar el grosor, escalar o editar nodos conserva el perfil. Sin
  puntos, el trazo es el de siempre. `.estudio` pasa a la versión 67; los archivos anteriores no cambian.
- Un solo cálculo (`variableOutline`) produce el contorno relleno (regla «nonzero») que usan el lienzo, SVG, PDF,
  EPS y «Contorno de trazo». Entre puntos la curva es suave y no se pasa (cúbica monótona).
- Los perfiles de fábrica vienen en el código; los propios se guardan en el equipo (`estudio.widthprofiles.v1`), no
  en el proyecto: al aplicarlos, los puntos quedan copiados en la capa.
- El Lápiz convierte la presión en ancho solo con lápiz o tableta (con ratón o dedo no hay presión).

## Límites

- Lottie no admite ancho variable: sale con grosor uniforme y se avisa. En Rive la capa sale como imagen.
- Con un pincel de arte activo manda el pincel.
- Los SVG, PDF y EPS llevan el contorno ya calculado: otra app no puede volver a editar los puntos de ancho.
