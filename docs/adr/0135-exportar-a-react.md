# ADR 0135 — Exportar UI/Web a React

## Decisión

«React (.zip)» genera un proyecto Vite + React + TypeScript (`packages/document/src/ui/react.ts`):

- Una pantalla por archivo y un componente por componente o conjunto de variantes. Las variantes y las propiedades del
  componente son propiedades tipadas; los textos, imágenes y capas anidadas que cambian por uso, también.
- El CSS parte del de la exportación HTML (`cssDecls`) y corrige lo que el lienzo dibuja distinto: trazo centrado en el
  borde, sombras sobre lo dibujado, formas como SVG, degradados de malla y motivos como imagen de fondo.
- Los colores compartidos son variables CSS (con sus modos) y los estilos de texto, clases.
- Las restricciones pasan a `left/right/top/bottom` y las versiones responsivas a `@media`, emparejando capas por
  nombre.
- Los enlaces del prototipo usan la dirección `#/pantalla`; los cambios de estado, un pequeño gancho.

La prueba (`e2e/react-export.spec.ts`) descomprime, comprueba tipos, compila y compara cada pantalla con el lienzo.

## Límites

Se avisan en el README exportado: trazo con degradado, tipografías que no viajan con el proyecto, texto que cambia en
una versión responsiva y capas que solo existen en ella. La animación inteligente sale como fundido. El texto puede
quedar 1 o 2 px más abajo que en el lienzo, por cómo el navegador apoya la tipografía.
