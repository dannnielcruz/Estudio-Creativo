# Diseño «Tinta y luz»

Sistema visual de la app (Fase 6). Es solo capa visual: **no toca `packages/document`**. La obra es lo único saturado; el chrome es neutro cálido y translúcido.

## Principios

1. **Claridad y deferencia al contenido.** El lienzo/obra lleva el color; la interfaz se aparta.
2. **Profundidad con materiales.** Islas flotantes con margen de 12px: `background: var(--glass)` + `backdrop-filter: blur(20px) saturate(160%)` + `--island-shadow`. Hairlines solo donde separan de verdad.
3. **Marca con medida.** El degradado violeta→rosa (`--brand-grad`) aparece solo en: logo, título de Inicio, píldora del switcher, acción primaria (`.btn.primary`, `.fab`) y hover del ícono de las tarjetas de Inicio. «Exportar» se ve igual en todos los espacios.
4. **Acento por espacio, desaturado ~20 %.** `[data-workspace]` define `--accent`/`--accent-text`; se usa **solo** en pestaña activa, selección (`--accent-soft` + `--accent-text`) y foco (anillo de 3px).
5. **Movimiento con propósito.** Todo lo clicable responde; el chrome solo anima `transform`/`scale`/`opacity` (más color y sombra). **Nunca** se anima el `<canvas>` por CSS.

## Tokens (`apps/desktop/src/tokens.css`)

| Grupo       | Tokens                                                                                                                                                          |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tipografía  | `--font` (`-apple-system` en Mac, `"Segoe UI Variable"` en Windows), `--font-doc` (Inter Variable empaquetada, solo lienzo/documento). Mínimo 12px (`--fs-sm`). |
| Radios      | Solo los tokens de forma (ver «Forma»).                                                                                                                         |
| Superficies | `--bg`, `--surface`, `--glass`, `--glass-strong`, `--surface2/3`, `--canvas`, `--border` (hairline).                                                            |
| Movimiento  | `--ease-out: cubic-bezier(.32,.72,0,1)`, `--t-press 90ms`, `--t-hover 120ms`, `--t-select 200ms`, `--t-panel 260ms`, `--t-space 280ms`.                         |
| Acierto     | `--hit-min 28px`.                                                                                                                                               |

Los espacios usan **solo** estas variables (ni colores ni radios sueltos).

## Interacción (`chrome.css`)

- **Hover**: fondo + ícono `scale 1.04`. **Press**: `scale .97` (superficies grandes .985). **Foco**: anillo de 3px (`:focus-visible`).
- **Switcher**: píldora deslizante con FLIP (`TopBar.tsx`, `useSwitcherPill`). Entrada de cada espacio: fundido + escala .995 solo del chrome, sin recargar el proyecto.
- **Secciones** (`Section` en `Panels.tsx`): animación de altura/opacidad y **memoria** por espacio+título (`chrome/chromeStore.ts`, `localStorage`).
- **Capas**: FLIP al reordenar (`chrome/flip.ts`, `useFlip`; Foto y Vector).
- **Sliders**: thumb que escala y burbuja con el valor flotante (`chrome/ChromeLayer.tsx`).
- **Menús** (`chrome/Menu.tsx`): por clic, `scale .96→1`, Esc cierra, ↑/↓/Inicio/Fin navegan.
- **Tooltips** propios con el atajo en pastilla. Se escribe `title="Deshacer (Ctrl/⌘+Z)"` como siempre; la capa lo convierte (y conserva `aria-label`).
- **`prefers-reduced-motion`**: sin escalas ni desplazamientos, fundidos de 120ms.
- **Íconos**: un solo sistema (`Icon.tsx`), trazo 1.75; los trazos cerrados se rellenan suave en estado activo (`.on`, `.active`, `[aria-pressed=true]`).

## Densidad

Una sola barra superior de 52px (compacta en ventanas estrechas: solo la pestaña activa muestra nombre); opciones contextuales flotantes en Foto solo cuando la herramienta las tiene; panel derecho colapsable (**Ctrl/⌘+.**); **modo enfoque** (**Ctrl/⌘+\\**, Esc para salir); áreas de acierto ≥ 28px. Inicio: recientes primero, espacios, tamaños plegados; estados vacíos con una sola acción.

## Cómo verificarlo

