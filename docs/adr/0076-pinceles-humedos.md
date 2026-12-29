# 0076. Pinceles húmedos: acuarela y óleo simulados en memoria

Estado: aceptada.

## Contexto

Los pinceles «Óleo seco» y «Aguada» imitan el aspecto con puntas y texturas, pero no mueven pintura. Dani pidió
acuarela y óleo que se comporten como tales, en Mac, Windows y tablet, sin frenar los pinceles que ya había.

## Decisión

- Motor propio en `apps/desktop/src/draw/wet/`, en TypeScript sobre arreglos de píxeles. No usa WebGL: con las
  mediciones de abajo no hizo falta, y así el mismo código corre igual en las tres WebViews y se prueba sin navegador.
- Óleo: cada cerda lleva su carga, recoge el color de la capa, lo arrastra y lo va soltando.
- Acuarela: agua y pigmento en una rejilla más gruesa que la capa (según el tamaño del pincel). El agua se extiende
  según el papel, levanta pintura que sigue húmeda (30 s, solo en memoria) y deja el borde más oscuro.
- Solo la zona tocada se lee y se escribe. El resultado se guarda como cualquier trazo (parche de la capa): no hay
  cambios en el formato `.estudio`.
- Si la mediana de un trazo pasa de 12 ms por evento, los siguientes usan una versión ligera (menos cerdas, rejilla
  más gruesa) y se avisa una vez.
- El borrador y la pintura sobre máscaras siguen usando el trazo de siempre.
- Los pinceles anteriores no cambian.

## Mediciones

Chromium sin GPU en la nube, lienzo de 4000×3000, pincel de 200 px; milisegundos por evento (mediana / percentil 95).

| Pincel               | CPU normal | CPU frenada ×4 | Al soltar (×4) |
| -------------------- | ---------- | -------------- | -------------- |
| Aguada (anterior)    | 3 / 3      | 12 / 13        | 22             |
| Óleo seco (anterior) | 2 / 2      | 6 / 8          | 27             |
| Óleo                 | 2 / 2      | 7 / 9          | 24             |
| Acuarela             | 4 / 6      | 16 / 20        | 199            |

La frenada ×4 es una aproximación: **no es una medida de la tablet real** ni de los equipos de 8 GB.

## Límites

- El óleo mezcla con lo que hay en la misma capa, no con las capas de abajo.
- La humedad no se guarda con el proyecto ni se conserva al cerrar la app.
- Al soltar una acuarela larga puede notarse una pausa corta en equipos lentos.
