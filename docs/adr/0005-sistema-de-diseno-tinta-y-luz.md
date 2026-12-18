# ADR 0005 — Sistema de diseño «Tinta y luz» como capa global del chrome

**Estado:** aceptado (Fase 6)

## Contexto

Los espacios (Foto, Vector, Revelado, Video, Motion, UI/Web, Marca) crecieron con estilos propios: colores saturados por espacio en botones y selección, hover por hover, menús por hover, tres tamaños de áreas de acierto y sin movimiento coherente.

## Decisión

1. **Estados globales por delegación**, no por componente: `chrome.css` aplica hover/press/foco a todo lo clicable con selectores `:where(...)`; `title` se convierte en tooltip propio por delegación (`ChromeLayer`). Un espacio nuevo hereda el comportamiento sin código.
2. **Tokens como única fuente** (`tokens.css`); el acento por espacio queda limitado a pestaña, selección y foco, y la marca (degradado) a cinco lugares.
3. **Solo `transform`/`scale`/`opacity` en el chrome** (más color/sombra); el lienzo nunca se anima por CSS. Las animaciones de altura se limitan a secciones plegables (`grid-template-rows`) y se desactivan con `prefers-reduced-motion`.
4. **Estado puramente visual fuera del documento**: `chromeStore` (enfoque, panel, secciones plegadas) vive aparte, en `localStorage`; no entra al historial ni al `.estudio`.
5. **Auditoría automática** (`e2e/estados.spec.ts`, `tools/design/contrast.mjs`) para que la regla «ningún control sin `:active`, AA, ≥ 28px, ≥ 12px» no dependa de revisión manual.

## Consecuencias

- Los menús dejan de abrirse con hover (E2E y usuarios usan clic; accesibles con teclado).
- `title` desaparece del DOM al pasar el puntero (se conserva como `data-tip` y `aria-label`); las pruebas deben localizar por rol/nombre accesible, no por `getByTitle`.
- `backdrop-filter` requiere WebView moderno (WebView2 y WKWebView actuales); sin él el chrome sigue legible (los fondos `--glass` son casi opacos).
