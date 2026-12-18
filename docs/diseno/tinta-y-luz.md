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
| Radios      | `--r-md 10`, `--r-lg 14`, `--r-xl 18` (+ `--r-pill`).                                                                                                           |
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
