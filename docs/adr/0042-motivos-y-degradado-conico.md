# ADR 0042 — Vector: motivos de relleno y degradado cónico

**Estado:** aceptada (2026-12-19)

## Contexto

Illustrator, Affinity, Inkscape y Figma permiten rellenar con patrones y con degradado angular (cónico). Estudio solo tenía color liso, lineal y radial (matriz `docs/paridad.md`, bloque V2).

## Decisión

- `Paint` admite un tercer tipo, **motivo**: `{type:"pattern", kind, fg, bg, size, angle}` con seis tipos (puntos, rayas, cuadrícula, ajedrez, zigzag, rombos). `bg` nulo deja el fondo transparente. Las piezas de la baldosa se definen una sola vez (`patternShapes`) y las usan el lienzo y el SVG.
- `Gradient.type` admite `"conic"`: el ángulo es el inicio del giro y las paradas recorren la vuelta completa.
- Lienzo: la baldosa se dibuja al doble de resolución y se repite con `createPattern` (girada por `angle`); el cónico usa `createConicGradient`.
- SVG: el motivo sale como `<pattern>`. SVG no tiene cónico, así que se aproxima con 90 cuñas de color interpoladas dentro de un `<pattern>` del tamaño del objeto. Interfaz: el cónico sale como `conic-gradient` en CSS.
- Lottie (Motion) no tiene motivos ni cónico: el motivo baja a su color y el cónico a radial, con aviso.
- Formato: `.estudio` sube a **v31**. Un lector antiguo ignora los tipos nuevos y cae a color sólido.
- Panel Apariencia de Vector: pestaña **Motivo** (tipo, color, fondo, tamaño, ángulo) y opción **Cónico** en el tipo de degradado. Comandos del buscador «Motivos de relleno» y «Degradado cónico».

## Consecuencias

- Los motivos no se mueven con la rotación del objeto (el ángulo es propio) y las baldosas no se alinean al borde del objeto.
- El SVG cónico pesa más que uno lineal (90 trazos por relleno) y no es perfectamente suave.
- Siguen pendientes los pinceles de arte y de dispersión y los degradados de forma libre/malla.
