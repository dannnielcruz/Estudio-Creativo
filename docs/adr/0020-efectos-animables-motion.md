# ADR 0020: Efectos animables en Motion

- Estado: aceptada
- Fecha: 2026-12-18

## Contexto

Motion animaba transformaciones, opacidad, color y escritura, pero no efectos: no se podía desenfocar ni proyectar una sombra que cambie en el tiempo.

## Decisión

- Nuevas propiedades de pista (`PropId`): `blur`, `shadowOpacity`, `shadowX`, `shadowY`, `shadowBlur`, agrupadas en «Efectos». Aplican a todas las capas y usan el mismo motor de fotogramas clave y curvas que el resto.
- `resolveFrame` devuelve `blur` y `shadow` (solo los valores que la animación fija o anima; si no hay ninguno, `shadow` es `null` y la capa conserva su `fx.shadow`).
- Sombra: `styledLayer` fusiona esos valores sobre `fx.shadow` de la capa (o una sombra negra nueva) y la enciende; el render de estilos ya existente la dibuja.
- Desenfoque: la capa se dibuja en un lienzo temporal y se pinta con `ctx.filter = blur()`; si el motor no tiene `filter` (WebKit antiguo) se usa un respaldo por CPU de tres pasadas de caja (`cpuBlur`). El radio se escala con el zoom del contexto, así la exportación a otra escala se ve igual.
- El desenfoque va antes del mate de pista.
- Lottie no exporta estos efectos: avisa. GIF/APNG/MP4/WebM sí (usan el mismo render).
- `.estudio` sube de 16 a 17; las pistas nuevas son opcionales.

## Consecuencias

- El desenfoque por CPU cuesta ~100 ms por fotograma en 1080p: solo se usa de respaldo.
- Sin brillo (glow) ni trazo animables todavía.
