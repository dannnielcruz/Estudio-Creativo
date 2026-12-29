# ADR 0085 — Ajustes de carácter y párrafo

## Contexto

Faltaban los ajustes finos de texto: grosor, kerning, escala, línea base, mayúsculas y versalitas, super y subíndice,
tachado, funciones OpenType, idioma, suavizado, justificación, sangrías, espacio entre párrafos y corte con guiones.
Tenían que valer igual en Foto, Vector, UI/Web y Video, y verse igual en Mac, Windows y tablet.

## Decisión

- Todo son campos opcionales (`typography.ts`): los de carácter también viven en los tramos (`runs`); los de párrafo,
  en el texto entero. `.estudio` pasa a v50; los archivos anteriores no cambian.
- Un solo compositor (`layoutText`) calcula líneas, posiciones y tamaños. El lienzo, Motion, Video, UI/Web, el SVG y
  la conversión a trazado parten de él. Un texto sin ajustes se sigue dibujando como antes.
- Mayúsculas, versalitas, super y subíndice se calculan (no dependen de que la tipografía los traiga).
- El lienzo no admite `font-feature-settings`: cada combinación de funciones OpenType se registra como una familia
  propia con `FontFace` (`otFonts.ts`).
- El suavizado cambia la cobertura de los bordes del texto ya dibujado, así que no depende del sistema.
- Corte con guiones con los patrones del paquete `hyphen` (es, en, pt, fr, de, it).

## Límites

- Los ajustes de párrafo valen para todo el texto, no para un párrafo suelto.
- El suavizado solo existe en Foto y Vector. Los títulos de Video no tienen cuadro, así que no se justifican.
- El PDF vectorial pinta como imagen los textos con estos ajustes; Lottie, igual que los textos con varios estilos.
- Las funciones OpenType solo cambian letras si la tipografía las trae. En Mac (WebKit) falta comprobarlas en un
  equipo real.
