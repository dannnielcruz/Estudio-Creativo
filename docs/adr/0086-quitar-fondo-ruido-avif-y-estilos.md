# ADR 0086: quitar fondo local, reducción de ruido, AVIF y estilos de carácter (.estudio v51)

## Decisión

- **Quitar fondo** usa la selección de sujeto local (sin IA) sobre la capa activa y la deja como máscara: no borra píxeles. La IA con llave propia sigue aparte.
- **Reducción de ruido** es una puerta espectral propia: perfil de los tramos más callados, resta por frecuencia. No se guarda audio procesado, solo la cantidad. La vista previa y la exportación usan el mismo cálculo.
- **AVIF** se codifica con `@jsquash/avif` (WebAssembly) cuando el navegador no sabe hacerlo.
- **Estilos de carácter** son instantáneas con nombre guardadas en el proyecto. Al aplicarlas se copian; no quedan vinculadas.

## Consecuencias

- Quitar fondo funciona bien con fondos lisos o desenfocados; con fondos complejos conviene la varita o la IA.
- El ruido que no es constante (golpes, voces) no se quita.
- Actualizar un estilo de carácter no cambia los textos que ya lo usaron.
