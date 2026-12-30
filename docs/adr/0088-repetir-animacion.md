# ADR 0088: repetir la animación de una capa (.estudio v53)

## Decisión

- Cada capa animada de Motion puede repetir sus fotogramas clave: **en bucle** o **ida y vuelta**. Cada propiedad repite su propio tramo, del primer al último fotograma clave.
- El valor se calcula al vuelo; al exportar a Lottie las repeticiones se escriben como fotogramas reales.

## Consecuencias

- No duplica fotogramas en el proyecto ni hay que rehacerlos si cambia la duración.
- En Lottie, el salto del bucle dura una milésima y una curva «retener» invertida es aproximada.
