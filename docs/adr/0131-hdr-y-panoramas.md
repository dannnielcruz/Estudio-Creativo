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

- HDR: hasta 7 fotos; 26 MP cada una (tablet 16). Panorama: hasta 16 fotos y 50 MP de resultado (tablet 26).
  Si hay que reducir, se avisa; el cálculo se puede cancelar.
- Medido en Node: HDR de 3 × 12 MP, 11 s y 1,1 GB; panorama de 5 × 12 MP (28 MP), 16 s y 2 GB.
- El HDR solo corrige desplazamientos, no giros. El panorama supone que la cámara gira sobre sí misma: con
  objetos muy cercanos habrá paralaje.

## Mezcla de las uniones

La mezcla por bandas usa hasta 9 niveles. Con 6, un panorama real con cielo liso mostraba franjas verticales donde cada foto oscurece hacia su borde.