- `node tools/design/contrast.mjs` → regenera [contraste.md](contraste.md) (AA en claro y oscuro; falla si un par baja de mínimo).
- `pnpm e2e` incluye `e2e/estados.spec.ts`: en Inicio y en cada espacio **todo control clicable tiene estado `:active`**, áreas ≥ 28px y ningún texto de interfaz < 12px; y `e2e/chrome.spec.ts` (menús, paneles, enfoque, tooltips, píldora, slider).
- Capturas: `PW_CHROMIUM=… node tools/design/capturas.mjs <salida>` (claro/oscuro × 1280/1600 × Inicio y 7 espacios). Videos: `tools/design/videos.mjs`.

## Para un espacio nuevo

Usa `.sidepanel` (isla), `.optionsbar` (isla acoplada), `<Section>`, `.btn`/`.icon-btn`/`.seg`/`.chip`, y solo tokens. Si añades un control clicable que no sea `button`/`select`/`label`, márcalo con `data-clickable` o la auditoría de `:active` lo reportará.

## Auditoría de interfaz (2026-12) y "modos vivos"

- Barra superior adaptable: por debajo de 1480 px solo la pestaña activa muestra su nombre; por debajo de 1180 px se oculta el nombre de marca. El selector de modos nunca se recorta (`e2e/pantalla-chica.spec.ts`, 1100×700 y 1280×800, ocho modos).
- Barras de opciones de Foto con salto de línea ordenado; los chips de texto crecen con su contenido; menús con fondo opaco; en pantallas de menos de 780 px de alto las islas son más compactas.
- Marca: la clase `.palette` chocaba con el buscador; las muestras ahora usan `.swatches`.
- Modos vivos: las tarjetas de Inicio se llenan con el degradado del modo (sube desde abajo, 340 ms), el ícono crece y gira ~10°. Los fondos usan los `--accent-strong` (≥ 4.5:1 con texto blanco; verificado). Al cambiar de modo, `--accent`, `--accent-strong` y `--accent-dark` (registrados con `@property`) se interpolan ~360 ms; el fondo Aurora es constante (más presente en Inicio, más tenue tras el editor) y el modo solo tiñe barras, menús y paneles (`--glass-t`, `--glass-strong-t`, `--glass-panel-t`: acento al 8/11 % en pequeño y 6/8 % en paneles grandes, claro/oscuro). El lienzo y la obra nunca se tiñen. Con `prefers-reduced-motion` el relleno es un fundido corto sin movimiento.

### Más vida (G)

- **Saludo de Inicio** según la hora (`data-daypart` en `<html>`: mañana 6–13 h, tarde 13–20 h, noche). Solo cambia el texto; la ola de color y el fondo por hora se retiraron (Aurora constante).
- **Apariencia** (botón de paleta en la barra superior; `appearanceStore.ts`, localStorage `estudio.appearance.v1`, fuera del `.estudio`): tema de acento Clásico / Pastel / Neón (`accent-themes.css`, valores literales verificados por `tools/design/contrast.mjs`), tinte del modo (activado) y sonidos (apagados por defecto).
- **Sonidos** sintetizados con Web Audio (`chrome/sound.ts`), sin archivos. Solo suenan si la persona los activa.
- **Cursor:** anillo del pincel/borrador con el acento del modo (`brush-ring`) y marquesina de selección con halo de acento.
- **Microinteracciones:** brillo al terminar de guardar, ícono de Exportar que late, rebote suave de la fila de una capa soltada (Foto y Vector).
- **Recientes vivos:** cada reciente guarda `modes` (`recentModes.ts`; metadatos locales, no el .estudio) y al pasar el cursor recorre esos modos con su color.
- Con `prefers-reduced-motion` no hay rebote, latido ni giro.

## Cristal de la capa funcional sobre la obra

