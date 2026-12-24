# 0064 — Generador de voz local en español de México

Estado: propuesto (falta la escucha A/B y elegir motor).

## Decisión

- Piper se ejecuta directamente con ONNX Runtime (MIT). No se usa sherpa-onnx ni espeak-ng.
- El paso de texto a fonemas es propio (`packages/document/src/voice/`), solo para es-MX. Cubre números,
  precios, horas, abreviaturas y nombres mexicanos que las reglas generales leen mal.
- Las duraciones por fonema, que el modelo calcula y no entrega, se declaran como salida en memoria.
  De ahí salen los tiempos por palabra para los subtítulos (`{ start, end, text }`, segundos desde el
  inicio del audio; la misma forma que `Word` en subtítulos).
- El audio de cada frase se identifica por motor, versión de las reglas, voz, velocidad, tono y texto.
  La pausa posterior es un hueco en la línea de tiempo y no regenera nada.

## Consecuencias

- Las reglas de pronunciación son nuestras: un error se corrige aquí y sube `G2P_VERSION`.
- Palabras en inglés fuera de la lista de excepciones se leen como español.
- El tono (`pitch`) todavía no se aplica; requiere procesar el audio.
- No cambia el formato `.estudio` todavía.

Licencias y procedencia: `docs/voz.md`.
