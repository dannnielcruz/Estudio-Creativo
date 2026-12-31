# ADR 0130: RAW sin bajar a 8 bits

- Estado: aceptada
- Contexto: el RAW se abría como PNG de 8 bits (ADR 0052): al recuperar sombras aparecían escalones.

## Decisión

- LibRaw entrega 16 bits con la misma curva que antes (los 8 bits de siempre son el byte alto), así que la foto se ve
  igual. El proyecto guarda **un PNG de 16 bits como imagen normal**: no cambia el formato `.estudio`, y una versión
  anterior lo abre a 8 bits.
- La pantalla revela desde una textura de media precisión; «Exportar en 16 bits» revela en CPU, en un proceso aparte,
  a tamaño completo (TIFF o PNG) con los mismos pasos que el sombreador, incluidos ajustes locales, recorte y
  enderezado. Las capas de 8 bits siguen por el camino de antes y se ven igual.
- El resultado de una capa de 16 bits en el lienzo ya no se limita a 4096 px (hasta 8192).

## Límites

- Pintar, curar o filtrar la foto crea una capa nueva de 8 bits.
- Textos y otras capas no van en la exportación de 16 bits.
- Tope para conservar 16 bits: 50 MP en escritorio y 26 MP en tablet; por encima se abre a 8 bits con aviso.
- Medido en Chromium sin GPU (memoria de todo el navegador): 24 MP, abrir 13 s y 3,3 GB, exportar 11 s y 4,6 GB,
  proyecto de 77 MB; 45 MP, 24 s y 4,4 GB, exportar 20 s y 5,4 GB, proyecto de 142 MB.

## Mapa de ganancia de los DNG

Los teléfonos guardan en el DNG un mapa (OpcodeList2, «GainMap») que corrige la caída de luz y el tinte hacia las esquinas. LibRaw no lo aplica: las fotos de un Pixel salían con una mancha clara al centro y esquinas verdosas. Se aplica sobre la salida del decodificador (`imaging/gainmap.ts`), volviendo a color de cámara. Con brillo automático, este se calcula después de corregir, para no quemar las luces. En esos archivos ya no se sugiere además la viñeta de lente. Solo cambia lo que se revela a partir de ahora: las fotos ya abiertas guardan sus píxeles. No se aplica la corrección de distorsión (OpcodeList3).