- **Token único** (`material.css`, `--mat-base` en `tokens.css`): barra superior, barra de menús, menús, barra de opciones, herramientas, paneles y barra de estado. Fondo, lienzo, tarjetas y diálogos siguen mates.
- **Espacio de trabajo** (`.workarea`, Foto y Vector): un recuadro opaco que empieza bajo la barra de menús. La obra pasa por debajo de las barras de dentro (opciones, herramientas, paneles, estado) y el borde del recuadro la corta: nunca llega a la barra superior, las pestañas, los menús ni el fondo (`e2e/recorte.spec.ts`). El visor no cambia (ajuste, coordenadas, reglas y zoom iguales); en Vector el `<canvas>` cubre justo el recuadro.
- **Legibilidad:** opacidad 0.82 en claro y 0.88 en oscuro (menús 0.92 / 0.94); `contrast.mjs` comprueba texto AA con negro, blanco y colores saturados debajo.
- **Menús:** la barra superior y la de menús pintan su cristal en `::before`; con `backdrop-filter` en la barra, sus menús no verían el lienzo.
- **Reducir transparencia** (`:root[data-transparency="reduced"]`): superficies opacas y la obra vuelve a su visor. Lo activan `prefers-reduced-transparency` (Windows), la preferencia de macOS (`a11y.rs`, porque WebKit no tiene la media query) y Apariencia → «Cristal sobre el lienzo: Opaco».
- **Fluidez** (`chrome/glassPerf.ts`): en «Automático», tras 2 s de movimiento del lienzo, si el cuadro mediano supera 22 ms (45 por segundo) pasa a opaco al terminar el gesto, lo recuerda en ese equipo y no vuelve solo. «Cristal» lo mantiene siempre. El desenfoque es de 12 px: con 20 px mover el lienzo costaba bastante más.

## Forma: píldora y radios concéntricos

