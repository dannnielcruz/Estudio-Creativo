# ADR 0131: HDR y panoramas en el equipo

- Estado: aceptada
- Contexto: estaban fuera de alcance. Se piden locales, gratis y con licencias compatibles.

## Decisión

- Código propio en `packages/document/src/imaging` (sin dependencias nuevas; OpenCV.js pesa varios MB y su
  compilación habitual no trae la unión de panoramas).
- **HDR**: fusión de exposiciones (Mertens) por pirámides, con alineado por mapas de mediana (Ward) y filtro de
  fantasmas. No hay mapeo de tonos aparte.
- **Panorama**: esquinas de Harris con descriptor orientado, RANSAC sobre giros de cámara, ajuste conjunto de giros y
  focal, proyección cilíndrica o esférica, igualado de exposición y mezcla por bandas.
- El resultado es una foto de 16 bits (ADR 0130) en un proyecto nuevo.

## Límites (equipos de 8 GB y tablet)

- HDR: hasta 7 fotos; cuantas más, menor es cada una (en computadora de unos 23 MP con 2 a unos 17 MP con 7; en tablet, tres cuartos). Panorama: hasta 16 fotos, 66 MP entre todas y 26 MP de resultado. Al reducir se avisa. Un equipo con 4 GB usa el 60 % de estos topes.
  Si hay que reducir, se avisa; el cálculo se puede cancelar.
- Medido en Chromium sin GPU, sobre la app en reposo: HDR de 3 y 7 RAW de 21 MP, 1,5 GB; panorama de 6 × 10 MP, 1,7 GB y unos 35 s.
- El HDR solo corrige desplazamientos, no giros. El panorama supone que la cámara gira sobre sí misma: con
  objetos muy cercanos habrá paralaje.

## Mezcla de las uniones

La mezcla por bandas usa hasta 9 niveles. Con 6, un panorama real con cielo liso mostraba franjas verticales donde cada foto oscurece hacia su borde.
