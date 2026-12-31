# ADR 0101: vertical automático siguiendo al sujeto

Fecha: 2026-12-31. Estado: aceptada. Sin cambio de `.estudio`.

## Decisión

Un detector de personas local (ADR 0102) mira el clip cada 0,25 s. El recorrido se suaviza (con zona muerta) y se escribe como fotogramas clave de «Posición X» con la escala que llena el lienzo 9:16. El lienzo cambia como en «Reel 9:16» (se comparte con los demás espacios). Se procesan los clips elegidos o, sin selección, todos los de video. La corrección es la normal de fotogramas clave, más «Encuadre», que desplaza todo el recorrido. Un solo paso de deshacer.

## Límites

Solo sigue personas (sin persona, queda centrado) y solo de lado a lado. Con varias, se queda con la que venía siguiendo.