- **Capa de controles en píldora** (`--r-control: 999px`): barra superior, barra de opciones, barra de herramientas, pestañas de documento, botones, íconos (círculo), chips, segmentados, selectores y campos. Rectángulo con esquinas redondeadas no cumple.
- **Superficies de contenido con esquinas amplias:** `--r-card` 24 (paneles, tarjetas, diálogos), `--r-tile` 26 (tarjetas de Inicio), `--r-island` 22 (menús y popovers).
- **Concéntricos:** radio interior = radio exterior − relleno. Menús: 22 − 6 = 16 (`--r-in-island`); ventanas anidadas en un panel: 24 − 12 = 12 (`--r-in-card`). Ningún radio suelto por componente: usar estos tokens.
- **Cajas y miniaturas:** `--r-box` 18 (cajas de varias líneas, tarjetas pequeñas, miniaturas), `--r-thumb` 12 (miniatura dentro de una caja), `--r-clip` 8 (clips de la línea de tiempo, sin esconder inicio y fin). Muestras de color y casillas, redondas.
- **Rectos a propósito:** el contenido del usuario (lienzo, mesas, imágenes, fotogramas) y las asas de transformación.
- **Vigilancia:** `apps/desktop/src/shapes.test.ts` falla con cualquier radio fuera de estos tokens y `& a la vista que no sea cápsula o círculo.

## Rail de modos y contención

- **Rail** (`.switcher`, `TopBar.tsx`): cápsula con fondo propio (`--rail-bg`), borde sutil y relleno uniforme; el modo activo es una superficie elevada (`--rail-active`, sin halo) con borde de acento sutil. En oscuro es translúcida con borde y el nombre va en `--text` (el acento queda en ícono y borde; verificado en `contraste.md`).
- **Desborde real:** con espacio se ven los **ocho nombres**; si no caben, solo el activo lleva nombre y los demás ícono + globo «Nombre: descripción»; si aún no caben, los sobrantes pasan al menú **Más** (`ws-more`). Se mide el solapamiento real de la barra antes de pintar; nunca hay pestañas cortadas ni scroll oculto. En el editor los ocho nombres solo caben en ventanas muy anchas (las acciones del proyecto ocupan la derecha); en Inicio caben desde ~1100 px.
- **Contención** (`chrome/contain.ts`, una sola primitiva): menús, popovers, selector de modos y globos detectan el borde de la ventana, se desplazan, voltean hacia arriba o limitan la altura con scroll interno; el ancho máximo sigue a la ventana y el texto largo pasa a otra línea. Regla para menús futuros: usar `.menu-pop`, `.appearance-pop` o `data-floating`. Prueba: `e2e/contencion.spec.ts` (1024, 1280, 1440×520, 1720).

## Foto y Vector: piel del sistema (Fase 2a)

- **Herramientas por familias.** Mover y el color van fijos fuera del scroll; el resto agrupa variantes en familias (Selección, Pincel, Borrador, Retoque, Relleno, Medir, Texto, Forma, Recorte, Vista). Los modos de una familia (p. ej. Borrador: Normal, De fondo, Mágico) aparecen como control segmentado al inicio de la barra de opciones. «⋯» abre el flyout con todas las herramientas; clic secundario o segundo clic en una familia abre sus variantes. Los ids de herramienta, los atajos y el store no cambian.
- **Barra de opciones acoplada.** Vive en su propio espacio sobre el lienzo (`.optionsbar-slot`), nunca encima de la mesa ni de las reglas; el ajuste a ventana ya la descuenta.
- **Superficies.** `--ctl-bg` / `--ctl-bg-hover` son la base única de controles; `--surface-t` la de menús. Botones, barra de opciones y menús comparten tono en claro y oscuro.
- **Secciones.** Cada sección del panel derecho es su propia ventana redondeada (`--r-card`); las subsecciones (Relleno, Borde) son ventanas anidadas (`--r-in-card`). Sin divisores rectos.
- **Texto.** La caja se transforma por ancho, alto y vértices (`scaleTextBox`); la lista de tipografías muestra cada nombre en su fuente y, para símbolos o alfabetos no latinos, nombre + muestra real en la misma línea.
- **Formas.** «Esquinas» edita la forma rectangular seleccionada (con deshacer).

## Inicio bento y Vector (Fase 2b)

- **Bento** de 12 columnas con tamaños variados: Crear proyecto (grande, 5×4), Foto y Vector (L), Revelado y Video (M), Motion/UI-Web/Contenido/Marca (S). Sin huecos a 1280 y 1600; bajo 1100 px pasa a dos columnas. Recientes sale del bento: franja horizontal propia debajo.
- **Crear proyecto** abre un diálogo con secciones en ventanas redondeadas: modo, tamaño (rápidos por grupo o personalizado), calidad (1×/2×/4× sobre los píxeles, sin tocar el modelo) y ajustes profesionales (nombre, fondo, CMYK). Dentro del proyecto (Foto) el tamaño se cambia en Imagen y el modo de color en Editar; el fondo aún no tiene ajuste posterior.
- **Barra superior flotante** en Inicio: solo la barra queda fija; el contenido pasa por debajo y la barra refuerza su cristal al hacer scroll (`data-home-scrolled`).
- **Vector** usa `FamilyRail` (el mismo patrón de familias que Foto): Selección fija, Nodos, Dibujo (Pluma/Lápiz), Formas (Formas/Constructor), Texto, Mesas, Medir, Vista; el Constructor ya no repite el ícono de Formas. La barra de opciones es una sola fila y solo muestra lo que aplica a la selección (combinar con 2+, trazado con 1+, agrupar con 2+, tijeras con Nodos); Importar/Exportar SVG y PDF viven en un menú «Archivo SVG/PDF» y también en el menú Archivo.

## Escuela y ajustes de Inicio (Fase 2c)

- **Escuela** es una isla redondeada (`--r-card`) bajo la barra principal, que queda completa y por encima de un velo suave. Fondo propio: gradient mesh en colores de la app (14 % en claro, 22 % en oscuro), distinto del Aurora de los espacios de creación. Tarjetas de curso en material mate (sin cristal).
- **Diálogos abiertos desde Inicio** se montan en `.app` (portal): el velo cubre toda la ventana. Antes `.home > *` los limitaba a 1180 px y dejaba franjas sin tapar.
- **Fondo del lienzo** editable después de crear: Imagen → «Fondo del lienzo» (blanco, transparente o color). Usa el campo `background` que ya existía; no cambia el modelo.
- **Botones apagados con motivo**: se usan `aria-disabled` (no `disabled`) para que el tooltip aparezca al pasar el cursor o enfocar.
- **Bento**: las tarjetas grandes (Foto, Vector, Revelado, Video) llevan una muestra sobria dibujada con el color del espacio.

## Cierre de la Fase 2: resto de modos

- **Aurora reforzado**: se percibe en Inicio y, más tenue, detrás del editor; el lienzo no se tiñe. `--muted` es más oscuro en claro (y más claro en oscuro) para mantener el contraste sobre las manchas.
- **Inicio**: «Crear proyecto» es el único bloque de color pleno; cada modo tiene una ficha con degradado y brillo de su color, y el mismo color en la barra superior.
- **Sin líneas rectas** en Buscador, atajos (cada grupo es su propia ventana redondeada), pestañas de UI/Web (segmentado en píldora), cabecera de selección y separadores de barras. Las pistas de las líneas de tiempo conservan su rejilla: es contenido, no menú.
- **Clic secundario** en los ocho modos: acciones de la selección; sin selección, Seleccionar o Vista.
- **Inventario**: [inventario.md](inventario.md) dice dónde vive cada función.
