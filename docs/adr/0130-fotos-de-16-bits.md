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
- Tope para conservar 16 bits: 36 MP en escritorio y 26 MP en tablet; por encima se abre a 8 bits con aviso.
- Medido en Chromium sin GPU, sobre la app en reposo: un CR2 de 21 MP sube 1,6 GB al abrir y 1 GB al exportar; un DNG sintético de 45 MP, 1,1 y 1,6 GB (una foto real de 45 MP pasaría de 2 GB, por eso el tope de 36). El proyecto de 24 MP pesa unos 77 MB.

## Mapa de ganancia de los DNG

Los teléfonos guardan en el DNG un mapa (OpcodeList2, «GainMap») que corrige la caída de luz y el tinte hacia las esquinas. LibRaw no lo aplica: las fotos de un Pixel salían con una mancha clara al centro y esquinas verdosas. Se aplica sobre la salida del decodificador (`imaging/gainmap.ts`), volviendo a color de cámara. Con brillo automático, este se calcula después de corregir, para no quemar las luces. En esos archivos ya no se sugiere además la viñeta de lente. Solo cambia lo que se revela a partir de ahora: las fotos ya abiertas guardan sus píxeles. No se aplica la corrección de distorsión (OpcodeList3).

## Memoria

El equipo de referencia tiene 8 GB y Android cierra la app que se pasa, así que abrir, exportar o unir no debe subir más de unos 2 GB sobre la app en reposo. Para lograrlo: la foto viaja prestada entre procesos en vez de copiarse; el PNG se comprime y se lee por franjas; el proceso de imagen se cierra al terminar; las miniaturas se revelan en pequeño; y el historial de versiones ya no retiene los bytes de cada imagen. Al medir de nuevo: cuidado con cualquier paso que revele la foto entera (una miniatura que lo hacía ocupaba 500 MB de GPU).
