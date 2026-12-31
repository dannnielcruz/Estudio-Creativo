# ADR 0094: pizarra con lienzo infinito

## Contexto

Faltaba un sitio para idear sin un tamaño de página fijo (paridad con FigJam): notas, formas, conectores y trazos.

## Decisión

La pizarra es un cuarto modo de UI / Web. Sus elementos viven en `doc.board.items` (nota, rectángulo, elipse, texto, trazo y conector), en coordenadas libres que pueden ser negativas. Un conector pegado a un elemento guarda su id, así que lo sigue al moverlo y desaparece con él. La vista (zoom y desplazamiento) no se guarda. Se exporta a PNG encajando lo dibujado. .estudio v56.

## Consecuencias

No toca lienzos, capas ni pantallas. Un lector anterior descarta `board`. No hay colaboración en vivo, ni imágenes o enlaces dentro de la pizarra.
