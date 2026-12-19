# ADR 0051 — Documento multipágina, UI/Web responsivo, Smart Animate y bibliotecas compartidas

**Estado:** aceptada (2026-12-19)

## Contexto

Bloques U3, M1 y U2 de `docs/paridad.md`: cuadrícula CSS, puntos de interrupción y exportar HTML (Figma, Framer, Webflow); documentos de varias páginas con maestras, estilos de párrafo y tablas (InDesign, Affinity Publisher, Canva); Smart Animate y bibliotecas entre proyectos (Figma).

## Decisión

**M1 · Documento (pestaña de Contenido).** Sin formato de dibujo nuevo (ADR 0007): una página es una mesa. `doc.content` gana tres campos opcionales: `book` (orden de páginas, mesas que son maestras, maestra predeterminada y por página, número inicial), `paragraphStyles` y `tables` (la tabla se guarda como datos y se dibuja con capas agrupadas por su id; editar la tabla las rehace). La maestra se compone al dibujar o exportar (`withMaster`): sus capas se copian detrás de las de la página y `{pagina}` / `{paginas}` se sustituyen. Los estilos de párrafo se aplican copiando propiedades a la capa de texto y guardando `TextLayer.styleId`; cambiar el estilo actualiza todo el texto vinculado. El PDF vectorial acepta varias páginas (`encodePdfVector({ pages })`, una página de PDF por mesa, con su maestra).

**U3 · UI/Web.** `AutoLayout.grid = { cols }` convierte un frame en cuadrícula: columnas iguales, `gap` entre columnas y `counterGap` entre filas, `UiNode.colSpan` para ocupar varias columnas; el motor de layout y el CSS (`display: grid`) coinciden. `UiNode.responsive = { of, minWidth }` marca una pantalla de nivel superior como versión de otra para anchos desde `minWidth`. El export HTML (`screenToHtml`, `siteFiles`) es mobile-first: la base va sin media query y de cada variante solo se emite lo que cambia dentro de `@media (min-width)`, casando nodos por posición en el árbol. El sitio estático (.zip) lleva una página por pantalla base (la de inicio, `index.html`) y los clics de navegación del prototipo como enlaces.

**U2 · Smart Animate y bibliotecas.** Transición `smart`: entre dos pantallas, las capas con el mismo nombre y tipo se interpolan (posición, tamaño, opacidad, radio, color liso, tamaño de letra); las demás aparecen o se desvanecen (`smart.ts`, reproductor con `requestAnimationFrame`). Biblioteca = archivo `.estudio-lib` (JSON) con los componentes propios, sus estilos y las imágenes que usan; `UiData.libraryId` identifica al proyecto como biblioteca y `UiComponent.source` marca lo importado. Volver a importar la misma biblioteca actualiza los componentes (el frame principal conserva su id y su sitio) y reutiliza estilos con el mismo nombre.

**Formato `.estudio`:** todo es opcional y aditivo, sin subir versión (política de ADR 0045). Se corrige además que el guardado descartaba `TextLayer.boxWidth` (el cuadro de texto se perdía al reabrir) y se conserva `styleId`.

## Consecuencias

- Las variantes responsivas casan por posición: si la estructura difiere mucho, lo que no casa en la variante se ignora y lo que sobra de la base se oculta (`display: none`).
- Al actualizar una biblioteca, los cambios propios de una instancia sobre nodos reemplazados del componente se pierden (los nodos internos reciben ids nuevos).
- Smart Animate no anima degradados (cambian a la mitad del recorrido) ni casa capas renombradas.
- Tablas: sin celdas combinadas ni alto automático por contenido; PDF multipágina sin marcadores ni numeración propia más allá de la maestra.
